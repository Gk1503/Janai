import { useState } from 'react'
import { Alert, Image, Text, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import api from '../../api'
import { Button, Empty, ErrorText, Field, colors, styles } from '../../ui'
import { Section, Toggle, pickImages, useData } from './kit'
import Sheet from './Sheet'
import { useSave } from './useSave'

function CardPhoto({ value, onChange }) {
  const [error, setError] = useState('')
  async function add(camera) {
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return setError('Allow the camera to take a photo of the card.')
      const [photo] = await pickImages({ camera, maxSide: 1400 })
      if (photo) onChange(photo)
      setError('')
    } catch {
      setError('Could not read that photo.')
    }
  }
  return <Section title="📇 Visiting card" note="Take a photo of the vendor's card to keep their details safe.">
    {value
      ? <Image source={{ uri: value }} resizeMode="contain" style={{ height: 200, borderRadius: 12, backgroundColor: colors.bg }} />
      : <View style={{ height: 120, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 34 }}>🪪</Text><Text style={styles.muted}>No card added</Text>
      </View>}
    <Button title="📷  Take photo" onPress={() => add(true)} />
    <Button outline title="🖼️  Choose from gallery" onPress={() => add(false)} />
    {!!value && <Button outline danger title="Remove card" onPress={() => onChange('')} />}
    <ErrorText>{error}</ErrorText>
  </Section>
}

function Form({ vendor, onClose, onSaved }) {
  const [form, setForm] = useState({ name: vendor?.name || '', contactPerson: vendor?.contactPerson || '', phone: vendor?.phone || '', email: vendor?.email || '', address: vendor?.address || '', notes: vendor?.notes || '' })
  const [card, setCard] = useState(vendor?.visitingCard || '')
  const [active, setActive] = useState(vendor?.status !== 'Inactive')
  const { busy, error, setError, save } = useSave()
  const bind = (key) => ({ value: form[key], onChangeText: (value) => setForm((current) => ({ ...current, [key]: value })) })

  function submit() {
    if (!form.name.trim()) return setError('Vendor name is required.')
    if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) return setError('Check the email address.')
    const payload = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]))
    if (card !== (vendor?.visitingCard || '')) payload.visitingCard = card
    if (vendor) payload.status = active ? 'Active' : 'Inactive'
    save(async () => {
      const { data } = vendor ? await api.put(`/vendors/${vendor._id}`, payload) : await api.post('/vendors', payload)
      onSaved(data.vendor)
      onClose()
      Alert.alert(vendor ? '✅ Vendor updated' : '✅ Vendor added', data.vendor.name)
    })
  }

  return <>
    <CardPhoto value={card} onChange={setCard} />
    <Section title="🏪 Business">
      <Field label="Vendor name *" placeholder="e.g. Rajesh Vegetable Supplier" autoCapitalize="words" {...bind('name')} />
      <Field label="Contact person" placeholder="Who you speak to" autoCapitalize="words" {...bind('contactPerson')} />
    </Section>
    <Section title="📞 Contact">
      <Field label="Phone" placeholder="Mobile number" keyboardType="phone-pad" {...bind('phone')} />
      <Field label="Email" placeholder="Optional" keyboardType="email-address" {...bind('email')} />
    </Section>
    <Section title="📍 Address & notes">
      <Field label="Address" placeholder="Shop, street, area, city" multiline autoCapitalize="words" {...bind('address')} />
      <Field label="Notes" placeholder="Payment terms, delivery days…" multiline autoCapitalize="sentences" {...bind('notes')} />
    </Section>
    {vendor && <Section><Toggle label="Active vendor" note="Inactive vendors keep their history." value={active} onChange={setActive} /></Section>}
    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Saving…' : vendor ? 'Save changes' : '➕  Add vendor'} disabled={busy} onPress={submit} />
  </>
}

// Editing first loads the full record, which includes the card photo.
function Existing({ vendor, ...props }) {
  const { data, error } = useData(`/vendors/${vendor._id}`)
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <Empty loading />
  return <Form vendor={data.vendor} {...props} />
}

export default function VendorForm({ vendor, onClose, onSaved }) {
  return <Sheet title={vendor ? 'Edit vendor' : 'New vendor'} onClose={onClose}>
    {vendor ? <Existing vendor={vendor} onClose={onClose} onSaved={onSaved} /> : <Form onClose={onClose} onSaved={onSaved} />}
  </Sheet>
}
