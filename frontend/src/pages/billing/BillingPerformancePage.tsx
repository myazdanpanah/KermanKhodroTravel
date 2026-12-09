import { useEffect, useMemo, useState } from 'react'
import api from '../../api/client'
import { useToast } from '../../components/Toast'
import { num, rial, toPersianDigits, TD, TH, THEAD, TFOOT, TR, type AgingBucketKey, type AgingReport, type Payer } from './shared'
import { Button, PageHeader, SearchInput, Surface, TableLoading } from '../../components/ui'
import { Download, Gauge, Eye } from 'lucide-react'
import PayerStatementModal from './PayerStatementModal'

const AGING_COLUMNS: { key: AgingBucketKey; label: string }[] = [
  { key: 'd0_30', label: '۰ تا ۳۰ روز' },
  { key: 'd31_60', label: '۳۱ تا ۶۰ روز' },
  { key: 'd61_90', label: '۶۱ تا ۹۰ روز' },
  { key: 'd90_plus', label: 'بیش از ۹۰ روز' },
]

/**
 * Performance is a three-figure ledger per company: what they owe, what they
 * have paid and the remaining balance. Invoices, manual debts, payments and
 * credits are only the inputs; their breakdown lives on the dashboard.
 */
export default function BillingPerformancePage() {
  const { toast } = useToast()
  const [rows, setRows] = useState<Payer[]>([])
  const [aging, setAging] = useState<AgingReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState('')
  const [selectedPayer, setSelectedPayer] = useState<{ code: string; name: string } | null>(null)
  const [search, setSearch] = useState('')

  /** One search box for both ledgers: a code, Persian or Latin, or a name. */
  const query = search.trim()
  const matches = (code: string, name: string) =>
    !query ||
    name.includes(query) ||
    code.includes(query) ||
    toPersianDigits(code).includes(toPersianDigits(query))

  const shownRows = useMemo(
    () => (query ? rows.filter((row) => matches(row.code, row.name)) : rows),
    [rows, query]
  )
  const shownAging = useMemo(
    () => (aging?.rows || []).filter((row) => matches(row.payer_code, row.payer_name)),
    [aging, query]
  )

  const downloadStatement = async (payerCode?: string) => {
    setExporting(payerCode || 'all')
    try {
      const response = await api.get('/billing/statements/excel/', {
        params: payerCode ? { payer: payerCode } : {},
        responseType: 'blob',
      })
      const url = URL.createObjectURL(response.data as Blob)
      const link = document.createElement('a')
      link.href = url
      link.download = payerCode ? `statement-${payerCode}.xlsx` : 'statements.xlsx'
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      toast('فایل اکسل صورت وضعیت آماده شد.', 'success')
    } catch {
      toast('خروجی اکسل ناموفق بود.', 'error')
    } finally {
      setExporting('')
    }
  }

  useEffect(() => {
    Promise.all([api.get('/billing/payers/'), api.get('/billing/aging/')])
      .then(([payers, report]) => {
        setRows(payers.data)
        setAging(report.data)
      })
      .catch(() => toast('خطا در دریافت عملکرد شرکت‌ها', 'error'))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const totals = useMemo(
    () =>
      shownRows.reduce(
        (acc, row) => {
          const b = row.balance || { invoices: 0, manual_debts: 0, payments: 0, credits: 0, balance: 0 }
          return {
            debt: acc.debt + b.invoices + b.manual_debts,
            credit: acc.credit + b.payments + b.credits,
            balance: acc.balance + b.balance,
          }
        },
        { debt: 0, credit: 0, balance: 0 }
      ),
    [shownRows]
  )

  return (
    <div className="space-y-4" dir="rtl">
      <PageHeader
        title="عملکرد"
        subtitle="بدهکاری، بستانکاری و ماندهٔ هر شرکت"
        icon={Gauge}
        actions={
          <>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="جستجوی طرف‌حساب یا کد…"
              className="w-full sm:w-64"
            />
            <Button variant="secondary" onClick={() => downloadStatement()} disabled={exporting === 'all'} icon={Download}>
              {exporting === 'all' ? 'در حال ساخت…' : 'خروجی اکسل صورت وضعیت'}
            </Button>
          </>
        }
      />

      <Surface padding="none" className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={`${TH} text-right`}>کد</th>
              <th className={`${TH} text-right`}>شرکت</th>
              <th className={`${TH} text-left`}>بدهکاری</th>
              <th className={`${TH} text-left`}>بستانکاری</th>
              <th className={`${TH} text-left`}>مانده</th>
            </tr>
          </thead>
          <tbody>
            {loading && <TableLoading colSpan={5} />}
            {!loading && shownRows.length === 0 && (
              <tr><td colSpan={5} className="py-8 text-center text-xs text-nx-muted dark:text-nx-mist">{query ? 'طرف‌حسابی با این جستجو پیدا نشد.' : 'شرکتی ثبت نشده است.'}</td></tr>
            )}
            {shownRows.map((row) => {
              const b = row.balance || { invoices: 0, manual_debts: 0, payments: 0, credits: 0, balance: 0 }
              const debt = b.invoices + b.manual_debts
              const credit = b.payments + b.credits
              return (
                <tr
                  key={row.code}
                  onClick={() => setSelectedPayer({ code: row.code, name: row.name })}
                  className={`${TR} cursor-pointer`}
                >
                  <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{toPersianDigits(row.code)}</td>
                  <td className={`${TD} font-medium text-nx-navy dark:text-white`}>
                    <span className="hover:underline flex items-center gap-1.5 inline-flex">
                      {row.name}
                      <Eye className="w-3.5 h-3.5 text-nx-blue opacity-0 group-hover:opacity-100 transition" />
                    </span>
                    {row.parent_name && <span className="text-[10px] text-nx-muted dark:text-nx-mist/70"> ({row.parent_name})</span>}
                    <button
                      type="button"
                      title="صورت وضعیت اکسل این شرکت"
                      onClick={(e) => {
                        e.stopPropagation()
                        downloadStatement(row.code)
                      }}
                      disabled={exporting === row.code}
                      className="mr-2 inline-flex align-middle text-slate-400 hover:text-nx-blue dark:text-nx-mist disabled:opacity-40"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </td>
                  <td className={`${TD} text-left text-rose-500 dark:text-rose-400`}>{rial(debt)}</td>
                  <td className={`${TD} text-left text-emerald-600 dark:text-emerald-400`}>{rial(credit)}</td>
                  <td className={`${TD} text-left font-bold ${b.balance > 0 ? 'text-rose-500 dark:text-rose-400' : b.balance < 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-nx-navy dark:text-white'}`}>
                    {rial(b.balance)}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot className={TFOOT}>
            <tr>
              <td colSpan={2} className="px-4 py-3 text-xs text-nx-muted dark:text-nx-mist">جمع ({num(shownRows.length)} شرکت)</td>
              <td className={`px-4 py-3 text-left font-medium text-nx-navy dark:text-white`}>{rial(totals.debt)}</td>
              <td className={`px-4 py-3 text-left font-medium text-nx-navy dark:text-white`}>{rial(totals.credit)}</td>
              <td className="px-4 py-3 text-left font-bold text-nx-navy dark:text-white">{rial(totals.balance)}</td>
            </tr>
          </tfoot>
        </table>
      </Surface>

      <Surface padding="none" className="overflow-x-auto">
        <div className="px-4 pb-2 pt-4">
          <h2 className="text-sm font-bold text-nx-navy dark:text-white">سابقهٔ مطالبات</h2>
          <p className="text-xs text-nx-muted dark:text-nx-mist">
            صورتحساب‌های باز به تفکیک عمر (پرداخت‌ها به ترتیب از قدیمی‌ترین فاکتور کسر شده‌اند)
          </p>
        </div>
        <table className="w-full min-w-[720px] text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={`${TH} text-right`}>کد</th>
              <th className={`${TH} text-right`}>شرکت</th>
              {AGING_COLUMNS.map((column) => (
                <th key={column.key} className={`${TH} text-left`}>
                  {column.label}
                </th>
              ))}
              <th className={`${TH} text-left`}>جمع باز</th>
            </tr>
          </thead>
          <tbody>
            {loading && <TableLoading colSpan={7} />}
            {!loading && shownAging.length === 0 && (
              <tr><td colSpan={7} className="py-8 text-center text-xs text-nx-muted dark:text-nx-mist">{query ? 'مطابقی با این جستجو در سابقهٔ مطالبات نیست.' : 'مطالبهٔ بازی وجود ندارد.'}</td></tr>
            )}
            {shownAging.map((row) => (
              <tr
                key={row.payer_code}
                onClick={() => setSelectedPayer({ code: row.payer_code, name: row.payer_name })}
                className={`${TR} cursor-pointer`}
              >
                <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{toPersianDigits(row.payer_code)}</td>
                <td className={`${TD} font-medium text-nx-navy hover:underline dark:text-white`}>{row.payer_name}</td>
                {AGING_COLUMNS.map((column) => (
                  <td
                    key={column.key}
                    className={`${TD} text-left ${column.key === 'd90_plus' && row[column.key] > 0 ? 'font-semibold text-rose-500 dark:text-rose-400' : 'text-nx-navy dark:text-white'}`}
                  >
                    {rial(row[column.key])}
                  </td>
                ))}
                <td className={`${TD} text-left font-bold text-nx-navy dark:text-white`}>{rial(row.total_open)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className={TFOOT}>
            <tr>
              <td colSpan={2} className="px-4 py-3 text-xs text-nx-muted dark:text-nx-mist">
                جمع ({num(shownAging.length)} شرکت)
              </td>
              {AGING_COLUMNS.map((column) => (
                <td key={column.key} className={`px-4 py-3 text-left font-medium text-nx-navy dark:text-white`}>
                  {rial(aging?.totals[column.key] || 0)}
                </td>
              ))}
              <td className="px-4 py-3 text-left font-bold text-nx-navy dark:text-white">{rial(aging?.totals.total_open || 0)}</td>
            </tr>
          </tfoot>
        </table>
      </Surface>

      {/* Detailed Company Statement / Ledger Modal */}
      {selectedPayer && (
        <PayerStatementModal
          payerCode={selectedPayer.code}
          payerName={selectedPayer.name}
          onClose={() => setSelectedPayer(null)}
        />
      )}
    </div>
  )
}
