/**
 * User settings: identity, contact details, avatar and password in one page.
 *
 * Avatar upload posts multipart through the shared client, which leaves the
 * boundary to the browser; the returned avatar_url is stored in the auth store
 * so every header and menu reflects it immediately.
 */
import { useRef, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { useToast } from '../components/Toast';
import api from '../api/client';
import { ImagePlus, KeyRound, Save, ShieldCheck, ShieldOff, Smartphone, Sun, Moon, Trash2, Mail, Phone, UserRound } from 'lucide-react';
import { apiErrorMessage } from '../lib/apiError';
import { useThemeStore } from '../store/themeStore';
import { Button, Field, PageHeader, Surface, inputClass } from '../components/ui'
import { formatPhoneDisplay, formatPhoneInput, normalizePhone, PHONE_ERROR } from '../lib/phone'
import AuthenticatorAppLinks from '../components/AuthenticatorAppLinks'

export default function UserSettingsPage() {
  const { user, updateUser } = useAuthStore();
  const { toast } = useToast();
  const dark = useThemeStore((state) => state.dark);
  const toggleTheme = useThemeStore((state) => state.toggle);

  const [firstName, setFirstName] = useState(user?.first_name || '');
  const [lastName, setLastName] = useState(user?.last_name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(formatPhoneInput(user?.phone || ''));
  const [phoneError, setPhoneError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<{ newPassword?: string; confirmPassword?: string }>({});
  const [passwordAttempt, setPasswordAttempt] = useState(0);
  const [savingPassword, setSavingPassword] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Two-factor management: enable, change device (moveto a new phone/app), disable
  const [twoFaMode, setTwoFaMode] = useState<null | 'enable' | 'change' | 'disable'>(null);
  const [twoFaSetup, setTwoFaSetup] = useState<{ secret: string; qr_data_url: string } | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaCurrentCode, setTwoFaCurrentCode] = useState('');
  const [twoFaPassword, setTwoFaPassword] = useState('');
  const [twoFaError, setTwoFaError] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);

  const resetTwoFa = () => {
    setTwoFaMode(null);
    setTwoFaSetup(null);
    setTwoFaCode('');
    setTwoFaCurrentCode('');
    setTwoFaPassword('');
    setTwoFaError('');
  };

  const requestTwoFaSetup = async (withCurrentCode: boolean) => {
    setTwoFaError('');
    setTwoFaBusy(true);
    try {
      const res = await api.post('/auth/2fa/setup/', withCurrentCode ? { code: twoFaCurrentCode } : {});
      setTwoFaSetup({ secret: res.data.secret, qr_data_url: res.data.qr_data_url });
      setTwoFaCode('');
    } catch (error) {
      setTwoFaError(apiErrorMessage(error, 'دریافت کد QR انجام نشد'));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const confirmTwoFa = async () => {
    const changing = Boolean(user?.totp_enabled);
    setTwoFaError('');
    setTwoFaBusy(true);
    try {
      const res = await api.post('/auth/2fa/enable/', { code: twoFaCode });
      if (res.data?.user) updateUser(res.data.user);
      else updateUser({ totp_enabled: true });
      toast(changing ? 'دستگاه جدید ثبت شد' : 'ورود دو مرحله‌ای فعال شد', 'success');
      resetTwoFa();
    } catch (error) {
      setTwoFaError(apiErrorMessage(error, 'کد تأیید نادرست است.'));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const disableTwoFa = async () => {
    setTwoFaError('');
    setTwoFaBusy(true);
    try {
      const res = await api.post('/auth/2fa/disable/', { password: twoFaPassword, code: twoFaCurrentCode });
      if (res.data?.user) updateUser(res.data.user);
      else updateUser({ totp_enabled: false });
      toast('ورود دو مرحله‌ای غیرفعال شد', 'success');
      resetTwoFa();
    } catch (error) {
      setTwoFaError(apiErrorMessage(error, 'غیرفعال‌سازی انجام نشد'));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const displayName =
    [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username || 'کاربر';

  const saveProfile = async () => {
    const mobile = normalizePhone(phone);
    if (!mobile.valid && !mobile.empty) {
      setPhoneError(PHONE_ERROR);
      toast(PHONE_ERROR, 'error');
      return;
    }
    setPhoneError('');
    setSavingProfile(true);
    try {
      const res = await api.put('/auth/profile/update/', {
        first_name: firstName,
        last_name: lastName,
        email,
        phone: mobile.value,
      });
      setPhone(formatPhoneInput(res.data?.phone || ''));
      updateUser(res.data);
      toast('اطلاعات کاربری ذخیره شد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'ذخیرهٔ اطلاعات انجام نشد'), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const uploadAvatar = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append('avatar', file);
      const res = await api.put('/auth/profile/update/', form);
      updateUser(res.data);
      toast('تصویر نمایه به‌روزرسانی شد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'بارگذاری تصویر انجام نشد'), 'error');
    } finally {
      setUploading(false);
    }
  };

  const savePassword = async () => {
    const nextErrors = {
      newPassword: newPassword.length < 8 ? 'رمز جدید باید حداقل ۸ کاراکتر باشد.' : undefined,
      confirmPassword: newPassword === confirmPassword ? undefined : 'تکرار رمز جدید مطابقت ندارد.',
    }
    if (nextErrors.newPassword || nextErrors.confirmPassword) {
      setPasswordErrors(nextErrors)
      setPasswordAttempt((n) => n + 1)
      toast(nextErrors.newPassword || nextErrors.confirmPassword || '', 'error')
      return
    }
    setPasswordErrors({})
    setSavingPassword(true);
    try {
      await api.put('/auth/profile/update/', { current_password: currentPassword, password: newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast('رمز عبور تغییر کرد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'تغییر رمز عبور انجام نشد'), 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        title="تنظیمات کاربری"
        subtitle="مشخصات، تصویر نمایه، شمارهٔ تماس و رمز عبور خود را از این‌جا مدیریت کنید."
        icon={UserRound}
      />

      <Surface padding="md">
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            {user?.avatar_url ? (
              <img src={user.avatar_url} alt={displayName} className="h-20 w-20 rounded-full object-cover ring-2 ring-nx-teal/30" />
            ) : (
              <span className="grid h-20 w-20 place-items-center rounded-full bg-nx-blue text-2xl font-bold text-white">
                {(displayName.trim().slice(0, 1) || 'U').toUpperCase()}
              </span>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={ImagePlus}
              loading={uploading}
              onClick={() => fileRef.current?.click()}
              title="تغییر تصویر نمایه"
              className="absolute -bottom-1 -left-1 !h-8 !w-8 !rounded-full !px-0"
              aria-label="تغییر تصویر نمایه"
            />
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void uploadAvatar(file);
              }}
            />
          </div>
          <div className="min-w-0">
            <p className="text-base font-semibold text-nx-navy dark:text-white">{displayName}</p>
            <p className="flex items-center gap-1.5 text-xs text-nx-muted dark:text-nx-mist" dir="ltr">
              <Mail className="h-3.5 w-3.5" /> {user?.email || '—'}
            </p>
            {user?.phone ? (
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-nx-muted dark:text-nx-mist" dir="ltr">
                <Phone className="h-3.5 w-3.5" /> {formatPhoneDisplay(user.phone)}
              </p>
            ) : null}
            <p className="mt-1 text-[11px] text-nx-muted dark:text-nx-mist">
              {user?.company_name || '—'} · نقش: {user?.role || '—'}
            </p>
          </div>
        </div>
      </Surface>

      <Surface padding="md" className="space-y-3">
        <h2 className="text-sm font-bold text-nx-navy dark:text-white">اطلاعات پایه</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="نام">
            <input value={firstName} onChange={(event) => setFirstName(event.target.value)} className={inputClass} />
          </Field>
          <Field label="نام خانوادگی">
            <input value={lastName} onChange={(event) => setLastName(event.target.value)} className={inputClass} />
          </Field>
          <Field label="ایمیل">
            <input type="email" dir="ltr" value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} />
          </Field>
          <Field
            label="شمارهٔ موبایل"
            hint="فقط عدد؛ با ۰۹ شروع شود. فاصله و خط تیره خودکار حذف می‌شود."
            error={phoneError}
          >
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              dir="ltr"
              maxLength={11}
              value={phone}
              onChange={(event) => {
                setPhone(formatPhoneInput(event.target.value));
                if (phoneError) setPhoneError('');
              }}
              placeholder="09121234567"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button icon={Save} onClick={() => void saveProfile()} loading={savingProfile}>ذخیرهٔ اطلاعات</Button>
        </div>
      </Surface>

      <Surface padding="md" className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-nx-navy dark:text-white">
          <KeyRound className="h-4 w-4 text-nx-blue" /> تغییر رمز عبور
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="رمز فعلی">
            <input type="password" value={currentPassword} autoComplete="current-password"
              onChange={(event) => setCurrentPassword(event.target.value)} className={inputClass} />
          </Field>
          <Field label="رمز جدید" required error={passwordErrors.newPassword} shakeKey={passwordAttempt}>
            <input type="password" value={newPassword} autoComplete="new-password"
              onChange={(event) => { setNewPassword(event.target.value); setPasswordErrors((prev) => ({ ...prev, newPassword: undefined })) }} className={inputClass} />
          </Field>
          <Field label="تکرار رمز جدید" required error={passwordErrors.confirmPassword} shakeKey={passwordAttempt}>
            <input type="password" value={confirmPassword} autoComplete="new-password"
              onChange={(event) => { setConfirmPassword(event.target.value); setPasswordErrors((prev) => ({ ...prev, confirmPassword: undefined })) }} className={inputClass} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => void savePassword()} loading={savingPassword}>تغییر رمز</Button>
        </div>
      </Surface>

      <Surface padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-nx-navy dark:text-white">
              <ShieldCheck className="h-4 w-4 text-nx-blue" /> ورود دو مرحله‌ای (Google Authenticator)
            </h2>
            <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">
              پس از ورود، یک کد ۶ رقمی از برنامهٔ گوشی خواسته می‌شود.
            </p>
          </div>
          <span
            className={
              user?.totp_enabled
                ? 'rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300'
                : 'rounded-full bg-slate-500/15 px-3 py-1 text-xs font-semibold text-slate-600 dark:text-nx-mist'
            }
          >
            {user?.totp_enabled ? 'فعال' : 'غیرفعال'}
          </span>
        </div>

        <AuthenticatorAppLinks />

        {twoFaMode === null && (
          <div className="flex flex-wrap gap-2">
            {!user?.totp_enabled ? (
              <Button
                icon={ShieldCheck}
                loading={twoFaBusy}
                onClick={() => {
                  setTwoFaMode('enable');
                  void requestTwoFaSetup(false);
                }}
              >
                فعال‌سازی
              </Button>
            ) : (
              <>
                <Button
                  variant="secondary"
                  icon={Smartphone}
                  onClick={() => {
                    setTwoFaMode('change');
                    setTwoFaSetup(null);
                    setTwoFaCurrentCode('');
                    setTwoFaCode('');
                    setTwoFaError('');
                  }}
                >
                  تغییر دستگاه
                </Button>
                <Button
                  variant="secondary"
                  icon={ShieldOff}
                  onClick={() => {
                    setTwoFaMode('disable');
                    setTwoFaPassword('');
                    setTwoFaCurrentCode('');
                    setTwoFaError('');
                  }}
                >
                  غیرفعال‌سازی
                </Button>
              </>
            )}
          </div>
        )}

        {(twoFaMode === 'enable' || twoFaMode === 'change') && twoFaSetup && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-nx-navy-border">
            <p className="text-xs leading-6 text-nx-navy dark:text-nx-mist">
              {twoFaMode === 'change'
                ? 'برنامهٔ Google Authenticator را روی گوشی جدید باز کنید، «+» بزنید و QR زیر را اسکن کنید. تا وقتی کد را تأیید نکنید، دستگاه قبلی فعال می‌ماند.'
                : 'برنامهٔ Google Authenticator را باز کنید، «+» بزنید و QR زیر را اسکن کنید.'}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <img src={twoFaSetup.qr_data_url} alt="QR کد" className="h-40 w-40 rounded-lg border border-slate-200 bg-white p-2" />
              <div className="space-y-1">
                <p className="text-[11px] text-nx-muted dark:text-nx-mist">اگر اسکن نشد، این کد را دستی وارد کنید:</p>
                <code dir="ltr" className="block break-all rounded-lg bg-slate-100 px-2 py-1 font-mono text-xs dark:bg-nx-navy-elevated">
                  {twoFaSetup.secret}
                </code>
              </div>
            </div>
            <Field label="کد ۶ رقمی برنامهٔ جدید">
              <input
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={twoFaCode}
                onChange={(event) => setTwoFaCode(event.target.value.replace(/[^0-9]/g, ''))}
                placeholder="------"
                className={`${inputClass} text-center font-mono tracking-[0.4em]`}
              />
            </Field>
            {twoFaError && <p className="text-xs text-nx-danger-600">{twoFaError}</p>}
            <div className="flex flex-wrap gap-2">
              <Button loading={twoFaBusy} disabled={twoFaCode.length !== 6} onClick={() => void confirmTwoFa()}>
                {twoFaMode === 'change' ? 'تأیید دستگاه جدید' : 'تأیید و فعال‌سازی'}
              </Button>
              <Button variant="secondary" onClick={resetTwoFa}>
                انصراف
              </Button>
            </div>
          </div>
        )}

        {twoFaMode === 'change' && !twoFaSetup && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-nx-navy-border">
            <p className="text-xs leading-6 text-nx-navy dark:text-nx-mist">
              برای تغییر دستگاه، ابتدا کد ۶ رقمی دستگاه فعلی را وارد کنید.
            </p>
            <Field label="کد ۶ رقمی دستگاه فعلی">
              <input
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={twoFaCurrentCode}
                onChange={(event) => setTwoFaCurrentCode(event.target.value.replace(/[^0-9]/g, ''))}
                placeholder="------"
                className={`${inputClass} text-center font-mono tracking-[0.4em]`}
              />
            </Field>
            {twoFaError && <p className="text-xs text-nx-danger-600">{twoFaError}</p>}
            <div className="flex flex-wrap gap-2">
              <Button
                loading={twoFaBusy}
                disabled={twoFaCurrentCode.length !== 6}
                onClick={() => void requestTwoFaSetup(true)}
              >
                ادامه
              </Button>
              <Button variant="secondary" onClick={resetTwoFa}>
                انصراف
              </Button>
            </div>
          </div>
        )}

        {twoFaMode === 'disable' && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-nx-navy-border">
            <p className="text-xs leading-6 text-nx-navy dark:text-nx-mist">
              برای غیرفعال‌سازی، رمز عبور و کد ۶ رقمی دستگاه فعلی را وارد کنید.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="رمز عبور">
                <input
                  type="password"
                  autoComplete="current-password"
                  value={twoFaPassword}
                  onChange={(event) => setTwoFaPassword(event.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="کد ۶ رقمی دستگاه">
                <input
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={twoFaCurrentCode}
                  onChange={(event) => setTwoFaCurrentCode(event.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="------"
                  className={`${inputClass} text-center font-mono tracking-[0.4em]`}
                />
              </Field>
            </div>
            {twoFaError && <p className="text-xs text-nx-danger-600">{twoFaError}</p>}
            <div className="flex flex-wrap gap-2">
              <Button
                loading={twoFaBusy}
                disabled={!twoFaPassword || twoFaCurrentCode.length !== 6}
                onClick={() => void disableTwoFa()}
              >
                غیرفعال کن
              </Button>
              <Button variant="secondary" onClick={resetTwoFa}>
                انصراف
              </Button>
            </div>
          </div>
        )}
      </Surface>

      <Surface padding="md" className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-nx-navy dark:text-white">نمایش</h2>
          <p className="mt-0.5 text-xs text-nx-muted dark:text-nx-mist">
            حالت تیره برای نور کم؛ انتخاب شما ذخیره می‌شود.
          </p>
        </div>
        <Button variant="secondary" icon={dark ? Sun : Moon} onClick={toggleTheme}>
          {dark ? 'حالت روشن' : 'حالت تاریک'}
        </Button>
      </Surface>

      <p className="flex items-center gap-1.5 pb-2 text-[10px] text-nx-muted dark:text-nx-mist">
        <Trash2 className="h-3 w-3" /> حذف نمایه فعلاً از طریق پشتیبانی انجام می‌شود.
      </p>
    </div>
  );
}
