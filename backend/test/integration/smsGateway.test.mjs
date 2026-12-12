// REAL DATABASE end-to-end test of the built-in SMS gateway: dashboard -> API key -> pair device ->
// send -> phone polls -> status -> webhook/incoming -> OTP. Uses MONGODB_URI, but in its own
// throwaway database that is dropped afterwards; store data is never touched. No SMS is sent.
import '../../config/dns.js';
import 'dotenv/config';
import http from 'node:http';
import assert from 'node:assert/strict';

import express from 'express';
import mongoose from 'mongoose';
import { mountSmsGateway } from '../../smsGateway/index.js';

const testDb = `smsgw_test_${Date.now()}`;
await mongoose.connect(process.env.MONGODB_URI, { dbName: testDb });
await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

// Collection by collection: an Atlas app user may not be allowed to drop a database.
const dropTestData = () => Promise.all(Object.values(mongoose.models).map((m) => m.collection.drop()));

const app = express();
mountSmsGateway(app);
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
process.on('uncaughtException', async (error) => {
  console.error(error);
  await dropTestData().catch(() => {});
  process.exit(1);
});
const call = async (method, url, { token, key, body } = {}) => {
  const res = await fetch(base + url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
      ...(key && { 'x-api-key': key }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
};

// webhook receiver
const hooks = [];
const hookServer = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c));
  req.on('end', () => { hooks.push({ event: req.headers['x-smsgateway-event'], sig: req.headers['x-smsgateway-signature'], body: JSON.parse(b) }); res.end('ok'); });
}).listen(0);

let r = await call('POST', '/sms-gateway/api/auth/register', { body: { email: 'a@b.co', password: 'password123' } });
assert.equal(r.status, 201);
const session = r.json.token;
assert.equal((await call('POST', '/sms-gateway/api/auth/login', { body: { email: 'a@b.co', password: 'bad' } })).status, 401);

r = await call('POST', '/sms-gateway/api/keys', { token: session, body: { name: 'test' } });
const key = r.json.key;
assert.match(key, /^sg_/);

// no device yet
assert.equal((await call('POST', '/v1/messages', { key, body: { to: '+919876543210', body: 'hi' } })).status, 409);
assert.equal((await call('POST', '/v1/messages', { key: 'sg_nope', body: {} })).status, 401);

r = await call('POST', '/device/register', { key, body: { name: 'Pixel' } });
const dev = r.json.device_token;
assert.ok(dev);

await call('PUT', '/sms-gateway/api/webhook', { token: session, body: { url: `http://127.0.0.1:${hookServer.address().port}/` } });

assert.equal((await call('POST', '/v1/messages', { key, body: { to: 'abc', body: 'hi' } })).status, 400);
r = await call('POST', '/v1/messages', { key, body: { to: '+91 98765-43210', body: 'Promo!' } });
assert.equal(r.status, 202);
assert.equal(r.json.status, 'pending');
const msgId = r.json.id;

r = await call('GET', '/device/poll', { token: dev });
assert.equal(r.json.messages.length, 1);
assert.equal(r.json.messages[0].address, '+919876543210');

// long-poll wakes up on new message
const waiting = call('GET', '/device/poll', { token: dev });
await new Promise((x) => setTimeout(x, 200));
await call('POST', '/v1/messages', { key, body: { to: '+14155550123', body: 'wake' } });
assert.equal((await waiting).json.messages[0].body, 'wake');

await call('POST', '/device/status', { token: dev, body: { id: msgId, status: 'sent' } });
await call('POST', '/device/status', { token: dev, body: { id: msgId, status: 'delivered' } });
await call('POST', '/device/status', { token: dev, body: { id: msgId, status: 'sent' } }); // late, ignored
assert.equal((await call('GET', `/v1/messages/${msgId}`, { key })).json.status, 'delivered');

r = await call('POST', '/device/incoming', { token: dev, body: { from: '+919999999999', body: 'STOP' } });
assert.equal(r.status, 201);
assert.equal((await call('GET', '/v1/messages?direction=in', { key })).json[0].body, 'STOP');

// OTP flow: read the code out of the queued SMS like the phone would
r = await call('POST', '/v1/otp/send', { key, body: { to: '+919876543210' } });
assert.equal(r.status, 202);
const otpId = r.json.otp_id;
const otpSms = (await call('GET', '/device/poll', { token: dev })).json.messages.find((m) => /verification code/.test(m.body));
const code = otpSms.body.match(/\d{6}/)[0];
assert.equal((await call('POST', '/v1/otp/verify', { key, body: { otp_id: otpId, code: '000000' === code ? '111111' : '000000' } })).status, 400);
assert.equal((await call('POST', '/v1/otp/verify', { key, body: { otp_id: otpId, code } })).json.valid, true);
assert.equal((await call('POST', '/v1/otp/verify', { key, body: { otp_id: otpId, code } })).status, 400); // single use

await new Promise((x) => setTimeout(x, 300));
const events = hooks.map((h) => h.event);
assert.deepEqual(events.filter((e) => e !== 'sms.received').sort(), ['sms.delivered', 'sms.sent']);
assert.ok(events.includes('sms.received'));
assert.match(hooks[0].sig, /^sha256=[0-9a-f]{64}$/);

// added for the built-in version: duplicate account, store-style token, revoked key, device removal
assert.equal((await call('POST', '/sms-gateway/api/auth/register', { body: { email: 'A@b.co', password: 'password123' } })).status, 409);
const storeToken = (await import('jsonwebtoken')).default.sign({ sub: 'someone' }, process.env.JWT_SECRET);
assert.equal((await call('GET', '/sms-gateway/api/keys', { token: storeToken })).status, 401);
const [dev1] = (await call('GET', '/sms-gateway/api/devices', { token: session })).json;
assert.equal(dev1.online, true);
await call('DELETE', `/sms-gateway/api/devices/${dev1.id}`, { token: session });
assert.equal((await call('GET', '/device/poll', { token: dev })).status, 401);
const [keyRow] = (await call('GET', '/sms-gateway/api/keys', { token: session })).json;
await call('DELETE', `/sms-gateway/api/keys/${keyRow.id}`, { token: session });
assert.equal((await call('GET', '/v1/devices', { key })).status, 401);

console.log('smoke test passed');
server.close(); hookServer.close();
await dropTestData();
await mongoose.disconnect();
process.exit(0);
