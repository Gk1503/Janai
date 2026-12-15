import crypto from 'node:crypto';
import User from '../models/User.js';
import PasswordReset from '../models/PasswordReset.js';
import asyncHandler from '../utils/asyncHandler.js';
import { passwordProblem } from '../utils/passwordPolicy.js';
import { isMailConfigured, sendMail } from '../utils/mailer.js';

const CODE_LENGTH = 6;
const CODE_TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 60_000;
const WINDOW_MS = 10 * 60_000;
const MAX_SENDS = 5;
// Per-process, keyed by email. Resets on restart, which is fine for a single instance.
const requests = new Map();

const GENERIC_SENT = 'If a Janai account uses this email, a reset code has been sent to it.';
const INVALID_CODE = 'Invalid or expired code. Please request a new one.';
const normalizeEmail = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const validEmail = (email) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

function hashCode(email, code) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET || '').update(`${email}:${code}`).digest('hex');
}

function throttle(email) {
  const now = Date.now();
  let state = requests.get(email);
  if (!state || now - state.windowStart >= WINDOW_MS) state = { windowStart: now, last: 0, count: 0 };
  requests.set(email, state);
  if (state.last && now - state.last < COOLDOWN_MS) return `Please wait ${Math.ceil((COOLDOWN_MS - (now - state.last)) / 1000)} seconds before trying again.`;
  if (state.count >= MAX_SENDS) return 'Too many reset requests. Please try again in 10 minutes.';
  state.last = now;
  state.count += 1;
  return null;
}

// Step 1: email a 6-digit code. Answers the same whether or not the email belongs to an account, so this
// endpoint can't be used to find out who has one. Customers only; owner and staff accounts are never reset here.
export const requestPasswordReset = asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!validEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
  if (!isMailConfigured()) return res.status(503).json({ message: 'Email service is not set up yet. Please contact Janai support.' });
  const wait = throttle(email);
  if (wait) return res.status(429).json({ message: wait });

  const user = await User.findOne({ email, role: 'customer' });
  if (user) {
    const code = String(crypto.randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
    await PasswordReset.findOneAndUpdate(
      { email },
      { codeHash: hashCode(email, code), attempts: 0, expiresAt: new Date(Date.now() + CODE_TTL_MS) },
      { upsert: true },
    );
    try {
      await sendMail({
        to: email,
        subject: 'Your Janai password reset code',
        text: `Your Janai password reset code is ${code}.\n\nIt expires in ${CODE_TTL_MS / 60_000} minutes. If you did not ask for this, you can ignore this email.`,
      });
    } catch (error) {
      console.error(`Password reset email failed: ${error.message}`);
      await PasswordReset.deleteOne({ email });
      return res.status(502).json({ message: 'We could not send the email right now. Please try again shortly.' });
    }
  }
  return res.json({ message: GENERIC_SENT });
});

// Step 2: check the code and set the new password. The password rule is checked before the code is used,
// so a typo in the new password does not cost the customer their code.
export const resetPassword = asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
  const { newPassword, confirmPassword } = req.body;
  if (!validEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ message: `Enter the ${CODE_LENGTH}-digit code from your email.` });
  const problem = passwordProblem(newPassword);
  if (problem) return res.status(400).json({ message: problem });
  if (newPassword !== confirmPassword) return res.status(400).json({ message: 'Passwords do not match.' });

  // Counting the attempt in the same operation stops parallel guesses slipping past the limit.
  const record = await PasswordReset.findOneAndUpdate(
    { email, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
  );
  if (!record) return res.status(400).json({ message: INVALID_CODE });
  const expected = Buffer.from(record.codeHash);
  const given = Buffer.from(hashCode(email, code));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return res.status(400).json({ message: INVALID_CODE });

  const user = await User.findOne({ email, role: 'customer' });
  await PasswordReset.deleteOne({ email });
  if (!user) return res.status(400).json({ message: INVALID_CODE });
  user.password = newPassword; // hashed by the model's pre-save hook
  user.mustChangePassword = false;
  await user.save();
  requests.delete(email);
  return res.json({ message: 'Password updated. You can now sign in.' });
});
