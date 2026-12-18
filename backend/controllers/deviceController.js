import DeviceToken from '../models/DeviceToken.js';
import asyncHandler from '../utils/asyncHandler.js';
import { pushEnabled } from '../realtime/push.js';

const PLATFORMS = ['android', 'ios'];
const validToken = (token) => typeof token === 'string' && token.trim().length >= 20 && token.trim().length <= 4096;

// Called by the staff app after the phone gets its push token, and again on every sign-in: the token is
// re-bound to whoever is signed in now, so a phone handed to someone else stops alerting the old account.
export const registerDevice = asyncHandler(async (req, res) => {
  const { token, platform = 'android' } = req.body || {};
  if (!validToken(token)) return res.status(400).json({ message: 'A valid push token is required.' });
  if (!PLATFORMS.includes(platform)) return res.status(400).json({ message: 'Choose a valid platform.' });
  await DeviceToken.findOneAndUpdate(
    { token: token.trim() },
    { $set: { user: req.user._id, platform } },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true },
  );
  res.status(201).json({ registered: true, pushEnabled: pushEnabled() });
});

// Called on sign-out, while the session is still valid. Only the signed-in account's own token is removed.
export const unregisterDevice = asyncHandler(async (req, res) => {
  const { token } = req.body || {};
  if (!validToken(token)) return res.status(400).json({ message: 'A valid push token is required.' });
  await DeviceToken.deleteOne({ token: token.trim(), user: req.user._id });
  res.json({ registered: false });
});
