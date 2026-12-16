import { useEffect, useState } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AppContexts'
import { DeliveryContext, isPincode } from '../hooks/useDelivery'
import { digitsOnly } from '../utils/validation'
import { recentPin, rememberPin } from '../utils/location'
import { usePincodeDetails } from '../hooks/usePincodeDetails'
import { LocationPicker } from './LocationPicker'
import { Modal } from './UI'

const STORAGE_KEY = 'janai_pincode'
const readSaved = () => { try { return localStorage.getItem(STORAGE_KEY) || '' } catch { return '' } }

function PincodeModal({ initial, areas, onSave, onClose }) {
  const [value, setValue] = useState(initial)
  const [location, setLocation] = useState(recentPin)
  // The customer asked to use where they are, so the pincode found there replaces the one shown.
  function changeLocation(next) { setLocation(next); rememberPin(next); if (next?.place?.postalCode) setValue(next.place.postalCode) }
  const details = usePincodeDetails(value)
  const unserved = isPincode(value) && areas.length > 0 && !areas.includes(value)
  function submit(event) {
    event.preventDefault()
    if (isPincode(value) && !unserved) onSave(value, location?.place?.postalCode === value ? location.place.area : '')
  }
  return <Modal title="Where should we deliver?" onClose={onClose}>
    <form className="auth-form" onSubmit={submit}>
      <LocationPicker value={location} onChange={changeLocation} addressPincode={value} onUsePincode={setValue} />
      <label className="field"><span>Delivery pincode</span><input inputMode="numeric" autoComplete="postal-code" maxLength={6} value={value} onChange={(event) => setValue(digitsOnly(event.target.value).slice(0, 6))} placeholder="6-digit pincode" /></label>
      {isPincode(value) && details && !unserved && (details.missing
        ? <div className="field-warning">We couldn’t find this pincode. Please check it.</div>
        : <div className="field-hint">{[details.areas.slice(0, 3).join(', '), [details.district, details.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</div>)}
      {unserved && <div className="form-error" role="alert">Sorry, we don’t deliver to {value} yet.</div>}
      <button className="button button-primary button-full" disabled={!isPincode(value) || unserved}>Confirm pincode</button>
    </form>
  </Modal>
}

export function DeliveryProvider({ children }) {
  const { user } = useAuth()
  // An empty list means the owner has not restricted delivery, so every pincode is accepted.
  const [areas, setAreas] = useState([])
  const [chosen, setChosen] = useState(readSaved)
  const [promptOpen, setPromptOpen] = useState(false)
  const [pinned, setPinned] = useState({}) // the area named at a pin, for the pincode found there
  useEffect(() => {
    api.get('/settings/delivery-area').then(({ data }) => setAreas(data.pincodes || [])).catch(() => {})
  }, [])
  const saved = user?.addresses?.find((address) => address.isDefault) || user?.addresses?.[0]
  const pincode = chosen || saved?.postalCode || ''
  const details = usePincodeDetails(pincode)
  // The area at the customer's pin when it is in this pincode, else India Post's first area for it.
  const area = (pinned.pincode === pincode && pinned.area) || (details && !details.missing ? details.areas[0] : '') || ''
  const deliversTo = (value) => !areas.length || areas.includes(value)
  const serviceable = !pincode || deliversTo(pincode)
  const openPrompt = () => setPromptOpen(true)
  // Call before putting something in the cart: asks for a pincode when one is needed.
  function ensureDeliverable() {
    if (!areas.length || (pincode && serviceable)) return true
    openPrompt()
    return false
  }
  function save(value, pinArea) {
    setPinned(pinArea ? { pincode: value, area: pinArea } : {})
    try { localStorage.setItem(STORAGE_KEY, value) } catch { /* storage unavailable: kept for this visit only */ }
    setChosen(value)
    setPromptOpen(false)
  }
  return <DeliveryContext.Provider value={{ pincode, area, serviceable, deliversTo, openPrompt, ensureDeliverable }}>
    {children}
    {promptOpen && <PincodeModal initial={pincode} areas={areas} onSave={save} onClose={() => setPromptOpen(false)} />}
  </DeliveryContext.Provider>
}
