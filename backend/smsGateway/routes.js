import crypto from 'node:crypto';
import express from 'express';
import { ApiKey, Device, GatewayUser, Message, Otp, withId } from './models.js';
import {
  hashPassword, verifyPassword, signSession, sha256, randomToken,
  requireUser, requireApiKey, requireDevice, rateLimit,
} from './auth.js';
import {
  ApiError, bus, claimPending, getMessage, listMessages, normalizePhone, queueSms, ONLINE_WINDOW_MS,
} from './messages.js';
import { fireWebhook } from './webhooks.js';

const isOnline = (d) => !!d.last_seen_at && Date.now() - d.last_seen_at < ONLINE_WINDOW_MS;

/* ------------------------------------------------------------------ */
/* Dashboard: /sms-gateway/api/*  (JWT session)                        */
/* ------------------------------------------------------------------ */
export const dashboard = express.Router();

dashboard.post('/auth/register', rateLimit({ perMinute: 20 }), async (req, res) => {
  const { email, password } = req.body || {};
  if (!/^\S+@\S+\.\S+$/.test(email || '')) throw new ApiError(400, 'valid email required');
  if (typeof password !== 'string' || password.length < 8) throw new ApiError(400, 'password must be at least 8 characters');
  let user;
  try {
    user = await GatewayUser.create({
      email: String(email).toLowerCase(), password_hash: hashPassword(password),
      webhook_secret: randomToken('whsec_'), created_at: Date.now(),
    });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'email already registered');
    throw error;
  }
  res.status(201).json({ token: signSession(user._id) });
});

dashboard.post('/auth/login', rateLimit({ perMinute: 20 }), async (req, res) => {
  const { email, password } = req.body || {};
  const u = await GatewayUser.findOne({ email: String(email || '').toLowerCase() }).lean();
  if (!u || !verifyPassword(String(password || ''), u.password_hash)) throw new ApiError(401, 'wrong email or password');
  res.json({ token: signSession(u._id) });
});

dashboard.use(requireUser);

dashboard.get('/me', async (req, res) => {
  const u = await GatewayUser.findById(req.userId).select('-_id webhook_url').lean();
  res.json(u);
});

dashboard.put('/webhook', async (req, res) => {
  const secret = req.body?.secret;
  if (secret !== undefined && (typeof secret !== 'string' || !/^[a-f0-9]{64}$/i.test(secret))) {
    throw new ApiError(400, 'Use a 64-character hexadecimal signing secret.');
  }
  const url = req.body?.url ? String(req.body.url).trim() : null;
  if (url && !/^https?:\/\//i.test(url)) throw new ApiError(400, 'webhook url must start with http:// or https://');
  await GatewayUser.updateOne({ _id: req.userId }, { webhook_url: url, ...(secret && { webhook_secret: secret }) });
  res.json({ ok: true });
});

dashboard.get('/keys', async (req, res) => {
  const rows = await ApiKey.find({ user_id: req.userId, revoked_at: null })
    .select('name prefix created_at last_used_at').sort({ created_at: -1 }).lean();
  res.json(rows.map(withId));
});

dashboard.post('/keys', async (req, res) => {
  const name = String(req.body?.name || 'default').slice(0, 60);
  const key = randomToken('sg_');
  await ApiKey.create({ user_id: req.userId, name, prefix: key.slice(0, 8), key_hash: sha256(key), created_at: Date.now() });
  // The full key is shown exactly once.
  res.status(201).json({ key, name });
});

dashboard.delete('/keys/:id', async (req, res) => {
  await ApiKey.updateOne({ _id: req.params.id, user_id: req.userId }, { revoked_at: Date.now() });
  res.json({ ok: true });
});

dashboard.get('/devices', async (req, res) => {
  const rows = await Device.find({ user_id: req.userId }).select('name last_seen_at created_at').sort({ created_at: -1 }).lean();
  res.json(rows.map((d) => ({ ...withId(d), online: isOnline(d) })));
});

dashboard.delete('/devices/:id', async (req, res) => {
  const { deletedCount } = await Device.deleteOne({ _id: req.params.id, user_id: req.userId });
  if (deletedCount) await Message.updateMany({ device_id: req.params.id }, { device_id: null });
  res.json({ ok: true });
});

dashboard.get('/messages', async (req, res) => res.json(await listMessages(req.userId, req.query)));

dashboard.post('/messages', async (req, res) => {
  res.status(202).json(await queueSms(req.userId, { to: req.body?.to, body: req.body?.body }));
});

/* ------------------------------------------------------------------ */
/* Public API: /v1/*  (API key)                                        */
/* ------------------------------------------------------------------ */
export const publicApi = express.Router();
publicApi.use(requireApiKey, rateLimit({ perMinute: 120 }));

publicApi.post('/messages', async (req, res) => {
  const { to, body, device_id } = req.body || {};
  res.status(202).json(await queueSms(req.userId, { to, body, deviceId: device_id }));
});

publicApi.get('/messages', async (req, res) => res.json(await listMessages(req.userId, req.query)));

publicApi.get('/messages/:id', async (req, res) => {
  const m = await getMessage(req.userId, req.params.id);
  if (!m) throw new ApiError(404, 'message not found');
  res.json(m);
});

publicApi.get('/devices', async (req, res) => {
  const rows = await Device.find({ user_id: req.userId }).select('name last_seen_at').lean();
  res.json(rows.map((d) => ({ ...withId(d), online: isOnline(d) })));
});

/* --- OTP helper: the gateway generates, sends and verifies the code --- */
const OTP_TTL_MS = 5 * 60_000;
const OTP_MAX_ATTEMPTS = 5;

publicApi.post('/otp/send', async (req, res) => {
  const phone = normalizePhone(req.body?.to);
  const recent = await Otp.findOne({ user_id: req.userId, phone }).sort({ created_at: -1 }).lean();
  if (recent && Date.now() - recent.created_at < 30_000) throw new ApiError(429, 'wait 30 seconds before requesting another code');

  const length = Number(req.body?.length ?? 6);
  if (!Number.isInteger(length) || length < 4 || length > 8) {
    throw new ApiError(400, 'OTP length must be an integer from 4 to 8');
  }
  const code = String(crypto.randomInt(0, 10 ** length)).padStart(length, '0');
  const template = String(req.body?.message || 'Your verification code is {code}. It expires in 5 minutes.');
  if (!template.includes('{code}')) throw new ApiError(400, 'message must contain {code}');
  const id = crypto.randomUUID();
  const msg = await queueSms(req.userId, { to: phone, body: template.replace('{code}', code), deviceId: req.body?.device_id });
  await Otp.create({
    _id: id, user_id: req.userId, phone, code_hash: sha256(`${id}:${code}`),
    expires_at: Date.now() + OTP_TTL_MS, created_at: Date.now(),
  });
  res.status(202).json({ otp_id: id, message_id: msg.id, expires_in: OTP_TTL_MS / 1000 });
});

publicApi.post('/otp/verify', async (req, res) => {
  const { otp_id, code } = req.body || {};
  // Counting the attempt in the same operation stops parallel guesses slipping past the limit.
  const row = await Otp.findOneAndUpdate(
    { _id: String(otp_id || ''), user_id: req.userId, used: false, expires_at: { $gte: Date.now() }, attempts: { $lt: OTP_MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
  ).lean();
  if (!row) return res.status(400).json({ valid: false, error: 'code expired or not found' });
  const ok = crypto.timingSafeEqual(Buffer.from(sha256(`${row._id}:${String(code)}`)), Buffer.from(row.code_hash));
  if (!ok) return res.status(400).json({ valid: false, error: 'incorrect code' });
  const { modifiedCount } = await Otp.updateOne({ _id: row._id, used: false }, { used: true });
  if (!modifiedCount) return res.status(400).json({ valid: false, error: 'code expired or not found' });
  res.json({ valid: true, phone: row.phone });
});

/* ------------------------------------------------------------------ */
/* Phone app: /device/*                                                */
/* ------------------------------------------------------------------ */
export const device = express.Router();

// Pair a phone using an API key; returns a device token used for everything else.
device.post('/register', requireApiKey, async (req, res) => {
  const token = randomToken('dv_');
  const name = String(req.body?.name || 'Android phone').slice(0, 60);
  const { _id } = await Device.create({
    user_id: req.userId, name, token_hash: sha256(token), last_seen_at: Date.now(), created_at: Date.now(),
  });
  res.status(201).json({ device_id: _id, device_token: token });
});

const LONG_POLL_MS = 25_000;

// Long-poll: returns immediately if work is queued, otherwise waits up to 25s.
device.get('/poll', requireDevice, async (req, res) => {
  const event = `device:${req.deviceId}`;
  let timer;
  let wake;
  const woken = new Promise((resolve) => { wake = resolve; });
  // Listen before the first look, so a message queued during that query still wakes this poll.
  bus.once(event, wake);
  res.once('close', wake);
  let messages = await claimPending(req.deviceId);
  if (!messages.length) {
    timer = setTimeout(wake, LONG_POLL_MS);
    await woken;
    // A phone that went away claims nothing.
    if (!res.destroyed) messages = await claimPending(req.deviceId);
  }
  clearTimeout(timer);
  bus.off(event, wake);
  if (!res.destroyed) res.json({ messages });
});

device.post('/status', requireDevice, async (req, res) => {
  const { id, status, error } = req.body || {};
  if (!['sent', 'delivered', 'failed'].includes(status)) throw new ApiError(400, 'status must be sent, delivered or failed');
  const msg = await Message.findOne({ _id: String(id), device_id: req.deviceId, direction: 'out' }).lean();
  if (!msg) throw new ApiError(404, 'message not found');
  // never move backwards (e.g. a late "sent" after "delivered")
  const rank = { pending: 0, processing: 1, sent: 2, failed: 3, delivered: 3 };
  if (rank[status] >= rank[msg.status] && msg.status !== 'delivered') {
    await Message.updateOne({ _id: msg._id }, { status, error: error ? String(error).slice(0, 200) : null, updated_at: Date.now() });
    await fireWebhook(req.userId, `sms.${status}`, await getMessage(req.userId, msg._id));
  }
  res.json({ ok: true });
});

device.post('/incoming', requireDevice, async (req, res) => {
  const { from, body, received_at } = req.body || {};
  if (!from || typeof body !== 'string') throw new ApiError(400, 'from and body required');
  const { _id } = await Message.create({
    user_id: req.userId, device_id: req.deviceId, direction: 'in', address: String(from).slice(0, 40),
    body, status: 'received', created_at: Number(received_at) || Date.now(), updated_at: Date.now(),
  });
  await fireWebhook(req.userId, 'sms.received', await getMessage(req.userId, _id));
  res.status(201).json({ id: _id });
});
