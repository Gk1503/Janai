import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, AppState, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as Updates from 'expo-updates'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import Intro from './src/Intro'
import RingtonePicker from './src/RingtonePicker'
import Settings from './src/screens/admin/Settings'
import api, { clearToken, connectLive, disableAlerts, enableAlerts, loadSession, setSessionErrorHandler, showAlert } from './src/api'
import { createCan, hasPanelAccess } from './src/shared/permissions'
import { LoginScreen, PasswordScreen, ServerScreen } from './src/screens/SignIn'
import Deliveries from './src/screens/Deliveries'
import Orders from './src/screens/Orders'
import Activity from './src/screens/Activity'
import AdminPanel, { adminSections } from './src/screens/admin/AdminPanel'
import { Button, Empty, colors, fullName, styles } from './src/ui'

// A newer version published with `eas update` is downloaded and applied as the app opens.
async function applyUpdate() {
  if (__DEV__ || !Updates.isEnabled) return
  try {
    const { isAvailable } = await Updates.checkForUpdateAsync()
    if (!isAvailable) return
    await Updates.fetchUpdateAsync()
    await Updates.reloadAsync()
  } catch { /* offline: keep running the installed version */ }
}

function Account({ user, onLogout }) {
  const [changing, setChanging] = useState(false)
  const [settings, setSettings] = useState(false)
  useEffect(() => {
    if (!settings) return undefined
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setSettings(false); return true })
    return () => back.remove()
  }, [settings])
  if (settings) return <View style={styles.screen}>
    <View style={[styles.row, { padding: 12 }]}><Text style={styles.title}>⚙️ Settings</Text><Button outline title="⬅ Back" onPress={() => setSettings(false)} /></View>
    <Settings />
  </View>
  if (changing) return <PasswordScreen onDone={() => { setChanging(false); Alert.alert('Password updated') }} onLogout={onLogout} onCancel={() => setChanging(false)} />
  return <ScrollView contentContainerStyle={styles.list}>
    <View style={styles.card}>
      <Text style={styles.title}>{fullName(user) || user.adminId}</Text>
      <Text style={styles.muted}>Login ID: {user.adminId} · {user.role === 'admin' ? 'Owner' : 'Staff'}</Text>
    </View>
    {user.role === 'admin' && <Button title="⚙️  Business settings" onPress={() => setSettings(true)} />}
    <RingtonePicker />
    <Button outline title="Change password" onPress={() => setChanging(true)} />
    <Button outline danger title="Sign out" onPress={onLogout} />
  </ScrollView>
}

function Home({ user, onLogout, refreshUser }) {
  const can = createCan(user)
  const tabs = [
    // Delivery-only and order-only accounts have nothing to manage, so they get no Admin tab.
    adminSections(can, user).length > 0 && { key: 'admin', label: 'Admin', icon: '🏠', Screen: AdminPanel },
    user.role === 'staff' && can('delivery:view') && { key: 'deliveries', label: 'My deliveries', icon: '🛵', Screen: Deliveries },
    (can('orders:view') || can('preorders:view')) && { key: 'orders', label: 'Orders', icon: '🛒', Screen: Orders },
    { key: 'activity', label: 'Activity', icon: '🔔', Screen: Activity },
    { key: 'account', label: 'Account', icon: '👤' },
  ].filter(Boolean)
  const [chosen, setChosen] = useState(tabs[0].key)
  const tab = tabs.find((item) => item.key === chosen) || tabs[0]
  const place = useRef({})
  useEffect(() => { place.current = { tab: tab.key, home: tabs[0].key } })
  // Back from another tab returns home; back on the home page asks before closing. Screens opened on
  // top register later, so they handle back first.
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      const { tab: current, home } = place.current
      if (current !== home) setChosen(home)
      else {
        Alert.alert('Close Janai?', 'Are you sure you want to close the app?', [
          { text: 'No, stay', style: 'cancel' },
          { text: 'Yes, close', style: 'destructive', onPress: () => BackHandler.exitApp() },
        ])
      }
      return true
    })
    return () => back.remove()
  }, [])
  const [version, setVersion] = useState(0)
  const [live, setLive] = useState(false)
  // The server decides what a connection hears when it connects, so changed access needs a new one.
  const sessionKey = [user._id, user.role, ...(user.permissions || [])].join('|')

  useEffect(() => {
    const changed = () => setVersion((value) => value + 1)
    const socket = connectLive({ onStatus: setLive, onChange: changed, onActivity: (entry) => { if (entry.alert) showAlert(entry); changed() }, onSession: refreshUser })
    enableAlerts()
    // Phones drop connections while asleep: reconnect and re-read on return.
    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      if (!socket.connected) socket.connect()
      changed()
      refreshUser()
    })
    return () => { appState.remove(); socket.removeAllListeners(); socket.disconnect() }
  }, [sessionKey, refreshUser])

  return <View style={styles.screen}>
    <View style={app.header}>
      <Text style={app.headerText}>{tab.icon} {tab.label}</Text>
      <Text style={app.headerText}>{live ? '🟢 Live' : '🔴 Offline'}</Text>
    </View>
    <View style={styles.screen}>
      {tab.Screen ? <tab.Screen user={user} can={can} version={version} goTo={setChosen} /> : <Account user={user} onLogout={onLogout} />}
    </View>
    <View style={app.tabs}>
      {tabs.map((item) => <Pressable key={item.key} style={app.tab} onPress={() => setChosen(item.key)}>
        <Text style={[app.tabIcon, item.key === tab.key && app.tabIconActive]}>{item.icon}</Text>
        <Text numberOfLines={1} style={[app.tabText, item.key === tab.key && app.tabActive]}>{item.label}</Text>
      </Pressable>)}
    </View>
  </View>
}

export default function App() {
  const [state, setState] = useState({ loading: true, server: '', user: null, editServer: false, offline: false })
  const [intro, setIntro] = useState(true)
  const endIntro = useCallback(() => setIntro(false), [])
  const update = useCallback((patch) => setState((current) => ({ ...current, ...patch })), [])

  const logout = useCallback(async () => {
    await disableAlerts()
    await clearToken()
    update({ user: null })
  }, [update])

  const refreshUser = useCallback(() => api.get('/auth/me').then(({ data }) => {
    if (hasPanelAccess(data.user)) update({ user: data.user })
    else logout()
  }).catch(() => {}), [update, logout])

  const start = useCallback(async () => {
    update({ loading: true, offline: false })
    const { server, token } = await loadSession()
    if (!server || !token) return update({ loading: false, server, user: null })
    try {
      const { data } = await api.get('/auth/me')
      update({ loading: false, server, user: hasPanelAccess(data.user) ? data.user : null })
    } catch (error) {
      // No answer from the server is not a signed-out session: offer to retry.
      update({ loading: false, server, user: null, offline: !error.response })
    }
  }, [update])

  useEffect(() => { applyUpdate() }, [])
  useEffect(() => { start() }, [start])
  useEffect(() => { setSessionErrorHandler((action) => (action === 'sign-out' ? logout() : refreshUser())) }, [logout, refreshUser])

  let content
  if (state.loading) content = <Empty loading />
  else if (!state.server || state.editServer) content = <ServerScreen onDone={() => { update({ editServer: false }); start() }} onCancel={state.server ? () => update({ editServer: false }) : null} />
  else if (state.offline) content = <View style={[styles.list, { justifyContent: 'center' }]}>
    <Text style={styles.strong}>Cannot reach the server.</Text>
    <Button title="Try again" onPress={start} />
    <Button outline title="Change server" onPress={() => update({ editServer: true })} />
  </View>
  else if (!state.user) content = <LoginScreen onSignedIn={(user) => update({ user })} onChangeServer={() => update({ editServer: true })} />
  else if (state.user.mustChangePassword) content = <PasswordScreen onDone={(user) => update({ user })} onLogout={logout} />
  else content = <Home user={state.user} onLogout={logout} refreshUser={refreshUser} />

  return <SafeAreaProvider>
    <SafeAreaView style={styles.screen}>
      <StatusBar style="dark" />
      {content}
      {intro && <Intro onDone={endIntro} />}
    </SafeAreaView>
  </SafeAreaProvider>
}

const app = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.green, paddingHorizontal: 16, paddingVertical: 12 },
  headerText: { color: colors.white, fontWeight: '700', fontSize: 16 },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  tabIcon: { fontSize: 20, paddingHorizontal: 14, paddingVertical: 2, borderRadius: 14, overflow: 'hidden' },
  tabIconActive: { backgroundColor: colors.greenSoft },
  tabText: { color: colors.muted, fontSize: 13 },
  tabActive: { color: colors.green, fontWeight: '700' },
})
