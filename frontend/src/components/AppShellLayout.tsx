import { Suspense, useMemo } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { BarChart3, Loader2, LogOut, Search } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { useBrandLogo, useBrandingStore } from '../store/brandingStore'
import { useMessagingStore } from '../store/messagingStore'
import { useLogout } from '../hooks/useLogout'
import ModuleSwitcherNav, { AppModuleId } from './ModuleSwitcherNav'
import NotificationBell from './NotificationBell'
import ThemeToggle from './ThemeToggle'

const ROLE_LABELS: Record<string, string> = {
  ceo: 'مدیرعامل',
  deputy: 'قائم مقام',
  finance: 'مالی',
  sales: 'فروش',
  chairman: 'رئیس هیئت مدیره',
  shareholder: 'سهامدار',
  admin: 'مدیر سیستم',
}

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
        <Loader2 className="h-6 w-6 animate-spin" />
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
  const { user } = useAuthStore()
  const brandLogo = useBrandLogo()
  const branding = useBrandingStore((s) => s.branding)
  const handleLogout = useLogout()
  const activeConversationId = useMessagingStore((s) => s.activeConversationId)

  const activeModule: AppModuleId = useMemo(() => {
    if (pathname.startsWith('/erp')) return 'erp'
    if (pathname.startsWith('/dashboards')) return 'bi'
    if (pathname.startsWith('/orbit')) return 'orbit'
    return 'launcher'
  }, [pathname])

  const meta = MODULE_META[activeModule]
  const hideHeaderOnMobileChat = activeModule === 'orbit' && Boolean(activeConversationId)

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-nx-navy" dir="rtl">
      {/* Persistent Full-Width Top Header — matches BI Dashboard design & never remounts on module switch */}
      <header
        className={`sticky top-0 z-50 w-full shrink-0 bg-white/95 dark:bg-nx-navy/95 backdrop-blur-md border-b border-nx-border dark:border-nx-navy-border px-4 sm:px-6 pt-[max(1rem,calc(env(safe-area-inset-top,0px)+1rem))] pb-4 transition-colors ${
          hideHeaderOnMobileChat ? 'hidden md:block' : 'block'
        }`}
      >
        <div className="max-w-full mx-auto flex items-center justify-between gap-3">
          {/* Right: Brand Logo, Title, Active Module Badge & Liquid Glass Module Switcher */}
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/launcher" className="flex items-center gap-3 transition hover:opacity-85 min-w-0 md:w-[270px] shrink-0">
              {brandLogo ? (
                <img
                  src={brandLogo}
                  alt={branding.name || 'Logo'}
                  draggable={false}
                  className="h-10 w-auto max-w-[140px] object-contain select-none shrink-0"
                />
              ) : (
                <div className="w-10 h-10 bg-nx-blue rounded-xl flex items-center justify-center text-white shadow-md shrink-0">
                  <BarChart3 className="w-5 h-5" />
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-extrabold text-nx-navy dark:text-slate-100 tracking-tight truncate">
                    {branding.name || 'نکسیو'}
                  </h1>
                  <span className="shrink-0 rounded-full bg-nx-blue/10 px-2 py-0.5 text-[10px] font-bold text-nx-blue dark:bg-nx-blue/20 transition-all duration-200">
                    {meta.badge}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-nx-mist truncate">
                  {meta.subtitle}
                </p>
              </div>
            </Link>

            <div className="hidden h-6 w-px bg-slate-200 md:block dark:bg-nx-navy-border mx-1.5 shrink-0" />

            <ModuleSwitcherNav active={activeModule} />
          </div>

          {/* Left: Contextual Action + Notifications + Theme + User + Logout */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            {activeModule === 'erp' && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('nx:open-global-search'))}
                className="p-2 text-slate-500 hover:text-nx-navy hover:bg-black/5 rounded-xl transition dark:text-nx-mist dark:hover:text-white dark:hover:bg-white/5"
                title="جستجو (⌘K)"
              >
                <Search className="w-5 h-5" />
              </button>
            )}

            {activeModule === 'orbit' && (
              <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600 sm:flex dark:text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>آنلاین</span>
              </div>
            )}

            <NotificationBell />
            <ThemeToggle />

            <div className="hidden sm:flex items-center gap-2 text-sm text-slate-600 dark:text-slate-200">
              <span className="font-medium">{user?.username}</span>
              <span className="px-2 py-0.5 bg-nx-blue/10 dark:bg-nx-blue/40 text-nx-blue dark:text-nx-blue rounded-lg text-xs font-medium">
                {ROLE_LABELS[user?.role || ''] || user?.role}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="p-2 text-nx-mist hover:text-nx-danger-500 transition"
              title="خروج"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Lower Module Content Area — only this region loads/transitions */}
      <div key={activeModule} className="flex-1 min-h-0 flex flex-col animate-module-enter">
        <Suspense fallback={<ModuleLoadingFallback />}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  )
}
