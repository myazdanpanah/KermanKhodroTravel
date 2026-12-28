/**
 * Leads Page
 */

import { useState, useEffect } from 'react';
import { Plus, Users, ArrowLeftRight } from 'lucide-react';
import { crmApi, Campaign, Lead } from '../../api/crm';
import { useToast } from '../../components/Toast';
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { useAuthStore } from '../../store/authStore';
import { apiErrorMessage } from '../../lib/apiError';
import {
  Button, EmptyState, ErrorState, Field, FilterBar, ListSkeleton, PageHeader, SearchInput, Select, StatusPill, Surface, inputClass,
} from '../../components/ui'

const STATUS_MAP: Record<string, { label: string; tone: 'info' | 'success' | 'neutral' | 'danger' }> = {
  new: { label: 'جدید', tone: 'info' },
  contacted: { label: 'تماس گرفته شده', tone: 'info' },
  qualified: { label: 'تایید شده', tone: 'success' },
  unqualified: { label: 'تایید نشده', tone: 'neutral' },
  converted: { label: 'تبدیل شده', tone: 'info' },
  lost: { label: 'از دست رفته', tone: 'danger' },
};

const SOURCE_MAP: Record<string, string> = {
  website: 'وبسایت', referral: 'ارجاع', campaign: 'کمپین',
  social_media: 'شبکه اجتماعی', phone: 'تلفن', email: 'ایمیل', event: 'رویداد', other: 'سایر',
};

const TH = 'px-4 py-2.5 text-right text-xs font-semibold text-nx-muted dark:text-nx-mist'
const TD = 'px-4 py-3 text-[13px] text-nx-navy dark:text-white'

const EMPTY_FORM = { name: '', company_name: '', email: '', phone: '', source: 'other', priority: 'medium', notes: '', campaign_id: '' }

export default function LeadsPage() {
  const { toast } = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [notesError, setNotesError] = useState('');
  const permissions = useAuthStore(state => state.user?.permissions);
  const canEdit = Boolean(permissions?.crm_edit);
  const canConvert = Boolean(permissions?.crm_convert);

  const loadLeads = () => {
    setLoading(true);
    setLoadError('');
    const params: Record<string, string> = {};
    if (statusFilter) params.status = statusFilter;
    crmApi.getLeads(params)
      .then(r => setLeads(r.data.data))
      .catch(err => setLoadError(apiErrorMessage(err, 'خطا در دریافت سرنخ‌ها')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    crmApi.getCampaigns().then(r => setCampaigns(r.data.data)).catch(() => undefined);
  }, []);

  useEffect(() => {
    loadLeads();
  }, [statusFilter]);

  const filtered = leads.filter(l => !search || l.name.includes(search) || l.company_name.includes(search));

  const handleCreate = async () => {
    if (saving) return;
    if (!form.name.trim()) {
      setFormError('نام سرنخ را وارد کنید.');
      return;
    }
    if (!form.notes.trim()) {
      setNotesError('یادداشت سرنخ را وارد کنید.');
      return;
    }
    setFormError('');
    setNotesError('');
    setSaving(true);
    try {
      const res = await crmApi.createLead({ ...form, campaign_id: form.campaign_id ? Number(form.campaign_id) : null } as Partial<Lead>);
      setLeads(prev => [res.data.data, ...prev]);
      setShowForm(false);
      setForm(EMPTY_FORM);
      setNotesError('');
      toast('سرنخ با موفقیت ایجاد شد', 'success');
    } catch (err) {
      toast(apiErrorMessage(err, 'خطا در ایجاد سرنخ'), 'error');
    } finally { setSaving(false); }
  };

  const { runOnce } = useActionLock()
  const handleConvert = (id: number) => runOnce(async () => {
    const confirmed = await confirmAction({
      title: 'تبدیل سرنخ به مشتری',
      message: 'این سرنخ به مشتری تبدیل شود؟ اطلاعاتش به پروندهٔ مشتری منتقل می‌شود.',
      confirmText: 'تبدیل کن',
    });
    if (!confirmed) return;
    try {
      await crmApi.convertLead(id);
      setLeads(prev => prev.map(l => l.id === id ? { ...l, status: 'converted' } : l));
      toast('سرنخ با موفقیت تبدیل شد', 'success');
    } catch { toast('خطا در تبدیل سرنخ', 'error'); }
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="سرنخ‌ها"
        subtitle={`${filtered.length} سرنخ`}
        icon={Users}
        actions={canEdit ? <Button icon={Plus} onClick={() => setShowForm(value => !value)}>سرنخ جدید</Button> : undefined}
      />

      {showForm && (
        <Surface padding="md" className="space-y-3">
          <h3 className="text-sm font-bold text-nx-navy dark:text-white">سرنخ جدید</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Field label="نام" required error={formError || undefined}>
              <input type="text" value={form.name} onChange={e => { setForm({ ...form, name: e.target.value }); if (formError) setFormError(''); }} className={inputClass} />
            </Field>
            <Field label="شرکت">
              <input type="text" value={form.company_name} onChange={e => setForm({ ...form, company_name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="ایمیل">
              <input type="email" dir="ltr" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="تلفن">
              <input type="tel" dir="ltr" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </Field>
            <Field label="منبع">
              <Select value={form.source} onChange={e => setForm({ ...form, source: e.target.value })} className="w-full">
                {Object.entries(SOURCE_MAP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="کمپین (برای رهگیری)">
              <Select value={form.campaign_id} onChange={e => setForm({ ...form, campaign_id: e.target.value })} className="w-full">
                <option value="">بدون کمپین</option>
                {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="اولویت">
              <Select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })} className="w-full">
                <option value="low">کم</option>
                <option value="medium">متوسط</option>
                <option value="high">زیاد</option>
              </Select>
            </Field>
          </div>
          <Field label="یادداشت" required error={notesError || undefined}>
            <textarea
              rows={2}
              value={form.notes}
              onChange={e => { setForm({ ...form, notes: e.target.value }); if (notesError) setNotesError(''); }}
              className={`${inputClass} resize-y`}
              placeholder="توضیحات و جزئیات سرنخ…"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowForm(false)}>انصراف</Button>
            <Button onClick={() => void handleCreate()} loading={saving}>ایجاد</Button>
          </div>
        </Surface>
      )}

      <FilterBar label="فیلتر سرنخ‌ها">
        <SearchInput value={search} onChange={setSearch} placeholder="جستجوی نام یا شرکت…" className="min-w-[200px] flex-1" />
        <Select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="w-44">
          <option value="">همه وضعیت‌ها</option>
          {Object.entries(STATUS_MAP).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
      </FilterBar>

      <Surface padding="none" className="overflow-x-auto">
        {loading ? (
          <ListSkeleton rows={5} />
        ) : loadError ? (
          <ErrorState title="دریافت سرنخ‌ها انجام نشد" description={loadError} onRetry={loadLeads} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Users} title="هیچ سرنخی یافت نشد" description="با ثبت سرنخ جدید شروع کنید." className="border-0 bg-transparent" />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-nx-border dark:border-nx-navy-border">
              <tr>
                <th className={TH}>نام</th>
                <th className={TH}>شرکت</th>
                <th className={TH}>ایمیل</th>
                <th className={TH}>منبع</th>
                <th className={TH}>وضعیت</th>
                <th className={TH}>عملیات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(lead => {
                const status = STATUS_MAP[lead.status] || STATUS_MAP.new
                return (
                  <tr key={lead.id} className="border-b border-nx-border last:border-0 hover:bg-nx-cream/60 dark:border-nx-navy-border dark:hover:bg-white/5">
                    <td className={`${TD} font-medium`}>{lead.name}</td>
                    <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{lead.company_name || '—'}</td>
                    <td className={`${TD} text-xs text-nx-muted dark:text-nx-mist`} dir="ltr">{lead.email || '—'}</td>
                    <td className={`${TD} text-xs`}>{SOURCE_MAP[lead.source] || lead.source}</td>
                    <td className={TD}><StatusPill tone={status.tone}>{status.label}</StatusPill></td>
                    <td className={TD}>
                      {lead.status !== 'converted' && canConvert && (
                        <Button variant="ghost" size="sm" icon={ArrowLeftRight} onClick={() => handleConvert(lead.id)}>
                          تبدیل
                        </Button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Surface>
    </div>
  );
}
