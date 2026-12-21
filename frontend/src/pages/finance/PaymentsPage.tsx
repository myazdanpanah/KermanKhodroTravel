import { useState, useEffect } from 'react'
import { getPayments, createPayment, deletePayment, getSuppliers, getBankAccounts } from '../../api/finance'
import { useToast } from '../../components/Toast'
import { Plus, CreditCard, Trash2 } from 'lucide-react'
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { Select, Spinner, Button, Dialog, Field } from '../../components/ui'

interface PaymentItem {
  id: number
  number: number
  date_jalali: string
  supplier_name: string
  bank_account_name: string
  amount: number
  payment_method: string
  reference: string
  description: string
  status: string
}

const PAYMENT_METHODS: Record<string, string> = {
  cash: 'نقدی',
  bank_transfer: 'انتقال بانکی',
  cheque: 'چک',
  pos: 'کارت خوان',
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'پیش‌نویس',
  confirmed: 'تأیید شده',
  cancelled: 'لغو شده',
}

const STATUS_COLORS: Record<string, string> = {
  draft: 'bg-nx-warning-500/10 text-nx-warning-400 border-nx-warning-500/20',
  confirmed: 'bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal border-nx-teal/20',
  cancelled: 'bg-nx-danger-500/10 text-nx-danger-400 border-nx-danger-500/20',
}

const formatIRR = (n: number) => new Intl.NumberFormat('fa-IR').format(n) + ' ریال'

interface Party { id: number; name: string }
interface Bank { id: number; name: string }

export default function PaymentsPage() {
  const { toast } = useToast()
  const [payments, setPayments] = useState<PaymentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [suppliers, setSuppliers] = useState<Party[]>([])
  const [banks, setBanks] = useState<Bank[]>([])
  const [form, setForm] = useState({
    date_jalali: '',
    supplier: '',
    bank_account: '',
    amount: '',
    payment_method: 'cash',
    reference: '',
    description: '',
  })

  useEffect(() => { fetchAll() }, [])

  const fetchAll = async () => {
    try {
      const [pRes, sRes, bRes] = await Promise.all([getPayments(), getSuppliers(), getBankAccounts()])
      setPayments(pRes.data)
      setSuppliers(sRes.data)
      setBanks(bRes.data)
    } catch {
      toast('خطا در دریافت اطلاعات', 'error')
    } finally {
      setLoading(false)
    }
  }

  const [errors, setErrors] = useState<{ supplier?: string; bank_account?: string; amount?: string }>({})
  const [attempt, setAttempt] = useState(0)

  const handleCreate = async () => {
    const nextErrors = {
      supplier: form.supplier ? undefined : 'تأمین‌کننده را انتخاب کنید.',
      bank_account: form.bank_account ? undefined : 'حساب بانکی را انتخاب کنید.',
      amount: form.amount ? undefined : 'مبلغ را وارد کنید.',
    }
    if (nextErrors.supplier || nextErrors.bank_account || nextErrors.amount) {
      setErrors(nextErrors)
      setAttempt((n) => n + 1)
      toast('لطفاً فیلدهای ضروری را پر کنید', 'error')
      return
    }
    setErrors({})
    try {
      await createPayment({
        ...form,
        amount: Number(form.amount),
        date: new Date().toISOString().split('T')[0],
        status: 'draft',
      })
      toast('پرداخت ایجاد شد', 'success')
      setShowCreate(false)
      setForm({ date_jalali: '', supplier: '', bank_account: '', amount: '', payment_method: 'cash', reference: '', description: '' })
      fetchAll()
    } catch {
      toast('خطا در ایجاد پرداخت', 'error')
    }
  }

  const { busy, runOnce } = useActionLock()
  const handleDelete = (id: number) => runOnce(async () => {
    if (!(await confirmAction({ message: 'این پرداخت حذف شود؟' }))) return
    try {
      await deletePayment(id)
      toast('پرداخت حذف شد', 'success')
      fetchAll()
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
          <h1 className="text-2xl font-bold text-white">پرداخت‌ها</h1>
          <p className="text-nx-muted dark:text-nx-mist mt-1">{payments.length} پرداخت</p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-nx-teal-ink hover:bg-nx-teal-ink text-white rounded-xl font-medium transition"
        >
          <Plus className="w-4 h-4" />
          پرداخت جدید
        </button>
      </div>

      {payments.length === 0 ? (
        <div className="text-center py-16 text-nx-muted dark:text-nx-mist">
          <CreditCard className="w-16 h-16 mx-auto mb-4 text-nx-muted dark:text-nx-mist" />
          <p className="text-lg">هنوز پرداختی ثبت نشده</p>
        </div>
      ) : (
        <div className="space-y-3">
          {payments.map(p => (
            <div key={p.id} className="bg-nx-navy-elevated border border-nx-navy-border rounded-2xl p-5 hover:border-nx-navy-border transition-all flex items-center gap-4">
              <div className="w-10 h-10 bg-nx-blue rounded-xl flex items-center justify-center flex-shrink-0">
                <CreditCard className="w-5 h-5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3">
                  <span className="text-white font-bold">پرداخت شماره {p.number}</span>
                  <span className={`px-2 py-0.5 rounded text-xs border ${STATUS_COLORS[p.status] || ''}`}>
                    {STATUS_LABELS[p.status]}
                  </span>
                </div>
                <div className="text-sm text-nx-muted dark:text-nx-mist mt-1">
                  {p.date_jalali} — {p.supplier_name} — {p.bank_account_name}
                  {p.reference && <span className="mr-2">({p.reference})</span>}
                </div>
              </div>
              <div className="text-left">
                <p className="text-nx-danger-400 font-bold text-lg">{formatIRR(p.amount)}</p>
                <p className="text-xs text-nx-muted dark:text-nx-mist">{PAYMENT_METHODS[p.payment_method]}</p>
              </div>
              <button aria-label="حذف پرداخت" onClick={() => handleDelete(p.id)} disabled={busy} className="p-2 text-nx-muted dark:text-nx-mist hover:text-nx-danger-400 transition disabled:opacity-40">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={showCreate}
        onOpenChange={setShowCreate}
        title="پرداخت جدید"
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowCreate(false)}>
              انصراف
            </Button>
            <Button size="sm" onClick={handleCreate}>
              ایجاد پرداخت
            </Button>
          </>
        }
      >
        <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">تاریخ</label>
                  <input type="text" value={form.date_jalali} onChange={e => setForm(f => ({ ...f, date_jalali: e.target.value }))} placeholder="۱۴۰۴/۰۴/۲۵"
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </div>
                <Field label="مبلغ (ریال)" required error={errors.amount} shakeKey={attempt}>
                  <input type="number" value={form.amount} onChange={e => { setForm(f => ({ ...f, amount: e.target.value })); setErrors(prev => ({ ...prev, amount: undefined })) }}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </Field>
              </div>
              <Field label="تأمین‌کننده" required error={errors.supplier} shakeKey={attempt}>
                <Select value={form.supplier} onChange={e => { setForm(f => ({ ...f, supplier: e.target.value })); setErrors(prev => ({ ...prev, supplier: undefined })) }}
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal">
                  <option value="">انتخاب تأمین‌کننده...</option>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
              <Field label="حساب بانکی" required error={errors.bank_account} shakeKey={attempt}>
                <Select value={form.bank_account} onChange={e => { setForm(f => ({ ...f, bank_account: e.target.value })); setErrors(prev => ({ ...prev, bank_account: undefined })) }}
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal">
                  <option value="">انتخاب حساب...</option>
                  {banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>
              <div>
                <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">روش پرداخت</label>
                <Select value={form.payment_method} onChange={e => setForm(f => ({ ...f, payment_method: e.target.value }))}
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal">
                  {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">مرجع</label>
                  <input type="text" value={form.reference} onChange={e => setForm(f => ({ ...f, reference: e.target.value }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </div>
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">توضیحات</label>
                  <input type="text" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </div>
              </div>
        </div>
      </Dialog>
    </div>
  )
}
