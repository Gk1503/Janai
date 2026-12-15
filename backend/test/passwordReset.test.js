import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import User from '../models/User.js';
import PasswordReset from '../models/PasswordReset.js';
import { requestPasswordReset, resetPassword } from '../controllers/passwordResetController.js';

process.env.JWT_SECRET = 'test-secret';
const hash = (email, code) => crypto.createHmac('sha256', 'test-secret').update(`${email}:${code}`).digest('hex');

function run(handler, body) {
  return new Promise((resolve, reject) => {
    const res = { status(code) { this.code = code; return this; }, json(payload) { resolve({ status: this.code ?? 200, body: payload }); return this; } };
    handler({ body }, res, reject);
  });
}

// Replaces the models and the SMTP transport with in-memory stand-ins.
function setup({ user = { email: 'a@b.co', role: 'customer', save: async function save() { this.saved = true; } }, record = null } = {}) {
  const original = { findOne: User.findOne, fu: PasswordReset.findOneAndUpdate, del: PasswordReset.deleteOne };
  const state = { upserts: [], deleted: 0, user, record };
  User.findOne = async () => state.user;
  PasswordReset.findOneAndUpdate = async (filter, update) => {
    if (update.$inc) { if (!state.record || state.record.attempts >= 5) return null; state.record.attempts += 1; return state.record; }
    state.upserts.push(update); return null;
  };
  PasswordReset.deleteOne = async () => { state.deleted += 1; };
  return { state, restore: () => { User.findOne = original.findOne; PasswordReset.findOneAndUpdate = original.fu; PasswordReset.deleteOne = original.del; } };
}

describe('requestPasswordReset', () => {
  it('says the same thing for unknown emails and sends nothing', async () => {
    Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_PORT: '1' });
    const s = setup({ user: null });
    try {
      const result = await run(requestPasswordReset, { email: 'nobody@b.co' });
      assert.equal(result.status, 200);
      assert.equal(s.state.upserts.length, 0);
    } finally { s.restore(); }
  });

  it('rejects a bad email and an unconfigured mailer', async () => {
    const s = setup();
    try {
      assert.equal((await run(requestPasswordReset, { email: 'nope' })).status, 400);
      delete process.env.SMTP_HOST;
      assert.equal((await run(requestPasswordReset, { email: 'x@b.co' })).status, 503);
    } finally { s.restore(); }
  });

  it('stores only a hash of the code, and throttles repeat requests', async () => {
    Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_PORT: '1' });
    const s = setup();
    try {
      const first = await run(requestPasswordReset, { email: 'throttle@b.co' });
      // The SMTP port is closed, so delivery fails and the stored code is thrown away again.
      assert.equal(first.status, 502);
      assert.match(s.state.upserts[0].codeHash, /^[0-9a-f]{64}$/);
      assert.equal(s.state.deleted, 1);
      assert.equal((await run(requestPasswordReset, { email: 'throttle@b.co' })).status, 429);
    } finally { s.restore(); }
  });
});

describe('resetPassword', () => {
  const email = 'a@b.co';
  const body = (extra = {}) => ({ email, code: '123456', newPassword: 'abc123', confirmPassword: 'abc123', ...extra });
  const record = (extra = {}) => ({ email, codeHash: hash(email, '123456'), attempts: 0, ...extra });

  it('changes the password with the right code, then removes the code', async () => {
    const s = setup({ record: record() });
    try {
      assert.equal((await run(resetPassword, body())).status, 200);
      assert.equal(s.state.user.password, 'abc123');
      assert.equal(s.state.user.saved, true);
      assert.equal(s.state.deleted, 1);
    } finally { s.restore(); }
  });

  it('rejects a wrong code without touching the password', async () => {
    const s = setup({ record: record() });
    try {
      assert.equal((await run(resetPassword, body({ code: '000000' }))).status, 400);
      assert.equal(s.state.user.password, undefined);
    } finally { s.restore(); }
  });

  it('checks the password rule first, so the code is not used up', async () => {
    const s = setup({ record: record() });
    try {
      assert.equal((await run(resetPassword, body({ newPassword: 'abcdef', confirmPassword: 'abcdef' }))).status, 400);
      assert.equal((await run(resetPassword, body({ confirmPassword: 'abc124' }))).status, 400);
      assert.equal(s.state.record.attempts, 0);
    } finally { s.restore(); }
  });

  it('locks the code after 5 wrong attempts, even for the right code', async () => {
    const s = setup({ record: record() });
    try {
      for (let i = 0; i < 5; i += 1) await run(resetPassword, body({ code: '000000' }));
      assert.equal((await run(resetPassword, body())).status, 400);
      assert.equal(s.state.user.password, undefined);
    } finally { s.restore(); }
  });

  it('rejects when no code is pending', async () => {
    const s = setup({ record: null });
    try { assert.equal((await run(resetPassword, body())).status, 400); } finally { s.restore(); }
  });
});
