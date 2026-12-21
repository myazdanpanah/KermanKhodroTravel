/**
 * Daily bank/cash balances for the management dashboard.
 *
 * Reads and writes the accounting module's BankAccount rows through the
 * existing /finance/bank-accounts/ API. Finance, CEO and admin users can edit
 * each balance, add an account or remove one; everybody else sees a read-only
 * list.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createBankAccount,
  deleteBankAccount,
  getBankAccounts,
  updateBankAccount,
} from '../../api/finance';
import { useToast } from '../../components/Toast';
import { useAuthStore } from '../../store/authStore';
import {
  Button,
  Dialog,
  EmptyState,
  Field,
  Select,
  Spinner,
  inputClass,
} from '../../components/ui';
import { num, rial } from './shared';
import { formatJalali } from '../../lib/jalali';
import { Landmark, Plus, Power, Save, Trash2 } from 'lucide-react';

interface BankAccountRow {
  id: number;
  name: string;
  account_type: 'bank' | 'cash' | 'petty_cash';
  bank_name: string;
  branch_name?: string;
  account_number?: string;
  current_balance: number;
  is_active: boolean;
  updated_at?: string;
}

const TYPE_LABELS: Record<string, string> = {
  bank: 'حساب بانکی',
  cash: 'صندوق نقدی',
  petty_cash: 'تنخواه‌گردان',
};

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Turn Persian/Arabic digits and thousands separators into a plain integer. */
function parseAmount(raw: string | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  let text = '';
  for (const char of String(raw)) {
    const fa = PERSIAN_DIGITS.indexOf(char);
    const ar = ARABIC_DIGITS.indexOf(char);
    if (fa !== -1) text += String(fa);
    else if (ar !== -1) text += String(ar);
    else text += char;
  }
  text = text.replace(/[,٬\s]/g, '');
  if (!/^-?\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
}

function extractList(response: unknown): BankAccountRow[] {
  const payload = (response as { data?: unknown })?.data as
    | BankAccountRow[]
    | { data?: BankAccountRow[] }
    | undefined;
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray((payload as { data?: BankAccountRow[] }).data)) {
    return (payload as { data: BankAccountRow[] }).data;
  }
  return [];
}

function errorText(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: Record<string, unknown> } })?.response?.data;
  const message = data?.message ?? data?.error ?? data?.detail;
  return typeof message === 'string' && message.trim() ? message : fallback;
}

export default function BankBalancesModal({
  onClose,
  onChanged,
}: {
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { toast } = useToast();
  const { user } = useAuthStore();
  const role = user?.role || '';
  const canEdit =
    Boolean(user?.is_superuser) || ['finance', 'ceo', 'admin'].includes(role);

  const [rows, setRows] = useState<BankAccountRow[]>([]);
  const [balances, setBalances] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [newRow, setNewRow] = useState({
    name: '',
    account_type: 'bank',
    bank_name: '',
    current_balance: '',
  });
  const [newErrors, setNewErrors] = useState<{ name?: string; balance?: string }>({});
  const [newAttempt, setNewAttempt] = useState(0);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getBankAccounts();
      const list = extractList(res);
      setRows(list);
      const next: Record<number, string> = {};
      list.forEach((row) => {
        next[row.id] = String(row.current_balance);
      });
      setBalances(next);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        setError(
          'دسترسی به ماژول حسابداری فعال نیست. از «تنظیمات ← ماژول‌ها» ماژول مالی (finance) را برای شرکت فعال کنید.'
        );
      } else {
        setError('دریافت فهرست حساب‌های بانکی انجام نشد.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const total = useMemo(
    () =>
      rows.reduce((acc, row) => {
        if (!row.is_active) return acc;
        const value = parseAmount(balances[row.id]);
        return acc + (value ?? row.current_balance);
      }, 0),
    [rows, balances]
  );

  const lastUpdated = useMemo(
    () =>
      rows.reduce<string | null>((latest, row) => {
        const stamp = row.updated_at || null;
        if (!stamp) return latest;
        return !latest || stamp > latest ? stamp : latest;
      }, null),
    [rows]
  );

  const dirty = useMemo(
    () =>
      rows.some((row) => {
        const value = balances[row.id];
        return value !== undefined && parseAmount(value) !== row.current_balance;
      }),
    [rows, balances]
  );

  const refreshAfterChange = async () => {
    await load();
    onChanged?.();
  };

  const saveChanges = async () => {
    const changed = rows.filter((row) => {
      const value = balances[row.id];
      return value !== undefined && parseAmount(value) !== row.current_balance;
    });
    if (changed.length === 0) return;
    const invalidRows = changed.filter((row) => parseAmount(balances[row.id]) === null);
    if (invalidRows.length > 0) {
      setRowErrors(Object.fromEntries(invalidRows.map((row) => [row.id, 'عدد صحیح به ریال وارد کنید.'])));
      toast('موجودی هر حساب باید عدد صحیح به ریال باشد.', 'error');
      return;
    }
    setRowErrors({});
    setSaving(true);
    try {
      for (const row of changed) {
        await updateBankAccount(row.id, {
          current_balance: parseAmount(balances[row.id]),
        });
      }
      toast('مانده موجودی بانک‌ها ذخیره شد.', 'success');
      await refreshAfterChange();
    } catch (err) {
      toast(errorText(err, 'ذخیرهٔ مانده موجودی انجام نشد.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const addAccount = async () => {
    const amount = parseAmount(newRow.current_balance);
    const nextErrors = {
      name: newRow.name.trim() ? undefined : 'نام حساب را وارد کنید.',
      balance: amount === null ? 'موجودی باید عدد صحیح به ریال باشد.' : undefined,
    };
    setNewErrors(nextErrors);
    if (nextErrors.name || nextErrors.balance) {
      setNewAttempt((n) => n + 1);
      toast(nextErrors.name || nextErrors.balance || 'اطلاعات حساب کامل نیست.', 'error');
      return;
    }
    setSaving(true);
    try {
      await createBankAccount({
        name: newRow.name.trim(),
        account_type: newRow.account_type,
        bank_name: newRow.bank_name.trim(),
        current_balance: amount,
      });
      toast('حساب جدید ثبت شد.', 'success');
      setNewErrors({});
      setNewRow({ name: '', account_type: 'bank', bank_name: '', current_balance: '' });
      setAdding(false);
      await refreshAfterChange();
    } catch (err) {
      toast(errorText(err, 'ثبت حساب جدید انجام نشد.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: BankAccountRow) => {
    setBusyId(row.id);
    try {
      await updateBankAccount(row.id, { is_active: !row.is_active });
      toast(row.is_active ? 'حساب غیرفعال شد.' : 'حساب فعال شد.', 'success');
      await refreshAfterChange();
    } catch (err) {
      toast(errorText(err, 'تغییر وضعیت حساب انجام نشد.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const removeAccount = async (row: BankAccountRow) => {
    setBusyId(row.id);
    try {
      await deleteBankAccount(row.id);
      toast('حساب حذف شد.', 'success');
      await refreshAfterChange();
    } catch (err) {
      toast(
        errorText(
          err,
          'حذف حساب انجام نشد. اگر در پرداخت‌ها یا دریافت‌ها استفاده شده، آن را غیرفعال کنید.'
        ),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="lg"
      title={
        <span className="flex flex-col gap-0.5">
          <span className="text-[10px] font-semibold text-nx-muted dark:text-nx-mist">
            مانده موجودی بانک‌ها · به‌ریال
          </span>
          <span className="text-base font-bold">بانک‌ها، صندوق و تنخواه</span>
        </span>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-nx-muted dark:text-nx-mist">
            {canEdit
              ? 'موجودی هر حساب را وارد کنید و «ذخیره» را بزنید.'
              : 'نمایش مانده موجودی؛ ویرایش فقط برای کاربر مالی است.'}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              بستن
            </Button>
            {canEdit && (
              <Button
                variant="primary"
                size="sm"
                icon={Save}
                loading={saving}
                disabled={!dirty || loading}
                onClick={() => void saveChanges()}
              >
                ذخیره
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {loading && rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-slate-500 dark:text-nx-mist">
            <Spinner size="lg" className="text-nx-blue" aria-label="در حال بارگذاری" />
            <p className="text-xs">در حال بارگذاری مانده بانک‌ها…</p>
          </div>
        ) : error ? (
          <EmptyState
            icon={Landmark}
            title="مانده بانک‌ها در دسترس نیست"
            description={error}
            action={
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                تلاش دوباره
              </Button>
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nx-border bg-nx-cream/60 p-3 dark:border-nx-navy-border dark:bg-nx-navy-elevated/60">
              <div>
                <p className="text-[11px] text-nx-muted dark:text-nx-mist">جمع مانده موجودی بانک‌ها</p>
                <p className="text-base font-bold text-nx-navy dark:text-white">{rial(total)}</p>
              </div>
              <p className="text-[11px] text-nx-muted dark:text-nx-mist">
                آخرین به‌روزرسانی:{' '}
                {lastUpdated ? formatJalali(lastUpdated.slice(0, 10)) : 'ثبت نشده'}
              </p>
            </div>

            {rows.length === 0 ? (
              <EmptyState
                icon={Landmark}
                title="هنوز حسابی ثبت نشده است"
                description={
                  canEdit
                    ? 'با دکمهٔ «افزودن حساب» حساب بانکی، صندوق یا تنخواه را اضافه کنید.'
                    : 'کاربر مالی هنوز حسابی ثبت نکرده است.'
                }
              />
            ) : (
              <div className="overflow-hidden rounded-xl border border-nx-border dark:border-nx-navy-border">
                <div className="max-h-[min(55vh,30rem)] overflow-auto">
                  <table className="w-full min-w-[560px] text-xs">
                    <thead className="sticky top-0 z-10 border-b border-nx-border bg-white text-nx-navy dark:border-nx-navy-border dark:bg-nx-navy dark:text-slate-200">
                      <tr>
                        <th className="py-2.5 px-3 text-right font-semibold">نام حساب</th>
                        <th className="py-2.5 px-3 text-right font-semibold">نوع</th>
                        <th className="py-2.5 px-3 text-right font-semibold">بانک</th>
                        <th className="py-2.5 px-3 text-left font-semibold">موجودی (ریال)</th>
                        {canEdit && <th className="py-2.5 px-3 text-left font-semibold">عملیات</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {rows.map((row) => (
                        <tr
                          key={row.id}
                          className={`hover:bg-slate-50 dark:hover:bg-white/5 ${
                            row.is_active ? '' : 'opacity-60'
                          }`}
                        >
                          <td className="py-2 px-3 align-middle">
                            <p className="font-medium text-nx-navy dark:text-white">{row.name}</p>
                            {!row.is_active && (
                              <span className="text-[10px] text-nx-muted dark:text-nx-mist">غیرفعال</span>
                            )}
                          </td>
                          <td className="py-2 px-3 align-middle text-slate-600 dark:text-nx-mist">
                            {TYPE_LABELS[row.account_type] || row.account_type}
                          </td>
                          <td className="py-2 px-3 align-middle text-slate-600 dark:text-nx-mist">
                            {row.bank_name || '—'}
                          </td>
                          <td className="py-2 px-3 align-middle text-left">
                            {canEdit ? (
                              <div>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  dir="ltr"
                                  aria-label={`موجودی ${row.name}`}
                                  className={`${inputClass} min-h-9 max-w-[11rem] text-left tabular-nums${rowErrors[row.id] ? ' border-nx-danger-500' : ''}`}
                                  value={balances[row.id] ?? ''}
                                  onChange={(event) => {
                                    setRowErrors((prev) => {
                                      if (!prev[row.id]) return prev;
                                      const next = { ...prev };
                                      delete next[row.id];
                                      return next;
                                    });
                                    setBalances((prev) => ({
                                      ...prev,
                                      [row.id]: event.target.value,
                                    }));
                                  }}
                                />
                                {rowErrors[row.id] ? (
                                  <p className="mt-1 text-right text-[11px] text-nx-danger-600">{rowErrors[row.id]}</p>
                                ) : null}
                              </div>
                            ) : (
                              <span className="font-bold tabular-nums text-nx-navy dark:text-white">
                                {rial(row.current_balance)}
                              </span>
                            )}
                          </td>
                          {canEdit && (
                            <td className="py-2 px-3 align-middle text-left">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon={Power}
                                  loading={busyId === row.id}
                                  title={row.is_active ? 'غیرفعال کردن' : 'فعال کردن'}
                                  aria-label={row.is_active ? 'غیرفعال کردن حساب' : 'فعال کردن حساب'}
                                  onClick={() => void toggleActive(row)}
                                />
                                <Button
                                  variant="danger"
                                  size="sm"
                                  icon={Trash2}
                                  title="حذف حساب"
                                  aria-label={`حذف حساب ${row.name}`}
                                  disabled={busyId === row.id}
                                  onClick={() => void removeAccount(row)}
                                />
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {canEdit && (
              <div className="rounded-xl border border-nx-border p-3 dark:border-nx-navy-border">
                {adding ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label="نام حساب" required htmlFor="bank-new-name" error={newErrors.name} shakeKey={newAttempt}>
                        <input
                          id="bank-new-name"
                          type="text"
                          className={inputClass}
                          placeholder="مثلاً حساب بانک ملت شعبه ولیعصر"
                          value={newRow.name}
                          onChange={(event) => {
                            setNewRow((prev) => ({ ...prev, name: event.target.value }));
                            setNewErrors((prev) => ({ ...prev, name: undefined }));
                          }}
                        />
                      </Field>
                      <Field label="نوع حساب" htmlFor="bank-new-type">
                        <Select
                          id="bank-new-type"
                          ariaLabel="نوع حساب"
                          value={newRow.account_type}
                          onChange={(event) =>
                            setNewRow((prev) => ({ ...prev, account_type: event.target.value }))
                          }
                        >
                          <option value="bank">حساب بانکی</option>
                          <option value="cash">صندوق نقدی</option>
                          <option value="petty_cash">تنخواه‌گردان</option>
                        </Select>
                      </Field>
                      <Field label="نام بانک / شعبه" htmlFor="bank-new-bank">
                        <input
                          id="bank-new-bank"
                          type="text"
                          className={inputClass}
                          placeholder="اختیاری"
                          value={newRow.bank_name}
                          onChange={(event) =>
                            setNewRow((prev) => ({ ...prev, bank_name: event.target.value }))
                          }
                        />
                      </Field>
                      <Field label="موجودی (ریال)" required htmlFor="bank-new-balance" error={newErrors.balance} shakeKey={newAttempt}>
                        <input
                          id="bank-new-balance"
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          className={`${inputClass} text-left tabular-nums`}
                          placeholder="0"
                          value={newRow.current_balance}
                          onChange={(event) => {
                            setNewRow((prev) => ({
                              ...prev,
                              current_balance: event.target.value,
                            }));
                            setNewErrors((prev) => ({ ...prev, balance: undefined }));
                          }}
                        />
                      </Field>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setAdding(false);
                          setNewRow({
                            name: '',
                            account_type: 'bank',
                            bank_name: '',
                            current_balance: '',
                          });
                        }}
                      >
                        انصراف
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        icon={Plus}
                        loading={saving}
                        onClick={() => void addAccount()}
                      >
                        ثبت حساب
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Plus}
                    onClick={() => setAdding(true)}
                  >
                    افزودن حساب
                  </Button>
                )}
              </div>
            )}

            {rows.length > 0 && (
              <p className="text-[11px] text-nx-muted dark:text-nx-mist">
                جمع نمایش‌داده‌شده {num(total)} ریال است و فقط حساب‌های فعال در کارت داشبورد حساب می‌شوند.
              </p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
