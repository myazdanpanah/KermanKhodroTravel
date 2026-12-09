import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import RtlSegmented from './RtlSegmented'
import { useAuthStore } from '../store/authStore'
import {
  LayoutGrid,
  BarChart3,
  Building2,
  MessageSquare,
} from 'lucide-react'

export type AppModuleId = 'launcher' | 'erp' | 'bi' | 'orbit'

export interface ModuleSwitcherItem {
  id: string
  label: string
  icon?: React.ElementType
  /** When set the item is a route link; when omitted it calls `onSelect`. */
  to?: string
  title?: string
}

interface ModuleSwitcherNavProps {
  active?: string
  className?: string
  /**
   * Custom items (for example the launcher's category tabs). When omitted the
   * nav shows the application modules, exactly as the header always has.
   */
  items?: ModuleSwitcherItem[]
  /** Called when an item without `to` is activated. */
  onSelect?: (id: string) => void
  /** Header behaviour: hidden below the md breakpoint. */
  hideOnMobile?: boolean
  ariaLabel?: string
}

const MODULES: ModuleSwitcherItem[] = [
  {
    id: 'launcher',
    label: 'لانچر',
    to: '/launcher',
    icon: LayoutGrid,
    title: 'صفحه اصلی لانچر برنامه‌ها',
  },
  {
    id: 'erp',
    label: 'ERP',
    to: '/erp',
    icon: Building2,
    title: 'سامانه یکپارچه منابع سازمان (ERP)',
  },
  {
    id: 'bi',
    label: 'BI',
    to: '/dashboards',
    icon: BarChart3,
    title: 'داشبوردها و هوش تجاری',
  },
  {
    id: 'orbit',
    label: 'اوربیت',
    to: '/orbit',
    icon: MessageSquare,
    title: 'پیام‌رسان و همکاری تیمی سازمانی',
  },
]

export default function ModuleSwitcherNav({
  active,
  className = '',
  items,
  onSelect,
  hideOnMobile = true,
  ariaLabel = 'ماژول‌های سیستم',
}: ModuleSwitcherNavProps) {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const navRef = useRef<HTMLElement>(null)
  const itemRefs = useRef<Record<string, HTMLElement | null>>({})
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  })

  // Organization entitlement only — an administrator sees the modules the
  // organization actually subscribes to, nothing more.
  const isOrbitEnabled = Boolean(
    user?.accessible_modules?.some((m) => m === 'orbit' || m === 'messaging')
  )

  const isBiEnabled = Boolean(
    user?.accessible_modules?.some((m) => m === 'bi_dashboard' || m === 'bi')
  )

  const isBoardOrShareholder = user?.role === 'shareholder' || user?.role === 'chairman'

  const moduleItems: ModuleSwitcherItem[] = MODULES.filter((m) => {
    if (m.id === 'orbit') return isOrbitEnabled
    if (m.id === 'bi') return isBiEnabled
    return true
  }).map((m) =>
    isBoardOrShareholder && m.id === 'erp'
      ? { ...m, label: 'مکاتبات', to: '/erp/office', title: 'کارتابل و مکاتبات اداری' }
      : m
  )

  const navItems = items ?? moduleItems
  // Tab mode (custom items) never wraps; header links keep their flexible width.
  const tabMode = Boolean(items)

  const measureIndicator = useCallback(() => {
    if (!active || !navRef.current) {
      setIndicator((prev) => ({ ...prev, ready: false }))
      return
    }
    const activeEl = itemRefs.current[active]
    if (!activeEl) {
      setIndicator((prev) => ({ ...prev, ready: false }))
      return
    }
    setIndicator({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      ready: true,
    })
  }, [active])

  useLayoutEffect(() => {
    measureIndicator()
  }, [measureIndicator, navItems.length])

  useEffect(() => {
    const nav = navRef.current
    const remeasure = () => measureIndicator()

    // The indicator is positioned in px, so it has to follow every layout
    // change: viewport resize, container resize, and webfont swap.
    window.addEventListener('resize', remeasure)

    let observer: ResizeObserver | undefined
    if (nav && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(remeasure)
      observer.observe(nav)
    }

    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
    fonts?.ready.then(remeasure).catch(() => undefined)

    remeasure()

    return () => {
      window.removeEventListener('resize', remeasure)
      observer?.disconnect()
    }
  }, [measureIndicator])

  // Module mode is Glisse's segmented control: the app's modules are a choice
  // between a few options, so they get the library's lens thumb instead of a
  // hand-built sliding pill. Tab mode (launcher categories) keeps the custom
  // scrollable nav.
  if (!items) {
    return (
      <RtlSegmented
        label={ariaLabel}
        size="md"
        className={`${hideOnMobile ? 'hidden md:inline-flex' : ''} ${className}`.trim()}
        value={active ?? null}
        onValueChange={(value) => {
          const target = moduleItems.find((m) => m.id === value)
          if (target?.to) navigate(target.to)
          else onSelect?.(value)
        }}
        items={moduleItems.map((m) => {
          const Icon = m.icon
          return {
            value: m.id,
            label: (
              <span dir="rtl" className="inline-flex items-center gap-1.5">
                {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                <span className="whitespace-nowrap">{m.label}</span>
              </span>
            ),
          }
        })}
      />
    )
  }

  return (
    <nav
      ref={navRef}
      aria-label={ariaLabel}
      className={`nx-glass relative ${
        hideOnMobile ? 'hidden md:flex' : 'flex'
      } items-center gap-1 p-1 rounded-2xl ${className}`}
    >
      {/* Apple Liquid Glass sliding active indicator */}
      <div
        aria-hidden="true"
        style={{
          left: `${indicator.left}px`,
          width: `${indicator.width}px`,
          opacity: indicator.ready ? 1 : 0,
          transition:
            'left 460ms cubic-bezier(0.34, 1.42, 0.64, 1), width 460ms cubic-bezier(0.34, 1.42, 0.64, 1), opacity 200ms ease',
        }}
        className="nx-module-indicator pointer-events-none absolute inset-y-1 rounded-xl backdrop-blur-xl"
      >
        {/* The gloss sweeps once per move, so the pill reads as liquid glass */}
        <span key={active ?? 'idle'} className="nx-indicator-shine" aria-hidden="true" />
      </div>

      {navItems.map((item) => {
        const Icon = item.icon
        const isActive = active === item.id
        const itemClassName = `relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs select-none transition-all duration-300 active:scale-[0.96] ${
          tabMode ? 'shrink-0 whitespace-nowrap' : ''
        } ${
          isActive
            ? 'nx-module-indicator-label font-bold'
            : 'text-slate-600 hover:text-slate-900 hover:bg-white/45 dark:text-nx-mist dark:hover:text-white dark:hover:bg-white/10 font-medium'
        }`

        const content = (
          <>
            {Icon && (
              <Icon
                className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${isActive ? 'scale-105' : ''}`}
              />
            )}
            <span>{item.label}</span>
          </>
        )

        if (item.to) {
          return (
            <Link
              key={item.id}
              ref={(el) => {
                itemRefs.current[item.id] = el
              }}
              to={item.to}
              title={item.title}
              className={itemClassName}
            >
              {content}
            </Link>
          )
        }

        return (
          <button
            key={item.id}
            type="button"
            ref={(el) => {
              itemRefs.current[item.id] = el
            }}
            onClick={() => onSelect?.(item.id)}
            title={item.title}
            aria-pressed={isActive}
            className={itemClassName}
          >
            {content}
          </button>
        )
      })}
    </nav>
  )
}
