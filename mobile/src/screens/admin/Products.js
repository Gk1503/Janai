import { useState } from 'react'
import { Alert, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import api, { getApiError, getServer } from '../../api'
import { stockRows, stockState } from '../../stock'
import { useList } from '../../useList'
import { Badge, Button, Chips, Empty, ErrorText, Field, colors, formatPrice, styles } from '../../ui'
import ProductForm from './ProductForm'
import Sheet from './Sheet'
import { useSave } from './useSave'

const TYPES = [{ key: 'add', label: 'Add' }, { key: 'remove', label: 'Remove' }, { key: 'set_exact', label: 'Set exact' }]
const REASONS = ['Physical count correction', 'Damaged / Spoiled', 'Loss / Theft', 'Received outside vendor system', 'Other'].map((key) => ({ key, label: key }))

function StockForm({ product, onSaved }) {
  const rows = stockRows(product)
  const [rowId, setRowId] = useState(rows[0]?.id)
  const [type, setType] = useState('add')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [explanation, setExplanation] = useState('')
  const { busy, error, setError, save } = useSave()
  const row = rows.find((item) => item.id === rowId)
  if (!row) return null

  function submit() {
    const value = Number(amount)
    if (!amount.trim() || !Number.isFinite(value) || value < 0 || (type !== 'set_exact' && value === 0)) return setError('Enter a valid quantity.')
    if (!reason) return setError('Choose a reason.')
    if (reason === 'Other' && !explanation.trim()) return setError('Enter an explanation.')
    const body = { type, reason, explanation: reason === 'Other' ? explanation.trim() : undefined }
    if (type === 'set_exact') Object.assign(body, { newStock: value, expectedPreviousStock: row.stock })
    else body.quantity = value
    save(async () => {
      await api.post(`/stock/${product._id}/variations/${row.id}/adjust`, body)
      setAmount('')
      await onSaved()
      Alert.alert('Stock updated')
    })
  }

  return <View style={styles.card}>
    <Text style={styles.strong}>Stock: {row.stock} {row.unit}</Text>
    {rows.length > 1 && <Chips items={rows.map((item) => ({ key: item.id, label: item.label }))} value={rowId} onChange={setRowId} />}
    <Chips items={TYPES} value={type} onChange={setType} />
    <Field label="Quantity" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
    <Chips items={REASONS} value={reason} onChange={setReason} />
    {reason === 'Other' && <Field label="Explanation" value={explanation} onChangeText={setExplanation} />}
    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Saving…' : 'Update stock'} disabled={busy} onPress={submit} />
  </View>
}

function Thumb({ uri }) {
  const [failed, setFailed] = useState(false)
  if (!uri || failed) return <Text style={[thumb.image, thumb.blank]}>🥬</Text>
  return <Image source={{ uri: uri.startsWith('/') ? `${getServer()}${uri}` : uri }} style={thumb.image} onError={() => setFailed(true)} />
}

export default function Products({ user, can, version, initialFilter = 'all' }) {
  const [filter, setFilter] = useState(initialFilter)
  const [adding, setAdding] = useState(false)
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState(null)
  const list = useList(`/products?limit=100&q=${encodeURIComponent(search.trim())}`, 'products', version)
  const [opened, setOpened] = useState(null)
  // Keeps the form open while a new search result is loading.
  const fresh = list.items.find((item) => item._id === openId)
  const product = fresh || opened

  const remove = () => Alert.alert(`Delete ${product.name}?`, 'This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => api.delete(`/products/${openId}`).then(() => { setOpenId(null); list.reload() }).catch((error) => Alert.alert('Not deleted', getApiError(error))) },
  ])

  return <View style={styles.screen}>
    <View style={{ paddingHorizontal: 12 }}><Field label="Search" value={search} onChangeText={setSearch} placeholder="Product name" />
      {can('products:manage') && <Button title="Add product" onPress={() => setAdding(true)} />}
    </View>
    <Chips value={filter} onChange={setFilter} items={[
      { key: 'all', label: `All  ${list.items.length}` },
      { key: 'low', label: `🟠 Low stock  ${list.items.filter((item) => stockState(item) === 'low').length}` },
      { key: 'out', label: `🔴 Out of stock  ${list.items.filter((item) => stockState(item) === 'out').length}` },
    ]} />
    <FlatList data={list.items.filter((item) => filter === 'all' || stockState(item) === filter)} keyExtractor={(item) => item._id} contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />}
      ListHeaderComponent={<ErrorText>{list.error}</ErrorText>}
      ListEmptyComponent={<Empty loading={list.loading} message="No products found." />}
      ListFooterComponent={list.items.length === 100 ? <Text style={styles.muted}>Showing the first 100. Search to find more.</Text> : null}
      renderItem={({ item }) => {
        const state = stockState(item)
        return <Pressable style={[styles.card, thumb.card, state === 'out' && thumb.out, state === 'low' && thumb.low]} onPress={() => { setOpened(item); setOpenId(item._id) }}>
          <Thumb uri={item.images?.[0]} />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.row}><Text style={[styles.strong, { flex: 1 }]}>{item.name}</Text><Text style={styles.strong}>{formatPrice(item.price)}</Text></View>
            <Text style={styles.muted}>{item.category}</Text>
            <View style={styles.row}>
              <Text style={[styles.text, state === 'out' && { color: colors.red, fontWeight: '700' }]}>Stock: {stockRows(item).map((row) => `${row.stock} ${row.unit}`).join(', ')}</Text>
              {state !== 'ok' && <Badge text={state === 'out' ? 'Out of stock' : 'Low'} />}
            </View>
          </View>
        </Pressable>
      }} />
    {openId && product && <Sheet title={product.name} onClose={() => setOpenId(null)}>
      {(can('products:manage') || can('inventory:update')) && <StockForm product={product} onSaved={list.reload} />}
      {can('products:manage') && <ProductForm key={product._id} product={product} isOwner={user.role === 'admin'} onSaved={async () => { setOpenId(null); await list.reload() }} />}
      {can('products:manage') && <Button outline danger title="Delete product" onPress={remove} />}
    </Sheet>}
    {adding && <Sheet title="Add new product" onClose={() => setAdding(false)}>
      <ProductForm isOwner={user.role === 'admin'} onSaved={async () => { setAdding(false); await list.reload() }} />
    </Sheet>}
  </View>
}

const thumb = StyleSheet.create({
  card: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  image: { width: 64, height: 64, borderRadius: 12, backgroundColor: colors.greenSoft },
  blank: { fontSize: 28, textAlign: 'center', textAlignVertical: 'center', overflow: 'hidden' },
  out: { borderColor: colors.red, borderWidth: 2, backgroundColor: '#FFF5F4' },
  low: { borderColor: '#E08A00', borderWidth: 2 },
})
