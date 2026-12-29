import { useState, useEffect, useRef, useCallback } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import api from '../api/client'
import { useToast } from '../components/Toast'
import { useBrandingStore, BRAND_DEFAULTS, DEFAULT_MARK, applyBranding } from '../store/brandingStore'
import {
  Puzzle, Users, Building2, FolderTree, Settings,
  ChevronDown, ChevronRight, Plus, Pencil, Trash2, Check,
  Zap, Save, RefreshCw,
  Palette, Upload, RotateCcw, FileText, Inbox, MessageSquare, Type, LayoutTemplate, Maximize2, LayoutGrid,
  ArrowLeftRight, BarChart3, Boxes, BrainCircuit, Briefcase, Factory, HandCoins, ShoppingCart, Sparkles, TrendingUp, Workflow, Wrench, GraduationCap
} from 'lucide-react'
import BillingLetterheadTab from './BillingLetterheadTab'
import AdminSettingsPage from './AdminSettingsPage'
import SecretariatPanel from './office/SecretariatPanel'
import { officeApi, OfficeMeta } from '../api/office'
import SmsSettingsPanel from '../components/SmsSettingsPanel'
import FontsTab from '../components/FontsTab'
import ReportDesignerTab from './billing/ReportDesignerTab'
import UpdatesTab from './settings/UpdatesTab'
import LauncherSettingsTab from './LauncherSettingsTab'
import { confirmAction } from '../components/ConfirmDialog'
import { useActionLock } from '../lib/useActionLock'
import {
  Select, Button, Dialog, SegmentedTabs, Surface, Switch, EmptyState, Field, Skeleton, Spinner,
  SearchInput, PageHeader, inputClass,
} from '../components/ui'

// ─── Module Management ────────────────────────────────────────────

interface AllModule {
  id: string
  label: string
}

interface CompanyModules {
  id: number
  enabled_modules: string[]
  all_modules: AllModule[]
}

const MODULE_ICONS: Record<string, React.ElementType> = {
  bi_dashboard: Zap,
  finance: HandCoins,
  crm: Users,
  office: Inbox,
  orbit: MessageSquare,
  messaging: MessageSquare,
  db_manager: Building2,
  datasets: FolderTree,
  settings: Settings,
  manufacturing: Factory,
  inventory: Boxes,
  workflow: Workflow,
  purchasing: ShoppingCart,
  sales: TrendingUp,
  trading: ArrowLeftRight,
  service_sales: HandCoins,
  service_management: Wrench,
  hr: Briefcase,
  reporting: BarChart3,
  ai_insights: Sparkles,
  llm: BrainCircuit,
  training: GraduationCap,
}

const MODULE_DESCRIPTIONS: Record<string, string> = {
  bi_dashboard: 'داشبوردها و نمودارهای هوشمند',
  finance: 'صورتحساب، پرداخت‌ها و مدیریت مالی',
  crm: 'مدیریت ارتباط با مشتریان',
  office: 'اتوماسیون اداری، نامه‌ها و کارتابل',
  orbit: 'پیام‌رسان سازمانی نکسِیو اوربیت (Orbit)، چت تیمی و پیوست اسناد',
  messaging: 'پیام‌رسان سازمانی نکسِیو اوربیت (Orbit)، چت تیمی و پیوست اسناد',
  db_manager: 'مدیریت پایگاه داده و جداول',
  datasets: 'آپلود و مدیریت داده‌ها',
  settings: 'تنظیمات سازمان و ماژول‌ها',
  manufacturing: 'تولید، خطوط ساخت و برنامهٔ مونتاژ',
  inventory: 'انبارها، موجودی کالا و گردش انبار',
  workflow: 'گردش کار، تأیید چندمرحله‌ای و اتوماسیون فرایندها',
  purchasing: 'سفارش خرید، تأمین‌کنندگان و رسید کالا',
  sales: 'فروش، پیش‌فاکتور و سفارش مشتریان',
  trading: 'خرید و فروش کالا و معاملات تجاری',
  service_sales: 'فروش خدمات و قراردادهای پشتیبانی',
  service_management: 'خدمات پس از فروش، قرارداد، گارانتی و تعمیرات',
  hr: 'کارکنان، حضور و غیاب، مرخصی و حقوق',
  reporting: 'گزارش‌ها، شاخص‌ها و گزارش‌های زمان‌بندی‌شده',
  ai_insights: 'پیش‌بینی روند و پرسش هوشمند از داده‌ها',
  llm: 'دروازهٔ مدل‌های زبانی و کلیدهای هوش مصنوعی',
  training: 'مرکز آموزش و راهنمای کاربری بر اساس نقش',
}

function ModuleManagementTab() {
  const { toast } = useToast()
  const [companies, setCompanies] = useState<Array<{ id: number; name: string }>>([])
  const [selectedCompany, setSelectedCompany] = useState<number | null>(null)
  const [companyModules, setCompanyModules] = useState<CompanyModules | null>(null)
  const [loading, setLoading] = useState(true)
  const [savingModuleId, setSavingModuleId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const updateUser = useAuthStore((s) => s.updateUser)

  const fetchCompanies = useCallback(async () => {
    try {
      const res = await api.get('/auth/companies/')
      setCompanies(res.data)
      if (res.data.length > 0) {
        setSelectedCompany(res.data[0].id)
      }
    } catch {
      toast('خطا در دریافت شرکت‌ها', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  const fetchCompanyModules = useCallback(async (companyId: number) => {
    try {
      const res = await api.get(`/auth/companies/${companyId}/modules/`)
      setCompanyModules(res.data)
    } catch {
      toast('خطا در دریافت ماژول‌ها', 'error')
    }
  }, [toast])

  useEffect(() => {
    void fetchCompanies()
  }, [fetchCompanies])

  useEffect(() => {
    if (selectedCompany) {
      void fetchCompanyModules(selectedCompany)
    }
  }, [selectedCompany, fetchCompanyModules])

  const toggleModule = async (moduleId: string) => {
    if (!companyModules || !selectedCompany || savingModuleId) return
    const previous = companyModules
    const current = companyModules.enabled_modules
    const isEnabled = current.includes(moduleId)
    if (isEnabled) {
      const label = companyModules.all_modules.find((m) => m.id === moduleId)?.label ?? moduleId
      const ok = await confirmAction({
        message: `با خاموش کردن «${label}» این ماژول از منوی همهٔ کاربران این شرکت حذف می‌شود. ادامه می‌دهید؟`,
      })
      if (!ok) return
    }
    const updated = isEnabled
      ? current.filter((m) => m !== moduleId)
      : [...current, moduleId]
    setCompanyModules({ ...companyModules, enabled_modules: updated })
    setSavingModuleId(moduleId)
    try {
      const res = await api.put(`/auth/companies/${selectedCompany}/modules/`, {
        enabled_modules: updated,
      })
      if (res.data?.enabled_modules) setCompanyModules(res.data)
      // The sidebar builds its menu from accessible_modules in the stored
      // user, which is written once at login. Refresh it, or the module you
      // just switched off stays in the menu until the next login.
      try {
        const profile = await api.get('/auth/profile/')
        updateUser(profile.data)
      } catch {
        // The module list above is saved already; a stale menu is the only cost.
      }
      toast(updated.includes(moduleId) ? 'ماژول فعال شد' : 'ماژول غیرفعال شد', 'success')
    } catch {
      setCompanyModules(previous)
      toast('خطا در ذخیره وضعیت ماژول', 'error')
    } finally {
      setSavingModuleId(null)
    }
  }

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  const allModules = companyModules?.all_modules ?? []
  const enabledCount = companyModules?.enabled_modules.length ?? 0
  const term = query.trim().toLowerCase()
  const visibleModules = allModules.filter(
    (mod) =>
      !term ||
      mod.label.toLowerCase().includes(term) ||
      (MODULE_DESCRIPTIONS[mod.id] || '').includes(term)
  )

  return (
    <div className="space-y-6">
      {/* Company Selector */}
      <Surface padding="lg">
        <h3 className="font-bold text-nx-navy dark:text-white mb-4">انتخاب شرکت</h3>
        {companies.length === 0 ? (
          <p className="text-nx-muted dark:text-nx-mist text-sm">هنوز شرکتی تعریف نشده. ابتدا در تب «ساختار سازمانی» شرکت ایجاد کنید.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {companies.map((c) => (
              <Button
                key={c.id}
                variant={selectedCompany === c.id ? 'primary' : 'secondary'}
                onClick={() => setSelectedCompany(c.id)}
              >
                {c.name}
              </Button>
            ))}
          </div>
        )}
      </Surface>

      {/* Module Grid */}
      {selectedCompany && companyModules && (
        <>
          <Surface padding="lg">
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h3 className="font-bold text-nx-navy dark:text-white">ماژول‌های فعال</h3>
                <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">
                  {enabledCount.toLocaleString('fa-IR')} از {allModules.length.toLocaleString('fa-IR')} ماژول فعال است · هر تغییر بلافاصله ذخیره می‌شود
                </p>
              </div>
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder="جستجوی ماژول…"
                ariaLabel="جستجوی ماژول"
                className="sm:max-w-xs"
              />
            </div>

            {visibleModules.length === 0 ? (
              <EmptyState
                icon={Puzzle}
                title="ماژولی با این نام پیدا نشد"
                description="نام دیگری را جستجو کنید یا جستجو را پاک کنید."
                action={<Button variant="secondary" onClick={() => setQuery('')}>پاک کردن جستجو</Button>}
              />
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleModules.map((mod) => {
                const Icon = MODULE_ICONS[mod.id] || Puzzle
                const description = MODULE_DESCRIPTIONS[mod.id] || ''
                const isEnabled = companyModules.enabled_modules.includes(mod.id)
                const busy = savingModuleId !== null
                return (
                  // One control: the whole card is the switch. The glyph inside
                  // only shows state, so a screen reader meets a single control.
                  <div
                    key={mod.id}
                    role="switch"
                    tabIndex={0}
                    aria-checked={isEnabled}
                    aria-labelledby={`module-label-${mod.id}`}
                    aria-describedby={description ? `module-desc-${mod.id}` : undefined}
                    aria-disabled={busy || undefined}
                    aria-busy={savingModuleId === mod.id || undefined}
                    className={`cursor-pointer rounded-xl border p-5 text-start transition-colors focus-visible:ring-2 focus-visible:ring-nx-blue/40 focus-visible:outline-none ${
                      busy ? 'cursor-progress opacity-70' : ''
                    } ${
                      isEnabled
                        ? 'border-nx-teal/40 bg-nx-teal/5 dark:border-nx-teal/40 dark:bg-nx-teal/10'
                        : 'border-nx-border bg-white hover:border-nx-mist dark:border-nx-navy-border dark:bg-nx-navy dark:hover:border-nx-muted'
                    }`}
                    onClick={() => {
                      if (!busy) void toggleModule(mod.id)
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return
                      event.preventDefault()
                      if (!busy) void toggleModule(mod.id)
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${
                          isEnabled ? 'bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal' : 'bg-nx-mist/20 text-nx-muted dark:bg-nx-navy-elevated dark:text-nx-mist'
                        }`}>
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p id={`module-label-${mod.id}`} className="truncate text-sm font-bold text-nx-navy dark:text-white">{mod.label}</p>
                          {description && (
                            <p id={`module-desc-${mod.id}`} className="mt-0.5 truncate text-xs text-nx-muted dark:text-nx-mist">{description}</p>
                          )}
                        </div>
                      </div>
                      {/* Decorative: the card takes the press and carries the state. */}
                      <span className="pointer-events-none flex shrink-0 items-center gap-2" aria-hidden="true">
                        {savingModuleId === mod.id && <Spinner size="sm" />}
                        <Switch checked={isEnabled} tabIndex={-1} />
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
            )}
          </Surface>

          {/* Info */}
          <Surface padding="md" className="border-nx-teal/20 bg-nx-teal/5 dark:border-nx-teal/20 dark:bg-nx-teal/10">
            <p className="text-sm text-nx-navy dark:text-nx-mist">
              <strong>نکته:</strong> ماژول‌های فعال‌شده برای کاربران این شرکت قابل مشاهده خواهند بود.
              کاربران فقط ماژول‌هایی را می‌بینند که هم در سطح شرکت فعال باشد و هم مطابق نقش کاربری دسترسی داشته باشند.
            </p>
          </Surface>
        </>
      )}
    </div>
  )
}

// ─── Organization Management (moved from OrganizationPage) ─────────

interface OrgUser {
  id: number
  username: string
  name: string
  role: string
}

interface Team {
  id: number
  name: string
  description: string
  manager: string | null
  manager_name: string | null
  member_count: number
  members: OrgUser[]
}

interface Division {
  id: number
  name: string
  description: string
  manager: string | null
  manager_name: string | null
  teams: Team[]
  employees: OrgUser[]
}

interface OrgCompany {
  id: number
  name: string
  description: string
  divisions: Division[]
  employees: OrgUser[]
}

interface UserOption {
  id: number
  username: string
  first_name: string
  last_name: string
  role: string
  company?: number | null
  team?: number | null
}

function OrganizationTab() {
  const { toast } = useToast()
  const [tree, setTree] = useState<OrgCompany[]>([])
  const [users, setUsers] = useState<UserOption[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [modalType, setModalType] = useState<'company' | 'division' | 'team' | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState({ name: '', description: '', manager: 0, company: 0, division: 0 })
  // The team whose members are open in the dialog, with the company it belongs to.
  const [memberTeam, setMemberTeam] = useState<{ team: Team; companyId: number } | null>(null)
  const [memberPick, setMemberPick] = useState('')
  const [memberBusy, setMemberBusy] = useState(false)
  const [nameError, setNameError] = useState('')
  const [nameAttempt, setNameAttempt] = useState(0)

  const fetchData = useCallback(async () => {
    try {
      const [treeRes, usersRes] = await Promise.all([
        api.get('/auth/org-tree/'),
        api.get('/auth/users/'),
      ])
      setTree(treeRes.data)
      setUsers(usersRes.data)
    } catch {
      toast('خطا در دریافت اطلاعات', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { void fetchData() }, [fetchData])

  const toggle = (key: string) => setExpanded((p) => ({ ...p, [key]: !p[key] }))

  const openCreate = (type: 'company' | 'division' | 'team', parentId?: number) => {
    setModalType(type)
    setEditingId(null)
    setForm({ name: '', description: '', manager: 0, company: type === 'division' ? parentId || 0 : 0, division: type === 'team' ? parentId || 0 : 0 })
  }

  const openEdit = (type: 'company' | 'division' | 'team', item: { id: number; name: string; description?: string; manager?: string | null }, parentId?: number) => {
    setModalType(type)
    setEditingId(item.id)
    const mgrUser = users.find((u) => u.username === item.manager)
    setForm({ name: item.name, description: item.description || '', manager: mgrUser?.id || 0, company: type === 'division' ? parentId || 0 : 0, division: type === 'team' ? parentId || 0 : 0 })
  }

  const handleSubmit = async () => {
    if (!form.name.trim()) { setNameError('نام را وارد کنید.'); setNameAttempt((n) => n + 1); toast('نام الزامی است', 'error'); return }
    setNameError('')
    try {
      const payload: Record<string, unknown> = { name: form.name, description: form.description }
      if (form.manager) payload.manager = form.manager
      if (modalType === 'company') {
        if (editingId) await api.put(`/auth/companies/${editingId}/`, payload)
        else await api.post('/auth/companies/', payload)
      } else if (modalType === 'division') {
        payload.company = form.company
        if (editingId) await api.put(`/auth/divisions/${editingId}/`, payload)
        else await api.post('/auth/divisions/', payload)
      } else if (modalType === 'team') {
        payload.division = form.division
        if (editingId) await api.put(`/auth/teams/${editingId}/`, payload)
        else await api.post('/auth/teams/', payload)
      }
      toast(editingId ? 'به‌روزرسانی شد' : 'ایجاد شد', 'success')
      setModalType(null)
      fetchData()
    } catch { toast('خطا در ذخیره', 'error') }
  }

  const { busy, runOnce } = useActionLock()

  /** A team holds its people through the user's own `team` field. */
  const setUserTeam = async (userId: number, teamId: number | null) => {
    setMemberBusy(true)
    try {
      await api.patch(`/auth/users/${userId}/`, { team: teamId })
      await fetchData()
      toast(teamId ? 'عضو به تیم افزوده شد' : 'عضو از تیم حذف شد', 'success')
    } catch {
      toast('خطا در تغییر اعضای تیم', 'error')
    } finally {
      setMemberBusy(false)
    }
  }

  // The dialog reads the team back from the fetched tree, so a change shows at once.
  const activeTeam = memberTeam
    ? tree
        .flatMap((company) => company.divisions)
        .flatMap((division) => division.teams)
        .find((team) => team.id === memberTeam.team.id) ?? memberTeam.team
    : null
  const candidates = memberTeam
    ? users.filter(
        (u) =>
          u.team !== memberTeam.team.id &&
          (!memberTeam.companyId || !u.company || u.company === memberTeam.companyId)
      )
    : []
  const handleDelete = (type: 'company' | 'division' | 'team', id: number, name: string) => runOnce(async () => {
    if (!(await confirmAction({ message: `آیا از حذف «${name}» اطمینان دارید؟` }))) return
    try {
      if (type === 'company') await api.delete(`/auth/companies/${id}/`)
      else if (type === 'division') await api.delete(`/auth/divisions/${id}/`)
      else await api.delete(`/auth/teams/${id}/`)
      toast('حذف شد', 'success')
      fetchData()
    } catch { toast('خطا در حذف', 'error') }
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-nx-navy dark:text-white">درخت سازمانی</h3>
        <Button icon={Building2} onClick={() => openCreate('company')}>
          شرکت جدید
        </Button>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : tree.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="هنوز شرکتی تعریف نشده"
          description="اولین شرکت را بسازید تا واحدها و تیم‌ها زیر آن قرار بگیرند."
          action={<Button onClick={() => openCreate('company')}>ایجاد اولین شرکت</Button>}
        />
      ) : (
        <Surface padding="none" className="overflow-hidden">
          <div className="divide-y divide-nx-mist/70 dark:divide-nx-navy">
            {tree.map((company) => {
              const compKey = `c${company.id}`
              const isCompOpen = expanded[compKey] !== false
              return (
                <div key={company.id}>
                  <div className="px-6 py-4 hover:bg-nx-cream/60 dark:hover:bg-nx-navy-elevated transition flex items-center justify-between">
                    <div className="flex items-center gap-3 cursor-pointer" onClick={() => toggle(compKey)}>
                      {isCompOpen ? <ChevronDown className="w-4 h-4 text-nx-muted dark:text-nx-mist" /> : <ChevronRight className="w-4 h-4 text-nx-muted dark:text-nx-mist" />}
                      <div className="w-8 h-8 bg-nx-blue/10 dark:bg-nx-blue rounded-lg flex items-center justify-center"><Building2 className="w-4 h-4 text-nx-blue dark:text-nx-blue" /></div>
                      <div>
                        <p className="text-sm font-bold text-nx-navy dark:text-white">{company.name}</p>
                        <p className="text-xs text-nx-muted dark:text-nx-mist">{company.divisions.length} واحد · {company.employees.length} کارمند مستقیم</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" icon={Plus} onClick={() => openCreate('division', company.id)} title="افزودن واحد" aria-label="افزودن واحد" />
                      <Button variant="ghost" size="sm" icon={Pencil} onClick={() => openEdit('company', company)} title="ویرایش شرکت" aria-label="ویرایش شرکت" />
                      <Button variant="ghost" size="sm" icon={Trash2} onClick={() => handleDelete('company', company.id, company.name)} disabled={busy} title="حذف شرکت" aria-label="حذف شرکت" />
                    </div>
                  </div>
                  {isCompOpen && (
                    <div className="mr-8">
                      {company.divisions.map((div) => {
                        const divKey = `d${div.id}`
                        const isDivOpen = expanded[divKey] === true
                        return (
                          <div key={div.id}>
                            <div className="px-6 py-3 hover:bg-nx-cream/60 dark:hover:bg-nx-navy-elevated transition flex items-center justify-between border-r-2 border-nx-blue/10 dark:border-nx-blue">
                              <div className="flex items-center gap-3 cursor-pointer" onClick={() => toggle(divKey)}>
                                {isDivOpen ? <ChevronDown className="w-3.5 h-3.5 text-nx-muted dark:text-nx-mist" /> : <ChevronRight className="w-3.5 h-3.5 text-nx-muted dark:text-nx-mist" />}
                                <div className="w-7 h-7 bg-nx-blue/10 dark:bg-nx-blue/30 rounded-lg flex items-center justify-center"><FolderTree className="w-3.5 h-3.5 text-nx-blue dark:text-nx-blue" /></div>
                                <div>
                                  <p className="text-sm font-medium text-nx-navy dark:text-white">{div.name}</p>
                                  <p className="text-[11px] text-nx-muted dark:text-nx-mist">{div.manager_name ? `مدیر: ${div.manager_name}` : 'بدون مدیر'} · {div.teams.length} تیم</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <Button variant="ghost" size="sm" icon={Plus} onClick={() => openCreate('team', div.id)} title="افزودن تیم" aria-label="افزودن تیم" />
                                <Button variant="ghost" size="sm" icon={Pencil} onClick={() => openEdit('division', div, company.id)} title="ویرایش واحد" aria-label="ویرایش واحد" />
                                <Button variant="ghost" size="sm" icon={Trash2} onClick={() => handleDelete('division', div.id, div.name)} disabled={busy} title="حذف واحد" aria-label="حذف واحد" />
                              </div>
                            </div>
                            {isDivOpen && (
                              <div className="mr-8">
                                {div.teams.map((team) => (
                                  <div key={team.id} className="px-6 py-2 hover:bg-nx-cream/60 dark:hover:bg-nx-navy-elevated transition flex items-center justify-between border-r-2 border-nx-blue/10 dark:border-nx-blue">
                                    <div className="flex items-center gap-3">
                                      <Users className="w-3.5 h-3.5 text-nx-teal-ink dark:text-nx-teal" />
                                      <div>
                                        <p className="text-xs font-medium text-nx-navy dark:text-nx-mist">{team.name}</p>
                                        <p className="text-[10px] text-nx-muted dark:text-nx-mist">{team.manager_name ? `سرپرست: ${team.manager_name}` : 'بدون سرپرست'} · {team.member_count} عضو</p>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <Button variant="ghost" size="sm" icon={Users} onClick={() => { setMemberTeam({ team, companyId: company.id }); setMemberPick('') }} title="اعضای تیم" aria-label={`اعضای تیم ${team.name}`} />
                                      <Button variant="ghost" size="sm" icon={Pencil} onClick={() => openEdit('team', team, div.id)} title="ویرایش تیم" aria-label="ویرایش تیم" />
                                      <Button variant="ghost" size="sm" icon={Trash2} onClick={() => handleDelete('team', team.id, team.name)} disabled={busy} title="حذف تیم" aria-label="حذف تیم" />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </Surface>
      )}

      {/* Modal */}
      <Dialog
        open={Boolean(modalType)}
        onOpenChange={(next) => {
          if (!next) setModalType(null)
        }}
        title={`${editingId ? 'ویرایش' : 'ایجاد'} ${modalType === 'company' ? 'شرکت' : modalType === 'division' ? 'واحد' : 'تیم'}`}
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModalType(null)}>
              انصراف
            </Button>
            <Button size="sm" icon={Check} onClick={handleSubmit}>
              {editingId ? 'ذخیره' : 'ایجاد'}
            </Button>
          </>
        }
      >
            <div className="space-y-4">
              <Field label="نام" required error={nameError} shakeKey={nameAttempt}>
                <input type="text" value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setNameError('') }} className={inputClass} />
              </Field>
              <Field label="توضیحات">
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className={`${inputClass} resize-none`} />
              </Field>
              <Field label="مدیر">
                <Select value={form.manager || ''} onChange={(e) => setForm({ ...form, manager: Number(e.target.value) })} className="min-w-0">
                  <option value="">انتخاب مدیر...</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>{u.first_name || u.last_name ? `${u.first_name} ${u.last_name}` : u.username} (@{u.username})</option>
                  ))}
                </Select>
              </Field>
            </div>
      </Dialog>
      {/* Team members */}
      <Dialog
        open={Boolean(memberTeam)}
        onOpenChange={(next) => {
          if (!next) {
            setMemberTeam(null)
            setMemberPick('')
          }
        }}
        title={`اعضای تیم ${activeTeam?.name ?? ''}`}
        size="md"
        footer={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setMemberTeam(null)
              setMemberPick('')
            }}
          >
            بستن
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {!activeTeam || activeTeam.members.length === 0 ? (
              <p className="text-xs text-nx-muted dark:text-nx-mist">هنوز عضوی در این تیم نیست.</p>
            ) : (
              activeTeam.members.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-nx-border px-3 py-2 dark:border-nx-navy-border"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-nx-navy dark:text-white">
                      {member.name || member.username}
                    </p>
                    <p className="text-[11px] text-nx-muted dark:text-nx-mist">@{member.username} · {member.role}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    onClick={() => void setUserTeam(member.id, null)}
                    disabled={memberBusy}
                    title="حذف از تیم"
                    aria-label={`حذف ${member.username} از تیم`}
                  />
                </div>
              ))
            )}
          </div>

          <Field label="افزودن عضو">
            <Select
              value={memberPick}
              onChange={(e) => setMemberPick(e.target.value)}
              className="min-w-0"
              disabled={memberBusy || candidates.length === 0}
            >
              <option value="">
                {candidates.length === 0 ? 'کاربری برای افزودن نمانده' : 'انتخاب کاربر...'}
              </option>
              {candidates.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.first_name || u.last_name ? `${u.first_name} ${u.last_name}` : u.username} (@{u.username})
                </option>
              ))}
            </Select>
          </Field>

          <Button
            size="sm"
            icon={Plus}
            loading={memberBusy}
            disabled={!memberPick || memberBusy}
            onClick={() => {
              if (memberPick) void setUserTeam(Number(memberPick), activeTeam?.id ?? null)
            }}
          >
            افزودن به تیم
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

// ─── Branding (logo + color schema, system-wide) ─────────────────

function BrandingTab() {
  const { toast } = useToast()
  const branding = useBrandingStore((s) => s.branding)
  const setBranding = useBrandingStore((s) => s.setBranding)
  const [orgName, setOrgName] = useState(branding.name || '')
  const [primary, setPrimary] = useState(branding.primaryColor)
  const [accent, setAccent] = useState(branding.accentColor)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(branding.logoUrl)
  const [logoError, setLogoError] = useState('')
  const [logoAttempt, setLogoAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  // The saved brand, kept aside so leaving the tab without a save can put it back.
  const savedBranding = useRef(branding)

  useEffect(() => {
    savedBranding.current = branding
  }, [branding])

  // Paint the picked colors at once, so the preview beside them is the truth.
  useEffect(() => {
    applyBranding({ ...savedBranding.current, primaryColor: primary, accentColor: accent, name: orgName.trim() || savedBranding.current.name })
  }, [primary, accent, orgName])

  useEffect(() => () => { applyBranding(savedBranding.current) }, [])

  useEffect(() => {
    setOrgName(branding.name || '')
    setPrimary(branding.primaryColor)
    setAccent(branding.accentColor)
    setLogoPreview(branding.logoUrl)
  }, [branding])

  const onPickLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      setLogoError('حجم فایل باید کمتر از ۲ مگابایت باشد.')
      setLogoAttempt((n) => n + 1)
      toast('حجم فایل باید کمتر از ۲ مگابایت باشد', 'error')
      return
    }
    setLogoError('')
    setLogoFile(file)
    setLogoPreview(URL.createObjectURL(file))
  }

  const save = async (clearLogo = false) => {
    setSaving(true)
    try {
      const fd = new FormData()
      if (orgName.trim()) fd.append('name', orgName.trim())
      fd.append('primary_color', primary)
      fd.append('accent_color', accent)
      if (logoFile) fd.append('logo', logoFile)
      if (clearLogo) fd.append('clear_logo', 'true')

      const res = await api.put('/auth/company/branding/', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setBranding({
        name: res.data.name || orgName.trim() || branding.name,
        logoUrl: res.data.logo_url ?? null,
        primaryColor: res.data.primary_color,
        accentColor: res.data.accent_color,
        heroImageUrl: res.data.launcher_hero_url ?? null,
        loginBackgroundUrl: res.data.login_background_url ?? null,
        launcherUserReorder: Boolean(res.data.launcher_user_reorder),
      })
      setLogoFile(null)
      toast(clearLogo ? 'لوگو حذف شد' : 'برندینگ و نام سازمان ذخیره و اعمال شد', 'success')
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'خطا در ذخیره برندینگ', 'error')
    } finally {
      setSaving(false)
    }
  }

  const resetColors = () => {
    setPrimary(BRAND_DEFAULTS.primaryColor)
    setAccent(BRAND_DEFAULTS.accentColor)
  }

  const changed =
    !logoFile &&
    primary.toUpperCase() === branding.primaryColor.toUpperCase() &&
    accent.toUpperCase() === branding.accentColor.toUpperCase() &&
    orgName.trim() === (branding.name || '').trim()

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <Surface padding="lg" className="lg:col-span-2">
        <div className="flex items-center gap-2 mb-6">
          <Palette className="w-5 h-5 text-nx-blue" />
          <h2 className="text-lg font-bold text-nx-navy dark:text-white">هویت بصری و برندینگ سازمان</h2>
        </div>

        {/* Organization Name */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-2">
            نام سازمان (عنوان برنامه در آیفون، PWA و تب مرورگر)
          </label>
          <input
            type="text"
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            placeholder="مثلاً: کرمان خودرو"
            className={`${inputClass} max-w-md`}
          />
          <p className="text-xs text-nx-muted dark:text-nx-mist/80 mt-1.5">
            این نام در هدر سیستم، تب‌های مرورگر و به عنوان نام اپلیکیشن در هنگام افزودن به صفحه اصلی آیفون (Home Screen) نمایش داده می‌شود.
          </p>
        </div>

        {/* Logo */}
        <div className="mb-8">
          <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-2">لوگوی سازمان</label>
          <div className="flex items-center gap-4">
            <div className="w-24 h-24 rounded-nx-btn bg-nx-cream/40 dark:bg-nx-navy border border-nx-border dark:border-nx-navy-border flex items-center justify-center overflow-hidden">
              <img
                src={logoPreview || DEFAULT_MARK}
                alt="لوگو"
                className="max-h-16 max-w-20 object-contain"
              />
            </div>
            <div className="flex flex-col gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp"
                onChange={onPickLogo}
                className="hidden"
              />
              <Button icon={Upload} onClick={() => fileRef.current?.click()}>
                انتخاب تصویر
              </Button>
              {branding.logoUrl && (
                <Button variant="danger" icon={Trash2} onClick={() => save(true)} loading={saving}>
                  حذف لوگو
                </Button>
              )}
              <p className="text-xs text-nx-muted dark:text-nx-mist/70">PNG / SVG / JPG تا ۲ مگابایت</p>
              {logoError ? <p key={logoAttempt} className="animate-nx-shake text-[11px] text-nx-danger-600">{logoError}</p> : null}
            </div>
          </div>
        </div>

        {/* Colors */}
        <div className="mb-8">
          <label className="block text-sm font-medium text-nx-navy dark:text-nx-mist mb-2">رنگ‌های سیستم</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center gap-3 p-4 rounded-nx-btn border border-nx-border dark:border-nx-navy-border bg-nx-cream/30 dark:bg-nx-navy">
              <input
                type="color"
                value={primary}
                onChange={(e) => setPrimary(e.target.value.toUpperCase())}
                className="h-10 w-10 cursor-pointer rounded-nx-btn border border-nx-border bg-white p-0.5 dark:border-nx-navy-border dark:bg-nx-navy"
                aria-label="رنگ اصلی"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-nx-navy dark:text-white">رنگ اصلی</p>
                <p className="text-xs text-nx-muted dark:text-nx-mist font-mono">{primary}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-4 rounded-nx-btn border border-nx-border dark:border-nx-navy-border bg-nx-cream/30 dark:bg-nx-navy">
              <input
                type="color"
                value={accent}
                onChange={(e) => setAccent(e.target.value.toUpperCase())}
                className="h-10 w-10 cursor-pointer rounded-nx-btn border border-nx-border bg-white p-0.5 dark:border-nx-navy-border dark:bg-nx-navy"
                aria-label="رنگ تأکیدی"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-nx-navy dark:text-white">رنگ تأکیدی</p>
                <p className="text-xs text-nx-muted dark:text-nx-mist font-mono">{accent}</p>
              </div>
            </div>
          </div>
          <p className="mt-2 text-xs text-nx-muted dark:text-nx-mist/80">
            رنگ‌ها همین حالا روی کل سیستم اعمال می‌شوند تا نتیجه را ببینید؛ اگر بدون ذخیره از این تب خارج شوید، رنگ‌های ذخیره‌شده برمی‌گردند.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button icon={Save} onClick={() => save(false)} disabled={saving || changed} loading={saving}>
            ذخیره و اعمال
          </Button>
          <Button variant="secondary" icon={RotateCcw} onClick={resetColors}>
            بازگردانی رنگ‌های پیش‌فرض
          </Button>
        </div>
      </Surface>

      {/* Live preview */}
      <Surface padding="lg" className="h-fit">
        <h3 className="text-sm font-bold text-nx-navy dark:text-white mb-4">پیش‌نمایش زنده برندینگ</h3>
        <div className="space-y-4">
          <div className="w-20 h-20 rounded-nx-btn bg-nx-cream/40 dark:bg-nx-navy border border-nx-border dark:border-nx-navy-border flex items-center justify-center overflow-hidden">
            <img src={logoPreview || DEFAULT_MARK} alt="لوگو" className="max-h-14 max-w-16 object-contain" />
          </div>
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-nx-btn border border-nx-border dark:border-nx-navy-border" style={{ background: primary }} />
            <span className="h-8 w-8 rounded-nx-btn border border-nx-border dark:border-nx-navy-border" style={{ background: accent }} />
            <span className="min-w-0 truncate font-mono text-[11px] text-nx-muted dark:text-nx-mist">{primary} · {accent}</span>
          </div>
          {orgName && (
            <p className="text-xs font-bold text-nx-navy dark:text-white">{orgName}</p>
          )}
          <Button className="w-full justify-center">دکمه اصلی</Button>
          <Button variant="secondary" className="w-full justify-center">
            دکمه ثانویه
          </Button>
          <div className="flex items-center gap-2 text-xs text-nx-muted dark:text-nx-mist">
            <span className="w-2 h-2 rounded-full bg-nx-teal" /> وضعیت موفق
          </div>
        </div>
      </Surface>
    </div>
  )
}

// ─── Secretariats & Registrars ───────────────────────────────────

function SecretariatsTab() {
  const { toast } = useToast()
  const [meta, setMeta] = useState<OfficeMeta | null>(null)

  useEffect(() => {
    officeApi.getMeta()
      .then((res) => setMeta(res.data.data))
      .catch(() => toast('خطا در دریافت کاربران شرکت', 'error'))
  }, [toast])

  if (!meta) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  return <SecretariatPanel meta={meta} embedded />
}

// ─── Main Settings Page ───────────────────────────────────────────

const SETTINGS_TAB_IDS = [
  'modules', 'users', 'branding', 'launcher', 'letterhead', 'org', 'secretariats', 'sms', 'fonts', 'report-design', 'updates',
] as const

type SettingsTab = (typeof SETTINGS_TAB_IDS)[number]

function isSettingsTab(value: string | null | undefined): value is SettingsTab {
  return Boolean(value) && (SETTINGS_TAB_IDS as readonly string[]).includes(value as string)
}

export default function SettingsPage() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const { tab: routeTab } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const [designerFullscreen, setDesignerFullscreen] = useState(false)

  // One source: the `?tab=` query. A refresh, a bookmark or a deep link such as
  // /erp/settings/secretariats lands on the same tab again.
  const linkedTab = searchParams.get('tab')
  const activeTab: SettingsTab = isSettingsTab(linkedTab) ? linkedTab : 'modules'
  const openTab = (next: SettingsTab) => {
    setSearchParams(
      (prev) => {
        prev.set('tab', next)
        return prev
      },
      { replace: true }
    )
  }

  useEffect(() => {
    if (!user || (user.role !== 'admin' && user.role !== 'ceo')) {
      navigate('/erp')
    }
  }, [user, navigate])

  if (user?.role !== 'admin' && user?.role !== 'ceo') return null

  // A path link names the tab once; it is rewritten to the query, so the address
  // bar and the open tab cannot disagree.
  if (routeTab) {
    const target = isSettingsTab(routeTab) ? routeTab : 'modules'
    return <Navigate to={`/erp/settings?tab=${target}`} replace />
  }

  const tabs = [
    { id: 'modules' as const, label: 'مدیریت ماژول‌ها', icon: Puzzle },
    { id: 'users' as const, label: 'کاربران و دسترسی', icon: Users },
    { id: 'branding' as const, label: 'برندینگ', icon: Palette },
    { id: 'launcher' as const, label: 'تنظیمات لانچر', icon: LayoutGrid },
    { id: 'letterhead' as const, label: 'سربرگ نامه', icon: FileText },
    { id: 'org' as const, label: 'ساختار سازمانی', icon: Building2 },
    { id: 'secretariats' as const, label: 'دبیرخانه‌ها', icon: Inbox },
    { id: 'sms' as const, label: 'تنظیمات پیامک', icon: MessageSquare },
    { id: 'fonts' as const, label: 'فونت‌های اسناد', icon: Type },
    { id: 'report-design' as const, label: 'گزارش‌ساز', icon: LayoutTemplate },
    { id: 'updates' as const, label: 'به‌روزرسانی', icon: RefreshCw },
  ]

  return (
    <div className="p-6">
      <div className="max-w-7xl mx-auto">
        <div className="mb-6">
          <PageHeader
            icon={Settings}
            title="تنظیمات"
            subtitle="مدیریت ماژول‌ها، کاربران، برندینگ و ساختار سازمانی"
          />
        </div>
        {/* Tabs */}
        <div className="mb-6 min-w-0">
          <SegmentedTabs
            fit
            label="بخش‌های تنظیمات"
            value={activeTab}
            onChange={(next) => {
              if (isSettingsTab(next)) openTab(next)
            }}
            size="md"
            items={tabs.map((tab) => {
              const Icon = tab.icon
              return {
                value: tab.id,
                label: (
                  <>
                    <Icon className="h-4 w-4 me-1.5" />{tab.label}
                  </>
                ),
              }
            })}
          />
        </div>

        {/* Tab Content */}
        {activeTab === 'modules' && <ModuleManagementTab />}
        {activeTab === 'users' && <AdminSettingsPage embedded />}
        {activeTab === 'branding' && <BrandingTab />}
        {activeTab === 'launcher' && <LauncherSettingsTab />}
        {activeTab === 'letterhead' && <BillingLetterheadTab />}
        {activeTab === 'org' && <OrganizationTab />}
        {activeTab === 'secretariats' && <SecretariatsTab />}
        {activeTab === 'sms' && <SmsSettingsPanel />}
        {activeTab === 'fonts' && <FontsTab />}
        {activeTab === 'updates' && <UpdatesTab />}
        {activeTab === 'report-design' && (
          <div className="space-y-4">
            <Surface padding="lg">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <LayoutTemplate className="w-5 h-5 text-nx-blue" />
                    <h2 className="text-base font-bold text-nx-navy dark:text-white">طراحی و ویرایشگر قالب صورت‌حساب</h2>
                  </div>
                  <p className="text-xs text-nx-muted dark:text-nx-mist max-w-xl leading-5">
                    برای چیدمان دقیق و ویرایش بصری المان‌های صورت‌حساب (A4 افقی و عمودی، فونت‌ها، رنگ‌ها، جداول و بارکد)، ویرایشگر را به صورت تمام‌صفحه باز کنید.
                  </p>
                </div>
                <Button icon={Maximize2} className="shrink-0" onClick={() => setDesignerFullscreen(true)}>
                  ورود به تنظیمات گزارش‌ساز
                </Button>
              </div>
            </Surface>

            {designerFullscreen && (
              <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-nx-cream p-3 sm:p-5 dark:bg-nx-navy">
                <ReportDesignerTab onClose={() => setDesignerFullscreen(false)} isFullscreen={true} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
