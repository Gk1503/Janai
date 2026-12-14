const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Shop search: matches part of a word ("tom" finds Tomato), in the product name or category. Every typed word
// must match, and a trailing plural "s"/"es" is ignored ("tomatoes" finds Tomato). Returns null for a blank term.
export function productSearchFilter(q) {
  const words = String(q || '').trim().slice(0, 80).split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return words.map((word) => {
    const stem = word.length > 3 ? word.replace(/(es|s)$/i, '') : word;
    const regex = new RegExp(escapeRegex(stem), 'i');
    return { $or: [{ name: regex }, { category: regex }] };
  });
}
