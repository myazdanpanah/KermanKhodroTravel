import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import {
  LayoutGrid,
  BarChart3,
  Building2,
  MessageSquare,
} from 'lucide-react'

export type AppModuleId = 'launcher' | 'erp' | 'bi' | 'orbit'

interface ModuleSwitcherNavProps {
  active?: AppModuleId
  className?: string
}

const MODULES = [
  {
    id: 'launcher' as AppModuleId,
    label: 'لانچر',
    to: '/launcher',
    icon: LayoutGrid,
    title: 'صفحه اصلی لانچر برنامه‌ها',
  },
  {
    id: 'erp' as AppModuleId,
    label: 'سامانه ERP',
    to: '/erp',
    icon: Building2,
    title: 'سامانه یکپارچه منابع سازمان (ERP)',
  },
  {
    id: 'bi' as AppModuleId,
    label: 'هوش تجاری (BI)',
    to: '/dashboards',
    icon: BarChart3,
    title: 'داشبوردها و هوش تجاری',
  },
  {
    id: 'orbit' as AppModuleId,
    label: 'پیام‌رسان (Orbit)',
    to: '/orbit',
    icon: MessageSquare,
    title: 'پیام‌رسان و همکاری تیمی سازمانی',
  },
]

export default function ModuleSwitcherNav({
  active,
  className = '',
}: ModuleSwitcherNavProps) {
  const { user } = useAuthStore()
  const navRef = useRef<HTMLElement>(null)
  const itemRefs = useRef<Partial<Record<AppModuleId, HTMLAnchorElement | null>>>({})
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  })

  const isOrbitEnabled =
    user?.is_superuser ||
    user?.role === 'admin' ||
    Boolean(user?.accessible_modules?.some((m) => m === 'orbit' || m === 'messaging'))

  const isBiEnabled =
    user?.is_superuser ||
    user?.role === 'admin' ||
    Boolean(user?.accessible_modules?.some((m) => m === 'bi_dashboard' || m === 'bi'))

  const isShareholder = user?.role === 'shareholder' || user?.role === 'chairman'

  const filteredModules = MODULES.filter((m) => {
    if (isShareholder && m.id === 'erp') return false
    if (m.id === 'orbit') return isOrbitEnabled
    if (m.id === 'bi') return isBiEnabled
    return true
  })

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
  }, [measureIndicator, filteredModules.length])

  useEffect(() => {
    if (!navRef.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measureIndicator())
    observer.observe(navRef.current)
    return () => observer.disconnect()
  }, [measureIndicator])

  return (
    <nav
      ref={navRef}
      aria-label="ماژول‌های سیستم"
      className={`relative hidden md:flex items-center gap-1 p-1 rounded-2xl border border-slate-200/80 bg-slate-100/75 backdrop-blur-md shadow-[inset_0_1px_2px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-white/[0.06] ${className}`}
    >
      {/* Apple Liquid Glass sliding active indicator */}
      <div
        aria-hidden="true"
        style={{
          left: `${indicator.left}px`,
          width: `${indicator.width}px`,
          opacity: indicator.ready ? 1 : 0,
          transition:
            'left 360ms cubic-bezier(0.32, 0.72, 0, 1), width 360ms cubic-bezier(0.32, 0.72, 0, 1), opacity 180ms ease',
        }}
        className="pointer-events-none absolute inset-y-1 rounded-xl border border-white/90 bg-white/90 backdrop-blur-xl shadow-[0_2px_10px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] dark:border-white/20 dark:bg-white/15 dark:shadow-[0_2px_12px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.2)]"
      />

      {filteredModules.map((item) => {
        const Icon = item.icon
        const isActive = active === item.id

        return (
          <Link
            key={item.id}
            ref={(el) => {
              itemRefs.current[item.id] = el
            }}
            to={item.to}
            title={item.title}
            className={`relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs transition-colors duration-200 select-none ${
              isActive
                ? 'text-nx-blue font-bold dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-nx-mist dark:hover:text-white font-medium'
            }`}
          >
            <Icon className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${isActive ? 'scale-105' : ''}`} />
            <span>{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
