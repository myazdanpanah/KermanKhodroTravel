/**
 * Contract registry — each contract gets its own office letter automatically.
 *
 * Documents attach to that generated letter, so they inherit the same private
 * storage, download checks and audit trail as any other letter attachment.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle, CheckCircle2, FileSignature, FileText, Link2, Paperclip, Plus, X,
} from 'lucide-react';
import { officeApi, type ContractRecord, type OfficeMeta } from '../../api/office';
import { useToast } from '../../components/Toast';
import JalaliDateInput from '../../components/JalaliDateInput';
import { apiErrorMessage } from '../../lib/apiError';
import { formatJalali } from '../../lib/jalali';
import {
  Select, Button, Dialog, EmptyState, ErrorState, Field, ListSkeleton, SearchInput, inputClass, Spinner,
} from '../../components/ui'

const CARD = 'rounded-xl border border-nx-border bg-white p-4 dark:border-nx-navy-border dark:bg-nx-navy';
const CURRENCIES = [
  { value: 'IRR', label: 'ریال' },
  { value: 'IRT', label: 'تومان' },
  { value: 'USD', label: 'دلار' },
  { value: 'EUR', label: 'یورو' },
];

function money(value: string | null, currency: string) {
  if (value === null || value === '') return '—';
  const label = CURRENCIES.find((item) => item.value === currency)?.label || currency;
  return `${Number(value).toLocaleString('fa-IR')} ${label}`;
}

type UploadRow = { file: File; progress: number; status: 'pending' | 'uploading' | 'done' | 'error'; error?: string };

export default function ContractsPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [meta, setMeta] = useState<OfficeMeta | null>(null);
  const [rows, setRows] = useState<ContractRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; counterparty?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (showForm) setErrors({});
  }, [showForm]);
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [rowUpload, setRowUpload] = useState<{ id: number; percent: number; name: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const rowFileInput = useRef<HTMLInputElement>(null);
  const rowUploadTarget = useRef<ContractRecord | null>(null);
  const [form, setForm] = useState({
    title: '', counterparty: '', contract_number: '', amount: '', currency: 'IRR',
    start_date_jalali: '', end_date_jalali: '', description: '', secretariat_id: '',
  });

  const load = async (term = '') => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await officeApi.getContracts(term || undefined);
      setRows(res.data.data);
    } catch (error) {
      setLoadError(true);
      toast(apiErrorMessage(error, 'دریافت قراردادها انجام نشد'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    officeApi.getMeta().then((res) => setMeta(res.data.data)).catch(() => undefined);
  }, []);

  const patchUpload = (index: number, patch: Partial<UploadRow>) => {
    setUploads((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setUploads((prev) => [
      ...prev,
      ...Array.from(list).map<UploadRow>((file) => ({ file, progress: 0, status: 'pending' })),
    ]);
  };

  const submit = async () => {
    const nextErrors = {
      title: form.title.trim() ? undefined : 'عنوان قرارداد را وارد کنید.',
      counterparty: form.counterparty.trim() ? undefined : 'طرف قرارداد را وارد کنید.',
    };
    if (nextErrors.title || nextErrors.counterparty) {
      setErrors(nextErrors);
      setAttempt((n) => n + 1);
      toast('عنوان قرارداد و طرف قرارداد الزامی است', 'error');
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const res = await officeApi.createContract({
        title: form.title.trim(),
        counterparty: form.counterparty.trim(),
        contract_number: form.contract_number.trim(),
        amount: form.amount ? form.amount.replace(/[^\d]/g, '') : null,
        currency: form.currency,
        start_date_jalali: form.start_date_jalali,
        end_date_jalali: form.end_date_jalali,
        description: form.description.trim(),
        secretariat_id: form.secretariat_id ? Number(form.secretariat_id) : null,
      });
      const contract = res.data.data;
      toast(res.data.message || 'قرارداد ثبت شد', 'success');

      const letterId = contract.letter_id;
      if (letterId) {
        for (let index = 0; index < uploads.length; index += 1) {
          patchUpload(index, { status: 'uploading', progress: 0 });
          const data = new FormData();
          data.append('file', uploads[index].file);
          try {
            await officeApi.uploadAttachment(letterId, data, (percent) => patchUpload(index, { progress: percent }));
            patchUpload(index, { status: 'done', progress: 100 });
          } catch (error) {
            patchUpload(index, { status: 'error', error: apiErrorMessage(error, 'بارگذاری انجام نشد') });
          }
        }
      }

      setShowForm(false);
      setUploads([]);
      setForm({
        title: '', counterparty: '', contract_number: '', amount: '', currency: 'IRR',
        start_date_jalali: '', end_date_jalali: '', description: '', secretariat_id: '',
      });
      await load(query);
      if (letterId) navigate(`/erp/office/correspondence/${letterId}`);
    } catch (error) {
      toast(apiErrorMessage(error, 'ثبت قرارداد انجام نشد'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const pickRowFile = (contract: ContractRecord) => {
    rowUploadTarget.current = contract;
    rowFileInput.current?.click();
  };

  const uploadRowFile = async (file: File) => {
    const contract = rowUploadTarget.current;
    if (!contract?.letter_id) return;
    setRowUpload({ id: contract.id, percent: 0, name: file.name });
    const data = new FormData();
    data.append('file', file);
    try {
      await officeApi.uploadAttachment(contract.letter_id, data, (percent) => {
        setRowUpload({ id: contract.id, percent, name: file.name });
      });
      setRowUpload({ id: contract.id, percent: 100, name: file.name });
      toast(`«${file.name}» به مدارک قرارداد افزوده شد`, 'success');
      window.setTimeout(() => setRowUpload(null), 900);
    } catch (error) {
      setRowUpload(null);
      toast(apiErrorMessage(error, 'بارگذاری سند انجام نشد'), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-nx-navy dark:text-white">
            <FileSignature className="h-5 w-5 text-nx-teal-ink dark:text-nx-teal" /> قراردادها
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-nx-mist">
            ثبت قرارداد همراه با شماره و مبلغ؛ نامهٔ رسمی آن به‌صورت خودکار در دبیرخانه صادر می‌شود.
          </p>
        </div>
        <Button icon={Plus} onClick={() => setShowForm(true)}>قرارداد جدید</Button>
      </div>

      <div className={CARD}>
        <SearchInput
          className="mb-3"
          value={query}
          onChange={(value) => { setQuery(value); void load(value); }}
          placeholder="جستجو در عنوان، طرف قرارداد یا شماره…"
        />

        {loading ? (
          <ListSkeleton rows={4} className="!p-0" />
        ) : loadError ? (
          <ErrorState
            title="فهرست قراردادها بارگذاری نشد"
            description="ارتباط با سرور برقرار نشد. یک بار دیگر تلاش کنید."
            onRetry={() => void load(query)}
            className="border-0 bg-transparent px-0 dark:bg-transparent"
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={FileSignature}
            title={query ? 'قراردادی با این جستجو پیدا نشد' : 'هنوز قراردادی ثبت نشده است'}
            description={
              query
                ? 'واژهٔ جستجو را کوتاه‌تر کنید یا فیلتر را پاک کنید.'
                : 'قرارداد جدید را ثبت کنید؛ نامهٔ رسمی آن به‌صورت خودکار در دبیرخانه صادر می‌شود.'
            }
            action={
              query ? (
                <Button variant="secondary" size="sm" onClick={() => { setQuery(''); void load(''); }}>
                  پاک کردن جستجو
                </Button>
              ) : (
                <Button size="sm" icon={Plus} onClick={() => setShowForm(true)}>
                  قرارداد جدید
                </Button>
              )
            }
            className="border-0 bg-transparent dark:bg-transparent"
          />
        ) : (
          <ul className="space-y-2">
            {rows.map((contract) => (
              <li key={contract.id} className="rounded-xl border border-nx-border p-3 dark:border-nx-navy-border">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-nx-navy dark:text-white">{contract.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-nx-mist">
                      {contract.counterparty}
                      {contract.contract_number ? ` · شمارهٔ قرارداد: ${contract.contract_number}` : ''}
                    </p>
                  </div>
                  <span className={`rounded-lg px-2 py-1 text-[10px] ${
                    contract.registration_status === 'registered'
                      ? 'bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal'
                      : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  }`}>
                    {contract.registration_status === 'registered' ? 'نامه صادر شد' : 'پیش‌نویس نامه'}
                  </span>
                </div>

                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] sm:grid-cols-4">
                  <div><dt className="text-nx-muted dark:text-nx-mist">مبلغ</dt><dd className="text-nx-navy dark:text-white">{money(contract.amount, contract.currency)}</dd></div>
                  <div><dt className="text-nx-muted dark:text-nx-mist">شروع</dt><dd className="text-nx-navy dark:text-white">{contract.start_date_jalali ? formatJalali(contract.start_date_jalali) : '—'}</dd></div>
                  <div><dt className="text-nx-muted dark:text-nx-mist">پایان</dt><dd className="text-nx-navy dark:text-white">{contract.end_date_jalali ? formatJalali(contract.end_date_jalali) : '—'}</dd></div>
                  <div><dt className="text-nx-muted dark:text-nx-mist">شمارهٔ نامه</dt><dd className="nx-number text-nx-navy dark:text-white">{contract.letter_number || '—'}</dd></div>
                </dl>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {contract.letter_id && (
                    <Link to={`/erp/office/correspondence/${contract.letter_id}`}
                      className="flex items-center gap-1 rounded-lg border border-nx-border px-2 py-1.5 text-[11px] text-nx-navy dark:border-nx-navy-border dark:text-white">
                      <Link2 className="h-3.5 w-3.5" /> نامه و مدارک
                    </Link>
                  )}
                  {contract.letter_id && (
                    <Button variant="secondary" size="sm" icon={Paperclip} onClick={() => pickRowFile(contract)}>
                      افزودن سند
                    </Button>
                  )}
                  {rowUpload?.id === contract.id && (
                    <span className="flex items-center gap-1 text-[10px] text-nx-muted dark:text-nx-mist">
                      <Spinner size="sm" aria-label="در حال بارگذاری" />
                      {rowUpload.percent === 100 ? 'بارگذاری شد' : `${rowUpload.percent}٪`}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <input ref={rowFileInput} type="file" className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void uploadRowFile(file);
          }} />
      </div>

      <Dialog
        open={showForm}
        onOpenChange={(next) => {
          if (!saving) setShowForm(next)
        }}
        title="قرارداد جدید"
        size="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => !saving && setShowForm(false)}>
              انصراف
            </Button>
            <Button size="sm" onClick={submit} loading={saving}>
              ثبت قرارداد و صدور نامه
            </Button>
          </>
        }
      >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="عنوان قرارداد" required error={errors.title} shakeKey={attempt}>
                <input value={form.title} onChange={(e) => { setForm({ ...form, title: e.target.value }); setErrors((prev) => ({ ...prev, title: undefined })); }}
                  className={inputClass} />
              </Field>
              <Field label="طرف قرارداد" required error={errors.counterparty} shakeKey={attempt}>
                <input value={form.counterparty} onChange={(e) => { setForm({ ...form, counterparty: e.target.value }); setErrors((prev) => ({ ...prev, counterparty: undefined })); }}
                  className={inputClass} />
              </Field>
              <label className="block text-[11px] text-nx-muted dark:text-nx-mist">
                شمارهٔ قرارداد
                <input value={form.contract_number} onChange={(e) => setForm({ ...form, contract_number: e.target.value })}
                  dir="ltr"
                  className={`mt-1 ${inputClass}`} />
              </label>
              <label className="block text-[11px] text-nx-muted dark:text-nx-mist">
                مبلغ قرارداد
                <div className="mt-1 flex gap-2">
                  <input value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    inputMode="numeric" dir="ltr" placeholder="0"
                    className={`min-w-0 flex-1 ${inputClass}`} />
                  <div className="w-24 shrink-0">
                    <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                      {CURRENCIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </Select>
                  </div>
                </div>
              </label>
              <label className="block text-[11px] text-nx-muted dark:text-nx-mist">
                تاریخ شروع
                <div className="mt-1"><JalaliDateInput value={form.start_date_jalali}
                  onChange={(value) => setForm({ ...form, start_date_jalali: value })} /></div>
              </label>
              <label className="block text-[11px] text-nx-muted dark:text-nx-mist">
                تاریخ پایان
                <div className="mt-1"><JalaliDateInput value={form.end_date_jalali}
                  onChange={(value) => setForm({ ...form, end_date_jalali: value })} /></div>
              </label>
              <label className="block text-[11px] text-nx-muted dark:text-nx-mist">
                دبیرخانهٔ صادرکنندهٔ نامه
                <Select value={form.secretariat_id} onChange={(e) => setForm({ ...form, secretariat_id: e.target.value })}
                  className={`mt-1 ${inputClass}`}>
                  <option value="">— انتخاب دبیرخانه —</option>
                  {(meta?.secretariats || []).map((item) => (
                    <option key={item.id} value={item.id}>{item.name} ({item.code})</option>
                  ))}
                </Select>
              </label>
              <label className="block text-[11px] text-nx-muted dark:text-nx-mist sm:col-span-2">
                توضیحات
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={3}
                  className={`mt-1 ${inputClass}`} />
              </label>
            </div>

            <div className="mt-3 rounded-lg border border-dashed border-nx-border p-3 dark:border-nx-navy-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-medium text-nx-navy dark:text-white">
                  <Paperclip className="h-3.5 w-3.5 text-nx-blue" /> مدارک مرتبط
                </p>
                <Button variant="secondary" size="sm" icon={Plus} onClick={() => fileInput.current?.click()}>
                  افزودن فایل
                </Button>
                <input ref={fileInput} type="file" multiple className="hidden"
                  onChange={(event) => { addFiles(event.target.files); event.target.value = ''; }} />
              </div>
              {uploads.length === 0 ? (
                <p className="mt-1 text-[10px] text-nx-muted dark:text-nx-mist">فایل‌ها پس از ثبت قرارداد به نامهٔ آن پیوست می‌شوند.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {uploads.map((row, index) => (
                    <li key={`${row.file.name}-${index}`} className="rounded-lg border border-nx-border p-2 text-[11px] dark:border-nx-navy-border">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-nx-muted dark:text-nx-mist" />
                        <span className="min-w-0 flex-1 truncate text-nx-navy dark:text-white">{row.file.name}</span>
                        {row.status === 'uploading' && <Spinner size="sm" className="text-nx-blue" aria-label="در حال بارگذاری" />}
                        {row.status === 'done' && <CheckCircle2 className="h-3.5 w-3.5 text-nx-teal-ink dark:text-nx-teal" />}
                        {row.status === 'error' && <AlertCircle className="h-3.5 w-3.5 text-nx-danger" />}
                        {row.status === 'pending' && (
                          <button aria-label="حذف فایل از فهرست" onClick={() => setUploads((prev) => prev.filter((_, i) => i !== index))}
                            className="text-nx-muted dark:text-nx-mist hover:text-nx-danger"><X className="h-3.5 w-3.5" /></button>
                        )}
                      </div>
                      {(row.status === 'uploading' || row.status === 'done') && (
                        <div className="mt-1 h-1 overflow-hidden rounded bg-black/10 dark:bg-white/10">
                          <div className={`h-full rounded ${row.status === 'done' ? 'bg-nx-teal' : 'bg-nx-blue'}`}
                            style={{ width: `${row.progress}%` }} />
                        </div>
                      )}
                      {row.error && <p className="mt-1 text-[10px] text-nx-danger">{row.error}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>

      </Dialog>
    </div>
  );
}
