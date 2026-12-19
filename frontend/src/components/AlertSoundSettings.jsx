import { useState } from 'react'
import { Play, Upload } from 'lucide-react'
import { useToast } from '../context/AppContexts'
import { MAX_TUNE_BYTES, TUNES, getAlertTune, playAlertTone, saveCustomTune, setAlertTune } from '../utils/alertTone'

// Personal to whoever uses this browser, so it saves at once and is not part of the business settings.
export default function AlertSoundSettings() {
  const toast = useToast()
  const [tune, setTune] = useState(getAlertTune)
  const [error, setError] = useState('')

  function choose(next) {
    setAlertTune(next)
    setTune(next)
    playAlertTone()
  }

  function upload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    if (!file.type.startsWith('audio/')) { setError('Please choose an audio file (MP3, WAV, OGG…).'); return }
    if (file.size > MAX_TUNE_BYTES) { setError('The ringtone must be smaller than 1MB.'); return }
    const reader = new FileReader()
    reader.onload = () => {
      try {
        saveCustomTune(reader.result)
        setTune('custom')
        playAlertTone()
        toast('Your ringtone is saved.')
      } catch {
        setError('This browser has no room to store that file. Try a shorter one.')
      }
    }
    reader.onerror = () => setError('Could not read that file.')
    reader.readAsDataURL(file)
  }

  return <div className="adm-settings-subsection">
    <h3>New order ringtone</h3>
    <p className="adm-muted">The sound this browser plays when an order arrives. Each admin chooses their own.</p>
    <div className="adm-logo-actions">
      <select value={tune} onChange={(event) => choose(event.target.value)} aria-label="New order ringtone">
        {Object.entries(TUNES).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        {tune === 'custom' && <option value="custom">My own ringtone</option>}
      </select>
      <button type="button" className="button button-outline" onClick={playAlertTone}><Play size={15} />Play</button>
      <label className="button button-outline"><Upload size={15} />Upload my own<input type="file" accept="audio/*" hidden onChange={upload} /></label>
    </div>
    {error && <div className="form-error">{error}</div>}
  </div>
}
