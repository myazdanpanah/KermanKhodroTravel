import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  MessageSquare,
  Menu,
  Plus,
  ChevronLeft,
  Check,
} from 'lucide-react'
import { useMessagingStore } from '../store/messagingStore'
import { useAuthStore } from '../store/authStore'
import { useQuickActions } from '../lib/quickActions'
import { getFilteredNavSections } from '../lib/erpNavigation'
import { toPersianDigits } from '../pages/messaging/presenceUtils'
import { Button, TabBar, type TabBarItem } from 'glisse'

/**
 * Glisse renders a tab with `href` as its `link` component, and React Router's
 * Link navigates on `to`, not `href` — without this adapter the tabs looked
 * like links but never went anywhere.
 */
function TabLink({
  href,
  children,
  ...rest
}: { href?: string; children?: React.ReactNode } & Record<string, unknown>) {
  return (
    <Link to={href ?? '/'} {...rest}>
      {children}
    </Link>
  )
}

// The sheet morphs in and out of the bottom bar over this duration.
const SHEET_TRANSITION_MS = 360
const SHEET_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
// How far the sheet shrinks when it collapses into its tab.
const MORPH_SCALE = 0.06
// A downward drag past these limits dismisses the sheet.
const DISMISS_DISTANCE_PX = 96
const DISMISS_VELOCITY_PX_MS = 0.55

type SheetPhase = 'closed' | 'entering' | 'open' | 'closing'

interface MorphOrigin {
  /** Offset from the sheet's resting centre to the tab that owns it. */
  dx: number
  dy: number
  /** Scale at which the sheet reads as the tab itself. */
  k: number
}

/**
 * Bottom sheet that grows out of the tab that opened it and collapses back
 * into that same tab — a transform between the bar and the panel in both
 * directions. It also supports drag-to-dismiss on the grabber bar.
 */
function useMorphSheet() {
  const [phase, setPhase] = useState<SheetPhase>('closed')
  const [origin, setOrigin] = useState<MorphOrigin>({ dx: 0, dy: 0, k: MORPH_SCALE })
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  const dragStart = useRef({ y: 0, at: 0 })
  const dragOffset = useRef(0)
  const frame = useRef(0)
  const timer = useRef(0)

  useEffect(
    () => () => {
      if (frame.current) cancelAnimationFrame(frame.current)
      if (timer.current) window.clearTimeout(timer.current)
    },
    []
  )

  /** Sheet geometry is fixed to the viewport bottom, so its resting centre
   * can be derived from its layout height — no need to measure a transformed
   * (or off-screen) box. */
  const measureOrigin = (anchorEl?: HTMLElement | null): MorphOrigin => {
    const height = sheetRef.current?.offsetHeight || 420
    const cx = window.innerWidth / 2
    const cy = window.innerHeight - height / 2
    const anchor = anchorEl?.getBoundingClientRect()
    const ax = anchor ? anchor.left + anchor.width / 2 : cx
    const ay = anchor ? anchor.top + anchor.height / 2 : window.innerHeight - 40
    return { dx: ax - cx, dy: ay - cy, k: MORPH_SCALE }
  }

  const open = (anchorEl?: HTMLElement | null) => {
    if (timer.current) window.clearTimeout(timer.current)
    setOrigin(measureOrigin(anchorEl))
    setDragY(0)
    setDragging(false)
    dragOffset.current = 0
    setPhase('entering')
    // Let the collapsed state paint once, then transition to the open state.
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => setPhase('open'))
    })
    // Safety net: a throttled background tab may never run those frames, so the
    // sheet must still end up fully open.
    timer.current = window.setTimeout(() => {
      setPhase((p) => (p === 'entering' ? 'open' : p))
    }, 260)
  }

  const close = () => {
    setPhase((prev) => {
      if (prev === 'closed' || prev === 'closing') return prev
      return 'closing'
    })
    setDragging(false)
    setDragY(0)
    dragOffset.current = 0
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPhase('closed'), SHEET_TRANSITION_MS)
  }

  /** Jump straight to closed — for route changes, where an animation would
   * simply be cut off by the new page. */
  const reset = () => {
    if (frame.current) cancelAnimationFrame(frame.current)
    if (timer.current) window.clearTimeout(timer.current)
    setDragging(false)
    setDragY(0)
    dragOffset.current = 0
    setPhase('closed')
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'open') return
    dragStart.current = { y: e.clientY, at: performance.now() }
    dragOffset.current = 0
    setDragging(true)
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch {
      // Synthetic or already-released pointers cannot be captured; the drag
      // still works from the element's own move events.
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return
    const next = Math.max(0, e.clientY - dragStart.current.y)
    dragOffset.current = next
    setDragY(next)
  }

  const endDrag = () => {
    if (!dragging) return
    setDragging(false)
    const elapsed = Math.max(1, performance.now() - dragStart.current.at)
    const velocity = dragOffset.current / elapsed
    const dismiss =
      dragOffset.current > DISMISS_DISTANCE_PX ||
      (dragOffset.current > 24 && velocity > DISMISS_VELOCITY_PX_MS)
    setDragY(0)
    dragOffset.current = 0
    if (dismiss) close()
  }

  const isVisible = phase !== 'closed'
  const isOpen = phase === 'entering' || phase === 'open'
  const collapsed = `translate3d(${origin.dx}px, ${origin.dy}px, 0) scale(${origin.k})`
  const expanded = `translate3d(0px, ${dragY}px, 0) scale(1)`

  const style: React.CSSProperties = {
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    transformOrigin: '50% 50%',
  }
  if (phase === 'closed' || phase === 'entering') {
    style.transform = collapsed
    style.opacity = 0
    style.transition = 'none'
  } else if (phase === 'closing') {
    style.transform = collapsed
    style.opacity = 0
    style.transition = `transform ${SHEET_TRANSITION_MS}ms ${SHEET_EASE}, opacity ${SHEET_TRANSITION_MS}ms ${SHEET_EASE}`
  } else {
    style.transform = expanded
    style.opacity = 1
    style.transition = dragging
      ? 'none'
      : `transform ${SHEET_TRANSITION_MS}ms ${SHEET_EASE}, opacity 160ms ease-out`
  }

  return {
    ref: sheetRef,
    style,
    isVisible,
    isOpen,
    open,
    close,
    reset,
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
    },
  }
}

export default function MobileAppNavBar() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const conversations = useMessagingStore((s) => s.conversations)
  const quickActions = useQuickActions()

  const quick = useMorphSheet()
  const erp = useMorphSheet()
  const tabBarRef = useRef<HTMLDivElement>(null)
  const plusRef = useRef<HTMLButtonElement>(null)
  // Glisse measures the bar's slot from its own width, so the tabs are given
  // exactly that width: the bar spans the screen and the selection lines up.
  const [tabWidth, setTabWidth] = useState(0)

  const totalUnreadChat = conversations.reduce(
    (sum, c) => sum + (c.unread_count || 0),
    0
  )

  // Close drawers when route changes
  useEffect(() => {
    quick.reset()
    erp.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])

  // Escape closes either sheet, so keyboard users never need a close button
  const anyOpen = quick.isVisible || erp.isVisible
  useEffect(() => {
    if (!anyOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      quick.close()
      erp.close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyOpen])

  const sections = useMemo(() => getFilteredNavSections(user), [user])

  // Organization entitlement only, like the desktop switcher: a disabled
  // module is gone from the bar even for the system administrator.
  const isBiEnabled = Boolean(
    user?.accessible_modules?.some((m) => m === 'bi_dashboard' || m === 'bi')
  )

  const isOrbitEnabled = Boolean(
    user?.accessible_modules?.some((m) => m === 'orbit' || m === 'messaging')
  )


  const goFromQuick = (to: string) => {
    quick.close()
    window.setTimeout(() => navigate(to), SHEET_TRANSITION_MS)
  }

  const goFromErpMenu = (to: string) => {
    erp.close()
    window.setTimeout(() => navigate(to), SHEET_TRANSITION_MS)
  }

  const isLauncherActive = location.pathname === '/' || location.pathname === '/launcher'
  const isBiActive = location.pathname.startsWith('/dashboards')
  const isOrbitActive = location.pathname.startsWith('/orbit')
  const isErpActive = location.pathname.startsWith('/erp')

  // The bar holds the three destinations only — the launcher is the brand
  // button in the header — and the + is its own round button beside it.
  const tabs: TabBarItem[] = [
    ...(isBiEnabled
      ? [
          {
            value: 'bi',
            label: 'هوش تجاری',
            icon: <BarChart3 aria-hidden="true" />,
            href: '/dashboards',
          },
        ]
      : []),
    ...(isOrbitEnabled
      ? [
          {
            value: 'orbit',
            label: 'پیام‌رسان',
            href: '/orbit',
            icon: (
              <span className="relative inline-flex">
                <MessageSquare className="h-6 w-6" aria-hidden="true" />
                {totalUnreadChat > 0 && (
                  <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                    {toPersianDigits(totalUnreadChat)}
                  </span>
                )}
              </span>
            ),
          },
        ]
      : []),
    { value: 'erp', label: 'منوی سامانه', icon: <Menu aria-hidden="true" /> },
  ]

  const routeTab = isBiActive
    ? 'bi'
    : isOrbitActive
      ? 'orbit'
      : isErpActive
        ? 'erp'
        : isLauncherActive
          ? null
          : null
  const activeTab = tabs.some((t) => t.value === routeTab) ? routeTab : null

  useLayoutEffect(() => {
    const host = tabBarRef.current
    if (!host) return
    const measure = () => {
      const bar = host.querySelector<HTMLElement>('.lg-tab-bar')
      if (!bar) return
      const padding = parseFloat(getComputedStyle(bar).paddingLeft) || 0
      setTabWidth((bar.clientWidth - padding * 2) / Math.max(1, tabs.length))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    return () => observer.disconnect()
  }, [tabs.length])

  /** The rendered tab element, so a sheet can morph out of the tab itself. */
  const tabEl = (value: string) => {
    // The bar is rendered inside an LTR host with its items reversed (see
    // render), so a tab's index there is mirrored.
    const index = tabs.length - 1 - tabs.findIndex((t) => t.value === value)
    const nodes = tabBarRef.current?.querySelectorAll('.lg-tab')
    return (nodes?.[index] as HTMLElement | undefined) ?? null
  }

  const onTabChange = (value: string) => {
    if (value === 'erp') {
      quick.close()
      if (erp.isOpen) erp.close()
      else erp.open(tabEl('erp'))
      return
    }
    quick.reset()
    erp.reset()
  }

  const openQuick = () => {
    erp.close()
    if (quick.isOpen) quick.close()
    else quick.open(plusRef.current)
  }

  return (
    <>
      {/* ─── Global Mobile Bottom Navigation — Glisse TabBar ───────────
          An iOS app-bar row: the round + sits at the right end (the start of
          this RTL row) and the three destinations ride beside it as one pill.
          Glisse positions the selection left-to-right, so the bar itself is an
          LTR host with its items reversed. */}
      <div
        className="nx-mobile-bar fixed inset-x-0 z-40 px-3 lg:hidden"
        style={{ bottom: 'calc(8px + env(safe-area-inset-bottom, 0px))' }}
        dir="rtl"
      >
        <div className="flex items-center gap-2.5">
          <Button
            ref={plusRef}
            className="nx-mobile-plus"
            aria-label="اقدام سریع"
            title="ثبت جدید و اقدام سریع"
            onClick={openQuick}
            icon={<Plus aria-hidden="true" />}
            style={{ width: 60, height: 60, borderRadius: 30, padding: 0, flex: 'none' }}
          />
          <div ref={tabBarRef} dir="ltr" className="min-w-0 flex-1">
            <TabBar
              aria-label="ناوبری اصلی موبایل"
              items={[...tabs].reverse()}
              value={activeTab}
              onValueChange={onTabChange}
              link={TabLink}
              style={
                {
                  width: '100%',
                  ...(tabWidth ? { '--lg-tab-width': `${tabWidth}px` } : {}),
                } as React.CSSProperties
              }
            />
          </div>
        </div>
      </div>

      {/* ─── Backdrop Overlay ─────────────────── */}
      {anyOpen && (
        <div
          className={`fixed inset-0 z-40 bg-black/50 lg:hidden transition-opacity duration-300 ${
            quick.isOpen || erp.isOpen ? 'opacity-100 backdrop-blur-xs' : 'opacity-0'
          }`}
          onClick={() => {
            quick.close()
            erp.close()
          }}
        />
      )}

      {/* ─── Quick Actions Bottom Sheet (+) ─────────────────── */}
      <div
        ref={quick.ref}
        className={`fixed inset-x-0 bottom-0 z-50 lg:hidden will-change-transform ${
          quick.isOpen ? '' : 'pointer-events-none'
        }`}
        style={quick.style}
        aria-hidden={!quick.isVisible}
        dir="rtl"
      >
        <div className="nx-glass nx-glass--strong mx-2 mb-2 max-h-[82dvh] overflow-y-auto rounded-3xl shadow-2xl overscroll-contain">
          {/* Grabber — drag it down to fold the menu back into the bar */}
          <div
            {...quick.handleProps}
            title="برای بستن به پایین بکشید"
            className="flex cursor-grab touch-none justify-center pt-3 pb-2 active:cursor-grabbing"
          >
            <span className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-nx-mist/40" />
          </div>
          <div className="flex items-center gap-2 px-5 pb-2 pt-1 border-b border-slate-100 dark:border-nx-navy-border">
            <h2 className="text-base font-bold text-nx-navy dark:text-white flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-nx-teal/15 text-nx-teal-ink dark:text-nx-teal text-xs">
                +
              </span>
              ثبت جدید و اقدام سریع
            </h2>
          </div>
          <div className="px-3 py-3 space-y-1.5">
            {quickActions.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-slate-500 dark:text-nx-mist">
                موردی برای حساب کاربری شما تعریف نشده است.
              </p>
            ) : (
              quickActions.map((action) => (
                <button
                  key={action.to}
                  onClick={() => goFromQuick(action.to)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-right text-nx-navy hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-white/5 transition-colors active:scale-[0.98]"
                >
                  <span className="w-10 h-10 rounded-xl grid place-items-center bg-gradient-to-tr from-nx-teal/15 to-nx-blue/15 text-nx-teal-ink dark:text-nx-teal flex-shrink-0">
                    <action.icon className="w-5 h-5" />
                  </span>
                  <div className="flex-1">
                    <span className="text-sm font-semibold block">{action.label}</span>
                  </div>
                  <ChevronLeft className="w-4 h-4 text-slate-400 dark:text-nx-mist" />
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* ─── ERP Sub-Modules Bottom Sheet (منوی ERP) ─────────────────── */}
      <div
        ref={erp.ref}
        className={`fixed inset-x-0 bottom-0 z-50 lg:hidden will-change-transform ${
          erp.isOpen ? '' : 'pointer-events-none'
        }`}
        style={erp.style}
        aria-hidden={!erp.isVisible}
        dir="rtl"
      >
        <div className="nx-glass nx-glass--strong mx-2 mb-2 rounded-3xl shadow-2xl overflow-hidden">
          {/* Grabber — drag it down to fold the menu back into the bar */}
          <div
            {...erp.handleProps}
            title="برای بستن به پایین بکشید"
            className="flex cursor-grab touch-none justify-center pt-3 pb-2 active:cursor-grabbing"
          >
            <span className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-nx-mist/40" />
          </div>
          <div className="flex items-center gap-2 px-5 pb-2 pt-1 border-b border-slate-100 dark:border-nx-navy-border">
            <h2 className="text-base font-bold text-nx-navy dark:text-white flex items-center gap-2">
              <Menu className="w-5 h-5 text-nx-teal-ink dark:text-nx-teal" />
              منوی بخش‌های سامانه ERP
            </h2>
          </div>
          <div className="max-h-[68vh] overflow-y-auto px-3 py-3 space-y-4">
            {sections.map((section) => (
              <div key={section.id}>
                <p className="px-2 mb-1.5 text-[11px] font-bold tracking-wide text-slate-400 dark:text-nx-mist">
                  {section.label}
                </p>
                <div className="grid grid-cols-1 gap-1">
                  {section.items.map((item) => {
                    const active = item.end
                      ? location.pathname === item.to
                      : location.pathname.startsWith(item.to) && item.to !== '/erp'
                    return (
                      <button
                        key={item.to}
                        onClick={() => goFromErpMenu(item.to)}
                        className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-right transition ${
                          active
                            ? 'bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal dark:bg-nx-blue/15 dark:text-white font-bold'
                            : 'text-nx-navy hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/5'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-lg grid place-items-center flex-shrink-0 ${
                            active
                              ? 'bg-nx-teal-ink text-white dark:bg-nx-blue'
                              : 'bg-black/5 text-slate-500 dark:bg-white/5 dark:text-nx-mist'
                          }`}
                        >
                          <item.icon className="w-4 h-4" />
                        </span>
                        <span className="flex-1 text-sm font-medium">{item.label}</span>
                        {active && <Check className="w-4 h-4 text-nx-teal-ink dark:text-nx-teal dark:text-nx-blue" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
