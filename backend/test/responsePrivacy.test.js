import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import User from '../models/User.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { errorHandler, notFound } from '../middleware/errorHandler.js';
import { Message } from '../smsGateway/models.js';
import { getMessage, listMessages } from '../smsGateway/messages.js';

test('errors never echo internal messages, submitted values or the request URL', () => {
  const res = {
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      assert.doesNotMatch(JSON.stringify(data), /private-value/);
    },
  };
  for (const statusCode of [400, 409, 500, 503]) {
    errorHandler({ message: 'private-value', statusCode }, {}, res);
    assert.equal(res.statusCode, statusCode);
  }
  notFound({ originalUrl: '/?key=private-value' }, res);
  assert.equal(res.statusCode, 404);
});

test('outbound messages are hidden in both detail and history without changing delivery data', async (t) => {
  const row = { _id: '1', direction: 'out', body: 'private-value' };
  const query = {
    select() { return this; },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
  };
  t.mock.method(Message, 'findOne', () => ({ ...query, lean: () => row }));
  t.mock.method(Message, 'find', () => ({ ...query, lean: () => [row] }));
  assert.equal((await getMessage('user', '1')).body, '[hidden]');
  assert.equal((await listMessages('user'))[0].body, '[hidden]');
  assert.equal(row.body, 'private-value');
});

test('account responses omit internal and unrecognized fields', () => {
  const user = new User({ role: 'customer', firstName: 'Test', password: 'private-value' });
  const safe = user.toSafeJSON();
  assert.equal(safe.firstName, 'Test');
  assert.deepEqual(safe.addresses, []);
  for (const key of ['password', 'createdBy', 'permissions', 'deletedAt']) assert.ok(!(key in safe));
});

for (const [path, key] of [
  ['../smsGateway/public/index.html', 'smsgw_token'],
  ['../../SMS Gateway/backend/public/index.html', 'token'],
]) {
  test(path + ' clears credentials and message history on logout', () => {
    const html = readFileSync(new URL(path, import.meta.url), 'utf8');
    const elements = new Map(Array.from(html.matchAll(/id="([^"]+)"/g), ([, id]) => [id, {}]));
    const document = {
      getElementById: (id) => elements.get(id),
      querySelectorAll: () => [],
      addEventListener() {},
    };
    const localStorage = {
      getItem(name) { assert.equal(name, key); return null; },
      removeItem(name) { assert.equal(name, key); },
    };
    const script = html.split('<script>')[1].split('</script>')[0];
    runInNewContext(script, { document, localStorage, location: { origin: 'http://localhost' }, setInterval() {} });
    elements.get('newKeyBox').textContent = 'private-value';
    elements.get('messages').textContent = 'private-value';
    elements.get('logout').onclick();
    assert.equal(elements.get('newKeyBox').textContent, '');
    assert.equal(elements.get('messages').textContent, '');
  });
}
