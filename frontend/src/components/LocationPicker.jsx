import { useState } from 'react'
import { LocateFixed } from 'lucide-react'
import { getCurrentLocation, hasPin, mapsPinHref } from '../utils/location'

export function LocationPicker({ value, onChange }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function locate() {
    setBusy(true); setError('')
    try { onChange(await getCurrentLocation()) } catch (locationError) { setError(locationError.message) } finally { setBusy(false) }
  }
  return <div className="location-picker field-wide">
    <button type="button" className="button button-outline" disabled={busy} onClick={locate}><LocateFixed size={16} />{busy ? 'Finding you…' : hasPin(value) ? 'Update current location' : 'Use current location'}</button>
    {hasPin(value)
      ? <p className="location-status">Location added{value.accuracy ? ` (within about ${value.accuracy} m)` : ''} · <a href={mapsPinHref(value)} target="_blank" rel="noreferrer">Check on map</a> · <button type="button" className="text-link" onClick={() => onChange(undefined)}>Remove</button></p>
      : <p className="location-status">Tap this when you are at the delivery address, so the delivery person can find you.</p>}
    {hasPin(value) && value.accuracy > 100 && <p className="location-status">This is not very precise. Turn on GPS and update it.</p>}
    {error && <div className="form-error" role="alert">{error}</div>}
  </div>
}
