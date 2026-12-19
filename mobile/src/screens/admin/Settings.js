// Business settings: a menu of cards, one clean page per section. Same data as the website's Settings.
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Alert, BackHandler, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import api from '../../api'
import { KeyboardScroll } from '../../keyboard'
import RingtonePicker from '../../RingtonePicker'
import { Button, Empty, ErrorText, Field, colors, formatPrice, styles } from '../../ui'
import { PasswordForm } from '../SignIn'
import { Toggle, pickImages, useData } from './kit'
import { useSave } from './useSave'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const ALERTS = [
  ['orderPlaced', '🧾 Order placed', 'Right after an order or pre-order is placed.'],
  ['outForDelivery', '🛵 Out for delivery', 'When an order leaves for delivery.'],
  ['delivered', '✅ Delivered', 'When an order is marked delivered.'],
  ['orderCancelled', '❌ Order cancelled', 'When an order is cancelled.'],
]
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const title = (word) => word.replace(/^./, (letter) => letter.toUpperCase())
// Digits only; the colon is added while typing.
const asTime = (text) => {
  const digits = text.replace(/\D/g, '').slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits
}

// Which forms on the open page have unsaved changes.
const Unsaved = createContext(null)

function useForm(name, initial) {
  const [form, setForm] = useState(initial)
  const [saved, setSaved] = useState(() => JSON.stringify(form))
  const dirty = JSON.stringify(form) !== saved
  const unsaved = useContext(Unsaved)
  useEffect(() => {
    const names = unsaved.current
    if (dirty) names.add(name)
    return () => { names.delete(name) }
  }, [dirty, name, unsaved])
  return { form, setForm, dirty, markSaved: () => setSaved(JSON.stringify(form)) }
}

function Loaded({ path, children }) {
  const { data, error, loading } = useData(path)
  if (loading) return <Empty loading />
  return data ? children(data) : <ErrorText>{error}</ErrorText>
}

function Card({ icon, heading, note, children }) {
  return <View style={[styles.card, look.card]}>
    {!!heading && <View style={look.cardHead}>
      <Text style={look.cardIcon}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.strong}>{heading}</Text>
        {!!note && <Text style={styles.muted}>{note}</Text>}
      </View>
    </View>}
    {children}
  </View>
}

function Save({ state, editor, onPress }) {
  return <>
    <ErrorText>{state.error}</ErrorText>
    <Button title={state.busy ? 'Saving…' : editor.dirty ? '💾  Save changes' : '✓  All changes saved'} disabled={state.busy || !editor.dirty} onPress={onPress} />
  </>
}

// Sends the form and reports the result the same way everywhere.
function saveTo(state, editor, path, payload) {
  state.save(async () => {
    await api.patch(path, payload)
    editor.markSaved()
    Alert.alert('✅ Saved', 'Your changes are live.')
  })
}

function General({ settings }) {
  const editor = useForm('general', () => ({
    businessName: settings.businessName || '', logo: settings.logo || '', phone: settings.phone || '', email: settings.email || '',
    address: { line1: '', line2: '', city: '', state: '', postalCode: '', ...settings.address },
    operatingHours: Object.fromEntries(DAYS.map((day) => [day, { closed: false, open: '09:00', close: '21:00', ...settings.operatingHours?.[day] }])),
  }))
  const { form, setForm } = editor
  const state = useSave()
  const set = (key) => (value) => setForm((old) => ({ ...old, [key]: value }))
  const address = (key) => ({ value: form.address[key] || '', onChangeText: (value) => setForm((old) => ({ ...old, address: { ...old.address, [key]: value } })) })
  const hours = (day, patch) => setForm((old) => ({ ...old, operatingHours: { ...old.operatingHours, [day]: { ...old.operatingHours[day], ...patch } } }))
  const copyMonday = () => setForm((old) => ({ ...old, operatingHours: Object.fromEntries(DAYS.map((day) => [day, { ...old.operatingHours.monday }])) }))

  async function addLogo() {
    try {
      const [photo] = await pickImages({ maxSide: 480 })
      if (photo) set('logo')(photo)
    } catch {
      state.setError('Could not read that image.')
    }
  }

  function submit() {
    if (!form.businessName.trim()) return state.setError('Business name is required.')
    const wrong = DAYS.find((day) => {
      const value = form.operatingHours[day]
      return !value.closed && !(TIME.test(value.open) && TIME.test(value.close) && value.open < value.close)
    })
    if (wrong) return state.setError(`${title(wrong)}: enter 4-digit 24-hour times (0900, 2100), closing after opening.`)
    saveTo(state, editor, '/settings/general', form)
  }

  return <>
    <Card icon="🖼️" heading="Business logo" note="Shown on your website.">
      <View style={look.logoRow}>
        {form.logo ? <Image source={{ uri: form.logo }} resizeMode="contain" style={look.logo} /> : <View style={look.logo}><Text style={{ fontSize: 30 }}>🏪</Text></View>}
        <View style={{ flex: 1, gap: 8 }}>
          <Button title={form.logo ? 'Change logo' : 'Upload logo'} onPress={addLogo} />
          {!!form.logo && <Button outline danger title="Remove" onPress={() => set('logo')('')} />}
        </View>
      </View>
    </Card>
    <Card icon="🏪" heading="Business details">
      <Field label="Business name *" value={form.businessName} onChangeText={set('businessName')} autoCapitalize="words" />
      <Field label="📞 Contact phone" placeholder="10-digit mobile number" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <Field label="✉️ Contact email" placeholder="hello@janai.in" value={form.email} onChangeText={set('email')} keyboardType="email-address" />
    </Card>
    <Card icon="📍" heading="Store address">
      <Field label="Address line 1" placeholder="Street, building" {...address('line1')} />
      <Field label="Address line 2" placeholder="Area, landmark" {...address('line2')} />
      <View style={look.pair}>
        <View style={{ flex: 1 }}><Field label="City" {...address('city')} /></View>
        <View style={{ flex: 1 }}><Field label="State" {...address('state')} /></View>
      </View>
      <Field label="Pincode" keyboardType="number-pad" maxLength={6} {...address('postalCode')} />
    </Card>
    <Card icon="🕘" heading="Opening hours" note="24-hour time: type 0900 for 9 am.">
      {DAYS.map((day) => {
        const value = form.operatingHours[day]
        return <View key={day} style={look.day}>
          <Toggle label={title(day)} note={value.closed ? '🔴 Closed' : '🟢 Open'} value={!value.closed} onChange={(open) => hours(day, { closed: !open })} />
          {!value.closed && <View style={look.pair}>
            <View style={{ flex: 1 }}><Field label="Opens" keyboardType="number-pad" value={value.open} onChangeText={(text) => hours(day, { open: asTime(text) })} /></View>
            <View style={{ flex: 1 }}><Field label="Closes" keyboardType="number-pad" value={value.close} onChangeText={(text) => hours(day, { close: asTime(text) })} /></View>
          </View>}
        </View>
      })}
      <Button outline title="📋  Use Monday's hours for all days" onPress={copyMonday} />
    </Card>
    <Save state={state} editor={editor} onPress={submit} />
  </>
}

function Delivery({ settings }) {
  const editor = useForm('delivery', () => ({ deliveryEnabled: settings.deliveryEnabled !== false, deliveryFee: String(settings.deliveryFee ?? 25), freeDeliveryThreshold: String(settings.freeDeliveryThreshold ?? 500), minimumOrderValue: String(settings.minimumOrderValue ?? 0) }))
  const { form, setForm } = editor
  const state = useSave()
  const bind = (key) => ({ value: form[key], keyboardType: 'decimal-pad', onChangeText: (value) => setForm((old) => ({ ...old, [key]: value })) })
  const amounts = ['deliveryFee', 'freeDeliveryThreshold', 'minimumOrderValue']
  function submit() {
    if (amounts.some((key) => !form[key].trim() || !(Number(form[key]) >= 0))) return state.setError('Enter every amount (0 or more).')
    saveTo(state, editor, '/settings/orders-delivery', { deliveryEnabled: form.deliveryEnabled, ...Object.fromEntries(amounts.map((key) => [key, Number(form[key])])) })
  }
  return <>
    <Card icon="🛵" heading="Delivery rules">
      <Toggle label="Accept delivery orders" note={form.deliveryEnabled ? 'Customers can order now.' : 'Customers cannot place new orders.'} value={form.deliveryEnabled} onChange={(deliveryEnabled) => setForm((old) => ({ ...old, deliveryEnabled }))} />
      <Field label="Delivery fee (₹)" {...bind('deliveryFee')} />
      <Field label="Free delivery from (₹)" {...bind('freeDeliveryThreshold')} />
      <Field label="Minimum order value (₹), 0 for none" {...bind('minimumOrderValue')} />
      <View style={look.preview}>
        <Text style={look.previewText}>👀 Customers see: {formatPrice(Number(form.deliveryFee) || 0)} delivery, free from {formatPrice(Number(form.freeDeliveryThreshold) || 0)}.</Text>
      </View>
    </Card>
    <Save state={state} editor={editor} onPress={submit} />
  </>
}

function Area({ pincodes }) {
  const editor = useForm('area', () => pincodes.join(', '))
  const state = useSave()
  const list = editor.form.split(/[\s,]+/).filter(Boolean)
  return <>
    <Card icon="📮" heading="Delivery pincodes" note="Separate with commas or spaces. Empty accepts every pincode.">
      <Field label="Pincodes" value={editor.form} onChangeText={editor.setForm} keyboardType="numbers-and-punctuation" multiline />
      <View style={look.pills}>
        {list.length ? list.map((code, index) => <Text key={`${code}-${index}`} style={look.pill}>📍 {code}</Text>) : <Text style={look.pill}>🌍 All pincodes</Text>}
      </View>
    </Card>
    <Save state={state} editor={editor} onPress={() => saveTo(state, editor, '/settings/delivery-area', { pincodes: list })} />
  </>
}

function Notifications({ settings }) {
  // Only the switches are sent back: the server rejects anything else it returned, such as dates.
  const editor = useForm('notifications', () => Object.fromEntries(['enabled', ...ALERTS.map(([key]) => key)].map((key) => [key, settings[key] === true])))
  const { form, setForm } = editor
  const state = useSave()
  const set = (key) => (value) => setForm((old) => ({ ...old, [key]: value }))
  return <>
    <Card icon="💬" heading="SMS to customers" note="Sent through your own gateway phone, so “queued” does not guarantee delivery.">
      <Toggle label="Send SMS notifications" note="Master switch for all messages below." value={form.enabled} onChange={set('enabled')} />
      {ALERTS.map(([key, label, note]) => <View key={key} style={look.day}><Toggle label={label} note={note} value={form[key]} disabled={!form.enabled} onChange={set(key)} /></View>)}
    </Card>
    <Save state={state} editor={editor} onPress={() => saveTo(state, editor, '/settings/notifications', form)} />
  </>
}

function Pricing({ rules }) {
  const editor = useForm('pricing', () => rules.map((rule) => ({ min: String(rule.minPurchasePrice), max: String(rule.maxPurchasePrice ?? ''), open: rule.maxPurchasePrice == null, fixed: String(rule.fixedProfit ?? 0), percent: String(rule.profitPercent ?? 0) })))
  const rows = editor.form
  const state = useSave()
  const set = (index, patch) => editor.setForm((old) => old.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  const submit = () => {
    if (rows.some((row) => !row.min.trim() || (!row.open && !(Number(row.max) > Number(row.min))))) return state.setError('Each rule needs a minimum, and a larger maximum unless it has no upper limit.')
    saveTo(state, editor, '/settings/pricing-rules', { pricingRules: rows.map((row) => ({ minPurchasePrice: Number(row.min), maxPurchasePrice: row.open ? null : Number(row.max), fixedProfit: Number(row.fixed) || 0, profitPercent: Number(row.percent) || 0 })) })
  }
  return <>
    {!rows.length && <Card icon="💡" heading="No pricing rules yet" note="Add a rule and Janai suggests a selling price from each product's purchase price." />}
    {rows.map((row, index) => {
      const bought = Number(row.min) || 0
      const sell = bought + (Number(row.fixed) || 0) + (bought * (Number(row.percent) || 0)) / 100
      return <Card key={index} icon="🏷️" heading={`Rule ${index + 1}`} note={`Bought for ₹${row.min || '—'}${row.open ? ' and above' : ` to ₹${row.max || '—'}`}`}>
        <View style={look.pair}>
          <View style={{ flex: 1 }}><Field label="From (₹)" value={row.min} onChangeText={(min) => set(index, { min })} keyboardType="decimal-pad" /></View>
          {!row.open && <View style={{ flex: 1 }}><Field label="Below (₹)" value={row.max} onChangeText={(max) => set(index, { max })} keyboardType="decimal-pad" /></View>}
        </View>
        <Toggle label="No upper limit" value={row.open} onChange={(open) => set(index, { open })} />
        <View style={look.pair}>
          <View style={{ flex: 1 }}><Field label="Fixed profit (₹)" value={row.fixed} onChangeText={(fixed) => set(index, { fixed })} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label="Profit (%)" value={row.percent} onChangeText={(percent) => set(index, { percent })} keyboardType="decimal-pad" /></View>
        </View>
        {!!row.min && <View style={look.preview}><Text style={look.previewText}>Example: buy {formatPrice(bought)} → sell {formatPrice(sell)}</Text></View>}
        <Button outline danger title="🗑️  Remove rule" onPress={() => editor.setForm((old) => old.filter((_, i) => i !== index))} />
      </Card>
    })}
    <Button outline title="➕  Add rule" onPress={() => editor.setForm((old) => [...old, { min: '', max: '', open: false, fixed: '', percent: '' }])} />
    <Save state={state} editor={editor} onPress={submit} />
  </>
}

const PAGES = [
  { key: 'general', group: 'Your store', icon: '🏪', tint: '#E8F3EC', title: 'General', note: 'Logo, contact, address, hours', body: () => <Loaded path="/settings/general">{(data) => <General settings={data.settings} />}</Loaded> },
  { key: 'delivery', group: 'Your store', icon: '🛵', tint: '#FFEADB', title: 'Orders & delivery', note: 'Fees, minimum order, pincodes', body: () => <>
    <Loaded path="/settings/orders-delivery">{(data) => <Delivery settings={data.settings} />}</Loaded>
    <Loaded path="/settings/delivery-area">{(data) => <Area pincodes={data.pincodes} />}</Loaded>
  </> },
  { key: 'pricing', group: 'Your store', icon: '🏷️', tint: '#FFF4D6', title: 'Pricing', note: 'Automatic selling price rules', body: () => <Loaded path="/settings/pricing-rules">{(data) => <Pricing rules={data.settings.pricingRules || []} />}</Loaded> },
  { key: 'payments', group: 'Your store', icon: '💳', tint: '#E5EEFF', title: 'Payments', note: 'Coming soon', body: () => <Card icon="💳" heading="Payments are not configured yet" note="You will manage payment methods here in a future update, the same as on the website." /> },
  { key: 'notifications', group: 'App & account', icon: '🔔', tint: '#F0E8FF', title: 'Notifications', note: 'Ringtone and customer SMS', body: () => <>
    <RingtonePicker />
    <Loaded path="/settings/notifications">{(data) => <Notifications settings={data.settings} />}</Loaded>
  </> },
  { key: 'security', group: 'App & account', icon: '🔐', tint: '#FDE7E6', title: 'Security & system', note: 'Change your password', body: () => <Card icon="🔐" heading="Change password" note="For the account you are signed in as. At least 8 characters.">
    <PasswordForm onDone={() => Alert.alert('✅ Password updated')} />
  </Card> },
]

function StoreHeader() {
  const { data } = useData('/settings/general')
  const settings = data?.settings
  return <View style={look.hero}>
    {settings?.logo ? <Image source={{ uri: settings.logo }} resizeMode="contain" style={look.heroLogo} /> : <View style={look.heroLogo}><Text style={{ fontSize: 28 }}>🏪</Text></View>}
    <View style={{ flex: 1 }}>
      <Text style={look.heroName}>{settings?.businessName || 'Your business'}</Text>
      <Text style={look.heroNote}>{[settings?.phone && `📞 ${settings.phone}`, settings?.address?.city && `📍 ${settings.address.city}`].filter(Boolean).join('   ') || 'Manage how your store works'}</Text>
    </View>
  </View>
}

export default function Settings() {
  const [key, setKey] = useState(null)
  const unsaved = useRef(new Set())
  const page = PAGES.find((item) => item.key === key)
  const [leave] = useState(() => () => {
    if (!unsaved.current.size) return setKey(null)
    Alert.alert('Leave without saving?', 'Your changes on this page will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => setKey(null) },
    ])
  })

  useEffect(() => {
    if (!key) return undefined
    const back = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true })
    return () => back.remove()
  }, [key, leave])

  return <Unsaved.Provider value={unsaved}>
    <View style={styles.screen}>
      <KeyboardScroll key={key || 'menu'} contentContainerStyle={styles.list}>
        {page ? <>
          <Pressable accessibilityRole="button" onPress={leave} style={look.pageHead}>
            <Text style={look.back}>‹</Text>
            <Text style={[look.icon, { backgroundColor: page.tint }]}>{page.icon}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{page.title}</Text>
              <Text style={styles.muted}>All settings</Text>
            </View>
          </Pressable>
          {page.body()}
        </> : <>
          <StoreHeader />
          {['Your store', 'App & account'].map((group) => <View key={group} style={{ gap: 10 }}>
            <Text style={look.group}>{group.toUpperCase()}</Text>
            {PAGES.filter((item) => item.group === group).map((item) => <Pressable key={item.key} accessibilityRole="button" onPress={() => setKey(item.key)} style={({ pressed }) => [styles.card, look.menu, pressed && { opacity: 0.7 }]}>
              <Text style={[look.icon, { backgroundColor: item.tint }]}>{item.icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{item.title}</Text>
                <Text style={styles.muted}>{item.note}</Text>
              </View>
              <Text style={look.chevron}>›</Text>
            </Pressable>)}
          </View>)}
        </>}
      </KeyboardScroll>
    </View>
  </Unsaved.Provider>
}

const look = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.green, borderRadius: 20, padding: 18 },
  heroLogo: { width: 60, height: 60, borderRadius: 16, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  heroName: { color: colors.white, fontSize: 20, fontWeight: '700' },
  heroNote: { color: '#D5E8DC', fontSize: 14 },
  group: { color: colors.muted, fontSize: 13, fontWeight: '700', letterSpacing: 1, marginTop: 4 },
  menu: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { fontSize: 24, width: 48, height: 48, borderRadius: 14, textAlign: 'center', textAlignVertical: 'center', overflow: 'hidden' },
  chevron: { fontSize: 28, color: colors.muted },
  pageHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { fontSize: 34, color: colors.green, paddingHorizontal: 4 },
  card: { gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardIcon: { fontSize: 22 },
  pair: { flexDirection: 'row', gap: 10 },
  day: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 8, gap: 8 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  logo: { width: 96, height: 96, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  preview: { backgroundColor: colors.greenSoft, borderRadius: 12, padding: 12 },
  previewText: { color: colors.green, fontWeight: '600' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { backgroundColor: colors.greenSoft, color: colors.green, fontWeight: '600', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden' },
})
