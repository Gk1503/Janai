import { createContext, useContext, useEffect, useEffectEvent, useState } from 'react'
import api, { TOKEN_KEY } from '../services/api'
import { liveStatus, onLive, startLive, stopLive } from '../services/realtime'
import { hasPanelAccess } from '../utils/permissions'
import { playAlertTone } from '../utils/alertTone'
import { useAuth, useToast } from './AppContexts'

const LiveContext = createContext(null)
const FEED_LIMIT = 200
const PAGE_SIZE = 30
const seenKey = (userId) => `janai_activity_seen_${userId}`

function readSeen(userId) {
  try { return localStorage.getItem(seenKey(userId)) } catch { return null }
}
function writeSeen(userId, value) {
  try { localStorage.setItem(seenKey(userId), value) } catch { /* unread counts reset on reload instead */ }
}

const entryKey = (entry) => entry.id || `${entry.type}|${entry.at}`
// Newest first, each entry once: a live entry can arrive while the same page is still loading.
function mergeFeed(...lists) {
  const byKey = new Map()
  for (const entry of lists.flat()) if (!byKey.has(entryKey(entry))) byKey.set(entryKey(entry), entry)
  return [...byKey.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, FEED_LIMIT)
}

// The website's admin panel: a toast and a chime. The staff app passes its own (phone notifications).
function webAlert(entry, { toast }) {
  toast(entry.message ? `${entry.title} · ${entry.message}` : entry.title)
  playAlertTone()
}

const EMPTY_FEED = { owner: null, items: [], hasMore: false, loaded: false }

// Keeps the live connection for the signed-in account, and for the owner and staff the activity feed:
// recent history from GET /api/activity plus every entry the server pushes while the app is open.
export function LiveProvider({ children, onAlert = webAlert }) {
  const { user, refreshUser } = useAuth()
  const toast = useToast()
  const panel = hasPanelAccess(user)
  const userId = user?._id || null
  const [status, setStatus] = useState(liveStatus)
  const [feed, setFeed] = useState(EMPTY_FEED)
  const [seen, setSeen] = useState({ owner: null, at: null })

  // The server decides what a connection may hear when it connects, so a change of account or of its
  // access opens a fresh connection.
  const sessionKey = user ? [user._id, user.role, user.isActive, user.mustChangePassword, ...(user.permissions || [])].join('|') : ''
  useEffect(() => {
    if (!sessionKey) return undefined
    startLive(localStorage.getItem(TOKEN_KEY))
    return () => stopLive()
  }, [sessionKey])

  useEffect(() => onLive('status', setStatus), [])

  const onSessionChanged = useEffectEvent(() => { refreshUser().catch(() => {}) })
  useEffect(() => onLive('session', () => onSessionChanged()), [])

  useEffect(() => {
    if (!panel || !userId) return undefined
    let cancelled = false
    api.get('/activity', { params: { limit: PAGE_SIZE } }).then(({ data }) => {
      if (cancelled) return
      // First time on this phone or browser: start counting unread from now, not from 30 old entries.
      if (!readSeen(userId)) writeSeen(userId, data.activities[0]?.at || new Date().toISOString())
      setFeed((current) => ({ owner: userId, items: mergeFeed(current.owner === userId ? current.items : [], data.activities), hasMore: data.hasMore, loaded: true }))
    }).catch(() => {
      if (!cancelled) setFeed((current) => ({ ...(current.owner === userId ? current : EMPTY_FEED), owner: userId, loaded: true }))
    })
    return () => { cancelled = true }
  }, [panel, userId])

  const onActivity = useEffectEvent((entry) => {
    if (!panel || !entry?.title) return
    setFeed((current) => {
      const base = current.owner === userId ? current : { ...EMPTY_FEED, owner: userId }
      return { ...base, items: mergeFeed([entry], base.items) }
    })
    if (entry.alert) onAlert(entry, { toast })
  })
  useEffect(() => onLive('activity', (entry) => onActivity(entry)), [])

  const mine = feed.owner === userId && Boolean(userId)
  const items = mine ? feed.items : []
  const seenAt = seen.owner === userId ? seen.at : (userId ? readSeen(userId) : null)
  const unread = seenAt ? items.filter((item) => item.at > seenAt).length : 0

  function markRead() {
    const newest = items[0]?.at
    if (!userId || !newest || (seenAt && newest <= seenAt)) return
    writeSeen(userId, newest)
    setSeen({ owner: userId, at: newest })
  }

  async function loadMore() {
    const oldest = items.at(-1)
    if (!oldest?.id) return
    const { data } = await api.get('/activity', { params: { limit: PAGE_SIZE, before: oldest.id } })
    setFeed((current) => (current.owner === userId ? { ...current, items: mergeFeed(current.items, data.activities), hasMore: data.hasMore } : current))
  }

  const value = { enabled: panel, status, activities: items, loaded: mine && feed.loaded, hasMore: mine && feed.hasMore, unread, seenAt, markRead, loadMore }
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>
}

const OFF = { enabled: false, status: 'off', activities: [], loaded: false, hasMore: false, unread: 0, seenAt: null, markRead() {}, async loadMore() {} }
export const useLive = () => useContext(LiveContext) || OFF
