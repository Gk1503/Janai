import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import BulkOrder from '../models/BulkOrder.js';
import Cart from '../models/Cart.js';
import PreOrderDraft from '../models/PreOrderDraft.js';
import LoginOtp from '../models/LoginOtp.js';
import Order from '../models/Order.js';
import PasswordReset from '../models/PasswordReset.js';
import User from '../models/User.js';
import { deleteCustomer } from '../controllers/adminController.js';
import adminRouter from '../routes/adminRoutes.js';
import { requireOwner } from '../middleware/auth.js';

function run(handler, params) {
  return new Promise((resolve, reject) => {
    const res = { status(code) { this.code = code; return this; }, json(payload) { resolve({ status: this.code ?? 200, body: payload }); return this; } };
    handler({ params, body: {}, user: { role: 'admin' } }, res, reject);
  });
}

function setup({ user, orders = false, bulk = false }) {
  const originals = { findById: User.findById, deleteOne: User.deleteOne, updateOne: User.updateOne, order: Order.exists, bulk: BulkOrder.exists, cart: Cart.deleteMany, draft: PreOrderDraft.deleteMany, otp: LoginOtp.deleteMany, reset: PasswordReset.deleteMany };
  const log = { deleted: [], updated: [], cart: 0, otp: [], reset: [] };
  User.findById = async () => user;
  User.deleteOne = async (filter) => { log.deleted.push(filter); };
  User.updateOne = async (filter, update) => { log.updated.push(update); };
  Order.exists = async () => (orders ? { _id: 'o' } : null);
  BulkOrder.exists = async () => (bulk ? { _id: 'b' } : null);
  Cart.deleteMany = async () => { log.cart += 1; };
  PreOrderDraft.deleteMany = async () => {};
  LoginOtp.deleteMany = async (filter) => { log.otp.push(filter); };
  PasswordReset.deleteMany = async (filter) => { log.reset.push(filter); };
  return { log, restore: () => { User.findById = originals.findById; User.deleteOne = originals.deleteOne; User.updateOne = originals.updateOne; Order.exists = originals.order; BulkOrder.exists = originals.bulk; Cart.deleteMany = originals.cart; PreOrderDraft.deleteMany = originals.draft; LoginOtp.deleteMany = originals.otp; PasswordReset.deleteMany = originals.reset; } };
}

const customer = (extra = {}) => ({ _id: 'c1', role: 'customer', phone: '9876500000', email: 'a@b.co', ...extra });

describe('deleteCustomer', () => {
  it('removes a customer with no orders completely, with their cart and pending codes', async () => {
    const s = setup({ user: customer() });
    try {
      const result = await run(deleteCustomer, { id: 'c1' });
      assert.equal(result.status, 200);
      assert.equal(result.body.anonymized, false);
      assert.equal(s.log.deleted.length, 1);
      assert.equal(s.log.cart, 1);
      assert.deepEqual(s.log.otp, [{ mobile: '9876500000' }]);
      assert.deepEqual(s.log.reset, [{ email: 'a@b.co' }]);
    } finally { s.restore(); }
  });

  it('keeps a customer who has orders but wipes their personal details', async () => {
    for (const flags of [{ orders: true }, { bulk: true }]) {
      const s = setup({ user: customer(), ...flags });
      try {
        const result = await run(deleteCustomer, { id: 'c1' });
        assert.equal(result.body.anonymized, true);
        assert.equal(s.log.deleted.length, 0);
        const { $set, $unset } = s.log.updated[0];
        assert.equal($set.phone, '');
        assert.deepEqual($set.addresses, []);
        assert.equal($set.isActive, false);
        assert.ok($set.deletedAt instanceof Date);
        assert.notEqual($set.password, undefined);
        assert.ok('email' in $unset);
      } finally { s.restore(); }
    }
  });

  it('only ever deletes customers: owner, staff, missing and already-deleted accounts are 404', async () => {
    for (const user of [null, customer({ role: 'admin' }), customer({ role: 'staff' }), customer({ deletedAt: new Date() })]) {
      const s = setup({ user });
      try {
        assert.equal((await run(deleteCustomer, { id: 'c1' })).status, 404);
        assert.equal(s.log.deleted.length + s.log.updated.length, 0);
      } finally { s.restore(); }
    }
  });

  it('the route is owner-only', () => {
    const layer = adminRouter.stack.find((entry) => entry.route?.path === '/customers/:id' && entry.route.methods.delete);
    assert.ok(layer);
    assert.ok(layer.route.stack.some((entry) => entry.handle === requireOwner));
  });
});
