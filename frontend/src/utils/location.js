import api from '../services/api'

export const hasPin = (location) => Number.isFinite(location?.lat) && Number.isFinite(location?.lng)

export const mapsPinHref = ({ lat, lng }) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`

// A reading this precise is used at once; otherwise the best one after a few more seconds.
const GOOD_ENOUGH_M = 25
const SETTLE_MS = 5000
const GIVE_UP_MS = 20000

// Asks the browser for the device position. Phones often report a rough network position first and a
// GPS fix a few seconds later, so readings are watched briefly and the most precise one is kept.
// `onProgress` gets each better reading. Rejects with a message that can be shown to the customer.
export function getCurrentLocation({ onProgress } = {}) {
  return new Promise((resolve, reject) => {
    // Browsers only share a position on https or localhost.
    if (!navigator.geolocation || window.isSecureContext === false) { reject(new Error('Location is not available here. Please type your address.')); return }
    let best, watchId, settleTimer, giveUpTimer, done = false
    const finish = (error) => {
      if (done) return
      done = true
      navigator.geolocation.clearWatch(watchId)
      clearTimeout(settleTimer)
      clearTimeout(giveUpTimer)
      if (best && !error) resolve(best)
      else reject(error || new Error('Could not find your location. Please try again.'))
    }
    watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const reading = { lat: Number(coords.latitude.toFixed(6)), lng: Number(coords.longitude.toFixed(6)), accuracy: Math.round(coords.accuracy) }
        if (best && reading.accuracy >= best.accuracy) return
        best = reading
        onProgress?.(best)
        if (best.accuracy <= GOOD_ENOUGH_M) finish()
        else settleTimer ??= setTimeout(() => finish(), SETTLE_MS)
      },
      (error) => {
        if (error.code === 1) finish(new Error('Location permission is off. Allow it in your browser settings, or type your address.'))
        else if (!best) finish()
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
    giveUpTimer = setTimeout(() => finish(), GIVE_UP_MS)
  })
}

// The area, city and pincode at a pin: { area, label, street, city, district, state, postalCode, pincodeVerified }.
export async function findPlace({ lat, lng }) {
  const { data } = await api.get('/geo/reverse', { params: { lat, lng }, timeout: 25000 })
  return data.place
}

// India Post's areas and region for a pincode; { missing: true } when there is no such pincode.
export async function describePincode(pincode) {
  try {
    const { data } = await api.get(`/geo/pincode/${pincode}`)
    return data
  } catch (error) {
    if (error.response?.status === 404) return { missing: true }
    throw error
  }
}

// Puts the place found at a new pin into an address without overwriting what the customer typed: a
// field is filled when it is empty or still holds what the previous pin filled in.
const PLACE_FIELDS = ['street', 'postalCode', 'city', 'state']
export function fillFromPlace(address, location) {
  const before = address.location?.place
  const place = location?.place
  if (!place) return { ...address, location }
  const filled = PLACE_FIELDS.map((key) => {
    const current = String(address[key] || '').trim()
    return [key, !current || current === before?.[key] ? place[key] || '' : address[key]]
  })
  return { ...address, ...Object.fromEntries(filled), location }
}

// Fills an empty city and state from the region of a typed pincode, the same way: a field is filled when
// it is empty or still holds what the previous pincode filled in. Returns the same object when nothing changes.
export function fillFromPincode(address, details, previous) {
  if (!details || details.missing) return address
  const next = { city: details.district || '', state: details.state || '' }
  const changes = {}
  for (const key of ['city', 'state']) {
    const current = String(address[key] || '').trim()
    if (next[key] && next[key] !== current && (!current || current === previous?.[key])) changes[key] = next[key]
  }
  return Object.keys(changes).length ? { ...address, ...changes } : address
}

// What is sent to the server for a pin. The place found for it fills the address fields instead.
export const pinOnly = ({ lat, lng, accuracy }) => ({ lat, lng, ...(Number.isFinite(accuracy) ? { accuracy } : {}) })

// The pin set from the header is remembered briefly to prefill a new address; after that it may be somewhere else.
const KEY = 'janai_location'
const MAX_AGE = 12 * 60 * 60 * 1000

export function rememberPin(location) {
  try {
    if (location) localStorage.setItem(KEY, JSON.stringify({ location, at: Date.now() }))
    else localStorage.removeItem(KEY)
  } catch { /* storage unavailable: the pin is simply not remembered */ }
}

export function recentPin() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
    return saved && Date.now() - saved.at < MAX_AGE && hasPin(saved.location) ? saved.location : undefined
  } catch { return undefined }
}
