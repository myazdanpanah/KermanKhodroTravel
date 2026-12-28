/**
 * CRM SMS: compose single or bulk SMS with dynamic variable templating,
 * view delivery history and configure the gateway.
 */
import { useEffect, useState } from 'react';
import api from '../../api/client';
import { useToast } from '../../components/Toast';
import { apiErrorMessage } from '../../lib/apiError';
import { crmApi, Campaign } from '../../api/crm';
import SmsSettingsPanel, { SMS_PROVIDERS, SmsGatewaySettings } from '../../components/SmsSettingsPanel';
import BulkSmsSender from './BulkSmsSender';
import { MessageSquare, Send, Sparkles, Sliders, RefreshCw, Mail } from 'lucide-react';
import {
  Button, Field, FilterTabs, PageHeader, Select, StatusPill, Surface, TableLoading, inputClass,
} from '../../components/ui'

const TH = 'px-3 py-2.5 text-right text-xs font-semibold text-nx-muted dark:text-nx-mist'
const TD = 'px-3 py-2.5 text-xs text-nx-navy dark:text-white'

interface Message {
  id: number;
  phone: string;
  body: string;
  provider: string;
  status: 'sent' | 'failed';
  error: string;
  campaign: string;
  created_at: string;
}

export default function SmsPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'bulk' | 'single' | 'settings'>('bulk');
  const [messages, setMessages] = useState<Message[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [settings, setSettings] = useState<SmsGatewaySettings | null>(null);

  // Single SMS state
  const [phone, setPhone] = useState('');
  const [body, setBody] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const [bodyError, setBodyError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const loadMessages = () => {
    setRefreshing(true);
    api.get('/crm/sms/messages/')
      .then((response) => setMessages(response.data.data || []))
      .catch(() => toast('دریافت تاریخچهٔ پیامک انجام نشد', 'error'))
      .finally(() => setRefreshing(false));
  };

  useEffect(() => {
    loadMessages();
    crmApi.getCampaigns()
      .then((response) => setCampaigns(response.data.data || []))
      .catch(() => undefined);
    // The bulk tab has no settings panel of its own, so load the gateway state here.
    api.get('/crm/sms/settings/')
      .then((response) => setSettings(response.data.data || null))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendSingle = async () => {
    const nextPhone = phone.trim() ? '' : 'شمارهٔ موبایل گیرنده را وارد کنید.';
    const nextBody = body.trim() ? '' : 'متن پیامک را وارد کنید.';
    if (nextPhone || nextBody) {
      setPhoneError(nextPhone);
      setBodyError(nextBody);
      setAttempt((n) => n + 1);
      toast('شماره و متن پیامک را وارد کنید', 'error');
      return;
    }
    setPhoneError('');
    setBodyError('');
    setSending(true);
    try {
      await api.post('/crm/sms/send/', {
        phone: phone.trim(),
        message: body.trim(),
        campaign_id: campaignId || undefined,
      });
      toast('پیامک با موفقیت ارسال شد', 'success');
      setBody('');
      loadMessages();
    } catch (error) {
      toast(apiErrorMessage(error, 'ارسال پیامک انجام نشد'), 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      <PageHeader
        title="سامانه ارسال پیامک"
        subtitle="ارسال پیامک انبوه با جایگذاری متغیرها ({نام}، {مبلغ}، {شماره_نامه})، ارسال تکی و تنظیم درگاه."
        icon={MessageSquare}
        actions={
          <FilterTabs
            label="بخش پیامک"
            value={activeTab}
            onChange={(next) => setActiveTab(next as 'bulk' | 'single' | 'settings')}
            items={[
              { value: 'bulk', label: <><Sparkles className="h-3.5 w-3.5" /> ارسال انبوه</>, searchLabel: 'ارسال انبوه هوشمند' },
              { value: 'single', label: <><Mail className="h-3.5 w-3.5" /> ارسال تکی</>, searchLabel: 'ارسال تکی' },
              { value: 'settings', label: <><Sliders className="h-3.5 w-3.5" /> تنظیمات سرویس</>, searchLabel: 'تنظیمات سرویس' },
            ]}
          />
        }
      />

      {activeTab === 'bulk' && (
        <BulkSmsSender
          campaigns={campaigns}
          isGatewayEnabled={Boolean(settings?.enabled)}
          onSent={loadMessages}
        />
      )}

      {activeTab === 'single' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Surface padding="md" className="space-y-3 xl:col-span-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-nx-navy dark:text-white">
              <Mail className="h-4 w-4 text-nx-blue" /> ارسال پیامک تکی
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="شمارهٔ موبایل گیرنده" required error={phoneError} shakeKey={attempt}>
                <input
                  dir="ltr"
                  value={phone}
                  onChange={(event) => { setPhone(event.target.value); setPhoneError(''); }}
                  placeholder="09123456789"
                  className={inputClass}
                />
              </Field>
              <Field label="کمپین مرتبط (اختیاری)">
                <Select
                  value={campaignId}
                  onChange={(event) => setCampaignId(event.target.value)}
                  className="w-full"
                >
                  <option value="">— بدون کمپین —</option>
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="متن پیامک" required error={bodyError} shakeKey={attempt} hint={`${body.length.toLocaleString('fa-IR')} از ۱٬۰۰۰ کاراکتر`}>
              <textarea
                rows={4}
                value={body}
                onChange={(event) => { setBody(event.target.value); setBodyError(''); }}
                maxLength={1000}
                className={`${inputClass} resize-y`}
                placeholder="متن پیام…"
              />
            </Field>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-nx-border pt-3 dark:border-nx-navy-border">
              <p className="text-xs text-nx-muted dark:text-nx-mist">
                {settings?.enabled
                  ? `درگاه فعال: ${SMS_PROVIDERS.find((p) => p.id === settings.provider)?.label || settings.provider}`
                  : 'ارسال غیرفعال است؛ ابتدا سرویس را در تنظیمات پیامک فعال کنید.'}
              </p>
              <Button icon={Send} onClick={() => void sendSingle()} loading={sending} disabled={!settings?.enabled}>
                ارسال پیامک
              </Button>
            </div>
          </Surface>

          <SmsSettingsPanel onSaved={setSettings} />
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="max-w-2xl">
          <SmsSettingsPanel onSaved={setSettings} />
        </div>
      )}

      {/* Delivery History Section */}
      <Surface padding="none">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nx-border px-4 py-3 dark:border-nx-navy-border">
          <h2 className="flex items-center gap-2 text-sm font-bold text-nx-navy dark:text-white">
            <RefreshCw className="h-4 w-4 text-nx-blue" /> تاریخچهٔ پیامک‌های ارسالی
          </h2>
          <Button variant="ghost" size="sm" icon={RefreshCw} onClick={loadMessages} loading={refreshing}>
            به‌روزرسانی تاریخچه
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead className="border-b border-nx-border dark:border-nx-navy-border">
              <tr>
                <th className={TH}>شماره گیرنده</th>
                <th className={TH}>متن پیام</th>
                <th className={TH}>کمپین</th>
                <th className={TH}>وضعیت</th>
                <th className={TH}>زمان ارسال</th>
              </tr>
            </thead>
            <tbody>
              {refreshing && messages.length === 0 && <TableLoading colSpan={5} />}
              {!refreshing && messages.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-nx-muted dark:text-nx-mist">
                    هنوز پیامکی ارسال نشده است.
                  </td>
                </tr>
              )}
              {messages.map((message) => (
                <tr key={message.id} className="border-b border-nx-border last:border-0 hover:bg-nx-cream/60 dark:border-nx-navy-border dark:hover:bg-white/5">
                  <td className={`${TD} whitespace-nowrap font-mono`} dir="ltr">{message.phone}</td>
                  <td className={`${TD} max-w-[28rem] truncate text-nx-muted dark:text-nx-mist`} title={message.body}>
                    {message.body}
                  </td>
                  <td className={`${TD} whitespace-nowrap text-nx-muted dark:text-nx-mist`}>{message.campaign || '—'}</td>
                  <td className={`${TD} whitespace-nowrap`}>
                    <StatusPill tone={message.status === 'sent' ? 'success' : 'danger'}>
                      {message.status === 'sent' ? 'ارسال شد' : `ناموفق: ${message.error || 'خطای درگاه'}`}
                    </StatusPill>
                  </td>
                  <td className={`${TD} whitespace-nowrap text-nx-muted dark:text-nx-mist`}>
                    {new Date(message.created_at).toLocaleString('fa-IR')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
