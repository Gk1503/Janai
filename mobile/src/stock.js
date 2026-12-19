// Stock state of a product, by the same rule as the backend: empty is out; at or below a set minimum is low.
const state = (stock, minimum) => (stock <= 0 ? 'out' : minimum > 0 && stock <= minimum ? 'low' : 'ok')

export function stockRows(product) {
  const variations = (product.variations || []).filter((item) => item.isActive !== false)
  const rows = variations.length
    ? variations.map((item) => ({ id: item._id, label: item.label, stock: item.stock, unit: item.unit, minimum: item.minStockThreshold }))
    : [{ id: 'legacy', label: product.unit, stock: product.stock, unit: product.unit, minimum: product.minStockThreshold }]
  return rows.map((row) => ({ ...row, state: state(row.stock, row.minimum) }))
}

export function stockState(product) {
  const states = stockRows(product).map((row) => row.state)
  if (states.every((value) => value === 'out')) return 'out'
  return states.some((value) => value !== 'ok') ? 'low' : 'ok'
}
