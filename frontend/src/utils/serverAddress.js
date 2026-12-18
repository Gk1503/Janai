// The staff app's server address. Pure functions (no import.meta.env), so Node tests can load them directly.

// Addresses that only exist on a local network: the backend running on a PC, reached over shop Wi-Fi.
const LOCAL_HOST = /^(localhost|127(?:\.\d{1,3}){3}|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|[a-z\d-]+\.local)$/i

export const isLocalNetworkHost = (hostname) => LOCAL_HOST.test(String(hostname || ''))

/**
 * Turns what someone types ("janai.in", "https://janai.in/", "192.168.1.20:5002", ".../api") into the
 * server's origin ("https://janai.in"). Plain http:// is accepted only for local-network addresses:
 * passwords and customer details must never cross the internet unencrypted.
 */
export function normalizeServerAddress(input) {
  const raw = String(input ?? '').trim()
  if (!raw) return { error: 'Enter your Janai server address.' }
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(raw)
  let url
  try {
    url = new URL(hasScheme ? raw : `http://${raw}`)
  } catch {
    return { error: 'That does not look like a web address. Example: https://janai.in' }
  }
  if (!['http:', 'https:'].includes(url.protocol)) return { error: 'Use an address that starts with https://' }
  if (!url.hostname || url.username || url.password || url.search || url.hash) return { error: 'Enter just the server address, for example https://janai.in' }
  const local = isLocalNetworkHost(url.hostname)
  const protocol = hasScheme ? url.protocol : (local ? 'http:' : 'https:')
  if (protocol === 'http:' && !local) return { error: 'Use https:// for a server on the internet. Plain http:// only works on your local Wi-Fi network.' }
  const path = url.pathname.replace(/\/+$/, '').replace(/\/api$/i, '')
  if (path) return { error: 'Enter just the server address, for example https://janai.in' }
  return { value: `${protocol}//${url.host}` }
}
