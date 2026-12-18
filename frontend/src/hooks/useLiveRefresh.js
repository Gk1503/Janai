import { useEffect, useEffectEvent } from 'react'
import { onLive } from '../services/realtime'

/**
 * Re-runs `reload` when the server says one of `topics` changed ('orders', 'delivery', 'bulk', ...), so
 * an open list updates by itself. Bursts (an order confirmed, then assigned) collapse into one reload.
 * `reload` should refresh quietly: keep showing the current data, no loading spinner, no error banner.
 */
export function useLiveRefresh(topics, reload) {
  const onChange = useEffectEvent(() => { reload() })
  const key = topics.join(',')
  useEffect(() => {
    const wanted = key.split(',')
    let timer = null
    const unsubscribe = onLive('change', (event) => {
      const changed = event?.topics || []
      if (!changed.includes('*') && !changed.some((topic) => wanted.includes(topic))) return
      window.clearTimeout(timer)
      timer = window.setTimeout(onChange, 350)
    })
    return () => {
      unsubscribe()
      window.clearTimeout(timer)
    }
  }, [key])
}
