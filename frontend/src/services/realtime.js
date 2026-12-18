import { io } from 'socket.io-client'
import { liveServerUrl } from './server'

// One live connection per signed-in session (see backend/realtime/socketServer.js). The server only sends
// "something changed" signals and short feed entries; screens re-read their data through the normal API,
// so every permission and privacy rule still applies to what they show.
//   'change'   { topics: ['orders', 'delivery', ...] } — '*' means "anything may have changed"
//   'activity' a feed entry: { id, type, title, message, path, ref, at, alert }
//   'session'  the account's access changed; re-read it
//   'status'   'off' | 'connecting' | 'live' | 'offline'
const handlers = new Map()
let socket = null
let token = null
let status = 'off'

function emit(event, payload) {
  for (const handler of handlers.get(event) || []) {
    try { handler(payload) } catch (error) { console.error(error) }
  }
}

function setStatus(next) {
  if (status === next) return
  status = next
  emit('status', next)
}

const everything = () => ({ topics: ['*'], at: new Date().toISOString() })

export function onLive(event, handler) {
  if (!handlers.has(event)) handlers.set(event, new Set())
  handlers.get(event).add(handler)
  return () => handlers.get(event)?.delete(handler)
}

export const liveStatus = () => status

export function startLive(nextToken) {
  stopLive()
  if (!nextToken) return
  token = nextToken
  let connectedBefore = false
  setStatus('connecting')
  socket = io(liveServerUrl(), { auth: { token }, reconnectionDelay: 1000, reconnectionDelayMax: 15000 })
  socket.on('connect', () => {
    setStatus('live')
    // Back after a dropped connection: refresh whatever is on screen, in case something was missed.
    if (connectedBefore) emit('change', everything())
    connectedBefore = true
  })
  socket.on('disconnect', () => setStatus('offline'))
  socket.on('connect_error', () => setStatus('offline'))
  socket.on('change', (payload) => emit('change', payload))
  socket.on('activity', (payload) => emit('activity', payload))
  socket.on('session:changed', () => emit('session'))
}

export function stopLive() {
  if (socket) {
    socket.removeAllListeners()
    socket.disconnect()
    socket = null
  }
  token = null
  setStatus('off')
}

// The staff app calls this when it returns to the foreground: phones often drop connections while asleep.
export function resumeLive() {
  if (!socket) return
  if (!socket.connected) socket.connect()
  emit('change', everything())
}
