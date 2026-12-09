import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../../api/client';
import { useToast } from '../../components/Toast';
import { rial, num, toPersianDigits } from './shared';
import { printCardElement } from '../../utils/printCard';
import {
  Download, FileText, Wallet, ArrowUpRight, ArrowDownLeft,
  Hash, ArrowDown, ArrowUp, Printer, CheckCircle2
} from 'lucide-react';
import { Spinner } from 'glisse';
import { Button, Dialog, FilterTabs, SearchInput, StatCard } from '../../components/ui';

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
          <span className="text-[10px] font-semibold text-nx-mist">
            ریز گردش حساب · کد {toPersianDigits(payerCode)}
          </span>
          <span className="text-base font-bold">{data?.payer.name || payerName || 'ریز گردش حساب'}</span>
        </span>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-nx-mist">کلید Esc یا دکمه بستن را برای خروج بزنید.</span>
          <div className="print-hide flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={Printer}
              disabled={loading || !data}
              onClick={() =>
                printCardElement(
                  cardPrintRef.current,
                  `کاردکس حساب ${data?.payer.name || payerName || payerCode}`
                )
              }
            >
              چاپ کاردکس
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={Download}
              loading={exporting}
              disabled={loading}
              onClick={handleDownloadExcel}
            >
              {exporting ? 'در حال خروجی…' : 'دانلود اکسل'}
            </Button>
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

              {/* Transaction Ledger Table */}
              <div className="overflow-hidden rounded-xl border border-nx-border dark:border-nx-navy-border">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-xs">
                    <thead className="border-b border-nx-navy/10 bg-white/55 text-nx-navy/80 dark:border-nx-navy-border dark:bg-white/5 dark:text-slate-300">
                      <tr>
                        <th className="py-2.5 px-3 text-center w-12 font-semibold">ردیف</th>
                        <th className="py-2.5 px-3 text-right w-28 font-semibold">
                          <button
                            type="button"
                            onClick={() => setDateSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                            className="inline-flex items-center gap-1 hover:text-nx-blue dark:hover:text-nx-teal transition select-none"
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
                        <th className="py-2.5 px-3 text-right w-28 font-semibold">نوع سند</th>
                        <th className="py-2.5 px-3 text-right w-36 font-semibold">شماره مرجع / نامه</th>
                        <th className="py-2.5 px-3 text-right w-36 font-semibold">تأییدکننده</th>
                        <th className="py-2.5 px-3 text-right font-semibold">شرح و توضیحات</th>
                        <th className="py-2.5 px-3 text-left w-32 font-semibold">بدهکار</th>
                        <th className="py-2.5 px-3 text-left w-32 font-semibold">بستانکار</th>
                        <th className="py-2.5 px-3 text-left w-36 font-semibold">مانده لحظه‌ای</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-12 text-center text-slate-400 dark:text-nx-mist">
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
                              <td className="py-2 px-3 text-center text-[11px] text-slate-400">
                                {toPersianDigits(idx + 1)}
                              </td>
                              <td className="py-2 px-3 text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {toPersianDigits(row.date_jalali || row.date)}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium ${badge.cls}`}>
                                  <Icon className="w-3 h-3" />
                                  {badge.label}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-[160px]" title={row.reference}>
                                {toPersianDigits(row.reference) || '—'}
                              </td>
                              <td className="py-2 px-3 text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {row.approved_by ? (
                                  <div className="flex flex-col">
                                    <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                      {row.approved_by}
                                    </span>
                                    {row.requester && row.requester !== row.approved_by && (
                                      <span className="text-[10px] text-slate-400 dark:text-nx-mist">
                                        صادرکننده: {row.requester}
                                      </span>
                                    )}
                                  </div>
                                ) : row.requester ? (
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                    صادرکننده: {row.requester}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 dark:text-slate-500">—</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-xs truncate" title={row.description}>
                                {row.description || '—'}
                              </td>
                              <td className="py-2 px-3 text-left font-medium text-rose-600 dark:text-rose-400 whitespace-nowrap">
                                {row.debit > 0 ? num(row.debit) : '—'}
                              </td>
                              <td className="py-2 px-3 text-left font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                {row.credit > 0 ? num(row.credit) : '—'}
                              </td>
                              <td className={`py-2 px-3 text-left font-bold whitespace-nowrap ${
                                row.balance > 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : row.balance < 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}>
                                {rial(row.balance)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {filteredRows.length > 0 && (
                      <tfoot className="bg-slate-50 dark:bg-nx-navy-elevated font-semibold text-slate-800 dark:text-white border-t border-slate-200 dark:border-nx-navy-border">
                        <tr>
                          <td colSpan={6} className="py-2.5 px-3 text-left text-xs">
                            مجموع صفحه ({num(filteredRows.length)} مورد):
                          </td>
                          <td className="py-2.5 px-3 text-left text-rose-600 dark:text-rose-400 whitespace-nowrap">
                            {rial(filteredRows.reduce((acc, r) => acc + r.debit, 0))}
                          </td>
                          <td className="py-2.5 px-3 text-left text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {rial(filteredRows.reduce((acc, r) => acc + r.credit, 0))}
                          </td>
                          <td className="py-2.5 px-3 text-left text-slate-900 dark:text-white whitespace-nowrap">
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
