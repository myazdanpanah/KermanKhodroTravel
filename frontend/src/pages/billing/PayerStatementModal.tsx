import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../../api/client';
import { useToast } from '../../components/Toast';
import { rial, num, toPersianDigits } from './shared';
import { printCardElement } from '../../utils/printCard';
import {
  Download, FileText, Wallet, ArrowUpRight, ArrowDownLeft,
  Hash, ArrowDown, ArrowUp, Printer, MoreHorizontal
} from 'lucide-react';
import { Glass, Spinner } from 'glisse';
import { Button, Dialog, EmptyState, FilterTabs, SearchInput, StatCard } from '../../components/ui';

interface StatementRow {
  date: string;
  date_jalali: string;
  kind: string;
  payer_code: string;
  payer_name: string;
  description: string;
  reference: string;
  debit: number;
  credit: number;
  balance: number;
  approved_by?: string;
  requester?: string;
}

interface StatementData {
  payer: {
    code: string;
    name: string;
    national_id?: string;
    economic_code?: string;
    phone?: string;
    mobile?: string;
    address?: string;
  };
  breakdown: {
    invoices: number;
    debts: number;
    debit: number;
    payments: number;
    credits: number;
    credit: number;
    balance: number;
  };
  rows: StatementRow[];
}

interface Props {
  payerCode: string | null;
  payerName?: string;
  onClose: () => void;
}

const KIND_BADGES: Record<string, { label: string; cls: string; icon: any }> = {
  'صورتحساب': { label: 'صورت‌حساب', cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800', icon: FileText },
  'بدهی دستی': { label: 'بدهی دستی', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800', icon: ArrowUpRight },
  'پرداخت': { label: 'پرداخت وجه', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800', icon: Wallet },
  'بستانکاری': { label: 'اعلامیه بستانکاری', cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800', icon: ArrowDownLeft },
};

export default function PayerStatementModal({ payerCode, payerName, onClose }: Props) {
  const { toast } = useToast();
  const [data, setData] = useState<StatementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [dateSort, setDateSort] = useState<'desc' | 'asc'>('desc');
  const [exporting, setExporting] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  const cardPrintRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!payerCode) return;
    setLoading(true);
    let active = true;

    api.get(`/billing/payers/${encodeURIComponent(payerCode)}/statement/`)
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch((err) => {
        console.error('Error fetching statement:', err);
        if (active) toast('خطا در دریافت ریز حساب طرف حساب', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [payerCode, toast]);

  // The header actions live in one menu; a click outside or Escape closes it.
  useEffect(() => {
    if (!actionsOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!actionsRef.current?.contains(event.target as Node)) setActionsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActionsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [actionsOpen]);

  // Handle ESC key to close modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleDownloadExcel = async () => {
    if (!payerCode) return;
    setExporting(true);
    try {
      const response = await api.get('/billing/statements/excel/', {
        params: { payer: payerCode },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(response.data as Blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `statement-${payerCode}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast('فایل اکسل صورت وضعیت با موفقیت دانلود شد.', 'success');
    } catch {
      toast('خطا در دانلود فایل اکسل صورت وضعیت', 'error');
    } finally {
      setExporting(false);
    }
  };

  const filteredRows = useMemo(() => {
    if (!data?.rows) return [];
    const term = search.trim();
    const indexed = data.rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        const matchKind = kindFilter === 'all' || row.kind === kindFilter;
        if (!term) return matchKind;
        const matchText =
          row.description.includes(term) ||
          row.reference.includes(term) ||
          row.date_jalali.includes(term);
        return matchKind && matchText;
      });

    indexed.sort((a, b) => {
      const cmp = (a.row.date || '').localeCompare(b.row.date || '');
      if (cmp !== 0) return dateSort === 'desc' ? -cmp : cmp;
      return dateSort === 'desc' ? b.index - a.index : a.index - b.index;
    });

    return indexed.map((item) => item.row);
  }, [data?.rows, kindFilter, search, dateSort]);

  if (!payerCode) return null;

  return (
    <Dialog
      open
      onOpenChange={(next) => { if (!next) onClose() }}
      size="lg"
      className="nx-dialog-wide"
      title={
        <span className="flex flex-col gap-0.5">
          <span className="text-[10px] font-semibold text-nx-muted dark:text-nx-mist">
            ریز گردش حساب · کد {toPersianDigits(payerCode)}
          </span>
          <span className="text-base font-bold">{data?.payer.name || payerName || 'ریز گردش حساب'}</span>
        </span>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-nx-muted dark:text-nx-mist">کلید Esc یا دکمه بستن را برای خروج بزنید.</span>
          <div ref={actionsRef} className="print-hide relative flex flex-wrap items-center gap-2">
            {/* One action button instead of a row that overflows a tablet. */}
            <Button
              variant="secondary"
              size="sm"
              icon={MoreHorizontal}
              aria-haspopup="menu"
              aria-expanded={actionsOpen}
              onClick={() => setActionsOpen((value) => !value)}
            >
              عملیات
            </Button>
            {actionsOpen && (
              <Glass
                role="menu"
                variant="regular"
                className="nx-glass-menu absolute bottom-full end-0 z-50 mb-2 w-52"
                style={{ borderRadius: 18, padding: 6 }}
              >
                <Button
                  variant="ghost"
                  size="md"
                  icon={Printer}
                  className="min-h-11 w-full justify-start gap-2.5 text-sm"
                  disabled={loading || !data}
                  onClick={() => {
                    setActionsOpen(false);
                    printCardElement(
                      cardPrintRef.current,
                      `کاردکس حساب ${data?.payer.name || payerName || payerCode}`
                    );
                  }}
                >
                  چاپ کاردکس
                </Button>
                <Button
                  variant="ghost"
                  size="md"
                  icon={Download}
                  className="min-h-11 w-full justify-start gap-2.5 text-sm"
                  loading={exporting}
                  disabled={loading}
                  onClick={() => {
                    setActionsOpen(false);
                    void handleDownloadExcel();
                  }}
                >
                  {exporting ? 'در حال خروجی…' : 'دانلود اکسل'}
                </Button>
              </Glass>
            )}
            <Button variant="secondary" size="sm" onClick={onClose}>بستن</Button>
          </div>
        </div>
      }
    >
        <div ref={cardPrintRef} className="space-y-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500 dark:text-nx-mist gap-3">
              <Spinner size="md" className="text-nx-blue" aria-label="در حال دریافت ریز گردش حساب" />
              <p className="text-xs">در حال دریافت ریز گردش حساب…</p>
            </div>
          ) : !data ? (
            <div className="text-center py-16 text-slate-500 dark:text-nx-mist text-sm">
              اطلاعاتی برای این طرف حساب یافت نشد.
            </div>
          ) : (
            <>
              {/* Summary Cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatCard label="کل صورت‌حساب‌ها و بدهی" value={rial(data.breakdown.debit)} tone="debit" />
                <StatCard label="کل پرداخت‌ها و بستانکاری" value={rial(data.breakdown.credit)} tone="credit" />
                <StatCard
                  label="مانده حساب نهایی"
                  value={rial(data.breakdown.balance)}
                  tone={
                    data.breakdown.balance > 0
                      ? 'debit'
                      : data.breakdown.balance < 0
                        ? 'credit'
                        : 'neutral'
                  }
                />
                <StatCard label="تعداد کل تراکنش‌ها" value={`${num(data.rows.length)} تراکنش`} tone="accent" />
              </div>

              {/* Filters & Search */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <SearchInput
                  className="min-w-[220px] max-w-sm flex-1"
                  value={search}
                  onChange={setSearch}
                  placeholder="جستجو در شرح، شماره نامه، پیگیری..."
                />

                <FilterTabs
                  label="نوع سند"
                  value={kindFilter}
                  onChange={setKindFilter}
                  items={[
                    { value: 'all', label: 'همه اسناد' },
                    { value: 'صورتحساب', label: 'صورت‌حساب' },
                    { value: 'پرداخت', label: 'پرداخت' },
                    { value: 'بدهی دستی', label: 'بدهی دستی' },
                    { value: 'بستانکاری', label: 'بستانکاری' },
                  ]}
                />
              </div>

              {/* Transaction ledger: one scroll box, a pinned header, and the
                  balance columns always inside the view so the numbers read at a glance. */}
              <p className="text-[11px] text-nx-muted dark:text-nx-mist">
                همهٔ مبالغ به ریال است. برای دیدن شرح کامل هر ردیف، نشانگر را روی آن ببرید.
              </p>

              {/* Under 640px the table becomes one card per transaction, so the
                  reader never scrolls sideways to reach a balance. */}
              <div className="space-y-2 sm:hidden">
                {filteredRows.length === 0 ? (
                  <EmptyState
                    title="تراکنشی مطابق با فیلتر انتخابی یافت نشد"
                    description="فیلتر یا واژهٔ جستجو را کوتاه‌تر کنید."
                    className="border-0 bg-transparent dark:bg-transparent"
                  />
                ) : (
                  filteredRows.map((row, idx) => {
                    const badge = KIND_BADGES[row.kind] || {
                      label: row.kind,
                      cls: 'bg-slate-100 text-slate-700 border-slate-200',
                      icon: Hash,
                    };
                    const Icon = badge.icon;
                    return (
                      <article
                        key={`card-${row.date}-${row.reference}-${idx}`}
                        className="rounded-xl border border-nx-border bg-white p-3 dark:border-nx-navy-border dark:bg-nx-navy"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                            <Icon className="h-3 w-3 shrink-0" />
                            {badge.label}
                          </span>
                          <span className="shrink-0 text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                            {toPersianDigits(row.date_jalali || row.date)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[10px] text-nx-muted dark:text-nx-mist" title={row.reference}>
                          {toPersianDigits(row.reference) || '—'}
                        </p>
                        <p className="mt-1.5 line-clamp-2 text-[11px] leading-5 text-slate-700 dark:text-slate-300" title={row.description}>
                          {row.description || '—'}
                        </p>
                        <dl className="mt-2 grid grid-cols-3 gap-2 rounded-lg bg-nx-cream/70 p-2 text-center dark:bg-nx-navy-elevated/60">
                          <div>
                            <dt className="text-[10px] text-nx-muted dark:text-nx-mist">بدهکار</dt>
                            <dd className="text-[11px] font-medium tabular-nums text-rose-600 dark:text-rose-400">
                              {row.debit > 0 ? num(row.debit) : '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[10px] text-nx-muted dark:text-nx-mist">بستانکار</dt>
                            <dd className="text-[11px] font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                              {row.credit > 0 ? num(row.credit) : '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[10px] text-nx-muted dark:text-nx-mist">مانده</dt>
                            <dd
                              className={`text-[11px] font-bold tabular-nums ${
                                row.balance > 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : row.balance < 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {num(row.balance)}
                            </dd>
                          </div>
                        </dl>
                      </article>
                    );
                  })
                )}
              </div>

              <div className="hidden overflow-hidden rounded-xl border border-nx-border dark:border-nx-navy-border sm:block">
                <div className="max-h-[min(62vh,34rem)] overflow-auto">
                  <table className="w-full min-w-[520px] table-fixed text-xs">
                    <thead className="sticky top-0 z-10 border-b border-nx-border bg-white text-nx-navy dark:border-nx-navy-border dark:bg-nx-navy dark:text-slate-200">
                      <tr>
                        <th className="py-2.5 px-2 text-right w-[5.5rem] font-semibold">
                          <button
                            type="button"
                            onClick={() => setDateSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                            className="inline-flex items-center gap-1 hover:text-nx-blue dark:hover:text-nx-teal-ink dark:text-nx-teal transition select-none"
                            title={dateSort === 'desc' ? 'جدیدترین به قدیمی‌ترین (کلیک برای معکوس)' : 'قدیمی‌ترین به جدیدترین (کلیک برای معکوس)'}
                          >
                            <span>تاریخ</span>
                            {dateSort === 'desc' ? (
                              <ArrowDown className="w-3.5 h-3.5 text-nx-blue dark:text-nx-teal" />
                            ) : (
                              <ArrowUp className="w-3.5 h-3.5 text-nx-blue dark:text-nx-teal" />
                            )}
                          </button>
                        </th>
                        <th className="py-2.5 px-2 text-right w-[8rem] font-semibold">سند</th>
                        <th className="py-2.5 px-2 text-right font-semibold">شرح و توضیحات</th>
                        <th className="py-2.5 px-2 text-left w-[5.5rem] font-semibold">بدهکار</th>
                        <th className="py-2.5 px-2 text-left w-[5.5rem] font-semibold">بستانکار</th>
                        <th className="py-2.5 px-2 text-left w-[6rem] font-semibold">مانده</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-slate-400 dark:text-nx-mist">
                            تراکنشی مطابق با فیلتر انتخابی یافت نشد.
                          </td>
                        </tr>
                      ) : (
                        filteredRows.map((row, idx) => {
                          const badge = KIND_BADGES[row.kind] || {
                            label: row.kind,
                            cls: 'bg-slate-100 text-slate-700 border-slate-200',
                            icon: Hash,
                          };
                          const Icon = badge.icon;
                          return (
                            <tr
                              key={`${row.date}-${row.reference}-${idx}`}
                              className="hover:bg-slate-50 dark:hover:bg-white/5 transition"
                            >
                              <td
                                className="py-2 px-2 align-top text-[11px] whitespace-nowrap text-slate-700 dark:text-slate-300"
                                title={[row.approved_by && `تأیید: ${row.approved_by}`, row.requester && `صادر: ${row.requester}`]
                                  .filter(Boolean)
                                  .join(' — ')}
                              >
                                {toPersianDigits(row.date_jalali || row.date)}
                              </td>
                              <td className="py-2 px-2 align-top">
                                <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                                  <Icon className="h-3 w-3 shrink-0" />
                                  {badge.label}
                                </span>
                                <div className="mt-0.5 truncate text-[10px] text-nx-muted dark:text-nx-mist" title={row.reference}>
                                  {toPersianDigits(row.reference) || '—'}
                                </div>
                              </td>
                              <td className="py-2 px-2 align-top text-slate-700 dark:text-slate-300">
                                <p className="truncate text-[11px] leading-5" title={row.description}>
                                  {row.description || '—'}
                                </p>
                              </td>
                              <td className="py-2 px-2 align-top text-left font-medium tabular-nums whitespace-nowrap text-rose-600 dark:text-rose-400">
                                {row.debit > 0 ? num(row.debit) : '—'}
                              </td>
                              <td className="py-2 px-2 align-top text-left font-medium tabular-nums whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                                {row.credit > 0 ? num(row.credit) : '—'}
                              </td>
                              <td className={`py-2 px-2 align-top text-left font-bold tabular-nums whitespace-nowrap ${
                                row.balance > 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : row.balance < 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}>
                                {num(row.balance)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {filteredRows.length > 0 && (
                      <tfoot className="sticky bottom-0 border-t border-slate-200 bg-slate-50 font-semibold text-slate-800 dark:border-nx-navy-border dark:bg-nx-navy-elevated dark:text-white">
                        <tr>
                          <td colSpan={3} className="py-2.5 px-3 text-left text-xs">
                            مجموع صفحه ({num(filteredRows.length)} مورد، به ریال):
                          </td>
                          <td className="py-2.5 px-2 text-left text-rose-600 dark:text-rose-400 whitespace-nowrap">
                            {rial(filteredRows.reduce((acc, r) => acc + r.debit, 0))}
                          </td>
                          <td className="py-2.5 px-2 text-left text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {rial(filteredRows.reduce((acc, r) => acc + r.credit, 0))}
                          </td>
                          <td className="py-2.5 px-2 text-left text-slate-900 dark:text-white whitespace-nowrap">
                            {rial(data.breakdown.balance)}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
    </Dialog>
  );
}
