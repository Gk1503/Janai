import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { LocalNotifications } from '@capacitor/local-notifications'
import { PushNotifications } from '@capacitor/push-notifications'
import api from '../services/api'
import { resumeLive } from '../services/realtime'
import { onBeforeSignOut } from '../services/session'

// Phone features of the staff app (Capacitor). Everything here is a no-op in a desktop browser, so the
// same bundle can be tried with `npm run dev:app`.
export const isNative = Capacitor.isNativePlatform()
// Push (Firebase Cloud Messaging) is built in only when android/app/google-services.json exists at build
// time (see vite.config.js): without it Firebase is not initialised and must not be called.
const PUSH_BUILT_IN = import.meta.env.VITE_PUSH_ENABLED === 'true'
// Must match ALERT_CHANNEL_ID in backend/realtime/push.js.
const CHANNEL_ID = 'janai_alerts'
const SMALL_ICON = 'ic_stat_janai'

let navigateTo = null
let pendingPath = null
let appActive = true
let pushToken = null
let pushActive = false
let started = false
let notificationId = Math.floor(Date.now() / 1000) % 1_000_000

export function setNavigator(navigate) {
  navigateTo = navigate
  if (navigate && pendingPath) {
    navigate(pendingPath)
    pendingPath = null
  }
}

// A tapped notification opens its screen; if the app is still starting, once the router is ready.
function open(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return
  if (navigateTo) navigateTo(path)
  else pendingPath = path
}

export function startNative() {
  if (!isNative || started) return
  started = true
  App.addListener('appStateChange', ({ isActive }) => {
    appActive = isActive
    // Phones drop connections while asleep: reconnect and refresh what is on screen.
    if (isActive) resumeLive()
  })
  LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => open(notification.extra?.path))
  if (PUSH_BUILT_IN) {
    PushNotifications.addListener('registration', ({ value }) => {
      pushToken = value
      api.post('/devices', { token: value, platform: 'android' }).then(() => { pushActive = true }).catch(() => { pushActive = false })
    })
    PushNotifications.addListener('registrationError', () => { pushActive = false })
    PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => open(notification.data?.path))
  }
  // Signing out stops this phone alerting for the old account (the token is still valid at this point).
  onBeforeSignOut((token) => {
    if (pushToken && token) api.delete('/devices', { data: { token: pushToken }, headers: { Authorization: `Bearer ${token}` } }).catch(() => {})
    pushActive = false
  })
}

// After sign-in: notification permission, the alert channel (sound and vibration), and push registration.
export async function enableAlerts() {
  if (!isNative) return
  try {
    const permission = await LocalNotifications.checkPermissions()
    if (permission.display !== 'granted') await LocalNotifications.requestPermissions()
    await LocalNotifications.createChannel({
      id: CHANNEL_ID, name: 'Orders and deliveries', description: 'New orders, assigned deliveries and customer requests',
      importance: 5, visibility: 1, vibration: true, lights: true, lightColor: '#176B3A',
    })
  } catch { /* alerts are a nicety: the app works without them */ }
  if (!PUSH_BUILT_IN) return
  try {
    const permission = await PushNotifications.requestPermissions()
    if (permission.receive === 'granted') await PushNotifications.register()
  } catch { pushActive = false }
}

// A live alert (a new order, a delivery assigned to this rider) while the app is running. In the
// foreground: a toast plus a phone notification for the sound. In the background: Firebase shows its own
// notification when push is set up; otherwise one is shown from here while the connection lasts.
export function presentAlert(entry, { toast }) {
  if (appActive) toast(entry.message ? `${entry.title} · ${entry.message}` : entry.title)
  if (!isNative || (!appActive && pushActive)) return
  notificationId = (notificationId + 1) % 2_000_000_000
  // Shown at once (no schedule), so no exact alarm is needed: left at the plugin's default (true), every
  // alert on Android 12+ would first open the "Alarms & reminders" settings page.
  LocalNotifications.schedule({
    notifications: [{ id: notificationId, title: entry.title, body: entry.message || '', channelId: CHANNEL_ID, smallIcon: SMALL_ICON, iconColor: '#176B3A', isExactNotification: false, extra: { path: entry.path || '' } }],
  }).catch(() => {})
}
