import React from 'react'
import {
  PieChart,
  LayoutDashboard,
  Plus,
  FileText,
  CreditCard,
  Gauge,
  Users,
  Briefcase,
  Target,
  TrendingUp,
  Calendar,
  Megaphone,
  MessageSquare,
  Inbox,
  Mail,
  FileSignature,
  Bell,
  BellRing,
  CalendarDays,
  Plane,
  ClipboardList,
  FolderLock,
  BookOpen,
  Settings,
  ShoppingCart,
  Receipt,
  RotateCcw,
  Clock,
  Building2,
  Wallet,
  Star,
  UserPlus,
  Truck,
  GraduationCap,
} from 'lucide-react'

export interface NavItem {
  to: string
  icon: React.ElementType
  label: string
  end?: boolean
}

export interface NavSection {
  id: string
  label: string
  items: NavItem[]
}

export const ERP_NAV_SECTIONS: NavSection[] = [
  {
    id: 'bi',
    label: 'داشبورد',
    items: [
      { to: '/erp/management', icon: PieChart, label: 'داشبورد مدیریتی', end: true },
    ],
  },
  {
    id: 'finance',
    label: 'مالی',
    items: [
      { to: '/erp/billing', icon: LayoutDashboard, label: 'داشبورد مالی', end: true },
      { to: '/erp/billing/issue', icon: Plus, label: 'صدور صورت‌حساب' },
      { to: '/erp/billing/invoices', icon: FileText, label: 'صورت‌حساب‌ها' },
      { to: '/erp/billing/payments', icon: CreditCard, label: 'پرداخت‌ها' },
      { to: '/erp/billing/performance', icon: Gauge, label: 'عملکرد' },
      { to: '/erp/billing/payers', icon: Users, label: 'مشتریان' },
      { to: '/erp/billing/suppliers', icon: Truck, label: 'تأمین‌کنندگان' },
      { to: '/erp/billing/services', icon: Briefcase, label: 'خدمات' },
    ],
  },
  {
    id: 'crm',
    label: 'CRM',
    items: [
      { to: '/erp/crm', icon: Users, label: 'داشبورد CRM', end: true },
      { to: '/erp/crm/leads', icon: Target, label: 'سرنخ‌ها' },
      { to: '/erp/crm/opportunities', icon: TrendingUp, label: 'فرصت‌ها' },
      { to: '/erp/crm/activities', icon: Calendar, label: 'فعالیت‌ها' },
      { to: '/erp/crm/campaigns', icon: Megaphone, label: 'کمپین‌ها' },
      { to: '/erp/crm/sms', icon: MessageSquare, label: 'پیامک‌ها' },
    ],
  },
  {
    id: 'sales',
    label: 'فروش',
    items: [
      { to: '/erp/sales', icon: TrendingUp, label: 'داشبورد فروش', end: true },
      { to: '/erp/sales/quotations', icon: FileText, label: 'پیش‌فاکتورها' },
      { to: '/erp/sales/orders', icon: ShoppingCart, label: 'سفارش‌های فروش' },
      { to: '/erp/sales/invoices', icon: Receipt, label: 'فاکتورهای فروش' },
      { to: '/erp/sales/returns', icon: RotateCcw, label: 'برگشتی‌های فروش' },
    ],
  },
  {
    id: 'office',
    label: 'اداری',
    items: [
      { to: '/erp/office', icon: Inbox, label: 'میزکار اداری', end: true },
      { to: '/erp/office/correspondence', icon: Mail, label: 'نامه‌ها' },
      { to: '/erp/office/circulars', icon: BookOpen, label: 'بخش‌نامه‌ها' },
      { to: '/erp/office/operational-docs', icon: FolderLock, label: 'اسناد عملیاتی' },
      { to: '/erp/office/reminders', icon: BellRing, label: 'یادآورها' },
      { to: '/erp/office/boards', icon: ClipboardList, label: 'بردهای وظایف' },
      { to: '/erp/office/contracts', icon: FileSignature, label: 'قراردادها' },
      { to: '/erp/office/leave', icon: CalendarDays, label: 'مرخصی' },
      { to: '/erp/office/missions', icon: Plane, label: 'ماموریت' },
      { to: '/erp/office/calendar', icon: CalendarDays, label: 'تقویم اداری' },
      { to: '/erp/office/meetings', icon: ClipboardList, label: 'جلسات و صورت‌جلسه‌ها' },
    ],
  },
  {
    id: 'hr',
    label: 'منابع انسانی',
    items: [
      { to: '/erp/hr', icon: Users, label: 'داشبورد منابع انسانی', end: true },
      { to: '/erp/hr/employees', icon: Users, label: 'کارکنان' },
      { to: '/erp/hr/attendance', icon: Clock, label: 'حضور و غیاب' },
      { to: '/erp/hr/leave', icon: Calendar, label: 'مرخصی' },
      { to: '/erp/hr/payroll', icon: Wallet, label: 'حقوق و دستمزد' },
      { to: '/erp/hr/evaluations', icon: Star, label: 'ارزیابی عملکرد' },
      { to: '/erp/hr/recruitment', icon: UserPlus, label: 'استخدام' },
      { to: '/erp/hr/departments', icon: Building2, label: 'بخش‌ها' },
      { to: '/erp/hr/leave-types', icon: Calendar, label: 'انواع مرخصی' },
    ],
  },
  {
    id: 'notifications',
    label: 'اعلانات',
    items: [
      { to: '/erp/notifications', icon: Bell, label: 'اعلانات' },
    ],
  },
  {
    id: 'settings',
    label: 'تنظیمات',
    items: [
      { to: '/erp/settings', icon: Settings, label: 'تنظیمات' },
    ],
  },
  {
    id: 'training',
    label: 'آموزش',
    items: [
      { to: '/erp/training', icon: GraduationCap, label: 'مرکز آموزش' },
    ],
  },
]

/**
 * Dynamically filter navigation sections based on:
 * 1. Organization module entitlements (accessible_modules)
 * 2. User role and granular permission flags
 */
export function getFilteredNavSections(user: any): NavSection[] {
  if (!user) return []

  const isSuperUser = Boolean(user.is_superuser)
  const isSysAdmin = user.role === 'admin' || isSuperUser
  const isCeo = user.role === 'ceo'
  const isBoardOrShareholder = user.role === 'shareholder' || user.role === 'chairman'
  const isFinanceRole = user.role === 'finance'
  const isSalesRole = user.role === 'sales' || user.department === 'sales'

  // Organization-level module entitlements. Being a system administrator is
  // not a licence for a module the organization does not have: Settings is the
  // single switch, so a module turned off there is hidden for admins too.
  const accessibleModules: string[] = user.accessible_modules || []
  const hasModule = (slug: string) => accessibleModules.includes(slug)

  const hasFinanceModule = !isBoardOrShareholder && (hasModule('finance') || hasModule('billing'))
  const hasCrmModule = !isBoardOrShareholder && hasModule('crm')
  const hasOfficeModule = hasModule('office') || isBoardOrShareholder
  const hasBiModule = hasModule('bi_dashboard') || hasModule('bi')
  const hasSalesModule = !isBoardOrShareholder && hasModule('sales')
  const hasHrModule = !isBoardOrShareholder && hasModule('hr')

  // User-level permission checks
  const canViewFinance =
    hasFinanceModule &&
    (isSysAdmin || isCeo || isFinanceRole || Boolean(user.permissions?.view))
  const canIssue =
    hasFinanceModule &&
    (isSysAdmin || isCeo || Boolean(user.permissions?.issue))
  const canManageFinanceSettings =
    hasFinanceModule &&
    (isSysAdmin || isCeo || Boolean(user.permissions?.manage_settings))

  const canAccessCrm =
    hasCrmModule &&
    (isSysAdmin || isCeo || isSalesRole || Boolean(user.permissions?.crm_view || user.permissions?.crm))
  const canAccessOffice = hasOfficeModule
  const canAccessSales = hasSalesModule
  const canAccessHr = hasHrModule
  const canAccessManagement =
    (isSysAdmin || isCeo || Boolean(user.permissions?.view_management)) && hasBiModule
  const canAccessSettings = isSysAdmin

  const sections: NavSection[] = []

  // 1. BI / Executive Management Dashboard
  if (canAccessManagement) {
    sections.push({
      id: 'bi',
      label: 'داشبورد',
      items: [
        { to: '/erp/management', icon: PieChart, label: 'داشبورد مدیریتی', end: true },
      ],
    })
  }

  // 2. Finance
  if (canViewFinance) {
    const financeItems: NavItem[] = [
      { to: '/erp/billing', icon: LayoutDashboard, label: 'داشبورد مالی', end: true },
    ]
    if (canIssue) {
      financeItems.push({ to: '/erp/billing/issue', icon: Plus, label: 'صدور صورت‌حساب' })
    }
    financeItems.push(
      { to: '/erp/billing/invoices', icon: FileText, label: 'صورت‌حساب‌ها' },
      { to: '/erp/billing/payments', icon: CreditCard, label: 'پرداخت‌ها' },
      { to: '/erp/billing/performance', icon: Gauge, label: 'عملکرد' },
      { to: '/erp/billing/payers', icon: Users, label: 'مشتریان' },
      { to: '/erp/billing/suppliers', icon: Truck, label: 'تأمین‌کنندگان' }
    )
    if (canManageFinanceSettings) {
      financeItems.push({ to: '/erp/billing/services', icon: Briefcase, label: 'خدمات' })
    }
    sections.push({
      id: 'finance',
      label: 'مالی',
      items: financeItems,
    })
  }

  // 3. CRM
  if (canAccessCrm) {
    sections.push({
      id: 'crm',
      label: 'CRM',
      items: [
        { to: '/erp/crm', icon: Users, label: 'داشبورد CRM', end: true },
        { to: '/erp/crm/leads', icon: Target, label: 'سرنخ‌ها' },
        { to: '/erp/crm/opportunities', icon: TrendingUp, label: 'فرصت‌ها' },
        { to: '/erp/crm/activities', icon: Calendar, label: 'فعالیت‌ها' },
        { to: '/erp/crm/campaigns', icon: Megaphone, label: 'کمپین‌ها' },
        { to: '/erp/crm/sms', icon: MessageSquare, label: 'پیامک‌ها' },
      ],
    })
  }

  // 4. Sales (module entitlement `sales`)
  if (canAccessSales) {
    sections.push({
      id: 'sales',
      label: 'فروش',
      items: [
        { to: '/erp/sales', icon: TrendingUp, label: 'داشبورد فروش', end: true },
        { to: '/erp/sales/quotations', icon: FileText, label: 'پیش‌فاکتورها' },
        { to: '/erp/sales/orders', icon: ShoppingCart, label: 'سفارش‌های فروش' },
        { to: '/erp/sales/invoices', icon: Receipt, label: 'فاکتورهای فروش' },
        { to: '/erp/sales/returns', icon: RotateCcw, label: 'برگشتی‌های فروش' },
      ],
    })
  }

  // 5. Office
  if (canAccessOffice) {
    const canViewOperationalDocs =
      !isBoardOrShareholder &&
      (isSysAdmin ||
        isCeo ||
        Boolean(user.permissions?.view_operational_docs) ||
        Boolean(user.permissions?.manage_operational_docs))

    const officeItems: NavItem[] = [
      { to: '/erp/office', icon: Inbox, label: 'میزکار اداری', end: true },
      { to: '/erp/office/correspondence', icon: Mail, label: 'نامه‌ها' },
    ]
    if (!isBoardOrShareholder) {
      officeItems.push({ to: '/erp/office/circulars', icon: BookOpen, label: 'بخش‌نامه‌ها' })
    }
    if (canViewOperationalDocs) {
      officeItems.push({ to: '/erp/office/operational-docs', icon: FolderLock, label: 'اسناد عملیاتی' })
    }
    officeItems.push({ to: '/erp/office/reminders', icon: BellRing, label: 'یادآورها' })
    officeItems.push({ to: '/erp/office/boards', icon: ClipboardList, label: 'بردهای وظایف' })
    if (!isBoardOrShareholder) {
      officeItems.push({ to: '/erp/office/contracts', icon: FileSignature, label: 'قراردادها' })
    }
    officeItems.push({ to: '/erp/office/leave', icon: CalendarDays, label: 'مرخصی' })
    officeItems.push({ to: '/erp/office/missions', icon: Plane, label: 'ماموریت' })
    officeItems.push({ to: '/erp/office/calendar', icon: CalendarDays, label: 'تقویم اداری' })
    officeItems.push({ to: '/erp/office/meetings', icon: ClipboardList, label: 'جلسات و صورت‌جلسه‌ها' })

    sections.push({
      id: 'office',
      label: 'اداری',
      items: officeItems,
    })
  }

  // 6. HR (module entitlement `hr`)
  if (canAccessHr) {
    sections.push({
      id: 'hr',
      label: 'منابع انسانی',
      items: [
        { to: '/erp/hr', icon: Users, label: 'داشبورد منابع انسانی', end: true },
        { to: '/erp/hr/employees', icon: Users, label: 'کارکنان' },
        { to: '/erp/hr/attendance', icon: Clock, label: 'حضور و غیاب' },
        { to: '/erp/hr/leave', icon: Calendar, label: 'مرخصی' },
        { to: '/erp/hr/payroll', icon: Wallet, label: 'حقوق و دستمزد' },
        { to: '/erp/hr/evaluations', icon: Star, label: 'ارزیابی عملکرد' },
        { to: '/erp/hr/recruitment', icon: UserPlus, label: 'استخدام' },
        { to: '/erp/hr/departments', icon: Building2, label: 'بخش‌ها' },
        { to: '/erp/hr/leave-types', icon: Calendar, label: 'انواع مرخصی' },
      ],
    })
  }

  // 7. Notifications (General for all authenticated users)
  sections.push({
    id: 'notifications',
    label: 'اعلانات',
    items: [
      { to: '/erp/notifications', icon: Bell, label: 'اعلانات' },
    ],
  })

  // 8. Settings (Exclusively System Admin)
  if (canAccessSettings) {
    sections.push({
      id: 'settings',
      label: 'تنظیمات',
      items: [
        { to: '/erp/settings', icon: Settings, label: 'تنظیمات' },
      ],
    })
  }

  // 9. Training Center — always the last entry of the ERP list (module `training`)
  if (hasModule('training')) {
    sections.push({
      id: 'training',
      label: 'آموزش',
      items: [
        { to: '/erp/training', icon: GraduationCap, label: 'مرکز آموزش' },
      ],
    })
  }

  return sections
}

/**
 * Determine the user's default/primary ERP landing page so they land on an authorized dashboard
 * instead of an unauthorized section that throws a 403 error.
 */
export function getDefaultERPPath(user: any): string {
  const sections = getFilteredNavSections(user)

  // 1. If user can see Management dashboard, default to /erp/management
  const biSection = sections.find((s) => s.id === 'bi')
  if (biSection && biSection.items.length > 0) {
    return biSection.items[0].to
  }

  // 2. If user can see Finance, default to /erp/billing
  const financeSection = sections.find((s) => s.id === 'finance')
  if (financeSection && financeSection.items.length > 0) {
    return financeSection.items[0].to
  }

  // 3. If user can see CRM, default to /erp/crm
  const crmSection = sections.find((s) => s.id === 'crm')
  if (crmSection && crmSection.items.length > 0) {
    return crmSection.items[0].to
  }

  // 4. If user can see Office, default to /erp/office
  const officeSection = sections.find((s) => s.id === 'office')
  if (officeSection && officeSection.items.length > 0) {
    return officeSection.items[0].to
  }

  // 5. First item of any available section, or /launcher
  if (sections.length > 0 && sections[0].items.length > 0) {
    return sections[0].items[0].to
  }

  return '/launcher'
}

/**
 * Check whether a user is permitted to navigate to a specific ERP path.
 */
export function canUserAccessERPPath(user: any, path: string): boolean {
  if (!user) return false
  const cleanPath = path.replace(/\/$/, '')
  if (cleanPath === '/erp/profile' || cleanPath === '/erp/notifications') return true

  const sections = getFilteredNavSections(user)
  for (const section of sections) {
    for (const item of section.items) {
      if (item.end ? cleanPath === item.to : cleanPath.startsWith(item.to)) {
        return true
      }
    }
  }
  return false
}
