/**
 * SMS gateway configuration card, shared by the CRM SMS page and Settings.
 * Secrets are only posted when the admin types a new value; the API returns
 * `has_api_key` / `has_password` flags instead of the stored values.
 */
import { useEffect, useState } from 'react';
import api from '../api/client';
import { useToast } from './Toast';
import { apiErrorMessage } from '../lib/apiError';
import { Save, ShieldCheck } from 'lucide-react';
import { Button, Field, Surface, SurfaceHeader, Switch, inputClass } from './ui';

export interface SmsGatewaySettings {
  provider: string;
  sender: string;
  endpoint: string;
  username: string;
  enabled: boolean;
  has_api_key: boolean;
  has_password: boolean;
}

export const SMS_PROVIDERS = [
  { id: 'kavenegar', label: 'کاوه‌نگار' },
  { id: 'niksms', label: 'نیک‌اس‌ام‌اس' },
  { id: 'generic', label: 'سرویس سفارشی' },
];

const EMPTY: SmsGatewaySettings = {
  provider: 'kavenegar', sender: '', endpoint: '', username: '',
  enabled: false, has_api_key: false, has_password: false,
};

export default function SmsSettingsPanel({ onSaved }: { onSaved?: (settings: SmsGatewaySettings) => void }) {
  const { toast } = useToast();
  const [settings, setSettings] = useState<SmsGatewaySettings>(EMPTY);
  const [canManage, setCanManage] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/crm/sms/settings/')
      .then((response) => {
        const next = { ...EMPTY, ...(response.data.data || {}) };
        setSettings(next);
        setCanManage(Boolean(response.data.can_manage));
        onSaved?.(next);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const response = await api.put('/crm/sms/settings/', {
        provider: settings.provider,
        sender: settings.sender,
        endpoint: settings.endpoint,
        username: settings.username,
        enabled: settings.enabled,
        api_key: apiKey || undefined,
        password: password || undefined,
      });
      const next = { ...EMPTY, ...(response.data.data || {}) };
      setSettings(next);
      onSaved?.(next);
      setApiKey('');
      setPassword('');
      toast('تنظیمات پیامک ذخیره شد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'ذخیرهٔ تنظیمات انجام نشد'), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!canManage) {
    return (
      <Surface padding="md" className="text-xs text-nx-muted dark:text-nx-mist">
        تغییر تنظیمات پیامک فقط برای مدیران مجاز است.
      </Surface>
    );
  }

  return (
    <Surface padding="md" className="space-y-3">
      <SurfaceHeader title="تنظیمات سرویس پیامک" icon={ShieldCheck} />

      <Field label="سرویس‌دهنده">
        <div className="flex flex-wrap gap-1.5">
          {SMS_PROVIDERS.map((provider) => (
            <Button
              key={provider.id}
              type="button"
              size="sm"
              variant={settings.provider === provider.id ? 'primary' : 'secondary'}
              onClick={() => setSettings((prev) => ({ ...prev, provider: provider.id }))}
            >
              {provider.label}
            </Button>
          ))}
        </div>
      </Field>

      <Field label="شمارهٔ فرستنده">
        <input
          dir="ltr"
          value={settings.sender}
          onChange={(event) => setSettings((prev) => ({ ...prev, sender: event.target.value }))}
          className={inputClass}
        />
      </Field>

      {settings.provider === 'niksms' && (
        <Field label="نام کاربری پنل">
          <input
            dir="ltr"
            value={settings.username}
            onChange={(event) => setSettings((prev) => ({ ...prev, username: event.target.value }))}
            className={inputClass}
          />
        </Field>
      )}

      {settings.provider === 'generic' && (
        <Field label="آدرس سرویس (URL)">
          <input
            dir="ltr"
            value={settings.endpoint}
            onChange={(event) => setSettings((prev) => ({ ...prev, endpoint: event.target.value }))}
            className={inputClass}
          />
        </Field>
      )}

      <Field
        label="کلید API"
        hint={settings.has_api_key ? 'ذخیره شده — برای تغییر مقدار جدید وارد کنید' : undefined}
      >
        <input
          dir="ltr"
          type="password"
          value={apiKey}
          autoComplete="new-password"
          onChange={(event) => setApiKey(event.target.value)}
          placeholder="••••••••"
          className={inputClass}
        />
      </Field>

      {settings.provider === 'niksms' && (
        <Field label="رمز پنل" hint={settings.has_password ? 'ذخیره شده' : undefined}>
          <input
            dir="ltr"
            type="password"
            value={password}
            autoComplete="new-password"
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </Field>
      )}

      <div className="flex items-center justify-between gap-3 rounded-xl border border-nx-border px-3 py-2 dark:border-nx-navy-border">
        <span className="text-xs text-nx-navy dark:text-nx-mist">فعال‌سازی ارسال پیامک</span>
        <Switch
          checked={settings.enabled}
          onCheckedChange={(checked) => setSettings((prev) => ({ ...prev, enabled: checked }))}
          aria-label="فعال‌سازی ارسال پیامک"
        />
      </div>

      <Button icon={Save} className="w-full justify-center" loading={saving} onClick={() => void save()}>
        ذخیرهٔ تنظیمات
      </Button>
    </Surface>
  );
}
