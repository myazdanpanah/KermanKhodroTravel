import { useCallback, useEffect, useState } from 'react'
import api from '../../api/client'
import { apiErrorMessage } from '../../lib/apiError'
import { useToast } from '../../components/Toast'
import { useAuthStore } from '../../store/authStore'
import JalaliDateInput from '../../components/JalaliDateInput'
import { INPUT, TD, TH, THEAD, TFOOT, TR, rial, toPersianDigits, type Invoice } from './shared'
import { Button, ComboBox, Field, FilterTabs, PageHeader, Surface, TableLoading, Dialog } from '../../components/ui'
import { ChevronLeft, ChevronRight, Download, FileText, Filter, Trash2, Wallet, Receipt, Eye } from 'lucide-react'
import { todayIso } from '../../lib/jalali'
import InvoiceDetailModal from '../../components/InvoiceDetailModal'
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'

export default function BillingInvoicesPage() {
  const { toast } = useToast()
  const user = useAuthStore((s) => s.user)
  const canDelete = user?.role === 'ceo' || user?.role === 'admin' || Boolean(user?.permissions?.delete_history)
  const canPay = user?.role === 'ceo' || user?.role === 'admin' || Boolean(user?.permissions?.pay)

  const [rows, setRows] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null)
  const [paying, setPaying] = useState<Invoice | null>(null)
  const [payForm, setPayForm] = useState({ amount: '', date: '', tracking: '', description: '' })
  const [payError, setPayError] = useState('')
  const [payAttempt, setPayAttempt] = useState(0)
  const [savingPay, setSavingPay] = useState(false)
  const [letterInvoice, setLetterInvoice] = useState<Invoice | null>(null)
  const [payer, setPayer] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [type, setType] = useState('all')
  const [types, setTypes] = useState<string[]>([])
  const [page, setPage] = useState(1)
  // The ledger is served 100 rows at a time; the totals cover every filtered row.
  const [totals, setTotals] = useState({ count: 0, amount: 0 })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get('/billing/invoices/', {
        params: {
          payer: payer || undefined,
          start_date: start || undefined,
          end_date: end || undefined,
          type: type === 'all' ? undefined : type,
          page,
        },
      })
      setRows(res.data)
      setTotals({
        count: Number(res.headers['x-total-count'] ?? res.data.length),
        amount: Number(res.headers['x-total-amount'] ?? 0),
      })
    } catch {
      toast('خطا در دریافت صورت‌حساب‌ها', 'error')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payer, start, end, type, page])

  useEffect(() => {
    void load()
  }, [load])

  // A new filter starts a new ledger, not page 4 of the old one.
  useEffect(() => {
    setPage(1)
  }, [payer, start, end, type])

  const pageCount = Math.max(1, Math.ceil(totals.count / 100))

  const typeItems = [
    { value: 'all', label: 'همهٔ خدمات' },
    ...types.map((item) => ({ value: item, label: item || 'بدون دسته‌بندی' })),
  ]

  useEffect(() => {
    api.get('/billing/invoices/types/')
      .then((res) => setTypes(res.data))
      .catch(() => undefined)
  }, [])

  const downloadPdf = async (row: Invoice) => {
    try {
      const endpoint = `/billing/invoices/${row.id}/download-pdf/`
      const res = await api.get(endpoint, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `صورت‌حساب_${row.invoice_type}_${row.letter_number.replace(/\//g, '-')}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      toast('صورت‌حساب PDF دانلود شد', 'success')
    } catch {
      toast('دانلود صورت‌حساب ناموفق بود', 'error')
    }
  }

  const downloadLetter = async (row: Invoice, plain = false) => {
    try {
      const endpoint = `/billing/invoices/${row.id}/download-letter/${plain ? '?mode=plain' : ''}`
      const res = await api.get(endpoint, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([res.data]))
      const link = document.createElement('a')
      link.href = url
      link.download = `نامه${plain ? '_خام' : '_رسمی'}_${row.invoice_type}_${row.letter_number.replace(/\//g, '-')}.docx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      toast(plain ? 'نامه خام (Word) دانلود شد' : 'نامه رسمی (Word) دانلود شد', 'success')
    } catch {
      toast(plain ? 'دانلود نامه خام ناموفق بود' : 'دانلود نامه رسمی ناموفق بود', 'error')
    }
  }



  const openPayment = (invoice: Invoice) => {
    setPaying(invoice)
    setPayError('')
    setPayForm({
      amount: String(invoice.amount || ''),
      date: todayIso(),
      tracking: invoice.letter_number,
      description: '',
    })
  }

  const submitPayment = async () => {
    if (!paying) return
    if (!payForm.amount || Number(payForm.amount) <= 0) {
      setPayError('مبلغ پرداخت را به ریال وارد کنید.')
      setPayAttempt((n) => n + 1)
      toast('مبلغ پرداخت را وارد کنید', 'error')
      return
    }
    setPayError('')
    setSavingPay(true)
    try {
      await api.post('/billing/payments/', {
        payer_code: paying.payer_code,
        payer_name: paying.payer,
        amount: Number(payForm.amount),
        payment_date: payForm.date || undefined,
        tracking_number: payForm.tracking,
        description: payForm.description,
      })
      toast('پرداخت ثبت شد', 'success')
      setPaying(null)
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'خطا در ثبت پرداخت', 'error')
    } finally {
      setSavingPay(false)
    }
  }

  const { busy, runOnce } = useActionLock()
  const remove = (invoice: Invoice) => runOnce(async () => {
    const confirmed = await confirmAction({
      message: `آیا از حذف صورت‌حساب ${invoice.letter_number} و داده‌های مرتبط با آن مطمئن هستید؟ شماره نامه آزاد شده و در صدور بعدی قابل استفاده خواهد بود.`,
    })
    if (!confirmed) return
    try {
      await api.delete(`/billing/invoices/${invoice.id}/`)
      toast('صورت‌حساب حذف شد', 'success')
      void load()
    } catch (err: unknown) {
      toast(apiErrorMessage(err, 'خطا در حذف صورت‌حساب'), 'error')
    }
  })

  return (
    <div className="space-y-4" dir="rtl">
      <PageHeader
        title="صورت‌حساب‌ها"
        subtitle="صورت‌حساب‌های صادرشده به تفکیک شرکت و نوع خدمت"
        icon={FileText}
      />

      {/* The same Glisse segmented band as the header's module switcher. On a
          phone the same choice is the filter card's first field instead, so it
          lines up with the text fields rather than floating above them. An
          invoice with no service category gets a real label, not a blank pill. */}
      <FilterTabs
        className="hidden sm:block"
        label="نوع خدمت"
        value={type}
        onChange={setType}
        items={typeItems}
      />

      <Surface className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div className="sm:hidden">
          <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">
            نوع خدمت
          </label>
          <ComboBox
            ariaLabel="نوع خدمت"
            value={type}
            onChange={setType}
            items={typeItems}
            className="nx-field-combo"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">شرکت</label>
          <input value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="نام شرکت" className={INPUT} />
        </div>
        <JalaliDateInput label="از تاریخ" value={start} onChange={setStart} />
        <JalaliDateInput label="تا تاریخ" value={end} onChange={setEnd} />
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
              <th className={`${TH} text-right`}>شماره نامه</th>
              <th className={`${TH} text-right`}>تاریخ</th>
              <th className={`${TH} text-right`}>شرکت</th>
              <th className={`${TH} text-right`}>نوع خدمت</th>
              <th className={`${TH} text-left`}>مبلغ</th>
              <th className={TH} />
            </tr>
          </thead>
          <tbody>
            {loading && (
              <TableLoading colSpan={6} />
            )}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={6} className="py-8 text-center text-xs text-nx-muted dark:text-nx-mist">صورت‌حسابی یافت نشد.</td></tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className={TR}>
                <td className={TD}>
                  <button
                    onClick={() => setSelectedInvoice(row)}
                    className="text-nx-blue dark:text-blue-400 font-bold hover:underline font-mono text-xs flex items-center gap-1"
                    title="مشاهده کارت و ریز اقلام صورت‌حساب"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>{row.letter_number}</span>
                  </button>
                </td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>
                  <div>{row.issue_date_jalali}</div>
                  {row.period_range && (
                    <div className="text-[10px] font-normal text-nx-muted dark:text-nx-mist/60">
                      {row.period_range}
                    </div>
                  )}
                </td>
                <td className={`${TD} text-nx-navy dark:text-nx-mist`}>
                  {row.payer}
                </td>
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{row.invoice_type}</td>
                <td className={`${TD} text-left font-semibold text-nx-navy dark:text-white`}>{rial(row.amount)}</td>
                <td className={TD}>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedInvoice(row)}
                      title="مشاهده کارت و ریز اقلام صورت‌حساب"
                      className="border border-emerald-500/25 bg-emerald-500/10 font-bold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>کارت و ریز اقلام</span>
                    </Button>
                    {canPay && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openPayment(row)}
                        title="ثبت پرداخت برای این صورت‌حساب"
                        className="border border-emerald-500/20 bg-emerald-500/10 text-[11px] text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        پرداخت
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void downloadPdf(row)}
                      title="دانلود صورت‌حساب (PDF)"
                      className="border border-rose-500/25 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>صورت‌حساب</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setLetterInvoice(row)}
                      title="دریافت نامه صورت‌حساب (Word)"
                      className="border border-nx-blue/25 bg-nx-blue/10 text-nx-blue hover:bg-nx-blue/20"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>نامه</span>
                    </Button>
                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void remove(row)}
                        disabled={busy}
                        title="حذف"
                        aria-label="حذف صورت‌حساب"
                        className="text-nx-danger-600 hover:bg-nx-danger-100 dark:text-nx-danger-300 dark:hover:bg-nx-danger-900/40 disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className={TFOOT}>
            <tr>
              <td colSpan={4} className="px-4 py-3 text-xs text-nx-muted dark:text-nx-mist">
                جمع کل ({toPersianDigits(totals.count)} ردیف)
              </td>
              <td className="px-4 py-3 text-left font-bold text-nx-navy dark:text-white">{rial(totals.amount)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </Surface>

      <Dialog
        open={Boolean(letterInvoice)}
        onOpenChange={(next) => {
          if (!next) setLetterInvoice(null)
        }}
        title="دریافت نامه صورت‌حساب"
        size="sm"
      >
        <p className="mb-3 text-[11px] text-slate-500 dark:text-nx-mist">
          {letterInvoice?.payer} — صورت‌حساب {letterInvoice?.letter_number}
        </p>
        <div className="grid gap-2">
          <Button
            variant="secondary"
            icon={Download}
            className="justify-start"
            onClick={() => {
              const target = letterInvoice
              setLetterInvoice(null)
              if (target) void downloadLetter(target, false)
            }}
          >
            نامه با سربرگ، امضا و مهر
          </Button>
          <Button
            variant="secondary"
            icon={Download}
            className="justify-start"
            onClick={() => {
              const target = letterInvoice
              setLetterInvoice(null)
              if (target) void downloadLetter(target, true)
            }}
          >
            نامه خام (بدون سربرگ، امضا و مهر)
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(paying)}
        onOpenChange={(next) => {
          if (!next) setPaying(null)
        }}
        title="ثبت پرداخت"
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPaying(null)}>
              انصراف
            </Button>
            <Button size="sm" onClick={() => void submitPayment()} disabled={savingPay} loading={savingPay}>
              ثبت پرداخت
            </Button>
          </>
        }
      >
            <p className="mb-3 text-[11px] text-slate-500 dark:text-nx-mist">
              {paying?.payer} — صورت‌حساب {paying?.letter_number}
            </p>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="مبلغ (ریال)" required error={payError} shakeKey={payAttempt}>
                  <input
                    type="number"
                    value={payForm.amount}
                    onChange={(e) => {
                      setPayForm({ ...payForm, amount: e.target.value })
                      setPayError('')
                    }}
                    className={INPUT}
                  />
                </Field>
                <JalaliDateInput
                  label="تاریخ پرداخت"
                  value={payForm.date}
                  onChange={(iso) => setPayForm({ ...payForm, date: iso })}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">شماره مرجع</label>
                <input
                  value={payForm.tracking}
                  onChange={(e) => setPayForm({ ...payForm, tracking: e.target.value })}
                  className={INPUT}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist">توضیحات (اختیاری)</label>
                <input
                  value={payForm.description}
                  onChange={(e) => setPayForm({ ...payForm, description: e.target.value })}
                  className={INPUT}
                />
              </div>
            </div>

      </Dialog>

      {selectedInvoice && (
        <InvoiceDetailModal
          invoiceIdOrCode={selectedInvoice.id}
          initialData={selectedInvoice}
          onClose={() => setSelectedInvoice(null)}
        />
      )}
    </div>
  )
}
