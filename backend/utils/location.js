// A customer's optional map pin. Anything that is not a real coordinate is dropped, never stored.
export function normalizeLocation(input) {
  const { lat, lng, accuracy } = input || {};
  if (typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return undefined;
  return { lat, lng, ...(typeof accuracy === 'number' && accuracy >= 0 ? { accuracy: Math.round(accuracy) } : {}) };
}
