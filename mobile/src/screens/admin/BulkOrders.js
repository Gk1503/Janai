import { useState } from 'react'
import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native'
import api from '../../api'
import { Badge, Button, Chips, Empty, ErrorText, Field, formatDate, formatPrice, shortId, styles } from '../../ui'
import { callNumber } from '../Deliveries'
import { Line, Section, Select, opt, useData } from './kit'
import Sheet from './Sheet'
import { useSave } from './useSave'

// Mirrors the backend's rules, which it enforces.
const NEXT = { Pending: ['Reviewing', 'Rejected'], Reviewing: ['Rejected'], Quoted: ['Reviewing', 'Approved', 'Rejected'], Approved: ['Processing', 'Rejected'], Processing: ['Completed'] }
const QUOTABLE = ['Pending', 'Reviewing', 'Quoted']
const TABS = opt(['All', 'Pending', 'Reviewing', 'Quoted', 'Approved', 'Processing', 'Completed', 'Rejected', 'Cancelled'])

// Each requested line must be linked to a catalogue product before approval can take it from stock.
function Links({ request, onSaved }) {
  const products = useData('/products?limit=100')
  const { busy, error, save } = useSave()
  const choices = (products.data?.products || []).flatMap((product) => (product.variations?.length
    ? product.variations.filter((item) => item.isActive !== false).map((item) => ({ key: `${product._id}|${item._id}`, label: `${product.name} (${item.label})` }))
    : [{ key: `${product._id}|`, label: product.name }]))
  const link = (index, value) => save(async () => {
    const [productId, variationId] = value ? value.split('|') : [null, null]
    await api.patch(`/admin/bulk-orders/${request._id}/items`, { items: [{ index, productId, variationId: variationId || null }] })
    onSaved()
  })
  return <Section title="Link to stock products" note="Needed before this request can be approved.">
    {request.products.map((item, index) => <Select key={index} label={`${item.name} · ${item.quantity} ${item.unit}`} placeholder="Not linked"
      value={item.productId ? `${item.productId}|${item.variationId || ''}` : null}
      options={[{ key: '', label: 'Not linked' }, ...choices]} onChange={(value) => { if (!busy) link(index, value) }} />)}
    <ErrorText>{error || products.error}</ErrorText>
  </Section>
}

function Detail({ request, canUpdate, onClose, onSaved }) {
  const [prices, setPrices] = useState(() => request.products.map((_, index) => String(request.quotation?.items?.[index]?.unitPrice ?? '')))
  const [delivery, setDelivery] = useState(String(request.quotation?.deliveryCharge ?? ''))
  const [validUntil, setValidUntil] = useState(request.quotation?.validUntil ? String(request.quotation.validUntil).slice(0, 10) : '')
  const [quoteMessage, setQuoteMessage] = useState(request.quotation?.message || '')
  const [message, setMessage] = useState('')
  const { busy, error, setError, save } = useSave()
  const total = request.products.reduce((sum, item, index) => sum + (Number(prices[index]) || 0) * item.quantity, 0) + (Number(delivery) || 0)

  function sendQuote() {
    if (prices.some((value) => !value.trim() || !(Number(value) >= 0))) return setError('Enter a price for every product.')
    save(async () => {
      await api.put(`/admin/bulk-orders/${request._id}/quotation`, { items: prices.map((value) => ({ unitPrice: Number(value) })), deliveryCharge: Number(delivery) || 0, ...(validUntil ? { validUntil } : {}), message: quoteMessage.trim() })
      await onSaved()
      Alert.alert('Quotation saved')
    })
  }
  const change = (status) => Alert.alert(`Mark as ${status}?`, '', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Yes', onPress: () => save(async () => { await api.patch(`/admin/bulk-orders/${request._id}/status`, { status, ...(message.trim() ? { message: message.trim() } : {}) }); await onSaved() }) },
  ])

  return <Sheet title={`Bulk ${shortId(request._id)}`} onClose={onClose}>
    <Section>
      <Badge text={request.status} />
      <Line label="Name" value={request.name} />
      <Line label="Business" value={request.organization} />
      <Line label="Type" value={request.orderType} />
      <Line label="Phone" value={request.phone} />
      <Line label="Email" value={request.email} />
      <Line label="Needed by" value={formatDate(request.requiredDate)} />
      <Line label="Address" value={request.deliveryAddress} />
      <Line label="Requirements" value={request.additionalRequirements} />
      <View style={styles.actions}>
        {!String(request.phone).includes('*') && <Button outline title="Call" onPress={() => callNumber(request.phone)} />}
        {!String(request.email).includes('*') && <Button outline title="Email" onPress={() => Linking.openURL(`mailto:${request.email}`)} />}
      </View>
    </Section>
    <Section title="Products">
      {request.products.map((item, index) => <Line key={index} label={item.name} value={`${item.quantity} ${item.unit}${request.quotation?.items?.[index] ? ` @ ${formatPrice(request.quotation.items[index].unitPrice)}` : ''}`} />)}
      {request.quotation && <Line label="Quoted total" value={formatPrice(request.quotation.totalAmount)} />}
    </Section>
    {canUpdate && ['Pending', 'Reviewing'].includes(request.status) && <Links request={request} onSaved={onSaved} />}
    {canUpdate && QUOTABLE.includes(request.status) && <Section title={request.quotation ? 'Revise quotation' : 'Send quotation'}>
      {request.products.map((item, index) => <Field key={index} label={`${item.name}: ₹ per ${item.unit} (× ${item.quantity})`} keyboardType="decimal-pad" value={prices[index]} onChangeText={(value) => setPrices((old) => old.map((price, i) => (i === index ? value : price)))} />)}
      <Field label="Delivery charge (₹)" value={delivery} onChangeText={setDelivery} keyboardType="decimal-pad" />
      <Field label="Valid until (YYYY-MM-DD)" value={validUntil} onChangeText={setValidUntil} />
      <Field label="Message to customer" value={quoteMessage} onChangeText={setQuoteMessage} />
      <Text style={styles.strong}>Total {formatPrice(total)}</Text>
      <Button title={busy ? 'Saving…' : 'Save quotation'} disabled={busy} onPress={sendQuote} />
    </Section>}
    {canUpdate && !!NEXT[request.status] && <Section title="Update status">
      <Field label="Note to customer (optional)" value={message} onChangeText={setMessage} />
      <View style={styles.actions}>{NEXT[request.status].map((status) => <Button key={status} outline={status === 'Rejected'} danger={status === 'Rejected'} disabled={busy} title={status} onPress={() => change(status)} />)}</View>
    </Section>}
    <ErrorText>{error}</ErrorText>
  </Sheet>
}

export default function BulkOrders({ can, version }) {
  const list = useData('/admin/bulk-orders', version)
  const [tab, setTab] = useState('All')
  const [openId, setOpenId] = useState(null)
  const all = list.data?.requests || []
  const rows = tab === 'All' ? all : all.filter((item) => item.status === tab)
  const opened = all.find((item) => item._id === openId)
  return <View style={styles.screen}>
    <Chips items={TABS} value={tab} onChange={setTab} />
    <ScrollView contentContainerStyle={styles.list}>
      <ErrorText>{list.error}</ErrorText>
      {list.loading ? <Empty loading /> : !rows.length && <Empty message="No bulk requests." />}
      {rows.map((item) => <Pressable key={item._id} style={styles.card} onPress={() => setOpenId(item._id)}>
        <View style={styles.row}><Text style={styles.strong}>{item.name}</Text><Badge text={item.status} /></View>
        <Text style={styles.muted}>{shortId(item._id)} · {item.organization || item.orderType} · needed {formatDate(item.requiredDate)}</Text>
        <Text style={styles.text}>{item.products.map((line) => `${line.name} ${line.quantity} ${line.unit}`).join(', ')}</Text>
      </Pressable>)}
    </ScrollView>
    {opened && <Detail request={opened} canUpdate={can('bulk:update')} onClose={() => setOpenId(null)} onSaved={list.reload} />}
  </View>
}
