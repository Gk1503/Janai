// A short two-note chime for new-order alerts in the admin panel. Browsers only allow sound after the
// person has interacted with the page, so the first alert after a fresh page load may be silent.
let context = null

// Each tune is [start seconds, frequency, length seconds]. The choice is kept in this browser only.
export const TUNES = {
  classic: ['Janai chime', [[0, 880, 0.16], [0.18, 1320, 0.16]]],
  bell: ['Shop bell', [[0, 1568, 0.9], [0.45, 1568, 0.9], [0.9, 1568, 1.1]]],
  melody: ['Melody', [[0, 523, 0.25], [0.2, 659, 0.25], [0.4, 784, 0.25], [0.6, 1047, 0.5], [1.1, 784, 0.25], [1.3, 1047, 0.7]]],
  alarm: ['Loud alarm', Array.from({ length: 10 }, (_, i) => [i * 0.2, i % 2 ? 1175 : 880, 0.18])],
}
const TUNE_KEY = 'janai_alert_tune'
const FILE_KEY = 'janai_alert_file'
export const MAX_TUNE_BYTES = 1024 * 1024

const read = (key) => { try { return window.localStorage.getItem(key) } catch { return null } }

export function getAlertTune() {
  const tune = read(TUNE_KEY)
  if (tune === 'custom') return read(FILE_KEY) ? tune : 'classic'
  return Object.hasOwn(TUNES, tune || '') ? tune : 'classic'
}

export const setAlertTune = (tune) => window.localStorage.setItem(TUNE_KEY, tune)

export function saveCustomTune(dataUrl) {
  window.localStorage.setItem(FILE_KEY, dataUrl)
  setAlertTune('custom')
}

export function playAlertTone() {
  try {
    const tune = getAlertTune()
    if (tune === 'custom') {
      new window.Audio(read(FILE_KEY)).play().catch(() => {})
      return
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) return
    context = context || new AudioContext()
    if (context.state === 'suspended') context.resume().catch(() => {})
    const start = context.currentTime
    for (const [offset, frequency, length] of TUNES[tune][1]) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, start + offset)
      gain.gain.exponentialRampToValueAtTime(0.25, start + offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + length)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start(start + offset)
      oscillator.stop(start + offset + length + 0.02)
    }
  } catch { /* sound is a nicety; the toast still shows */ }
}
