// Form and list pieces shared by the admin screens.
import { useCallback, useEffect, useState } from 'react'
import { Image, Pressable, ScrollView, Switch, Text, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import api, { getApiError, getServer } from '../../api'
import { Button, Chips, colors, styles } from '../../ui'
import Sheet from './Sheet'

export const opt = (values) => values.map((value) => (typeof value === 'object' ? value : { key: value, label: String(value) }))

// A field that opens a list to pick one value from.
export function Select({ label, value, options, onChange, placeholder = 'Select…' }) {
  const [open, setOpen] = useState(false)
  const chosen = options.find((item) => item.key === value)
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <Pressable accessibilityRole="button" style={[styles.input, { justifyContent: 'center' }]} onPress={() => setOpen(true)}>
      <Text style={chosen ? styles.text : styles.muted}>{chosen ? chosen.label : placeholder}  ▾</Text>
    </Pressable>
    {open && <Sheet title={label} onClose={() => setOpen(false)}>
      {options.map((item) => <Pressable key={String(item.key)} style={[styles.card, item.key === value && { borderColor: colors.green, borderWidth: 2 }]} onPress={() => { onChange(item.key); setOpen(false) }}>
        <Text style={styles.text}>{item.label}</Text>
      </Pressable>)}
    </Sheet>}
  </View>
}

export function Choice({ label, value, options, onChange }) {
  return <View style={{ marginBottom: 8 }}>
    {!!label && <Text style={styles.label}>{label}</Text>}
    <View style={{ marginHorizontal: -12, marginTop: -6 }}><Chips items={options} value={value} onChange={onChange} /></View>
  </View>
}

export function Toggle({ label, note, value, onChange, disabled }) {
  return <View style={[styles.row, { paddingVertical: 4 }]}>
    <View style={{ flex: 1 }}><Text style={styles.text}>{label}</Text>{!!note && <Text style={styles.muted}>{note}</Text>}</View>
    <Switch value={Boolean(value)} onValueChange={onChange} disabled={disabled} trackColor={{ true: colors.green }} />
  </View>
}

export function Section({ title, note, children }) {
  return <View style={styles.card}>
    {!!title && <Text style={styles.strong}>{title}</Text>}
    {!!note && <Text style={styles.muted}>{note}</Text>}
    {children}
  </View>
}

export function Line({ label, value }) {
  if (value === undefined || value === null || value === '') return null
  return <View style={styles.row}><Text style={styles.muted}>{label}</Text><Text style={[styles.text, { flex: 1, textAlign: 'right' }]}>{value}</Text></View>
}

export function Stats({ items }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
    {items.map(([label, value]) => <View key={label} style={[styles.card, { minWidth: 110 }]}>
      <Text style={styles.muted}>{label}</Text><Text style={styles.title}>{value ?? '—'}</Text>
    </View>)}
  </ScrollView>
}

// One GET that returns the whole response; reload() re-reads it quietly.
export function useData(path, version = 0) {
  const [state, setState] = useState({ path: '', data: null, error: '' })
  const [count, setCount] = useState(0)
  useEffect(() => {
    let current = true
    api.get(path)
      .then(({ data }) => { if (current) setState({ path, data, error: '' }) })
      .catch((error) => { if (current) setState((old) => ({ path, data: old.path === path ? old.data : null, error: getApiError(error) })) })
    return () => { current = false }
  }, [path, version, count])
  const reload = useCallback(() => setCount((value) => value + 1), [])
  const mine = state.path === path
  return { data: mine ? state.data : null, error: mine ? state.error : '', loading: !mine, reload }
}

// Asks for photos and returns them as the same compressed data URLs the website uploads.
export async function pickImages({ limit = 1, maxSide = 900, camera = false } = {}) {
  const options = { mediaTypes: ['images'], allowsMultipleSelection: limit > 1, selectionLimit: limit, quality: 1 }
  const result = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 }) : await ImagePicker.launchImageLibraryAsync(options)
  if (result.canceled) return []
  const urls = []
  for (const asset of result.assets.slice(0, limit)) {
    const context = ImageManipulator.manipulate(asset.uri)
    if (Math.max(asset.width, asset.height) > maxSide) context.resize(asset.width >= asset.height ? { width: maxSide } : { height: maxSide })
    const image = await context.renderAsync()
    const saved = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG })
    urls.push(`data:image/jpeg;base64,${saved.base64}`)
  }
  return urls
}

export function Photos({ images, onChange, max = 8, maxSide }) {
  const [error, setError] = useState('')
  async function add() {
    try {
      const added = await pickImages({ limit: max - images.length, maxSide })
      onChange([...images, ...added.filter((src) => !images.includes(src))])
      setError('')
    } catch {
      setError('Could not read that photo.')
    }
  }
  const makeMain = (index) => onChange([images[index], ...images.filter((_, i) => i !== index)])
  return <View style={{ gap: 8 }}>
    <ScrollView horizontal contentContainerStyle={{ gap: 10 }}>
      {images.map((src, index) => <View key={`${index}-${src.slice(-24)}`} style={{ alignItems: 'center', gap: 4 }}>
        <Image source={{ uri: src.startsWith('/') ? `${getServer()}${src}` : src }} style={{ width: 96, height: 96, borderRadius: 8, backgroundColor: colors.line }} />
        {index === 0 ? <Text style={styles.muted}>Main</Text> : <Pressable onPress={() => makeMain(index)}><Text style={{ color: colors.green }}>Make main</Text></Pressable>}
        <Pressable onPress={() => onChange(images.filter((_, i) => i !== index))}><Text style={{ color: colors.red }}>Remove</Text></Pressable>
      </View>)}
    </ScrollView>
    {!!error && <Text style={styles.error}>{error}</Text>}
    {images.length < max && <Button outline title={`Add photo (${images.length}/${max})`} onPress={add} />}
  </View>
}
