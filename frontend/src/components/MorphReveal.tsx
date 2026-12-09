import { useEffect, useLayoutEffect, useRef, useState } from 'react'

type Phase = 'closed' | 'measuring' | 'entering' | 'open' | 'closing'

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

interface MorphRevealProps {
  open: boolean
  /**
   * The control the panel belongs to. The panel grows out of its centre when it
   * opens and collapses back into it when it closes — the same transform the
   * mobile sheets use, so menus feel like one system.
   */
  anchorRef?: React.RefObject<HTMLElement | null>
  /** How far the panel shrinks at the anchor when collapsed. */
  scale?: number
  durationMs?: number
  className?: string
  children: React.ReactNode
}

/**
 * A panel that morphs out of its trigger instead of popping in or sliding.
 *
 * On open the panel is measured at its resting position, painted collapsed at
 * the anchor's centre, and then transformed to its place. On close it runs the
 * same transform backwards, staying mounted until the transition finishes.
 * The first render never animates, so a page with open sections does not morph
 * everything in on load.
 */
export default function MorphReveal({
  open,
  anchorRef,
  scale = 0.5,
  durationMs = 240,
  className = '',
  children,
}: MorphRevealProps) {
  const [phase, setPhase] = useState<Phase>(open ? 'open' : 'closed')
  const [morph, setMorph] = useState({ dx: 0, dy: 0 })
  const panelRef = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  const frames = useRef(0)
  const wasOpen = useRef(open)

  // Follow the open prop without animating on mount.
  useLayoutEffect(() => {
    if (open === wasOpen.current) return
    wasOpen.current = open
    if (open) {
      setPhase('measuring')
      return
    }
    // Closing: collapse back into the anchor from where the panel rests now.
    const el = panelRef.current
    const anchor = anchorRef?.current?.getBoundingClientRect()
    if (el && anchor) {
      const rect = el.getBoundingClientRect()
      setMorph({
        dx: anchor.left + anchor.width / 2 - (rect.left + rect.width / 2),
        dy: anchor.top + anchor.height / 2 - (rect.top + rect.height / 2),
      })
    }
    setPhase((p) => (p === 'closed' ? p : 'closing'))
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPhase('closed'), durationMs)
  }, [open, durationMs, anchorRef])

  // Measure where the panel rests, then start from the anchor.
  useLayoutEffect(() => {
    if (phase !== 'measuring') return
    const el = panelRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const anchor = anchorRef?.current?.getBoundingClientRect()
    setMorph({
      dx: anchor ? anchor.left + anchor.width / 2 - (rect.left + rect.width / 2) : 0,
      dy: anchor ? anchor.top + anchor.height / 2 - (rect.top + rect.height / 2) : -6,
    })
    setPhase('entering')
  }, [phase, anchorRef])

  // Paint the collapsed state once, then transform to the open one.
  useLayoutEffect(() => {
    if (phase !== 'entering') return
    frames.current = requestAnimationFrame(() => {
      frames.current = requestAnimationFrame(() => setPhase('open'))
    })
    // A throttled background tab may never run those frames: the panel must
    // still end up open instead of staying invisible.
    const safety = window.setTimeout(
      () => setPhase((p) => (p === 'entering' ? 'open' : p)),
      200
    )
    return () => {
      cancelAnimationFrame(frames.current)
      window.clearTimeout(safety)
    }
  }, [phase])

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current)
      cancelAnimationFrame(frames.current)
    },
    []
  )

  if (phase === 'closed') return null

  const collapsed = `translate3d(${morph.dx}px, ${morph.dy}px, 0) scale(${scale})`
  const style: React.CSSProperties = { transformOrigin: '50% 50%' }

  if (phase === 'measuring') {
    style.transform = 'none'
    style.opacity = 0
    style.transition = 'none'
  } else if (phase === 'entering') {
    style.transform = collapsed
    style.opacity = 0
    style.transition = 'none'
  } else if (phase === 'closing') {
    style.transform = collapsed
    style.opacity = 0
    style.transition = `transform ${durationMs}ms ${EASE}, opacity ${durationMs}ms ${EASE}`
  } else {
    style.transform = 'none'
    style.opacity = 1
    style.transition = `transform ${durationMs}ms ${EASE}, opacity ${Math.min(160, durationMs)}ms ease-out`
  }

  return (
    <div ref={panelRef} className={className} style={style}>
      {children}
    </div>
  )
}
