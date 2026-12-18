import { hasPin, mapsPinHref } from '../utils/location'
import { useEffect, useRef, useState } from 'react'
import { NavLink, useParams } from 'react-router-dom'
import { CalendarDays, Clock, CreditCard, Eye, IndianRupee, Mail, MapPin, Phone, ReceiptText, Search, ShoppingBag, StickyNote, Truck, User } from 'lucide-react'
import api, { getApiError } from '../services/api'
import { useLiveRefresh } from '../hooks/useLiveRefresh'
import { useAuth, useToast } from '../context/AppContexts'
import { DELIVERY_TRANSITIONS, orderActions } from '../utils/permissions'
import { EmptyState, formatPrice, Loader, Modal, ProductImage } from '../components/UI'

const PAGE_SIZE = 10

// Backend Order.orderStatus values (models/Order.js) with admin-facing labels.
const ORDER_STATUSES = [
  { value: 'placed', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'out_for_delivery', label: 'Out for delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
]
const statusLabel = (value) => ORDER_STATUSES.find((item) => item.value === value)?.label || String(value || '').replaceAll('_', ' ')
// The next step in the normal flow: Pending → Confirmed → Preparing → Out for delivery → Delivered.
const NEXT_STEP = {
  placed: { value: 'confirmed', label: 'Confirm' },
  confirmed: { value: 'preparing', label: 'Start preparing' },
  preparing: { value: 'out_for_delivery', label: 'Send out' },
  out_for_delivery: { value: 'delivered', label: 'Mark delivered' },
}
const ACTIVE_STATUSES = ['placed', 'confirmed', 'preparing', 'out_for_delivery']
// Backend BulkOrder.status values (models/BulkOrder.js).
const BULK_STATUSES = ['Pending', 'Reviewing', 'Quoted', 'Approved', 'Processing', 'Completed', 'Rejected', 'Cancelled']
// Mirrors BULK_TRANSITIONS in utils/bulkOrderWorkflow.js, which the backend enforces. Cancelled is customer-only.
const BULK_NEXT = { Pending: ['Reviewing', 'Rejected'], Reviewing: ['Rejected'], Quoted: ['Reviewing', 'Approved', 'Rejected'], Approved: ['Processing', 'Rejected'], Processing: ['Completed'] }
const BULK_QUOTABLE = ['Pending', 'Reviewing', 'Quoted']
const PAYMENT_METHODS = { cod: 'Cash on Delivery', online: 'Online payment' }

// Status tabs inside All Orders. "Processing" groups the backend's confirmed and preparing statuses.
const ORDER_TABS = [
  { key: 'all', label: 'All', statuses: null },
  { key: 'pending', label: 'Pending', statuses: ['placed'] },
  { key: 'processing', label: 'Processing', statuses: ['confirmed', 'preparing'] },
  { key: 'out-for-delivery', label: 'Out for Delivery', statuses: ['out_for_delivery'] },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
]
const ORDER_COLUMNS = ['id', 'customer', 'date', 'items', 'total', 'paymentMethod', 'paymentStatus', 'status', 'actions']
// Allowed admin transitions; mirrors nextStatuses in controllers/orderController.js, which enforces them.
const NEXT_STATUSES = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'cancelled'],
}
const PREORDER_VIEWS = {
  all: { title: 'All Pre Orders', description: 'Every pre-order scheduled by customers.', statusFilter: true, columns: ['id', 'customer', 'products', 'total', 'deliveryDate', 'timeSlot', 'status', 'actions'] },
  scheduled: { title: 'Scheduled', description: 'Active pre-orders with a delivery date from today onwards, soonest first.', upcoming: true, columns: ['id', 'customer', 'products', 'total', 'deliveryDate', 'timeSlot', 'status', 'actions'] },
}
const BULK_TABS = [{ key: 'all', label: 'All', to: '/admin/bulk-orders' }, { key: 'requests', label: 'Requests', to: '/admin/bulk-orders/requests' }]
const BULK_VIEWS = {
  all: { title: 'All Bulk Orders', description: 'Every bulk order request received.', statusFilter: true },
  requests: { title: 'Requests', description: 'Requests awaiting a quotation or a decision (Pending, Reviewing or Quoted).', statuses: ['Pending', 'Reviewing', 'Quoted'] },
}

const ORDER_DATE_FILTERS = [{ value: 'all', label: 'Any order date' }, { value: 'today', label: 'Ordered today' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }]
export const DELIVERY_DATE_FILTERS = [{ value: 'all', label: 'Any delivery date' }, { value: 'today', label: 'Delivery today' }, { value: 'tomorrow', label: 'Delivery tomorrow' }, { value: 'next7', label: 'Next 7 days' }, { value: 'past', label: 'Past deliveries' }]

export const shortId = (id) => `#${String(id).slice(-8).toUpperCase()}`
const dayStart = (offset = 0) => { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() + offset); return date }
export const formatDate = (value) => (value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
export const formatDateTime = (value) => (value ? new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—')
export const customerName = (order) => (order.user ? `${order.user.firstName || ''} ${order.user.lastName || ''}`.trim() : '') || order.deliveryAddress?.recipient || 'Customer'
export const customerPhone = (order) => order.user?.phone || order.deliveryAddress?.phone || '—'
const itemsSubtotal = (order) => (order.items || []).reduce((sum, item) => sum + item.price * item.quantity, 0)

export function matchesDate(value, filter) {
  if (filter === 'all') return true
  const time = new Date(value).getTime()
  if (filter === 'today') return time >= dayStart().getTime() && time < dayStart(1).getTime()
  if (filter === 'tomorrow') return time >= dayStart(1).getTime() && time < dayStart(2).getTime()
  if (filter === 'next7') return time >= dayStart().getTime() && time < dayStart(8).getTime()
  if (filter === 'past') return time < dayStart().getTime()
  return time >= dayStart(-(Number(filter) - 1)).getTime()
}

export function matchesSearch(fields, query) {
  const needle = query.trim().toLowerCase()
  return !needle || fields.some((field) => String(field || '').toLowerCase().includes(needle))
}

export function OrderStatusBadge({ status }) {
  return <span className={`status-pill status-${String(status).toLowerCase()}`}>{statusLabel(status)}</span>
}

function PaymentStatusBadge({ status }) {
  return <span className={`status-pill status-payment-${status}`}>{status || 'pending'}</span>
}

export function Pagination({ page, pages, onChange, label }) {
  if (pages <= 1) return null
  return <nav className="adm-pagination" aria-label={label}>
    <button type="button" disabled={page === 1} onClick={() => onChange(page - 1)}>Previous</button>
    {Array.from({ length: pages }, (_, index) => index + 1).map((number) => <button type="button" key={number} className={number === page ? 'active' : ''} onClick={() => onChange(number)}>{number}</button>)}
    <button type="button" disabled={page === pages} onClick={() => onChange(page + 1)}>Next</button>
  </nav>
}

// Horizontal filter tabs; each is a real route so /admin/orders/pending etc. keep working.
function StatusTabs({ tabs, active, label }) {
  return <nav className="adm-status-tabs" aria-label={label}>
    {tabs.map((tab) => <NavLink key={tab.key} to={tab.to} end className={`adm-status-tab${tab.key === active ? ' active' : ''}`}>{tab.label}{tab.count !== undefined && <span>{tab.count}</span>}</NavLink>)}
  </nav>
}

export function SummaryCards({ cards }) {
  return <div className="adm-order-stats">{cards.map(({ icon: Icon, label, value }) => <article className="adm-order-stat" key={label}><span className="adm-order-stat-icon"><Icon size={18} /></span><small>{label}</small><strong>{value}</strong></article>)}</div>
}

// Search box + selects, matching the Products toolbar.
export function Toolbar({ searchInput, onSearch, placeholder, children, filtersActive, onReset }) {
  return <section className="adm-panel adm-toolbar-panel">
    <div className="adm-toolbar">
      <label className="shop-search"><Search size={16} /><input type="search" value={searchInput} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} aria-label={placeholder} /></label>
      {children}
      {filtersActive && <button type="button" className="filter-reset" onClick={onReset}>Clear filters</button>}
    </div>
  </section>
}

export function useDebouncedSearch() {
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const timer = useRef(null)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  function onSearch(value) {
    setSearchInput(value)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setSearch(value), 250)
  }
  function reset() { window.clearTimeout(timer.current); setSearchInput(''); setSearch('') }
  return { searchInput, search, onSearch, reset }
}

// One product per line with its quantity, e.g. Tomatoes · 2 kg.
function ProductLines({ lines }) {
  return <span className="adm-product-lines">{lines.map((line, index) => <span key={`${line.name}-${index}`}>{line.name} <small>· {line.quantity} {line.unit}</small></span>)}</span>
}

function OrderCell({ column, order, onView, onAdvance, busyId, canUpdate = false }) {
  const items = order.items || []
  switch (column) {
    case 'id': return <button type="button" className="adm-link-button" onClick={() => onView(order)}>{shortId(order._id)}</button>
    case 'customer': return <span className="adm-cell-stack"><strong>{customerName(order)}</strong><small>{customerPhone(order)}</small></span>
    case 'date': return formatDate(order.createdAt)
    case 'deliveryDate': return formatDate(order.deliveryDate)
    case 'items': return `${items.length} ${items.length === 1 ? 'item' : 'items'}`
    case 'products': return <ProductLines lines={items} />
    case 'total': return <strong>{formatPrice(order.totalAmount)}</strong>
    case 'payment': return <span className="adm-cell-stack"><span>{PAYMENT_METHODS[order.paymentMethod] || order.paymentMethod}</span><PaymentStatusBadge status={order.paymentStatus} /></span>
    case 'paymentMethod': return PAYMENT_METHODS[order.paymentMethod] || order.paymentMethod
    case 'paymentStatus': return <PaymentStatusBadge status={order.paymentStatus} />
    case 'timeSlot': return order.preferredTimeSlot || 'Any time'
    case 'cancelInfo': return <span className="adm-cell-stack"><span>Last updated {formatDateTime(order.updatedAt)}</span><small>{order.orderType === 'preorder' ? 'Pre-order' : 'Order'} · payment {order.paymentStatus || 'pending'}</small></span>
    case 'status': return <OrderStatusBadge status={order.orderStatus} />
    case 'actions': {
      const next = NEXT_STEP[order.orderStatus]
      return <span className="adm-row-actions"><button type="button" className="table-action" onClick={() => onView(order)}><Eye size={14} />View</button>{onAdvance && canUpdate && next && <button type="button" className="table-action is-primary" disabled={busyId === order._id} onClick={() => onAdvance(order, next.value)}>{next.label}</button>}</span>
    }
    default: return null
  }
}

const COLUMN_LABELS = { id: 'Order ID', customer: 'Customer', date: 'Order date', deliveryDate: 'Delivery date', items: 'Items', products: 'Products & quantity', total: 'Total', payment: 'Payment', paymentMethod: 'Payment method', paymentStatus: 'Payment status', timeSlot: 'Preferred time', cancelInfo: 'Cancellation', status: 'Status', actions: 'Actions' }

// Reusable order table; on phones each row becomes a labelled card (see .adm-responsive-table).
export function OrderTable({ orders, columns, onView, onAdvance, busyId }) {
  const { can } = useAuth()
  return <div className="admin-table-wrap">
    <table className="admin-table adm-responsive-table">
      <thead><tr>{columns.map((column) => <th key={column}>{COLUMN_LABELS[column]}</th>)}</tr></thead>
      <tbody>{orders.map((order) => <tr key={order._id}>{columns.map((column) => <td key={column} data-label={COLUMN_LABELS[column]} className={`adm-col-${column}`}><OrderCell column={column} order={order} onView={onView} onAdvance={onAdvance} busyId={busyId} canUpdate={orderActions(can, order).canUpdate} /></td>)}</tr>)}</tbody>
    </table>
  </div>
}

const ACTOR_ROLES = { owner: 'Owner', staff: 'Staff', customer: 'Customer' }

// Server-recorded status changes. The backend only sends this to users allowed to see it; when the
// field is absent nothing is rendered.
function StatusHistory({ history, labelFor }) {
  if (!Array.isArray(history)) return null
  return <section className="adm-detail-section">
    <h3 className="adm-modal-section-title"><Clock size={14} />Status history</h3>
    {history.length === 0 ? <p className="adm-muted">No status changes have been recorded for this order yet.</p> : <ul className="adm-order-items adm-bulk-items">
      {[...history].reverse().map((entry, index) => <li key={`${entry.at}-${index}`}>
        <span className="adm-cell-stack">
          <strong>{labelFor(entry.fromStatus)} → {labelFor(entry.toStatus)}</strong>
          <small>{entry.actor?.name || entry.actor?.loginId || 'Unknown'}{entry.actor?.loginId && entry.actor?.name ? ` (${entry.actor.loginId})` : ''} · {ACTOR_ROLES[entry.actor?.role] || 'User'}</small>
        </span>
        <small>{formatDateTime(entry.at)}</small>
      </li>)}
    </ul>}
  </section>
}

function DetailRow({ label, children }) {
  if (children === undefined || children === null || children === '') return null
  return <div className="adm-detail-row"><dt>{label}</dt><dd>{children}</dd></div>
}

export function OrderDetailsModal({ order, onClose, onStatusChange, busy, readOnly = false }) {
  const [status, setStatus] = useState(order.orderStatus)
  const { can } = useAuth()
  const actions = orderActions(can, order)
  // A viewer who only holds delivery:update (not the order type's broader update permission) may only
  // apply the single next delivery-stage step — never jump ahead, back, or cancel from here.
  const deliveryOnly = !can((order.orderType === 'preorder' ? 'preorders:update' : order.orderType === 'bulk' ? 'bulk:update' : 'orders:update_status')) && Boolean(DELIVERY_TRANSITIONS[order.orderStatus]) && can('delivery:update')
  // Only the next steps this user is allowed to apply; "Cancelled" needs the cancel permission for this order type.
  const nextOptions = deliveryOnly ? [DELIVERY_TRANSITIONS[order.orderStatus]] : (NEXT_STATUSES[order.orderStatus] || []).filter((value) => value !== 'cancelled' || actions.canCancel)
  const [confirmCancel, setConfirmCancel] = useState(false)
  useEffect(() => { setStatus(order.orderStatus) }, [order.orderStatus])
  const address = order.deliveryAddress || {}
  const subtotal = itemsSubtotal(order)
  const deliveryCharge = Math.max(0, Number(order.totalAmount) - subtotal)
  const offerDiscount = Math.round((order.items || []).reduce((sum, item) => sum + (item.discountTotal || 0), 0) * 100) / 100
  const isPreorder = order.orderType === 'preorder'
  function save() {
    if (status === order.orderStatus) return
    if (status === 'cancelled') { setConfirmCancel(true); return }
    onStatusChange(order, status)
  }

  return <Modal title={`${isPreorder ? 'Pre-order' : 'Order'} ${shortId(order._id)}`} onClose={onClose} wide>
    <section className="adm-detail-section">
      <h3 className="adm-modal-section-title"><ReceiptText size={14} />{isPreorder ? 'Pre-order information' : 'Order information'}</h3>
      <dl className="adm-detail-grid">
        <DetailRow label="Order ID">{String(order._id).toUpperCase()}</DetailRow>
        <DetailRow label="Order date">{formatDateTime(order.createdAt)}</DetailRow>
        <DetailRow label="Status"><OrderStatusBadge status={order.orderStatus} /></DetailRow>
        <DetailRow label="Delivery date">{formatDate(order.deliveryDate)}</DetailRow>
        <DetailRow label="Preferred time">{order.preferredTimeSlot || 'Any time'}</DetailRow>
        <DetailRow label="Last updated">{formatDateTime(order.updatedAt)}</DetailRow>
        {order.assignedDeliveryStaff && <DetailRow label="Assigned to">{`${order.assignedDeliveryStaff.firstName || ''} ${order.assignedDeliveryStaff.lastName || ''}`.trim() || order.assignedDeliveryStaff.adminId}</DetailRow>}
      </dl>
    </section>

    <div className="adm-detail-columns">
      <section className="adm-detail-section">
        <h3 className="adm-modal-section-title"><User size={14} />Customer</h3>
        {order.user ? <dl className="adm-detail-list">
          <DetailRow label="Name">{customerName(order)}</DetailRow>
          <DetailRow label="Phone">{order.user.phone}</DetailRow>
          <DetailRow label="Email">{order.user.email}</DetailRow>
        </dl> : <p className="adm-muted">This customer account no longer exists.</p>}
      </section>
      <section className="adm-detail-section">
        <h3 className="adm-modal-section-title"><MapPin size={14} />Delivery address</h3>
        <dl className="adm-detail-list">
          <DetailRow label="Full name">{address.recipient}</DetailRow>
          <DetailRow label="Mobile">{address.phone}</DetailRow>
          <DetailRow label="House / Flat">{address.house}</DetailRow>
          <DetailRow label="Street / Area">{address.street}</DetailRow>
          <DetailRow label="Landmark">{address.landmark}</DetailRow>
          {hasPin(address.location) && <DetailRow label="Map pin"><a href={mapsPinHref(address.location)} target="_blank" rel="noreferrer">Open in Maps</a></DetailRow>}
          <DetailRow label="City / State">{[address.city, address.state].filter(Boolean).join(', ')}</DetailRow>
          <DetailRow label="Pincode">{address.postalCode}</DetailRow>
        </dl>
      </section>
    </div>

    {order.deliveryInstructions && <p className="adm-note"><StickyNote size={15} /><span><strong>Delivery instructions:</strong> {order.deliveryInstructions}</span></p>}

    <section className="adm-detail-section">
      <h3 className="adm-modal-section-title">Items ({order.items?.length || 0})</h3>
      <ul className="adm-order-items">{(order.items || []).map((item, index) => <li key={`${item.name}-${index}`}>
        <ProductImage product={item} alt={item.name} />
        <span className="adm-cell-stack"><strong>{item.name}</strong><small>{item.quantity} {item.unit} × {formatPrice(item.price)} / {item.unit}{item.originalPrice > item.price && ` (list price ${formatPrice(item.originalPrice)})`}</small>{item.promotion?.title && <small>Offer: {item.promotion.title}</small>}</span>
        <strong>{formatPrice(item.price * item.quantity)}</strong>
      </li>)}</ul>
    </section>

    <div className="adm-detail-columns">
      <section className="adm-detail-section">
        <h3 className="adm-modal-section-title"><CreditCard size={14} />Payment</h3>
        <dl className="adm-detail-list">
          <DetailRow label="Method">{PAYMENT_METHODS[order.paymentMethod] || order.paymentMethod}</DetailRow>
          <DetailRow label="Status"><PaymentStatusBadge status={order.paymentStatus} /></DetailRow>
        </dl>
      </section>
      <section className="adm-detail-section">
        <h3 className="adm-modal-section-title">Summary</h3>
        <dl className="adm-detail-list adm-summary-list">
          {offerDiscount > 0 && <DetailRow label="Original subtotal">{formatPrice(subtotal + offerDiscount)}</DetailRow>}
          {offerDiscount > 0 && <DetailRow label="Offer discount">-{formatPrice(offerDiscount)}</DetailRow>}
          <DetailRow label={offerDiscount > 0 ? 'Payable subtotal' : 'Subtotal'}>{formatPrice(subtotal)}</DetailRow>
          <DetailRow label="Delivery charge">{deliveryCharge ? formatPrice(deliveryCharge) : 'Free'}</DetailRow>
          <div className="adm-detail-row adm-detail-total"><dt>Final total</dt><dd>{formatPrice(order.totalAmount)}</dd></div>
        </dl>
      </section>
    </div>

    <StatusHistory history={order.statusHistory} labelFor={statusLabel} />

    {!readOnly && actions.canUpdate && nextOptions.length > 0 && <section className="adm-detail-section adm-status-editor">
      <h3 className="adm-modal-section-title">Update status</h3>
      <div className="adm-status-row">
        <label className="sort-select"><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Order status">{[order.orderStatus, ...nextOptions].map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}</select></label>
        <button type="button" className="button button-primary" disabled={busy || status === order.orderStatus} onClick={save}>{busy ? 'Saving…' : 'Save status'}</button>
      </div>
      {confirmCancel && <div className="adm-confirm-box" role="alert">
        <p>Cancel order <strong>{shortId(order._id)}</strong>? The customer will see it as cancelled.</p>
        <div className="adm-modal-foot"><button type="button" className="button button-outline" onClick={() => { setConfirmCancel(false); setStatus(order.orderStatus) }}>Keep order</button><button type="button" className="button button-danger" disabled={busy} onClick={() => { setConfirmCancel(false); onStatusChange(order, 'cancelled') }}>Cancel order</button></div>
      </div>}
    </section>}
  </Modal>
}

// Shared page for Orders and Pre Orders: both live in the Order collection, separated by orderType.
function OrderListPage({ kind, view }) {
  const toast = useToast()
  const isOrders = kind === 'order'
  const tab = ORDER_TABS.find((item) => item.key === view) || ORDER_TABS[0]
  const config = isOrders ? { title: 'All Orders', description: 'Every customer order placed on Janai.', columns: ORDER_COLUMNS } : PREORDER_VIEWS[view]
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const { searchInput, search, onSearch, reset } = useDebouncedSearch()
  const [status, setStatus] = useState('All')
  const [dateFilter, setDateFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState(null)
  const [busyId, setBusyId] = useState(null)

  // quiet: a live refresh (another device changed something) keeps the list on screen, with no spinner
  // and no error banner if it fails; the next change or a manual reload tries again.
  async function load({ quiet = false } = {}) {
    if (!quiet) setLoading(true)
    try {
      const { data } = kind === 'preorder' ? await api.get('/admin/preorders') : await api.get('/admin/orders', { params: { type: 'normal' } })
      setOrders(data.orders)
      setError('')
    } catch (requestError) {
      if (!quiet) setError(getApiError(requestError))
    } finally {
      if (!quiet) setLoading(false)
    }
  }
  useEffect(() => { load() }, [])
  useLiveRefresh(['orders'], () => load({ quiet: true }))
  useEffect(() => { setPage(1) }, [search, status, dateFilter])

  async function updateStatus(order, orderStatus) {
    setBusyId(order._id)
    try {
      const { data } = await api.patch(`/admin/orders/${order._id}/status`, { orderStatus })
      setOrders((current) => current.map((item) => item._id === order._id ? { ...item, orderStatus: data.order.orderStatus, updatedAt: data.order.updatedAt, statusHistory: data.order.statusHistory } : item))
      toast(`${shortId(order._id)} marked as ${statusLabel(orderStatus).toLowerCase()}.`)
    } catch (requestError) {
      toast(getApiError(requestError), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const today = dayStart().getTime()
  const dateField = kind === 'preorder' ? 'deliveryDate' : 'createdAt'
  let rows = orders
    .filter((order) => !isOrders || !tab.statuses || tab.statuses.includes(order.orderStatus))
    .filter((order) => !config.upcoming || (ACTIVE_STATUSES.includes(order.orderStatus) && new Date(order.deliveryDate).getTime() >= today))
    .filter((order) => status === 'All' || order.orderStatus === status)
    .filter((order) => matchesDate(order[dateField], dateFilter))
    .filter((order) => matchesSearch([order._id, shortId(order._id), customerName(order), customerPhone(order), order.user?.email, order.deliveryAddress?.recipient, ...(order.items || []).map((item) => item.name)], search))
  if (config.upcoming) rows = [...rows].sort((a, b) => new Date(a.deliveryDate) - new Date(b.deliveryDate))
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const filtersActive = Boolean(search.trim()) || status !== 'All' || dateFilter !== 'all'
  const selected = orders.find((order) => order._id === selectedId)
  const noun = kind === 'preorder' ? 'pre-orders' : 'orders'
  const countFor = (statuses) => orders.filter((order) => !statuses || statuses.includes(order.orderStatus)).length
  const orderTabs = ORDER_TABS.map((item) => ({ key: item.key, label: item.label, to: item.key === 'all' ? '/admin/orders' : `/admin/orders/${item.key}`, count: loading || error ? undefined : countFor(item.statuses) }))
  const preorderTabs = [{ key: 'all', label: 'All', to: '/admin/pre-orders' }, { key: 'scheduled', label: 'Scheduled', to: '/admin/pre-orders/scheduled' }]
  const summary = [
    { icon: ShoppingBag, label: 'Total orders', value: orders.length },
    { icon: Clock, label: 'Pending', value: countFor(['placed']) },
    { icon: Truck, label: 'In progress', value: countFor(['confirmed', 'preparing', 'out_for_delivery']) },
    { icon: IndianRupee, label: 'Delivered revenue', value: formatPrice(orders.filter((order) => order.orderStatus === 'delivered').reduce((sum, order) => sum + order.totalAmount, 0)) },
  ]

  return <div className="adm-products-page adm-orders-page">
    <div className="adm-page-head">
      <div><h1>{config.title}</h1><p>{config.description}</p></div>
      {!loading && !error && <span className="adm-count-chip"><strong>{rows.length}</strong> {rows.length === 1 ? noun.slice(0, -1) : noun}</span>}
    </div>

    {isOrders && !loading && !error && <SummaryCards cards={summary} />}
    <StatusTabs tabs={isOrders ? orderTabs : preorderTabs} active={isOrders ? tab.key : view} label={isOrders ? 'Order status' : 'Pre-order views'} />

    <Toolbar searchInput={searchInput} onSearch={onSearch} placeholder={`Search ${noun} by ID, customer, phone or product…`} filtersActive={filtersActive} onReset={() => { reset(); setStatus('All'); setDateFilter('all') }}>
      {!isOrders && config.statusFilter && <label className="sort-select"><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status"><option value="All">All statuses</option>{ORDER_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>}
      <label className="sort-select"><select value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} aria-label="Filter by date">{(kind === 'preorder' ? DELIVERY_DATE_FILTERS : ORDER_DATE_FILTERS).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
    </Toolbar>

    <section className="adm-panel">
      {loading ? <Loader label={`Loading ${noun}`} /> : error ? (
        <div className="inline-error">{error}<button className="text-link" onClick={load}>Retry</button></div>
      ) : !rows.length ? (
        filtersActive ? <EmptyState title={`No ${noun} found`} message="Try changing your search or filters." /> : <EmptyState icon={kind === 'preorder' ? CalendarDays : Clock} title={isOrders ? (tab.key === 'all' ? 'No orders yet' : `No ${tab.label.toLowerCase()} orders`) : `No ${config.title.toLowerCase()} yet`} message={`${kind === 'preorder' ? 'Pre-orders' : 'Orders'} in this list will appear here as customers place them.`} />
      ) : <>
        <OrderTable orders={visible} columns={config.columns} onView={(order) => setSelectedId(order._id)} onAdvance={updateStatus} busyId={busyId} />
        <Pagination page={page} pages={pages} onChange={setPage} label={`${config.title} pages`} />
      </>}
    </section>

    {selected && <OrderDetailsModal order={selected} busy={busyId === selected._id} onClose={() => setSelectedId(null)} onStatusChange={updateStatus} />}
  </div>
}

export function AdminOrdersPage() {
  const { view = 'all' } = useParams()
  return <OrderListPage kind="order" view={view} />
}
export function AdminPreOrdersPage({ view = 'all' }) { return <OrderListPage kind="preorder" view={view} /> }

function BulkRequestModal({ request, onClose, onStatusChange, onQuote, busy }) {
  const { can } = useAuth()
  const nextStatuses = BULK_NEXT[request.status] || []
  const [status, setStatus] = useState(nextStatuses[0] || '')
  const [message, setMessage] = useState('')
  const [prices, setPrices] = useState(() => request.products.map((_, index) => request.quotation?.items?.[index]?.unitPrice ?? ''))
  const [delivery, setDelivery] = useState(request.quotation?.deliveryCharge ?? '')
  const [validUntil, setValidUntil] = useState(request.quotation?.validUntil ? String(request.quotation.validUntil).slice(0, 10) : '')
  const [quoteMessage, setQuoteMessage] = useState(request.quotation?.message || '')
  useEffect(() => { setStatus((BULK_NEXT[request.status] || [])[0] || ''); setMessage('') }, [request.status])
  const quoteTotal = request.products.reduce((sum, item, index) => sum + (Number(prices[index]) || 0) * item.quantity, 0) + (Number(delivery) || 0)
  const pricesComplete = prices.every((value) => value !== '' && Number(value) >= 0)
  return <Modal title={`Bulk request ${shortId(request._id)}`} onClose={onClose} wide>
    <section className="adm-detail-section">
      <h3 className="adm-modal-section-title"><ReceiptText size={14} />Request information</h3>
      <dl className="adm-detail-grid">
        <DetailRow label="Request ID">{String(request._id).toUpperCase()}</DetailRow>
        <DetailRow label="Received">{formatDateTime(request.createdAt)}</DetailRow>
        <DetailRow label="Status"><span className={`status-pill status-${request.status.toLowerCase()}`}>{request.status}</span></DetailRow>
        <DetailRow label="Order type">{request.orderType}</DetailRow>
        <DetailRow label="Required date">{formatDate(request.requiredDate)}</DetailRow>
        <DetailRow label="Account">{request.user ? 'Signed-in customer' : 'Guest request'}</DetailRow>
      </dl>
    </section>
    <div className="adm-detail-columns">
      <section className="adm-detail-section">
        <h3 className="adm-modal-section-title"><User size={14} />Contact</h3>
        <dl className="adm-detail-list">
          <DetailRow label="Name">{request.name}</DetailRow>
          <DetailRow label="Business">{request.organization}</DetailRow>
          <DetailRow label="Phone"><a href={`tel:${request.phone}`} className="adm-inline-link"><Phone size={13} />{request.phone}</a></DetailRow>
          <DetailRow label="Email"><a href={`mailto:${request.email}`} className="adm-inline-link"><Mail size={13} />{request.email}</a></DetailRow>
        </dl>
      </section>
      <section className="adm-detail-section">
        <h3 className="adm-modal-section-title"><MapPin size={14} />Delivery address</h3>
        <p className="adm-detail-text">{request.deliveryAddress}</p>
      </section>
    </div>
    <section className="adm-detail-section">
      <h3 className="adm-modal-section-title">Requested products ({request.products.length})</h3>
      <ul className="adm-order-items adm-bulk-items">{request.products.map((item, index) => <li key={`${item.name}-${index}`}><span className="adm-cell-stack"><strong>{item.name}</strong></span><strong>{item.quantity} {item.unit}</strong></li>)}</ul>
    </section>
    {request.quotation && <section className="adm-detail-section">
      <h3 className="adm-modal-section-title"><IndianRupee size={14} />Current quotation</h3>
      <ul className="adm-order-items adm-bulk-items">{request.quotation.items.map((item, index) => <li key={`${item.name}-${index}`}><span className="adm-cell-stack"><strong>{item.name}</strong><small>{item.quantity} {item.unit} × {formatPrice(item.unitPrice)}</small></span><strong>{formatPrice(item.lineTotal)}</strong></li>)}</ul>
      <p className="adm-muted">Delivery {formatPrice(request.quotation.deliveryCharge)} · Total <strong>{formatPrice(request.quotation.totalAmount)}</strong>{request.quotation.validUntil ? ` · valid until ${formatDate(request.quotation.validUntil)}` : ''}{request.quotation.quotedByName ? ` · by ${request.quotation.quotedByName}` : ''}</p>
    </section>}
    {request.adminResponse?.message && <p className="adm-note"><StickyNote size={15} /><span><strong>Message to customer:</strong> {request.adminResponse.message}</span></p>}
    {request.additionalRequirements && <p className="adm-note"><StickyNote size={15} /><span><strong>Additional requirements:</strong> {request.additionalRequirements}</span></p>}
    <StatusHistory history={request.statusHistory} labelFor={(value) => value} />

    {can('bulk:update') && BULK_QUOTABLE.includes(request.status) && <section className="adm-detail-section adm-status-editor">
      <h3 className="adm-modal-section-title"><IndianRupee size={14} />{request.quotation ? 'Revise quotation' : 'Send quotation'}</h3>
      {request.products.map((item, index) => <div className="adm-quote-row" key={`${item.name}-${index}`}>
        <span><strong>{item.name}</strong> <small>{item.quantity} {item.unit}</small></span>
        <input type="number" min="0" step="0.01" inputMode="decimal" placeholder={`₹ per ${item.unit}`} aria-label={`Price per ${item.unit} for ${item.name}`} value={prices[index]} onChange={(event) => setPrices((current) => current.map((value, position) => position === index ? event.target.value : value))} />
        <strong>{formatPrice((Number(prices[index]) || 0) * item.quantity)}</strong>
      </div>)}
      <div className="adm-quote-grid">
        <label>Delivery charge (₹)<input type="number" min="0" step="0.01" inputMode="decimal" value={delivery} onChange={(event) => setDelivery(event.target.value)} /></label>
        <label>Valid until<input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} /></label>
      </div>
      <label className="adm-response-field">Message to customer (optional)<textarea rows="2" maxLength="1000" value={quoteMessage} onChange={(event) => setQuoteMessage(event.target.value)} /></label>
      <p className="adm-quote-total">Total <strong>{formatPrice(quoteTotal)}</strong></p>
      <button type="button" className="button button-primary" disabled={busy || !pricesComplete} onClick={() => onQuote(request, { items: prices.map((unitPrice) => ({ unitPrice: Number(unitPrice) })), deliveryCharge: Number(delivery) || 0, validUntil: validUntil || undefined, message: quoteMessage })}>{busy ? 'Saving…' : request.quotation ? 'Update quotation' : 'Send quotation'}</button>
    </section>}

    {can('bulk:update') && nextStatuses.length > 0 && <section className="adm-detail-section adm-status-editor">
      <h3 className="adm-modal-section-title">Update status</h3>
      <div className="adm-status-row">
        <label className="sort-select"><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Request status">{nextStatuses.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <button type="button" className="button button-primary" disabled={busy || !status || (status === 'Rejected' && !message.trim()) || (status === 'Approved' && !request.quotation)} onClick={() => onStatusChange(request, status, message)}>{busy ? 'Saving…' : 'Save status'}</button>
      </div>
      <label className="adm-response-field">{status === 'Rejected' ? 'Reason for the customer (required)' : 'Message to customer (optional)'}<textarea rows="2" maxLength="1000" value={message} onChange={(event) => setMessage(event.target.value)} /></label>
      {status === 'Approved' && !request.quotation && <p className="adm-muted">Send a quotation before approving.</p>}
    </section>}
  </Modal>
}

export function AdminBulkOrdersPage({ view = 'all' }) {
  const toast = useToast()
  const { can } = useAuth()
  const config = BULK_VIEWS[view]
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const { searchInput, search, onSearch, reset } = useDebouncedSearch()
  const [status, setStatus] = useState('All')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState(null)
  const [busyId, setBusyId] = useState(null)

  async function load({ quiet = false } = {}) {
    if (!quiet) setLoading(true)
    try {
      const { data } = await api.get('/admin/bulk-orders')
      setRequests(data.requests)
      setError('')
    } catch (requestError) {
      if (!quiet) setError(getApiError(requestError))
    } finally {
      if (!quiet) setLoading(false)
    }
  }
  useEffect(() => { load() }, [])
  useLiveRefresh(['bulk'], () => load({ quiet: true }))
  useEffect(() => { setPage(1) }, [search, status])

  async function updateStatus(request, value, message = '') {
    setBusyId(request._id)
    try {
      const { data } = await api.patch(`/admin/bulk-orders/${request._id}/status`, { status: value, ...(message.trim() ? { message } : {}) })
      setRequests((current) => current.map((item) => item._id === request._id ? { ...item, ...data.request } : item))
      toast(`Bulk request ${shortId(request._id)} marked as ${value.toLowerCase()}.`)
    } catch (requestError) {
      toast(getApiError(requestError), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function saveQuotation(request, payload) {
    setBusyId(request._id)
    try {
      const { data } = await api.put(`/admin/bulk-orders/${request._id}/quotation`, payload)
      setRequests((current) => current.map((item) => item._id === request._id ? { ...item, ...data.request } : item))
      toast(`Quotation saved for bulk request ${shortId(request._id)}.`)
    } catch (requestError) {
      toast(getApiError(requestError), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const rows = requests
    .filter((request) => !config.statuses || config.statuses.includes(request.status))
    .filter((request) => status === 'All' || request.status === status)
    .filter((request) => matchesSearch([request._id, shortId(request._id), request.name, request.organization, request.phone, request.email, ...request.products.map((item) => item.name)], search))
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const filtersActive = Boolean(search.trim()) || status !== 'All'
  const selected = requests.find((request) => request._id === selectedId)
  const statusOptions = config.statuses || BULK_STATUSES

  return <div className="adm-products-page adm-orders-page">
    <div className="adm-page-head">
      <div><h1>{config.title}</h1><p>{config.description}</p></div>
      {!loading && !error && <span className="adm-count-chip"><strong>{rows.length}</strong> {rows.length === 1 ? 'request' : 'requests'}</span>}
    </div>

    <StatusTabs tabs={BULK_TABS} active={view} label="Bulk order views" />

    <Toolbar searchInput={searchInput} onSearch={onSearch} placeholder="Search by ID, name, business, phone or product…" filtersActive={filtersActive} onReset={() => { reset(); setStatus('All') }}>
      <label className="sort-select"><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status"><option value="All">All statuses</option>{statusOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
    </Toolbar>

    <section className="adm-panel">
      {loading ? <Loader label="Loading bulk orders" /> : error ? (
        <div className="inline-error">{error}<button className="text-link" onClick={load}>Retry</button></div>
      ) : !rows.length ? (
        filtersActive ? <EmptyState title="No bulk orders found" message="Try changing your search or filters." /> : <EmptyState title={view === 'requests' ? 'No open requests' : 'No bulk orders yet'} message="Bulk order requests from customers will appear here." />
      ) : <>
        <div className="admin-table-wrap">
          <table className="admin-table adm-responsive-table">
            <thead><tr><th>Request ID</th><th>Customer / Business</th><th>Contact</th><th>Requested products</th><th>Required date</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{visible.map((request) => <tr key={request._id}>
              <td data-label="Request ID" className="adm-col-id"><button type="button" className="adm-link-button" onClick={() => setSelectedId(request._id)}>{shortId(request._id)}</button></td>
              <td data-label="Customer"><span className="adm-cell-stack"><strong>{request.name}</strong><small>{request.organization || request.orderType}</small></span></td>
              <td data-label="Contact"><span className="adm-cell-stack"><span>{request.phone}</span><small>{request.email}</small></span></td>
              <td data-label="Products"><ProductLines lines={request.products} /></td>
              <td data-label="Required date">{formatDate(request.requiredDate)}</td>
              <td data-label="Status"><span className={`status-pill status-${request.status.toLowerCase()}`}>{request.status}</span></td>
              <td data-label="Actions" className="adm-col-actions"><span className="adm-row-actions"><button type="button" className="table-action" onClick={() => setSelectedId(request._id)}><Eye size={14} />View</button>{can('bulk:update') && request.status === 'Pending' && <button type="button" className="table-action is-primary" disabled={busyId === request._id} onClick={() => updateStatus(request, 'Reviewing')}>Start review</button>}</span></td>
            </tr>)}</tbody>
          </table>
        </div>
        <Pagination page={page} pages={pages} onChange={setPage} label={`${config.title} pages`} />
      </>}
    </section>

    {selected && <BulkRequestModal request={selected} busy={busyId === selected._id} onClose={() => setSelectedId(null)} onStatusChange={updateStatus} onQuote={saveQuotation} />}
  </div>
}
