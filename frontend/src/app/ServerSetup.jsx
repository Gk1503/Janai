import { useState } from 'react'
import { ArrowRight, Server, ShieldCheck } from 'lucide-react'
import { getServerAddress, saveServerAddress } from '../services/server'
import { isLocalNetworkHost, normalizeServerAddress } from '../utils/serverAddress'

// Checks that the address really is a Janai server before saving it: GET /api/health answers { status: 'ok' }.
async function checkServer(address) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(`${address}/api/health`, { signal: controller.signal })
    const data = await response.json().catch(() => null)
    return response.ok && data?.status === 'ok'
  } catch {
    return false
  } finally {
    window.clearTimeout(timer)
  }
}

// Shown on first launch when the APK has no server built in, and from the sign-in screen ("Change").
// Rendered outside the router on first launch, so it takes callbacks instead of navigating.
export default function ServerSetup({ onDone, onCancel = null, signedIn = false }) {
  const [value, setValue] = useState(getServerAddress)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const checked = normalizeServerAddress(value)
  const local = checked.value && isLocalNetworkHost(new URL(checked.value).hostname)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (checked.error) { setError(checked.error); return }
    setBusy(true)
    setError('')
    const ok = await checkServer(checked.value)
    setBusy(false)
    if (!ok) {
      setError(local
        ? 'Could not reach the server. Check that the backend is running on that PC, the phone is on the same Wi-Fi, and the port is right (usually 5002).'
        : 'Could not reach the Janai server at that address. Check it and your internet connection.')
      return
    }
    saveServerAddress(checked.value)
    onDone(checked.value)
  }

  return <div className="rider-auth-page app-auth-page">
    <div className="rider-auth-card">
      <span className="app-auth-icon"><Server size={24} /></span>
      <h1 className="rider-auth-title">Connect to your Janai server</h1>
      <p className="rider-auth-description">Enter the address of the server that runs your Janai website and admin panel.</p>
      <form className="auth-form" onSubmit={submit}>
        <label className="field"><span>Server address</span>
          <input required inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck="false" placeholder="https://janai.in" value={value} onChange={(event) => { setValue(event.target.value); setError('') }} />
        </label>
        <p className="field-hint app-hint">On the shop Wi-Fi while testing, use the PC’s address, e.g. <code>192.168.1.20:5002</code>. Once the VPS is live, use its https:// address.</p>
        {signedIn && <p className="field-hint app-hint">Changing the server signs you out.</p>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="button button-primary button-full" disabled={busy || !value.trim()}>{busy ? 'Checking…' : 'Connect'}<ArrowRight size={16} /></button>
        {onCancel && <button type="button" className="button button-outline button-full" onClick={onCancel}>Cancel</button>}
        <p className="auth-secure"><ShieldCheck size={14} />{local ? 'Local network only. Use https:// for the live server.' : 'Your connection to the server is encrypted.'}</p>
      </form>
    </div>
  </div>
}
