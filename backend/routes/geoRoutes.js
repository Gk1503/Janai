import { Router } from 'express';
import { pincode, reverse } from '../controllers/geoController.js';

// Public: the delivery pincode prompt uses these before sign-in too. Each lookup calls a free outside
// service with tight limits, so one client is held to a modest number of lookups.
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 60;
const hits = new Map();

export function geoLimiter(req, res, next) {
  const now = Date.now();
  const key = req.ip || 'unknown';
  let entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    if (hits.size > 5000) for (const [mapKey, value] of hits) if (value.resetAt <= now) hits.delete(mapKey);
    entry = { count: 0, resetAt: now + WINDOW_MS };
    hits.set(key, entry);
  }
  entry.count += 1;
  if (entry.count > MAX_PER_WINDOW) {
    res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
    return res.status(429).json({ message: 'Too many location lookups. Please type your address or try again in a few minutes.' });
  }
  return next();
}

export const resetGeoLimiter = () => hits.clear();

const router = Router();
router.use(geoLimiter);
router.get('/reverse', reverse);
router.get('/pincode/:pincode', pincode);

export default router;
