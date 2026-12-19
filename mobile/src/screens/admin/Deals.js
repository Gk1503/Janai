import { useState } from 'react'
import { Alert, Image, ScrollView, Text, View } from 'react-native'
import api, { getApiError } from '../../api'
import { Badge, Button, Chips, Empty, ErrorText, Field, formatDateTime, formatPrice, styles } from '../../ui'
import { Choice, Photos, Section, Toggle, useData } from './kit'
import Sheet from './Sheet'
import { useSave } from './useSave'

const SECTIONS = [{ key: 'best_deals', label: 'Best Deals', flag: 'bestDealsEnabled' }, { key: 'seasonal_deals', label: 'Seasonal Deals', flag: 'seasonalDealsEnabled' }]
const STATUS = { live: 'Active', scheduled: 'Scheduled', expired: 'Expired', inactive: 'Inactive' }
const pad = (value) => String(value).padStart(2, '0')
const toLocal = (value) => { const d = new Date(value); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}` }
const fromLocal = (value) => new Date(value.trim().replace(' ', 'T'))

function Picker({ section, selected, onToggle }) {
  const [query, setQuery] = useState('')
  const { data, error } = useData(`/admin/deals/products?section=${section}&scope=marked&q=${encodeURIComponent(query.trim())}`)
  return <>
    <Field label="Search products marked for this section" value={query} onChangeText={setQuery} />
    <Text style={styles.muted}>Mark products under Promotional placement when editing a product.</Text>
    <ErrorText>{error}</ErrorText>
    {data?.products.filter((product) => !selected.includes(product._id)).map((product) => <Button key={product._id} outline title={`Add ${product.name} (${formatPrice(product.price)})`} onPress={() => onToggle(product)} />)}
  </>
}

// `details` is the saved promotion with its banner and product names (absent for a new one).
function Form({ section, promotion, details, onClose, onSaved }) {
  const full = details?.full
  const [form, setForm] = useState(() => ({
    title: promotion?.title || '', description: promotion?.description || '', badgeText: promotion?.badgeText || '',
    promotionType: promotion?.promotionType || 'display_only', discountType: promotion?.discountType || 'percentage', discountValue: String(promotion?.discountValue ?? ''),
    bannerImage: full?.bannerImage || '', products: full?.products || [], hidden: full?.homepageHidden || [], categories: promotion?.categories || [],
    startAt: toLocal(promotion?.startAt || Date.now()), endAt: toLocal(promotion?.endAt || Date.now() + 7 * 864e5),
    isActive: promotion ? promotion.isActive : true, displayOrder: String(promotion?.displayOrder ?? ''),
  }))
  const [names, setNames] = useState(() => Object.fromEntries((details?.products || []).map((item) => [item._id, item.name])))
  const categories = useData('/categories')
  const { busy, error, setError, save } = useSave()
  const seasonal = section === 'seasonal_deals'
  const actual = form.promotionType === 'actual_discount'
  const set = (key) => (value) => setForm((old) => ({ ...old, [key]: value }))
  const flip = (key, value) => set(key)(form[key].includes(value) ? form[key].filter((item) => item !== value) : [...form[key], value])
  const add = (product) => { setNames((old) => ({ ...old, [product._id]: product.name })); flip('products', product._id) }
  const move = (index, step) => {
    const next = [...form.products]
    ;[next[index], next[index + step]] = [next[index + step], next[index]]
    set('products')(next)
  }

  function submit() {
    if (seasonal && form.products.length < 3) return setError('Select at least 3 products for a Seasonal Deal.')
    const start = fromLocal(form.startAt)
    const end = fromLocal(form.endAt)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return setError('Enter dates as YYYY-MM-DD HH:MM.')
    const payload = {
      title: form.title, description: form.description, badgeText: form.badgeText, promotionType: form.promotionType, bannerImage: form.bannerImage,
      products: form.products, categories: form.categories, startAt: start.toISOString(), endAt: end.toISOString(), isActive: form.isActive,
      discountType: actual ? form.discountType : null, discountValue: actual ? (form.discountValue === '' ? '' : Number(form.discountValue)) : null,
      ...(form.displayOrder !== '' ? { displayOrder: Number(form.displayOrder) } : {}),
      ...(seasonal ? { homepageHidden: form.hidden.filter((id) => form.products.includes(id)) } : {}),
      ...(promotion ? {} : { section }),
    }
    save(async () => {
      if (promotion) await api.put(`/admin/deals/${promotion._id}`, payload)
      else await api.post('/admin/deals', payload)
      onSaved()
      onClose()
    })
  }

  return <Sheet title={promotion ? 'Edit promotion' : 'New promotion'} onClose={onClose}>
    <Field label="Title (optional)" value={form.title} onChangeText={set('title')} autoCapitalize="sentences" />
    <Field label="Description" value={form.description} onChangeText={set('description')} autoCapitalize="sentences" />
    <Field label="Badge text" value={form.badgeText} onChangeText={set('badgeText')} />
    <Field label="Display order (lower shows first)" value={form.displayOrder} onChangeText={set('displayOrder')} keyboardType="number-pad" />
    <Choice label="Type" value={form.promotionType} options={[{ key: 'display_only', label: 'Display only' }, { key: 'actual_discount', label: 'Actual discount' }]} onChange={set('promotionType')} />
    {actual && <>
      <Choice label="Discount" value={form.discountType} options={[{ key: 'percentage', label: 'Percentage' }, { key: 'fixed', label: 'Fixed ₹' }]} onChange={set('discountType')} />
      <Field label={form.discountType === 'percentage' ? 'Percent off' : 'Rupees off'} value={form.discountValue} onChangeText={set('discountValue')} keyboardType="decimal-pad" />
    </>}
    <Field label="Starts (YYYY-MM-DD HH:MM)" value={form.startAt} onChangeText={set('startAt')} />
    <Field label="Ends (YYYY-MM-DD HH:MM)" value={form.endAt} onChangeText={set('endAt')} />
    <Section title={`Products (${form.products.length} selected)`}>
      {form.products.map((id, index) => <View key={id} style={{ gap: 4 }}>
        <Text style={styles.text}>{names[id] || 'Product'}</Text>
        {seasonal && <Toggle label="Show on homepage banner" value={!form.hidden.includes(id)} onChange={() => flip('hidden', id)} />}
        <View style={styles.actions}>
          {seasonal && <Button outline title="↑" disabled={index === 0} onPress={() => move(index, -1)} />}
          {seasonal && <Button outline title="↓" disabled={index === form.products.length - 1} onPress={() => move(index, 1)} />}
          <Button outline danger title="Remove" onPress={() => flip('products', id)} />
        </View>
      </View>)}
      <Picker section={section} selected={form.products} onToggle={add} />
    </Section>
    <Section title="Whole categories">
      {categories.data?.categories.map((item) => <Toggle key={item._id} label={item.name} value={form.categories.includes(item.name)} onChange={() => flip('categories', item.name)} />)}
    </Section>
    <Section title={seasonal ? 'Background image' : 'Promotional image'}>
      <Photos images={form.bannerImage ? [form.bannerImage] : []} max={1} maxSide={1400} onChange={(images) => set('bannerImage')(images[0] || '')} />
    </Section>
    <Toggle label="Active" value={form.isActive} onChange={set('isActive')} />
    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={submit} />
  </Sheet>
}

// Loads the banner and selected products before the edit form, so saving never drops them.
function Edit(props) {
  const full = useData(`/admin/deals/${props.promotion._id}`)
  const preview = useData(`/admin/deals/${props.promotion._id}/preview`)
  if (!full.data || !preview.data) return <Sheet title="Edit promotion" onClose={props.onClose}><ErrorText>{full.error || preview.error}</ErrorText>{!(full.error || preview.error) && <Empty loading />}</Sheet>
  return <Form {...props} details={{ full: full.data.promotion, products: preview.data.preview.products }} />
}

function Preview({ promotion, onClose }) {
  const { data, error } = useData(`/admin/deals/${promotion._id}/preview`)
  return <Sheet title={promotion.title || 'Preview'} onClose={onClose}>
    <ErrorText>{error}</ErrorText>
    {!data ? !error && <Empty loading /> : <>
      <Badge text={data.visibleToCustomers ? 'Visible to customers' : 'Not visible to customers'} />
      {!!data.preview.bannerImage && <Image source={{ uri: data.preview.bannerImage }} style={{ height: 160, borderRadius: 10 }} />}
      <Text style={styles.text}>{data.preview.description}</Text>
      {data.preview.products.map((product) => <Section key={product._id}><Text style={styles.text}>{product.name} · {formatPrice(product.offer?.finalPrice ?? product.price)}</Text></Section>)}
    </>}
  </Sheet>
}

export default function Deals({ version }) {
  const [section, setSection] = useState('best_deals')
  const [editing, setEditing] = useState(null)
  const [previewing, setPreviewing] = useState(null)
  const { data, error, loading, reload } = useData(`/admin/deals?section=${section}`, version)
  const info = SECTIONS.find((item) => item.key === section)
  const promotions = data?.promotions || []
  const run = async (work) => {
    try { await work(); reload() } catch (requestError) { Alert.alert('Not saved', getApiError(requestError)) }
  }
  const reorder = (index, step) => {
    const ids = promotions.map((item) => item._id)
    ;[ids[index], ids[index + step]] = [ids[index + step], ids[index]]
    run(() => api.put('/admin/deals/reorder', { section, ids }))
  }
  const remove = (item) => Alert.alert(`Delete ${item.title || 'this promotion'}?`, 'This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => run(() => api.delete(`/admin/deals/${item._id}`)) },
  ])

  return <View style={styles.screen}>
    <Chips items={SECTIONS} value={section} onChange={setSection} />
    <ScrollView contentContainerStyle={styles.list}>
      <ErrorText>{error}</ErrorText>
      {loading ? <Empty loading /> : <>
        <Section><Toggle label={`Show ${info.label} to customers`} value={data?.settings?.[info.flag] === true} onChange={(value) => run(() => api.patch('/admin/deals/settings', { [info.flag]: value }))} /></Section>
        <Button title="New promotion" onPress={() => setEditing({})} />
      </>}
      {promotions.map((item, index) => <Section key={item._id} title={item.title || 'Untitled'}>
        <View style={styles.row}><Text style={styles.muted}>{item.promotionType === 'actual_discount' ? item.discountLabel : 'Display only'} · {item.products.length} products</Text><Badge text={STATUS[item.status] || item.status} /></View>
        <Text style={styles.muted}>{formatDateTime(item.startAt)} to {formatDateTime(item.endAt)}</Text>
        <Toggle label="Active" value={item.isActive} onChange={(isActive) => run(() => api.patch(`/admin/deals/${item._id}/active`, { isActive }))} />
        <View style={styles.actions}>
          <Button outline title="Edit" onPress={() => setEditing(item)} />
          <Button outline title="Preview" onPress={() => setPreviewing(item)} />
          <Button outline title="↑" disabled={index === 0} onPress={() => reorder(index, -1)} />
          <Button outline title="↓" disabled={index === promotions.length - 1} onPress={() => reorder(index, 1)} />
          <Button outline danger title="Delete" onPress={() => remove(item)} />
        </View>
      </Section>)}
    </ScrollView>
    {editing && (editing._id
      ? <Edit section={section} promotion={editing} onClose={() => setEditing(null)} onSaved={reload} />
      : <Form section={section} onClose={() => setEditing(null)} onSaved={reload} />)}
    {previewing && <Preview promotion={previewing} onClose={() => setPreviewing(null)} />}
  </View>
}
