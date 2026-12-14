import { createContext, useContext } from 'react'
import { TIME_SLOTS } from '../utils/validation'

// Provided by components/DeliveryProvider.jsx. Null (no provider) means "do not check".
export const DeliveryContext = createContext(null)
export const useDelivery = () => useContext(DeliveryContext)

export const isPincode = (value) => /^[1-9]\d{5}$/.test(value)

// The first slot that has not started yet: a later one today, otherwise the first one tomorrow.
export function nextDeliverySlot(now = new Date()) {
  const startHour = (slot) => { const [, hour, half] = slot.match(/^(\d+):\d+ (AM|PM)/); return (Number(hour) % 12) + (half === 'PM' ? 12 : 0) }
  const today = TIME_SLOTS.find((slot) => startHour(slot) > now.getHours())
  const slot = (today || TIME_SLOTS[0]).replaceAll(':00', '').replace(' - ', '–')
  return `${today ? 'Today' : 'Tomorrow'}, ${slot}`
}
