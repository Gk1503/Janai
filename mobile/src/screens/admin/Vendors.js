import { useState } from 'react'
import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import api, { getApiError } from '../../api'
import { Badge, Button, Chips, Empty, ErrorText, Field, colors, formatDate, formatDateTime, formatPrice, styles } from '../../ui'
import { callNumber } from '../Deliveries'
import { Line, Section, Stats, opt, useData } from './kit'
import Sheet from './Sheet'
import Report from './Report'
import VendorForm from './VendorForm'
import { Purchases } from './VendorHistory'

const TABS = opt(['Products', 'Purchases', 'Prices'])

function Detail({ vendor, onClose, onChanged }) {
  const [tab, setTab] = useState('Products')
  const [editing, setEditing] = useState(false)
  const [record, setRecord] = useState(null)
  const products = useData(`/vendors/${vendor._id}/products`)
  const purchases = useData(`/vendors/${vendor._id}/purchases`)
  const prices = useData(`/vendors/${vendor._id}/price-history`)
  const full = useData(`/vendors/${vendor._id}`, vendor.updatedAt)
  const card = full.data?.vendor.visitingCard
  const deactivate = () => Alert.alert(`Deactivate ${vendor.name}?`, 'Its history is kept and it can be reactivated.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Deactivate', onPress: () => api.patch(`/vendors/${vendor._id}/deactivate`).then(onChanged).catch((error) => Alert.alert('Not saved', getApiError(error))) },
  ])
  return <Sheet title={vendor.name} onClose={onClose}>
    <Section>
      <Badge text={vendor.status} />
      <Line label="Contact" value={vendor.contactPerson} />
      <Line label="Phone" value={vendor.phone} />
      <Line label="Email" value={vendor.email} />
      <Line label="Address" value={vendor.address} />
      <Line label="Notes" value={vendor.notes} />
      {!!card && <Image source={{ uri: card }} resizeMode="contain" style={look.cardPhoto} />}
      <View style={styles.actions}>
        {!!vendor.phone && <Button outline title="Call" onPress={() => callNumber(vendor.phone)} />}
        <Button outline title="Edit" onPress={() => setEditing(true)} />
        {vendor.status === 'Active' && <Button outline danger title="Deactivate" onPress={deactivate} />}
      </View>
    </Section>
    <View style={{ marginHorizontal: -12 }}><Chips items={TABS} value={tab} onChange={setTab} /></View>
    <ErrorText>{products.error || purchases.error || prices.error}</ErrorText>
    {tab === 'Products' && (products.loading ? <Empty loading /> : !products.data?.products.length ? <Empty message="No linked products." />
      : products.data.products.map((row, index) => <Section key={index} title={row.productName || row.name}>
        <Line label="Category" value={row.category} />
        <Line label="Purchase price" value={formatPrice(row.purchasePrice)} />
        <Line label="Minimum order" value={row.moq} />
        <Line label="Last purchase" value={row.lastPurchaseDate ? `${formatPrice(row.lastPurchasePrice)} on ${formatDate(row.lastPurchaseDate)}` : ''} />
        <Button outline title="Record purchase" onPress={() => setRecord(row)} />
      </Section>))}
    {tab === 'Purchases' && (purchases.loading ? <Empty loading /> : !purchases.data?.purchases.length ? <Empty message="No purchases yet." />
      : purchases.data.purchases.map((row) => <Section key={row._id} title={row.productName}>
        <Text style={styles.text}>{row.quantity} {row.unit} @ {formatPrice(row.rate)} = {formatPrice(row.totalAmount)}</Text>
        <Text style={styles.muted}>{formatDate(row.purchaseDate)} · {row.status}</Text>
      </Section>))}
    {tab === 'Prices' && (prices.loading ? <Empty loading /> : !prices.data?.history.length ? <Empty message="No price changes yet." />
      : prices.data.history.map((row) => <Section key={row._id} title={row.productName}>
        <Text style={styles.text}>{formatPrice(row.previousPrice)} → {formatPrice(row.newPrice)}</Text>
        <Text style={styles.muted}>{formatDateTime(row.createdAt)}</Text>
      </Section>))}
    {editing && <VendorForm vendor={vendor} onClose={() => setEditing(false)} onSaved={onChanged} />}
    {record && <Purchases productId={record.productId} vendorId={record.vendorId || record.embeddedVendorId || record._id} name={record.productName || vendor.name} unit={record.unit}
      onClose={() => { setRecord(null); purchases.reload(); products.reload() }} />}
  </Sheet>
}

function Analytics({ onClose }) {
  const { data, error, loading } = useData('/vendors/analytics')
  return <Sheet title="Vendor analytics" onClose={onClose}>
    <ErrorText>{error}</ErrorText>
    {loading ? <Empty loading /> : data && <Report data={data} />}
  </Sheet>
}

export default function Vendors({ version }) {
  const [analytics, setAnalytics] = useState(false)
  const list = useData('/vendors', version)
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState(null)
  const [adding, setAdding] = useState(false)
  const [status, setStatus] = useState('All')
  const all = list.data?.vendors || []
  const needle = search.trim().toLowerCase()
  const rows = all.filter((item) => status === 'All' || item.status === status).filter((item) => [item.name, item.contactPerson, item.phone].some((value) => String(value || '').toLowerCase().includes(needle)))
  const opened = all.find((item) => item._id === openId)
  const active = all.filter((item) => item.status === 'Active').length
  return <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
    <Stats items={[['🏪 Vendors', all.length], ['🟢 Active', active], ['🥬 Products', all.reduce((sum, item) => sum + (item.productCount || 0), 0)]]} />
    <View style={look.buttons}>
      <View style={{ flex: 2 }}><Button title="➕  Add vendor" onPress={() => setAdding(true)} /></View>
      <View style={{ flex: 1 }}><Button outline title="📊 Analytics" onPress={() => setAnalytics(true)} /></View>
    </View>
    <Field label="🔍 Search" value={search} onChangeText={setSearch} placeholder="Name, contact or phone" />
    <View style={{ marginHorizontal: -12, marginTop: -12 }}><Chips items={opt(['All', 'Active', 'Inactive'])} value={status} onChange={setStatus} /></View>
    <ErrorText>{list.error}</ErrorText>
    {list.loading ? <Empty loading /> : !rows.length && <Empty message="No vendors found." />}
    {rows.map((item) => <Pressable key={item._id} style={styles.card} onPress={() => setOpenId(item._id)}>
      <View style={look.head}>
        <Text style={look.avatar}>{item.name.slice(0, 1).toUpperCase()}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.strong}>{item.name}</Text>
          <Text style={styles.muted}>{item.contactPerson || 'No contact person'}</Text>
        </View>
        <Badge text={item.status} />
      </View>
      <Text style={styles.text}>{[item.phone && `📞 ${item.phone}`, `🥬 ${item.productCount || 0} products`, item.hasVisitingCard && '📇 Card'].filter(Boolean).join('   ')}</Text>
      {!!item.phone && <View style={look.buttons}>
        <View style={{ flex: 1 }}><Button outline title="📞 Call" onPress={() => callNumber(item.phone)} /></View>
        <View style={{ flex: 1 }}><Button outline title="💬 WhatsApp" onPress={() => Linking.openURL(`https://wa.me/91${item.phone.replace(/\D/g, '').slice(-10)}`)} /></View>
      </View>}
    </Pressable>)}
    {opened && <Detail vendor={opened} onClose={() => setOpenId(null)} onChanged={list.reload} />}
    {adding && <VendorForm onClose={() => setAdding(false)} onSaved={list.reload} />}
    {analytics && <Analytics onClose={() => setAnalytics(false)} />}
  </ScrollView>
}

const look = StyleSheet.create({
  buttons: { flexDirection: 'row', gap: 8, marginTop: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.greenSoft, color: colors.green, fontSize: 20, fontWeight: '700', textAlign: 'center', textAlignVertical: 'center', overflow: 'hidden' },
  cardPhoto: { height: 190, borderRadius: 12, backgroundColor: colors.bg },
})
