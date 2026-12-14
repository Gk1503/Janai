import { useEffect, useState } from 'react'
import { Apple, Bean, Carrot, Droplet, Flame, Leaf, Wheat } from 'lucide-react'
import { Link } from 'react-router-dom'
import api from '../services/api'

// Each icon is a product category or sub-category. One with no products yet is shown as "Soon".
const tiles = [
  { label: 'Leafy', icon: Leaf, params: { subCategory: 'Leafy Greens' } },
  { label: 'Daily Veg', icon: Carrot, params: { subCategory: 'Daily Essentials' } },
  { label: 'Fruits', icon: Apple, params: { category: 'Fruits' } },
  { label: 'Atta & Rice', icon: Wheat, params: { subCategory: 'Atta & Rice' } },
  { label: 'Dal', icon: Bean, params: { subCategory: 'Dal' } },
  { label: 'Oil', icon: Droplet, params: { subCategory: 'Oil' } },
  { label: 'Masala', icon: Flame, params: { subCategory: 'Masala' } },
]

const shopLink = ({ category, subCategory }) => `/shop?${new URLSearchParams(category ? { category } : { sub: subCategory })}`

export function CategoryRail() {
  const [empty, setEmpty] = useState({})
  useEffect(() => {
    tiles.forEach(({ label, params }) => {
      api.get('/products', { params: { ...params, limit: 1 } })
        .then(({ data }) => setEmpty((current) => ({ ...current, [label]: data.total === 0 })))
        .catch(() => {})
    })
  }, [])
  return <nav id="categories" className="category-rail page-container" aria-label="Shop by category">{tiles.map(({ label, icon: Icon, params }) => {
    const content = <><i><Icon size={24} /></i><span>{label}</span>{empty[label] && <small>Soon</small>}</>
    return empty[label] ? <span key={label} className="category-tile is-empty">{content}</span> : <Link key={label} className="category-tile" to={shopLink(params)}>{content}</Link>
  })}</nav>
}
