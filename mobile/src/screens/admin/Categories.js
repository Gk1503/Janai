import { useState } from 'react'
import { Alert, FlatList, RefreshControl, Text, View } from 'react-native'
import api, { getApiError } from '../../api'
import { useList } from '../../useList'
import { Badge, Button, Empty, ErrorText, Field, styles } from '../../ui'
import { Photos } from './kit'
import Sheet from './Sheet'
import { useSave } from './useSave'

function Edit({ category, onClose, onSaved }) {
  const [form, setForm] = useState({ name: category.name, description: category.description || '', displayOrder: String(category.displayOrder ?? 0), image: category.image || '' })
  const { busy, error, save } = useSave()
  const set = (key) => (value) => setForm((old) => ({ ...old, [key]: value }))
  const submit = () => save(async () => {
    await api.put(`/categories/${category._id}`, { ...form, displayOrder: Number(form.displayOrder) || 0 })
    await onSaved()
    onClose()
  })
  return <Sheet title="Edit category" onClose={onClose}>
    <Field label="Name" value={form.name} onChangeText={set('name')} autoCapitalize="words" />
    <Field label="Description" value={form.description} onChangeText={set('description')} />
    <Field label="Display order" value={form.displayOrder} onChangeText={set('displayOrder')} keyboardType="number-pad" />
    <Photos images={form.image ? [form.image] : []} max={1} onChange={(images) => set('image')(images[0] || '')} />
    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={submit} />
  </Sheet>
}

export default function Categories({ version }) {
  const list = useList('/categories', 'categories', version)
  const [name, setName] = useState('')
  const [editing, setEditing] = useState(null)
  const { busy, error, save } = useSave()

  const add = () => save(async () => {
    await api.post('/categories', { name: name.trim() })
    setName('')
    await list.reload()
  })
  async function change(work) {
    try {
      await work()
      await list.reload()
    } catch (requestError) {
      Alert.alert('Not saved', getApiError(requestError))
    }
  }
  const remove = (category) => Alert.alert(`Delete ${category.name}?`, 'This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => change(() => api.delete(`/categories/${category._id}`)) },
  ])

  return <View style={styles.screen}><FlatList style={styles.screen} data={list.items} keyExtractor={(item) => item._id} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />}
    ListHeaderComponent={<View style={styles.card}>
      <Field label="New category" value={name} onChangeText={setName} autoCapitalize="words" />
      <ErrorText>{error || list.error}</ErrorText>
      <Button title={busy ? 'Adding…' : 'Add category'} disabled={busy || !name.trim()} onPress={add} />
    </View>}
    ListEmptyComponent={<Empty loading={list.loading} message="No categories yet." />}
    renderItem={({ item }) => <View style={styles.card}>
      <View style={styles.row}><Text style={styles.strong}>{item.name}</Text><Badge text={item.status} /></View>
      <View style={styles.actions}>
        <Button outline title="Edit" onPress={() => setEditing(item)} />
        <Button outline title={item.status === 'Active' ? 'Hide' : 'Show'} onPress={() => change(() => api.put(`/categories/${item._id}`, { status: item.status === 'Active' ? 'Inactive' : 'Active' }))} />
        <Button outline danger title="Delete" onPress={() => remove(item)} />
      </View>
    </View>} />
    {editing && <Edit category={editing} onClose={() => setEditing(null)} onSaved={list.reload} />}
  </View>
}
