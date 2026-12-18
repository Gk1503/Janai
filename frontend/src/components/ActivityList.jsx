import { Bell, Boxes, CalendarDays, ChevronRight, MessageSquare, ShoppingBag, Truck, UserPlus, XCircle } from 'lucide-react'

function iconFor(entry) {
  if (/cancel/.test(entry.type)) return XCircle
  if (entry.type.startsWith('delivery') || ['order.out_for_delivery', 'order.delivered', 'order.preparing'].includes(entry.type)) return Truck
  if (entry.type.startsWith('preorder')) return CalendarDays
  if (entry.type.startsWith('bulk')) return Boxes
  if (entry.type.startsWith('contact')) return MessageSquare
  if (entry.type.startsWith('customer')) return UserPlus
  if (entry.ref?.kind === 'order') return ShoppingBag
  return Bell
}

function timeAgo(iso, now = Date.now()) {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const seconds = Math.max(0, Math.round((now - then) / 1000))
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  if (hours < 48) return 'yesterday'
  return new Date(then).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

// One row per feed entry; rows with somewhere to go are buttons.
export default function ActivityList({ items, unreadAfter = null, onOpen }) {
  return <ul className="activity-list">
    {items.map((entry) => {
      const Icon = iconFor(entry)
      const unread = Boolean(unreadAfter) && entry.at > unreadAfter
      const body = <>
        <span className={`activity-icon activity-icon-${entry.ref?.kind || 'other'}`}><Icon size={18} /></span>
        <span className="activity-text">
          <strong>{entry.title}</strong>
          {entry.message && <span>{entry.message}</span>}
          <small>{timeAgo(entry.at)}</small>
        </span>
        {entry.path && <ChevronRight size={16} className="activity-go" />}
      </>
      return <li key={entry.id || `${entry.type}|${entry.at}`} className={unread ? 'is-unread' : undefined}>
        {entry.path
          ? <button type="button" className="activity-item" onClick={() => onOpen(entry)}>{body}</button>
          : <div className="activity-item">{body}</div>}
      </li>
    })}
  </ul>
}
