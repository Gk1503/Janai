import { useEffect, useState } from 'react'
import { Apple, Bean, Carrot, Droplet, Flame, Leaf, Wheat } from 'lucide-react'
import { Link } from 'react-router-dom'
import api from '../services/api'
import { productImage } from './UI'

// Each icon is a product category or sub-category. One with no products yet is shown as "Soon".
const tiles = [
  { label: 'Leafy', tone: 'green', icon: Leaf, params: { subCategory: 'Leafy Greens' } },
  { label: 'Daily Veg', tone: 'orange', icon: Carrot, params: { subCategory: 'Daily Essentials' } },
  { label: 'Fruits', tone: 'red', icon: Apple, params: { category: 'Fruits' } },
  { label: 'Atta & Rice', tone: 'wheat', icon: Wheat, params: { subCategory: 'Atta & Rice' } },
  { label: 'Dal', tone: 'amber', icon: Bean, params: { subCategory: 'Dal' } },
  { label: 'Oil', tone: 'gold', icon: Droplet, params: { subCategory: 'Oil' } },
  { label: 'Masala', tone: 'chilli', icon: Flame, params: { subCategory: 'Masala' } },
]

const shopLink = ({ category, subCategory }) => `/shop?${new URLSearchParams(category ? { category } : { sub: subCategory })}`

export function CategoryRail() {
  const [empty, setEmpty] = useState({})
  const [photos, setPhotos] = useState({}) // a product photo for each category that has products
  useEffect(() => {
    tiles.forEach(({ label, params }) => {
      api.get('/products', { params: { ...params, limit: 1 } })
        .then(({ data }) => {
          setEmpty((current) => ({ ...current, [label]: data.total === 0 }))
          const first = (data.products || data.items || data.data || [])[0]
          if (first) setPhotos((current) => ({ ...current, [label]: productImage(first) }))
        })
        .catch(() => {})
    })
  }, [])
  return <nav id="categories" className="category-rail page-container" aria-label="Shop by category">{tiles.map(({ label, tone, icon: Icon, params }) => {
    const content = <><i>{photos[label] && !empty[label] ? <img src={photos[label]} alt="" loading="lazy" /> : <Icon size={34} strokeWidth={1.6} />}{empty[label] && <small>Soon</small>}</i><span>{label}</span></>
    return empty[label] ? <span key={label} className={`category-tile tone-${tone} is-empty`}>{content}</span> : <Link key={label} className={`category-tile tone-${tone}`} to={shopLink(params)}>{content}</Link>
  })}</nav>
}
