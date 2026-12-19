import { useState } from 'react'
import { Alert, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import api, { getApiError } from '../api'
import { orderActions } from '../shared/permissions'
import { useList } from '../useList'
import { useStatusDialog } from '../StatusDialog'
import { Badge, Button, Chips, Empty, ErrorText, addressText, colors, customerName, customerPhone, formatDate, formatDateTime, formatPrice, fullName, shortId, statusLabel, styles } from '../ui'
import { callNumber, openMap } from './Deliveries'

// Mirrors the backend's allowed status steps, which it enforces.
const NEXT = { placed: 'confirmed', confirmed: 'preparing', preparing: 'out_for_delivery', out_for_delivery: 'delivered' }
const ACTION = { confirmed: '✓  Confirm order', preparing: '🧺  Start preparing', out_for_delivery: '🛵  Send for delivery', delivered: '✅  Mark delivered' }
const STEPS = [['placed', 'Placed'], ['confirmed', 'Confirmed'], ['preparing', 'Preparing'], ['out_for_delivery', 'On the way'], ['delivered', 'Delivered']]
const TABS = [
  { key: 'placed', label: 'New', statuses: ['placed'] },
  { key: 'processing', label: 'Preparing', statuses: ['confirmed', 'preparing'] },
  { key: 'out', label: 'On the way', statuses: ['out_for_delivery'] },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
  { key: 'all', label: 'All' },
]
// The server assigns a rider only from these steps.
const ASSIGNABLE = ['preparing', 'out_for_delivery']
const inTab = (order, tab) => !tab.statuses || tab.statuses.includes(order.orderStatus)

// Where the order is, from placed to delivered.
function Progress({ status, labels }) {
  if (status === 'cancelled') return null
  const at = STEPS.findIndex(([key]) => key === status)
  return <View style={ui.progress}>
    {STEPS.map(([key, label], index) => <View key={key} style={ui.step}>
      <View style={ui.track}>
        <View style={[ui.line, index === 0 && ui.hidden, index <= at && ui.lineDone]} />
        <View style={[ui.dot, index <= at && ui.dotDone]}><Text style={ui.tick}>{index <= at ? '✓' : ''}</Text></View>
        <View style={[ui.line, index === STEPS.length - 1 && ui.hidden, index < at && ui.lineDone]} />
      </View>
      {labels && <Text style={[ui.stepLabel, index === at && ui.stepNow]}>{label}</Text>}
    </View>)}
  </View>
}

// The next step for this order, if this account may take it.
function useActions(can, order, busy, onStatus) {
  const actions = orderActions(can, order)
  const next = actions.canUpdate ? NEXT[order.orderStatus] : undefined
  return {
    next: next && <Button title={busy ? 'Updating…' : ACTION[next]} disabled={busy} onPress={() => onStatus(order, next)} />,
    cancel: actions.canCancel && NEXT[order.orderStatus] ? <Button outline danger title="Cancel order" disabled={busy} onPress={() => onStatus(order, 'cancelled')} /> : null,
  }
}

function Card({ order, can, busy, onStatus, onOpen }) {
  const { next } = useActions(can, order, busy, onStatus)
  const items = order.items || []
  return <Pressable style={styles.card} onPress={onOpen}>
    <View style={styles.row}><Text style={styles.muted}>{shortId(order._id)} · {formatDateTime(order.createdAt)}</Text><Badge text={statusLabel(order.orderStatus)} /></View>
    <View style={styles.row}><Text style={[styles.strong, { flex: 1 }]}>{customerName(order)}</Text><Text style={ui.total}>{formatPrice(order.totalAmount)}</Text></View>
    <Text style={styles.text} numberOfLines={2}>{items.map((item) => `${item.name} × ${item.quantity} ${item.unit}`).join(', ')}</Text>
    <Text style={styles.muted}>📅 {formatDate(order.deliveryDate)} · {order.preferredTimeSlot || 'Any time'}</Text>
    <Progress status={order.orderStatus} />
    {next}
  </Pressable>
}

function Assign({ order, onAssigned }) {
  const staff = useList('/admin/delivery/staff', 'staff', 0)
  const [busy, setBusy] = useState(false)
  const assignedId = order.assignedDeliveryStaff?._id || order.assignedDeliveryStaff
  async function assign(staffId) {
    setBusy(true)
    try {
      const { data } = await api.patch(`/admin/delivery/orders/${order._id}/assign`, { staffId })
      onAssigned(data.order)
    } catch (error) {
      Alert.alert('Not assigned', getApiError(error))
    } finally {
      setBusy(false)
    }
  }
  return <View style={styles.card}>
    <Text style={styles.strong}>🛵 Delivery partner</Text>
    <ErrorText>{staff.error}</ErrorText>
    {!staff.loading && !staff.items.length && !staff.error && <Text style={styles.muted}>No delivery staff yet.</Text>}
    <View style={styles.actions}>
      {staff.items.map((person) => <Button key={person._id} outline={person._id !== assignedId} disabled={busy} title={person.fullName || person.loginId} onPress={() => assign(person._id)} />)}
      {!!assignedId && <Button outline danger disabled={busy} title="Remove" onPress={() => assign(null)} />}
    </View>
  </View>
}

function Details({ order, can, busy, onStatus, onAssigned, onClose }) {
  const { next, cancel } = useActions(can, order, busy, onStatus)
  const phone = customerPhone(order)
  const open = Boolean(NEXT[order.orderStatus])
  return <Modal animationType="slide" onRequestClose={onClose}>
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.list}>
          <View style={styles.row}><Text style={styles.title}>Order {shortId(order._id)}</Text><Button outline title="Close" onPress={onClose} /></View>
          <View style={styles.card}>
            <View style={styles.row}><Badge text={statusLabel(order.orderStatus)} /><Text style={styles.muted}>{formatDateTime(order.createdAt)}</Text></View>
            <Progress status={order.orderStatus} labels />
          </View>
          <View style={styles.card}>
            <Text style={styles.strong}>{customerName(order)}</Text>
            {!!phone && <Text style={styles.text}>📞 {phone}</Text>}
            <Text style={styles.text}>📍 {addressText(order.deliveryAddress)}</Text>
            {!!order.deliveryInstructions && <Text style={styles.muted}>“{order.deliveryInstructions}”</Text>}
            <Text style={styles.muted}>📅 {formatDate(order.deliveryDate)} · {order.preferredTimeSlot || 'Any time'}</Text>
            {!!order.assignedDeliveryStaff?.firstName && <Text style={styles.muted}>Assigned to {fullName(order.assignedDeliveryStaff)}</Text>}
            <View style={styles.actions}>
              {/* Masked numbers (no contact permission) cannot be dialled. */}
              {phone.replace(/\D/g, '').length >= 10 && !phone.includes('*') && <Button outline title="Call" onPress={() => callNumber(phone)} />}
              <Button outline title="Map" onPress={() => openMap(order.deliveryAddress)} />
            </View>
          </View>
          <View style={styles.card}>
            {(order.items || []).map((item, index) => <View key={index} style={styles.row}>
              <Text style={[styles.text, { flex: 1 }]}>{item.name} · {item.quantity} {item.unit}</Text>
              <Text style={styles.text}>{formatPrice(item.price * item.quantity)}</Text>
            </View>)}
            <View style={[styles.row, ui.totalRow]}><Text style={styles.strong}>Total</Text><Text style={ui.total}>{formatPrice(order.totalAmount)}</Text></View>
            <Text style={styles.muted}>{order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online'} · {order.paymentStatus || 'pending'}</Text>
          </View>
          {can('delivery:view') && can('delivery:update') && open && (ASSIGNABLE.includes(order.orderStatus)
            ? <Assign order={order} onAssigned={onAssigned} />
            : <Text style={styles.muted}>🛵 You can choose a delivery partner once the order is Preparing.</Text>)}
          {cancel}
        </ScrollView>
        {next && <View style={ui.footer}>{next}</View>}
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>
}

export default function Orders({ can, version }) {
  const kinds = [can('orders:view') && { key: 'normal', label: 'Orders' }, can('preorders:view') && { key: 'preorder', label: 'Pre-orders' }].filter(Boolean)
  const [kind, setKind] = useState(kinds[0]?.key)
  const [tabKey, setTabKey] = useState('placed')
  const [openId, setOpenId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const list = useList(kind === 'preorder' ? '/admin/preorders' : '/admin/orders?type=normal', 'orders', version)
  const tab = TABS.find((item) => item.key === tabKey)
  const opened = list.items.find((order) => order._id === openId)
  const replace = (order) => list.setItems((current) => current.map((item) => (item._id === order._id ? order : item)))

  async function changeStatus(order, orderStatus) {
    setBusyId(order._id)
    try {
      const { data } = await api.patch(`/admin/orders/${order._id}/status`, { orderStatus })
      replace(data.order)
      return true
    } catch (error) {
      Alert.alert('Not updated', getApiError(error))
      list.reload()
      return false
    } finally {
      setBusyId(null)
    }
  }

  const status = useStatusDialog(changeStatus)

  return <View style={styles.screen}>
    {kinds.length > 1 && <Chips items={kinds} value={kind} onChange={setKind} />}
    <Chips items={TABS.map((item) => ({ key: item.key, label: `${item.label}  ${list.items.filter((order) => inTab(order, item)).length}` }))} value={tabKey} onChange={setTabKey} />
    <FlatList data={list.items.filter((order) => inTab(order, tab))} keyExtractor={(order) => order._id} contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />}
      ListHeaderComponent={<ErrorText>{list.error}</ErrorText>}
      ListEmptyComponent={<Empty loading={list.loading} message={tabKey === 'placed' ? 'No new orders waiting.' : 'No orders here.'} />}
      renderItem={({ item }) => <Card order={item} can={can} busy={busyId === item._id} onStatus={status.ask} onOpen={() => setOpenId(item._id)} />} />
    {opened && <Details order={opened} can={can} busy={busyId === opened._id} onStatus={status.ask} onAssigned={replace} onClose={() => setOpenId(null)} />}
    {status.dialog}
  </View>
}

const ui = StyleSheet.create({
  progress: { flexDirection: 'row', marginVertical: 6 },
  step: { flex: 1, alignItems: 'center', gap: 4 },
  track: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  line: { flex: 1, height: 3, backgroundColor: colors.line },
  lineDone: { backgroundColor: colors.green },
  hidden: { opacity: 0 },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.line, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.green, borderColor: colors.green },
  tick: { color: colors.white, fontSize: 10, fontWeight: '700' },
  stepLabel: { fontSize: 10, color: colors.muted, textAlign: 'center' },
  stepNow: { color: colors.green, fontWeight: '700' },
  total: { fontSize: 18, fontWeight: '700', color: colors.green },
  totalRow: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 8 },
  footer: { padding: 12, backgroundColor: colors.white, borderTopWidth: 1, borderColor: colors.line },
})
