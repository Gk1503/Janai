import { useCallback, useEffect, useRef, useState } from 'react'
import api, { getApiError } from './api'

// A list from the API that reloads quietly whenever `version` (the live update counter) changes.
export function useList(path, key, version) {
  const [result, setResult] = useState({ path: '', items: [], error: '' })
  const [refreshing, setRefreshing] = useState(false)
  const latest = useRef(0)

  const load = useCallback(async () => {
    const request = ++latest.current
    try {
      const { data } = await api.get(path)
      if (request === latest.current) setResult({ path, items: data[key], error: '' })
    } catch (requestError) {
      if (request !== latest.current) return // a newer request answers instead
      setResult((current) => ({ path, items: current.path === path ? current.items : [], error: getApiError(requestError) }))
    }
  }, [path, key])

  useEffect(() => { load() }, [load, version])

  async function refresh() {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }
  const current = result.path === path
  const setItems = (update) => setResult((value) => ({ ...value, items: update(value.items) }))
  return { items: current ? result.items : [], setItems, loading: !current, refreshing, error: current ? result.error : '', refresh, reload: load }
}
