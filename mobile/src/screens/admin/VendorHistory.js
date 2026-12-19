import { useState } from 'react'
import { Alert, Text, View } from 'react-native'
import api, { getApiError } from '../../api'
import { Badge, Button, Empty, ErrorText, Field, formatDate, formatDateTime, formatPrice, styles } from '../../ui'
import { Choice, Section, opt, useData } from './kit'
import Sheet from './Sheet'
import { useSave } from './useSave'

const today = () => new Date().toISOString().slice(0, 10)

export function PriceHistory({ productId, vendorId, name, onClose }) {
  const { data, error, loading } = useData(`/products/${productId}/vendors/${vendorId}/price-history`)
  return <Sheet title={`Price history: ${name}`} onClose={onClose}>
    <ErrorText>{error}</ErrorText>
    {loading ? <Empty loading /> : !data?.history.length && !error && <Empty message="No price changes yet." />}
    {data?.history.map((entry) => <Section key={entry._id}>
      <Text style={styles.strong}>{formatPrice(entry.previousPrice)} → {formatPrice(entry.newPrice)}</Text>
      <Text style={styles.muted}>{formatDateTime(entry.createdAt)}{entry.reason ? ` · ${entry.reason}` : ''}</Text>
    </Section>)}
  </Sheet>
}

export function Purchases({ productId, vendorId, name, unit, onClose }) {
  const base = `/products/${productId}/vendors/${vendorId}/purchases`
  const { data, error, loading, reload } = useData(base)
  const [form, setForm] = useState(null)
  const { busy, error: formError, setError, save } = useSave()
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }))

  function submit() {
    const quantity = Number(form.quantity)
    const rate = Number(form.rate)
    if (!form.purchaseDate) return setError('Enter a purchase date.')
    if (!(quantity > 0)) return setError('Enter a valid quantity.')
    if (!form.rate.trim() || !(rate >= 0)) return setError('Enter a valid rate.')
    save(async () => {
      await api.post(base, { ...form, quantity, rate })
      setForm(null)
      reload()
    })
  }
  const receive = (purchase) => Alert.alert('Mark as received?', `This adds ${purchase.quantity} ${purchase.unit} to stock.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Received', onPress: () => api.patch(`${base}/${purchase._id}/receive`).then(reload).catch((e) => Alert.alert('Not saved', getApiError(e))) },
  ])

  return <Sheet title={`Purchases: ${name}`} onClose={onClose}>
    <ErrorText>{error}</ErrorText>
    {data?.summary.map((item) => <Section key={item.unit}><Text style={styles.text}>Received {item.receivedQuantity} {item.unit} · {formatPrice(item.totalCost)} · avg {formatPrice(item.avgCost)}/{item.unit}</Text></Section>)}
    {!form ? <Button title="Record purchase" onPress={() => setForm({ purchaseDate: today(), quantity: '', unit: unit || 'kg', rate: '', invoiceNumber: '', notes: '', status: 'Ordered' })} /> : <Section title="New purchase">
      <Field label="Date (YYYY-MM-DD)" value={form.purchaseDate} onChangeText={set('purchaseDate')} />
      <Choice label="Status" value={form.status} options={opt(['Ordered', 'Received'])} onChange={set('status')} />
      <Field label="Quantity" value={form.quantity} onChangeText={set('quantity')} keyboardType="decimal-pad" />
      <Choice label="Unit" value={form.unit} options={opt(['kg', 'g', 'pcs', 'L', 'ml', 'dozen', 'pack'])} onChange={set('unit')} />
      <Field label="Rate per unit (₹)" value={form.rate} onChangeText={set('rate')} keyboardType="decimal-pad" />
      <Field label="Invoice / reference" value={form.invoiceNumber} onChangeText={set('invoiceNumber')} />
      <Field label="Notes" value={form.notes} onChangeText={set('notes')} />
      <Text style={styles.strong}>Total {formatPrice((Number(form.quantity) || 0) * (Number(form.rate) || 0))}</Text>
      <ErrorText>{formError}</ErrorText>
      <Button title={busy ? 'Saving…' : 'Save purchase'} disabled={busy} onPress={submit} />
      <Button outline title="Cancel" onPress={() => setForm(null)} />
    </Section>}
    {loading ? <Empty loading /> : !data?.purchases.length && !error && <Empty message="No purchases recorded yet." />}
    {data?.purchases.map((purchase) => <Section key={purchase._id}>
      <View style={styles.row}><Text style={styles.strong}>{formatDate(purchase.purchaseDate)}</Text><Badge text={purchase.status} /></View>
      <Text style={styles.text}>{purchase.quantity} {purchase.unit} @ {formatPrice(purchase.rate)} = {formatPrice(purchase.totalAmount)}</Text>
      {!!(purchase.invoiceNumber || purchase.notes) && <Text style={styles.muted}>{[purchase.invoiceNumber, purchase.notes].filter(Boolean).join(' · ')}</Text>}
      {purchase.status === 'Ordered' && <Button outline title="Mark received" onPress={() => receive(purchase)} />}
    </Section>)}
  </Sheet>
}
