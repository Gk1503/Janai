import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { choosePincode, lookupPincode, placeFromNominatim, resetGeocodeCaches, reverseGeocode, similarName } from '../utils/geocode.js';
import { pincode, reverse } from '../controllers/geoController.js';

const office = (Name, Pincode, District, State) => ({ Name, Pincode, District, State });
const found = (offices) => [{ Status: 'Success', PostOffice: offices }];
const none = [{ Message: 'No records found', Status: 'Error', PostOffice: null }];

// Real India Post answers (api.postalpincode.in), trimmed to what the cases need.
const INDIA_POST = {
  'pincode/411051': found([office('Anandnagar (Pune)', '411051', 'Pune', 'Maharashtra')]),
  'postoffice/Kothrud': found([office('Kothrud', '411038', 'Pune', 'Maharashtra')]),
  'postoffice/Erandwane': none,
  'pincode/641002': found([office('R.S.Puram East', '641002', 'Coimbatore', 'Tamil Nadu'), office('R.S.Puram West', '641002', 'Coimbatore', 'Tamil Nadu')]),
  'postoffice/RS%20Puram': none,
  'postoffice/Perur': found([office('Perur', '641010', 'Coimbatore', 'Tamil Nadu')]),
  'pincode/110124': none,
  'postoffice/Lajpat%20Nagar%20III': none,
  'postoffice/Lajpat%20Nagar': found([office('Lajpat Nagar (Jalandhar)', '144001', 'Jalandhar', 'Punjab'), office('Lajpat Nagar (South Delhi)', '110024', 'South Delhi', 'Delhi')]),
  'postoffice/Shivaji%20Nagar': found([office('Shivaji Nagar', '411005', 'Pune', 'Maharashtra'), office('Shivaji Nagar', '413512', 'Latur', 'Maharashtra')]),
  'pincode/411027': found([office('Aundh Camp', '411027', 'Pune', 'Maharashtra')]),
  'postoffice/Aundh': found([office('Aundh', '411007', 'Pune', 'Maharashtra'), office('Aundh Camp', '411027', 'Pune', 'Maharashtra')]),
  'pincode/411038': found([office('Kothrud', '411038', 'Pune', 'Maharashtra'), office('Ex. Serviceman Colony', '411038', 'Pune', 'Maharashtra')]),
};

let calls;
let indiaPostDown;
const originalFetch = globalThis.fetch;
beforeEach(() => {
  resetGeocodeCaches();
  calls = [];
  indiaPostDown = false;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const { host, pathname } = new URL(url);
    if (host === 'nominatim.openstreetmap.org') return { ok: true, json: async () => ({ address: PUNE_ADDRESS }) };
    if (indiaPostDown) throw new Error('timeout');
    const body = INDIA_POST[pathname.slice(1)];
    return { ok: true, json: async () => body || none };
  };
});
afterEach(() => { globalThis.fetch = originalFetch; });

// Nominatim's answer at Paud Road, Kothrud, Pune: right area, wrong pincode (411051 is Anandnagar).
const PUNE_ADDRESS = { road: 'Paud Road', residential: 'Kothrud', suburb: 'Erandwane', city: 'Pune', county: 'Pune City Subdistrict', state_district: 'Pune District', state: 'Maharashtra', postcode: '411051', country_code: 'in' };

function run(handler, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ status: this.statusCode, body: payload }); return this; },
    };
    handler(req, res, (error) => resolve({ status: error?.statusCode || 500, error }));
  });
}

describe('placeFromNominatim', () => {
  it('keeps neighbourhoods, most specific first, and leaves out the city and civic divisions', () => {
    const place = placeFromNominatim({ address: { road: 'Gopathi Narayanaswami Road', neighbourhood: 'Ward 136', suburb: 'Zone 10 Kodambakkam', city: 'Chennai', state_district: 'Chennai District', state: 'Tamil Nadu', postcode: '600017', country_code: 'in' } });
    assert.deepEqual(place.areas, []);
    assert.equal(place.city, 'Chennai');
    assert.equal(place.district, 'Chennai');
    assert.deepEqual(placeFromNominatim({ address: PUNE_ADDRESS }).areas, ['Kothrud', 'Erandwane']);
  });

  it('names the city without its civic body', () => {
    assert.equal(placeFromNominatim({ address: { city: 'Jaipur Municipal Corporation', state: 'Rajasthan' } }).city, 'Jaipur');
  });
});

describe('similarName', () => {
  it('matches post office names that start with the area name, or the other way round', () => {
    assert.equal(similarName('RS Puram', 'R.S.Puram East'), true);
    assert.equal(similarName('Koramangala 4th Block', 'Koramangala'), true);
    assert.equal(similarName('Karve Nagar', 'Karvenagar'), true);
    assert.equal(similarName('Agra', 'Agrawal Nagar'), false, 'names shorter than 5 letters must match exactly');
    assert.equal(similarName('Kothrud', 'Anandnagar (Pune)'), false);
  });
});

describe('choosePincode', () => {
  it('replaces a wrong map pincode with the pincode of the post office named after the area', async () => {
    const result = await choosePincode({ postcode: '411051', areas: ['Kothrud', 'Erandwane'], district: 'Pune', state: 'Maharashtra' });
    assert.deepEqual(result, { postalCode: '411038', pincodeVerified: true });
  });

  it('keeps the map pincode when one of its post offices carries the area name, even if the town points elsewhere', async () => {
    const result = await choosePincode({ postcode: '641002', areas: ['RS Puram'], towns: ['Perur'], district: 'Coimbatore', state: 'Tamil Nadu' });
    assert.deepEqual(result, { postalCode: '641002', pincodeVerified: true });
    assert.ok(!calls.some((url) => url.includes('postoffice/Perur')), 'the town is not looked up once the map pincode is confirmed');
  });

  it('prefers the post office named exactly after the area over a map pincode whose post office only starts with it', async () => {
    const result = await choosePincode({ postcode: '411027', areas: ['Aundh'], district: 'Pune', state: 'Maharashtra' });
    assert.deepEqual(result, { postalCode: '411007', pincodeVerified: true });
  });

  it('accepts a name that is unique in the state when the map pincode does not exist and districts are spelled differently', async () => {
    const result = await choosePincode({ postcode: '110124', areas: ['Lajpat Nagar III', 'Lajpat Nagar'], district: 'South East Delhi', state: 'Delhi' });
    assert.deepEqual(result, { postalCode: '110024', pincodeVerified: true });
  });

  it('does not pick a post office from another district once the map pincode tells the district', async () => {
    const result = await choosePincode({ postcode: '411051', areas: ['Shivaji Nagar'], district: 'Latur', state: 'Maharashtra' });
    assert.deepEqual(result, { postalCode: '411051', pincodeVerified: false });
  });

  it('offers no pincode when India Post has no such pincode and nothing else matched', async () => {
    const result = await choosePincode({ postcode: '110124', areas: ['Lajpat Nagar III'], district: 'South East Delhi', state: 'Delhi' });
    assert.deepEqual(result, { postalCode: '', pincodeVerified: false });
  });

  it('falls back to the map pincode, unverified, when India Post cannot be reached', async () => {
    indiaPostDown = true;
    const result = await choosePincode({ postcode: '411051', areas: ['Kothrud'], district: 'Pune', state: 'Maharashtra' });
    assert.deepEqual(result, { postalCode: '411051', pincodeVerified: false });
  });
});

describe('reverseGeocode', () => {
  it('returns the area, a label, a street suggestion and the checked pincode', async () => {
    const place = await reverseGeocode(18.5074, 73.8077);
    assert.equal(place.area, 'Kothrud');
    assert.equal(place.label, 'Kothrud, Pune, Maharashtra');
    assert.equal(place.street, 'Paud Road, Kothrud, Erandwane');
    assert.equal(place.city, 'Pune');
    assert.equal(place.state, 'Maharashtra');
    assert.equal(place.postalCode, '411038');
    assert.equal(place.pincodeVerified, true);
  });

  it('asks Nominatim once for pins a few metres apart', async () => {
    await reverseGeocode(18.50741, 73.80771);
    await reverseGeocode(18.50742, 73.80772);
    assert.equal(calls.filter((url) => url.includes('nominatim')).length, 1);
  });
});

describe('geo controller', () => {
  it('rejects a missing or impossible location', async () => {
    assert.equal((await run(reverse, { query: { lat: '', lng: '73.8' } })).status, 400);
    assert.equal((await run(reverse, { query: { lat: '91', lng: '73.8' } })).status, 400);
    assert.equal((await run(reverse, { query: { lat: 'abc', lng: '73.8' } })).status, 400);
  });

  it('returns the place for a valid location', async () => {
    const result = await run(reverse, { query: { lat: '18.5074', lng: '73.8077' } });
    assert.equal(result.status, 200);
    assert.equal(result.body.place.postalCode, '411038');
  });

  it('describes a known pincode, says 404 for an unknown one, and 503 when India Post is down', async () => {
    const known = await run(pincode, { params: { pincode: '411038' } });
    assert.equal(known.status, 200);
    assert.deepEqual(known.body.areas, ['Kothrud', 'Ex. Serviceman Colony']);
    assert.equal(known.body.district, 'Pune');
    assert.equal((await run(pincode, { params: { pincode: '110124' } })).status, 404);
    assert.equal((await run(pincode, { params: { pincode: '012345' } })).status, 400);
    indiaPostDown = true;
    await assert.rejects(lookupPincode('560034'), { statusCode: 503 });
  });
});
