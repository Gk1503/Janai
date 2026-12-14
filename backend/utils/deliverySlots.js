// The store runs on Indian time, whatever time zone the server is in.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const startHour = (slot) => {
  const [, hour, half] = slot.match(/^(\d+):\d+ (AM|PM)/);
  return (Number(hour) % 12) + (half === 'PM' ? 12 : 0);
};

// True when the chosen slot is for today and has already started.
export function isSlotOver(deliveryDate, slot, now = new Date()) {
  if (!slot) return false;
  const india = new Date(now.getTime() + IST_OFFSET_MS);
  return String(deliveryDate).slice(0, 10) === india.toISOString().slice(0, 10) && startHour(slot) <= india.getUTCHours();
}
