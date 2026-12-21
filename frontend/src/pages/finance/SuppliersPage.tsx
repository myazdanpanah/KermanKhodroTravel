import { useState, useEffect } from 'react'
import { getSuppliers, createSupplier, deleteSupplier } from '../../api/finance'
import { useToast } from '../../components/Toast'
import { Plus, Truck, Trash2 } from 'lucide-react'
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { Spinner, Button, Dialog, Field, SearchInput } from '../../components/ui'

interface SupplierItem {
  id: number
  name: string
  national_id: string
  phone: string
  mobile: string
  service_type: string
  balance: number
  is_active: boolean
}

const formatIRR = (n: number) => new Intl.NumberFormat('fa-IR').format(n) + ' ریال'

export default function SuppliersPage() {
  const { toast } = useToast()
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({
    name: '', national_id: '', phone: '', mobile: '', email: '', address: '', service_type: '',
  })

  useEffect(() => { fetchSuppliers() }, [])

  const fetchSuppliers = async () => {
    try {
      const res = await getSuppliers(search || undefined)
      setSuppliers(res.data)
    } catch {
      toast('خطا در دریافت تأمین‌کنندگان', 'error')
    } finally {
      setLoading(false)
    }
  }

  const [nameError, setNameError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const handleCreate = async () => {
    if (!form.name.trim()) {
      setNameError('نام تأمین‌کننده را وارد کنید.')
      setAttempt((n) => n + 1)
      toast('نام تأمین‌کننده الزامی است', 'error')
      return
    }
    setNameError('')
    try {
      await createSupplier(form)
      toast('تأمین‌کننده ایجاد شد', 'success')
      setShowCreate(false)
      setForm({ name: '', national_id: '', phone: '', mobile: '', email: '', address: '', service_type: '' })
      fetchSuppliers()
    } catch {
      toast('خطا در ایجاد تأمین‌کننده', 'error')
    }
  }

  const { busy, runOnce } = useActionLock()
  const handleDelete = (id: number) => runOnce(async () => {
    if (!(await confirmAction({ message: 'این تأمین‌کننده حذف شود؟' }))) return
    try {
      await deleteSupplier(id)
      toast('تأمین‌کننده حذف شد', 'success')
      fetchSuppliers()
    } catch {
      toast('خطا در حذف', 'error')
    }
  })

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">تأمین‌کنندگان</h1>
          <p className="text-nx-muted dark:text-nx-mist mt-1">{suppliers.length} تأمین‌کننده</p>
        </div>
        <button onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-nx-teal-ink hover:bg-nx-teal-ink text-white rounded-xl font-medium transition">
          <Plus className="w-4 h-4" />
          تأمین‌کننده جدید
        </button>
      </div>

      {/* Search */}
      <div className="flex items-center gap-2">
        <SearchInput
          className="max-w-md flex-1"
          value={search}
          onChange={setSearch}
          onKeyDown={(event) => {
            if (event.key === 'Enter') fetchSuppliers()
          }}
          placeholder="جستجو بر اساس نام یا کد ملی..."
        />
        <button onClick={fetchSuppliers} className="inline-flex h-8 items-center px-4 bg-nx-navy hover:bg-nx-navy text-nx-mist rounded-lg text-sm transition">
          جستجو
        </button>
      </div>

      {suppliers.length === 0 ? (
        <div className="text-center py-16 text-nx-muted dark:text-nx-mist">
          <Truck className="w-16 h-16 mx-auto mb-4 text-nx-muted dark:text-nx-mist" />
          <p className="text-lg">هنوز تأمین‌کننده‌ای ثبت نشده</p>
        </div>
      ) : (
        <div className="bg-nx-navy-elevated border border-nx-navy-border rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-nx-navy-border">
                  <th className="px-5 py-3 text-right text-nx-muted dark:text-nx-mist font-medium">نام</th>
                  <th className="px-5 py-3 text-right text-nx-muted dark:text-nx-mist font-medium">کد ملی</th>
                  <th className="px-5 py-3 text-right text-nx-muted dark:text-nx-mist font-medium">تلفن</th>
                  <th className="px-5 py-3 text-right text-nx-muted dark:text-nx-mist font-medium">نوع خدمات</th>
                  <th className="px-5 py-3 text-right text-nx-muted dark:text-nx-mist font-medium">مانده حساب</th>
                  <th className="px-5 py-3 text-center text-nx-muted dark:text-nx-mist font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map(s => (
                  <tr key={s.id} className="border-b border-nx-navy/50 hover:bg-nx-navy-elevated transition">
                    <td className="px-5 py-3 text-white font-medium">{s.name}</td>
                    <td className="px-5 py-3 text-nx-muted dark:text-nx-mist font-mono">{s.national_id || '—'}</td>
                    <td className="px-5 py-3 text-nx-muted dark:text-nx-mist">{s.phone || s.mobile || '—'}</td>
                    <td className="px-5 py-3 text-nx-muted dark:text-nx-mist">{s.service_type || '—'}</td>
                    <td className="px-5 py-3 text-nx-warning-400 font-bold">{formatIRR(s.balance)}</td>
                    <td className="px-5 py-3 text-center">
                      <button aria-label="حذف تأمین‌کننده" onClick={() => handleDelete(s.id)} disabled={busy} className="p-1.5 text-nx-muted dark:text-nx-mist hover:text-nx-danger-400 transition disabled:opacity-40">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog
        open={showCreate}
        onOpenChange={setShowCreate}
        title="تأمین‌کننده جدید"
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowCreate(false)}>
              انصراف
            </Button>
            <Button size="sm" onClick={handleCreate}>
              ایجاد تأمین‌کننده
            </Button>
          </>
        }
      >
        <div className="space-y-4">
              <Field label="نام" required error={nameError} shakeKey={attempt}>
                <input type="text" value={form.name} onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setNameError('') }}
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">کد ملی / اقتصادی</label>
                  <input type="text" value={form.national_id} onChange={e => setForm(f => ({ ...f, national_id: e.target.value }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </div>
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">تلفن</label>
                  <input type="text" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">موبایل</label>
                  <input type="text" value={form.mobile} onChange={e => setForm(f => ({ ...f, mobile: e.target.value }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </div>
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">ایمیل</label>
                  <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </div>
              </div>
              <div>
                <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">آدرس</label>
                <input type="text" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
              </div>
              <div>
                <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">نوع خدمات</label>
                <input type="text" value={form.service_type} onChange={e => setForm(f => ({ ...f, service_type: e.target.value }))}
                  placeholder="این تأمین‌کننده چه خدمتی به ما می‌دهد؟"
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                <p className="mt-1 text-[11px] text-nx-muted dark:text-nx-mist">فعلاً دستی پر می‌شود؛ بعد از ساخت جدول خدمات، چندگانه می‌شود.</p>
              </div>
        </div>
      </Dialog>
    </div>
  )
}
