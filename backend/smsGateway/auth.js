import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { ApiKey, Device, GatewayUser } from './models.js';

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (prefix, bytes = 24) => `${prefix}${crypto.randomBytes(bytes).toString('hex')}`;

// Derived from the store's JWT_SECRET, so a store login token is never accepted by the gateway
// dashboard (or the other way round). Read per call because .env is loaded after imports.
const secret = () => crypto.createHmac('sha256', process.env.JWT_SECRET).update('sms-gateway').digest('hex');

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [saltHex, hashHex] = stored.split(':');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

export const signSession = (userId) => jwt.sign({ sub: userId }, secret(), { expiresIn: '7d' });

const bearer = (req) => {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
};

const unauthorized = (res, msg = 'unauthorized') => res.status(401).json({ error: msg });

/** Dashboard session (JWT). Sets req.userId */
export async function requireUser(req, res, next) {
  const token = bearer(req);
  if (!token) return unauthorized(res);
  let userId;
  try {
    userId = jwt.verify(token, secret()).sub;
  } catch {
    return unauthorized(res, 'invalid or expired session');
  }
  if (!(await GatewayUser.exists({ _id: userId }))) return unauthorized(res, 'invalid or expired session');
  req.userId = userId;
  next();
}

/** Public API key (x-api-key header). Sets req.userId */
export async function requireApiKey(req, res, next) {
  const key = req.headers['x-api-key'] || bearer(req);
  if (!key) return unauthorized(res, 'missing api key');
  const row = await ApiKey.findOneAndUpdate(
    { key_hash: sha256(String(key)), revoked_at: null },
    { last_used_at: Date.now() },
  ).lean();
  if (!row) return unauthorized(res, 'invalid api key');
  req.userId = row.user_id;
  req.apiKeyId = row._id;
  next();
}

/** Phone app token. Sets req.userId and req.deviceId */
export async function requireDevice(req, res, next) {
  const token = bearer(req);
  if (!token) return unauthorized(res);
  const row = await Device.findOneAndUpdate({ token_hash: sha256(token) }, { last_seen_at: Date.now() }).lean();
  if (!row) return unauthorized(res, 'invalid device token');
  req.userId = row.user_id;
  req.deviceId = row._id;
  next();
}

/** Tiny in-memory fixed-window rate limiter keyed by api key / user. */
export function rateLimit({ perMinute }) {
  const hits = new Map();
  setInterval(() => hits.clear(), 60_000).unref();
  return (req, res, next) => {
    const k = req.apiKeyId || req.userId || req.ip;
    const n = (hits.get(k) || 0) + 1;
    hits.set(k, n);
    if (n > perMinute) return res.status(429).json({ error: 'rate limit exceeded' });
    next();
  };
}
