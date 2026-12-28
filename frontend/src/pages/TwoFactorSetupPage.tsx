/**
 * Step-by-step two-factor setup after the first sign-in.
 *
 * Google Authenticator (TOTP) generates a 6-digit code on the user's phone.
 * The server returns a secret and a QR image; the account is marked enabled
 * only after a valid code confirms the app is set up.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api/client'
import { useAuthStore } from '../store/authStore'
import { useBrandingStore, DEFAULT_LOCKUP } from '../store/brandingStore'
import AuthenticatorAppLinks from '../components/AuthenticatorAppLinks'

interface SetupData {
  secret: string
  otpauth_url: string
  qr_data_url: string
}

export default function TwoFactorSetupPage() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const updateUser = useAuthStore((s) => s.updateUser)
  const branding = useBrandingStore((s) => s.branding)
  const logo = branding.logoUrl || DEFAULT_LOCKUP

  const [data, setData] = useState<SetupData | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (user?.totp_enabled) {
      navigate('/', { replace: true })
      return
    }
    let alive = true
    api
      .post('/auth/2fa/setup/', {})
      .then((res) => {
        if (alive) setData(res.data)
      })
      .catch(() => {
        if (alive) setError('ارتباط با سرور برقرار نشد؛ صفحه را دوباره بارگذاری کنید.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const enable = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const res = await api.post('/auth/2fa/enable/', { code })
      if (res.data?.user) {
        updateUser(res.data.user)
      } else {
        updateUser({ totp_enabled: true })
      }
      navigate('/', { replace: true })
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      setError(apiError || 'کد تأیید نادرست است.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      dir="rtl"
      data-theme="light"
      className="relative isolate min-h-screen flex items-center justify-center overflow-hidden bg-nx-navy p-6"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <img
          src={branding.loginBackgroundUrl || branding.heroImageUrl || '/brand/login-hero.webp'}
          alt=""
          className="h-full w-full select-none object-cover object-center sm:object-right"
          draggable={false}
        />
        <div className="absolute inset-0 bg-white/25 backdrop-blur-[6px]" />
      </div>

      <div className="relative mx-auto w-full max-w-[26rem] rounded-[26px] border border-white/60 bg-white/90 p-6 shadow-2xl backdrop-blur">
        <div className="flex flex-col items-center">
          <img src={logo} alt="" draggable={false} className="h-16 w-auto select-none" />
          <h1 className="mt-3 text-center text-lg font-bold text-nx-navy">فعال‌سازی ورود دو مرحله‌ای</h1>
          <p className="mt-1 text-center text-xs leading-6 text-nx-navy/70">
            برای امنیت بیشتر حساب، پس از هر بار ورود یک کد ۶ رقمی از برنامه Google Authenticator خواسته می‌شود.
          </p>
        </div>

        <ol className="mt-5 space-y-4 text-sm text-nx-navy">
          <li>
            <span className="font-semibold">۱. برنامه را نصب کنید:</span>
            <span className="text-nx-navy/80"> Google Authenticator را از Google Play یا App Store نصب کنید.</span>
            <AuthenticatorAppLinks className="mt-2 bg-white/70" />
          </li>
          <li>
            <span className="font-semibold">۲. QR را اسکن کنید:</span>
            <span className="text-nx-navy/80"> در برنامه «+» را بزنید و «Scan a QR code» را انتخاب کنید.</span>
            <div className="mt-3 flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4">
              {loading && <p className="text-xs text-nx-navy/60">در حال آماده‌سازی…</p>}
              {data && (
                <>
                  <img src={data.qr_data_url} alt="QR کد" className="h-44 w-44" />
                  <p className="text-[11px] text-nx-navy/70">اگر اسکن نشد، این کد را دستی وارد کنید:</p>
                  <code dir="ltr" className="rounded-lg bg-slate-100 px-3 py-1 font-mono text-xs tracking-wider break-all">
                    {data.secret}
                  </code>
                </>
              )}
            </div>
          </li>
          <li>
            <form onSubmit={enable}>
              <label htmlFor="totp-setup-code" className="block font-semibold">
                ۳. کد ۶ رقمی برنامه را وارد کنید:
              </label>
              <div className="mt-2 flex items-center gap-2">
                <input
                  id="totp-setup-code"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-center font-mono text-lg tracking-[0.4em] focus:border-nx-blue focus:outline-none"
                  placeholder="------"
                  required
                />
              </div>
              {error && (
                <div className="mt-3 rounded-xl border border-nx-danger-200 bg-nx-danger-50 p-2 text-xs text-nx-danger-700">
                  {error}
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="submit"
                  disabled={busy || code.length !== 6}
                  className="rounded-xl bg-nx-blue px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {busy ? 'در حال بررسی…' : 'تأیید و فعال‌سازی'}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/', { replace: true })}
                  className="rounded-xl px-3 py-2 text-xs text-nx-navy/70 hover:bg-slate-100"
                >
                  فعلاً رد کن
                </button>
              </div>
            </form>
          </li>
        </ol>
      </div>
    </div>
  )
}
