import { useState } from 'react'
import { Alert, FlatList, Linking, RefreshControl, Text, View } from 'react-native'
import api, { getApiError } from '../api'
import { DELIVERY_TRANSITIONS } from '../shared/permissions'
import { useList } from '../useList'
import { useStatusDialog } from '../StatusDialog'
import { Badge, Button, Chips, Empty, ErrorText, addressText, customerName, customerPhone, formatDate, formatPrice, shortId, statusLabel, styles } from '../ui'

const TABS = [{ key: 'all', label: 'All' }, { key: 'preparing', label: 'Ready' }, { key: 'out_for_delivery', label: 'Out for delivery' }, { key: 'delivered', label: 'Delivered' }]
const ADVANCE = { out_for_delivery: 'Start delivery', delivered: 'Mark delivered' }

export const callNumber = (phone) => Linking.openURL(`tel:+91${phone.replace(/\D/g, '').slice(-10)}`)

// The customer's own map pin is more exact than searching for the typed address.
export function openMap(address = {}) {
  const pin = address.location
  const query = Number.isFinite(pin?.lat) && Number.isFinite(pin?.lng) ? `${pin.lat},${pin.lng}` : encodeURIComponent(addressText(address))
  Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`)
}

export default function Deliveries({ can, version }) {
  const list = useList('/delivery/my-orders', 'orders', version)
  const [tab, setTab] = useState('all')
  const [busyId, setBusyId] = useState(null)

  async function advance(order, orderStatus) {
    setBusyId(order._id)
    try {
      const { data } = await api.patch(`/delivery/my-orders/${order._id}/status`, { orderStatus })
      list.setItems((current) => current.map((item) => (item._id === data.order._id ? data.order : item)))
      return true
    } catch (error) {
      Alert.alert('Not updated', getApiError(error))
      list.reload()
      return false
    } finally {
      setBusyId(null)
    }
  }

  const status = useStatusDialog(advance)

  const count = (key) => (key === 'all' ? list.items.length : list.items.filter((order) => order.orderStatus === key).length)
  const rows = tab === 'all' ? list.items : list.items.filter((order) => order.orderStatus === tab)

  return <View style={styles.screen}>
    <Chips items={TABS.map((item) => ({ ...item, label: `${item.label} (${count(item.key)})` }))} value={tab} onChange={setTab} />
    <FlatList data={rows} keyExtractor={(order) => order._id} contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />}
      ListHeaderComponent={<ErrorText>{list.error}</ErrorText>}
      ListEmptyComponent={<Empty loading={list.loading} message="No deliveries here." />}
      renderItem={({ item: order }) => {
        const next = can('delivery:update') ? DELIVERY_TRANSITIONS[order.orderStatus] : undefined
        const phone = customerPhone(order)
        const address = order.deliveryAddress || {}
        return <View style={styles.card}>
          <View style={styles.row}><Text style={styles.muted}>{shortId(order._id)}</Text><Badge text={statusLabel(order.orderStatus)} /></View>
          <Text style={styles.strong}>{customerName(order)}</Text>
          <Text style={styles.text}>{addressText(address) || 'No address'}</Text>
          {!!order.deliveryInstructions && <Text style={styles.muted}>“{order.deliveryInstructions}”</Text>}
          <Text style={styles.muted}>{formatDate(order.deliveryDate)} · {order.preferredTimeSlot || 'Any time'}</Text>
          <Text style={styles.text}>{formatPrice(order.totalAmount)} · {order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online'} · {order.paymentStatus || 'pending'}</Text>
          <View style={styles.actions}>
            {!!phone && <Button outline title="Call" onPress={() => callNumber(phone)} />}
            <Button outline title="Navigate" onPress={() => openMap(address)} />
            {next && <Button title={busyId === order._id ? 'Updating…' : ADVANCE[next]} disabled={Boolean(busyId)} onPress={() => status.ask(order, next)} />}
          </View>
        </View>
      }} />
    {status.dialog}
  </View>
}
