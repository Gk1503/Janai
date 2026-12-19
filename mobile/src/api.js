// Everything that talks to the Janai server: saved address and session, REST calls, live updates, alerts.
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'
import * as Notifications from 'expo-notifications'
import axios from 'axios'
import { AppState, Vibration } from 'react-native'
import { io } from 'socket.io-client'
import { classifyAuthError } from './shared/sessionErrors'
import { CHANNEL_ID, loadTune, playTune } from './ringtone'

const SERVER_KEY = 'janai_server_url'
const TOKEN_KEY = 'janai_token'
let pushToken = null

let server = ''
let token = null
let onSessionError = () => {}

export const getServer = () => server
export const setSessionErrorHandler = (handler) => { onSessionError = handler }

export async function loadSession() {
  server = (await AsyncStorage.getItem(SERVER_KEY)) || process.env.EXPO_PUBLIC_SERVER_URL || ''
  token = await SecureStore.getItemAsync(TOKEN_KEY)
  return { server, token }
}

export async function saveServer(address) {
  // A session belongs to one server: never send its token to another.
  if (address !== server) await clearToken()
  server = address
  await AsyncStorage.setItem(SERVER_KEY, address)
}

export async function saveToken(value) {
  token = value
  await SecureStore.setItemAsync(TOKEN_KEY, value)
}

export async function clearToken() {
  token = null
  await SecureStore.deleteItemAsync(TOKEN_KEY)
}

const api = axios.create({ timeout: 15000, headers: { 'Content-Type': 'application/json' } })

api.interceptors.request.use((config) => {
  config.baseURL = `${server}/api`
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use((response) => response, (error) => {
  const action = classifyAuthError(error, Boolean(token))
  if (action) onSessionError(action)
  return Promise.reject(error)
})

export function getApiError(error) {
  return error.response?.data?.message || (error.code === 'ECONNABORTED' ? 'The request took too long. Please try again.' : 'Could not connect to the server. Check your internet and the server address.')
}

// The server only signals "something changed"; screens then re-read through the normal API.
export function connectLive({ onStatus, onChange, onActivity, onSession }) {
  const socket = io(server, { auth: { token }, transports: ['websocket'], reconnectionDelay: 1000, reconnectionDelayMax: 15000 })
  let connectedBefore = false
  socket.on('connect', () => {
    onStatus(true)
    if (connectedBefore) onChange()
    connectedBefore = true
  })
  socket.on('disconnect', () => onStatus(false))
  socket.on('connect_error', () => onStatus(false))
  socket.on('change', onChange)
  socket.on('activity', onActivity)
  socket.on('session:changed', onSession)
  return socket
}

Notifications.setNotificationHandler({
  // A pushed copy stays silent while the app is open: the app's own alert already sounds.
  handleNotification: async (notification) => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: (await loadTune()) === 'phone' && notification.request.trigger?.type !== 'push', shouldSetBadge: false }),
})

export async function enableAlerts() {
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: 'New orders', sound: 'order_alert.wav', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 400, 200, 400, 200, 400] })
    await Notifications.requestPermissionsAsync()
  } catch { /* the app works without alerts */ }
  // Push rings the phone while the app is closed. It needs google-services.json in the build.
  try {
    const { data } = await Notifications.getDevicePushTokenAsync()
    await api.post('/devices', { token: data, platform: 'android' })
    pushToken = data
  } catch { pushToken = null }
}

// Signing out stops this phone ringing for that account.
export async function disableAlerts() {
  if (pushToken) await api.delete('/devices', { data: { token: pushToken } }).catch(() => {})
  pushToken = null
}

// While the app is open it rings by itself, so a muted notification setting does not silence orders.
// In the background, or with "My phone ringtone", the notification channel supplies the sound.
function ring() {
  try {
    Vibration.vibrate([0, 500, 250, 500, 250, 500])
    playTune()
  } catch { /* the notification still shows */ }
}

export function showAlert(entry) {
  // In the background, push already shows this alert.
  if (pushToken && AppState.currentState !== 'active') return
  if (AppState.currentState === 'active') ring()
  Notifications.scheduleNotificationAsync({
    content: { title: entry.title, body: entry.message || '' },
    trigger: { channelId: CHANNEL_ID },
  }).catch(() => {})
}

export default api
