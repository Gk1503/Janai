import { NavLink } from 'react-router-dom'
import { Bell, Boxes, CalendarDays, LayoutDashboard, Menu, Package, ShoppingBag, Truck, Users } from 'lucide-react'
import { useAuth } from '../context/AppContexts'
import { useLive } from '../context/LiveContext'

// The sections most used on a phone, in priority order. Each account gets the first three it may open,
// then Activity and More (the full side menu). Access mirrors components/adminNavigation.js.
const SECTIONS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true, owner: true },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingBag, any: ['orders:view'] },
  { to: '/admin/delivery', label: 'Delivery', icon: Truck, any: ['delivery:view'] },
  { to: '/admin/pre-orders', label: 'Pre-orders', icon: CalendarDays, any: ['preorders:view'] },
  { to: '/admin/bulk-orders', label: 'Bulk', icon: Boxes, any: ['bulk:view'] },
  { to: '/admin/products', label: 'Products', icon: Package, any: ['products:view', 'inventory:update'] },
  { to: '/admin/customers', label: 'Customers', icon: Users, any: ['customers:view'] },
]

export default function AppTabBar({ onMenu }) {
  const { can, isOwner } = useAuth()
  const { unread } = useLive()
  const tabs = SECTIONS.filter((section) => (isOwner ? true : !section.owner && section.any.some((permission) => can(permission)))).slice(0, 3)
  const linkClass = ({ isActive }) => `app-tab${isActive ? ' active' : ''}`

  return <nav className="app-tabbar" aria-label="Main sections">
    {tabs.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={linkClass}><Icon size={21} /><span>{label}</span></NavLink>)}
    <NavLink to="/admin/activity" className={linkClass}>
      <span className="app-tab-icon"><Bell size={21} />{unread > 0 && <b className="app-tab-badge">{unread > 99 ? '99+' : unread}</b>}</span>
      <span>Activity</span>
    </NavLink>
    <button type="button" className="app-tab" onClick={onMenu}><Menu size={21} /><span>More</span></button>
  </nav>
}
