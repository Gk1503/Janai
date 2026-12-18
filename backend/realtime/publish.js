// One call for "something happened": tells open screens to refresh, adds a feed entry and, for the
// events that matter, sends a push notification. Like the SMS notifications in
// utils/orderNotifications.js it is fire-and-forget: it never delays a response, and nothing here can
// fail or undo the request that triggered it.
import mongoose from 'mongoose';
import Activity from '../models/Activity.js';
import { getRealtime } from './socketServer.js';
import { audienceRooms, userRoom } from './rooms.js';
import { pushEnabled, resolvePushUserIds, sendPush } from './push.js';

const idOf = (value) => (value && typeof value === 'object' ? (value._id ?? value.id ?? null) : value) ?? null;
const uniqueIds = (values = []) => [...new Set(values.map(idOf).filter(Boolean).map(String))];

export function presentActivity(entry) {
  return {
    id: entry._id ? String(entry._id) : null,
    type: entry.type,
    title: entry.title,
    message: entry.message || '',
    path: entry.path || '',
    ref: entry.ref?.kind ? { kind: entry.ref.kind, id: entry.ref.id ? String(entry.ref.id) : null } : null,
    at: (entry.createdAt ? new Date(entry.createdAt) : new Date()).toISOString(),
  };
}

const dbReady = () => mongoose.connection.readyState === 1;

async function deliver({ topics = [], audience = [], users = [], activity = null }) {
  const io = getRealtime();
  const panelRooms = audienceRooms(audience);
  const personalRooms = uniqueIds(users).map(userRoom);
  if (io && topics.length) io.to([...panelRooms, ...personalRooms]).emit('change', { topics, at: new Date().toISOString() });
  if (!activity) return;

  const recipients = uniqueIds(activity.recipients);
  const fields = {
    type: activity.type, title: activity.title, message: activity.message || '', path: activity.path || '',
    audience, recipients, ref: activity.ref?.kind ? { kind: activity.ref.kind, id: idOf(activity.ref.id) } : undefined,
  };
  // Without a database connection (tests, or a brief outage) the entry is still sent live, just not kept.
  const saved = dbReady() ? await Activity.create(fields).catch(() => null) : null;
  const payload = presentActivity(saved ? saved.toObject() : fields);

  // `alert` asks the app to ring: everyone in the audience for 'audience' events (a new order), only
  // the named recipients for 'recipients' events (a delivery assigned to one rider).
  if (io) {
    const recipientRooms = recipients.map(userRoom);
    const audienceAlert = activity.notify === 'audience';
    if (recipientRooms.length) {
      io.to(panelRooms).except(recipientRooms).emit('activity', { ...payload, alert: audienceAlert });
      io.to(recipientRooms).emit('activity', { ...payload, alert: audienceAlert || activity.notify === 'recipients' });
    } else {
      io.to(panelRooms).emit('activity', { ...payload, alert: audienceAlert });
    }
  }

  if (activity.notify && pushEnabled() && dbReady()) {
    const userIds = activity.notify === 'audience' ? await resolvePushUserIds({ audience, recipients }) : recipients;
    await sendPush(userIds, { title: payload.title, body: payload.message, data: { path: payload.path, type: payload.type, kind: payload.ref?.kind, id: payload.ref?.id } });
  }
}

const inFlight = new Set();

/**
 * @param {object} event
 * @param {string[]} [event.topics]   data sets that changed ('orders', 'delivery', 'bulk', ...); open
 *                                    pages showing them re-fetch quietly
 * @param {string[]} [event.audience] permissions whose holders (and the owner) are told
 * @param {Array}    [event.users]    individual accounts also told (an order's customer and rider)
 * @param {object}   [event.activity] feed entry: { type, title, message, path, ref: { kind, id },
 *                                    recipients, notify: 'audience' | 'recipients' | false }
 */
export function publishLiveEvent(event) {
  if (!event) return Promise.resolve();
  const promise = deliver(event).catch((error) => {
    console.warn(`Live update not delivered (${event.activity?.type || event.topics?.join(',') || 'event'}): ${error?.name || 'Error'}`);
  });
  const tracked = promise.finally(() => { inFlight.delete(tracked); });
  inFlight.add(tracked);
  return promise;
}

export function __flushLiveEventsForTests() {
  return Promise.allSettled([...inFlight]);
}
