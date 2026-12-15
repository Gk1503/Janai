import { useState } from 'react'
import { LocateFixed, MapPin } from 'lucide-react'
import { findPlace, getCurrentLocation, hasPin, mapsPinHref } from '../utils/location'

// `addressPincode` is the pincode of the address this pin belongs to, so a mismatch can be pointed out.
// `onUsePincode`, when given, lets the customer put the pincode found at the pin into that address.
export function LocationPicker({ value, onChange, addressPincode = '', onUsePincode }) {
  const [step, setStep] = useState('') // '' | 'locating' | 'naming'
  const [reading, setReading] = useState()
  const [error, setError] = useState('')
  const [noPlace, setNoPlace] = useState(false)
  async function locate() {
    setStep('locating'); setError(''); setReading(undefined); setNoPlace(false)
    let location
    try { location = await getCurrentLocation({ onProgress: setReading }) } catch (locationError) { setError(locationError.message); setStep(''); return }
    setStep('naming')
    let place
    try { place = await findPlace(location) } catch { /* the pin is still useful to the rider without a name */ }
    setNoPlace(!place)
    onChange(place ? { ...location, place } : location)
    setStep('')
  }
  const pinned = hasPin(value)
  const place = pinned ? value.place : undefined
  const pincode = place?.postalCode || ''
  const mismatch = pincode && /^\d{6}$/.test(addressPincode) && addressPincode !== pincode
  const buttonText = step === 'locating' ? `Finding you…${reading ? ` (within ${reading.accuracy} m)` : ''}` : step === 'naming' ? 'Finding your area…' : pinned ? 'Update current location' : 'Use current location'
  return <div className="location-picker field-wide">
    <button type="button" className="button button-outline" disabled={Boolean(step)} onClick={locate}><LocateFixed size={16} />{buttonText}</button>
    <div className="location-details" aria-live="polite">
      {place?.label && <div className="location-place"><MapPin size={17} /><span><strong>{place.label}{pincode && ` ${pincode}`}</strong>
        {!pincode ? <small>We couldn’t find the pincode for this spot. Please type it.</small> : !place.pincodeVerified && <small>Please check the pincode.</small>}</span></div>}
      {mismatch && <p className="location-note">Your location looks like pincode {pincode}, but {onUsePincode ? `you entered ${addressPincode}.` : `this address has ${addressPincode}. Add your location only when you are at this address.`}
        {onUsePincode && <button type="button" className="text-link" onClick={() => onUsePincode(pincode)}>Use {pincode}</button>}</p>}
      {pinned
        ? <p className="location-status">Location added{value.accuracy ? ` (accurate to about ${value.accuracy} m)` : ''} · <a href={mapsPinHref(value)} target="_blank" rel="noreferrer">Check on map</a> · <button type="button" className="text-link" onClick={() => { setNoPlace(false); onChange(undefined) }}>Remove</button></p>
        : <p className="location-status">Tap this when you are at the delivery address, so the delivery person can find you.</p>}
      {pinned && noPlace && <p className="location-status">We couldn’t find the area name right now. Please type your address.</p>}
      {pinned && value.accuracy > 100 && <p className="location-status">This is not very precise. Turn on GPS and update it.</p>}
    </div>
    {error && <div className="form-error" role="alert">{error}</div>}
  </div>
}
