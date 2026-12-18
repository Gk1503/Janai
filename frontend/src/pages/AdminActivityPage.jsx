import { useEffect, useEffectEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell } from 'lucide-react'
import ActivityList from '../components/ActivityList'
import { EmptyState, Loader } from '../components/UI'
import { useAuth, useToast } from '../context/AppContexts'
import { useLive } from '../context/LiveContext'
import { getApiError } from '../services/api'
import { isDeliveryOnlyStaff } from '../utils/permissions'

const LIVE_LABELS = { live: 'Live', connecting: 'Connecting…', offline: 'Offline — reconnecting', off: 'Offline' }

export function LiveBadge({ status }) {
  return <span className={`live-badge live-badge-${status}`}><i aria-hidden="true" />{LIVE_LABELS[status] || 'Offline'}</span>
}

// Everything happening in the shop as it happens: new orders, status changes, deliveries, bulk requests,
// contact messages and sign-ups, filtered on the server to what this account may see.
export default function AdminActivityPage() {
  const { activities, loaded, hasMore, loadMore, markRead, seenAt, status } = useLive()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  // Highlights what was new when the page opened, even though everything is marked read at once.
  const [highlightAfter] = useState(seenAt)
  const markSeen = useEffectEvent(() => markRead())
  useEffect(() => { markSeen() }, [activities])

  function open(entry) {
    // Delivery-only staff work from their own delivery screen, not the admin pages.
    navigate(isDeliveryOnlyStaff(user) && entry.ref?.kind === 'order' ? '/delivery' : entry.path)
  }

  async function older() {
    setBusy(true)
    try { await loadMore() } catch (error) { toast(getApiError(error), 'error') } finally { setBusy(false) }
  }

  return <section className="adm-panel activity-page">
    <div className="activity-page-head">
      <div>
        <h2>Live activity</h2>
        <p className="adm-muted">New orders, deliveries and customer requests appear here the moment they happen.</p>
      </div>
      <LiveBadge status={status} />
    </div>
    {!loaded ? <Loader label="Loading activity" /> : !activities.length
      ? <EmptyState icon={Bell} title="Nothing yet" message="When customers order, or staff update orders and deliveries, it shows up here instantly." />
      : <ActivityList items={activities} unreadAfter={highlightAfter} onOpen={open} />}
    {loaded && hasMore && <button type="button" className="button button-outline activity-more" disabled={busy} onClick={older}>{busy ? 'Loading…' : 'Show older activity'}</button>}
  </section>
}
