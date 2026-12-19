import { useState } from 'react'
import { Image, Text, View } from 'react-native'
import { KeyboardScroll } from '../keyboard'
import api, { getApiError, getServer, saveServer, saveToken } from '../api'
import { hasPanelAccess } from '../shared/permissions'
import { normalizeServerAddress } from '../shared/serverAddress'
import { Button, ErrorText, Field, styles } from '../ui'

function Frame({ title, subtitle, children }) {
  return <View style={styles.screen}>
    <KeyboardScroll contentContainerStyle={{ justifyContent: 'center', padding: 24 }}>
      <Image source={require('../../assets/logo-full.png')} resizeMode="contain" style={{ width: '100%', height: 90, marginBottom: 20 }} />
      <Text style={styles.title}>{title}</Text>
      <Text style={[styles.muted, { marginBottom: 20 }]}>{subtitle}</Text>
      {children}
    </KeyboardScroll>
  </View>
}

export function ServerScreen({ onDone, onCancel }) {
  const [value, setValue] = useState(getServer())
  const [error, setError] = useState('')
  async function submit() {
    const checked = normalizeServerAddress(value)
    if (checked.error) return setError(checked.error)
    await saveServer(checked.value)
    onDone()
  }
  return <Frame title="Server address" subtitle="The address of your Janai server, for example janai.in or 192.168.1.20:5002">
    <Field label="Server" value={value} onChangeText={(text) => { setValue(text); setError('') }} keyboardType="url" />
    <ErrorText>{error}</ErrorText>
    <Button title="Continue" onPress={submit} />
    {onCancel && <View style={{ marginTop: 10 }}><Button outline title="Cancel" onPress={onCancel} /></View>}
  </Frame>
}

export function LoginScreen({ onSignedIn, onChangeServer }) {
  const [adminId, setAdminId] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit() {
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post('/auth/admin-login', { adminId: adminId.trim(), password })
      if (!hasPanelAccess(data.user)) return setError('This app is for Janai staff only.')
      await saveToken(data.token)
      onSignedIn(data.user)
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy(false)
    }
  }
  return <Frame title="Janai Staff" subtitle="Owner, staff and delivery partners: use the ID and password from the owner.">
    <Field label="Login ID" value={adminId} onChangeText={setAdminId} />
    <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={busy || !adminId.trim() || !password} />
    <Text style={[styles.muted, { marginVertical: 12, textAlign: 'center' }]}>Server: {getServer()}</Text>
    <Button outline title="Change server" onPress={onChangeServer} />
  </Frame>
}

export function PasswordForm({ onDone }) {
  const empty = { currentPassword: '', newPassword: '', confirmPassword: '' }
  const [form, setForm] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }))
  async function submit() {
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post('/auth/change-password', form)
      setForm(empty)
      onDone(data.user)
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy(false)
    }
  }
  return <>
    <Field label="Current password" value={form.currentPassword} onChangeText={set('currentPassword')} secureTextEntry />
    <Field label="New password" value={form.newPassword} onChangeText={set('newPassword')} secureTextEntry />
    <Field label="Repeat new password" value={form.confirmPassword} onChangeText={set('confirmPassword')} secureTextEntry />
    <ErrorText>{error}</ErrorText>
    <Button title={busy ? 'Saving…' : 'Save password'} onPress={submit} disabled={busy} />
  </>
}

export function PasswordScreen({ onDone, onLogout, onCancel }) {
  return <Frame title={onCancel ? 'Change password' : 'Choose a new password'} subtitle={onCancel ? 'At least 8 characters.' : 'Your temporary password has to be changed before you continue (at least 8 characters).'}>
    <PasswordForm onDone={onDone} />
    <View style={{ marginTop: 10 }}><Button outline title={onCancel ? 'Cancel' : 'Sign out'} onPress={onCancel || onLogout} /></View>
  </Frame>
}
