import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { BarChart3, Lock, Search, ShieldAlert, X } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { useBrandLogo, useBrandingStore } from '../store/brandingStore'
import { useMessagingStore } from '../store/messagingStore'
import { useLogout } from '../hooks/useLogout'
import { useSessionLockStore } from '../store/sessionLockStore'
import { Spinner } from './ui'
import ModuleSwitcherNav, { AppModuleId } from './ModuleSwitcherNav'
import NotificationBell from './NotificationBell'
import PageHelpButton from './PageHelpButton'
import ThemeToggle from './ThemeToggle'
import AccountMenu from './AccountMenu'
import { Button, Toolbar, ToolbarTitle, type ToolbarEntry } from 'glisse'

const MODULE_META: Record<AppModuleId, { badge: string; subtitle: string }> = {
  launcher: {
    badge: 'درگاه یکپارچه',
    subtitle: 'مرکز فرماندهی و دسترسی سریع ماژول‌ها',
  },
  erp: {
    badge: 'سامانه ERP',
    subtitle: 'مدیریت مالی، اداری، فروش و عملیات',
  },
  bi: {
    badge: 'هوش تجاری',
    subtitle: 'پلتفرم داشبوردهای تحلیلی',
  },
  orbit: {
    badge: 'پیام‌رسان Orbit',
    subtitle: 'پیام‌رسان و همکاری سازمانی',
  },
}

function ModuleLoadingFallback() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 min-h-[55vh] animate-module-enter">
      <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-nx-blue/10 text-nx-blue dark:bg-nx-blue/20">
        <Spinner size="md" aria-label="در حال بارگذاری" />
      </div>
      <div className="w-full max-w-md space-y-2.5">
        <div className="mx-auto h-3 w-40 rounded-full bg-slate-200/80 animate-pulse dark:bg-white/10" />
        <div className="mx-auto h-2.5 w-64 rounded-full bg-slate-200/60 animate-pulse dark:bg-white/5" />
      </div>
    </div>
  )
}

export default function AppShellLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const brandLogo = useBrandLogo()
  const branding = useBrandingStore((s) => s.branding)
  const handleLogout = useLogout()
  const activeConversationId = useMessagingStore((s) => s.activeConversationId)
  const user = useAuthStore((s) => s.user)
  const [twoFaNoticeDismissed, setTwoFaNoticeDismissed] = useState(false)
  const showTwoFaNotice = Boolean(
    user && user.totp_enabled === false && !twoFaNoticeDismissed && pathname !== '/erp/profile'
  )

  const activeModule: AppModuleId = useMemo(() => {
    if (pathname.startsWith('/erp')) return 'erp'
    if (pathname.startsWith('/dashboards')) return 'bi'
    if (pathname.startsWith('/orbit')) return 'orbit'
    return 'launcher'
  }, [pathname])

  const meta = MODULE_META[activeModule]
  const hideHeaderOnMobileChat = activeModule === 'orbit' && Boolean(activeConversationId)

  // Arriving from the login screen: the app settles in behind a sheet of
  // glass, so the trip reads as one continuous page rather than a reload.
  const [veil, setVeil] = useState(() => {
    try {
      return sessionStorage.getItem('nx:arriving') === '1'
    } catch {
      return false
    }
  })
  const [veilLifted, setVeilLifted] = useState(false)
  // Arriving already has one motion — the veil lifting — so the module's own
  // entrance would only add a second, competing one.
  const [arrived] = useState(veil)

  // The toolbar floats over the page, so the shell keeps its height in a var:
  // sticky offsets and the ERP sidebar column can both use it.
  const headerRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const publish = () =>
      document.documentElement.style.setProperty(
        '--nx-header-h',
        `${Math.round(el.getBoundingClientRect().height)}px`
      )
    publish()
    const observer = new ResizeObserver(publish)
    observer.observe(el)
    return () => observer.disconnect()
  }, [hideHeaderOnMobileChat])
  useEffect(() => {
    if (!veil) return
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setVeilLifted(true))
    })
    const timer = window.setTimeout(() => {
      setVeil(false)
      // Cleared once the veil is gone, not on mount: React's development
      // double-mount would otherwise drop the flag before the first paint.
      try {
        sessionStorage.removeItem('nx:arriving')
      } catch {
        // private mode
      }
    }, 620)
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
      window.clearTimeout(timer)
    }
  }, [veil])

  // The bar is Glisse's Toolbar: brand, window title, module segments, then the
  // actions. Every piece of chrome on it is glass drawn by the library.
  const toolbarItems: ToolbarEntry[] = [
    [
      {
        label: branding.name || 'نکسیو',
        icon: brandLogo ? (
          <img
            src={brandLogo}
            alt=""
            draggable={false}
            className="h-6 w-auto max-w-[110px] object-contain select-none"
          />
        ) : (
          <BarChart3 aria-hidden="true" />
        ),
        onSelect: () => navigate('/launcher'),
      },
    ],
    // On a phone the bar carries the brand name alone — the module's own name
    // lives in the page itself, not twice under the logo.
    <span
      key="brand-name"
      className="min-w-0 text-[12px] font-bold leading-[1.2] text-nx-navy sm:hidden dark:text-white"
    >
      {branding.name || 'سفرهای کرمان خودرو'}
    </span>,
    <div key="title" className="hidden min-w-0 sm:block">
      <ToolbarTitle title={branding.name || 'نکسیو'} subtitle={`${meta.badge} · ${meta.subtitle}`} />
    </div>,
    <ModuleSwitcherNav key="modules" active={activeModule} />,
    'spacer',
  ]

  if (activeModule === 'erp') {
    toolbarItems.push(
      <div key="search" className="flex items-center">
        <Button
          size="md"
          aria-label="جستجو (⌘K)"
          title="جستجو (⌘K)"
          onClick={() => window.dispatchEvent(new CustomEvent('nx:open-global-search'))}
          icon={<Search aria-hidden="true" />}
        />
      </div>
    )
  }

  if (activeModule === 'orbit') {
    toolbarItems.push(
      <span
        key="online"
        className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600 sm:inline-flex dark:text-emerald-400"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
        <span>آنلاین</span>
      </span>
    )
  }

  // The account is an avatar, not a badge of text: it sits in the toolbar as
  // one more glass button, with the name and role in its tooltip.
  // One row of same-sized glass buttons, so the icon bar stays even on a
  // phone instead of each action spacing itself differently. A phone's toolbar
  // slot is narrower than five buttons: the secondary ones stay for `sm` and
  // up, so the row never spills past the screen edge (the left-side overflow
  // that made the bar look like it started off-screen).
  toolbarItems.push(
    <div key="actions" className="flex max-w-full items-center gap-1.5">
      <NotificationBell />
      <ThemeToggle />
      <span className="hidden sm:inline-flex">
        <Button
          size="md"
          aria-label="قفل نشست"
          title="قفل نشست (تست قفل خودکار ۳۰ دقیقه‌ای)"
          onClick={() => useSessionLockStore.getState().lock()}
          icon={<Lock aria-hidden="true" />}
        />
      </span>
      {/* The avatar menu is the one way out — desktop and phone alike. */}
      <AccountMenu onLogout={handleLogout} />
    </div>
  )

  return (
    <div
      className={`nx-glass-scope flex flex-col bg-white dark:bg-nx-navy ${
        // The ERP shell scrolls inside its own inset: the sidebar then stays
        // put on long pages instead of scrolling away with the document.
        activeModule === 'erp' ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
      dir="rtl"
    >
      {veil ? (
        <div
          aria-hidden="true"
          style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
          className={`pointer-events-none fixed inset-0 z-[70] bg-white/10 backdrop-blur-[3px] transition-opacity duration-[560ms] dark:bg-nx-navy/25 ${
            veilLifted ? 'opacity-0' : 'opacity-100'
          }`}
        />
      ) : null}
      {/* Persistent top bar — floats over the content, no hand-drawn blur */}
      <header
        ref={headerRef}
        className={`nx-app-header sticky top-0 z-50 w-full shrink-0 border-b border-white/45 bg-white/15 px-3 pb-2.5 backdrop-blur-xl backdrop-saturate-150 sm:px-5 dark:border-white/10 dark:bg-nx-navy/30 ${
          hideHeaderOnMobileChat ? 'hidden md:block' : 'block'
        }`}
        style={{
          paddingTop: 'max(0.75rem, calc(env(safe-area-inset-top, 0px) + 0.75rem))',
        }}
      >
        <Toolbar aria-label="نوار برنامه" className="mx-auto w-full" items={toolbarItems} />
      </header>

      {showTwoFaNotice && (
        <div
          role="status"
          dir="rtl"
          className="mx-auto mt-3 flex w-[calc(100%-1.5rem)] max-w-5xl flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 shadow-sm dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <p className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            ورود دو مرحله‌ای فعال نیست. برای امنیت حساب، از «تنظیمات کاربری» آن را فعال کنید.
          </p>
          <div className="flex items-center gap-2">
            <Link
              to="/erp/profile"
              onClick={() => setTwoFaNoticeDismissed(true)}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
            >
              رفتن به تنظیمات کاربری
            </Link>
            <button
              type="button"
              aria-label="بستن اعلان"
              onClick={() => setTwoFaNoticeDismissed(true)}
              className="rounded-lg p-1 hover:bg-amber-100 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Lower Module Content Area — only this region loads/transitions.
          Marked as the backdrop so glass above it (bars, cards, sheets) bends
          this content in every browser, not just Chromium. */}
      <div
        key={activeModule}
        data-glisse-backdrop=""
        className={`flex-1 min-h-0 flex flex-col ${arrived ? '' : 'animate-module-enter'}`}
      >
        <Suspense fallback={<ModuleLoadingFallback />}>
          <Outlet />
        </Suspense>
      </div>

      {/* «؟» — the guide of the current page, only when one is visible to this role. */}
      <PageHelpButton />
    </div>
  )
}
