import crypto from 'node:crypto';
import LoginOtp, { OTP_PURPOSES } from '../models/LoginOtp.js';
import User from '../models/User.js';
import asyncHandler from '../utils/asyncHandler.js';
import { hasPermission } from '../config/permissions.js';
import { sendAuth } from '../utils/token.js';

const OTP_LENGTH = 4;
const OTP_TTL_MS = 5 * 60_000;
const COOLDOWN_MS = 30_000;
const WINDOW_MS = 10 * 60_000;
const MAX_SENDS = 5;
const MAX_RESENDS = 5;
// Keyed by `${purpose}:${mobile}`, so a customer login attempt and a delivery login attempt for the
// same mobile number never share a cooldown, send count or window.
const requests = new Map();

function normalizeMobile(value) {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/\D/g, '');
  const mobile = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(mobile) ? mobile : null;
}

function phoneVariants(mobile) {
  return [mobile, `+91${mobile}`, `91${mobile}`, `+91 ${mobile}`];
}

function rateKey(purpose, mobile) {
  return `${purpose}:${mobile}`;
}

function requestState(purpose, mobile) {
  const key = rateKey(purpose, mobile);
  const now = Date.now();
  let state = requests.get(key);
  if (!state || now - state.windowStart >= WINDOW_MS) {
    state = { windowStart: now, lastRequest: 0, sendCount: 0, resendCount: 0, sent: false };
    requests.set(key, state);
  }
  if (state.lastRequest && now - state.lastRequest < COOLDOWN_MS) {
    return { error: `Please wait ${Math.ceil((COOLDOWN_MS - (now - state.lastRequest)) / 1000)} seconds before trying again.` };
  }
  return { state, now };
}

// Calls the self-hosted SMS gateway, which generates, sends and verifies the OTP.
async function callGateway(path, body, method = 'POST') {
  const { SMS_GATEWAY_URL: baseUrl, SMS_GATEWAY_KEY: apiKey } = process.env;
  if (!baseUrl || !apiKey) {
    const error = new Error('SMS login is not configured yet. Please contact support.');
    error.statusCode = 503;
    throw error;
  }
  let response;
  try {
    response = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
      method,
      headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (cause) {
    console.error(`SMS gateway unreachable at ${baseUrl}: ${cause.message}`);
    const error = new Error('SMS service is temporarily unavailable. Please try again.');
    error.statusCode = 502;
    throw error;
  }
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

function gatewayFailure(status, data) {
  console.error(`SMS gateway returned ${status}: ${JSON.stringify(data).slice(0, 300)}`);
  const error = new Error(status === 409
    ? 'SMS service is offline right now. Please try again shortly.'
    : 'SMS service could not process this request. Please try again.');
  error.statusCode = status === 429 ? 429 : status === 409 ? 503 : 502;
  return error;
}

// Customers only: owner and staff accounts must not be able to sign in with an SMS code meant for a
// customer login.
function findRegisteredCustomer(mobile) {
  return User.findOne({ role: 'customer', phone: { $in: phoneVariants(mobile) } });
}

// A delivery-eligible staff account: active, role 'staff', and currently holding delivery:view. Any
// other account (customer, owner, inactive staff, staff without delivery:view) simply never matches,
// and the caller reports exactly the same generic "not found" response for all of those cases so this
// endpoint can't be used to enumerate which accounts exist or why one doesn't qualify.
function findEligibleDeliveryStaff(mobile) {
  return User.findOne({ role: 'staff', isActive: true, phone: { $in: phoneVariants(mobile) }, permissions: 'delivery:view' });
}

async function eligibleMobile(req, res, { findAccount, notFoundMessage, notFoundStatus = 404 }) {
  const mobile = normalizeMobile(req.body.mobile);
  if (!mobile) {
    res.status(400).json({ message: 'Enter a valid 10-digit Indian mobile number.' });
    return null;
  }
  const user = await findAccount(mobile);
  if (!user) {
    res.status(notFoundStatus).json({ message: notFoundMessage });
    return null;
  }
  return { mobile, user };
}

// The gateway queues SMS even when its phone is offline, so check first and fail with a clear message
// instead of telling the user an OTP was sent that will never arrive.
async function assertGatewayPhoneOnline() {
  const { status, data } = await callGateway('/v1/devices', undefined, 'GET');
  if (status !== 200) throw gatewayFailure(status, data);
  if (!Array.isArray(data) || !data.some((device) => device.online)) {
    console.error('SMS gateway has no online phone. Open the gateway app and press Start gateway.');
    const error = new Error('SMS service is offline right now. Please try again shortly.');
    error.statusCode = 503;
    throw error;
  }
}

async function issueOtp(mobile, purpose, message) {
  await assertGatewayPhoneOnline();
  const { status, data } = await callGateway('/v1/otp/send', { to: `+91${mobile}`, message, length: OTP_LENGTH });
  if (status !== 202 || !data.otp_id) throw gatewayFailure(status, data);
  await LoginOtp.findOneAndUpdate(
    { mobile, purpose },
    { otpId: data.otp_id, expiresAt: new Date(Date.now() + OTP_TTL_MS) },
    { upsert: true },
  );
}

function makeSendOtp({ purpose, findAccount, notFoundMessage, notFoundStatus, message, successMessage }) {
  return asyncHandler(async (req, res) => {
    const result = await eligibleMobile(req, res, { findAccount, notFoundMessage, notFoundStatus });
    if (!result) return;
    const { mobile } = result;
    const rate = requestState(purpose, mobile);
    if (rate.error) return res.status(429).json({ message: rate.error });
    if (rate.state.sendCount >= MAX_SENDS) return res.status(429).json({ message: 'You have reached the OTP request limit. Please try again in 10 minutes.' });
    rate.state.lastRequest = rate.now;
    try {
      await issueOtp(mobile, purpose, message);
      rate.state.sendCount += 1;
      rate.state.sent = true;
      return res.json({ message: successMessage, mobile });
    } catch (error) {
      rate.state.lastRequest = 0;
      throw error;
    }
  });
}

function makeResendOtp({ purpose, findAccount, notFoundMessage, notFoundStatus, message }) {
  return asyncHandler(async (req, res) => {
    const result = await eligibleMobile(req, res, { findAccount, notFoundMessage, notFoundStatus });
    if (!result) return;
    const { mobile } = result;
    const rate = requestState(purpose, mobile);
    if (rate.error) return res.status(429).json({ message: rate.error });
    if (rate.state.resendCount >= MAX_RESENDS) return res.status(429).json({ message: 'You have reached the OTP resend limit. Please try again in 10 minutes.' });
    rate.state.lastRequest = rate.now;
    try {
      await issueOtp(mobile, purpose, message);
      rate.state.resendCount += 1;
    } catch (error) {
      rate.state.lastRequest = 0;
      throw error;
    }
    res.json({ message: 'A new OTP has been sent.', mobile });
  });
}

function makeVerifyOtp({ purpose, findAccount, notFoundMessage, notFoundStatus = 404, validate, onVerified }) {
  return asyncHandler(async (req, res) => {
    // Checked before the code is used up, so a form mistake does not cost the customer their OTP.
    const invalid = validate?.(req.body);
    if (invalid) return res.status(400).json({ message: invalid });
    const mobile = normalizeMobile(req.body.mobile);
    const otp = typeof req.body.otp === 'string' ? req.body.otp.trim() : '';
    if (!mobile) return res.status(400).json({ message: 'Enter a valid 10-digit Indian mobile number.' });
    if (otp.length !== OTP_LENGTH || !/^\d+$/.test(otp)) return res.status(400).json({ message: `Enter the ${OTP_LENGTH}-digit OTP.` });
    const user = await findAccount(mobile);
    if (!user) return res.status(notFoundStatus).json({ message: notFoundMessage });
    const record = await LoginOtp.findOne({ mobile, purpose });
    if (!record || record.expiresAt < new Date()) return res.status(401).json({ message: 'Invalid or expired OTP. Please try again.' });
    const { status, data } = await callGateway('/v1/otp/verify', { otp_id: record.otpId, code: otp });
    if (status === 400) return res.status(401).json({ message: 'Invalid or expired OTP. Please try again.' });
    if (status !== 200) throw gatewayFailure(status, data);
    if (data.valid !== true) return res.status(401).json({ message: 'Invalid or expired OTP. Please try again.' });
    await record.deleteOne();
    requests.delete(rateKey(purpose, mobile));
    return onVerified(res, user, { body: req.body, mobile });
  });
}

const CUSTOMER_NOT_FOUND = 'No account found with this mobile number. Please register first.';
// One template for every OTP login. {code} is replaced by the gateway. Override with SMS_OTP_TEMPLATE in .env
// to change the wording without touching code (some carriers filter certain OTP-style words).
const OTP_MESSAGE = process.env.SMS_OTP_TEMPLATE || 'Welcome to Janai. Use {code} to continue.';
// Deliberately generic: the same response whether the number belongs to no account, a customer, an
// owner, an inactive staff account, or an active staff account without delivery:view.
const DELIVERY_NOT_FOUND = 'No delivery staff account found with this mobile number.';

export const sendLoginOtp = makeSendOtp({
  purpose: OTP_PURPOSES.CUSTOMER_LOGIN,
  findAccount: findRegisteredCustomer,
  notFoundMessage: CUSTOMER_NOT_FOUND,
  message: OTP_MESSAGE,
  successMessage: 'OTP sent successfully.',
});

export const resendLoginOtp = makeResendOtp({
  purpose: OTP_PURPOSES.CUSTOMER_LOGIN,
  findAccount: findRegisteredCustomer,
  notFoundMessage: CUSTOMER_NOT_FOUND,
  message: OTP_MESSAGE,
});

export const verifyLoginOtp = makeVerifyOtp({
  purpose: OTP_PURPOSES.CUSTOMER_LOGIN,
  findAccount: findRegisteredCustomer,
  notFoundMessage: CUSTOMER_NOT_FOUND,
  onVerified: (res, user) => sendAuth(res, user),
});

export const sendDeliveryOtp = makeSendOtp({
  purpose: OTP_PURPOSES.DELIVERY_LOGIN,
  findAccount: findEligibleDeliveryStaff,
  notFoundMessage: DELIVERY_NOT_FOUND,
  message: OTP_MESSAGE,
  successMessage: 'OTP sent successfully.',
});

export const resendDeliveryOtp = makeResendOtp({
  purpose: OTP_PURPOSES.DELIVERY_LOGIN,
  findAccount: findEligibleDeliveryStaff,
  notFoundMessage: DELIVERY_NOT_FOUND,
  message: OTP_MESSAGE,
});

export const verifyDeliveryOtp = makeVerifyOtp({
  purpose: OTP_PURPOSES.DELIVERY_LOGIN,
  findAccount: findEligibleDeliveryStaff,
  notFoundMessage: DELIVERY_NOT_FOUND,
  // Re-fetched and rechecked fresh right before the session is issued, in case the account was
  // deactivated or lost delivery:view in the time between this OTP being sent and verified.
  onVerified: async (res, user) => {
    const fresh = await User.findById(user._id);
    if (!fresh || fresh.role !== 'staff' || fresh.isActive === false || !hasPermission(fresh, 'delivery:view')) {
      return res.status(403).json({ message: 'This account can no longer sign in as delivery staff.' });
    }
    fresh.lastLoginAt = new Date();
    await fresh.save();
    return sendAuth(res, fresh);
  },
});

// Registration: the account is created only after the OTP sent to the mobile number is verified. There
// is no customer password; one mobile number holds one customer account.
const ALREADY_REGISTERED = 'An account with this mobile number already exists. Please sign in.';
const isText = (value) => typeof value === 'string' && value.trim();
const trimmedEmail = (body) => (typeof body.email === 'string' ? body.email.trim() : '');

function registrationError(body) {
  if (![body.firstName, body.lastName].every(isText)) return 'Complete all required fields.';
  const email = trimmedEmail(body);
  return email && !/^\S+@\S+\.\S+$/.test(email) ? 'Enter a valid email address.' : null;
}

// Truthy only while the number is still free.
async function findFreeMobile(mobile) {
  return (await findRegisteredCustomer(mobile)) ? null : { mobile };
}

const registration = {
  purpose: OTP_PURPOSES.REGISTER,
  findAccount: findFreeMobile,
  notFoundMessage: ALREADY_REGISTERED,
  notFoundStatus: 409,
  message: OTP_MESSAGE,
};

export const sendRegisterOtp = makeSendOtp({ ...registration, successMessage: 'OTP sent successfully.' });

export const resendRegisterOtp = makeResendOtp(registration);

export const register = makeVerifyOtp({
  ...registration,
  validate: registrationError,
  onVerified: async (res, _account, { body, mobile }) => {
    const email = trimmedEmail(body);
    if (email && await User.exists({ email: email.toLowerCase() })) return res.status(409).json({ message: 'An account with this email already exists.' });
    // The schema requires a password; customers sign in by OTP, so this one is random and never shared.
    const payload = { firstName: body.firstName, lastName: body.lastName, phone: mobile, password: crypto.randomBytes(32).toString('hex') };
    // Omitted entirely when not provided, so the email_unique_when_present index never sees it.
    if (email) payload.email = email;
    return sendAuth(res, await User.create(payload), 201);
  },
});
