// The sound this phone plays for a new order. 'phone' hands the job to Android's notification sound,
// which the person can change to any ringtone or audio file on their phone.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createAudioPlayer } from 'expo-audio'
import { Linking } from 'react-native'
import app from '../app.json'

const KEY = 'janai_tune'
// Must match ALERT_CHANNEL_ID in backend/realtime/push.js. Android fixes a channel's sound when the app
// first creates it, so changing the default sound needs a new id.
export const CHANNEL_ID = 'janai_orders'

const FILES = {
  classic: require('../assets/order_alert.wav'),
  bell: require('../assets/tunes/bell.wav'),
  melody: require('../assets/tunes/melody.wav'),
  alarm: require('../assets/tunes/alarm.wav'),
}
export const TUNES = [['classic', '🎵 Janai chime'], ['bell', '🔔 Shop bell'], ['melody', '🎶 Melody'], ['alarm', '🚨 Loud alarm'], ['phone', '📱 My phone ringtone']]

let chosen = 'classic'
const players = {}
const loaded = AsyncStorage.getItem(KEY).then((value) => { if (value) chosen = value }).catch(() => {})

export const loadTune = () => loaded.then(() => chosen)
export const currentTune = () => chosen

export function setTune(value) {
  chosen = value
  AsyncStorage.setItem(KEY, value).catch(() => {})
}

export function playTune(value = chosen) {
  if (!FILES[value]) return
  for (const player of Object.values(players)) player.pause()
  players[value] ||= createAudioPlayer(FILES[value])
  players[value].seekTo(0)
  players[value].play()
}

export function openPhoneSounds() {
  Linking.sendIntent('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
    { key: 'android.provider.extra.APP_PACKAGE', value: app.expo.android.package },
    { key: 'android.provider.extra.CHANNEL_ID', value: CHANNEL_ID },
  ]).catch(() => Linking.openSettings())
}
