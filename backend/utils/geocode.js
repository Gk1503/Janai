// Turns a map pin into an area name and pincode for the delivery address form.
//
// Nominatim (OpenStreetMap) names the road, area and city well, but in India its postcode is often a
// neighbouring one. So the pincode is checked against India Post's post office list
// (api.postalpincode.in): a pincode that has a post office carrying the area's name is trusted;
// otherwise the post office named after the area gives the pincode. If neither confirms it, the map's
// pincode is still offered but marked as unverified, so the customer is asked to check it.

const PINCODE = /^[1-9]\d{5}$/;
const baseUrl = (value, fallback) => (value || fallback).replace(/\/+$/, '');
const nominatimUrl = () => baseUrl(process.env.NOMINATIM_URL, 'https://nominatim.openstreetmap.org');
const indiaPostUrl = () => baseUrl(process.env.INDIA_POST_URL, 'https://api.postalpincode.in');
// Nominatim refuses stock library user agents; it asks each application to name itself.
const userAgent = () => process.env.GEOCODER_USER_AGENT || 'JanaiStore/1.0 (delivery address lookup)';

export class GeocodeUnavailableError extends Error {
  constructor(message = 'Area lookup is busy right now. Please type your address.') {
    super(message);
    this.statusCode = 503;
  }
}

async function getJson(url, timeoutMs) {
  const response = await fetch(url, {
    headers: { 'User-Agent': userAgent(), Accept: 'application/json', 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  return response.json();
}

// Caches the promise, so two requests for the same thing share one upstream call. Failures are not kept.
function memoize(load, { max, ttlMs }) {
  const entries = new Map();
  const memo = (key) => {
    const hit = entries.get(key);
    if (hit && hit.expires > Date.now()) return hit.promise;
    const promise = load(key);
    entries.set(key, { promise, expires: Date.now() + ttlMs });
    if (entries.size > max) entries.delete(entries.keys().next().value);
    promise.catch(() => { if (entries.get(key)?.promise === promise) entries.delete(key); });
    return promise;
  };
  memo.clear = () => entries.clear();
  return memo;
}

// The public Nominatim server allows one request a second for the whole application.
const NOMINATIM_GAP_MS = 1100;
const MAX_WAITING = 8;
let queue = Promise.resolve();
let lastCall = 0;
let waiting = 0;
function oneAtATime(task) {
  if (waiting >= MAX_WAITING) return Promise.reject(new GeocodeUnavailableError());
  waiting += 1;
  const run = queue.then(async () => {
    const wait = lastCall + NOMINATIM_GAP_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastCall = Date.now();
    return task();
  }).finally(() => { waiting -= 1; });
  queue = run.catch(() => {});
  return run;
}

// About 11 m: pins closer than this share one lookup.
const pinKey = (lat, lng) => `${lat.toFixed(4)},${lng.toFixed(4)}`;
const nominatimReverse = memoize((key) => {
  const [lat, lng] = key.split(',');
  const query = new URLSearchParams({ format: 'jsonv2', lat, lon: lng, zoom: '18', addressdetails: '1', 'accept-language': 'en' });
  return oneAtATime(() => getJson(`${nominatimUrl()}/reverse?${query}`, 8000));
}, { max: 2000, ttlMs: 24 * 60 * 60_000 });

// Resolves to the post offices found, [] when India Post definitely has none, and rejects when the
// service could not be asked (so "not found" is never confused with "unavailable").
async function fetchOffices(path) {
  const data = await getJson(`${indiaPostUrl()}/${path}`, 7000);
  const result = Array.isArray(data) ? data[0] : data;
  if (!Array.isArray(result?.PostOffice)) {
    if (result?.Status === 'Error' || result?.Status === '404') return [];
    throw new Error('Unexpected India Post response');
  }
  return result.PostOffice
    .map((item) => ({ name: String(item.Name || '').trim(), district: String(item.District || '').trim(), state: String(item.State || '').trim(), postalCode: String(item.Pincode || '').trim() }))
    .filter((office) => office.name && PINCODE.test(office.postalCode));
}
const WEEK = 7 * 24 * 60 * 60_000;
const officesForPincode = memoize((pincode) => fetchOffices(`pincode/${pincode}`), { max: 5000, ttlMs: WEEK });
const officesNamed = memoize((name) => fetchOffices(`postoffice/${encodeURIComponent(name)}`), { max: 5000, ttlMs: WEEK });

// "Lajpat Nagar (South Delhi)", "Karve Nagar" and "Ex-Serviceman Colony" compare by their letters alone.
const simplify = (text) => String(text || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, '');
export const sameName = (a, b) => Boolean(simplify(a)) && simplify(a) === simplify(b);
// Also "RS Puram" ~ "R.S.Puram East" and "Koramangala 4th Block" ~ "Koramangala". Only used to confirm
// the map's own pincode, never to pick a different one.
export function similarName(a, b) {
  const [x, y] = [simplify(a), simplify(b)];
  return Boolean(x && y) && (x === y || (Math.min(x.length, y.length) >= 5 && (x.startsWith(y) || y.startsWith(x))));
}
const withoutDistrict = (text) => String(text || '').replace(/\s+district$/i, '').trim();
const unique = (items) => items.filter((item, index) => item && items.findIndex((other) => sameName(other, item)) === index);
// Civic divisions ("Ward 136", "Zone 10 Kodambakkam", "Greater Hyderabad Municipal Corporation Central
// Zone") are not names a customer or a post office uses.
const CIVIC = /\b(ward|zone|corporation|municipal|municipality|mandal|taluka?|tehsil|subdistrict)\b/i;
const placeNames = (items) => unique(items.map((item) => String(item || '').trim()).filter((item) => item && !CIVIC.test(item)));

// Nominatim's address parts. `areas` are neighbourhoods, most specific first; `towns` are the village
// or town around them. Neither includes the city: its own post office (e.g. Pune GPO) serves only its
// centre, not the whole city.
export function placeFromNominatim(data) {
  const address = data?.address || {};
  const district = withoutDistrict(address.state_district);
  // "Jaipur Municipal Corporation" is Jaipur.
  const cityName = String(address.city || '').replace(/\s+(municipal corporation|city corporation|corporation|municipal council|municipality)$/i, '').trim();
  const city = cityName || address.town || address.village || address.municipality || district || '';
  const notCity = (name) => !sameName(name, cityName);
  const areas = placeNames([address.neighbourhood, address.residential, address.quarter, address.suburb]).filter(notCity);
  const towns = placeNames([address.hamlet, address.village, address.town]).filter((name) => notCity(name) && !areas.some((area) => sameName(area, name)));
  return {
    road: String(address.road || '').trim(),
    areas,
    towns,
    city,
    district,
    state: address.state || '',
    country: String(address.country_code || '').toLowerCase(),
    postcode: String(address.postcode || '').replace(/\s+/g, ''),
  };
}

// Post offices of `name` in the place's region that could give its pincode: in the same district when
// that can be told apart, otherwise in the same state.
function officesInRegion(offices, name, { state, districts, districtKnown }) {
  const matches = offices.filter((office) => sameName(office.name, name) && (!state || sameName(office.state, state)));
  const local = matches.filter((office) => districts.some((district) => sameName(office.district, district)));
  return local.length || districtKnown ? local : matches;
}

// Picks the pincode for a place. Neighbourhoods are tried most specific first: a post office of the
// map's pincode named like the neighbourhood confirms the map; otherwise a post office named exactly
// after it in the same region gives the pincode, when that name points to one pincode only. The
// village or town is tried last, and only replaces the map's pincode when that pincode is unknown.
export async function choosePincode({ postcode, areas, towns = [], district, state }) {
  const fromMap = PINCODE.test(postcode || '') ? postcode : '';
  const tried = areas.slice(0, 3);
  const [mapOffices, ...named] = await Promise.all([
    fromMap ? officesForPincode(fromMap).catch(() => undefined) : undefined,
    ...tried.map((area) => officesNamed(area).catch(() => [])),
  ]);
  const mapInState = mapOffices?.filter((office) => !state || sameName(office.state, state)) || [];
  // OpenStreetMap and India Post spell some districts differently (South East Delhi / South Delhi,
  // Bengaluru Urban / Bangalore). The map pincode's own district gives India Post's spelling; without
  // it, a name that is unique in the state is accepted.
  const region = { state, districts: [district, ...mapInState.map((office) => office.district)].filter(Boolean), districtKnown: mapInState.length > 0 };
  const confirms = (name, match = sameName) => mapInState.some((office) => match(office.name, name));
  const onlyPincode = (offices) => { const pincodes = [...new Set(offices.map((office) => office.postalCode))]; return pincodes.length === 1 ? pincodes[0] : ''; };

  // An exact name beats a similar one: for "Aundh", the Aundh post office (411007) wins over the map's
  // "Aundh Camp" (411027).
  for (const [index, area] of tried.entries()) {
    if (confirms(area)) return { postalCode: fromMap, pincodeVerified: true };
    const found = onlyPincode(officesInRegion(named[index], area, region));
    if (found) return { postalCode: found, pincodeVerified: true };
    if (confirms(area, similarName)) return { postalCode: fromMap, pincodeVerified: true };
  }
  const town = towns[0];
  if (town && confirms(town, similarName)) return { postalCode: fromMap, pincodeVerified: true };
  if (town && !mapInState.length) {
    const found = onlyPincode(officesInRegion(await officesNamed(town).catch(() => []), town, region));
    if (found) return { postalCode: found, pincodeVerified: true };
  }
  // India Post says the map's pincode does not exist: offer none rather than a wrong one.
  if (mapOffices && !mapOffices.length) return { postalCode: '', pincodeVerified: false };
  return { postalCode: fromMap, pincodeVerified: false };
}

export async function reverseGeocode(lat, lng) {
  let data;
  try {
    data = await nominatimReverse(pinKey(lat, lng));
  } catch (error) {
    if (error instanceof GeocodeUnavailableError) throw error;
    console.error(`Reverse geocoding failed: ${error.message}`);
    throw new GeocodeUnavailableError('We could not find the area name right now. Please type your address.');
  }
  const place = placeFromNominatim(data);
  const pincode = place.country === 'in' ? await choosePincode(place) : { postalCode: place.postcode, pincodeVerified: false };
  const area = place.areas[0] || place.towns[0] || '';
  // A district named after its city ("Bengaluru Urban", "Pune") adds nothing to the label.
  const namedAfterCity = simplify(place.city) && simplify(place.district).startsWith(simplify(place.city));
  return {
    area,
    label: unique([area, place.city, namedAfterCity ? '' : place.district, place.state]).join(', '),
    // A suggestion for the "Street / Area / Locality" field; the customer can change it.
    street: unique([place.road, ...(place.areas.length ? place.areas.slice(0, 2) : place.towns.slice(0, 1))]).join(', '),
    city: place.city,
    district: place.district,
    state: place.state,
    ...pincode,
  };
}

// The post offices and region of a typed pincode, or null when India Post has no such pincode.
export async function lookupPincode(postalCode) {
  let offices;
  try {
    offices = await officesForPincode(postalCode);
  } catch (error) {
    console.error(`Pincode lookup failed: ${error.message}`);
    throw new GeocodeUnavailableError('We could not check this pincode right now.');
  }
  if (!offices.length) return null;
  return { postalCode, areas: unique(offices.map((office) => office.name)), district: offices[0].district, state: offices[0].state };
}

export function resetGeocodeCaches() {
  nominatimReverse.clear();
  officesForPincode.clear();
  officesNamed.clear();
  lastCall = 0;
}
