import { useState } from 'react'
import { getApiError } from '../../api'

// Runs one save at a time and keeps the server's message when it fails.
export function useSave() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(work) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (requestError) {
      setError(getApiError(requestError))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, save }
}
