import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import api from '../services/api'
import { formatPrice, ProductImage } from './UI'

// Header search with live results while typing. Submitting (or "See all results") opens the Shop page.
export function SearchBox({ className, placeholder, iconSize = 16, type = 'text' }) {
  const navigate = useNavigate()
  const { key: locationKey } = useLocation()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  // `term` records which text the results belong to, so older results are never shown under newer text.
  const [found, setFound] = useState({ term: '', products: [], failed: false })
  const term = query.trim()
  const ready = found.term === term

  useEffect(() => { setOpen(false) }, [locationKey])
  useEffect(() => {
    if (!term) return undefined
    let current = true
    const timer = window.setTimeout(() => {
      api.get('/products', { params: { q: term, limit: 6 } })
        .then(({ data }) => { if (current) setFound({ term, products: data.products, failed: false }) })
        .catch(() => { if (current) setFound({ term, products: [], failed: true }) })
    }, 250)
    return () => { current = false; window.clearTimeout(timer) }
  }, [term])

  function submit(event) {
    event?.preventDefault()
    setOpen(false)
    document.activeElement?.blur() // closes the phone keyboard
    navigate(`/shop${term ? `?q=${encodeURIComponent(term)}` : ''}`)
  }

  return <form className={className} role="search" onSubmit={submit} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }} onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}>
    <Search size={iconSize} />
    <input type={type} enterKeyHint="search" autoComplete="off" value={query} onChange={(event) => { setQuery(event.target.value); setOpen(true) }} onFocus={() => setOpen(true)} placeholder={placeholder} aria-label="Search products" />
    <button aria-label="Search"><Search size={iconSize} /></button>
    {/* preventDefault keeps focus on the input, so a tap on a result is not lost to the blur above. */}
    {open && term && <div className="search-suggestions" onMouseDown={(event) => event.preventDefault()}>
      {!ready ? <p>Searching…</p>
        : found.failed ? <p>Search is unavailable right now.</p>
        : !found.products.length ? <p>No products found for “{term}”.</p>
        : <>
          <ul>{found.products.map((product) => <li key={product._id}><Link to={`/product/${product._id}`} onClick={() => { setOpen(false); setQuery('') }}><ProductImage product={product} /><span><strong>{product.name}</strong><small>{product.category}</small></span><em>{formatPrice(product.offer?.finalPrice ?? product.price)}</em></Link></li>)}</ul>
          <button type="button" className="search-all" onClick={submit}>See all results for “{term}”</button>
        </>}
    </div>}
  </form>
}
