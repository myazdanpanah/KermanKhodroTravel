import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { useToast } from '../components/Toast'
import api from '../api/client'
import { useThemeStore, syncThemeClass } from '../store/themeStore'
import { useBrandingStore } from '../store/brandingStore'
import {
  BarChart3,
  DollarSign,
  Users,
  Database,
  Upload,
  Settings,
  Package,
  ShoppingCart,
  Factory,
  Ship,
  Headphones,
  Briefcase,
  LineChart,
  Brain,
  Workflow,
  TrendingUp,
  Tag,
  Inbox,
  MessageSquare,
  Search,
  X,
  ChevronLeft,
  GripVertical,
  Layers,
  Server,
  Clock,
  GraduationCap,
} from 'lucide-react'
import { Button, Chip, Dialog, EmptyState, Skeleton, StatusPill, Surface, SegmentedTabs, inputClass } from '../components/ui'
import { formatJalaliDateTime } from '../lib/jalali'
import { MODULE_ACCENT } from '../lib/moduleAccents'
import './launcher.css'

interface ModuleInfo {
  id: string
  label: string
}

interface OnlineUserInfo {
  id: number
  name: string
  username: string
  role: string
  division: string
  team: string
  last_seen_at: string | null
}

const ROLE_LABEL: Record<string, string> = {
  finance: 'مالی',
  sales: 'فروش',
  deputy: 'قائم‌مقام',
  ceo: 'مدیرعامل',
  admin: 'ادمین سیستم',
  shareholder: 'سهام‌دار',
  chairman: 'رئیس هیئت مدیره',
}

type CategoryType = 'all' | 'finance' | 'bi' | 'office' | 'system'

interface ModuleConfig {
  id: string
  label: string
  sublabel: string
  category: 'finance' | 'bi' | 'office' | 'system'
  categoryName: string
  description: string
  icon: React.ElementType
  route: string
  accent: string
  badgeText: string
  shortcuts: Array<{ label: string; route: string }>
}

const MODULE_DEFINITIONS: Record<string, ModuleConfig> = {
  finance: {
    id: 'finance',
    label: 'سامانه مدیریت مالی و صورت‌حساب',
    sublabel: 'صورت‌حساب، پرداخت‌ها و پیگیری بدهی',
    category: 'finance',
    categoryName: 'امور مالی',
    description: 'صدور رسمی صورت‌حساب، ثبت پرداخت‌ها و چک‌ها، اعلامیه بدهی و تسویه‌حساب مشتریان',
    icon: DollarSign,
    route: '/erp/billing',
    accent: MODULE_ACCENT.finance,
    badgeText: 'عملیاتی و حیاتی',
    shortcuts: [
      { label: 'صدور صورت‌حساب', route: '/erp/billing/issue' },
      { label: 'صورت‌حساب‌ها', route: '/erp/billing/invoices' },
      { label: 'ثبت پرداخت‌ها', route: '/erp/billing/payments' },
    ],
  },
  bi_dashboard: {
    id: 'bi_dashboard',
    label: 'هوش تجاری و داشبوردها (BI)',
    sublabel: 'تحلیل داده، نمودارها و KPIهای سازمان',
    category: 'bi',
    categoryName: 'هوش تجاری',
    description: 'مشاهده و تحلیل شاخص‌های عملکرد، نمودارهای فروش و خدمات، و طراحی داشبوردهای پویا',
    icon: BarChart3,
    route: '/dashboards',
    accent: MODULE_ACCENT.analytics,
    badgeText: 'تحلیل داده زنده',
    shortcuts: [
      { label: 'داشبوردهای فعال', route: '/dashboards' },
      { label: 'سازنده داشبورد', route: '/dashboards/builder' },
      { label: 'داشبورد مدیریتی', route: '/management' },
    ],
  },
  orbit: {
    id: 'orbit',
    label: 'پیام‌رسان سازمانی نکسِیو اوربیت (Orbit)',
    sublabel: 'گفتگوی تیمی، کانال‌ها و پیوست اسناد',
    category: 'office',
    categoryName: 'ارتباطات',
    description: 'پیام‌رسانی یکپارچه با قابلیت پیوست مستقیم نامه‌های اتوماسیون، صورت‌حساب‌ها و پرداخت‌ها',
    icon: MessageSquare,
    route: '/orbit',
    accent: MODULE_ACCENT.collaboration,
    badgeText: 'همکاری و چت تیمی',
    shortcuts: [
      { label: 'ورود به پیام‌رسان', route: '/orbit' },
      { label: 'گفتگوهای کاری', route: '/orbit' },
    ],
  },
  messaging: {
    id: 'messaging',
    label: 'پیام‌رسان سازمانی نکسِیو اوربیت (Orbit)',
    sublabel: 'گفتگوی تیمی، کانال‌ها و پیوست اسناد',
    category: 'office',
    categoryName: 'ارتباطات',
    description: 'پیام‌رسانی یکپارچه با قابلیت پیوست مستقیم نامه‌های اتوماسیون، صورت‌حساب‌ها و پرداخت‌ها',
    icon: MessageSquare,
    route: '/orbit',
    accent: MODULE_ACCENT.collaboration,
    badgeText: 'همکاری و چت تیمی',
    shortcuts: [
      { label: 'ورود به پیام‌رسان', route: '/orbit' },
      { label: 'گفتگوهای کاری', route: '/orbit' },
    ],
  },
  office: {
    id: 'office',
    label: 'اتوماسیون اداری و دبیرخانه',
    sublabel: 'مکاتبات، کارتابل، قراردادها و گردش نامه',
    category: 'office',
    categoryName: 'اتوماسیون',
    description: 'مدیریت یکپارچه نامه‌های اداری وارده و صادره، ثبت در دبیرخانه، گردش کار و بایگانی اسناد',
    icon: Inbox,
    route: '/erp/office',
    accent: MODULE_ACCENT.office,
    badgeText: 'دبیرخانه متمرکز',
    shortcuts: [
      { label: 'کارتابل مکاتبات', route: '/erp/office' },
      { label: 'نامه‌های صادره', route: '/erp/office/correspondence' },
      { label: 'قراردادها', route: '/erp/office/contracts' },
    ],
  },
  crm: {
    id: 'crm',
    label: 'مدیریت ارتباط با مشتریان (CRM)',
    sublabel: 'پیگیری سرنخ‌ها، مشتریان و فرصت‌های فروش',
    category: 'finance',
    categoryName: 'مشتریان و فروش',
    description: 'مدیریت پرونده مشتریان، ثبت فرصت‌های فروش و تحلیل رضایت‌مندی مشتریان سازمان',
    icon: Users,
    route: '/erp/crm',
    accent: MODULE_ACCENT.crm,
    badgeText: 'فروش و تعامل',
    shortcuts: [{ label: 'فرصت‌های تجاری', route: '/erp/crm' }],
  },
  settings: {
    id: 'settings',
    label: 'تنظیمات سامانه و هویت سازمانی',
    sublabel: 'پیکربندی سازمان، برندینگ، کاربران و نقش‌ها',
    category: 'system',
    categoryName: 'مدیریت سیستم',
    description: 'شخصی‌سازی لوگو و رنگ‌های سازمانی، مدیریت دسترسی کاربران و فونت‌های سربرگ',
    icon: Settings,
    route: '/erp/settings',
    accent: MODULE_ACCENT.system,
    badgeText: 'سطح دسترسی مدیران',
    shortcuts: [
      { label: 'هویت سازمانی و برندینگ', route: '/erp/settings' },
      { label: 'مدیریت کاربران و دسترسی‌ها', route: '/erp/settings' },
    ],
  },
  db_manager: {
    id: 'db_manager',
    label: 'استودیو مدیریت و ویرایش پایگاه داده (SSMS)',
    sublabel: 'ویرایش مستقیم سطرها، جداول سیستم و کنسول SQL',
    category: 'system',
    categoryName: 'زیرساخت دیتابیس',
    description: 'محیط اختصاصی ادمین اصلی (مشابه SSMS) جهت مشاهده، ویرایش ردیف‌ها، حذف، درج داده و اجرای کوئری‌های مستقیم SQL',
    icon: Database,
    route: '/db-manager',
    accent: MODULE_ACCENT.database,
    badgeText: 'مخصوص ادمین اصلی',
    shortcuts: [
      { label: 'مدیریت و ویرایش جداول', route: '/db-manager' },
      { label: 'کنسول اجرای کوئری (SQL Editor)', route: '/db-manager/sql' },
    ],
  },
  training: {
    id: 'training',
    label: 'مرکز آموزش و راهنمای کاربری',
    sublabel: 'آموزش‌های تصویری و متنی بر اساس نقش شما',
    category: 'system',
    categoryName: 'آموزش',
    description: 'راهنمای گام‌به‌گام بخش‌های سامانه بر اساس نقش و سطح دسترسی شما، همراه با تصویر، ویدیو و فایل PDF',
    icon: GraduationCap,
    route: '/erp/training',
    accent: MODULE_ACCENT.system,
    badgeText: 'بر اساس نقش شما',
    shortcuts: [{ label: 'ورود به مرکز آموزش', route: '/erp/training' }],
  },
  datasets: {
    id: 'datasets',
    label: 'بارگذاری و همگام‌سازی فایل‌های داده',
    sublabel: 'ورود فایل‌های اکسل، CSV و پردازش',
    category: 'system',
    categoryName: 'زیرساخت داده',
    description: 'آپلود داده‌های تجاری، تطبیق ستون‌ها و تبدیل فرمت به جداول ساختاریافته',
    icon: Upload,
    route: '/data/upload',
    accent: MODULE_ACCENT.data,
    badgeText: 'ورود داده',
    shortcuts: [{ label: 'آپلود فایل جدید', route: '/data/upload' }],
  },
}

// Fallback icons for any other dynamic module
const FALLBACK_ICONS: Record<string, React.ElementType> = {
  manufacturing: Factory,
  inventory: Package,
  workflow: Workflow,
  purchasing: ShoppingCart,
  sales: TrendingUp,
  trading: Ship,
  service_sales: Tag,
  service_management: Headphones,
  hr: Briefcase,
  reporting: LineChart,
  ai_insights: Brain,
  llm: Brain,
}

// Licensed modules in this deployment
const DELIVERED_MODULES = new Set(['bi_dashboard', 'finance', 'crm', 'office', 'orbit', 'messaging', 'training'])

const CATEGORY_TABS: Array<{ value: CategoryType; label: string }> = [
  { value: 'all', label: 'همه سامانه‌ها' },
  { value: 'finance', label: 'مالی و مشتریان' },
  { value: 'bi', label: 'هوش تجاری و آمار' },
  { value: 'office', label: 'مکاتبات و ارتباطات' },
  { value: 'system', label: 'مدیریت و زیرساخت' },
]

const faDigits = (value: number) => value.toLocaleString('fa-IR')

export default function LauncherPage() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [modules, setModules] = useState<ModuleInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<CategoryType>('all')
  const [onlineUsers, setOnlineUsers] = useState<number | null>(null)
  const [onlineList, setOnlineList] = useState<OnlineUserInfo[]>([])
  const [onlineOpen, setOnlineOpen] = useState(false)
  const [onlineLoading, setOnlineLoading] = useState(false)
  const isSysAdmin = user?.role === 'admin' || user?.is_superuser === true
  const canSeeOnlineList = isSysAdmin || user?.role === 'ceo'
  // Card order chosen by the system administrator and saved for the company.
  const [order, setOrder] = useState<string[]>([])
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const draggedRef = React.useRef(false)

  // Theme & Branding
  const { dark } = useThemeStore()
  const branding = useBrandingStore((s) => s.branding)
  const heroImageUrl = branding.heroImageUrl || '/launcher/kerman-hero.webp'

  useEffect(() => {
    syncThemeClass(dark)
  }, [dark])

  useEffect(() => {
    fetchModules()
  }, [])

  useEffect(() => {
    api
      .get('/auth/launcher-order/')
      .then((res) => {
        const list = Array.isArray(res.data?.order) ? res.data.order : []
        setOrder(list.filter((id: unknown): id is string => typeof id === 'string'))
      })
      .catch(() => setOrder([]))
  }, [])

  // Live presence for the footer. The first request also refreshes this user's
  // heartbeat, so an open launcher session always counts as one online user.
  useEffect(() => {
    let cancelled = false

    const loadPresence = async () => {
      try {
        const res = await api.get('/auth/online-users/')
        if (!cancelled) {
          setOnlineUsers(typeof res.data?.count === 'number' ? res.data.count : null)
          if (Array.isArray(res.data?.users)) setOnlineList(res.data.users)
        }
      } catch {
        if (!cancelled) setOnlineUsers(null)
      }
    }

    loadPresence()
    const timer = window.setInterval(loadPresence, 60_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const processAndSetModules = (rawModules: ModuleInfo[]) => {
    let delivered = (rawModules || []).filter((m: ModuleInfo) => DELIVERED_MODULES.has(m.id))

    // Settings is EXCLUSIVELY for main system admin
    if (isSysAdmin && !delivered.some((m: ModuleInfo) => m.id === 'settings')) {
      delivered.push({ id: 'settings', label: 'تنظیمات' })
    }
    // db_manager is EXCLUSIVELY for main system admin
    if (isSysAdmin && !delivered.some((m: ModuleInfo) => m.id === 'db_manager')) {
      delivered.push({ id: 'db_manager', label: 'استودیو پایگاه داده (SSMS)' })
    }

    // For non-admin users (including CEO, finance, sales), strictly remove settings and db_manager
    if (!isSysAdmin) {
      delivered = delivered.filter((m) => m.id !== 'settings' && m.id !== 'db_manager')
    }

    // Role-based filtering so non-finance/non-crm users don't see modules they can't access
    const canViewFinance = isSysAdmin || user?.role === 'ceo' || user?.role === 'finance' || Boolean(user?.permissions?.view)
    if (!canViewFinance) {
      delivered = delivered.filter((m) => m.id !== 'finance' && m.id !== 'billing')
    }

    const canAccessCrm =
      isSysAdmin ||
      user?.role === 'ceo' ||
      user?.role === 'sales' ||
      user?.department === 'sales' ||
      Boolean(user?.permissions?.crm_view || user?.permissions?.crm)
    if (!canAccessCrm) {
      delivered = delivered.filter((m) => m.id !== 'crm')
    }

    // Orbit messaging is a toggleable module per organization (only shown if present in delivered list)
    setModules(delivered)
  }

  const fetchModules = async () => {
    try {
      const res = await api.get('/auth/user-modules/')
      processAndSetModules(res.data)
    } catch {
      // Fallback: If network issue or rate limit occurs, use user.accessible_modules
      const accessible = user?.accessible_modules || ['bi_dashboard', 'finance', 'crm', 'office']
      const fallbackList: ModuleInfo[] = accessible.map((id) => ({
        id,
        label: MODULE_DEFINITIONS[id]?.label || id,
      }))
      processAndSetModules(fallbackList)
    } finally {
      setLoading(false)
    }
  }

  const handleModuleClick = (route: string) => {
    // A drag that just ended must not open the card it dropped.
    if (draggedRef.current) {
      draggedRef.current = false
      return
    }
    if (route) {
      navigate(route)
    } else {
      toast('این ماژول در حال حاضر در دسترس نیست.', 'error')
    }
  }

  const greeting = useMemo(() => {
    const hour = new Date().getHours()
    if (hour >= 5 && hour < 12) return 'صبح بخیر'
    if (hour >= 12 && hour < 16) return 'ظهر بخیر'
    if (hour >= 16 && hour < 20) return 'عصر بخیر'
    return 'شب بخیر'
  }, [])

  const userFullName =
    [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim() || user?.username || 'کاربر گرامی'

  const canIssue = isSysAdmin || user?.role === 'ceo' || Boolean(user?.permissions?.issue)
  const canAccessManagement =
    isSysAdmin || user?.role === 'ceo' || Boolean(user?.permissions?.view_management)

  // Build resolved module list
  const resolvedModules = useMemo(() => {
    const list = modules.map((mod) => {
      const def = MODULE_DEFINITIONS[mod.id]
      if (def) {
        const isBoardOrShareholder = user?.role === 'shareholder' || user?.role === 'chairman'
        const shortcuts = (def.shortcuts || []).filter((sc) => {
          if (sc.route === '/erp/billing/issue') return canIssue
          if (sc.route === '/management' || sc.route === '/erp/management') return canAccessManagement
          if (isBoardOrShareholder && sc.route === '/erp/office/contracts') return false
          return true
        })
        return { ...def, shortcuts }
      }
      const FallbackIcon = FALLBACK_ICONS[mod.id] || Database
      return {
        id: mod.id,
        label: mod.label,
        sublabel: 'ماژول فعال سازمانی',
        category: 'system' as const,
        categoryName: 'سایر ماژول‌ها',
        description: `سامانه و ابزارهای مرتبط با ${mod.label}`,
        icon: FallbackIcon,
        route: `/erp/${mod.id}`,
        accent: MODULE_ACCENT.system,
        badgeText: 'فعال',
        shortcuts: [],
      }
    })

    // The administrator's order comes first; a card it does not list keeps
    // its place after the listed ones.
    if (!order.length) return list
    const rank = (id: string) => {
      const index = order.indexOf(id)
      return index < 0 ? Number.MAX_SAFE_INTEGER : index
    }
    return [...list].sort((a, b) => rank(a.id) - rank(b.id))
  }, [modules, canIssue, canAccessManagement, order])

  // Filter modules based on search query and category
  const filteredModules = useMemo(() => {
    return resolvedModules.filter((mod) => {
      // Category filter
      if (activeCategory !== 'all' && mod.category !== activeCategory) {
        return false
      }
      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase()
        const matchTitle = mod.label.toLowerCase().includes(query)
        const matchDesc = mod.description.toLowerCase().includes(query)
        const matchCat = mod.categoryName.toLowerCase().includes(query)
        const matchShortcuts = mod.shortcuts.some((s) => s.label.toLowerCase().includes(query))
        return matchTitle || matchDesc || matchCat || matchShortcuts
      }
      return true
    })
  }, [resolvedModules, activeCategory, searchQuery])

  // Dragging needs the full grid: with a filter on, a card would jump to a
  // place the administrator cannot see.
  const canReorder =
    (isSysAdmin || branding.launcherUserReorder) &&
    !searchQuery.trim() &&
    activeCategory === 'all' &&
    filteredModules.length > 1

  const saveOrder = async (next: string[]) => {
    const previous = order
    setOrder(next)
    try {
      await api.put('/auth/launcher-order/', { order: next })
    } catch {
      setOrder(previous)
      toast('ذخیره‌ی ترتیث کارت‌ها انجام نشد', 'error')
    }
  }

  const moveCard = (fromId: string, toId: string) => {
    if (!fromId || fromId === toId) return
    const ids = resolvedModules.map((m) => m.id)
    const from = ids.indexOf(fromId)
    const to = ids.indexOf(toId)
    if (from < 0 || to < 0) return
    const [moved] = ids.splice(from, 1)
    ids.splice(to, 0, moved)
    // Keep any saved id this view does not show, after the visible ones.
    const extra = order.filter((id) => !ids.includes(id))
    void saveOrder([...ids, ...extra])
  }

  const systemsAvailable = resolvedModules.length
  const statusText = loading
    ? 'در حال بررسی سامانه‌ها'
    : systemsAvailable > 0
      ? 'همه سامانه‌ها در دسترس هستند'
      : 'سامانه‌ای در دسترس نیست'

  return (
    <div className="flex min-h-full flex-1 flex-col" dir="rtl">
      <main className="mx-auto w-full max-w-[1520px] flex-1 px-4 pt-5 sm:px-6 lg:px-8">
        {/* ── Banner ───────────────────────────────────────────────────── */}
        <section className="kkt-hero" aria-labelledby="kkt-hero-title">
          <div
            className="kkt-hero__art"
            aria-hidden="true"
            style={{ backgroundImage: `url("${heroImageUrl}")` }}
          />
          <div className="kkt-hero__copy">
            <h2
              id="kkt-hero-title"
              className="m-0 text-[clamp(22px,2.6vw,34px)] font-extrabold leading-relaxed text-nx-navy"
            >
              {greeting}، {userFullName} عزیز
            </h2>
          </div>

          {/* Search + category filters — docked inside the banner so the hero
              and the launcher controls read as a single surface. */}
          <div className="kkt-toolbar">
            <div className="kkt-search">
              <Search className="kkt-search__icon" aria-hidden="true" />
              <input
                type="text"
                className={inputClass}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی سریع ماژول‌ها، خدمات، گزارش‌ها و ابزارها..."
                aria-label="جستجوی ماژول‌ها"
              />
              {searchQuery && (
                <button type="button" className="kkt-search__clear" onClick={() => setSearchQuery('')} title="پاک کردن جستجو">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <SegmentedTabs
              label="دسته‌بندی سامانه‌ها"
              className="kkt-categories"
              style={{ '--lg-tab-width': '118px' } as React.CSSProperties}
              value={activeCategory}
              onChange={(value) => setActiveCategory(value as CategoryType)}
              items={CATEGORY_TABS}
            />
          </div>
        </section>

        {/* ── Modules grid ─────────────────────────────────────────────── */}
        {loading ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="در حال بارگذاری سامانه‌ها">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-[236px]" />
            ))}
          </div>
        ) : filteredModules.length === 0 ? (
          <EmptyState
            className="mt-5"
            icon={Layers}
            title="سامانه‌ای با این مشخصات یافت نشد"
            description="عبارت جستجو یا فیلتر دسته‌بندی را تغییر دهید، یا با مدیر سیستم تماس بگیرید."
            action={
              searchQuery ? (
                <Button variant="secondary" size="sm" onClick={() => setSearchQuery('')}>
                  پاک کردن جستجو
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {canReorder && (
              <p className="col-span-full flex items-center gap-1.5 text-[11px] text-nx-muted dark:text-nx-mist">
                <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                برای تغییر ترتیب کارت‌ها، کارت را بکشید و روی کارت دیگر رها کنید.
              </p>
            )}
            {filteredModules.map((mod) => {
              const IconComponent = mod.icon
              return (
                <div
                  key={mod.id}
                  draggable={canReorder}
                  onDragStart={(e) => {
                    if (!canReorder) return
                    draggedRef.current = true
                    setDraggingId(mod.id)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', mod.id)
                  }}
                  onDragOver={(e) => {
                    if (!canReorder) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                  }}
                  onDrop={(e) => {
                    if (!canReorder) return
                    e.preventDefault()
                    moveCard(e.dataTransfer.getData('text/plain') || draggingId || '', mod.id)
                    setDraggingId(null)
                  }}
                  onDragEnd={() => {
                    setDraggingId(null)
                    window.setTimeout(() => {
                      draggedRef.current = false
                    }, 0)
                  }}
                  className={canReorder ? 'kkt-draggable' : undefined}
                  data-dragging={draggingId === mod.id ? 'true' : undefined}
                >
                <Surface
                  as="article"
                  padding="none"
                  className="kkt-accent-card flex h-full flex-col p-4"
                  style={{ '--accent': mod.accent } as React.CSSProperties}
                  onClick={() => handleModuleClick(mod.route)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Chip>{mod.categoryName}</Chip>
                    <div className="flex items-center gap-1.5">
                      {canReorder && (
                        <GripVertical
                          className="h-3.5 w-3.5 shrink-0 text-nx-muted dark:text-nx-mist"
                          aria-hidden="true"
                        />
                      )}
                      <StatusPill tone="success" dot>
                        {mod.badgeText}
                      </StatusPill>
                    </div>
                  </div>

                  <div className="flex-1">
                    <div className="mt-4 mb-2.5 flex items-center gap-3">
                      <div className="kkt-accent-tile">
                        <IconComponent aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold leading-7 text-nx-navy dark:text-white">{mod.label}</h3>
                        <p className="mt-1 text-[11px] leading-6 text-nx-muted dark:text-nx-mist">{mod.sublabel}</p>
                      </div>
                    </div>

                    <p className="mb-3 min-h-[40px] text-xs leading-7 text-nx-muted dark:text-nx-mist">
                      {mod.description}
                    </p>
                  </div>

                  {mod.shortcuts && mod.shortcuts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 border-t border-nx-border pt-3 dark:border-nx-navy-border">
                      {mod.shortcuts.map((sc, idx) => (
                        <Button
                          key={idx}
                          variant="secondary"
                          size="sm"
                          className="text-[11px]"
                          onClick={(e) => {
                            e.stopPropagation()
                            navigate(sc.route)
                          }}
                        >
                          {sc.label}
                        </Button>
                      ))}
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-nx-border pt-3 dark:border-nx-navy-border">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="font-bold"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleModuleClick(mod.route)
                      }}
                    >
                      <span>ورود به سامانه</span>
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <span className="whitespace-nowrap text-[10px] text-nx-muted dark:text-nx-mist">مجوز دسترسی فعال</span>
                  </div>
                </Surface>
                </div>
              )
            })}
          </div>
        )}
      </main>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <div className="mx-auto w-full max-w-[1520px] px-4 pb-6 pt-5 sm:px-6 lg:px-8">
        <Surface className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex items-center gap-3">
            <img src="/brand/nexivo-mark.png" alt="" className="h-9 w-auto object-contain" />
            <div className="text-center">
              <span className="block text-base font-extrabold text-nx-navy dark:text-white">Nexivo</span>
              <span className="mt-0.5 block text-[10px] text-nx-muted dark:text-nx-mist">
                From Data to Intelligence
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center divide-x divide-nx-border dark:divide-nx-navy-border">
            <div className="flex items-center gap-2 px-4 first:ps-0 last:pe-0">
              <Server className="h-4 w-4 text-nx-blue" aria-hidden="true" />
              <div>
                <span className="block text-[11px] font-bold text-nx-navy dark:text-white">وضعیت سامانه‌ها</span>
                <span
                  className={
                    !loading && systemsAvailable > 0
                      ? 'mt-0.5 block text-[10px] text-nx-teal-ink dark:text-nx-teal'
                      : 'mt-0.5 block text-[10px] text-nx-muted dark:text-nx-mist'
                  }
                >
                  {statusText}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 px-4 first:ps-0 last:pe-0">
              {canSeeOnlineList ? (
                <button
                  type="button"
                  onClick={() => setOnlineOpen(true)}
                  className="flex items-center gap-2 rounded-lg text-start transition-colors hover:bg-nx-blue/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-nx-blue/40"
                  title="مشاهده لیست کاربران آنلاین"
                >
                  <Users className="h-4 w-4 text-nx-blue" aria-hidden="true" />
                  <div>
                    <span className="block text-[11px] font-bold text-nx-navy dark:text-white">کاربران آنلاین</span>
                    <span className="mt-0.5 block text-[10px] text-nx-muted dark:text-nx-mist">
                      {onlineUsers === null ? '—' : `${faDigits(onlineUsers)} نفر`}
                    </span>
                  </div>
                </button>
              ) : (
                <>
                  <Users className="h-4 w-4 text-nx-blue" aria-hidden="true" />
                  <div>
                    <span className="block text-[11px] font-bold text-nx-navy dark:text-white">کاربران آنلاین</span>
                    <span className="mt-0.5 block text-[10px] text-nx-muted dark:text-nx-mist">
                      {onlineUsers === null ? '—' : `${faDigits(onlineUsers)} نفر`}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 px-4 first:ps-0 last:pe-0">
              <Clock className="h-4 w-4 text-nx-blue" aria-hidden="true" />
              <div>
                <span className="block text-[11px] font-bold text-nx-navy dark:text-white">نسخه نرم‌افزار</span>
                <span className="mt-0.5 block text-[10px] text-nx-muted dark:text-nx-mist">1.5</span>
              </div>
            </div>
          </div>

          <p className="text-sm font-medium text-nx-muted dark:text-nx-mist">با نکسیوو، هوشمندانه تصمیم بگیرید</p>
        </Surface>
      </div>

      {canSeeOnlineList && (
        <Dialog
          open={onlineOpen}
          onOpenChange={(open) => {
            setOnlineOpen(open)
            if (open) {
              setOnlineLoading(true)
              api.get('/auth/online-users/')
                .then((res) => {
                  setOnlineUsers(typeof res.data?.count === 'number' ? res.data.count : null)
                  setOnlineList(Array.isArray(res.data?.users) ? res.data.users : [])
                })
                .catch(() => setOnlineList([]))
                .finally(() => setOnlineLoading(false))
            }
          }}
          title="کاربران آنلاین سامانه"
          size="md"
          footer={<Button variant="secondary" onClick={() => setOnlineOpen(false)}>بستن</Button>}
        >
          {onlineLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : onlineList.length === 0 ? (
            <EmptyState icon={Users} title="کاربر آنلاینی وجود ندارد" />
          ) : (
            <ul className="divide-y divide-nx-border dark:divide-nx-navy-border">
              {onlineList.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-nx-navy dark:text-white">{item.name}</p>
                    <p className="mt-0.5 text-[11px] text-nx-muted dark:text-nx-mist">
                      {[ROLE_LABEL[item.role] || item.role, item.division, item.team].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-nx-muted dark:text-nx-mist">
                    {item.last_seen_at ? formatJalaliDateTime(item.last_seen_at) : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Dialog>
      )}
    </div>
  )
}
