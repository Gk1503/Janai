import mongoose from 'mongoose';
import Activity from '../models/Activity.js';
import asyncHandler from '../utils/asyncHandler.js';
import { permissionsOf } from '../config/permissions.js';
import { presentActivity } from '../realtime/publish.js';

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

// The owner sees every entry; staff see entries for permissions they hold now (not when the entry was
// written) and entries addressed to them, so a permission the owner removes hides its history too.
export function activityFilterFor(user) {
  if (user.role === 'admin') return {};
  return { $or: [{ audience: { $in: [...permissionsOf(user)] } }, { recipients: user._id }] };
}

export const listActivity = asyncHandler(async (req, res) => {
  const requested = Number.parseInt(req.query.limit, 10);
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, MAX_LIMIT) : DEFAULT_LIMIT;
  const filter = activityFilterFor(req.user);
  if (req.query.before !== undefined) {
    if (!mongoose.isValidObjectId(req.query.before)) return res.status(400).json({ message: 'Invalid activity cursor.' });
    filter._id = { $lt: new mongoose.Types.ObjectId(String(req.query.before)) };
  }
  // One extra row says whether an older page exists, without a separate count query.
  const rows = await Activity.find(filter).sort({ _id: -1 }).limit(limit + 1).lean();
  res.json({ activities: rows.slice(0, limit).map(presentActivity), hasMore: rows.length > limit });
});
