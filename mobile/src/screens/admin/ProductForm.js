import { useState } from 'react'
import { Alert, View } from 'react-native'
import api from '../../api'
import { Button, ErrorText, Field, styles } from '../../ui'
import { Choice, Line, Photos, Section, Select, Toggle, opt, useData } from './kit'
import { useSave } from './useSave'
import VendorForm from './VendorForm'
import { PriceHistory, Purchases } from './VendorHistory'

const UNITS = opt(['kg', 'g', 'pcs', 'L', 'ml', 'dozen', 'pack'])
const SUB_CATEGORIES = ['Leafy Greens', 'Daily Essentials', 'Atta & Rice', 'Dal', 'Oil', 'Masala']
const MOQ = [['normalMoq', 'Normal order minimum'], ['bulkMoq', 'Bulk minimum (blank = normal)'], ['preOrderMoq', 'Pre-order minimum (blank = normal)']]
const text = (value) => (value === undefined || value === null ? '' : String(value))
let rowKey = 0

const toVendorRow = (vendor = {}) => ({
  key: vendor._id || `new-${++rowKey}`, _id: vendor._id, vendorRef: vendor.vendorRef || null, name: vendor.name || '',
  purchasePrice: text(vendor.purchasePrice || ''), moq: vendor.moq || '', leadTime: vendor.leadTime || '', preferred: Boolean(vendor.preferred),
  lastPurchasePrice: text(vendor.lastPurchasePrice), lastPurchaseDate: vendor.lastPurchaseDate ? String(vendor.lastPurchaseDate).slice(0, 10) : '', notes: vendor.notes || '',
})

// Add (no product) or edit a product: the same fields and rules as the website's product form.
export default function ProductForm({ product, isOwner, onSaved }) {
  const edit = Boolean(product)
  const [form, setForm] = useState(() => ({
    name: product?.name || '', category: product?.category || '', subCategory: product?.subCategory || '', description: product?.description || '',
    price: text(product?.price), unit: product?.unit || 'kg', stock: text(product?.stock ?? 0),
    preOrderAvailable: Boolean(product?.preOrderAvailable), bulkAvailable: Boolean(product?.bulkAvailable), featured: Boolean(product?.featured),
    normalMoq: text(product?.normalMoq), bulkMoq: text(product?.bulkMoq), preOrderMoq: text(product?.preOrderMoq),
  }))
  const [images, setImages] = useState(product?.images || [])
  const [vendors, setVendors] = useState(() => (product?.vendors || []).map(toVendorRow))
  const before = { bestDeals: product?.dealPlacements?.bestDeals === true, seasonalDeals: product?.dealPlacements?.seasonalDeals === true }
  const [placements, setPlacements] = useState(before)
  const [calc, setCalc] = useState({ purchase: '', fixed: '', percent: '', gst: 0 })
  const [quickAdd, setQuickAdd] = useState(null)
  const [history, setHistory] = useState(null)
  const categories = useData('/categories')
  // Universal pricing rules are owner-only; other staff simply do not get the suggestion.
  const rules = useData(isOwner ? '/settings/pricing-rules' : '/categories')
  const central = useData('/vendors')
  const { busy, error, setError, save } = useSave()

  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }))
  const bind = (key) => ({ value: form[key], onChangeText: set(key) })
  const setVendor = (rowId, patch) => setVendors((rows) => rows.map((row) => (row.key === rowId ? { ...row, ...patch } : row)))
  const bindCalc = (key) => ({ value: calc[key], onChangeText: (value) => setCalc((current) => ({ ...current, [key]: value })) })

  const names = (categories.data?.categories || []).filter((item) => item.status === 'Active').map((item) => item.name)
  if (form.category && !names.includes(form.category)) names.unshift(form.category)
  const centralList = central.data?.vendors || []

  const purchase = Number(calc.purchase) || 0
  const selling = Number(form.price) || 0
  const suggested = purchase + (Number(calc.fixed) || 0) + (purchase * (Number(calc.percent) || 0)) / 100
  const rule = purchase > 0 ? (rules.data?.settings?.pricingRules || []).find((item) => purchase >= item.minPurchasePrice && (item.maxPurchasePrice == null || purchase < item.maxPurchasePrice)) : null
  const universal = rule ? purchase + (Number(rule.fixedProfit) || 0) + (purchase * (Number(rule.profitPercent) || 0)) / 100 : null

  function submit() {
    if (!form.name.trim() || !form.category || !form.description.trim()) return setError('Enter the name, category and description.')
    if (!form.price.trim() || !(Number(form.price) >= 0)) return setError('Enter a valid selling price.')
    if (!edit && !(Number(form.stock) >= 0)) return setError('Enter a valid stock quantity.')
    for (const [key, label] of MOQ) if (form[key] !== '' && !(Number(form[key]) >= 0)) return setError(`${label}: enter 0 or more.`)
    const payload = {
      ...form,
      name: form.name.trim().replace(/^./, (letter) => letter.toUpperCase()),
      price: Number(form.price),
      stock: Number(form.stock),
      ...Object.fromEntries(MOQ.map(([key]) => [key, form[key] === '' ? null : Number(form[key])])),
      images,
      vendors: vendors.filter((row) => row.name.trim() || Number(row.purchasePrice) > 0).map(({ key: _key, _id, vendorRef, ...row }) => ({
        ...row,
        ...(_id ? { _id } : {}),
        ...(vendorRef ? { vendorRef } : {}),
        name: row.name.trim(),
        purchasePrice: Number(row.purchasePrice) || 0,
        lastPurchasePrice: row.lastPurchasePrice === '' ? null : Number(row.lastPurchasePrice),
        lastPurchaseDate: row.lastPurchaseDate || null,
      })),
    }
    // Sent only when the owner changed it, so an ordinary edit never touches promotions.
    if (isOwner && (placements.bestDeals !== before.bestDeals || placements.seasonalDeals !== before.seasonalDeals)) payload.dealPlacements = placements
    const done = async () => { await onSaved(); Alert.alert(edit ? 'Product updated' : 'Product added') }
    save(async () => {
      try {
        if (edit) await api.put(`/products/${product._id}`, payload)
        else await api.post('/products', payload)
      } catch (requestError) {
        if (requestError.response?.data?.code !== 'PLACEMENT_IN_USE') throw requestError
        return Alert.alert('Remove from promotions?', `${requestError.response.data.message}\n\nThe product itself is not deleted.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Continue', onPress: () => save(async () => { await api.put(`/products/${product._id}`, { ...payload, removeFromPromotions: true }); await done() }) },
        ])
      }
      await done()
    })
  }

  return <View style={{ gap: 10 }}>
    <Section title="Product information">
      <Field label="Product name" autoCapitalize="sentences" {...bind('name')} />
      <Select label="Category" value={form.category} options={opt(names)} onChange={set('category')} />
      <Field label="Sub-category (optional)" autoCapitalize="words" {...bind('subCategory')} />
      <Choice value={form.subCategory} options={opt(SUB_CATEGORIES)} onChange={set('subCategory')} />
      <Choice label="Unit" value={form.unit} options={UNITS} onChange={set('unit')} />
      {!edit && <Field label="Opening stock" keyboardType="decimal-pad" {...bind('stock')} />}
      <Field label="Description" multiline autoCapitalize="sentences" {...bind('description')} />
    </Section>

    <Section title="Product images" note="The first photo is the main one.">
      <Photos images={images} onChange={setImages} />
    </Section>

    <Section title="Pricing" note="Only the selling price is saved; the rest helps you work it out.">
      <Field label={`Purchase price (₹ per ${form.unit})`} keyboardType="decimal-pad" {...bindCalc('purchase')} />
      <Field label={`Selling price (₹ per ${form.unit})`} keyboardType="decimal-pad" {...bind('price')} />
      <Field label="Add fixed amount (₹)" keyboardType="decimal-pad" {...bindCalc('fixed')} />
      <Field label="Add profit (%)" keyboardType="decimal-pad" {...bindCalc('percent')} />
      {purchase > 0 && <Button outline title={`Use suggested ₹${suggested.toFixed(2)}`} onPress={() => set('price')(suggested.toFixed(2))} />}
      {universal !== null && <Button outline title={`Use universal pricing ₹${universal.toFixed(2)}`} onPress={() => set('price')(universal.toFixed(2))} />}
      <Line label="Profit" value={purchase > 0 ? `₹${(selling - purchase).toFixed(2)}` : '—'} />
      <Line label="Profit %" value={purchase > 0 ? `${(((selling - purchase) / purchase) * 100).toFixed(1)}%` : '—'} />
      <Line label="Margin %" value={purchase > 0 && selling > 0 ? `${(((selling - purchase) / selling) * 100).toFixed(1)}%` : '—'} />
      <Choice label="GST" value={calc.gst} options={[0, 5, 12, 18, 28].map((rate) => ({ key: rate, label: `${rate}%` }))} onChange={(gst) => setCalc({ ...calc, gst })} />
      <Line label="Final price incl. GST" value={`₹${(selling * (1 + calc.gst / 100)).toFixed(2)}`} />
    </Section>

    <Section title="Product options">
      <Toggle label="Pre-order available" value={form.preOrderAvailable} onChange={set('preOrderAvailable')} />
      <Toggle label="Bulk order available" value={form.bulkAvailable} onChange={set('bulkAvailable')} />
      <Toggle label="Featured" value={form.featured} onChange={set('featured')} />
    </Section>

    {isOwner && <Section title="Promotional placement" note="Makes the product available in Deals. It does not change the price.">
      <Toggle label="Best Deals" value={placements.bestDeals} onChange={(value) => setPlacements({ ...placements, bestDeals: value })} />
      <Toggle label="Seasonal Deals" value={placements.seasonalDeals} onChange={(value) => setPlacements({ ...placements, seasonalDeals: value })} />
    </Section>}

    <Section title="Ordering rules" note="Smallest quantity a customer can order. Blank means no minimum.">
      {MOQ.map(([key, label]) => <Field key={key} label={`${label} (${form.unit})`} keyboardType="decimal-pad" {...bind(key)} />)}
    </Section>

    <Section title="Vendors & procurement">
      {vendors.map((row, index) => <Section key={row.key} title={`Vendor ${index + 1}`}>
        {!(row._id && !row.vendorRef) && !central.error
          ? <>
            <Select label="Vendor / supplier" value={row.vendorRef} placeholder={row.name || 'Select a vendor…'}
              options={centralList.filter((item) => item.status === 'Active' || item._id === row.vendorRef).map((item) => ({ key: item._id, label: [item.name, item.phone].filter(Boolean).join(' · ') }))}
              onChange={(id) => setVendor(row.key, { vendorRef: id, name: centralList.find((item) => item._id === id)?.name || row.name })} />
            <Button outline title="Add new vendor" onPress={() => setQuickAdd(row.key)} />
          </>
          : <Field label="Vendor name" value={row.name} onChangeText={(name) => setVendor(row.key, { name })} />}
        <Field label="Purchase price (₹)" value={row.purchasePrice} onChangeText={(purchasePrice) => setVendor(row.key, { purchasePrice })} keyboardType="decimal-pad" />
        <Field label="Minimum order quantity" value={row.moq} onChangeText={(moq) => setVendor(row.key, { moq })} />
        <Field label="Lead time" value={row.leadTime} onChangeText={(leadTime) => setVendor(row.key, { leadTime })} />
        <Field label="Last purchase price (₹)" value={row.lastPurchasePrice} onChangeText={(lastPurchasePrice) => setVendor(row.key, { lastPurchasePrice })} keyboardType="decimal-pad" />
        <Field label="Last purchase date (YYYY-MM-DD)" value={row.lastPurchaseDate} onChangeText={(lastPurchaseDate) => setVendor(row.key, { lastPurchaseDate })} />
        <Field label="Notes" value={row.notes} onChangeText={(notes) => setVendor(row.key, { notes })} />
        <Toggle label="Preferred vendor" value={row.preferred} onChange={(preferred) => setVendors((rows) => rows.map((item) => ({ ...item, preferred: item.key === row.key ? preferred : false })))} />
        {!!row.purchasePrice && <Button outline title="Use as pricing purchase price" onPress={() => setCalc({ ...calc, purchase: row.purchasePrice })} />}
        {!!row._id && <View style={styles.actions}>
          <Button outline title="Price history" onPress={() => setHistory({ kind: 'price', row })} />
          <Button outline title="Purchases" onPress={() => setHistory({ kind: 'purchase', row })} />
        </View>}
        <Button outline danger title="Remove vendor" onPress={() => setVendors((rows) => rows.filter((item) => item.key !== row.key))} />
      </Section>)}
      <Button outline title="Add vendor" onPress={() => setVendors((rows) => [...rows, toVendorRow()])} />
    </Section>

    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Saving…' : edit ? 'Save changes' : 'Add product'} disabled={busy} onPress={submit} />

    {quickAdd && <VendorForm onClose={() => setQuickAdd(null)} onSaved={(created) => { setVendor(quickAdd, { vendorRef: created._id, name: created.name }); central.reload() }} />}
    {history?.kind === 'price' && <PriceHistory productId={product._id} vendorId={history.row._id} name={history.row.name} onClose={() => setHistory(null)} />}
    {history?.kind === 'purchase' && <Purchases productId={product._id} vendorId={history.row._id} name={history.row.name} unit={form.unit} onClose={() => setHistory(null)} />}
  </View>
}
