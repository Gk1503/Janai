import { useState } from 'react'
import { Alert, FlatList, RefreshControl, Text, View } from 'react-native'
import api, { getApiError } from '../../api'
import { PERMISSION_GROUPS, ROLE_PRESETS, presetKeyFor, withPrerequisites, withoutDependents } from '../../shared/permissions'
import { useList } from '../../useList'
import { Badge, Button, Chips, Empty, ErrorText, Field, styles } from '../../ui'
import { Section, Toggle } from './kit'
import Sheet from './Sheet'
import { useSave } from './useSave'

// "Custom" needs a permission grid, which is only on the website for now.
const PRESETS = Object.entries(ROLE_PRESETS).filter(([key]) => key !== 'custom').map(([key, value]) => ({ key, label: value.label }))
const PASSWORD_HINT = 'Temporary password (10+ characters, letters and numbers)'

function AddStaff({ onDone, onClose }) {
  const [form, setForm] = useState({ fullName: '', loginId: '', temporaryPassword: '', phone: '', preset: 'delivery_staff' })
  const { busy, error, save } = useSave()
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }))
  const submit = () => save(async () => {
    const { phone, ...rest } = form
    await api.post('/admin/staff', phone.trim() ? { ...rest, phone: phone.trim() } : rest)
    await onDone()
    onClose()
  })
  return <Sheet title="New staff account" onClose={onClose}>
    <Field label="Full name" value={form.fullName} onChangeText={set('fullName')} autoCapitalize="words" />
    <Field label="Login ID" value={form.loginId} onChangeText={set('loginId')} />
    <Field label={PASSWORD_HINT} value={form.temporaryPassword} onChangeText={set('temporaryPassword')} />
    <Field label="Mobile number (required for delivery staff)" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
    <Text style={styles.muted}>Role</Text>
    <Chips items={PRESETS} value={form.preset} onChange={set('preset')} />
    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Creating…' : 'Create account'} disabled={busy} onPress={submit} />
  </Sheet>
}

function ResetPassword({ person, onClose }) {
  const [password, setPassword] = useState('')
  const { busy, error, save } = useSave()
  const submit = () => save(async () => {
    await api.post(`/admin/staff/${person._id}/reset-password`, { temporaryPassword: password })
    Alert.alert('Password reset', `${person.fullName} must choose a new password at next sign-in.`)
    onClose()
  })
  return <Sheet title={`Reset password: ${person.fullName}`} onClose={onClose}>
    <Field label={PASSWORD_HINT} value={password} onChangeText={setPassword} />
    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Saving…' : 'Reset password'} disabled={busy || !password} onPress={submit} />
  </Sheet>
}

function EditStaff({ person, onClose, onSaved }) {
  const [form, setForm] = useState({ fullName: person.fullName, email: person.email || '', phone: person.phone || '' })
  const [preset, setPreset] = useState(person.preset.key)
  const [permissions, setPermissions] = useState(person.permissions)
  const { busy, error, save } = useSave()
  const bind = (key) => ({ value: form[key], onChangeText: (value) => setForm((old) => ({ ...old, [key]: value })) })
  const choose = (key) => { setPreset(key); setPermissions(ROLE_PRESETS[key].permissions) }
  const flip = (permission) => {
    const next = permissions.includes(permission) ? withoutDependents(permissions, permission) : withPrerequisites([...permissions, permission])
    setPermissions(next)
    setPreset(presetKeyFor(preset, next))
  }
  const submit = () => save(async () => {
    const key = presetKeyFor(preset, permissions)
    const details = { fullName: form.fullName.trim(), ...(form.email.trim() ? { email: form.email.trim() } : {}), ...(form.phone.trim() ? { phone: form.phone.trim() } : {}) }
    await api.patch(`/admin/staff/${person._id}`, details)
    await api.patch(`/admin/staff/${person._id}/permissions`, { permissions, preset: key })
    await onSaved()
    onClose()
  })
  return <Sheet title={`Edit ${person.fullName}`} onClose={onClose}>
    <Field label="Full name" autoCapitalize="words" {...bind('fullName')} />
    <Field label="Email" keyboardType="email-address" {...bind('email')} />
    <Field label="Mobile number" keyboardType="phone-pad" {...bind('phone')} />
    <Text style={styles.muted}>Role preset</Text>
    <Chips items={PRESETS} value={preset} onChange={choose} />
    {PERMISSION_GROUPS.map((group) => <Section key={group.key} title={group.label}>
      {group.items.map((item) => <Toggle key={item.permission} label={item.label} note={item.description} value={permissions.includes(item.permission)} onChange={() => flip(item.permission)} />)}
    </Section>)}
    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={submit} />
  </Sheet>
}

export default function Staff({ version }) {
  const list = useList('/admin/staff', 'staff', version)
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState(null)
  const [editing, setEditing] = useState(null)

  async function setActive(person, isActive) {
    try {
      await api.patch(`/admin/staff/${person._id}/status`, { isActive })
      await list.reload()
    } catch (requestError) {
      Alert.alert('Not saved', getApiError(requestError))
    }
  }
  const toggle = (person) => Alert.alert(`${person.isActive ? 'Deactivate' : 'Reactivate'} ${person.fullName}?`, person.isActive ? 'Their access is blocked immediately.' : 'They will be able to sign in again.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Yes', onPress: () => setActive(person, !person.isActive) },
  ])

  return <View style={styles.screen}>
    <FlatList data={list.items} keyExtractor={(item) => item._id} contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />}
      ListHeaderComponent={<View><ErrorText>{list.error}</ErrorText><Button title="Add staff" onPress={() => setAdding(true)} /></View>}
      ListEmptyComponent={<Empty loading={list.loading} message="No staff accounts yet." />}
      renderItem={({ item }) => <View style={styles.card}>
        <View style={styles.row}><Text style={styles.strong}>{item.fullName}</Text><Badge text={item.isActive ? item.preset.label : 'Inactive'} /></View>
        <Text style={styles.muted}>{item.loginId}{item.phone ? ` · ${item.phone}` : ''}</Text>
        <View style={styles.actions}>
          <Button outline title="Edit & permissions" onPress={() => setEditing(item)} />
          <Button outline title="Reset password" onPress={() => setResetting(item)} />
          <Button outline danger={item.isActive} title={item.isActive ? 'Deactivate' : 'Reactivate'} onPress={() => toggle(item)} />
        </View>
      </View>} />
    {editing && <EditStaff person={editing} onClose={() => setEditing(null)} onSaved={list.reload} />}
    {adding && <AddStaff onDone={list.reload} onClose={() => setAdding(false)} />}
    {resetting && <ResetPassword person={resetting} onClose={() => setResetting(null)} />}
  </View>
}
