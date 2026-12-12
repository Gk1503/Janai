// MongoDB storage for the built-in SMS gateway. Field names match the standalone gateway's SQLite
// columns so API responses are unchanged. Collections are prefixed to stay apart from the store's data.
import crypto from 'node:crypto';
import mongoose from 'mongoose';

const { Schema } = mongoose;

function model(name, collection, fields, indexes) {
  const schema = new Schema(
    { _id: { type: String, default: () => crypto.randomUUID() }, ...fields },
    { collection, versionKey: false },
  );
  for (const [keys, options] of indexes) schema.index(keys, options);
  return mongoose.model(name, schema);
}

const text = { type: String, default: null };
const time = { type: Number, default: null };

export const GatewayUser = model('GatewayUser', 'smsgw_users', {
  email: String, password_hash: String, webhook_url: text, webhook_secret: text, created_at: Number,
}, [[{ email: 1 }, { unique: true }]]);

export const ApiKey = model('GatewayApiKey', 'smsgw_api_keys', {
  user_id: String, name: String, prefix: String, key_hash: String,
  created_at: Number, last_used_at: time, revoked_at: time,
}, [[{ key_hash: 1 }, { unique: true }]]);

export const Device = model('GatewayDevice', 'smsgw_devices', {
  user_id: String, name: String, token_hash: String, last_seen_at: time, created_at: Number,
}, [[{ token_hash: 1 }, { unique: true }], [{ user_id: 1 }, {}]]);

export const Message = model('GatewayMessage', 'smsgw_messages', {
  user_id: String,
  device_id: text,
  direction: String, // 'out' | 'in'
  address: String, // recipient (out) or sender (in)
  body: { type: String, default: '' },
  status: String, // pending | processing | sent | delivered | failed | received
  error: text,
  created_at: Number,
  updated_at: Number,
}, [[{ device_id: 1, status: 1, created_at: 1 }, {}], [{ user_id: 1, created_at: -1 }, {}]]);

export const Otp = model('GatewayOtp', 'smsgw_otps', {
  user_id: String, phone: String, code_hash: String, expires_at: Number,
  attempts: { type: Number, default: 0 }, used: { type: Boolean, default: false }, created_at: Number,
}, [[{ user_id: 1, phone: 1, created_at: -1 }, {}]]);

/** Renames _id to id, the shape the gateway API has always returned. */
export const withId = ({ _id, ...rest }) => ({ id: _id, ...rest });
