import Settings from '../models/Settings.js';

const PINCODE = /^[1-9]\d{5}$/;

export function normalizePincodes(input) {
  if (!Array.isArray(input)) return { error: 'Send a list of pincodes.' };
  const value = [...new Set(input.map((item) => String(item).trim()).filter(Boolean))];
  const invalid = value.find((item) => !PINCODE.test(item));
  if (invalid) return { error: `${invalid.slice(0, 12)} is not a valid 6-digit pincode.` };
  if (value.length > 1000) return { error: 'Too many pincodes.' };
  return { value };
}

// An empty list means delivery is not restricted. A failed settings read never blocks checkout
// (the same rule as loadOrderPricingRules).
export async function isPincodeServiceable(postalCode) {
  try {
    const doc = await Settings.findOne({}, 'serviceablePincodes').lean();
    const list = doc?.serviceablePincodes || [];
    return !list.length || list.includes(String(postalCode).trim());
  } catch {
    return true;
  }
}
