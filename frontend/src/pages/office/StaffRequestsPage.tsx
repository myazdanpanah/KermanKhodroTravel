import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Plane,
  Plus,
  XCircle,
  Ban,
} from 'lucide-react';
import {
  officeApi,
  OfficeStaffRequest,
  StaffRequestMeta,
  StaffRequestMode,
  StaffRequestType,
} from '../../api/office';
import { useToast } from '../../components/Toast';
import JalaliDateInput from '../../components/JalaliDateInput';
import { formatJalali } from '../../lib/jalali';
import { apiErrorMessage } from '../../lib/apiError';
import {
  Select, Button, Checkbox, Dialog, EmptyState, ErrorState, Field, FilterTabs, ListSkeleton, inputClass,
} from '../../components/ui'

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending: { label: 'در انتظار تأیید', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' },
  approved: { label: 'تأیید و ثبت شده', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' },
  rejected: { label: 'رد شده', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' },
  cancelled: { label: 'لغو شده', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
};

const STEP_BADGE: Record<string, string> = {
  approved: 'bg-emerald-500',
  rejected: 'bg-rose-500',
  pending: 'bg-amber-400',
};

const TABS = [
  { key: 'all', label: 'همه' },
  { key: 'inbox', label: 'در انتظار تأیید من' },
  { key: 'mine', label: 'درخواست‌های من' },
];

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

interface Props {
  type: StaffRequestType;
}

function Time24Field({
  label,
  value,
  onChange,
  error,
  shakeKey,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  shakeKey?: number;
}) {
  const [hour, minute] = (value || '00:00').split(':');
  const selectCls =
    `${inputClass} cursor-pointer px-2 text-center tabular-nums`;
  return (
    <Field label={label} error={error} shakeKey={shakeKey}>
      <div className="flex items-center gap-1" dir="ltr">
        <Select value={hour} onChange={(e) => onChange(`${e.target.value}:${minute}`)} className={selectCls}>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </Select>
        <span className="text-sm text-nx-muted dark:text-nx-mist">:</span>
        <Select value={minute} onChange={(e) => onChange(`${hour}:${e.target.value}`)} className={selectCls}>
          {MINUTES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </Select>
      </div>
    </Field>
  );
}

export default function StaffRequestsPage({ type }: Props) {
  const isMission = type === 'mission';
  const { toast } = useToast();
  const [meta, setMeta] = useState<StaffRequestMeta | null>(null);
  const [rows, setRows] = useState<OfficeStaffRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [rejectTarget, setRejectTarget] = useState<OfficeStaffRequest | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [rejectAttempt, setRejectAttempt] = useState(0);
  // One message per field that failed the last submit; the field turns red and shakes.
  const [errors, setErrors] = useState<{
    start_date?: string;
    end_date?: string;
    start_time?: string;
    end_time?: string;
    mission_description?: string;
    mission_location?: string;
    transport?: string;
  }>({});
  const [attempt, setAttempt] = useState(0);

  const [form, setForm] = useState({
    mode: 'daily' as StaffRequestMode,
    start_date: '',
    end_date: '',
    start_time: '08:00',
    end_time: '16:00',
    reason: '',
    mission_description: '',
    mission_location: '',
    transport: '',
  });

  const transports = meta?.transports || [];
  // فقط سرپرستان/مدیران تب‌های «همه» و «در انتظار تأیید من» را می‌بینند؛
  // سایر کاربران صرفاً درخواست‌های خودشان را با وضعیت تأیید/رد می‌بینند.
  const canViewAll = meta?.can_view_all ?? false;

  const load = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const scope = !canViewAll ? 'mine' : tab === 'all' ? undefined : tab;
      const res = await officeApi.listStaffRequests({ type, scope });
      setRows(res.data.data || []);
    } catch (err) {
      setLoadError(true);
      toast(apiErrorMessage(err, 'خطا در دریافت درخواست‌ها'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [type, tab, canViewAll]);

  useEffect(() => {
    officeApi
      .getStaffRequestMeta()
      .then((res) => setMeta(res.data.data))
      .catch(() => setMeta(null));
  }, []);

  const chainHint = useMemo(() => {
    const parts: string[] = [];
    if (meta?.team_manager) parts.push(`سرپرست تیم (${meta.team_manager})`);
    if (meta?.division_manager) parts.push(`مدیر واحد (${meta.division_manager})`);
    if (meta?.office_managers?.length) parts.push(`مدیر اداری (${meta.office_managers.join('، ')})`);
    return parts.length ? parts.join(' ← ') : '';
  }, [meta]);

  const resetForm = () => {
    setErrors({});
    setForm({
      mode: 'daily',
      start_date: '',
      end_date: '',
      start_time: '08:00',
      end_time: '16:00',
      reason: '',
      mission_description: '',
      mission_location: '',
      transport: '',
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!form.start_date) next.start_date = 'تاریخ شروع را انتخاب کنید.';
    if (!form.end_date) next.end_date = 'تاریخ پایان را انتخاب کنید.';
    if (form.mode === 'hourly' && !form.start_time) next.start_time = 'ساعت شروع را انتخاب کنید.';
    if (form.mode === 'hourly' && !form.end_time) next.end_time = 'ساعت پایان را انتخاب کنید.';
    if (isMission) {
      if (!form.mission_description.trim()) next.mission_description = 'شرح ماموریت را بنویسید.';
      if (!form.mission_location.trim()) next.mission_location = 'محل ماموریت را بنویسید.';
      if (!form.transport) next.transport = 'نوع ایاب و ذهاب را انتخاب کنید.';
    }
    setErrors(next);
    setAttempt((value) => value + 1);
    const first =
      next.start_date || next.end_date || next.start_time || next.end_time ||
      next.mission_description || next.mission_location || next.transport;
    if (first) {
      toast(first, 'error');
      return;
    }

    setSaving(true);
    try {
      await officeApi.createStaffRequest({
        request_type: type,
        mode: form.mode,
        start_date: form.start_date,
        end_date: form.end_date,
        start_time: form.mode === 'hourly' ? form.start_time : null,
        end_time: form.mode === 'hourly' ? form.end_time : null,
        reason: form.reason,
        ...(isMission
          ? {
              mission_description: form.mission_description,
              mission_location: form.mission_location,
              transport: form.transport,
            }
          : {}),
      });
      toast('درخواست ثبت و به گردش تأیید ارسال شد', 'success');
      setShowForm(false);
      resetForm();
      await load();
    } catch (err) {
      toast(apiErrorMessage(err, 'ثبت درخواست انجام نشد'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const approve = async (row: OfficeStaffRequest) => {
    try {
      const res = await officeApi.approveStaffRequest(row.id);
      toast(res.data.message || 'درخواست تأیید شد', 'success');
      await load();
    } catch (err) {
      toast(apiErrorMessage(err, 'تأیید درخواست انجام نشد'), 'error');
    }
  };

  const reject = async () => {
    if (!rejectTarget) return;
    if (!rejectNote.trim()) {
      setRejectError('دلیل رد را وارد کنید.');
      setRejectAttempt((n) => n + 1);
      toast('ثبت دلیل رد الزامی است', 'error');
      return;
    }
    setRejectError('');
    try {
      await officeApi.rejectStaffRequest(rejectTarget.id, rejectNote.trim());
      toast('درخواست رد شد', 'success');
      setRejectTarget(null);
      setRejectNote('');
      await load();
    } catch (err) {
      toast(apiErrorMessage(err, 'رد درخواست انجام نشد'), 'error');
    }
  };

  const cancel = async (row: OfficeStaffRequest) => {
    try {
      await officeApi.cancelStaffRequest(row.id);
      toast('درخواست لغو شد', 'success');
      await load();
    } catch (err) {
      toast(apiErrorMessage(err, 'لغو درخواست انجام نشد'), 'error');
    }
  };

  const rangeText = (row: OfficeStaffRequest) => {
    const dates =
      row.start_date === row.end_date
        ? formatJalali(row.start_date)
        : `${formatJalali(row.start_date)} تا ${formatJalali(row.end_date)}`;
    if (row.mode === 'hourly' && row.start_time && row.end_time) {
      return `${dates} — ساعت ${row.start_time.slice(0, 5)} تا ${row.end_time.slice(0, 5)}`;
    }
    return `${dates} (${row.days} روز)`;
  };

  const Icon = isMission ? Plane : CalendarDays;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-nx-navy dark:text-white">
            <Icon className="h-5 w-5 text-nx-blue" />
            {isMission ? 'ماموریت' : 'مرخصی'}
          </h1>
          <p className="mt-1 text-sm text-nx-muted dark:text-nx-mist">
            درخواست {isMission ? 'ماموریت' : 'مرخصی'} روزانه یا ساعتی
          </p>
          {!canViewAll && (
            <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">
              در این صفحه فقط درخواست‌های خودتان و وضعیت تأیید یا رد آن‌ها نمایش داده می‌شود.
            </p>
          )}
          {chainHint && <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">مسیر تأیید شما: {chainHint}</p>}
        </div>
        <Button icon={Plus} onClick={() => setShowForm(true)}>درخواست جدید</Button>
      </div>

            {canViewAll && (
        <FilterTabs
          label="وضعیت درخواست"
          value={tab}
          onChange={(next) => setTab(next as typeof tab)}
          items={TABS.map((item) => ({ value: item.key, label: item.label }))}
        />
      )}

      <div className="rounded-xl border border-nx-border bg-white dark:border-nx-navy-border dark:bg-nx-navy">
        {loading ? (
          <ListSkeleton rows={4} />
        ) : loadError ? (
          <ErrorState
            title="فهرست درخواست‌ها بارگذاری نشد"
            description="ارتباط با سرور برقرار نشد. یک بار دیگر تلاش کنید."
            onRetry={() => void load()}
            className="border-0 bg-transparent dark:bg-transparent"
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Icon}
            title={`${isMission ? 'درخواست ماموریتی' : 'درخواست مرخصی‌ای'} در این بخش ثبت نشده است`}
            description="درخواست جدید بسازید تا به گردش تأیید برسد."
            action={
              <Button size="sm" icon={Plus} onClick={() => setShowForm(true)}>
                درخواست جدید
              </Button>
            }
            className="border-0 bg-transparent dark:bg-transparent"
          />
        ) : (
          <ul className="divide-y divide-nx-border dark:divide-nx-navy-border">
            {rows.map((row) => {
              const badge = STATUS_BADGE[row.status] || STATUS_BADGE.pending;
              const open = expanded === row.id;
              return (
                <li key={row.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="rounded-full bg-nx-blue/10 px-2 py-0.5 text-[10px] font-bold text-nx-blue dark:text-nx-teal">
                          {row.mode_display}
                        </span>
                        <span className="text-sm font-semibold text-nx-navy dark:text-white">
                          {row.requester_name}
                        </span>
                        {row.requester_division && (
                          <span className="text-[11px] text-nx-muted dark:text-nx-mist">{row.requester_division}</span>
                        )}
                      </div>
                      <p className="inline-flex items-center gap-1 text-xs text-nx-muted dark:text-nx-mist">
                        <Clock className="h-3.5 w-3.5" />
                        {rangeText(row)}
                        {row.mode === 'hourly' && row.hours > 0 && ` — ${row.hours} ساعت`}
                      </p>
                      {isMission && (
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-nx-muted dark:text-nx-mist">
                          <span className="font-medium text-nx-navy dark:text-white">
                            {row.mission_description}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" /> {row.mission_location}
                          </span>
                          <span>ایاب و ذهاب: {row.transport_display}</span>
                        </p>
                      )}
                      {!isMission && row.reason && (
                        <p className="text-xs text-nx-muted dark:text-nx-mist">{row.reason}</p>
                      )}
                      {row.status === 'pending' && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-300">
                          در انتظار تأیید: {row.current_step_display}
                          {row.current_approver_name ? ` — ${row.current_approver_name}` : ''}
                        </p>
                      )}
                      {row.status === 'approved' && row.registered_by_name && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-300">
                          ثبت در سیستم توسط {row.registered_by_name}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {row.is_current_approver && row.status === 'pending' && (
                        <>
                          <Button variant="secondary" size="sm" icon={CheckCircle2} onClick={() => approve(row)}>
                            تأیید
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={XCircle}
                            className="text-nx-danger-600 dark:text-nx-danger-300"
                            onClick={() => {
                              setRejectError('');
                              setRejectTarget(row);
                              setRejectNote('');
                            }}
                          >
                            رد
                          </Button>
                        </>
                      )}
                      {row.can_cancel && (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Ban}
                          className="text-nx-muted hover:text-nx-danger-600 dark:text-nx-mist"
                          onClick={() => cancel(row)}
                        >
                          لغو
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpanded(open ? null : row.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-nx-navy-elevated"
                        title="گردش تأیید"
                      >
                        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {open && (
                    <ol className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-nx-navy-elevated">
                      <li className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-nx-blue" />
                        <span className="font-medium text-nx-navy dark:text-white">ثبت درخواست</span>
                        <span className="text-nx-muted dark:text-nx-mist">— {row.requester_name}</span>
                      </li>
                      {row.approvals.map((step) => (
                        <li key={step.id} className="flex flex-wrap items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${STEP_BADGE[step.status] || 'bg-slate-300'}`} />
                          <span className="font-medium text-nx-navy dark:text-white">{step.role_display}</span>
                          <span className="text-nx-muted dark:text-nx-mist">— {step.approver_name || 'نامشخص'}</span>
                          <span className="text-nx-muted dark:text-nx-mist">({step.status_display})</span>
                          {step.note && <span className="text-nx-muted dark:text-nx-mist">· {step.note}</span>}
                          {step.acted_at && (
                            <span className="text-nx-muted dark:text-nx-mist">
                              · {formatJalali(step.acted_at.slice(0, 10))}
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Dialog
        open={showForm}
        onOpenChange={setShowForm}
        title={`ثبت درخواست ${isMission ? 'ماموریت' : 'مرخصی'}`}
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowForm(false)}>
              انصراف
            </Button>
            <Button type="submit" form="staff-request-form" size="sm" loading={saving}>
              ثبت و ارسال برای تأیید
            </Button>
          </>
        }
      >
        <form id="staff-request-form" onSubmit={submit} className="space-y-3">
              <div>
                <span className="block text-xs text-nx-muted dark:text-nx-mist">
                  نوع {isMission ? 'ماموریت' : 'مرخصی'} *
                </span>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  {(['daily', 'hourly'] as StaffRequestMode[]).map((mode) => (
                    <label
                      key={mode}
                      className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                        form.mode === mode
                          ? 'border-nx-blue bg-nx-blue/10 text-nx-blue'
                          : 'border-nx-border text-nx-muted dark:text-nx-mist dark:border-nx-navy-border'
                      }`}
                    >
                      <Checkbox
                        checked={form.mode === mode}
                        onCheckedChange={() => setForm({ ...form, mode })}
                      />
                      {mode === 'daily' ? 'روزانه' : 'ساعتی'}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="تاریخ شروع" required error={errors.start_date} shakeKey={attempt}>
                  <JalaliDateInput
                    value={form.start_date}
                    onChange={(iso) => setForm({ ...form, start_date: iso })}
                  />
                </Field>
                <Field label="تاریخ پایان" required error={errors.end_date} shakeKey={attempt}>
                  <JalaliDateInput
                    value={form.end_date}
                    minIso={form.start_date || undefined}
                    onChange={(iso) => setForm({ ...form, end_date: iso })}
                  />
                </Field>
              </div>

              {form.mode === 'hourly' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Time24Field
                    label="ساعت شروع"
                    value={form.start_time}
                    onChange={(v) => setForm({ ...form, start_time: v })}
                    error={errors.start_time}
                    shakeKey={attempt}
                  />
                  <Time24Field
                    label="ساعت پایان"
                    value={form.end_time}
                    onChange={(v) => setForm({ ...form, end_time: v })}
                    error={errors.end_time}
                    shakeKey={attempt}
                  />
                </div>
              )}

              {isMission && (
                <>
                  <Field label="شرح ماموریت" required error={errors.mission_description} shakeKey={attempt}>
                    <textarea
                      rows={2}
                      value={form.mission_description}
                      onChange={(e) => setForm({ ...form, mission_description: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="محل ماموریت" required error={errors.mission_location} shakeKey={attempt}>
                    <input
                      value={form.mission_location}
                      onChange={(e) => setForm({ ...form, mission_location: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="نوع ایاب و ذهاب" required error={errors.transport} shakeKey={attempt}>
                    <Select
                      value={form.transport}
                      onChange={(e) => setForm({ ...form, transport: e.target.value })}
                      className="w-full rounded-lg border border-nx-border bg-transparent px-3 py-2 text-sm dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
                    >
                      <option value="">انتخاب کنید…</option>
                      {transports.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </>
              )}

              <label className="block text-xs text-nx-muted dark:text-nx-mist">
                {isMission ? 'توضیحات (اختیاری)' : 'علت / توضیحات'}
                <textarea
                  rows={2}
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  className={`mt-1 ${inputClass}`}
                />
              </label>

              {chainHint && <p className="text-[11px] text-nx-muted dark:text-nx-mist">پس از ثبت، درخواست به این ترتیب تأیید می‌شود: {chainHint}</p>}
        </form>
      </Dialog>

      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(next) => {
          if (!next) setRejectTarget(null)
        }}
        title="رد درخواست"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRejectTarget(null)}>
              انصراف
            </Button>
            <Button variant="danger" size="sm" onClick={reject}>
              ثبت رد
            </Button>
          </>
        }
      >
            <p className="mb-3 text-xs text-nx-muted dark:text-nx-mist">دلیل رد برای درخواست‌کننده ثبت می‌شود.</p>
            <Field label="دلیل رد" required error={rejectError} shakeKey={rejectAttempt}>
              <textarea
                rows={3}
                value={rejectNote}
                onChange={(e) => { setRejectNote(e.target.value); setRejectError(''); }}
                className={inputClass}
                placeholder="دلیل رد…"
              />
            </Field>
      </Dialog>
    </div>
  );
}
