import { create } from 'zustand'
import { playSessionLockChime } from '../lib/notificationChime'

/** Survives a reload: a locked session must stay locked until the password is re-entered. */
const LOCK_KEY = 'nx:session-locked'

function readLocked(): boolean {
  try {
    return sessionStorage.getItem(LOCK_KEY) === '1'
  } catch {
    return false
  }
}

interface SessionLockState {
  locked: boolean
  /** Locks the session and rings the notification chime. */
  lock: () => void
  unlock: () => void
}

export const useSessionLockStore = create<SessionLockState>((set) => ({
  locked: readLocked(),
  lock: () => {
    try {
      sessionStorage.setItem(LOCK_KEY, '1')
    } catch {
      // private mode: the lock still holds for this page
    }
    set({ locked: true })
    playSessionLockChime()
  },
  unlock: () => {
    try {
      sessionStorage.removeItem(LOCK_KEY)
    } catch {
      // private mode
    }
    set({ locked: false })
  },
}))
