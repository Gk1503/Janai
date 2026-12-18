// Push notifications to the staff app through Firebase Cloud Messaging (HTTP v1 API). Optional: set
// FCM_SERVICE_ACCOUNT_FILE to the path of the Firebase service-account JSON file to turn it on. Without
// it every function here is a no-op, and the app still gets live updates while it is open.
import { readFileSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import DeviceToken from '../models/DeviceToken.js';
import User from '../models/User.js';
import { hasPermission } from '../config/permissions.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
// The Android notification channel the app creates at start-up (high importance, with sound).
export const ALERT_CHANNEL_ID = 'janai_alerts';
const CONCURRENCY = 5;

let credentials; // undefined: not read yet; null: push is off
let accessToken = null; // { value, expiresAt }

function loadCredentials() {
  if (credentials !== undefined) return credentials;
  const file = process.env.FCM_SERVICE_ACCOUNT_FILE;
  credentials = null;
  if (!file) return credentials;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed.client_email && parsed.private_key && parsed.project_id) {
      credentials = { clientEmail: parsed.client_email, privateKey: parsed.private_key, projectId: parsed.project_id };
    } else {
      console.warn('Push notifications are off: the FCM service-account file is missing client_email, private_key or project_id.');
    }
  } catch {
    console.warn('Push notifications are off: FCM_SERVICE_ACCOUNT_FILE could not be read as JSON.');
  }
  return credentials;
}

export const pushEnabled = () => Boolean(loadCredentials());

async function getAccessToken(creds, fetchImpl) {
  if (accessToken && accessToken.expiresAt - 60_000 > Date.now()) return accessToken.value;
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt.sign({ iss: creds.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }, creds.privateKey, { algorithm: 'RS256' });
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
  });
  if (!response.ok) throw new Error(`FCM auth failed [${response.status}]`);
  const data = await response.json();
  accessToken = { value: data.access_token, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
  return accessToken.value;
}

// FCM data values must be strings.
export function buildFcmMessage(token, { title, body, data = {} }) {
  return {
    message: {
      token,
      notification: { title, body },
      data: Object.fromEntries(Object.entries(data).filter(([, value]) => value != null).map(([key, value]) => [key, String(value)])),
      android: { priority: 'HIGH', notification: { channel_id: ALERT_CHANNEL_ID, sound: 'default' } },
    },
  };
}

// FCM answers 404 (UNREGISTERED) for an uninstalled app or a rotated token, and 400 for a malformed
// one; neither will ever succeed again, so the token is dropped.
const isDeadToken = (status, payload) => status === 404 || (status === 400 && /registration token|UNREGISTERED|INVALID_ARGUMENT/i.test(JSON.stringify(payload || {})));

/**
 * Accounts to notify: the owner always; active staff holding any permission in `audience`; plus the
 * explicit `recipients`. Accounts with a forced password change pending are skipped, as everywhere else.
 */
export async function resolvePushUserIds({ audience = [], recipients = [] }) {
  const conditions = [{ role: 'admin' }];
  if (audience.length) conditions.push({ role: 'staff', permissions: { $in: audience } });
  const users = await User.find({ isActive: { $ne: false }, mustChangePassword: { $ne: true }, $or: conditions }).select('role permissions isActive').lean();
  const fromAudience = users.filter((user) => user.role === 'admin' || audience.some((permission) => hasPermission(user, permission)));
  return [...new Set([...fromAudience.map((user) => String(user._id)), ...recipients.map(String)])];
}

/** Sends one notification to every registered phone of the given accounts. Never throws. */
export async function sendPush(userIds, notification, { fetchImpl = globalThis.fetch } = {}) {
  const creds = loadCredentials();
  if (!creds || !userIds.length) return { sent: 0, skipped: true };
  try {
    const devices = await DeviceToken.find({ user: { $in: userIds } }).select('token').lean();
    if (!devices.length) return { sent: 0 };
    const bearer = await getAccessToken(creds, fetchImpl);
    const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/messages:send`;
    let sent = 0;
    const queue = [...devices];
    const worker = async () => {
      for (let device = queue.shift(); device; device = queue.shift()) {
        const response = await fetchImpl(url, {
          method: 'POST',
          headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
          body: JSON.stringify(buildFcmMessage(device.token, notification)),
        }).catch(() => null);
        if (response?.ok) { sent += 1; continue; }
        if (!response) continue;
        const payload = await response.json().catch(() => null);
        if (isDeadToken(response.status, payload)) await DeviceToken.deleteOne({ token: device.token }).catch(() => {});
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, devices.length) }, worker));
    return { sent };
  } catch (error) {
    // Never logs a token, a message body or a credential.
    console.warn(`Push notification not sent (${error?.message || error?.name || 'Error'}).`);
    return { sent: 0, error: true };
  }
}

// For tests.
export function __resetPushForTests(value) {
  credentials = value;
  accessToken = null;
}
