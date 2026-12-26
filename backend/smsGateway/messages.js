import { EventEmitter } from 'node:events';
import { Device, Message, withId } from './models.js';

/** Wakes up a phone's long-poll when a new message is queued for it. */
export const bus = new EventEmitter();
bus.setMaxListeners(0);

const PHONE_RE = /^\+?[0-9]{5,15}$/;
export const ONLINE_WINDOW_MS = 2 * 60_000;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function normalizePhone(raw) {
  const p = String(raw || '').replace(/[\s\-()]/g, '');
  if (!PHONE_RE.test(p)) throw new ApiError(400, 'invalid phone number (use international format, e.g. +919876543210)');
  return p;
}

async function pickDevice(userId, requestedId) {
  if (requestedId) {
    const d = await Device.findOne({ _id: String(requestedId), user_id: userId }).lean();
    if (!d) throw new ApiError(404, 'device not found');
    return d._id;
  }
  const d = await Device.findOne({ user_id: userId }).sort({ last_seen_at: -1 }).lean();
  if (!d) throw new ApiError(409, 'no device registered - install the Android app and connect it first');
  return d._id;
}

export async function queueSms(userId, { to, body, deviceId }) {
  if (typeof body !== 'string' || !body.trim()) throw new ApiError(400, 'body is required');
  if (body.length > 1600) throw new ApiError(400, 'body too long (max 1600 chars)');
  const address = normalizePhone(to);
  const device = await pickDevice(userId, deviceId);
  const now = Date.now();
  const { _id } = await Message.create({
    user_id: userId, device_id: device, direction: 'out', address, body,
    status: 'pending', created_at: now, updated_at: now,
  });
  bus.emit(`device:${device}`);
  return getMessage(userId, _id);
}

const publicFields = 'device_id direction address body status error created_at updated_at';

// Only device polling needs outbound content, which may contain a login code.
function publicMessage(row) {
  const message = withId(row);
  if (message.direction === 'out') message.body = '[hidden]';
  return message;
}

export async function getMessage(userId, id) {
  const row = await Message.findOne({ _id: String(id), user_id: userId }).select(publicFields).lean();
  return row ? publicMessage(row) : undefined;
}

export async function listMessages(userId, { direction, status, limit = 50, offset = 0 } = {}) {
  const where = { user_id: userId };
  if (direction) where.direction = String(direction);
  if (status) where.status = String(status);
  const rows = await Message.find(where)
    .select(publicFields)
    .sort({ created_at: -1 })
    .skip(Math.max(Number(offset) || 0, 0))
    .limit(Math.min(Math.abs(Number(limit)) || 50, 200))
    .lean();
  return rows.map(publicMessage);
}

/** Atomically claims up to `max` pending messages for a device. */
export async function claimPending(deviceId, max = 10) {
  const claimed = [];
  while (claimed.length < max) {
    const row = await Message.findOneAndUpdate(
      { device_id: deviceId, direction: 'out', status: 'pending' },
      { status: 'processing', updated_at: Date.now() },
      { sort: { created_at: 1 } },
    ).lean();
    if (!row) break;
    claimed.push({ id: row._id, address: row.address, body: row.body });
  }
  return claimed;
}

/** Messages claimed by a phone that never reported back go back to the queue. */
export async function requeueStale(olderThanMs = 5 * 60_000) {
  await Message.updateMany(
    { status: 'processing', updated_at: { $lt: Date.now() - olderThanMs } },
    { status: 'pending', updated_at: Date.now() },
  );
}
