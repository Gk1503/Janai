// Current-location pin: the area and pincode found for it, how they fill the address form, and how the
// most precise GPS reading is kept. Loads the real modules through Vite's SSR loader, like the other tests.
// Run with: npm test
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
let server;
let React;
let renderToStaticMarkup;
let location;
let LocationPicker;

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

before(async () => {
  server = await createServer({ root, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } });
  React = (await import('react')).default;
  ({ renderToStaticMarkup } = await import('react-dom/server'));
  location = await server.ssrLoadModule('/src/utils/location.js');
  ({ LocationPicker } = await server.ssrLoadModule('/src/components/LocationPicker.jsx'));
});

after(async () => { await server?.close(); });

const kothrud = { area: 'Kothrud', label: 'Kothrud, Pune, Maharashtra', street: 'Paud Road, Kothrud', city: 'Pune', district: 'Pune', state: 'Maharashtra', postalCode: '411038', pincodeVerified: true };
const pin = (place) => ({ lat: 18.5074, lng: 73.8077, accuracy: 12, ...(place ? { place } : {}) });
const blank = { recipient: 'Asha', phone: '9876543210', house: '', street: '', landmark: '', postalCode: '' };

describe('fillFromPlace', () => {
  it('fills the empty street, pincode, city and state from the place found at the pin', () => {
    const next = location.fillFromPlace(blank, pin(kothrud));
    assert.equal(next.street, 'Paud Road, Kothrud');
    assert.equal(next.postalCode, '411038');
    assert.equal(next.city, 'Pune');
    assert.equal(next.state, 'Maharashtra');
    assert.equal(next.recipient, 'Asha');
  });

  it('never overwrites what the customer typed', () => {
    const next = location.fillFromPlace({ ...blank, street: 'Lane 4, Karve Nagar', postalCode: '411052' }, pin(kothrud));
    assert.equal(next.street, 'Lane 4, Karve Nagar');
    assert.equal(next.postalCode, '411052');
  });

  it('replaces values a previous pin filled in, and clears a pincode the new spot does not know', () => {
    const first = location.fillFromPlace(blank, pin(kothrud));
    const moved = location.fillFromPlace(first, pin({ ...kothrud, street: 'Feroze Gandhi Road, Lajpat Nagar', city: 'Delhi', state: 'Delhi', postalCode: '' }));
    assert.equal(moved.street, 'Feroze Gandhi Road, Lajpat Nagar');
    assert.equal(moved.postalCode, '');
    assert.equal(moved.city, 'Delhi');
  });

  it('only sets the pin when no place was found, and keeps the fields when the pin is removed', () => {
    const filled = location.fillFromPlace(blank, pin(kothrud));
    assert.deepEqual(location.fillFromPlace(blank, pin()), { ...blank, location: pin() });
    const removed = location.fillFromPlace(filled, undefined);
    assert.equal(removed.location, undefined);
    assert.equal(removed.postalCode, '411038');
  });

  it('sends only the coordinates to the server', () => {
    assert.deepEqual(location.pinOnly(pin(kothrud)), { lat: 18.5074, lng: 73.8077, accuracy: 12 });
  });
});

describe('fillFromPincode', () => {
  const details = { pincode: '411038', areas: ['Kothrud', 'Karve Road'], district: 'Pune', state: 'Maharashtra' };
  it('fills an empty city and state from the pincode, and never overwrites typed ones', () => {
    const next = location.fillFromPincode(blank, details);
    assert.equal(next.city, 'Pune');
    assert.equal(next.state, 'Maharashtra');
    const typed = { ...blank, city: 'Pimpri', state: 'MH' };
    assert.equal(location.fillFromPincode(typed, details), typed);
  });

  it('replaces what the previous pincode filled in, and ignores an unknown pincode', () => {
    const first = location.fillFromPincode(blank, details);
    const moved = location.fillFromPincode(first, { ...details, district: 'Delhi', state: 'Delhi' }, { city: 'Pune', state: 'Maharashtra' });
    assert.equal(moved.city, 'Delhi');
    assert.equal(location.fillFromPincode(blank, { missing: true }), blank);
    assert.equal(location.fillFromPincode(blank, undefined), blank);
  });
});

describe('getCurrentLocation', () => {
  function fakeGeolocation(readings) {
    let cleared = false;
    Object.defineProperty(globalThis.navigator, 'geolocation', { configurable: true, value: {
      watchPosition(success) {
        readings.forEach((accuracy, index) => setTimeout(() => { if (!cleared) success({ coords: { latitude: 18.5 + index / 1000, longitude: 73.8, accuracy } }); }, index * 5));
        return 1;
      },
      clearWatch() { cleared = true; },
    } });
  }
  // Only for these tests: React's renderer treats a global `window` as a browser.
  beforeEach(() => { globalThis.window = { isSecureContext: true }; });
  afterEach(() => { delete globalThis.window; });

  it('waits for a precise GPS fix after a rough network position, and reports progress', async () => {
    fakeGeolocation([160, 40, 12, 8]);
    const seen = [];
    const result = await location.getCurrentLocation({ onProgress: (reading) => seen.push(reading.accuracy) });
    assert.equal(result.accuracy, 12, 'stops at the first reading within 25 m');
    assert.deepEqual(seen, [160, 40, 12]);
  });

  it('ignores a later, less precise reading', async () => {
    fakeGeolocation([20, 300]);
    assert.equal((await location.getCurrentLocation()).accuracy, 20);
  });
});

describe('LocationPicker', () => {
  const render = (props) => renderToStaticMarkup(React.createElement(LocationPicker, { onChange() {}, ...props }));

  it('shows the area and pincode found at the pin', () => {
    const html = render({ value: pin(kothrud) });
    assert.match(html, /Kothrud, Pune, Maharashtra 411038/);
    assert.match(html, /accurate to about 12 m/);
    assert.doesNotMatch(html, /Please check the pincode/);
  });

  it('asks to check a pincode India Post could not confirm, and to type one that was not found', () => {
    assert.match(render({ value: pin({ ...kothrud, pincodeVerified: false }) }), /Please check the pincode/);
    assert.match(render({ value: pin({ ...kothrud, postalCode: '' }) }), /couldn’t find the pincode for this spot/);
  });

  it('points out a typed pincode that differs from the one at the pin, with a button to use it', () => {
    const html = render({ value: pin(kothrud), addressPincode: '411051', onUsePincode() {} });
    assert.match(html, /looks like pincode 411038, but you entered 411051/);
    assert.match(html, />Use 411038</);
    assert.match(render({ value: pin(kothrud), addressPincode: '411051' }), /Add your location only when you are at this address/);
    assert.doesNotMatch(render({ value: pin(kothrud), addressPincode: '411038', onUsePincode() {} }), /looks like pincode/);
  });

  it('shows the old pin text for a pin saved without a place', () => {
    const html = render({ value: { lat: 18.5, lng: 73.8, accuracy: 160 } });
    assert.match(html, /Location added/);
    assert.match(html, /not very precise/);
    assert.doesNotMatch(html, /location-place/);
  });
});
