// The staff app and live updates: server-address rules, the shared admin/rider route table, the app's tab
// bar per account, and the activity list. Same approach as access-control.test.mjs: Vite's SSR loader
// compiles the real modules, with the auth context replaced by a stub. Run with: npm test
import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { isLocalNetworkHost, normalizeServerAddress } from '../src/utils/serverAddress.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server;
let React;
let renderToStaticMarkup;
let MemoryRouter;
let mods;

const authStub = `
import { createCan, hasPanelAccess, isOwnerAccount } from '/src/utils/permissions.js'
export function useAuth() {
  const user = globalThis.__testUser || null
  return { user, authLoading: false, can: createCan(user), isOwner: isOwnerAccount(user), hasPanelAccess: hasPanelAccess(user), logout() {}, refreshUser: async () => user }
}
export function useToast() { return () => {} }
`;

before(async () => {
  server = await createServer({
    root,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false },
    plugins: [{
      name: 'auth-context-stub',
      enforce: 'pre',
      resolveId(source) { return source.endsWith('/context/AppContexts') || source.endsWith('/context/AppContexts.jsx') ? '\0auth-stub' : null; },
      load(id) { return id === '\0auth-stub' ? authStub : null; },
    }],
  });
  React = (await import('react')).default;
  ({ renderToStaticMarkup } = await import('react-dom/server'));
  ({ MemoryRouter } = await import('react-router-dom'));
  mods = {
    routes: await server.ssrLoadModule('/src/routes/StaffRoutes.jsx'),
    AppTabBar: (await server.ssrLoadModule('/src/app/AppTabBar.jsx')).default,
    ActivityList: (await server.ssrLoadModule('/src/components/ActivityList.jsx')).default,
  };
});

after(async () => { await server?.close(); });
afterEach(() => { delete globalThis.__testUser; });

const render = (element, path = '/admin') => renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: [path] }, element));
const owner = { _id: 'o1', role: 'admin', isActive: true };
const staff = (...permissions) => ({ _id: 's1', role: 'staff', isActive: true, permissions });

describe('server address (staff app)', () => {
  it('accepts a domain and defaults it to https', () => {
    assert.deepEqual(normalizeServerAddress('janai.in'), { value: 'https://janai.in' });
    assert.deepEqual(normalizeServerAddress(' https://janai.in/ '), { value: 'https://janai.in' });
    assert.deepEqual(normalizeServerAddress('https://api.janai.in/api/'), { value: 'https://api.janai.in' });
  });

  it('defaults a local-network address to http and keeps its port', () => {
    assert.deepEqual(normalizeServerAddress('192.168.1.20:5002'), { value: 'http://192.168.1.20:5002' });
    assert.deepEqual(normalizeServerAddress('http://10.0.0.5:5002/api'), { value: 'http://10.0.0.5:5002' });
    assert.equal(isLocalNetworkHost('172.20.1.1'), true);
    assert.equal(isLocalNetworkHost('172.40.1.1'), false);
  });

  it('refuses plain http over the internet, other schemes, paths and credentials', () => {
    assert.match(normalizeServerAddress('http://janai.in').error, /https/);
    assert.match(normalizeServerAddress('ftp://janai.in').error, /https/);
    assert.ok(normalizeServerAddress('https://janai.in/shop').error);
    assert.ok(normalizeServerAddress('https://user:pass@janai.in').error);
    assert.ok(normalizeServerAddress('').error);
    assert.ok(normalizeServerAddress('not a url at all').error);
  });
});

// The staff app's own build (mode 'app', from .env.app) with a given built-in server address, and a
// stand-in for the phone's storage.
async function loadAppServerModule(builtIn) {
  const previous = process.env.VITE_SERVER_URL;
  process.env.VITE_SERVER_URL = builtIn;
  const vite = await createServer({ root, configFile: false, mode: 'app', appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } });
  if (previous === undefined) delete process.env.VITE_SERVER_URL; else process.env.VITE_SERVER_URL = previous;
  return { vite, mod: await vite.ssrLoadModule('/src/services/server.js') };
}

function useFakeStorage() {
  const items = new Map();
  globalThis.localStorage = { getItem: (key) => (items.has(key) ? items.get(key) : null), setItem: (key, value) => items.set(key, String(value)), removeItem: (key) => items.delete(key) };
  return items;
}

describe('server address the staff app uses', () => {
  const servers = [];
  after(async () => { delete globalThis.localStorage; await Promise.all(servers.map((vite) => vite.close())); });

  it('uses the address entered on the phone when the APK has none built in', async () => {
    const { vite, mod } = await loadAppServerModule('');
    servers.push(vite);
    useFakeStorage();
    assert.equal(mod.IS_STAFF_APP, true);
    assert.equal(mod.hasServerAddress(), false);
    mod.saveServerAddress('http://192.168.1.20:5002');
    assert.equal(mod.apiBaseUrl(), 'http://192.168.1.20:5002/api');
    assert.equal(mod.liveServerUrl(), 'http://192.168.1.20:5002');
  });

  it('switches phones to a new built-in address, but keeps one chosen while that build was installed', async () => {
    const { vite, mod } = await loadAppServerModule('https://janai.in');
    servers.push(vite);
    const items = useFakeStorage();
    assert.equal(mod.apiBaseUrl(), 'https://janai.in/api');
    // Saved by the earlier test build, which had no built-in address.
    items.set('janai_server_url', 'http://192.168.1.20:5002');
    items.set('janai_server_url_built_in', '');
    assert.equal(mod.getServerAddress(), 'https://janai.in');
    // Saved before this logic existed.
    items.delete('janai_server_url_built_in');
    assert.equal(mod.getServerAddress(), 'https://janai.in');
    mod.saveServerAddress('https://staff.janai.in');
    assert.equal(mod.getServerAddress(), 'https://staff.janai.in');
  });
});

// Walks <Route> elements and collects their paths, as React Router would see them.
function routePaths(element) {
  const paths = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (node.props?.path) paths.push(node.props.path);
    visit(node.props?.children);
  };
  visit(element);
  return paths;
}

describe('shared staff routes', () => {
  it('keeps every admin page the website had, plus the live activity page', () => {
    const paths = routePaths(mods.routes.adminRoutes());
    for (const path of ['admin', 'admin/account', 'admin/products', 'admin/inventory', 'admin/stock', 'admin/vendors', 'admin/vendors/:vendorId',
      'admin/orders/:view?', 'admin/pre-orders', 'admin/pre-orders/scheduled', 'admin/bulk-orders', 'admin/bulk-orders/requests', 'admin/categories',
      'admin/customers', 'admin/customers/:id', 'admin/staff', 'admin/delivery-staff', 'admin/settings', 'admin/reports', 'admin/deals',
      'admin/stock-reports', 'admin/delivery', 'admin/*']) assert.ok(paths.includes(path), `${path} is routed`);
    assert.ok(paths.includes('admin/activity'));
    assert.deepEqual(routePaths(mods.routes.deliveryRoutes()), ['delivery', 'delivery/settings']);
  });
});

describe('staff app tab bar', () => {
  const labels = (html) => [...html.matchAll(/<span>([^<]+)<\/span>/g)].map((match) => match[1]);

  it('gives the owner the dashboard, orders and delivery, then activity and the menu', () => {
    globalThis.__testUser = owner;
    assert.deepEqual(labels(render(React.createElement(mods.AppTabBar, { onMenu() {} }))), ['Dashboard', 'Orders', 'Delivery', 'Activity', 'More']);
  });

  it('gives staff only sections they may open', () => {
    globalThis.__testUser = staff('preorders:view', 'bulk:view', 'customers:view');
    assert.deepEqual(labels(render(React.createElement(mods.AppTabBar, { onMenu() {} }))), ['Pre-orders', 'Bulk', 'Customers', 'Activity', 'More']);
    globalThis.__testUser = staff();
    assert.deepEqual(labels(render(React.createElement(mods.AppTabBar, { onMenu() {} }))), ['Activity', 'More']);
  });
});

describe('activity list', () => {
  it('shows each entry, and only entries with somewhere to go are buttons', () => {
    const at = new Date().toISOString();
    const html = render(React.createElement(mods.ActivityList, {
      items: [
        { id: 'a1', type: 'order.placed', title: 'New order', message: '#AB12CD34 · ₹540', path: '/admin/orders', ref: { kind: 'order' }, at },
        { id: 'a2', type: 'contact.received', title: 'New contact message', message: 'Meena · Late delivery', path: '', ref: { kind: 'contact' }, at },
      ],
      unreadAfter: new Date(Date.now() - 60_000).toISOString(),
      onOpen() {},
    }));
    assert.match(html, /New order/);
    assert.match(html, /#AB12CD34/);
    assert.equal((html.match(/<button/g) || []).length, 1);
    assert.equal((html.match(/is-unread/g) || []).length, 2);
    assert.match(html, /just now/);
  });
});
