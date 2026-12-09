/**
 * Activities Page
 */

import { useState, useEffect } from 'react';
import { Plus, Phone, Mail, Calendar, CheckCircle, Clock } from 'lucide-react';
import { crmApi, Activity } from '../../api/crm';
import { useToast } from '../../components/Toast';
import {
  Button, EmptyState, Field, PageHeader, SearchInput, Select, Spinner, StatusPill, Surface, inputClass,
} from '../../components/ui'

const TYPE_MAP: Record<string, { label: string; icon: typeof Phone }> = {
  call: { label: 'تماس', icon: Phone },
  email: { label: 'ایمیل', icon: Mail },
  meeting: { label: 'جلسه', icon: Calendar },
  task: { label: 'وظیفه', icon: Clock },
  note: { label: 'یادداشت', icon: CheckCircle },
  sms: { label: 'پیامک', icon: Phone },
};

const STATUS_MAP: Record<string, { label: string; tone: 'info' | 'success' | 'neutral' }> = {
  planned: { label: 'برنامه‌ریزی شده', tone: 'info' },
  in_progress: { label: 'در حال انجام', tone: 'info' },
  completed: { label: 'تکمیل شده', tone: 'success' },
  cancelled: { label: 'لغو شده', tone: 'neutral' },
};

const TH = 'px-4 py-2.5 text-right text-[11px] font-semibold text-nx-muted dark:text-nx-mist'
const TD = 'px-4 py-3 text-[13px] text-nx-navy dark:text-white'

export default function ActivitiesPage() {
  const { toast } = useToast();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ activity_type: 'call', subject: '', description: '' });

  useEffect(() => {
    crmApi.getActivities().then(r => setActivities(r.data.data)).catch(() => toast('خطا در دریافت فعالیت‌ها', 'error')).finally(() => setLoading(false));
  }, []);

  const filtered = activities.filter(a => !search || a.subject.includes(search));

  const handleCreate = async () => {
    if (!form.subject || saving) return;
    setSaving(true);
    try {
      const res = await crmApi.createActivity(form);
      setActivities(prev => [res.data.data, ...prev]);
      setShowForm(false);
      setForm({ activity_type: 'call', subject: '', description: '' });
      toast('فعالیت ایجاد شد', 'success');
    } catch { toast('خطا در ایجاد فعالیت', 'error'); } finally { setSaving(false); }
  };

  const handleComplete = async (id: number) => {
    try {
      const res = await crmApi.completeActivity(id);
      setActivities(prev => prev.map(a => a.id === id ? res.data.data : a));
      toast('فعالیت تکمیل شد', 'success');
    } catch { toast('خطا در تکمیل فعالیت', 'error'); }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="فعالیت‌ها"
        subtitle={`${filtered.length} فعالیت`}
        icon={Calendar}
        actions={
          <Button icon={Plus} onClick={() => setShowForm(value => !value)}>
            فعالیت جدید
          </Button>
        }
      />

      {showForm && (
        <Surface padding="md" className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Field label="نوع">
              <Select value={form.activity_type} onChange={e => setForm({ ...form, activity_type: e.target.value })} className="w-full">
                {Object.entries(TYPE_MAP).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </Field>
            <Field label="موضوع" required>
              <input type="text" value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} className={inputClass} />
            </Field>
            <Field label="توضیحات">
              <input type="text" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowForm(false)}>انصراف</Button>
            <Button onClick={() => void handleCreate()} loading={saving} disabled={!form.subject}>ایجاد</Button>
          </div>
        </Surface>
      )}

      <SearchInput value={search} onChange={setSearch} placeholder="جستجوی موضوع فعالیت…" className="max-w-sm" />

      <Surface padding="none" className="overflow-x-auto">
        {loading ? (
          <div className="flex h-40 items-center justify-center"><Spinner size="lg" /></div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Calendar} title="هیچ فعالیتی یافت نشد" description="با ثبت فعالیت، پیگیری مشتری‌ها در یک جا می‌ماند." className="border-0 bg-transparent" />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-nx-border dark:border-nx-navy-border">
              <tr>
                <th className={TH}>نوع</th>
                <th className={TH}>موضوع</th>
                <th className={TH}>وضعیت</th>
                <th className={TH}>عملیات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(act => {
                const type = TYPE_MAP[act.activity_type] || TYPE_MAP.call;
                const status = STATUS_MAP[act.status] || STATUS_MAP.planned;
                const TypeIcon = type.icon;
                return (
                  <tr key={act.id} className="border-b border-nx-border last:border-0 hover:bg-nx-cream/60 dark:border-nx-navy-border dark:hover:bg-white/5">
                    <td className={TD}>
                      <StatusPill tone="info"><TypeIcon className="h-3 w-3" />{type.label}</StatusPill>
                    </td>
                    <td className={TD}>{act.subject}</td>
                    <td className={TD}><StatusPill tone={status.tone}>{status.label}</StatusPill></td>
                    <td className={TD}>
                      {act.status !== 'completed' && (
                        <Button variant="ghost" size="sm" onClick={() => void handleComplete(act.id)}>تکمیل</Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Surface>
    </div>
  );
}
