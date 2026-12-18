// A short two-note chime for new-order alerts in the admin panel. Browsers only allow sound after the
// person has interacted with the page, so the first alert after a fresh page load may be silent.
let context = null

export function playAlertTone() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) return
    context = context || new AudioContext()
    if (context.state === 'suspended') context.resume().catch(() => {})
    const start = context.currentTime
    for (const [offset, frequency] of [[0, 880], [0.18, 1320]]) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, start + offset)
      gain.gain.exponentialRampToValueAtTime(0.25, start + offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.16)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start(start + offset)
      oscillator.stop(start + offset + 0.18)
    }
  } catch { /* sound is a nicety; the toast still shows */ }
}
