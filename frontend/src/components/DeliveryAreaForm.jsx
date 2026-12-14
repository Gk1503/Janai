import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import api, { getApiError } from '../services/api'
import { useToast } from '../context/AppContexts'
import { Field } from './Forms'

export default function DeliveryAreaForm() {
  const toast = useToast()
  const [text, setText] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    api.get('/settings/delivery-area').then(({ data }) => setText(data.pincodes.join(', '))).catch((requestError) => setError(getApiError(requestError)))
  }, [])
  async function save(event) {
    event.preventDefault()
    setSaving(true); setError('')
    try {
      const { data } = await api.patch('/settings/delivery-area', { pincodes: text.split(/[\s,]+/).filter(Boolean) })
      setText(data.pincodes.join(', '))
      toast(data.message)
    } catch (requestError) { setError(getApiError(requestError)) } finally { setSaving(false) }
  }
  return <form className="adm-settings-form" onSubmit={save} noValidate>
    <Field label="Delivery pincodes" error={error} hint="Separate with commas. Leave empty to accept every pincode." wide>
      <textarea rows="3" value={text ?? ''} disabled={text === null} onChange={(event) => setText(event.target.value)} placeholder="e.g. 411001, 411041" />
    </Field>
    <div className="adm-settings-actions"><button type="submit" className="button button-primary" disabled={saving || text === null}><Save size={15} />{saving ? 'Saving…' : 'Save pincodes'}</button></div>
  </form>
}
