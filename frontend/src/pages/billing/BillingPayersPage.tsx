import { useCallback, useEffect, useState } from 'react'
import api from '../../api/client'
import { useToast } from '../../components/Toast'
import { useAuthStore } from '../../store/authStore'
import { INPUT, TD, TH, THEAD, TR, rial, toPersianDigits, type Payer } from './shared'
import { Button, ComboBox, Field, PageHeader, SearchInput, StatusPill, Surface, TableLoading } from '../../components/ui'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { createPortal } from 'react-dom'
import { Users, Plus, Pencil, Trash2, Power } from 'lucide-react'
import { Modal } from 'glisse'

const empty = {
  code: '',
  name: '',
  parent: '',
  national_id: '',
  economic_code: '',
  registration_number: '',
  address: '',
  postal_code: '',
  phone: '',
  mobile: '',
  email: '',
  customer_type: 'legal' as 'legal' | 'individual',
}

export default function BillingPayersPage() {
  const { toast } = useToast()
  const user = useAuthStore((s) => s.user)
  const canManage =
    user?.role === 'ceo' ||
    user?.role === 'admin' ||
    user?.role === 'finance' ||
    Boolean(user?.permissions?.manage_companies)

  const [rows, setRows] = useState<Payer[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState(empty)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<{ code?: string; name?: string }>({})
  const [attempt, setAttempt] = useState(0)
  const [deletingPayer, setDeletingPayer] = useState<Payer | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get('/billing/payers/', { params: { search: search || undefined } })
      setRows(res.data)
    } catch {
      toast('خطا در دریافت شرکت‌ها', 'error')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  useEffect(() => {
    void load()
  }, [load])

  const startCreate = () => {
    setEditing(null)
    setForm(empty)
    setErrors({})
    setOpen(true)
  }

  const startEdit = (payer: Payer) => {
    setErrors({})
    setEditing(payer.code)
    setForm({
      code: payer.code,
      name: payer.name,
      parent: payer.parent || '',
      national_id: payer.national_id || '',
      economic_code: payer.economic_code || '',
      registration_number: payer.registration_number || '',
      address: payer.address || '',
      postal_code: payer.postal_code || '',
      phone: payer.phone || '',
      mobile: payer.mobile || '',
      email: payer.email || '',
      customer_type: payer.customer_type || 'legal',
    })
    setOpen(true)
  }

  const toggleActive = async (payer: Payer) => {
    const isCurrentlyActive = payer.is_active !== false
    const balance = payer.balance?.balance || 0
    if (isCurrentlyActive && balance !== 0) {
      toast(
        `امکان غیرفعال‌سازی مشتری با مانده حساب غیرصفر وجود ندارد. مانده فعلی: ${balance.toLocaleString('fa-IR')} ریال`,
        'error'
      )
      return
    }

    try {
      await api.patch(`/billing/payers/${payer.code}/`, { is_active: !isCurrentlyActive })
      toast(isCurrentlyActive ? 'مشتری غیرفعال شد' : 'مشتری با موفقیت فعال شد', 'success')
      void load()
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string[] | string> } })?.response?.data
      const first = data && Object.values(data)[0]
      toast((Array.isArray(first) ? first[0] : first) || 'خطا در تغییر وضعیت مشتری', 'error')
    }
  }

  const confirmDelete = async () => {
    if (!deletingPayer || deleting) return
    const balance = deletingPayer.balance?.balance || 0
    if (balance !== 0) {
      toast(
        `امکان حذف مشتری با مانده حساب غیرصفر وجود ندارد. مانده فعلی: ${balance.toLocaleString('fa-IR')} ریال`,
        'error'
      )
      setDeletingPayer(null)
      return
    }

    setDeleting(true)
    try {
      await api.delete(`/billing/payers/${deletingPayer.code}/`)
      toast('مشتری با موفقیت حذف شد', 'success')
      setDeletingPayer(null)
      void load()
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string[] | string> } })?.response?.data
      const first = data && Object.values(data)[0]
      toast((Array.isArray(first) ? first[0] : first) || 'خطا در حذف مشتری', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const submit = async () => {
    const nextErrors = {
      code: form.code.trim() ? undefined : 'کد شرکت را وارد کنید.',
      name: form.name.trim() ? undefined : 'نام شرکت را وارد کنید.',
    }
    if (nextErrors.code || nextErrors.name) {
      setErrors(nextErrors)
      setAttempt((n) => n + 1)
      toast('کد و نام شرکت الزامی است', 'error')
      return
    }
    setErrors({})
    setSaving(true)
    const payload = { ...form, parent: form.parent || null }
    try {
      if (editing) {
        await api.put(`/billing/payers/${editing}/`, payload)
        toast('اطلاعات شرکت به‌روزرسانی شد', 'success')
      } else {
        await api.post('/billing/payers/', payload)
        toast('شرکت ثبت شد', 'success')
      }
      setOpen(false)
      void load()
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string[] | string> } })?.response?.data
      const first = data && Object.values(data)[0]
      toast((Array.isArray(first) ? first[0] : first) || 'خطا در ذخیرهٔ شرکت', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4" dir="rtl">
      <PageHeader
        title="مشتریان"
        subtitle="شرکت‌های طرف حساب و زیرمجموعه‌ها با مانده حساب"
        icon={Users}
        actions={
          canManage ? (
            <Button onClick={startCreate} icon={Plus} className="px-4 py-2.5">
              مشتری جدید
            </Button>
          ) : undefined
        }
      />

      <Surface padding="sm">
        <SearchInput value={search} onChange={setSearch} placeholder="جستجو بر اساس نام یا کد شرکت…" />
      </Surface>

      {/* Creating or editing a customer happens in its own window: the form no
          longer pushes the ledger down and the page no longer has to scroll. */}
      {/* Rendered at the body: a dialog left inside the scrolling ledger made
          the browser scroll that list to reveal it. */}
      {createPortal(
        <Modal
        open={open}
        onOpenChange={(next) => {
          if (!next) setOpen(false)
        }}
        title={editing ? `ویرایش ${editing}` : 'مشتری جدید'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>
              انصراف
            </Button>
            <Button onClick={() => void submit()} disabled={saving} className="px-6">
              {saving ? 'در حال ذخیره…' : 'ذخیره'}
            </Button>
          </>
        }
      >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Field label="کد شرکت" required error={errors.code} shakeKey={attempt}>
              <input value={form.code} disabled={Boolean(editing)} onChange={(e) => { setForm({ ...form, code: e.target.value }); setErrors((prev) => ({ ...prev, code: undefined })) }} className={INPUT} placeholder="۱ تا ۵ رقم" />
            </Field>
            <div className="md:col-span-2">
              <Field label="نام شرکت" required error={errors.name} shakeKey={attempt}>
                <input value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setErrors((prev) => ({ ...prev, name: undefined })) }} className={INPUT} />
              </Field>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">شرکت مادر</label>
              <ComboBox
                ariaLabel="شرکت مادر"
                placeholder="— بدون شرکت مادر —"
                value={form.parent}
                onChange={(parent) => setForm({ ...form, parent })}
                items={[
                  { value: '', label: '— بدون شرکت مادر —' },
                  ...rows
                    .filter((r) => r.code !== form.code)
                    .map((r) => ({ value: r.code, label: `${r.code} — ${r.name}` })),
                ]}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">نوع مشتری</label>
              <ComboBox
                ariaLabel="نوع مشتری"
                value={form.customer_type}
                onChange={(value) => setForm({ ...form, customer_type: value as 'legal' | 'individual' })}
                items={[
                  { value: 'legal', label: 'حقوقی' },
                  { value: 'individual', label: 'حقیقی' },
                ]}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">شناسه ملی</label>
              <input value={form.national_id} onChange={(e) => setForm({ ...form, national_id: e.target.value })} className={INPUT} />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">کد اقتصادی</label>
              <input value={form.economic_code} onChange={(e) => setForm({ ...form, economic_code: e.target.value })} className={INPUT} />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">شماره ثبت</label>
              <input value={form.registration_number} onChange={(e) => setForm({ ...form, registration_number: e.target.value })} className={INPUT} />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">تلفن</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={INPUT} />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">موبایل</label>
              <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={INPUT} />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">ایمیل</label>
              <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={INPUT} dir="ltr" />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">آدرس</label>
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={INPUT} />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">کد پستی</label>
              <input value={form.postal_code} onChange={(e) => setForm({ ...form, postal_code: e.target.value })} className={INPUT} />
            </div>
          </div>
        </Modal>,
        document.body
      )}

      {/* Delete confirmation: the shared Glisse dialog, not a hand-made card. */}
      <ConfirmDialog
        open={Boolean(deletingPayer)}
        onOpenChange={(next) => {
          if (!next) setDeletingPayer(null)
        }}
        onConfirm={() => void confirmDelete()}
        title="تأیید حذف مشتری"
        confirmText="حذف قطعی"
        busy={deleting}
      >
        {deletingPayer ? (
          <>
            <p>
              آیا از حذف مشتری{' '}
              <strong className="text-slate-900 dark:text-white">«{deletingPayer.name}»</strong> با کد{' '}
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {toPersianDigits(deletingPayer.code)}
              </span>{' '}
              اطمینان دارید؟
            </p>
            {deletingPayer.balance && deletingPayer.balance.balance === 0 ? (
              <p className="text-xs font-medium text-black dark:text-white">
                مانده حساب این مشتری صفر (تسویه کامل) است.
              </p>
            ) : null}
          </>
        ) : null}
      </ConfirmDialog>

      <Surface padding="none" className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={`${TH} text-right`}>کد</th>
              <th className={`${TH} text-right`}>نام</th>
              <th className={`${TH} text-right`}>شرکت مادر</th>
              <th className={`${TH} text-center`}>وضعیت</th>
              <th className={`${TH} text-right`}>تلفن</th>
              <th className={`${TH} text-left`}>مانده</th>
              <th className={`${TH} text-center`}>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {loading && <TableLoading colSpan={7} />}
            {!loading && rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-xs text-nx-muted dark:text-nx-mist">شرکتی یافت نشد.</td></tr>}
            {rows.map((row) => {
              const isActive = row.is_active !== false
              return (
                <tr key={row.code} className={TR}>
                  <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{toPersianDigits(row.code)}</td>
                  <td className={`${TD} font-medium text-nx-navy dark:text-white`}>
                    {row.name}
                    {row.children_count > 0 && <span className="text-[10px] text-nx-muted dark:text-nx-mist/70"> • {row.children_count} زیرمجموعه</span>}
                  </td>
                  <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{row.parent_name || '—'}</td>
                  <td className={`${TD} text-center`}>
                    <StatusPill tone={isActive ? 'info' : 'neutral'}>{isActive ? 'فعال' : 'غیرفعال'}</StatusPill>
                  </td>
                  <td className={`${TD} text-nx-muted dark:text-nx-mist`} dir="ltr">{row.phone || row.mobile || '—'}</td>
                  <td className={`${TD} text-left font-medium ${(row.balance?.balance || 0) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {rial(row.balance?.balance || 0)}
                  </td>
                  <td className={`${TD} text-center`}>
                    {canManage && (
                      <div className="flex items-center justify-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(row)} title="ویرایش مشتری" className="text-nx-blue">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void toggleActive(row)}
                          title={isActive ? 'غیرفعال‌سازی مشتری' : 'فعال‌سازی مشتری'}
                          className={isActive ? 'text-nx-warning-700 dark:text-nx-warning-300' : 'text-emerald-600 dark:text-emerald-400'}
                        >
                          <Power className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeletingPayer(row)}
                          title="حذف مشتری (مشروط به مانده صفر)"
                          className="text-nx-danger-600 hover:bg-nx-danger-100 dark:text-nx-danger-300 dark:hover:bg-nx-danger-900/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Surface>
    </div>
  )
}
