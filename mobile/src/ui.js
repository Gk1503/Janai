import { useRef } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useReveal } from './keyboard'

export const colors = { green: '#176B3A', greenSoft: '#E8F3EC', ink: '#17211B', muted: '#67736B', line: '#E3E8E4', bg: '#F5F7F5', red: '#B3261E', white: '#fff' }

export const formatPrice = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`
export const formatDate = (value) => (value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
export const formatDateTime = (value) => (value ? new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '')
export const shortId = (id) => `#${String(id).slice(-8).toUpperCase()}`
export const fullName = (person) => `${person?.firstName || ''} ${person?.lastName || ''}`.trim()
export const customerName = (order) => fullName(order.user) || order.deliveryAddress?.recipient || 'Customer'
export const customerPhone = (order) => order.user?.phone || order.deliveryAddress?.phone || ''
export const addressText = (a = {}) => [a.house, a.street, a.landmark, a.city, a.state, a.postalCode].filter(Boolean).join(', ')

const STATUS = { placed: 'Pending', confirmed: 'Confirmed', preparing: 'Preparing', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' }
export const statusLabel = (value) => STATUS[value] || value

export function Button({ title, onPress, disabled, outline, danger }) {
  const color = danger ? colors.red : colors.green
  return <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
    style={({ pressed }) => [styles.button, { borderColor: color, backgroundColor: outline ? colors.white : color, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
    <Text style={[styles.buttonText, { color: outline ? color : colors.white }]}>{title}</Text>
  </Pressable>
}

export function Field({ label, multiline, ...props }) {
  const input = useRef(null)
  const reveal = useReveal()
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput ref={input} onFocus={() => reveal(input.current)} multiline={multiline} style={[styles.input, multiline && { minHeight: 90, paddingTop: 12, textAlignVertical: 'top' }]} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} {...props} />
  </View>
}

export function Chips({ items, value, onChange }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipsContent}>
    {items.map((item) => <Pressable key={item.key} onPress={() => onChange(item.key)} style={[styles.chip, item.key === value && styles.chipActive]}>
      <Text style={[styles.chipText, item.key === value && { color: colors.white }]}>{item.label}</Text>
    </Pressable>)}
  </ScrollView>
}

export const ErrorText = ({ children }) => (children ? <Text style={styles.error}>⚠️ {children}</Text> : null)
export const Empty = ({ loading, message }) => <View style={styles.empty}>{loading ? <ActivityIndicator size="large" color={colors.green} /> : <><Text style={{ fontSize: 40 }}>📭</Text><Text style={styles.muted}>{message}</Text></>}</View>
// Emoji and colours by status word; anything else keeps the plain green badge.
const BADGES = {
  Pending: ['🕒', '#FFF4D6', '#8A5A00'], Reviewing: ['🔍', '#FFF4D6', '#8A5A00'], Quoted: ['💬', '#E5EEFF', '#1F4FA3'],
  Confirmed: ['👍', '#E5EEFF', '#1F4FA3'], Approved: ['👍', '#E5EEFF', '#1F4FA3'], Preparing: ['🧺', '#F0E8FF', '#5B2E9D'], Processing: ['🧺', '#F0E8FF', '#5B2E9D'], Ordered: ['📦', '#F0E8FF', '#5B2E9D'],
  'Out for delivery': ['🛵', '#FFEADB', '#9A4A00'], Delivered: ['✅'], Completed: ['✅'], Received: ['✅'], Active: ['🟢'], Healthy: ['🟢'],
  Low: ['🟠', '#FFEADB', '#9A4A00'], 'Out of stock': ['🔴', '#FDE7E6', '#B3261E'], Cancelled: ['❌', '#FDE7E6', '#B3261E'], Rejected: ['❌', '#FDE7E6', '#B3261E'],
  Inactive: ['⚪', '#ECEFEC', '#67736B'], Expired: ['⌛', '#ECEFEC', '#67736B'], Scheduled: ['📅', '#E5EEFF', '#1F4FA3'],
}
export function Badge({ text }) {
  const [emoji, backgroundColor, color] = BADGES[text] || []
  return <Text style={[styles.badge, !!backgroundColor && { backgroundColor, color }]}>{emoji ? `${emoji} ` : ''}{text}</Text>
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 12, gap: 10, flexGrow: 1 },
  card: { backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 6, elevation: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  title: { fontSize: 22, fontWeight: '700', color: colors.ink },
  strong: { fontSize: 16, fontWeight: '600', color: colors.ink },
  text: { fontSize: 14, color: colors.ink },
  muted: { fontSize: 13, color: colors.muted },
  error: { color: colors.red, fontSize: 14, marginVertical: 6 },
  badge: { backgroundColor: colors.greenSoft, color: colors.green, fontSize: 12, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15, fontWeight: '600' },
  field: { marginBottom: 12 },
  label: { fontSize: 13, color: colors.muted, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, minHeight: 46, backgroundColor: colors.white, color: colors.ink, fontSize: 16 },
  chips: { flexGrow: 0, flexShrink: 0 },
  chipsContent: { paddingHorizontal: 12, paddingVertical: 8, gap: 8, alignItems: 'center' },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: colors.white },
  chipActive: { backgroundColor: colors.green, borderColor: colors.green },
  chipText: { fontSize: 13, color: colors.ink },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
})
