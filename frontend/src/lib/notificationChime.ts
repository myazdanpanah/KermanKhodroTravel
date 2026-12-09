/**
 * Session-lock chime.
 *
 * The lock has to announce itself the way Windows does, but shipping an audio
 * file for two notes is needless weight: the same sound is synthesised here so
 * it works offline, in every browser, and at any volume the device allows.
 */

let audioContext: AudioContext | null = null

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    audioContext ||= new Ctor()
    return audioContext
  } catch {
    return null
  }
}

/**
 * Plays the two-note lock chime. Safe to call at any time: a browser that
 * blocks audio before a user gesture simply stays silent.
 */
export function playSessionLockChime(): void {
  const context = getContext()
  if (!context) return
  try {
    if (context.state === 'suspended') void context.resume()
    const now = context.currentTime
    const notes = [
      { frequency: 830.6, start: 0, duration: 0.45, level: 0.22 },
      { frequency: 622.3, start: 0.18, duration: 0.6, level: 0.2 },
    ]
    for (const note of notes) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = note.frequency
      const at = now + note.start
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(note.level, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + note.duration)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(at)
      oscillator.stop(at + note.duration + 0.05)
    }
  } catch {
    // Audio is a nicety, never a reason to break the lock.
  }
}
