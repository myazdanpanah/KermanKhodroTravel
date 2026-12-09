import { useCallback, useRef, useState } from 'react'

/**
 * One destructive action at a time, per component.
 *
 * A handler wrapped in `runOnce` ignores calls made while an earlier call is
 * still running. That closes both halves of a fast double click: the second
 * click cannot queue a second confirmation, and a click that lands while the
 * first request is still in flight cannot fire the same delete again.
 *
 * `busy` is available for pages that also want to dim their delete button.
 */
export function useActionLock() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)

  const runOnce = useCallback(async (task: () => Promise<void>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    try {
      await task()
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])

  return { busy, runOnce }
}
