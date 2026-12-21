import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../api/client'
import { useToast } from '../../components/Toast'
import { useAuthStore } from '../../store/authStore'
import JalaliDateInput from '../../components/JalaliDateInput'
import { formatJalali } from '../../lib/jalali'
import { INPUT, TD, TH, THEAD, TFOOT, TR, rial, toPersianDigits, type Payer, type Payment } from './shared'
import { Button, ComboBox, Field, PageHeader, Surface, TableLoading } from '../../components/ui'
import { ChevronLeft, ChevronRight, CreditCard, Filter, Plus, X, Trash2 } from 'lucide-react'
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'

// One token per opened form: retries and double clicks reuse it, so the server
// can tell a replay from a second payment.
const newIdempotencyKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `pay-${Date.now()}-${Math.random().toString(16).slice(2)}`

const emptyForm = {
  payer_code: '',
  amount: '',
  payment_date: '',
  tracking_number: '',
  description: '',
}

export default function BillingPaymentsPage() {
  const { toast } = useToast()
  const user = useAuthStore((s) => s.user)
  const privileged = user?.role === 'ceo' || user?.role === 'admin'
  const canPay = privileged || Boolean(user?.permissions?.pay)
  const canDelete = privileged || Boolean(user?.permissions?.delete_payment)

  const [rows, setRows] = useState<Payment[]>([])
  const [payers, setPayers] = useState<Payer[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const [payer, setPayer] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [page, setPage] = useState(1)
  // 100 rows a page; the totals cover every row that matches the filters.
  const [totals, setTotals] = useState({ count: 0, amount: 0 })

  // Quick-add from the mobile bar lands here with ?new=1: open the form once.
  useEffect(() => {
    if (params.get('new') !== '1') return
    const next = new URLSearchParams(params)
    next.delete('new')
    setParams(next, { replace: true })
    setIdempotencyKey(newIdempotencyKey())
    setOpen(true)
  }, [params, setParams])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [payments, payersRes] = await Promise.all([
        api.get('/billing/payments/', {
          params: {
            payer_code: payer || undefined,
            start_date: start || undefined,
            end_date: end || undefined,
            page,
          },
        }),
        api.get('/billing/payers/'),
      ])
      setRows(payments.data)
      setTotals({
        count: Number(payments.headers['x-total-count'] ?? payments.data.length),
        amount: Number(payments.headers['x-total-amount'] ?? 0),
      })
      setPayers(payersRes.data)
    } catch {
      toast('خطا در دریافت پرداخت‌ها', 'error')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payer, start, end, page])

  useEffect(() => {
    void load()
  }, [load])


  const pageCount = Math.max(1, Math.ceil(totals.count / 100))

  const toggleForm = () => {
    if (open) {
      setOpen(false)
      return
    }
    setErrors({})
    setIdempotencyKey(newIdempotencyKey())
    setOpen(true)
  }

  const [errors, setErrors] = useState<{ payer?: string; amount?: string }>({})
  const [attempt, setAttempt] = useState(0)

  const submit = async () => {
    const nextErrors = {
      payer: form.payer_code ? undefined : 'شرکت را انتخاب کنید.',
      amount: form.amount ? undefined : 'مبلغ را وارد کنید.',
    }
    if (nextErrors.payer || nextErrors.amount) {
      setErrors(nextErrors)
      setAttempt((n) => n + 1)
      toast('شرکت و مبلغ الزامی است', 'error')
      return
    }
    setErrors({})
    setSaving(true)
    try {
      await api.post(
        '/billing/payments/',
        {
          payer_code: form.payer_code,
          amount: Number(form.amount),
          payment_date: form.payment_date || undefined,
          tracking_number: form.tracking_number,
          description: form.description,
        },
        idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined
      )
      toast('پرداخت ثبت شد', 'success')
      setForm(emptyForm)
      setOpen(false)
      setIdempotencyKey(null)
      // The new row sits first in the ledger's order, so show page 1.
      setPage(1)
      void load()
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'خطا در ثبت پرداخت', 'error')
    } finally {
      setSaving(false)
    }
  }

  const { busy, runOnce } = useActionLock()
  const remove = (payment: Payment) => runOnce(async () => {
    if (!(await confirmAction({ message: 'این پرداخت حذف شود؟' }))) return
    try {
      await api.delete(`/billing/payments/${payment.id}/`)
      toast('پرداخت حذف شد', 'success')
      void load()
    } catch {
      toast('خطا در حذف پرداخت', 'error')
    }
  })

  return (
    <div className="space-y-4" dir="rtl">
      <PageHeader
        title="پرداخت‌ها"
        subtitle="پرداخت‌های دریافتی از شرکت‌های طرف حساب"
        icon={CreditCard}
        actions={
          canPay ? (
            <Button onClick={toggleForm} icon={open ? X : Plus} className="px-4 py-2.5">
              {open ? 'بستن' : 'ثبت پرداخت'}
            </Button>
          ) : undefined
        }
      />

      {open && (
        <Surface className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label="شرکت" required error={errors.payer} shakeKey={attempt}>
            <ComboBox
              ariaLabel="شرکت"
              placeholder="انتخاب شرکت…"
              value={form.payer_code}
              onChange={(payer_code) => { setForm({ ...form, payer_code }); setErrors((prev) => ({ ...prev, payer: undefined })) }}
              items={payers.map((p) => ({ value: p.code, label: `${p.code} — ${p.name}` }))}
            />
          </Field>
          <Field label="مبلغ (ریال)" required error={errors.amount} shakeKey={attempt}>
            <input
              type="number"
              value={form.amount}
              onChange={(e) => { setForm({ ...form, amount: e.target.value }); setErrors((prev) => ({ ...prev, amount: undefined })) }}
              className={INPUT}
              placeholder="۰"
            />
          </Field>
          <JalaliDateInput label="تاریخ پرداخت" value={form.payment_date} onChange={(iso) => setForm({ ...form, payment_date: iso })} />
          <div>
            <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">شماره پیگیری</label>
            <input value={form.tracking_number} onChange={(e) => setForm({ ...form, tracking_number: e.target.value })} className={INPUT} />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">توضیحات</label>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={INPUT} />
          </div>
          <div className="flex justify-end md:col-span-3">
            <Button onClick={() => void submit()} disabled={saving} className="px-6 py-2.5">
              {saving ? 'در حال ذخیره…' : 'ذخیرهٔ پرداخت'}
            </Button>
          </div>
        </Surface>
      )}

      <Surface className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div>
          <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">طرف حساب</label>
          <ComboBox
            ariaLabel="طرف حساب"
            value={payer}
            onChange={(value) => {
              setPayer(value)
              setPage(1)
            }}
            items={[
              { value: '', label: 'همهٔ شرکت‌ها' },
              ...payers.map((p) => ({ value: p.code, label: `${p.code} — ${p.name}` })),
            ]}
          />
        </div>
        <JalaliDateInput
          label="از تاریخ"
          value={start}
          onChange={(iso) => {
            setStart(iso)
            setPage(1)
          }}
        />
        <JalaliDateInput
          label="تا تاریخ"
          value={end}
          onChange={(iso) => {
            setEnd(iso)
            setPage(1)
          }}
        />
        <div className="flex items-end">
          <Button variant="secondary" onClick={() => void load()} icon={Filter} className="w-full justify-center py-2.5">
            اعمال فیلتر
          </Button>
        </div>
      </Surface>

      {/* Above the table so the floating quick-add bar never covers it. */}
      {pageCount > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-nx-muted dark:text-nx-mist">
            صفحهٔ {toPersianDigits(page)} از {toPersianDigits(pageCount)} — {toPersianDigits(totals.count)} ردیف
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={ChevronRight}
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              صفحهٔ قبل
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={ChevronLeft}
              disabled={page >= pageCount || loading}
              onClick={() => setPage((current) => current + 1)}
            >
              صفحهٔ بعد
            </Button>
          </div>
        </div>
      )}

      <Surface padding="none" className="overflow-hidden">
        <table className="w-full text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={`${TH} text-right`}>تاریخ</th>
              <th className={`${TH} text-right`}>شرکت</th>
              <th className={`${TH} text-right`}>شماره پیگیری</th>
              <th className={`${TH} text-right`}>توضیحات</th>
              <th className={`${TH} text-right`}>ثبت‌کننده</th>
              <th className={`${TH} text-left`}>مبلغ</th>
              <th className={TH} />
            </tr>
          </thead>
          <tbody>
            {loading && <TableLoading colSpan={7} />}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={7} className="py-8 text-center text-xs text-nx-muted dark:text-nx-mist">پرداختی ثبت نشده است.</td></tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className={TR}>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{toPersianDigits(row.payment_date_jalali || formatJalali(row.payment_date))}</td>
                <td className={`${TD} font-medium text-nx-navy dark:text-white`}>{row.payer_name}</td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{row.tracking_number || '—'}</td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{row.description || '—'}</td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{row.created_by_name || '—'}</td>
                <td className={`${TD} text-left font-semibold text-emerald-600 dark:text-emerald-400`}>{rial(row.amount)}</td>
                <td className={TD}>
                  {canDelete && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void remove(row)}
                      disabled={busy}
                      aria-label="حذف پرداخت"
                      className="text-nx-danger-600 hover:bg-nx-danger-100 dark:text-nx-danger-300 dark:hover:bg-nx-danger-900/40 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className={TFOOT}>
            <tr>
              <td colSpan={5} className="px-4 py-3 text-xs text-nx-muted dark:text-nx-mist">
                جمع کل ({toPersianDigits(totals.count)} پرداخت)
              </td>
              <td className="px-4 py-3 text-left font-bold text-nx-navy dark:text-white">{rial(totals.amount)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </Surface>
    </div>
  )
}
