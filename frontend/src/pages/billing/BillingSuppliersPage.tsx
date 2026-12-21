import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Modal } from 'glisse'
import api from '../../api/client'
import { useToast } from '../../components/Toast'
import { useAuthStore } from '../../store/authStore'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Button, Field, PageHeader, SearchInput, StatusPill, Surface, TableLoading } from '../../components/ui'
import { INPUT, TD, TH, THEAD, TR, rial } from './shared'
import { Pencil, Plus, Power, Trash2, Truck } from 'lucide-react'

/** The suppliers of the company, kept in the finance module. */
interface Supplier {
  id: number
  name: string
  name_en: string
  national_id: string
  economic_code: string
  phone: string
  mobile: string
  email: string
  address: string
  postal_code: string
  service_type: string
  balance: number
  is_active: boolean
}

const empty = {
  name: '',
  name_en: '',
  national_id: '',
  economic_code: '',
  phone: '',
  mobile: '',
  email: '',
  address: '',
  postal_code: '',
  service_type: '',
}

export default function BillingSuppliersPage() {
  const { toast } = useToast()
  const user = useAuthStore((s) => s.user)
  const canManage =
    user?.role === 'ceo' ||
    user?.role === 'admin' ||
    user?.role === 'finance' ||
    Boolean(user?.permissions?.manage_companies)

  const [rows, setRows] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const [form, setForm] = useState(empty)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<Supplier | null>(null)
  const [busyDelete, setBusyDelete] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get('/billing/suppliers/', { params: { search: search || undefined } })
      setRows(res.data)
    } catch {
      toast('خطا در دریافت تأمین‌کنندگان', 'error')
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
    setNameError('')
    setOpen(true)
  }

  const startEdit = (supplier: Supplier) => {
    setNameError('')
    setEditing(supplier.id)
    setForm({
      name: supplier.name || '',
      name_en: supplier.name_en || '',
      national_id: supplier.national_id || '',
      economic_code: supplier.economic_code || '',
      phone: supplier.phone || '',
      mobile: supplier.mobile || '',
      email: supplier.email || '',
      address: supplier.address || '',
      postal_code: supplier.postal_code || '',
      service_type: supplier.service_type || '',
    })
    setOpen(true)
  }

  const [nameError, setNameError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const submit = async () => {
    if (!form.name.trim()) {
      setNameError('نام تأمین‌کننده را وارد کنید.')
      setAttempt((n) => n + 1)
      toast('نام تأمین‌کننده الزامی است', 'error')
      return
    }
    setNameError('')
    setSaving(true)
    try {
      if (editing) {
        await api.put(`/billing/suppliers/${editing}/`, form)
        toast('تأمین‌کننده به‌روزرسانی شد', 'success')
      } else {
        await api.post('/billing/suppliers/', form)
        toast('تأمین‌کننده ثبت شد', 'success')
      }
      setOpen(false)
      void load()
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string[] | string> } })?.response?.data
      const first = data && Object.values(data)[0]
      toast((Array.isArray(first) ? first[0] : first) || 'خطا در ذخیرهٔ تأمین‌کننده', 'error')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (supplier: Supplier) => {
    try {
      await api.patch(`/billing/suppliers/${supplier.id}/`, { is_active: !supplier.is_active })
      toast(supplier.is_active ? 'تأمین‌کننده غیرفعال شد' : 'تأمین‌کننده فعال شد', 'success')
      void load()
    } catch {
      toast('خطا در تغییر وضعیت تأمین‌کننده', 'error')
    }
  }

  const confirmDelete = async () => {
    if (!deleting || busyDelete) return
    const target = deleting
    setBusyDelete(true)
    try {
      await api.delete(`/billing/suppliers/${target.id}/`)
      toast('تأمین‌کننده حذف شد', 'success')
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status === 404) {
        // The record was removed in another tab or session. Drop the stale row
        // so the list matches the server instead of failing on every retry.
        setRows((prev) => prev.filter((row) => row.id !== target.id))
        toast('این تأمین‌کننده از قبل حذف شده بود', 'info')
      } else {
        toast('خطا در حذف تأمین‌کننده', 'error')
      }
    } finally {
      setBusyDelete(false)
      setDeleting(null)
      void load()
    }
  }

  return (
    <div className="space-y-4" dir="rtl">
      <PageHeader
        title="تأمین‌کنندگان"
        subtitle="تأمین‌کنندگان شرکت و نوع خدمتی که به ما می‌دهند"
        icon={Truck}
        actions={
          canManage ? (
            <Button onClick={startCreate} icon={Plus} className="px-4 py-2.5">
              تأمین‌کننده جدید
            </Button>
          ) : undefined
        }
      />

      <Surface padding="sm">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="جستجو بر اساس نام، شناسه ملی یا نوع خدمات…"
        />
      </Surface>

      {createPortal(
        <Modal
          open={open}
          onOpenChange={(next) => {
            if (!next) setOpen(false)
          }}
          title={editing ? 'ویرایش تأمین‌کننده' : 'تأمین‌کننده جدید'}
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
            <div className="md:col-span-2">
              <Field label="نام" required error={nameError} shakeKey={attempt}>
                <input value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setNameError('') }} className={INPUT} />
              </Field>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">نام لاتین</label>
              <input value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} className={INPUT} dir="ltr" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">نوع خدمات</label>
              <input
                value={form.service_type}
                onChange={(e) => setForm({ ...form, service_type: e.target.value })}
                className={INPUT}
                placeholder="مثلاً: بلیط هواپیما، هتل، بیمه"
              />
              <p className="mt-1 text-[11px] text-nx-muted dark:text-nx-mist">
                فعلاً دستی پر می‌شود؛ بعد از ساخت جدول خدمات، چندگانه می‌شود.
              </p>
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
        document.body,
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(next) => {
          if (!next) setDeleting(null)
        }}
        onConfirm={() => void confirmDelete()}
        title="تأیید حذف تأمین‌کننده"
        confirmText="حذف قطعی"
        busy={busyDelete}
      >
        {deleting ? (
          <p>
            آیا از حذف تأمین‌کننده{' '}
            <strong className="text-slate-900 dark:text-white">«{deleting.name}»</strong> اطمینان دارید؟
          </p>
        ) : null}
      </ConfirmDialog>

      <Surface padding="none" className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={`${TH} text-right`}>نام</th>
              <th className={`${TH} text-right`}>نوع خدمات</th>
              <th className={`${TH} text-right`}>شناسه ملی</th>
              <th className={`${TH} text-center`}>وضعیت</th>
              <th className={`${TH} text-right`}>تلفن</th>
              <th className={`${TH} text-left`}>مانده</th>
              <th className={`${TH} text-center`}>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {loading && <TableLoading colSpan={7} />}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-xs text-nx-muted dark:text-nx-mist">
                  تأمین‌کننده‌ای ثبت نشده است.
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className={TR}>
                <td className={`${TD} font-medium text-nx-navy dark:text-white`}>{row.name}</td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{row.service_type || '—'}</td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{row.national_id || '—'}</td>
                <td className={`${TD} text-center`}>
                  <StatusPill tone={row.is_active ? 'info' : 'neutral'}>
                    {row.is_active ? 'فعال' : 'غیرفعال'}
                  </StatusPill>
                </td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`} dir="ltr">
                  {row.phone || row.mobile || '—'}
                </td>
                <td className={`${TD} text-left font-medium ${row.balance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {rial(row.balance || 0)}
                </td>
                <td className={`${TD} text-center`}>
                  {canManage && (
                    <div className="flex items-center justify-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => startEdit(row)} title="ویرایش تأمین‌کننده" className="text-nx-blue">
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void toggleActive(row)}
                        title={row.is_active ? 'غیرفعال‌سازی تأمین‌کننده' : 'فعال‌سازی تأمین‌کننده'}
                        className={row.is_active ? 'text-nx-warning-700 dark:text-nx-warning-300' : 'text-emerald-600 dark:text-emerald-400'}
                      >
                        <Power className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleting(row)}
                        title="حذف تأمین‌کننده"
                        className="text-nx-danger-600 hover:bg-nx-danger-100 dark:text-nx-danger-300 dark:hover:bg-nx-danger-900/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>
    </div>
  )
}
