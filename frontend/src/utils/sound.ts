/**
 * Office notification chime synthesized with Web Audio API.
 * Uses a persistent AudioContext unlocked on first user gesture so chimes
 * play reliably even when the user is viewing another browser tab.
 */
let sharedCtx: AudioContext | null = null
let unlockInstalled = false

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!AudioContextClass) return null
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new AudioContextClass()
  }
  return sharedCtx
}

export function installAudioUnlock(): void {
  if (unlockInstalled || typeof window === 'undefined') return
  unlockInstalled = true
  const unlock = () => {
    const ctx = getAudioContext()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
  }
  window.addEventListener('pointerdown', unlock, { passive: true })
  window.addEventListener('keydown', unlock, { passive: true })
}

installAudioUnlock()

export function playOfficeChime(): void {
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const trigger = () => {
      const now = ctx.currentTime

      // Master volume with smooth envelope
      const masterGain = ctx.createGain()
      masterGain.gain.setValueAtTime(0.001, now)
      masterGain.gain.exponentialRampToValueAtTime(0.16, now + 0.02)
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7)
      masterGain.connect(ctx.destination)

      // Primary bell tone (D5 - 587.33 Hz)
      const osc1 = ctx.createOscillator()
      osc1.type = 'sine'
      osc1.frequency.setValueAtTime(587.33, now)
      osc1.connect(masterGain)
      osc1.start(now)
      osc1.stop(now + 0.7)

      // Harmonious accent chime (A5 - 880 Hz) with slight 70ms delay
      const osc2 = ctx.createOscillator()
      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(880.0, now + 0.07)

      const gain2 = ctx.createGain()
      gain2.gain.setValueAtTime(0.001, now)
      gain2.gain.setValueAtTime(0.001, now + 0.07)
      gain2.gain.exponentialRampToValueAtTime(0.1, now + 0.09)
      gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.65)

      osc2.connect(gain2)
      gain2.connect(ctx.destination)
      osc2.start(now + 0.07)
      osc2.stop(now + 0.7)
    }

    if (ctx.state === 'suspended') {
      void ctx.resume().then(trigger).catch(() => {})
    } else {
      trigger()
    }
  } catch {
    // AudioContext might be blocked if user has not interacted with page yet
  }
}
