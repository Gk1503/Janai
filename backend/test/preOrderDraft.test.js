import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import PreOrderDraft from '../models/PreOrderDraft.js';
import { getDraft, parseDraftItems, saveDraft } from '../controllers/preOrderDraftController.js';

const ID_A = '64b7f0c2a1b2c3d4e5f60718';
const ID_B = '64b7f0c2a1b2c3d4e5f60719';

function run(handler, body = {}) {
  return new Promise((resolve, reject) => {
    const res = { status(code) { this.code = code; return this; }, json(payload) { resolve({ status: this.code ?? 200, body: payload }); return this; } };
    handler({ body, user: { id: 'u1' } }, res, reject);
  });
}

describe('parseDraftItems', () => {
  it('keeps valid items, merges a repeated product and rounds quantities', () => {
    const { items, error } = parseDraftItems([{ productId: ID_A, quantity: 1.00049 }, { productId: ID_B, quantity: 2 }, { productId: ID_A, quantity: 3 }]);
    assert.equal(error, undefined);
    assert.deepEqual(items, [{ product: ID_A, quantity: 3 }, { product: ID_B, quantity: 2 }]);
  });

  it('rejects a bad list, product id or quantity', () => {
    for (const input of ['x', null, [{ productId: 'nope', quantity: 1 }], [{ productId: ID_A, quantity: 0 }], [{ productId: ID_A, quantity: -2 }], [{ productId: ID_A, quantity: 'abc' }], [{ productId: ID_A, quantity: 1e9 }]]) {
      assert.ok(parseDraftItems(input).error, JSON.stringify(input));
    }
  });
});

describe('pre-order draft controller', () => {
  it('saves the basket for the signed-in customer and returns it', async () => {
    const original = PreOrderDraft.findOneAndUpdate;
    let call;
    PreOrderDraft.findOneAndUpdate = (filter, update) => { call = { filter, update }; return { lean: async () => ({ items: update.$set.items }) }; };
    try {
      const result = await run(saveDraft, { items: [{ productId: ID_A, quantity: 2 }] });
      assert.deepEqual(call.filter, { user: 'u1' });
      assert.deepEqual(result.body, { draft: { items: [{ productId: ID_A, quantity: 2 }] } });
    } finally { PreOrderDraft.findOneAndUpdate = original; }
  });

  it('clears the draft for an empty list and answers 400 for a bad one', async () => {
    const original = PreOrderDraft.deleteOne;
    let cleared;
    PreOrderDraft.deleteOne = async (filter) => { cleared = filter; };
    try {
      assert.deepEqual((await run(saveDraft, { items: [] })).body, { draft: { items: [] } });
      assert.deepEqual(cleared, { user: 'u1' });
      assert.equal((await run(saveDraft, { items: [{ productId: 'bad', quantity: 1 }] })).status, 400);
    } finally { PreOrderDraft.deleteOne = original; }
  });

  it('returns an empty draft when none is saved, else the saved items', async () => {
    const original = PreOrderDraft.findOne;
    try {
      PreOrderDraft.findOne = () => ({ lean: async () => null });
      assert.deepEqual((await run(getDraft)).body, { draft: { items: [] } });
      PreOrderDraft.findOne = () => ({ lean: async () => ({ items: [{ product: ID_B, quantity: 1.5 }] }) });
      assert.deepEqual((await run(getDraft)).body, { draft: { items: [{ productId: ID_B, quantity: 1.5 }] } });
    } finally { PreOrderDraft.findOne = original; }
  });
});
