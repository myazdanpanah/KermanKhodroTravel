import { useCallback, useEffect, useState } from 'react'
import api from '../../api/client'
import { useToast } from '../../components/Toast'
import { useAuthStore } from '../../store/authStore'
import { INPUT, TH, TD, THEAD, TR } from './shared'
import { Button, ComboBox, Field, PageHeader, StatusPill, Surface, TableLoading } from '../../components/ui'
import { Briefcase, Plus, Save, Trash2, X } from 'lucide-react'
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'

interface ServiceCategory {
  id: number
  name: string
  code: string
  parent: number | null
  is_active: boolean
}

/**
 * Service types are data, not code: visa, tour, bus and whatever comes next are
 * defined here and immediately available in the issuance screen and the letter
 * service-type label.
 */
export default function BillingServicesPage() {
  const { toast } = useToast()
  const user = useAuthStore((s) => s.user)
  const canManage = user?.role === 'ceo' || user?.role === 'admin' || Boolean(user?.permissions?.settings)

  const [rows, setRows] = useState<ServiceCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [parentId, setParentId] = useState('')
  const [editing, setEditing] = useState<ServiceCategory | null>(null)
  const [busy, setBusy] = useState(false)
  const [nameError, setNameError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get('/billing/service-categories/', { params: { include_inactive: '1' } })
      setRows(res.data)
    } catch {
      toast('خطا در دریافت خدمات', 'error')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const reset = () => {
    setName('')
    setCode('')
    setParentId('')
    setNameError('')
    setEditing(null)
  }

  const save = async () => {
    if (!name.trim()) {
      setNameError('نام خدمت را وارد کنید.')
      setAttempt((n) => n + 1)
      toast('نام خدمت را وارد کنید', 'error')
      return
    }
    setNameError('')
    setBusy(true)
    const payload = {
      name: name.trim(),
      code: code.trim(),
      parent: parentId ? Number(parentId) : null,
    }
    try {
      if (editing) {
        await api.put(`/billing/service-categories/${editing.id}/`, payload)
        toast('خدمت به‌روزرسانی شد', 'success')
      } else {
        await api.post('/billing/service-categories/', payload)
        toast('خدمت جدید ثبت شد', 'success')
      }
      reset()
      void load()
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, unknown> } })?.response?.data
      const first = data && typeof data === 'object'
        ? Object.values(data).flat().find((value) => typeof value === 'string')
        : undefined
      toast(String(first || (data as { error?: string } | undefined)?.error || 'خطا در ذخیرهٔ خدمت'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (row: ServiceCategory) => {
    try {
      await api.put(`/billing/service-categories/${row.id}/`, { is_active: !row.is_active })
      void load()
    } catch {
      toast('خطا در تغییر وضعیت', 'error')
    }
  }

  const { runOnce } = useActionLock()
  const remove = (row: ServiceCategory) => runOnce(async () => {
    if (!(await confirmAction({ message: `خدمت «${row.name}» حذف شود؟` }))) return
    try {
      await api.delete(`/billing/service-categories/${row.id}/`)
      toast('خدمت حذف شد', 'success')
      if (editing?.id === row.id) reset()
      void load()
    } catch {
      toast('این خدمت در جایی استفاده شده و قابل حذف نیست؛ غیرفعالش کنید.', 'error')
    }
  })

  const startEdit = (row: ServiceCategory) => {
    setEditing(row)
    setName(row.name)
    setCode(row.code)
    setParentId(row.parent ? String(row.parent) : '')
  }

  return (
    <div className="space-y-4" dir="rtl">
      <PageHeader
        title="خدمات"
        subtitle="تعریف انواع خدمت (ویزا، تور، اتوبوس، …) که در صدور و اعلامیه‌ها استفاده می‌شود"
        icon={Briefcase}
      />

      <Surface>
        <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-4">
          <Field label="نام خدمت" required error={nameError} shakeKey={attempt}>
            <input value={name} onChange={(e) => { setName(e.target.value); setNameError('') }} className={INPUT} placeholder="مثلاً ویزا" />
          </Field>
          <div>
            <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">کد (اختیاری)</label>
            <input value={code} onChange={(e) => setCode(e.target.value)} className={INPUT} placeholder="VISA" dir="ltr" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">خدمت مادر (اختیاری)</label>
            <ComboBox
              ariaLabel="خدمت مادر"
              placeholder="—"
              value={parentId}
              onChange={setParentId}
              items={[
                { value: '', label: '—' },
                ...rows
                  .filter((r) => r.id !== editing?.id)
                  .map((r) => ({ value: String(r.id), label: r.name })),
              ]}
            />
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => void save()}
              disabled={busy || !canManage}
              icon={editing ? Save : Plus}
              className="px-8 py-2.5"
            >
              {editing ? 'ذخیره' : 'افزودن'}
            </Button>
            {editing && (
              <Button variant="secondary" onClick={reset} aria-label="انصراف از ویرایش" className="px-4 py-2.5">
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
        {!canManage && (
          <p className="mt-3 text-[11px] text-nx-warning-700 dark:text-nx-warning-300">
            برای تغییر خدمات به مجوز مدیریت تنظیمات نیاز است.
          </p>
        )}
      </Surface>

      <Surface padding="none" className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={`${TH} text-right`}>نام</th>
              <th className={`${TH} text-right`}>کد</th>
              <th className={`${TH} text-right`}>مادر</th>
              <th className={`${TH} text-right`}>وضعیت</th>
              <th className={TH} />
            </tr>
          </thead>
          <tbody>
            {loading && (
              <TableLoading colSpan={5} />
            )}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={5} className="py-8 text-center text-xs text-nx-muted dark:text-nx-mist">خدمتی تعریف نشده است.</td></tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className={TR}>
                <td className={`${TD} font-medium text-nx-navy dark:text-white`}>{row.name}</td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`} dir="ltr">{row.code || '—'}</td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{rows.find((r) => r.id === row.parent)?.name || '—'}</td>
                <td className={TD}>
                  <button
                    type="button"
                    onClick={() => void toggleActive(row)}
                    disabled={!canManage}
                    className="disabled:cursor-not-allowed"
                  >
                    <StatusPill tone={row.is_active ? 'info' : 'neutral'}>{row.is_active ? 'فعال' : 'غیرفعال'}</StatusPill>
                  </button>
                </td>
                <td className={TD}>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => startEdit(row)} disabled={!canManage}>
                      ویرایش
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void remove(row)}
                      disabled={!canManage}
                      aria-label="حذف خدمت"
                      className="text-nx-danger-600 hover:bg-nx-danger-100 dark:text-nx-danger-300 dark:hover:bg-nx-danger-900/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>
    </div>
  )
}
