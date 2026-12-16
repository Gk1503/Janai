import mongoose from 'mongoose';
import PreOrderDraft from '../models/PreOrderDraft.js';
import asyncHandler from '../utils/asyncHandler.js';

const MAX_ITEMS = 200;
const MAX_QUANTITY = 100000;

// Turns { items: [{ productId, quantity }] } into stored items, or says what is wrong with it.
export function parseDraftItems(input) {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) return { error: 'Send a list of pre-order items.' };
  const byProduct = new Map();
  for (const item of input) {
    const quantity = Math.round(Number(item?.quantity) * 1000) / 1000;
    if (!mongoose.isValidObjectId(item?.productId) || !(quantity > 0) || quantity > MAX_QUANTITY) return { error: 'Choose valid products and quantities.' };
    byProduct.set(String(item.productId), quantity);
  }
  return { items: [...byProduct].map(([product, quantity]) => ({ product, quantity })) };
}

const present = (draft) => ({ items: (draft?.items || []).map((item) => ({ productId: String(item.product), quantity: item.quantity })) });

// GET /api/preorders/draft — the signed-in customer's saved pre-order basket.
export const getDraft = asyncHandler(async (req, res) => {
  res.json({ draft: present(await PreOrderDraft.findOne({ user: req.user.id }).lean()) });
});

// PUT /api/preorders/draft — replaces the saved basket. An empty list clears it.
export const saveDraft = asyncHandler(async (req, res) => {
  const { items, error } = parseDraftItems(req.body?.items);
  if (error) return res.status(400).json({ message: error });
  if (!items.length) {
    await PreOrderDraft.deleteOne({ user: req.user.id });
    return res.json({ draft: { items: [] } });
  }
  const draft = await PreOrderDraft.findOneAndUpdate({ user: req.user.id }, { $set: { items } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  res.json({ draft: present(draft) });
});
