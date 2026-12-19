import { useEffect, useState } from 'react'
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Button, colors, styles } from '../../ui'
import { useData } from './kit'
import BulkOrders from './BulkOrders'
import Categories from './Categories'
import Deals from './Deals'
import Inventory from './Inventory'
import Reports from './Reports'
import Settings from './Settings'
import Vendors from './Vendors'
import Customers from './Customers'
import Products from './Products'
import Staff from './Staff'

export function adminSections(can, user) {
  return [
    (can('products:view') || can('inventory:update')) && { key: 'products', icon: '🥦', tint: '#E8F3EC', title: 'Products & stock', note: 'Prices and stock levels', Screen: Products },
    can('bulk:view') && { key: 'bulk', icon: '📦', tint: '#F0E8FF', title: 'Bulk orders', note: 'Quotations and status', Screen: BulkOrders },
    (can('products:view') || can('products:manage') || can('inventory:update')) && { key: 'inventory', icon: '📊', tint: '#E5EEFF', title: 'Inventory & stock', note: 'Levels, movements and reports', Screen: Inventory },
    (can('products:manage') || can('inventory:update')) && { key: 'vendors', icon: '🚚', tint: '#FFEADB', title: 'Vendors', note: 'Suppliers and purchases', Screen: Vendors },
    can('categories:manage') && { key: 'categories', icon: '🗂️', tint: '#FFF4D6', title: 'Categories', note: 'Add, hide or delete', Screen: Categories },
    can('customers:view') && { key: 'customers', icon: '👥', tint: '#E5EEFF', title: 'Customers', note: 'Contacts and order totals', Screen: Customers },
    user.role === 'admin' && { key: 'staff', icon: '🧑‍💼', tint: '#FDE7F3', title: 'Staff & delivery partners', note: 'Accounts and passwords', Screen: Staff },
    user.role === 'admin' && { key: 'deals', icon: '🏷️', tint: '#FDE7E6', title: 'Deals', note: 'Best and seasonal deals', Screen: Deals },
    user.role === 'admin' && { key: 'reports', icon: '📈', tint: '#E8F3EC', title: 'Reports & analytics', note: 'Sales, orders, customers', Screen: Reports },
    user.role === 'admin' && { key: 'settings', icon: '⚙️', tint: '#ECEFEC', title: 'Settings', note: 'Business, delivery, pricing', Screen: Settings },
  ].filter(Boolean)
}

export default function AdminPanel({ user, can, version, goTo }) {
  const sections = adminSections(can, user)
  const [openKey, setOpenKey] = useState(null)
  const open = sections.find((section) => section.key === openKey)
  const [filter, setFilter] = useState('all')
  const openSection = (key, initial = 'all') => { setFilter(initial); setOpenKey(key) }
  const canSeeStock = can('products:view') || can('products:manage') || can('inventory:update')

  // The Android back button returns to the menu instead of leaving the app.
  useEffect(() => {
    if (!openKey) return undefined
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setOpenKey(null); return true })
    return () => back.remove()
  }, [openKey])

  if (open) {
    return <View style={styles.screen}>
      <View style={[styles.row, { padding: 12 }]}><Text style={styles.title}>{open.icon} {open.title}</Text><Button outline title="⬅ Back" onPress={() => setOpenKey(null)} /></View>
      <open.Screen user={user} can={can} version={version} initialFilter={filter} />
    </View>
  }
  const cards = [
    (can('orders:view') || can('preorders:view')) && { key: 'orders', icon: '🛒', tint: '#E8F3EC', title: 'Orders', note: 'Status and delivery', onPress: () => goTo('orders') },
    ...sections.map((section) => ({ ...section, onPress: () => openSection(section.key) })),
  ].filter(Boolean)
  return <ScrollView contentContainerStyle={styles.list}>
    <View style={home.hero}>
      <Text style={home.hello}>{greeting()}, {user.firstName || 'there'} 👋</Text>
      <Text style={home.date}>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
    </View>
    {can('orders:view') && <Today version={version} onPress={() => goTo('orders')} />}
    {canSeeStock && <StockAlerts version={version} onPress={sections.some((section) => section.key === 'products') ? (initial) => openSection('products', initial) : () => openSection('inventory')} />}
    <Text style={styles.strong}>Manage your store</Text>
    <View style={home.grid}>
      {cards.map((card) => <Pressable key={card.key} accessibilityRole="button" style={({ pressed }) => [styles.card, home.tile, pressed && { opacity: 0.7 }]} onPress={card.onPress}>
        <Text style={[home.icon, { backgroundColor: card.tint }]}>{card.icon}</Text>
        <Text style={styles.strong}>{card.title}</Text>
        <Text style={styles.muted}>{card.note}</Text>
      </Pressable>)}
    </View>
  </ScrollView>
}

const greeting = () => {
  const hour = new Date().getHours()
  return hour < 12 ? '🌅 Good morning' : hour < 17 ? '☀️ Good afternoon' : '🌙 Good evening'
}

// Live counts from the order list, refreshed with every change.
function Today({ version, onPress }) {
  const { data, error } = useData('/admin/orders?type=normal', version)
  const orders = data?.orders
  const today = new Date().toDateString()
  const count = (test) => (orders ? orders.filter(test).length : '…')
  const stats = [
    ['🆕', 'New today', count((order) => new Date(order.createdAt).toDateString() === today)],
    ['🕒', 'Pending', count((order) => order.orderStatus === 'placed')],
    ['🛵', 'On the way', count((order) => order.orderStatus === 'out_for_delivery')],
  ]
  if (error && !orders) return <Text style={styles.error}>⚠️ {error}</Text>
  return <View style={home.stats}>
    {stats.map(([icon, label, value]) => <Pressable key={label} style={[styles.card, home.stat]} onPress={onPress}>
      <Text style={home.statIcon}>{icon}</Text>
      <Text style={styles.title}>{value}</Text>
      <Text style={styles.muted}>{label}</Text>
    </Pressable>)}
  </View>
}

// Products that need restocking, from the inventory overview.
function StockAlerts({ version, onPress }) {
  const { data } = useData('/inventory/overview', version)
  if (!data) return null
  const { outOfStock = [], lowStock = [] } = data.attention
  if (!outOfStock.length && !lowStock.length) return <View style={styles.card}><Text style={styles.text}>✅ All products are in stock.</Text></View>
  const card = (items, key, title, style) => (items.length ? <Pressable key={key} accessibilityRole="button" style={[styles.card, style]} onPress={() => onPress(key)}>
    <Text style={styles.strong}>{title} ({items.length})</Text>
    {items.slice(0, 4).map((item) => <View key={`${item.productId}-${item.variationId}`} style={styles.row}>
      <Text style={[styles.text, { flex: 1 }]}>{item.productName}{item.variationLabel ? ` (${item.variationLabel})` : ''}</Text>
      <Text style={styles.muted}>{item.stock} {item.unit}</Text>
    </View>)}
    <Text style={{ color: colors.green, fontWeight: '600' }}>View products ›</Text>
  </Pressable> : null)
  return <>
    {card(outOfStock, 'out', '🔴 Out of stock', home.out)}
    {card(lowStock, 'low', '🟠 Low stock', home.low)}
  </>
}

const home = StyleSheet.create({
  out: { borderColor: colors.red, borderWidth: 2, backgroundColor: '#FFF5F4' },
  low: { borderColor: '#E08A00', borderWidth: 2, backgroundColor: '#FFFAF0' },
  hero: { backgroundColor: colors.green, borderRadius: 20, padding: 20, gap: 4 },
  hello: { color: colors.white, fontSize: 20, fontWeight: '700' },
  date: { color: '#D5E8DC', fontSize: 14 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 6 },
  statIcon: { fontSize: 22 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  tile: { width: '48.5%' },
  icon: { fontSize: 28, width: 52, height: 52, borderRadius: 16, textAlign: 'center', textAlignVertical: 'center', overflow: 'hidden' },
})
