/**
 * Campaigns Page
 */

import { useState, useEffect } from 'react';
import { Plus, Target } from 'lucide-react';
import { crmApi, Campaign } from '../../api/crm';
import { useToast } from '../../components/Toast';
import {
  Button, EmptyState, Field, PageHeader, SearchInput, Select, Spinner, StatusPill, Surface, inputClass,
} from '../../components/ui'

const TYPE_MAP: Record<string, string> = {
  email: 'ایمیل', social_media: 'شبکه اجتماعی', content: 'محتوا',
  event: 'رویداد', advertising: 'تبلیغات', referral: 'ارجاع', other: 'سایر',
};

const STATUS_MAP: Record<string, { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }> = {
  draft: { label: 'پیش‌نویس', tone: 'neutral' },
  planned: { label: 'برنامه‌ریزی شده', tone: 'info' },
  active: { label: 'فعال', tone: 'success' },
  paused: { label: 'متوقف', tone: 'warning' },
  completed: { label: 'تکمیل شده', tone: 'success' },
  cancelled: { label: 'لغو شده', tone: 'danger' },
};

const TH = 'px-4 py-2.5 text-right text-[11px] font-semibold text-nx-muted dark:text-nx-mist'
const TD = 'px-4 py-3 text-[13px] text-nx-navy dark:text-white'

export default function CampaignsPage() {
  const { toast } = useToast();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', campaign_type: 'email', budget: 0, description: '' });

  useEffect(() => {
    crmApi.getCampaigns().then(r => setCampaigns(r.data.data)).catch(() => toast('خطا در دریافت کمپین‌ها', 'error')).finally(() => setLoading(false));
  }, []);

  const filtered = campaigns.filter(c => !search || c.name.includes(search));

  const handleCreate = async () => {
    if (!form.name || saving) return;
    setSaving(true);
    try {
      const res = await crmApi.createCampaign(form);
      setCampaigns(prev => [res.data.data, ...prev]);
      setShowForm(false);
      setForm({ name: '', campaign_type: 'email', budget: 0, description: '' });
      toast('کمپین ایجاد شد', 'success');
    } catch { toast('خطا در ایجاد کمپین', 'error'); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="کمپین‌ها"
        subtitle={`${filtered.length} کمپین`}
        icon={Target}
        actions={<Button icon={Plus} onClick={() => setShowForm(value => !value)}>کمپین جدید</Button>}
      />

      {showForm && (
        <Surface padding="md" className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Field label="نام" required>
              <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="نوع">
              <Select value={form.campaign_type} onChange={e => setForm({ ...form, campaign_type: e.target.value })} className="w-full">
                {Object.entries(TYPE_MAP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="بودجه">
              <input type="number" value={form.budget} onChange={e => setForm({ ...form, budget: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowForm(false)}>انصراف</Button>
            <Button onClick={() => void handleCreate()} loading={saving} disabled={!form.name}>ایجاد</Button>
          </div>
        </Surface>
      )}

      <SearchInput value={search} onChange={setSearch} placeholder="جستجوی نام کمپین…" className="max-w-sm" />

      <Surface padding="none" className="overflow-x-auto">
        {loading ? (
          <div className="flex h-40 items-center justify-center"><Spinner size="lg" /></div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Target} title="هیچ کمپینی یافت نشد" className="border-0 bg-transparent" />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-nx-border dark:border-nx-navy-border">
              <tr>
                <th className={TH}>نام</th>
                <th className={TH}>نوع</th>
                <th className={TH}>وضعیت</th>
                <th className={TH}>بودجه</th>
                <th className={TH}>سرنخ‌ها</th>
                <th className={TH}>ROI</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(c => {
                const status = STATUS_MAP[c.status] || STATUS_MAP.draft
                return (
                  <tr key={c.id} className="border-b border-nx-border last:border-0 hover:bg-nx-cream/60 dark:border-nx-navy-border dark:hover:bg-white/5">
                    <td className={`${TD} font-medium`}>{c.name}</td>
                    <td className={`${TD} text-xs`}>{TYPE_MAP[c.campaign_type] || c.campaign_type}</td>
                    <td className={TD}><StatusPill tone={status.tone}>{status.label}</StatusPill></td>
                    <td className={`${TD} text-xs`}>{c.budget.toLocaleString('fa-IR')}</td>
                    <td className={`${TD} text-xs`}>{c.actual_leads}/{c.expected_leads}</td>
                    <td className={`${TD} text-xs`}>{c.roi.toFixed(1)}%</td>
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
