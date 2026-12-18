import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import { io as connectClient } from 'socket.io-client';
import Activity from '../models/Activity.js';
import DeviceToken from '../models/DeviceToken.js';
import { OWNER_ROOM, audienceRooms, permissionRoom, roomsFor, userRoom } from '../realtime/rooms.js';
import {
  bulkRequestedEvent, bulkStatusEvent, contactReceivedEvent, customerRegisteredEvent, deliveryAssignedEvent, orderPlacedEvent, orderStatusEvent,
  preOrderCancelledByCustomerEvent,
} from '../realtime/events.js';
import { __closeRealtimeForTests, attachRealtime, resyncUserSockets } from '../realtime/socketServer.js';
import { __flushLiveEventsForTests, publishLiveEvent } from '../realtime/publish.js';
import { __resetPushForTests, buildFcmMessage, sendPush } from '../realtime/push.js';
import { activityFilterFor, listActivity } from '../controllers/activityController.js';
import { registerDevice, unregisterDevice } from '../controllers/deviceController.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-realtime-tests-0123456789';

function run(handler, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ status: this.statusCode, body: payload }); return this; },
    };
    handler(req, res, (error) => resolve({ status: 500, error }));
  });
}

const OWNER = { _id: 'aaaaaaaaaaaaaaaaaaaaaaa1', role: 'admin', isActive: true };
const ORDER_STAFF = { _id: 'aaaaaaaaaaaaaaaaaaaaaaa2', role: 'staff', isActive: true, permissions: ['orders:view', 'orders:update_status'] };
const RIDER = { _id: 'aaaaaaaaaaaaaaaaaaaaaaa3', role: 'staff', isActive: true, firstName: 'Ravi', lastName: 'K', permissions: ['delivery:view', 'delivery:update'] };
const CUSTOMER = { _id: 'aaaaaaaaaaaaaaaaaaaaaaa4', role: 'customer', isActive: true };

describe('realtime rooms', () => {
  it('gives the owner the owner room and staff one room per effective permission', () => {
    assert.deepEqual(roomsFor(OWNER), [userRoom(OWNER._id), OWNER_ROOM]);
    assert.deepEqual(roomsFor(ORDER_STAFF).sort(), [userRoom(ORDER_STAFF._id), permissionRoom('orders:view'), permissionRoom('orders:update_status')].sort());
    assert.deepEqual(roomsFor(CUSTOMER), [userRoom(CUSTOMER._id)]);
  });

  it('ignores a permission whose prerequisite is missing, exactly like the REST checks', () => {
    const rooms = roomsFor({ _id: 'x', role: 'staff', isActive: true, permissions: ['orders:update_status'] });
    assert.deepEqual(rooms, [userRoom('x')]);
  });

  it('keeps an account with a forced password change to its personal room', () => {
    assert.deepEqual(roomsFor({ ...RIDER, mustChangePassword: true }), [userRoom(RIDER._id)]);
    assert.deepEqual(roomsFor({ ...OWNER, mustChangePassword: true }), [userRoom(OWNER._id)]);
  });

  it('gives no rooms at all to a missing, deactivated or deleted account', () => {
    assert.deepEqual(roomsFor(null), []);
    assert.deepEqual(roomsFor({ ...ORDER_STAFF, isActive: false }), []);
    assert.deepEqual(roomsFor({ ...CUSTOMER, deletedAt: new Date() }), []);
  });

  it('always includes the owner and drops unknown permissions from an audience', () => {
    assert.deepEqual(audienceRooms(['orders:view', 'orders:view', 'nope']), [OWNER_ROOM, permissionRoom('orders:view')]);
    assert.deepEqual(audienceRooms(), [OWNER_ROOM]);
  });
});

describe('realtime event descriptions', () => {
  const order = {
    _id: '65f0000000000000000abcde', orderType: 'normal', orderStatus: 'placed', totalAmount: 540, user: CUSTOMER._id,
    items: [{}, {}, {}], deliveryAddress: { recipient: 'Asha', phone: '9876543210', street: '12 Gandhi Road', postalCode: '600001', city: 'Chennai' },
    deliveryDate: new Date('2026-12-20'), assignedDeliveryStaff: { _id: RIDER._id, firstName: 'Ravi' },
  };

  it('announces a new order to order viewers with an alert, and never includes the phone or street', () => {
    const event = orderPlacedEvent(order);
    assert.deepEqual(event.audience, ['orders:view']);
    assert.deepEqual(event.topics, ['orders']);
    assert.equal(event.activity.notify, 'audience');
    assert.equal(event.activity.title, 'New order');
    assert.match(event.activity.message, /#000ABCDE/);
    assert.match(event.activity.message, /₹540/);
    assert.match(event.activity.message, /3 items/);
    assert.doesNotMatch(event.activity.message, /9876543210|Gandhi/);
  });

  it('sends pre-orders to pre-order viewers', () => {
    const event = orderPlacedEvent({ ...order, orderType: 'preorder' });
    assert.deepEqual(event.audience, ['preorders:view']);
    assert.equal(event.activity.path, '/admin/pre-orders');
    assert.equal(event.activity.title, 'New pre-order');
  });

  it('adds delivery staff once an order enters or leaves the delivery stage', () => {
    assert.deepEqual(orderStatusEvent({ ...order, orderStatus: 'confirmed' }, OWNER, 'placed').audience, ['orders:view']);
    assert.deepEqual(orderStatusEvent({ ...order, orderStatus: 'preparing' }, OWNER, 'confirmed').audience, ['orders:view', 'delivery:view']);
    assert.deepEqual(orderStatusEvent({ ...order, orderStatus: 'cancelled' }, OWNER, 'out_for_delivery').audience, ['orders:view', 'delivery:view']);
    const delivered = orderStatusEvent({ ...order, orderStatus: 'delivered' }, RIDER, 'out_for_delivery');
    assert.deepEqual(delivered.topics, ['orders', 'delivery']);
    assert.equal(delivered.activity.notify, false);
    assert.match(delivered.activity.message, /by Ravi K/);
    assert.deepEqual(delivered.users, [CUSTOMER._id, order.assignedDeliveryStaff]);
  });

  it('alerts only the newly assigned rider', () => {
    const event = deliveryAssignedEvent(order, OWNER, RIDER);
    assert.equal(event.activity.notify, 'recipients');
    assert.deepEqual(event.activity.recipients, [RIDER]);
    assert.deepEqual(event.audience, ['delivery:view']);
    assert.match(event.activity.message, /to Ravi K/);
    const cleared = deliveryAssignedEvent(order, OWNER, null);
    assert.equal(cleared.activity.type, 'delivery.unassigned');
    assert.equal(cleared.activity.notify, false);
  });

  it('describes customer cancellations, bulk requests, contact messages and sign-ups', () => {
    assert.equal(preOrderCancelledByCustomerEvent({ ...order, orderType: 'preorder', orderStatus: 'cancelled' }).activity.notify, 'audience');
    const bulk = bulkRequestedEvent({ _id: 'b1', name: 'Hotel Saravana', organization: 'Saravana Group', orderType: 'Business', requiredDate: new Date('2027-01-05'), email: 'x@y.z', phone: '9876543210' });
    assert.deepEqual(bulk.audience, ['bulk:view']);
    assert.doesNotMatch(bulk.activity.message, /x@y\.z|9876543210/);
    assert.equal(bulkStatusEvent({ _id: 'b1', name: 'Hotel', status: 'Cancelled' }, CUSTOMER, { byCustomer: true }).activity.type, 'bulk.cancelled_by_customer');
    assert.equal(bulkStatusEvent({ _id: 'b1', name: 'Hotel', status: 'Quoted' }, OWNER).activity.title, 'Bulk request quoted');
    const contact = contactReceivedEvent({ _id: 'c1', name: 'Meena', subject: 'Late delivery', email: 'meena@example.com', phone: '9876543210' });
    assert.deepEqual(contact.audience, ['contact:view']);
    assert.doesNotMatch(contact.activity.message, /example\.com|9876543210/);
    const signup = customerRegisteredEvent({ _id: 'u9', firstName: 'Kavya', lastName: 'R', phone: '9876543210' });
    assert.equal(signup.activity.path, '/admin/customers/u9');
    assert.equal(signup.activity.message, 'Kavya R');
  });
});

describe('activity feed endpoint', () => {
  it('shows the owner everything and staff only their permissions or entries addressed to them', () => {
    assert.deepEqual(activityFilterFor(OWNER), {});
    const filter = activityFilterFor(ORDER_STAFF);
    assert.deepEqual(filter.$or[0].audience.$in.sort(), ['orders:update_status', 'orders:view']);
    assert.equal(filter.$or[1].recipients, ORDER_STAFF._id);
  });

  it('pages by id, caps the limit and reports whether older entries exist', async () => {
    const original = Activity.find;
    const calls = [];
    Activity.find = (filter) => {
      calls.push({ filter });
      const chain = {
        sort(sort) { calls.at(-1).sort = sort; return chain; },
        limit(limit) { calls.at(-1).limit = limit; return chain; },
        lean: async () => Array.from({ length: calls.at(-1).limit }, (_, index) => ({ _id: `65f00000000000000000000${index % 10}`, type: 't', title: 'T', createdAt: new Date() })),
      };
      return chain;
    };
    try {
      const result = await run(listActivity, { query: { limit: '500', before: '65f000000000000000000009' }, user: OWNER });
      assert.equal(result.status, 200);
      assert.equal(calls[0].limit, 101, 'capped at 100, plus one row to detect more');
      assert.ok(calls[0].filter._id.$lt);
      assert.equal(result.body.activities.length, 100);
      assert.equal(result.body.hasMore, true);
      const bad = await run(listActivity, { query: { before: 'not-an-id' }, user: OWNER });
      assert.equal(bad.status, 400);
    } finally { Activity.find = original; }
  });
});

describe('push device registration', () => {
  it('validates the token and re-binds it to the signed-in account', async () => {
    const original = DeviceToken.findOneAndUpdate;
    let saved = null;
    DeviceToken.findOneAndUpdate = async (filter, update) => { saved = { filter, update }; return {}; };
    try {
      assert.equal((await run(registerDevice, { body: { token: 'short' }, user: RIDER })).status, 400);
      assert.equal((await run(registerDevice, { body: { token: 'x'.repeat(40), platform: 'web' }, user: RIDER })).status, 400);
      const ok = await run(registerDevice, { body: { token: ` ${'x'.repeat(40)} ` }, user: RIDER });
      assert.equal(ok.status, 201);
      assert.equal(saved.filter.token, 'x'.repeat(40));
      assert.equal(saved.update.$set.user, RIDER._id);
    } finally { DeviceToken.findOneAndUpdate = original; }
  });

  it('only removes the signed-in account’s own token', async () => {
    const original = DeviceToken.deleteOne;
    let filter = null;
    DeviceToken.deleteOne = async (value) => { filter = value; return {}; };
    try {
      const result = await run(unregisterDevice, { body: { token: 'y'.repeat(40) }, user: RIDER });
      assert.equal(result.status, 200);
      assert.deepEqual(filter, { token: 'y'.repeat(40), user: RIDER._id });
    } finally { DeviceToken.deleteOne = original; }
  });
});

describe('push sending (Firebase Cloud Messaging)', () => {
  it('builds a high-priority message whose data values are all strings', () => {
    const message = buildFcmMessage('tok', { title: 'New order', body: '#1 · ₹5', data: { path: '/admin/orders', count: 3, missing: null } });
    assert.equal(message.message.token, 'tok');
    assert.equal(message.message.android.priority, 'HIGH');
    assert.equal(message.message.android.notification.channel_id, 'janai_alerts');
    assert.deepEqual(message.message.data, { path: '/admin/orders', count: '3' });
  });

  it('does nothing while push is not configured', async () => {
    __resetPushForTests(null);
    const result = await sendPush(['u1'], { title: 't', body: 'b' }, { fetchImpl: () => { throw new Error('must not be called'); } });
    assert.equal(result.skipped, true);
    __resetPushForTests(undefined);
  });

  it('signs in with the service account, sends to every phone and drops tokens Firebase rejects', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    __resetPushForTests({ clientEmail: 'svc@test.iam.gserviceaccount.com', privateKey, projectId: 'janai-test' });
    const originalFind = DeviceToken.find;
    const originalDelete = DeviceToken.deleteOne;
    const deleted = [];
    DeviceToken.find = () => ({ select: () => ({ lean: async () => [{ token: 'good-token' }, { token: 'dead-token' }] }) });
    DeviceToken.deleteOne = async (filter) => { deleted.push(filter.token); };
    const requests = [];
    const fetchImpl = async (url, options) => {
      requests.push({ url, options });
      if (url.includes('oauth2')) return { ok: true, json: async () => ({ access_token: 'bearer-1', expires_in: 3600 }) };
      const body = JSON.parse(options.body);
      if (body.message.token === 'dead-token') return { ok: false, status: 404, json: async () => ({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }) };
      return { ok: true, json: async () => ({}) };
    };
    try {
      const result = await sendPush(['u1'], { title: 'New order', body: '#1' }, { fetchImpl });
      assert.equal(result.sent, 1);
      assert.deepEqual(deleted, ['dead-token']);
      const auth = requests.find((entry) => entry.url.includes('oauth2'));
      assert.match(auth.options.body, /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer/);
      const send = requests.find((entry) => entry.url.includes('fcm.googleapis.com'));
      assert.match(send.url, /projects\/janai-test\/messages:send$/);
      assert.equal(send.options.headers.authorization, 'Bearer bearer-1');
    } finally {
      DeviceToken.find = originalFind;
      DeviceToken.deleteOne = originalDelete;
      __resetPushForTests(undefined);
    }
  });
});

describe('live connections', () => {
  const accounts = new Map([OWNER, ORDER_STAFF, RIDER, CUSTOMER].map((user) => [user._id, { ...user }]));
  const clients = [];
  let server;
  let url;

  before(async () => {
    server = http.createServer();
    attachRealtime(server, { loadUser: async (id) => (accounts.has(String(id)) ? { ...accounts.get(String(id)) } : null) });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    clients.forEach((client) => client.disconnect());
    await __closeRealtimeForTests();
  });

  const tokenFor = (user, options) => jwt.sign({ sub: user._id }, process.env.JWT_SECRET, options || { expiresIn: '1h' });

  function connect(token) {
    const client = connectClient(url, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
    clients.push(client);
    return new Promise((resolve, reject) => {
      client.once('connect', () => resolve(client));
      client.once('connect_error', (error) => reject(error));
    });
  }

  // Collects every event of one name, so a test can assert both what arrived and what did not.
  function record(client, name) {
    const seen = [];
    client.on(name, (payload) => seen.push(payload));
    return seen;
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

  it('refuses a connection without a valid token or for a deactivated account', async () => {
    await assert.rejects(connect(''), /unauthorized/);
    await assert.rejects(connect(jwt.sign({ sub: OWNER._id }, 'wrong-secret')), /unauthorized/);
    accounts.get(ORDER_STAFF._id).isActive = false;
    await assert.rejects(connect(tokenFor(ORDER_STAFF)), /unauthorized/);
    accounts.get(ORDER_STAFF._id).isActive = true;
  });

  it('delivers each event only to the people allowed to see it', async () => {
    const [owner, staff, rider, customer] = await Promise.all([OWNER, ORDER_STAFF, RIDER, CUSTOMER].map((user) => connect(tokenFor(user))));
    const seen = {
      owner: { activity: record(owner, 'activity'), change: record(owner, 'change') },
      staff: { activity: record(staff, 'activity'), change: record(staff, 'change') },
      rider: { activity: record(rider, 'activity'), change: record(rider, 'change') },
      customer: { activity: record(customer, 'activity'), change: record(customer, 'change') },
    };

    const order = { _id: '65f0000000000000000abcde', orderType: 'normal', orderStatus: 'placed', totalAmount: 540, user: CUSTOMER._id, items: [{}], deliveryAddress: { recipient: 'Asha' } };
    publishLiveEvent(orderPlacedEvent(order));
    publishLiveEvent(bulkRequestedEvent({ _id: 'b1', name: 'Hotel', orderType: 'Business', requiredDate: new Date() }));
    await __flushLiveEventsForTests();
    await settle();

    assert.deepEqual(seen.owner.activity.map((entry) => entry.type).sort(), ['bulk.requested', 'order.placed']);
    assert.ok(seen.owner.activity.every((entry) => entry.alert === true));
    assert.deepEqual(seen.staff.activity.map((entry) => entry.type), ['order.placed'], 'order staff do not hear bulk requests');
    assert.deepEqual(seen.rider.activity, [], 'a new order is not in the delivery stage yet');
    assert.deepEqual(seen.customer.activity, [], 'customers never receive feed entries');
    assert.deepEqual(seen.customer.change.map((entry) => entry.topics), [['orders']], 'but their own order pages refresh');
    assert.deepEqual(seen.staff.change.map((entry) => entry.topics), [['orders']]);

    publishLiveEvent(deliveryAssignedEvent({ ...order, orderStatus: 'preparing' }, OWNER, accounts.get(RIDER._id)));
    await __flushLiveEventsForTests();
    await settle();
    const assigned = seen.rider.activity.find((entry) => entry.type === 'delivery.assigned');
    assert.equal(assigned?.alert, true, 'the assigned rider is alerted');
    assert.equal(seen.owner.activity.find((entry) => entry.type === 'delivery.assigned')?.alert, false, 'the owner just sees it');
    assert.equal(seen.staff.activity.some((entry) => entry.type === 'delivery.assigned'), false);
  });

  it('applies a permission change or deactivation to an open connection at once', async () => {
    const staff = await connect(tokenFor(ORDER_STAFF));
    const activity = record(staff, 'activity');
    const sessionChanged = record(staff, 'session:changed');
    const order = { _id: '65f0000000000000000abcd1', orderType: 'normal', orderStatus: 'placed', totalAmount: 10, user: CUSTOMER._id, items: [{}], deliveryAddress: {} };

    accounts.get(ORDER_STAFF._id).permissions = ['bulk:view'];
    await resyncUserSockets(ORDER_STAFF._id);
    publishLiveEvent(orderPlacedEvent(order));
    await __flushLiveEventsForTests();
    await settle();
    assert.equal(activity.length, 0, 'orders:view was removed, so the new order is not delivered');
    assert.equal(sessionChanged.length, 1, 'the app is told to re-read its permissions');

    const disconnected = new Promise((resolve) => staff.once('disconnect', resolve));
    accounts.get(ORDER_STAFF._id).isActive = false;
    await resyncUserSockets(ORDER_STAFF._id);
    assert.equal(await disconnected, 'io server disconnect');
  });

  it('closes a connection when its token expires', async () => {
    const client = await connect(tokenFor(CUSTOMER, { expiresIn: 2 }));
    const reason = await new Promise((resolve) => client.once('disconnect', resolve));
    assert.equal(reason, 'io server disconnect');
  });
});
