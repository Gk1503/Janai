import { ArrowRight, ChevronDown, MapPin, ShoppingBag } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useCart } from '../context/AppContexts'
import { nextDeliverySlot, useDelivery } from '../hooks/useDelivery'
import { useOrderSettings } from '../hooks/useOrderSettings'
import { deliveryFeeFor, formatPrice } from './UI'

export function DeliveryBar() {
  const delivery = useDelivery()
  const { deliveryEnabled } = useOrderSettings()
  if (!delivery) return null
  const { pincode, area, serviceable, openPrompt } = delivery
  const where = !pincode ? 'Set your delivery pincode' : serviceable ? `Deliver to ${area ? `${area} ` : ''}${pincode}` : `Not delivering to ${area ? `${area} ` : ''}${pincode}`
  return <button type="button" className={`delivery-bar page-container${serviceable ? '' : ' is-unserved'}`} onClick={openPrompt}>
    <MapPin size={15} /><strong>{where}</strong><ChevronDown size={14} />
    <span>{deliveryEnabled ? `Next slot: ${nextDeliverySlot()}` : 'Delivery unavailable'}</span>
  </button>
}

// Shown while browsing; the cart, checkout and pre-order pages have their own totals.
export function CartBar() {
  const { pathname } = useLocation()
  const { items, total } = useCart()
  const settings = useOrderSettings()
  const browsing = ['/', '/shop', '/best-deals', '/seasonal-deals'].includes(pathname) || /^\/products?\//.test(pathname)
  if (!browsing || !items?.length) return null
  const fee = deliveryFeeFor(total, settings)
  const hint = !settings.deliveryEnabled ? 'Delivery is currently unavailable' : fee > 0 ? `Add ${formatPrice(settings.freeDeliveryThreshold - total)} more for free delivery` : 'Free delivery unlocked'
  return <Link className="floating-cart" to="/cart">
    <ShoppingBag size={20} />
    <span><strong>{items.length} {items.length === 1 ? 'item' : 'items'} · {formatPrice(total)}</strong><small>{hint}</small></span>
    <b>View cart<ArrowRight size={16} /></b>
  </Link>
}
