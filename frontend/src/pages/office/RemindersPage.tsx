import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, Check, Link2, Plus, Trash2, X, Clock, CheckCircle2 } from 'lucide-react';
import { officeApi, OfficeMeta, OfficeReminder } from '../../api/office';
import { useToast } from '../../components/Toast';
import JalaliDateInput from '../../components/JalaliDateInput';
import { formatJalali } from '../../lib/jalali';
import { apiErrorMessage } from '../../lib/apiError';
import { EntityAttachmentModal } from '../messaging/components/EntityAttachmentModal';
import type { EntityItem } from '../../api/messaging';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending: { label: 'در انتظار', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' },
  triggered: { label: 'اعلان شده', cls: 'bg-nx-blue/10 text-nx-blue dark:bg-nx-blue/20 dark:text-nx-teal' },
  done: { label: 'انجام شده', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' },
};

const ENTITY_LABEL: Record<string, string> = {
  '': 'بدون پیوست',
  correspondence: 'سند / نامه اداری',
  invoice: 'صورت‌حساب',
  payment: 'پرداخت',
  lead: 'سرنخ (CRM)',
  opportunity: 'فرصت فروش (CRM)',
  activity: 'فعالیت (CRM)',
  orbit_message: 'پیام اوربیت',
};

export default function RemindersPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [reminders, setReminders] = useState<OfficeReminder[]>([]);
  const [meta, setMeta] = useState<OfficeMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [attachModalOpen, setAttachModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    description: '',
    date: '',
    time: '09:00',
    target_user_id: '',
    linked_entity_type: '',
    linked_entity_id: '',
    linked_label: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [remRes, metaRes] = await Promise.all([
        officeApi.listReminders(statusFilter || undefined),
        meta ? Promise.resolve({ data: { data: meta } }) : officeApi.getMeta(),
      ]);
      setReminders(remRes.data.data || []);
      if (!meta) setMeta(metaRes.data.data);
    } catch {
      toast('خطا در دریافت یادآورها', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [statusFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast('عنوان یادآور الزامی است', 'error');
      return;
    }
    if (!form.date) {
      toast('انتخاب تاریخ یادآور الزامی است', 'error');
      return;
    }
    const timePart = form.time || '09:00';
    const remindAtIso = new Date(`${form.date}T${timePart}:00`).toISOString();
    const jalaliStr = `${formatJalali(form.date)} ${timePart}`;

    setSaving(true);
    try {
      await officeApi.createReminder({
        title: form.title.trim(),
        description: form.description,
        remind_at: remindAtIso,
        remind_at_jalali: jalaliStr,
        target_user_id: form.target_user_id ? Number(form.target_user_id) : null,
        linked_entity_type: form.linked_entity_type,
        linked_entity_id: form.linked_entity_id,
        linked_label: form.linked_label,
      });
      toast('یادآور ثبت شد', 'success');
      setShowForm(false);
      setForm({
        title: '',
        description: '',
        date: '',
        time: '09:00',
        target_user_id: '',
        linked_entity_type: '',
        linked_entity_id: '',
        linked_label: '',
      });
      await load();
    } catch (err) {
      toast(apiErrorMessage(err, 'ثبت یادآور انجام نشد'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const markDone = async (id: number) => {
    try {
      await officeApi.updateReminder(id, { status: 'done' });
      setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, status: 'done' } : r)));
      toast('یادآور انجام شد', 'success');
    } catch {
      toast('خطا در به‌روزرسانی یادآور', 'error');
    }
  };

  const remove = async (id: number) => {
    try {
      await officeApi.deleteReminder(id);
      setReminders((prev) => prev.filter((r) => r.id !== id));
      toast('یادآور حذف شد', 'success');
    } catch {
      toast('حذف یادآور انجام نشد', 'error');
    }
  };

  const openLinked = (r: OfficeReminder) => {
    if (!r.linked_entity_type || !r.linked_entity_id) return;
    if (r.linked_entity_type === 'correspondence') {
      navigate(`/erp/office/correspondence/${r.linked_entity_id}`);
    } else if (r.linked_entity_type === 'invoice') {
      navigate(`/erp/billing/invoices?id=${encodeURIComponent(r.linked_entity_id)}`);
    } else if (r.linked_entity_type === 'payment') {
      navigate(`/erp/billing/payments?id=${encodeURIComponent(r.linked_entity_id)}`);
    } else if (r.linked_entity_type === 'lead') {
      navigate('/erp/crm/leads');
    } else if (r.linked_entity_type === 'opportunity') {
      navigate('/erp/crm/opportunities');
    } else if (r.linked_entity_type === 'activity') {
      navigate('/erp/crm/activities');
    } else if (r.linked_entity_type === 'orbit_message') {
      navigate(`/orbit/${r.linked_entity_id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-nx-navy dark:text-white">یادآورها</h1>
          <p className="mt-1 text-sm text-nx-mist">
            زمان‌بندی یادآور با تاریخ و ساعت و اتصال به اسناد اداری، تراکنش‌های مالی یا پیام‌های اوربیت
          </p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 rounded-lg bg-nx-blue px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> یادآور جدید
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: '', label: 'همه' },
          { key: 'pending', label: 'در انتظار' },
          { key: 'triggered', label: 'اعلان شده' },
          { key: 'done', label: 'انجام شده' },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setStatusFilter(tab.key)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              statusFilter === tab.key
                ? 'border-nx-blue bg-nx-blue/10 text-nx-blue'
                : 'border-nx-border text-nx-mist hover:border-nx-blue/40 dark:border-nx-navy-border'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-nx-border bg-white dark:border-nx-navy-border dark:bg-nx-navy">
        {loading ? (
          <p className="p-6 text-sm text-nx-mist">در حال بارگذاری…</p>
        ) : reminders.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-10 text-center text-nx-mist">
            <BellRing className="mb-2 h-8 w-8 opacity-40" />
            <p className="text-sm">یادآوری در این بخش ثبت نشده است.</p>
          </div>
        ) : (
          <ul className="divide-y divide-nx-border dark:divide-nx-navy-border">
            {reminders.map((r) => {
              const badge = STATUS_BADGE[r.status] || STATUS_BADGE.pending;
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="text-sm font-semibold text-nx-navy dark:text-white">{r.title}</span>
                      <span className="inline-flex items-center gap-1 text-xs text-nx-mist">
                        <Clock className="h-3.5 w-3.5" />
                        {r.remind_at_jalali || formatJalali(r.remind_at)}
                      </span>
                    </div>
                    {r.description && <p className="text-xs text-nx-mist">{r.description}</p>}
                    {r.linked_label && (
                      <button
                        type="button"
                        onClick={() => openLinked(r)}
                        className="inline-flex items-center gap-1 rounded-md bg-nx-blue/10 px-2 py-0.5 text-[11px] font-medium text-nx-blue hover:bg-nx-blue/15 dark:text-nx-teal"
                      >
                        <Link2 className="h-3 w-3" />
                        {ENTITY_LABEL[r.linked_entity_type] || ''}: {r.linked_label}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {r.status !== 'done' && (
                      <button
                        type="button"
                        onClick={() => markDone(r.id)}
                        className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-300"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> انجام شد
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => remove(r.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      title="حذف یادآور"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSubmit}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-nx-border bg-white p-6 dark:border-nx-navy-border dark:bg-nx-navy"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-nx-navy dark:text-white">ثبت یادآور جدید</h2>
              <button type="button" onClick={() => setShowForm(false)} className="text-nx-mist hover:text-nx-navy">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block text-xs text-nx-mist">
                عنوان یادآور *
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-nx-border bg-transparent px-3 py-2 text-sm dark:border-nx-navy-border dark:text-white"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="text-xs text-nx-mist">
                  <JalaliDateInput
                    label="تاریخ یادآور *"
                    value={form.date}
                    onChange={(iso) => setForm({ ...form, date: iso })}
                  />
                </div>
                <label className="block text-xs text-nx-mist">
                  ساعت یادآور *
                  <input
                    type="time"
                    value={form.time}
                    onChange={(e) => setForm({ ...form, time: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-nx-border bg-transparent px-3 py-2 text-sm dark:border-nx-navy-border dark:text-white"
                  />
                </label>
              </div>
              <label className="block text-xs text-nx-mist">
                یادآوری برای کاربر (اختیاری)
                <select
                  value={form.target_user_id}
                  onChange={(e) => setForm({ ...form, target_user_id: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-nx-border bg-transparent px-3 py-2 text-sm dark:border-nx-navy-border dark:text-white"
                >
                  <option value="">خودم</option>
                  {meta?.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="rounded-lg border border-nx-border p-3 space-y-2 dark:border-nx-navy-border">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-nx-navy dark:text-white">
                    اتصال سند، تراکنش یا مورد CRM (اختیاری)
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-nx-blue/10 px-3 py-1.5 text-xs font-semibold text-nx-blue hover:bg-nx-blue/20 dark:text-nx-teal"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    انتخاب سند / تراکنش
                  </button>
                </div>
                {form.linked_label ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-nx-navy-elevated">
                    <span className="truncate font-medium text-nx-navy dark:text-white">
                      {ENTITY_LABEL[form.linked_entity_type] || ''}: {form.linked_label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          linked_entity_type: '',
                          linked_entity_id: '',
                          linked_label: '',
                        })
                      }
                      className="text-slate-400 hover:text-rose-500"
                      title="حذف پیوست"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-nx-mist">
                    می‌توانید نامه اداری، صورت‌حساب، پرداخت، سرنخ، فرصت یا فعالیت CRM را پیوست کنید.
                  </p>
                )}
              </div>
              <label className="block text-xs text-nx-mist">
                توضیحات
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-nx-border bg-transparent px-3 py-2 text-sm dark:border-nx-navy-border dark:text-white"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-nx-border px-4 py-2 text-xs text-nx-mist dark:border-nx-navy-border"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-1.5 rounded-lg bg-nx-blue px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
              >
                <Check className="h-4 w-4" /> {saving ? 'در حال ثبت…' : 'ثبت یادآور'}
              </button>
            </div>
          </form>
        </div>
      )}

      <EntityAttachmentModal
        isOpen={attachModalOpen}
        onClose={() => setAttachModalOpen(false)}
        onSelect={(entity: EntityItem) => {
          setForm((prev) => ({
            ...prev,
            linked_entity_type: entity.entity_type,
            linked_entity_id: entity.entity_id,
            linked_label: entity.code ? `[${entity.code}] ${entity.title}` : entity.title,
          }));
        }}
      />
    </div>
  );
}
