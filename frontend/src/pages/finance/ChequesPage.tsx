import { useState, useEffect } from 'react'
import { getCheques, createCheque, updateCheque, deleteCheque } from '../../api/finance'
import { useToast } from '../../components/Toast'
import { Plus, Landmark, Trash2, Check } from 'lucide-react'
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { Select, Spinner, Button, Dialog, Field, FilterTabs } from '../../components/ui'

interface ChequeItem {
  id: number
  cheque_type: string
  number: string
  bank_name: string
  branch_name: string
  amount: number
  issue_date_jalali: string
  due_date_jalali: string
  customer_name: string | null
  supplier_name: string | null
  status: string
  description: string
}

const TYPE_LABELS: Record<string, string> = { received: 'دریافتی', issued: 'صادره' }
const STATUS_LABELS: Record<string, string> = { pending: 'در انتظار', passed: 'وصول شده', bounced: 'برگشتی', cancelled: 'لغو شده' }
const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-nx-warning-500/10 text-nx-warning-400 border-nx-warning-500/20',
  passed: 'bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal border-nx-teal/20',
  bounced: 'bg-nx-danger-500/10 text-nx-danger-400 border-nx-danger-500/20',
  cancelled: 'bg-nx-muted/10 text-nx-muted dark:text-nx-mist border-nx-muted/20',
}
const TYPE_COLORS: Record<string, string> = {
  received: 'from-nx-blue to-nx-blue',
  issued: 'from-nx-warning-500 to-nx-warning-600',
}

const formatIRR = (n: number) => new Intl.NumberFormat('fa-IR').format(n) + ' ریال'

export default function ChequesPage() {
  const { toast } = useToast()
  const [cheques, setCheques] = useState<ChequeItem[]>([])
  const [loading, setLoading] = useState(true)
  const [typeFilter, setTypeFilter] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState({
    cheque_type: 'received',
    number: '',
    bank_name: '',
    branch_name: '',
    amount: '',
    issue_date_jalali: '',
    due_date_jalali: '',
    description: '',
  })

  useEffect(() => { fetchCheques() }, [typeFilter])

  const fetchCheques = async () => {
    try {
      const params: Record<string, string> = {}
      if (typeFilter) params.cheque_type = typeFilter
      const res = await getCheques(params)
      setCheques(res.data)
    } catch {
      toast('خطا در دریافت چک‌ها', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleCreate = async () => {
    const nextErrors = {
      number: form.number.trim() ? undefined : 'شماره چک را وارد کنید.',
      bank_name: form.bank_name.trim() ? undefined : 'نام بانک را وارد کنید.',
      amount: form.amount ? undefined : 'مبلغ چک را وارد کنید.',
      issue_date_jalali: form.issue_date_jalali.trim() ? undefined : 'تاریخ صدور را وارد کنید.',
      due_date_jalali: form.due_date_jalali.trim() ? undefined : 'تاریخ سررسید را وارد کنید.',
    }
    if (Object.values(nextErrors).some(Boolean)) {
      setErrors(nextErrors)
      setAttempt((n) => n + 1)
      toast('لطفاً فیلدهای ضروری را پر کنید', 'error')
      return
    }
    setErrors({})
    try {
      await createCheque({
        ...form,
        amount: Number(form.amount),
        issue_date: new Date().toISOString().split('T')[0],
        due_date: new Date().toISOString().split('T')[0],
        status: 'pending',
      })
      toast('چک ایجاد شد', 'success')
      setShowCreate(false)
      fetchCheques()
    } catch {
      toast('خطا در ایجاد چک', 'error')
    }
  }

  const handleStatusChange = async (id: number, newStatus: string) => {
    try {
      await updateCheque(id, { status: newStatus })
      toast('وضعیت چک به‌روز شد', 'success')
      fetchCheques()
    } catch {
      toast('خطا در به‌روزرسانی', 'error')
    }
  }

  const { busy, runOnce } = useActionLock()
  const handleDelete = (id: number) => runOnce(async () => {
    if (!(await confirmAction({ message: 'این چک حذف شود؟' }))) return
    try {
      await deleteCheque(id)
      toast('چک حذف شد', 'success')
      fetchCheques()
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
          <h1 className="text-2xl font-bold text-white">چک‌ها</h1>
          <p className="text-nx-muted dark:text-nx-mist mt-1">{cheques.length} چک</p>
        </div>
        <button onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-nx-teal-ink hover:bg-nx-teal-ink text-white rounded-xl font-medium transition">
          <Plus className="w-4 h-4" />
          چک جدید
        </button>
      </div>

      <FilterTabs
        label="نوع چک"
        value={typeFilter}
        onChange={setTypeFilter}
        items={['', 'received', 'issued'].map((t) => ({ value: t, label: t ? TYPE_LABELS[t] : 'همه' }))}
      />

      {cheques.length === 0 ? (
        <div className="text-center py-16 text-nx-muted dark:text-nx-mist">
          <Landmark className="w-16 h-16 mx-auto mb-4 text-nx-muted dark:text-nx-mist" />
          <p className="text-lg">هنوز چکی ثبت نشده</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cheques.map(ch => (
            <div key={ch.id} className="bg-nx-navy-elevated border border-nx-navy-border rounded-2xl p-5 hover:border-nx-navy-border transition-all">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 bg-gradient-to-br ${TYPE_COLORS[ch.cheque_type]} rounded-xl flex items-center justify-center`}>
                    <Landmark className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h3 className="text-white font-bold">چک شماره {ch.number}</h3>
                    <span className="text-xs text-nx-muted dark:text-nx-mist">{ch.bank_name} {ch.branch_name}</span>
                  </div>
                </div>
                <span className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${STATUS_COLORS[ch.status] || ''}`}>
                  {STATUS_LABELS[ch.status]}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div><span className="text-nx-muted dark:text-nx-mist">نوع:</span> <span className="text-white">{TYPE_LABELS[ch.cheque_type]}</span></div>
                <div><span className="text-nx-muted dark:text-nx-mist">مبلغ:</span> <span className="text-nx-teal-ink dark:text-nx-teal font-bold">{formatIRR(ch.amount)}</span></div>
                <div><span className="text-nx-muted dark:text-nx-mist">تاریخ صدور:</span> <span className="text-white">{ch.issue_date_jalali}</span></div>
                <div><span className="text-nx-muted dark:text-nx-mist">سررسید:</span> <span className="text-white">{ch.due_date_jalali}</span></div>
                {ch.customer_name && <div><span className="text-nx-muted dark:text-nx-mist">مشتری:</span> <span className="text-white">{ch.customer_name}</span></div>}
                {ch.supplier_name && <div><span className="text-nx-muted dark:text-nx-mist">تأمین‌کننده:</span> <span className="text-white">{ch.supplier_name}</span></div>}
              </div>
              <div className="flex items-center gap-2 mt-4 pt-3 border-t border-nx-navy-border">
                {ch.status === 'pending' && (
                  <>
                    <button onClick={() => handleStatusChange(ch.id, 'passed')}
                      className="flex items-center gap-1 px-3 py-1.5 bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal rounded-lg text-xs font-medium hover:bg-nx-teal/20 transition">
                      <Check className="w-3.5 h-3.5" /> وصول
                    </button>
                    <button onClick={() => handleStatusChange(ch.id, 'bounced')}
                      className="flex items-center gap-1 px-3 py-1.5 bg-nx-danger-500/10 text-nx-danger-400 rounded-lg text-xs font-medium hover:bg-nx-danger-500/20 transition">
                      برگشت
                    </button>
                  </>
                )}
                <button onClick={() => handleDelete(ch.id)} disabled={busy}
                  className="flex items-center gap-1 px-3 py-1.5 bg-nx-danger-500/10 text-nx-danger-400 rounded-lg text-xs font-medium hover:bg-nx-danger-500/20 transition mr-auto disabled:opacity-40">
                  <Trash2 className="w-3.5 h-3.5" /> حذف
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={showCreate}
        onOpenChange={setShowCreate}
        title="چک جدید"
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowCreate(false)}>
              انصراف
            </Button>
            <Button size="sm" onClick={handleCreate}>
              ایجاد چک
            </Button>
          </>
        }
      >
        <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">نوع چک</label>
                  <Select value={form.cheque_type} onChange={e => setForm(f => ({ ...f, cheque_type: e.target.value }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal">
                    {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Select>
                </div>
                <Field label="شماره چک" required error={errors.number} shakeKey={attempt}>
                  <input type="text" value={form.number} onChange={e => { setForm(f => ({ ...f, number: e.target.value })); setErrors(prev => ({ ...prev, number: undefined })) }}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="بانک" required error={errors.bank_name} shakeKey={attempt}>
                  <input type="text" value={form.bank_name} onChange={e => { setForm(f => ({ ...f, bank_name: e.target.value })); setErrors(prev => ({ ...prev, bank_name: undefined })) }}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </Field>
                <div>
                  <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">شعبه</label>
                  <input type="text" value={form.branch_name} onChange={e => setForm(f => ({ ...f, branch_name: e.target.value }))}
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </div>
              </div>
              <Field label="مبلغ (ریال)" required error={errors.amount} shakeKey={attempt}>
                <input type="number" value={form.amount} onChange={e => { setForm(f => ({ ...f, amount: e.target.value })); setErrors(prev => ({ ...prev, amount: undefined })) }}
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="تاریخ صدور" required error={errors.issue_date_jalali} shakeKey={attempt}>
                  <input type="text" value={form.issue_date_jalali} onChange={e => { setForm(f => ({ ...f, issue_date_jalali: e.target.value })); setErrors(prev => ({ ...prev, issue_date_jalali: undefined })) }} placeholder="۱۴۰۴/۰۴/۲۵"
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </Field>
                <Field label="تاریخ سررسید" required error={errors.due_date_jalali} shakeKey={attempt}>
                  <input type="text" value={form.due_date_jalali} onChange={e => { setForm(f => ({ ...f, due_date_jalali: e.target.value })); setErrors(prev => ({ ...prev, due_date_jalali: undefined })) }} placeholder="۱۴۰۴/۰۷/۲۵"
                    className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
                </Field>
              </div>
              <div>
                <label className="block text-sm text-nx-muted dark:text-nx-mist mb-1">توضیحات</label>
                <input type="text" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full bg-nx-navy border border-nx-navy-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-nx-teal" />
              </div>
        </div>
      </Dialog>
    </div>
  )
}
