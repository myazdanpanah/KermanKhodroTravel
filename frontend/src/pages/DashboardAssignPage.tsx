import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import api from '../api/client'
import { useToast } from '../components/Toast'
import { ArrowRight, UserPlus, Trash2, Pencil, X, Shield, Filter, Eye, ChevronDown, ChevronUp, Users, Check } from 'lucide-react'
import ThemeToggle from '../components/ThemeToggle'
import { Checkbox, Field, Select, inputClass } from '../components/ui'
import { confirmAction } from '../components/ConfirmDialog'
import { useActionLock } from '../lib/useActionLock'

interface Dashboard {
  id: number
  name: string
  description: string
  owner_name: string
  pages: Array<{ id: number; name: string; widgets: unknown[] }>
  allowed_roles: string[]
}

interface OrgDivision { id: number; name: string; company: number }
interface OrgTeam { id: number; name: string; division: number }

interface User {
  id: number
  username: string
  email: string
  first_name: string
  last_name: string
  role: string
  department: string
}

interface Assignment {
  id: number
  dashboard: number
  dashboard_name: string
  assigned_to: number
  assigned_to_username: string
  assigned_to_name: string
  assigned_by: number | null
  assigned_by_username: string | null
  data_filters: Array<{ col: string; op: string; val: string | string[] }>
  visible_pages: number[]
  visible_filter_controls: string[]
  notes: string
  is_active: boolean
  created_at: string
}

interface DataFilter {
  col: string
  op: string
  val: string | string[]
}

const FILTER_OPERATORS = [
  { value: 'eq', label: 'برابر با' },
  { value: 'neq', label: 'نابرابر با' },
  { value: 'contains', label: 'شامل' },
  { value: 'gt', label: 'بزرگتر از' },
  { value: 'gte', label: 'بزرگتر یا مساوی' },
  { value: 'lt', label: 'کوچکتر از' },
  { value: 'lte', label: 'کوچکتر یا مساوی' },
  { value: 'starts_with', label: 'شروع با' },
  { value: 'ends_with', label: 'پایان با' },
  { value: 'in', label: 'در لیست' },
]

const ROLE_LABELS: Record<string, string> = {
  ceo: 'مدیرعامل',
  chairman: 'رئیس هیئت مدیره',
  deputy: 'قائم‌مقام',
  finance: 'مالی',
  sales: 'فروش',
  shareholder: 'سهام‌دار',
  admin: 'مدیر سیستم',
}

export default function DashboardAssignPage() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [dashboards, setDashboards] = useState<Dashboard[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [errors, setErrors] = useState<{ dashboard?: string; assigned_to?: string }>({})
  const [attempt, setAttempt] = useState(0)
  const [bulkError, setBulkError] = useState('')
  const [bulkAttempt, setBulkAttempt] = useState(0)
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null)
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [divisions, setDivisions] = useState<OrgDivision[]>([])
  const [teams, setTeams] = useState<OrgTeam[]>([])
  const [companies, setCompanies] = useState<Array<{ id: number; name: string }>>([])
  const [bulkForm, setBulkForm] = useState({
    dashboard: 0,
    target_type: 'team' as 'company' | 'division' | 'team',
    company_id: 0,
    division_id: 0,
    team_id: 0,
    data_filters: [] as DataFilter[],
    notes: '',
  })

  // Form state
  const [form, setForm] = useState({
    dashboard: 0,
    assigned_to: 0,
    data_filters: [] as DataFilter[],
    visible_pages: [] as number[],
    notes: '',
    is_active: true,
  })

  const selectedDashboard = dashboards.find((d) => d.id === form.dashboard)

  useEffect(() => {
    if (!user || (user.role !== 'admin' && user.role !== 'ceo')) {
      navigate('/dashboards')
      return
    }
    fetchData()
  }, [user, navigate])

  const fetchData = async () => {
    try {
      const [assignRes, dashRes, userRes, compRes, divRes, teamRes] = await Promise.all([
        api.get('/dashboards/assignments/'),
        api.get('/dashboards/'),
        api.get('/auth/users/'),
        api.get('/auth/companies/'),
        api.get('/auth/divisions/'),
        api.get('/auth/teams/'),
      ])
      setCompanies(compRes.data)
      setDivisions(divRes.data)
      setTeams(teamRes.data)
      setAssignments(assignRes.data)
      setDashboards(dashRes.data)
      setUsers(userRes.data)
    } catch {
      toast('خطا در دریافت اطلاعات', 'error')
    } finally {
      setLoading(false)
    }
  }

  const openCreateModal = () => {
    setEditingAssignment(null)
    setForm({
      dashboard: 0,
      assigned_to: 0,
      data_filters: [],
      visible_pages: [],
      notes: '',
      is_active: true,
    })
    setShowModal(true)
  }

  const openEditModal = (assignment: Assignment) => {
    setEditingAssignment(assignment)
    setForm({
      dashboard: assignment.dashboard,
      assigned_to: assignment.assigned_to,
      data_filters: assignment.data_filters || [],
      visible_pages: assignment.visible_pages || [],
      notes: assignment.notes || '',
      is_active: assignment.is_active,
    })
    setShowModal(true)
  }

  const handleSubmit = async () => {
    const nextErrors = {
      dashboard: form.dashboard ? undefined : 'داشبورد را انتخاب کنید.',
      assigned_to: form.assigned_to ? undefined : 'کاربر را انتخاب کنید.',
    }
    if (nextErrors.dashboard || nextErrors.assigned_to) {
      setErrors(nextErrors)
      setAttempt((n) => n + 1)
      toast('انتخاب داشبورد و کاربر الزامی است', 'error')
      return
    }
    setErrors({})

    try {
      const payload = {
        dashboard: form.dashboard,
        assigned_to: form.assigned_to,
        data_filters: form.data_filters,
        visible_pages: form.visible_pages,
        notes: form.notes,
        is_active: form.is_active,
      }

      if (editingAssignment) {
        await api.put(`/dashboards/assignments/${editingAssignment.id}/`, payload)
        toast('تخصیص به‌روزرسانی شد', 'success')
      } else {
        await api.post('/dashboards/assignments/', payload)
        toast('تخصیص جدید ایجاد شد', 'success')
      }
      setShowModal(false)
      fetchData()
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: string } } }
      toast(axiosErr.response?.data?.error || 'خطا در ذخیره', 'error')
    }
  }

  const { busy, runOnce } = useActionLock()
  const handleDelete = (assignment: Assignment) => runOnce(async () => {
    const confirmed = await confirmAction({
      message: `آیا از حذف تخصیص «${assignment.dashboard_name}» برای «${assignment.assigned_to_name || assignment.assigned_to_username}» اطمینان دارید؟`,
    })
    if (!confirmed) return
    try {
      await api.delete(`/dashboards/assignments/${assignment.id}/`)
      toast('تخصیص حذف شد', 'success')
      fetchData()
    } catch {
      toast('خطا در حذف تخصیص', 'error')
    }
  })

  const addDataFilter = () => {
    setForm((prev) => ({
      ...prev,
      data_filters: [...prev.data_filters, { col: '', op: 'eq', val: '' }],
    }))
  }

  const updateDataFilter = (index: number, field: keyof DataFilter, value: string) => {
    setForm((prev) => ({
      ...prev,
      data_filters: prev.data_filters.map((f, i) =>
        i === index ? { ...f, [field]: value } : f
      ),
    }))
  }

  const removeDataFilter = (index: number) => {
    setForm((prev) => ({
      ...prev,
      data_filters: prev.data_filters.filter((_, i) => i !== index),
    }))
  }

  const togglePageVisibility = (pageId: number) => {
    setForm((prev) => ({
      ...prev,
      visible_pages: prev.visible_pages.includes(pageId)
        ? prev.visible_pages.filter((id) => id !== pageId)
        : [...prev.visible_pages, pageId],
    }))
  }

  if (user?.role !== 'admin' && user?.role !== 'ceo') {
    return null
  }

  return (
    <div className="min-h-screen bg-white" dir="rtl">
      {/* Header */}
      <header className="bg-white dark:bg-nx-navy border-b border-nx-border dark:border-nx-navy-border px-4 sm:px-6 pt-[max(1rem,calc(env(safe-area-inset-top,0px)+1rem))] pb-4 transition-all">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link to="/dashboards" className="p-2 text-nx-muted dark:text-nx-mist hover:text-nx-muted transition">
              <ArrowRight className="w-5 h-5" />
            </Link>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-nx-teal rounded-xl flex items-center justify-center">
                <Users className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-nx-navy">تخصیص داشبورد</h1>
                <p className="text-xs text-nx-muted">تعریف دسترسی کارکنان به داشبوردها با فیلترهای داده خاص</p>
              </div>
            </div>
          </div>            <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              onClick={() => setShowBulkModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-nx-blue text-white rounded-xl hover:bg-nx-blue transition text-sm font-medium"
            >
              <Users className="w-4 h-4" />
              تخصیص گروهی
            </button>
            <button
              onClick={openCreateModal}
              className="flex items-center gap-2 px-4 py-2 bg-nx-teal-ink text-white rounded-xl hover:bg-nx-teal-ink transition text-sm font-medium"
            >
              <UserPlus className="w-4 h-4" />
              تخصیص جدید
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-2xl border border-nx-border p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-nx-teal/10 rounded-xl flex items-center justify-center">
                <Users className="w-5 h-5 text-nx-teal-ink dark:text-nx-teal" />
              </div>
              <div>
                <p className="text-2xl font-bold text-nx-navy">{assignments.length}</p>
                <p className="text-xs text-nx-muted">تخصیص فعال</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-nx-border p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-nx-blue/10 rounded-xl flex items-center justify-center">
                <Shield className="w-5 h-5 text-nx-blue" />
              </div>
              <div>
                <p className="text-2xl font-bold text-nx-navy">{dashboards.length}</p>
                <p className="text-xs text-nx-muted">داشبورد</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-nx-border p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-nx-warning-100 rounded-xl flex items-center justify-center">
                <Filter className="w-5 h-5 text-nx-warning-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-nx-navy">
                  {assignments.filter((a) => a.data_filters?.length > 0).length}
                </p>
                <p className="text-xs text-nx-muted">با فیلتر داده</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-nx-border p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-nx-blue/10 rounded-xl flex items-center justify-center">
                <Eye className="w-5 h-5 text-nx-blue" />
              </div>
              <div>
                <p className="text-2xl font-bold text-nx-navy">
                  {assignments.filter((a) => a.visible_pages?.length > 0).length}
                </p>
                <p className="text-xs text-nx-muted">با محدودیت صفحه</p>
              </div>
            </div>
          </div>
        </div>

        {/* Assignments List */}
        <div className="bg-white rounded-2xl border border-nx-border overflow-hidden">
          <div className="px-6 py-4 border-b border-nx-border">
            <h2 className="font-bold text-nx-navy">لیست تخصیص‌ها ({assignments.length})</h2>
          </div>

          {loading ? (
            <div className="p-12 text-center text-nx-muted">در حال بارگذاری...</div>
          ) : assignments.length === 0 ? (
            <div className="p-12 text-center">
              <Users className="w-12 h-12 text-nx-muted dark:text-nx-mist mx-auto mb-3" />
              <p className="text-nx-muted mb-4">هنوز تخصیصی ایجاد نشده</p>
              <button
                onClick={openCreateModal}
                className="px-4 py-2 bg-nx-teal-ink text-white rounded-xl hover:bg-nx-teal-ink transition text-sm font-medium"
              >
                ایجاد اولین تخصیص
              </button>
            </div>
          ) : (
            <div className="divide-y divide-nx-mist/70">
              {assignments.map((assignment) => (
                <div key={assignment.id} className="px-6 py-4 hover:bg-white transition">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 bg-nx-blue/10 rounded-xl flex items-center justify-center text-nx-blue font-bold text-sm">
                        {(assignment.assigned_to_name || assignment.assigned_to_username).charAt(0)}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-nx-navy">
                          {assignment.assigned_to_name || assignment.assigned_to_username}
                          <span className="text-nx-muted dark:text-nx-mist mr-2 text-xs">@{assignment.assigned_to_username}</span>
                        </p>
                        <p className="text-xs text-nx-muted">
                          داشبورد: <span className="font-medium">{assignment.dashboard_name}</span>
                          {assignment.assigned_by_username && (
                            <span className="mr-2">· توسط {assignment.assigned_by_username}</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium ${
                        assignment.is_active ? 'bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal' : 'bg-nx-mist/10 text-nx-muted'
                      }`}>
                        {assignment.is_active ? 'فعال' : 'غیرفعال'}
                      </span>
                      {assignment.data_filters?.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-nx-warning-100 text-nx-warning-700 rounded-lg text-xs font-medium">
                          <Filter className="w-3 h-3" />
                          {assignment.data_filters.length} فیلتر
                        </span>
                      )}
                      {assignment.visible_pages?.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-nx-blue/10 text-nx-blue rounded-lg text-xs font-medium">
                          <Eye className="w-3 h-3" />
                          {assignment.visible_pages.length} صفحه
                        </span>
                      )}
                      <button
                        onClick={() => setExpandedId(expandedId === assignment.id ? null : assignment.id)}
                        className="p-1.5 text-nx-muted dark:text-nx-mist hover:text-nx-muted hover:bg-nx-mist/10 rounded-lg transition"
                      >
                        {expandedId === assignment.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                      <button aria-label="ویرایش تخصیص"
                        onClick={() => openEditModal(assignment)}
                        className="p-1.5 text-nx-muted dark:text-nx-mist hover:text-nx-blue hover:bg-nx-blue/10 rounded-lg transition"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button aria-label="حذف تخصیص"
                        onClick={() => handleDelete(assignment)}
                        disabled={busy}
                        className="p-1.5 text-nx-muted dark:text-nx-mist hover:text-nx-danger-600 hover:bg-nx-danger-50 rounded-lg transition disabled:opacity-40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Expanded details */}
                  {expandedId === assignment.id && (
                    <div className="mt-4 pl-6 border-r-2 border-nx-blue/10 pr-3 space-y-3">
                      {/* Data Filters */}
                      {assignment.data_filters?.length > 0 && (
                        <div>
                          <h4 className="text-xs font-medium text-nx-muted mb-2">فیلترهای داده:</h4>
                          <div className="space-y-1">
                            {assignment.data_filters.map((f, i) => (
                              <div key={i} className="flex items-center gap-2 text-xs bg-nx-warning-50 px-3 py-1.5 rounded-lg">
                                <span className="font-medium text-nx-warning-800">{f.col}</span>
                                <span className="text-nx-warning-600">{FILTER_OPERATORS.find((op) => op.value === f.op)?.label || f.op}</span>
                                <span className="text-nx-warning-700">{Array.isArray(f.val) ? f.val.join(', ') : f.val}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Visible Pages */}
                      {assignment.visible_pages?.length > 0 && (
                        <div>
                          <h4 className="text-xs font-medium text-nx-muted mb-2">صفحات قابل مشاهده:</h4>
                          <div className="flex flex-wrap gap-1">
                            {assignment.visible_pages.map((pageId) => {
                              const page = selectedDashboard?.pages?.find((p) => p.id === pageId) ||
                                dashboards.find((d) => d.id === assignment.dashboard)?.pages?.find((p) => p.id === pageId)
                              return (
                                <span key={pageId} className="px-2 py-0.5 bg-nx-blue/10 text-nx-blue rounded text-xs">
                                  {page?.name || `صفحه ${pageId}`}
                                </span>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {/* Notes */}
                      {assignment.notes && (
                        <div>
                          <h4 className="text-xs font-medium text-nx-muted mb-1">یادداشت:</h4>
                          <p className="text-xs text-nx-muted bg-white px-3 py-2 rounded-lg">{assignment.notes}</p>
                        </div>
                      )}

                      {/* No restrictions */}
                      {(!assignment.data_filters?.length && !assignment.visible_pages?.length) && (
                        <p className="text-xs text-nx-muted dark:text-nx-mist italic">بدون محدودیت - تمام داده‌ها و صفحات قابل مشاهده</p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" dir="rtl">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-nx-border sticky top-0 bg-white z-10">
              <h3 className="font-bold text-nx-navy">
                {editingAssignment ? 'ویرایش تخصیص' : 'تخصیص جدید'}
              </h3>
              <button aria-label="بستن پنجرهٔ تخصیص" onClick={() => setShowModal(false)} className="p-1 text-nx-muted dark:text-nx-mist hover:text-nx-muted">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Dashboard selector */}
              <Field label="داشبورد" required error={errors.dashboard} shakeKey={attempt}>
                <Select
                  ariaLabel="داشبورد"
                  value={form.dashboard || ''}
                  onChange={(e) => {
                    const dashId = Number(e.target.value)
                    setForm((prev) => ({ ...prev, dashboard: dashId, visible_pages: [] }))
                    setErrors((prev) => ({ ...prev, dashboard: undefined }))
                  }}
                  disabled={!!editingAssignment}
                >
                  <option value="">انتخاب داشبورد...</option>
                  {dashboards.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </Select>
              </Field>

              {/* User selector */}
              <Field label="کاربر" required error={errors.assigned_to} shakeKey={attempt}>
                <Select
                  ariaLabel="کاربر"
                  value={form.assigned_to || ''}
                  onChange={(e) => { setForm((prev) => ({ ...prev, assigned_to: Number(e.target.value) })); setErrors((prev) => ({ ...prev, assigned_to: undefined })) }}
                  disabled={!!editingAssignment}
                >
                  <option value="">انتخاب کاربر...</option>
                  {users.filter((u) => u.id !== user?.id).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.first_name || u.last_name ? `${u.first_name} ${u.last_name}` : u.username}
                      {' '}(@{u.username}) - {ROLE_LABELS[u.role] || u.role}
                    </option>
                  ))}
                </Select>
              </Field>

              {/* Page Visibility */}
              {selectedDashboard && selectedDashboard.pages && selectedDashboard.pages.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-nx-navy mb-2">
                    صفحات قابل مشاهده
                    <span className="text-nx-muted dark:text-nx-mist font-normal mr-1">(بدون انتخاب = همه صفحات)</span>
                  </label>
                  <div className="space-y-1">
                    {selectedDashboard.pages.map((page) => (
                      <label
                        key={page.id}
                        className="flex items-center gap-3 p-3 rounded-xl border border-nx-border hover:bg-white cursor-pointer transition"
                      >
                        <Checkbox
                          checked={form.visible_pages.includes(page.id)}
                          onCheckedChange={() => togglePageVisibility(page.id)}
                        />
                        <div>
                          <span className="text-sm font-medium text-nx-navy">{page.name}</span>
                          <span className="text-xs text-nx-muted dark:text-nx-mist mr-2">{page.widgets?.length || 0} نمودار</span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Data Filters */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-nx-navy">
                    فیلترهای ردیف داده
                    <span className="text-nx-muted dark:text-nx-mist font-normal mr-1">(محدود کردن داده‌های قابل مشاهده)</span>
                  </label>
                  <button
                    onClick={addDataFilter}
                    className="text-xs text-nx-teal-ink dark:text-nx-teal hover:text-nx-teal-ink dark:text-nx-teal font-medium"
                  >
                    + افزودن فیلتر
                  </button>
                </div>
                {form.data_filters.length > 0 ? (
                  <div className="space-y-2">
                    {form.data_filters.map((filter, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={filter.col}
                          onChange={(e) => updateDataFilter(index, 'col', e.target.value)}
                          placeholder="نام ستون"
                          className={`${inputClass} flex-1`}
                        />
                        <div className="w-40 shrink-0">
                          <Select
                            size="sm"
                            ariaLabel="عملگر فیلتر"
                            value={filter.op}
                            onChange={(e) => updateDataFilter(index, 'op', e.target.value)}
                          >
                            {FILTER_OPERATORS.map((op) => (
                              <option key={op.value} value={op.value}>{op.label}</option>
                            ))}
                          </Select>
                        </div>
                        <input
                          type="text"
                          value={filter.val}
                          onChange={(e) => updateDataFilter(index, 'val', e.target.value)}
                          placeholder="مقدار"
                          className={`${inputClass} flex-1`}
                        />
                        <button aria-label="حذف فیلتر داده"
                          onClick={() => removeDataFilter(index)}
                          className="p-2 text-nx-muted dark:text-nx-mist hover:text-nx-danger-600 hover:bg-nx-danger-50 rounded-lg transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-nx-muted dark:text-nx-mist bg-white px-3 py-2 rounded-lg">بدون فیلتر - تمام داده‌ها قابل مشاهده</p>
                )}
              </div>

              {/* Active toggle */}
              <div className="flex items-center justify-between p-4 rounded-xl border border-nx-border">
                <div>
                  <p className="text-sm font-medium text-nx-navy">وضعیت تخصیص</p>
                  <p className="text-xs text-nx-muted">غیرفعال کردن این تخصیص بدون حذف آن</p>
                </div>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, is_active: !prev.is_active }))}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                    form.is_active ? 'bg-nx-teal' : 'bg-nx-mist'
                  }`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                    form.is_active ? 'translate-x-6' : 'translate-x-1'
                  }`} />
                </button>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-medium text-nx-navy mb-2">یادداشت مدیر</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                  rows={3}
                  placeholder="توضیحات درباره این تخصیص..."
                  className={`${inputClass} resize-none`}
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-nx-border flex items-center justify-end gap-3 sticky bottom-0 bg-white">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-sm text-nx-muted hover:bg-nx-mist/10 rounded-xl transition"
              >
                انصراف
              </button>
              <button
                onClick={handleSubmit}
                className="px-6 py-2 bg-nx-teal-ink text-white text-sm rounded-xl hover:bg-nx-teal-ink transition font-medium flex items-center gap-2"
              >
                <Check className="w-4 h-4" />
                {editingAssignment ? 'ذخیره تغییرات' : 'ایجاد تخصیص'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Assign Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" dir="rtl">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowBulkModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-nx-border">
              <h3 className="font-bold text-nx-navy">تخصیص گروهی داشبورد</h3>
              <button aria-label="بستن تخصیص گروهی" onClick={() => setShowBulkModal(false)} className="p-1 text-nx-muted dark:text-nx-mist hover:text-nx-muted"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-nx-muted">تخصیص یک داشبورد به تمام اعضای یک واحد یا تیم به‌صورت خودکار</p>
              <Field label="داشبورد" required error={bulkError} shakeKey={bulkAttempt}>
                <Select ariaLabel="داشبورد" value={bulkForm.dashboard || ''} onChange={(e) => { setBulkForm({ ...bulkForm, dashboard: Number(e.target.value) }); setBulkError('') }}>
                  <option value="">انتخاب داشبورد...</option>
                  {dashboards.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
              <div>
                <label className="block text-xs font-medium text-nx-navy mb-1">نوع هدف *</label>
                <div className="flex gap-2">
                  <button onClick={() => setBulkForm({ ...bulkForm, target_type: 'company', company_id: 0 })} className={`flex-1 p-3 rounded-xl border-2 text-sm font-medium transition ${bulkForm.target_type === 'company' ? 'border-nx-blue bg-nx-blue/10 text-nx-blue' : 'border-nx-border text-nx-muted'}`}>شرکت</button>
                  <button onClick={() => setBulkForm({ ...bulkForm, target_type: 'division', division_id: 0, team_id: 0 })} className={`flex-1 p-3 rounded-xl border-2 text-sm font-medium transition ${bulkForm.target_type === 'division' ? 'border-nx-blue bg-nx-blue/10 text-nx-blue' : 'border-nx-border text-nx-muted'}`}>واحد</button>
                  <button onClick={() => setBulkForm({ ...bulkForm, target_type: 'team', team_id: 0 })} className={`flex-1 p-3 rounded-xl border-2 text-sm font-medium transition ${bulkForm.target_type === 'team' ? 'border-nx-blue bg-nx-blue/10 text-nx-blue' : 'border-nx-border text-nx-muted'}`}>تیم</button>
                </div>
              </div>
              {bulkForm.target_type === 'company' && (
                <div>
                  <label className="block text-xs font-medium text-nx-navy mb-1">شرکت *</label>
                  <Select ariaLabel="شرکت" value={bulkForm.company_id || ''} onChange={(e) => setBulkForm({ ...bulkForm, company_id: Number(e.target.value) })}>
                    <option value="">انتخاب شرکت...</option>
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                </div>
              )}
              {bulkForm.target_type === 'team' && (
                <div>
                  <label className="block text-xs font-medium text-nx-navy mb-1">تیم *</label>
                  <Select ariaLabel="تیم" value={bulkForm.team_id || ''} onChange={(e) => setBulkForm({ ...bulkForm, team_id: Number(e.target.value) })}>
                    <option value="">انتخاب تیم...</option>
                    {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </Select>
                </div>
              )}
              {bulkForm.target_type === 'division' && (
                <div>
                  <label className="block text-xs font-medium text-nx-navy mb-1">واحد *</label>
                  <Select ariaLabel="واحد" value={bulkForm.division_id || ''} onChange={(e) => setBulkForm({ ...bulkForm, division_id: Number(e.target.value) })}>
                    <option value="">انتخاب واحد...</option>
                    {divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-nx-navy mb-1">یادداشت</label>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-nx-navy">فیلترهای ردیف داده</label>
                  <button onClick={() => setBulkForm({ ...bulkForm, data_filters: [...bulkForm.data_filters, { col: '', op: 'eq', val: '' }] })} className="text-xs text-nx-blue hover:text-nx-blue font-medium">+ افزودن فیلتر</button>
                </div>
                {bulkForm.data_filters.length > 0 && (
                  <div className="space-y-2 mb-3">
                    {bulkForm.data_filters.map((f, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input type="text" value={f.col} onChange={(e) => { const nf = [...bulkForm.data_filters]; nf[idx] = { ...nf[idx], col: e.target.value }; setBulkForm({ ...bulkForm, data_filters: nf }) }} placeholder="ستون" className={`${inputClass} flex-1`} />
                        <div className="w-36 shrink-0">
                          <Select size="sm" ariaLabel="عملگر فیلتر" value={f.op} onChange={(e) => { const nf = [...bulkForm.data_filters]; nf[idx] = { ...nf[idx], op: e.target.value }; setBulkForm({ ...bulkForm, data_filters: nf }) }}>
                            {FILTER_OPERATORS.map((op) => <option key={op.value} value={op.value}>{op.label}</option>)}
                          </Select>
                        </div>
                        <input type="text" value={f.val} onChange={(e) => { const nf = [...bulkForm.data_filters]; nf[idx] = { ...nf[idx], val: e.target.value }; setBulkForm({ ...bulkForm, data_filters: nf }) }} placeholder="مقدار" className={`${inputClass} flex-1`} />
                        <button aria-label="حذف فیلتر دادهٔ تخصیص گروهی" onClick={() => setBulkForm({ ...bulkForm, data_filters: bulkForm.data_filters.filter((_, i) => i !== idx) })} className="p-2 text-nx-muted dark:text-nx-mist hover:text-nx-danger-600"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    ))}
                  </div>
                )}
                <label className="block text-xs font-medium text-nx-navy mb-1">یادداشت</label>
                <input type="text" value={bulkForm.notes} onChange={(e) => setBulkForm({ ...bulkForm, notes: e.target.value })} className={inputClass} placeholder="اختیاری..." />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-nx-border flex items-center justify-end gap-3">
              <button onClick={() => setShowBulkModal(false)} className="px-4 py-2 text-sm text-nx-muted hover:bg-nx-mist/10 rounded-xl transition">انصراف</button>
              <button
                onClick={async () => {                    if (!bulkForm.dashboard || (bulkForm.target_type === 'company' && !bulkForm.company_id) || (bulkForm.target_type === 'team' && !bulkForm.team_id) || (bulkForm.target_type === 'division' && !bulkForm.division_id)) {
                      setBulkError('داشبورد و محدودهٔ هدف را کامل انتخاب کنید.')
                      setBulkAttempt((n) => n + 1)
                      toast('لطفاً تمام فیلدها را پر کنید', 'error')
                      return
                    }
                    setBulkError('')
                    try {
                      const payload: Record<string, unknown> = {
                        dashboard: bulkForm.dashboard,
                        data_filters: bulkForm.data_filters,
                        notes: bulkForm.notes,
                      }
                      if (bulkForm.target_type === 'company') payload.company_id = bulkForm.company_id
                      else if (bulkForm.target_type === 'team') payload.team_id = bulkForm.team_id
                      else payload.division_id = bulkForm.division_id
                    const res = await api.post('/dashboards/assignments/bulk/', payload)
                    toast(`تخصیص گروهی: ${res.data.created} تخصیص جدید، ${res.data.skipped} تکراری`, 'success')
                    setShowBulkModal(false)
                    fetchData()
                  } catch (err: unknown) {
                    const axiosErr = err as { response?: { data?: { error?: string } } }
                    toast(axiosErr.response?.data?.error || 'خطا در تخصیص گروهی', 'error')
                  }
                }}
                className="px-6 py-2 bg-nx-blue text-white text-sm rounded-xl hover:bg-nx-blue transition font-medium flex items-center gap-2"
              >
                <Check className="w-4 h-4" /> اجرای تخصیص گروهی
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
