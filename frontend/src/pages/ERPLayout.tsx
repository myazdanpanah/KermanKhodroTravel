import { Suspense, useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { useThemeStore, syncThemeClass } from '../store/themeStore'
import { ChevronDown } from 'lucide-react';
import { Spinner } from '../components/ui';
import GlobalSearch from '../components/GlobalSearch';
import QuickCreateButton from '../components/QuickCreateButton';
import FloatingChatWidget from '../components/FloatingChatWidget';
import MobileAppNavBar from '../components/MobileAppNavBar';
import MorphReveal from '../components/MorphReveal';
import {
  SidebarProvider,
  Sidebar,
  SidebarInset,
  SidebarHeader,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
} from 'glisse';
import useMediaQuery from '../lib/useMediaQuery';
import { loadCompanyFonts } from '../lib/companyFonts';
import { getFilteredNavSections, getDefaultERPPath, canUserAccessERPPath } from '../lib/erpNavigation';

function PageLoadingFallback() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 p-8 min-h-[50vh]">
      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-nx-blue/10 text-nx-blue dark:bg-nx-blue/20">
        <Spinner size="md" aria-label="در حال بارگذاری" />
      </div>
      <div className="w-full max-w-md space-y-2.5">
        <div className="mx-auto h-3 w-40 rounded-full bg-slate-200/80 animate-pulse dark:bg-white/10" />
        <div className="mx-auto h-2.5 w-64 rounded-full bg-slate-200/60 animate-pulse dark:bg-white/5" />
      </div>
    </div>
  )
}

export default function ERPLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  // Section headers are the anchors their sub-menu morphs out of and back into.
  const sectionAnchors = useRef<Record<string, HTMLElement | null>>({})
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    bi: true,
    finance: true,
    crm: true,
    sales: true,
    office: true,
    hr: true,
    messaging: true,
    notifications: true,
    training: true,
  })
  const { user } = useAuthStore()
  const { dark } = useThemeStore()
  // Below the sidebar's breakpoint the shell has its own bottom bar, so the
  // sidebar is not rendered at all instead of being hidden with CSS.
  const isDesktop = useMediaQuery('(min-width: 1024px)')

  const navigate = useNavigate()
  const location = useLocation()

  // Dynamic role- and organization-filtered ERP navigation sections
  const sections = useMemo(() => getFilteredNavSections(user), [user])

  // The menu's own glass sits on the current page's item. It is measured rather
  // than drawn per item, so it can slide and settle between items — the same
  // material and motion as the module switcher's selection.
  const lensRef = useRef<HTMLSpanElement | null>(null)
  const lensPrev = useRef('')
  const lensSettled = useRef(false)
  const [lens, setLens] = useState({ top: 0, left: 0, width: 0, height: 0, show: false })
  // The first placement is a cut, not a journey: until the lens has been put
  // on its item once, it must not animate up out of a zero-sized box.
  const [lensPlaced, setLensPlaced] = useState(false)

  useLayoutEffect(() => {
    if (!isDesktop) {
      setLens((prev) => (prev.show ? { ...prev, show: false } : prev))
      return
    }
    const place = () => {
      const host = lensRef.current?.parentElement
      const marker = document.querySelector<HTMLElement>('[data-nx-active="1"]')
      const target =
        marker?.querySelector<HTMLElement>('.lg-sidebar-menu-button, .lg-sidebar-menu-sub-button') ??
        marker
      if (!host || !target) {
        setLens((prev) => (prev.show ? { ...prev, show: false } : prev))
        return
      }
      const hostBox = host.getBoundingClientRect()
      const box = target.getBoundingClientRect()
      if (!box.width) return
      if (!lensSettled.current) {
        lensSettled.current = true
        requestAnimationFrame(() => setLensPlaced(true))
      }
      const next = {
        top: Math.round(box.top - hostBox.top + host.scrollTop),
        left: Math.round(box.left - hostBox.left),
        width: Math.round(box.width),
        height: Math.round(box.height),
        show: true,
      }
      setLens((prev) =>
        prev.top === next.top &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.height === next.height &&
        prev.show
          ? prev
          : next
      )
    }
    place()
    const frame = requestAnimationFrame(place)
    // Opening a section is a morph of its own, so measure again once it lands.
    const settle = window.setTimeout(place, 280)
    const host = lensRef.current?.parentElement
    const observer = host ? new ResizeObserver(place) : undefined
    if (host && observer) observer.observe(host)
    window.addEventListener('resize', place)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(settle)
      observer?.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [isDesktop, location.pathname, collapsed, expandedSections, sections])

  // A move between two pages gets a small settle at the end of the slide.
  useEffect(() => {
    const el = lensRef.current
    if (!el || !lens.show) return
    const key = `${lens.top}:${lens.left}`
    if (lensPrev.current && lensPrev.current !== key) {
      el.animate(
        [{ transform: 'scale(0.94)' }, { transform: 'scale(1)' }],
        { duration: 380, easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)' }
      )
    }
    lensPrev.current = key
  }, [lens])

  // Inject the organization's uploaded fonts for DOCX/XLSX previews.
  useEffect(() => {
    void loadCompanyFonts();
  }, [user?.id]);

  const toggleSection = (sectionId: string) => {
    setExpandedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }))
  }

  // ⌘K / Ctrl+K opens the same search as the top-bar button.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Sync dark mode class to <html>
  useEffect(() => {
    syncThemeClass(dark)
  }, [dark])

  // Auto-expand section that contains active route
  useEffect(() => {
    const activeSection = sections.find((section) =>
      section.items.some((item) =>
        item.end
          ? location.pathname === item.to
          : location.pathname.startsWith(item.to) && item.to !== '/erp'
      )
    )
    if (activeSection) {
      setExpandedSections((prev) => ({ ...prev, [activeSection.id]: true }))
    }
  }, [location.pathname, sections])

  // Dynamic route access control and root resolver
  useEffect(() => {
    const path = location.pathname.replace(/\/$/, '')
    if (path === '/erp') {
      const defaultPath = getDefaultERPPath(user)
      if (defaultPath !== '/erp') {
        navigate(defaultPath, { replace: true })
      }
      return
    }

    const allowed = canUserAccessERPPath(user, path)
    if (!allowed) {
      const defaultPath = getDefaultERPPath(user)
      navigate(defaultPath, { replace: true })
    }
  }, [location.pathname, user, navigate])

  useEffect(() => {
    const onOpenSearch = () => setSearchOpen(true)
    window.addEventListener('nx:open-global-search', onOpenSearch)
    return () => window.removeEventListener('nx:open-global-search', onOpenSearch)
  }, [])

  const activeSection = sections.find((s) =>
    s.items.some((i) =>
      i.end ? location.pathname === i.to : location.pathname.startsWith(i.to) && i.to !== '/erp'
    )
  )
  const activeItem = activeSection?.items.find((i) =>
    i.end ? location.pathname === i.to : location.pathname.startsWith(i.to) && i.to !== '/erp'
  )

    return (
    <SidebarProvider
      open={!collapsed}
      onOpenChange={(value) => setCollapsed(!value)}
      shortcut={false}
      breakpoint={1024}
      className="flex-1 min-h-0 overflow-hidden bg-transparent"
      style={
        {
          '--lg-sidebar-width': '256px',
          '--lg-sidebar-width-icon': '64px',
        } as React.CSSProperties
      }
      dir="rtl"
    >
      {/* ─── ERP sidebar: Glisse Sidebar parts, on the right in RTL ─── */}
      {isDesktop && (
      <Sidebar side="start" collapsible="icon" className="nx-sidebar h-full">
        <SidebarHeader className="px-2 pt-2 pb-4">
          <div className={`flex items-center gap-2 ${collapsed ? 'justify-center' : 'justify-start'}`}>
            <SidebarTrigger className="text-slate-500 dark:text-nx-mist" />
          </div>
        </SidebarHeader>

        <SidebarContent className="nx-sidebar px-1.5">
          <span
            ref={lensRef}
            aria-hidden="true"
            className={`nx-sidebar-lens ${lens.show ? 'opacity-100' : 'opacity-0'} ${
              lensPlaced ? '' : 'nx-sidebar-lens--instant'
            }`}
            style={{ top: lens.top, left: lens.left, width: lens.width, height: lens.height }}
          />
          {sections.map((section) => {
            const isExpanded = expandedSections[section.id]
            const hasActive = section.items.some((item) =>
              item.end
                ? location.pathname === item.to
                : location.pathname.startsWith(item.to) && item.to !== '/erp'
            )

            return (
              <SidebarGroup key={section.id} className="p-0">
                {!collapsed && (
                  <SidebarGroupLabel
                    ref={(el: HTMLElement | null) => {
                      sectionAnchors.current[section.id] = el
                    }}
                    onClick={() => toggleSection(section.id)}
                    className={`cursor-pointer select-none uppercase tracking-wider ${
                      hasActive ? 'text-nx-teal-ink dark:text-nx-teal dark:text-nx-blue' : ''
                    }`}
                  >
                    <span className="flex-1">{section.label}</span>
                    <ChevronDown
                      className={`h-3 w-3 transition-transform ${isExpanded ? '' : '-rotate-90'}`}
                    />
                  </SidebarGroupLabel>
                )}

                {/* Section items morph out of their group label */}
                <MorphReveal
                  open={collapsed || Boolean(isExpanded)}
                  anchorRef={{ current: sectionAnchors.current[section.id] }}
                  scale={collapsed ? 1 : 0.7}
                  durationMs={220}
                >
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {section.items.map((item) => {
                        const active = item.end
                          ? location.pathname === item.to
                          : location.pathname.startsWith(item.to) && item.to !== '/erp'
                        return (
                          <SidebarMenuItem key={item.to} data-nx-active={active ? '1' : undefined}>
                            <SidebarMenuButton
                              isActive={active}
                              tooltip={item.label}
                              render={<NavLink to={item.to} end={item.end} />}
                            >
                              <item.icon aria-hidden="true" />
                              <span>{item.label}</span>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        )
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </MorphReveal>
              </SidebarGroup>
            )
          })}
        </SidebarContent>
      </Sidebar>
      )}

      {/* ─── Main Content ─────────────────────────────── */}
      <SidebarInset className="min-w-0 overflow-y-auto pb-[calc(96px+env(safe-area-inset-bottom))] lg:pb-0">
        {activeSection && (
          <nav className="hidden lg:flex items-center gap-2 text-xs px-5 pt-4 text-slate-500 dark:text-nx-mist">
            <span>خانه</span>
            <span>/</span>
            <span className="text-nx-navy dark:text-white font-medium">{activeSection.label}</span>
            {activeItem && activeItem.label !== activeSection?.label && (
              <>
                <span>/</span>
                <span className="font-medium">{activeItem.label}</span>
              </>
            )}
          </nav>
        )}
        <div className="w-full px-3 py-4 sm:px-4 lg:px-5 lg:py-4">
          <Suspense fallback={<PageLoadingFallback />}>
            <Outlet />
          </Suspense>
        </div>
      </SidebarInset>

      {/* ─── Global Mobile Bottom Navigation Bar ─────────────────── */}
      <MobileAppNavBar />

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <QuickCreateButton />
      <FloatingChatWidget positionClass="bottom-7 left-24" />
    </SidebarProvider>
  )
}
