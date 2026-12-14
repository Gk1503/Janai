export const hasPin = (location) => Number.isFinite(location?.lat) && Number.isFinite(location?.lng)

export const mapsPinHref = ({ lat, lng }) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`

// Asks the browser for the device position. Rejects with a message that can be shown to the customer.
export function getCurrentLocation() {
  return new Promise((resolve, reject) => {
    // Browsers only share a position on https or localhost.
    if (!navigator.geolocation || window.isSecureContext === false) { reject(new Error('Location is not available here. Please type your address.')); return }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: Number(coords.latitude.toFixed(6)), lng: Number(coords.longitude.toFixed(6)), accuracy: Math.round(coords.accuracy) }),
      (error) => reject(new Error(error.code === 1 ? 'Location permission is off. Allow it in your browser settings, or type your address.' : 'Could not find your location. Please try again.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  })
}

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
