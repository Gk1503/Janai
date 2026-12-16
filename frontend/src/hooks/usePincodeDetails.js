import { useEffect, useState } from 'react'
import { describePincode } from '../utils/location'
import { isPincode } from './useDelivery'

// India Post's areas and region for a typed pincode: { areas, district, state } or { missing: true }.
// Undefined until the lookup for the current pincode has answered, and when the lookup is unavailable.
export function usePincodeDetails(pincode) {
  const [details, setDetails] = useState()
  const valid = isPincode(pincode)
  useEffect(() => {
    if (!valid) return undefined
    let active = true
    describePincode(pincode).then((found) => { if (active) setDetails({ ...found, pincode }) }).catch(() => { /* no details when the lookup is unavailable */ })
    return () => { active = false }
  }, [pincode, valid])
  return valid && details?.pincode === pincode ? details : undefined
}
