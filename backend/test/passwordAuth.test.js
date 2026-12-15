import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import bcrypt from 'bcrypt';
import User from '../models/User.js';
import { login, register } from '../controllers/authController.js';
import { passwordProblem } from '../utils/passwordPolicy.js';

process.env.JWT_SECRET ||= 'test-secret';

function run(handler, body) {
  return new Promise((resolve, reject) => {
    const res = { status(code) { this.code = code; return this; }, json(payload) { resolve({ status: this.code ?? 200, body: payload }); return this; }, cookie() { return this; } };
    handler({ body, headers: {}, get: () => undefined }, res, reject);
  });
}

describe('customer password rule', () => {
  it('needs 6+ characters with letters and numbers', () => {
    for (const bad of ['', 'abc12', 'abcdef', '123456', 'ab 12', undefined]) assert.ok(passwordProblem(bad), String(bad));
    for (const good of ['abc123', 'Janai2026', '1a2b3c']) assert.equal(passwordProblem(good), null, good);
  });
});

describe('register', () => {
  const body = (extra = {}) => ({ firstName: 'A', lastName: 'B', mobile: '9876500000', password: 'abc123', confirmPassword: 'abc123', ...extra });
  const stub = ({ exists = async () => null } = {}) => {
    const original = { exists: User.exists, create: User.create };
    const created = [];
    User.exists = exists;
    User.create = async (payload) => { created.push(payload); return { ...payload, id: 'u1', _id: 'u1', role: 'customer', toSafeJSON: () => ({ ...payload, password: undefined }) }; };
    return { created, restore: () => Object.assign(User, original) };
  };

  it('rejects weak passwords, mismatches and bad mobiles without creating an account', async () => {
    const s = stub();
    try {
      assert.equal((await run(register, body({ password: 'abcdef', confirmPassword: 'abcdef' }))).status, 400);
      assert.equal((await run(register, body({ password: 'abc12', confirmPassword: 'abc12' }))).status, 400);
      assert.equal((await run(register, body({ confirmPassword: 'abc124' }))).status, 400);
      assert.equal((await run(register, body({ mobile: '12345' }))).status, 400);
      assert.equal(s.created.length, 0);
    } finally { s.restore(); }
  });

  it('refuses a mobile number that already has a customer account', async () => {
    const s = stub({ exists: async (filter) => (filter.phone ? { _id: 'x' } : null) });
    try {
      assert.equal((await run(register, body())).status, 409);
      assert.equal(s.created.length, 0);
    } finally { s.restore(); }
  });

  it('creates the account with the normalised 10-digit mobile', async () => {
    const s = stub();
    try {
      const result = await run(register, body({ mobile: '+91 98765 00000' }));
      assert.equal(result.status, 201);
      assert.equal(s.created[0].phone, '9876500000');
    } finally { s.restore(); }
  });
});

describe('login', () => {
  it('signs in by mobile or email with the right password, and rejects the wrong one', async () => {
    const hash = await bcrypt.hash('abc123', 4);
    const original = User.findOne;
    const filters = [];
    User.findOne = (filter) => { filters.push(filter); return { select: async () => ({ id: 'u1', _id: 'u1', role: 'customer', password: hash, toSafeJSON: () => ({}) }) }; };
    try {
      assert.equal((await run(login, { identifier: '9876500000', password: 'abc123' })).status, 200);
      assert.equal((await run(login, { identifier: 'A@B.co', password: 'abc123' })).status, 200);
      assert.equal((await run(login, { identifier: '9876500000', password: 'wrong1' })).status, 401);
      assert.equal((await run(login, { identifier: '123', password: 'abc123' })).status, 400);
      assert.ok(filters.every((filter) => filter.role === 'customer'));
      assert.deepEqual(filters[1].email, 'a@b.co');
    } finally { User.findOne = original; }
  });
});
