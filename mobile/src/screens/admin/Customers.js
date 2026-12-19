import { useState } from 'react'
import { Alert, FlatList, Pressable, RefreshControl, Text, View } from 'react-native'
import api, { getApiError } from '../../api'
import { useList } from '../../useList'
import { Badge, Button, Empty, ErrorText, Field, addressText, colors, formatDateTime, formatPrice, formatDate, fullName, shortId, statusLabel, styles } from '../../ui'
import { callNumber, openMap } from '../Deliveries'
import { Line, Section, Stats, useData } from './kit'
import Sheet from './Sheet'

const money = { fontSize: 18, fontWeight: '700', color: colors.green }
const itemList = (order) => (order.items || []).map((item) => `${item.name} × ${item.quantity} ${item.unit}`).join(', ')

function OrderDetail({ order, onClose }) {
  const address = order.deliveryAddress || {}
  return <Sheet title={`Order ${shortId(order._id)}`} onClose={onClose}>
    <Section>
      <View style={styles.row}><Badge text={statusLabel(order.orderStatus)} /><Text style={styles.muted}>{formatDateTime(order.createdAt)}</Text></View>
    </Section>
    <Section title="🛒 Items">
      {(order.items || []).map((item, index) => <View key={index} style={styles.row}>
        <View style={{ flex: 1 }}><Text style={styles.text}>{item.name}</Text><Text style={styles.muted}>{item.quantity} {item.unit} × {formatPrice(item.price)}</Text></View>
        <Text style={styles.strong}>{formatPrice(item.price * item.quantity)}</Text>
      </View>)}
      <View style={[styles.row, { borderTopWidth: 1, borderColor: colors.line, paddingTop: 8 }]}><Text style={styles.strong}>Total</Text><Text style={money}>{formatPrice(order.totalAmount)}</Text></View>
      <Text style={styles.muted}>{order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online'} · {order.paymentStatus || 'pending'}</Text>
    </Section>
    <Section title="📍 Delivery">
      <Text style={styles.text}>{addressText(address) || 'No address'}</Text>
      <Text style={styles.muted}>📅 {formatDate(order.deliveryDate)} · {order.preferredTimeSlot || 'Any time'}</Text>
      {!!order.deliveryInstructions && <Text style={styles.muted}>“{order.deliveryInstructions}”</Text>}
      {!!addressText(address) && <Button outline title="🗺️  Map" onPress={() => openMap(address)} />}
    </Section>
  </Sheet>
}

function Profile({ id, isOwner, onClose, onDeleted }) {
  const [order, setOrder] = useState(null)
  const { data, error } = useData(`/admin/customers/${id}`)
  const customer = data?.customer
  const remove = () => Alert.alert('Delete this customer?', 'This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => api.delete(`/admin/customers/${id}`).then(onDeleted).catch((e) => Alert.alert('Not deleted', getApiError(e))) },
  ])
  return <Sheet title={customer ? fullName(customer) || 'Customer' : 'Customer'} onClose={onClose}>
    <ErrorText>{error}</ErrorText>
    {!customer ? !error && <Empty loading /> : <>
      <Section>
        <Line label="Phone" value={customer.phone} />
        <Line label="Email" value={customer.email} />
        <Line label="Joined" value={formatDate(customer.createdAt)} />
        {(customer.addresses || []).map((a, index) => <Line key={index} label="Address" value={[a.house, a.street, a.city, a.postalCode].filter(Boolean).join(', ')} />)}
      </Section>
      <Stats items={[['🛒 Orders', data.orders.length], ['💰 Total spent', formatPrice(customer.totalSpent)]]} />
      <Text style={styles.strong}>Order history (tap to open)</Text>
      {!data.orders.length && <Empty message="No orders yet." />}
      {data.orders.map((item) => <Pressable key={item._id} accessibilityRole="button" style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]} onPress={() => setOrder(item)}>
        <View style={styles.row}><Text style={styles.muted}>{shortId(item._id)} · {formatDate(item.createdAt)}</Text><Badge text={statusLabel(item.orderStatus)} /></View>
        <Text style={styles.text} numberOfLines={2}>{itemList(item)}</Text>
        <View style={styles.row}><Text style={money}>{formatPrice(item.totalAmount)}</Text><Text style={{ color: colors.green, fontWeight: '600' }}>View order ›</Text></View>
      </Pressable>)}
      {isOwner && <Button outline danger title="Delete customer" onPress={remove} />}
      {order && <OrderDetail order={order} onClose={() => setOrder(null)} />}
    </>}
  </Sheet>
}

export default function Customers({ user, version }) {
  const [openId, setOpenId] = useState(null)
  const stats = useData('/admin/customers/stats', version).data
  const [search, setSearch] = useState('')
  const list = useList(`/admin/users?role=customer&limit=100&q=${encodeURIComponent(search.trim())}`, 'users', version)
  return <View style={styles.screen}>
    <View style={{ paddingHorizontal: 12 }}><Field label="Search" value={search} onChangeText={setSearch} placeholder="Name or phone" /></View>
    <FlatList data={list.items} keyExtractor={(item) => item._id} contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />}
      ListHeaderComponent={<View><ErrorText>{list.error}</ErrorText>{stats && <Stats items={[['Total', stats.totalCustomers], ['New this month', stats.newCustomers], ['With orders', stats.customersWithOrders], ['Active (30 days)', stats.activeCustomers]]} />}</View>}
      ListEmptyComponent={<Empty loading={list.loading} message="No customers found." />}
      ListFooterComponent={list.items.length === 100 ? <Text style={styles.muted}>Showing the first 100. Search to find more.</Text> : null}
      renderItem={({ item }) => <Pressable style={styles.card} onPress={() => setOpenId(item._id)}>
        <Text style={styles.strong}>{fullName(item) || 'Customer'}</Text>
        <Text style={styles.text}>{[item.phone, item.email].filter(Boolean).join(' · ')}</Text>
        <Text style={styles.muted}>{item.totalOrders} orders · {formatPrice(item.totalSpent)}</Text>
        {!!item.phone && !item.phone.includes('*') && <Button outline title="Call" onPress={() => callNumber(item.phone)} />}
      </Pressable>} />
    {openId && <Profile id={openId} isOwner={user.role === 'admin'} onClose={() => setOpenId(null)} onDeleted={() => { setOpenId(null); list.refresh() }} />}
  </View>
}
