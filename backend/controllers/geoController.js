import asyncHandler from '../utils/asyncHandler.js';
import { lookupPincode, reverseGeocode } from '../utils/geocode.js';

// GET /api/geo/reverse?lat=&lng= — the area, city and pincode at a map pin.
export const reverse = asyncHandler(async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!req.query.lat || !req.query.lng || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return res.status(400).json({ message: 'Send a valid location.' });
  res.json({ place: await reverseGeocode(lat, lng) });
});

// GET /api/geo/pincode/:pincode — the post office areas and region of a pincode.
export const pincode = asyncHandler(async (req, res) => {
  const { pincode: value } = req.params;
  if (!/^[1-9]\d{5}$/.test(value)) return res.status(400).json({ message: 'Enter a valid 6-digit pincode.' });
  const found = await lookupPincode(value);
  if (!found) return res.status(404).json({ message: 'We could not find this pincode. Please check it.' });
  res.json(found);
});
