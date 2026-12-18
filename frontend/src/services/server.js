import { normalizeServerAddress } from '../utils/serverAddress'

// The website is served by the same server as the API, so it uses relative /api paths. The staff app is
// a bundle installed on the phone, so it needs the server's full address: the one built into the APK
// (VITE_SERVER_URL in .env.app), or one entered on the phone (for example the PC on the shop's Wi-Fi
// while testing, before the VPS is ready).
export const IS_STAFF_APP = import.meta.env.VITE_TARGET === 'app'
const STORAGE_KEY = 'janai_server_url'
// The built-in address that was current when the phone saved its own. A new APK with a different
// built-in address (the VPS, after testing on the shop Wi-Fi) takes over from an address saved earlier.
const BUILT_IN_AT_SAVE_KEY = 'janai_server_url_built_in'

export const builtInServerAddress = () => normalizeServerAddress(import.meta.env.VITE_SERVER_URL || '').value || ''

export function getServerAddress() {
  if (!IS_STAFF_APP) return ''
  const builtIn = builtInServerAddress()
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && (!builtIn || localStorage.getItem(BUILT_IN_AT_SAVE_KEY) === builtIn)) return saved
  } catch { /* storage unavailable: fall back to the built-in address */ }
  return builtIn
}

export const hasServerAddress = () => !IS_STAFF_APP || Boolean(getServerAddress())

export function saveServerAddress(address) {
  localStorage.setItem(STORAGE_KEY, address)
  localStorage.setItem(BUILT_IN_AT_SAVE_KEY, builtInServerAddress())
}

export function apiBaseUrl() {
  if (!IS_STAFF_APP) return import.meta.env.VITE_API_URL || '/api'
  const server = getServerAddress()
  return server ? `${server}/api` : '/api'
}

// Live updates (Socket.IO) are served by the same server as the API, at /socket.io. Undefined means
// "the page's own origin", which is right for the website.
export function liveServerUrl() {
  if (IS_STAFF_APP) return getServerAddress() || undefined
  const api = import.meta.env.VITE_API_URL
  return api && /^https?:\/\//i.test(api) ? new URL(api).origin : undefined
}
