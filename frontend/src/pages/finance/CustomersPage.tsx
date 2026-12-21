import { useState, useEffect } from 'react'
import { getCustomers, createCustomer, deleteCustomer } from '../../api/finance'
import { useToast } from '../../components/Toast'
import { Plus, Users, Trash2 } from 'lucide-react'
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { Spinner, Button, Dialog, Field, SearchInput } from '../../components/ui'

interface CustomerItem {
  id: number
  name: string
  national_id: string
  phone: string
  mobile: string
  balance: number
  credit_limit: number
  is_active: boolean
}

const formatIRR = (n: number) => new Intl.NumberFormat('fa-IR').format(n) + ' ریال'

export default function CustomersPage() {
  const { toast } = useToast()
  const [customers, setCustomers] = useState<CustomerItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  // Quick-add from the mobile bar links here with ?new=1.
  const [showCreate, setShowCreate] = useState(
    () => new URLSearchParams(window.location.search).get('new') === '1',
  )
  const [form, setForm] = useState({
    name: '', national_id: '', phone: '', mobile: '', email: '', address: '',
  })

  useEffect(() => { fetchCustomers() }, [])

  const fetchCustomers = async () => {
    try {
      const res = await getCustomers(search || undefined)
      setCustomers(res.data)
    } catch {
      toast('خطا در دریافت مشتریان', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = () => { fetchCustomers() }

  const [nameError, setNameError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const handleCreate = async () => {
    if (!form.name.trim()) {
      setNameError('نام مشتری را وارد کنید.')
      setAttempt((n) => n + 1)
      toast('نام مشتری الزامی است', 'error')
      return
    }
    setNameError('')
    try {
      await createCustomer(form)
      toast('مشتری ایجاد شد', 'success')
      setShowCreate(false)
      setForm({ name: '', national_id: '', phone: '', mobile: '', email: '', address: '' })
      fetchCustomers()
    } catch {
      toast('خطا در ایجاد مشتری', 'error')
    }
  }

  const { busy, runOnce } = useActionLock()
  const handleDelete = (id: number) => runOnce(async () => {
    if (!(await confirmAction({ message: 'این مشتری حذف شود؟' }))) return
    try {
      await deleteCustomer(id)
      toast('مشتری حذف شد', 'success')
      fetchCustomers()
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
          <h1 className="text-2xl font-bold text-white">مشتریان</h1>
          <p className="text-nx-muted dark:text-nx-mist mt-1">{customers.length} مشتری</p>
        </div>
        <button onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-nx-teal-ink hover:bg-nx-teal-ink text-white rounded-xl font-medium transition">
          <Plus className="w-4 h-4" />
          مشتری جدید
        </button>
      </div>

      {/* Search */}
      <div className="flex items-center gap-2">
        <SearchInput
          className="max-w-md flex-1"
          value={search}
          onChange={setSearch}
          onKeyDown={(event) => {
            if (event.key === 'Enter') handleSearch()
          }}
          placeholder="جستجو بر اساس نام یا کد ملی..."
        />
        <button onClick={handleSearch} className="inline-flex h-8 items-center px-4 bg-nx-navy hover:bg-nx-navy text-nx-mist rounded-lg text-sm transition">
          جستجو
        </button>
      </div>

      {customers.length === 0 ? (
        <div className="text-center py-16 text-nx-muted dark:text-nx-mist">
          <Users className="w-16 h-16 mx-auto mb-4 text-nx-muted dark:text-nx-mist" />
          <p className="text-lg">هنوز مشتری ثبت نشده</p>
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
                  <th className="px-5 py-3 text-right text-nx-muted dark:text-nx-mist font-medium">مانده حساب</th>
                  <th className="px-5 py-3 text-right text-nx-muted dark:text-nx-mist font-medium">سقف اعتبار</th>
                  <th className="px-5 py-3 text-center text-nx-muted dark:text-nx-mist font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {customers.map(c => (
                  <tr key={c.id} className="border-b border-nx-navy/50 hover:bg-nx-navy-elevated transition">
                    <td className="px-5 py-3 text-white font-medium">{c.name}</td>
                    <td className="px-5 py-3 text-nx-muted dark:text-nx-mist font-mono">{c.national_id || '—'}</td>
                    <td className="px-5 py-3 text-nx-muted dark:text-nx-mist">{c.phone || c.mobile || '—'}</td>
                    <td className="px-5 py-3 text-nx-teal-ink dark:text-nx-teal font-bold">{formatIRR(c.balance)}</td>
                    <td className="px-5 py-3 text-nx-muted dark:text-nx-mist">{c.credit_limit ? formatIRR(c.credit_limit) : '—'}</td>
                    <td className="px-5 py-3 text-center">
                      <button aria-label="حذف مشتری" onClick={() => handleDelete(c.id)} disabled={busy} className="p-1.5 text-nx-muted dark:text-nx-mist hover:text-nx-danger-400 transition disabled:opacity-40">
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
        title="مشتری جدید"
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowCreate(false)}>
              انصراف
            </Button>
            <Button size="sm" onClick={handleCreate}>
              ایجاد مشتری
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
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">کد ملی</label>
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
        </div>
      </Dialog>
    </div>
  )
}
