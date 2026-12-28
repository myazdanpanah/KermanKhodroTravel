import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { useBrandingStore, DEFAULT_LOCKUP } from '../store/brandingStore'
import api from '../api/client'
import { Button, Glass, Input } from 'glisse'

interface SSOProviderInfo {
  id: number
  name: string
  slug: string
  protocol: 'oidc' | 'saml'
  logo_url: string
}

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [mfaRequired, setMfaRequired] = useState(false)
  const [totpCode, setTotpCode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [ssoProviders, setSsoProviders] = useState<SSOProviderInfo[]>([])
  const [ssoLoading, setSsoLoading] = useState(false)
  const branding = useBrandingStore((s) => s.branding)
  const logo = branding.logoUrl || DEFAULT_LOCKUP
  // The backdrop must match the launcher hero photograph so the view transition
  // morphs one picture into the banner. Without a dedicated login image, the
  // hero image itself is used.
  const loginBackdrop = branding.loginBackgroundUrl || branding.heroImageUrl || '/brand/login-hero.webp'
  const { setAuth } = useAuthStore()
  const navigate = useNavigate()

  // Fetch available SSO providers on mount
  useEffect(() => {
    const fetchProviders = async () => {
      try {
        const res = await api.get('/sso/providers/public/')
        const data = (res.data as any)?.results || res.data
        if (Array.isArray(data)) {
          setSsoProviders(data.filter((p: SSOProviderInfo) => p.protocol === 'oidc' || p.protocol === 'saml'))
        }
      } catch {
        // SSO not configured or not available — silently ignore
      }
    }
    fetchProviders()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const payload: Record<string, string> = { username, password }
      if (mfaRequired) payload.totp_code = totpCode
      const res = await api.post('/auth/login/', payload)
      if (res.data.mfa_required) {
        // Password is correct; ask for the 6-digit code from the app.
        setMfaRequired(true)
        return
      }
      setAuth(res.data.token, { ...res.data.user, isStaff: res.data.user.is_staff }, res.data.refresh)
      // First sign-in without 2FA: let the user into the app. A banner in the
      // shell asks them to enable it from user settings when convenient.
      // The launcher's hero is the same photograph as this backdrop: a view
      // transition carries it across, so the two pages read as one place and
      // the app settles in behind glass (see the arrival veil in AppShell).
      try {
        sessionStorage.setItem('nx:arriving', '1')
      } catch {
        // private mode
      }
      const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
      if (typeof doc.startViewTransition === 'function') doc.startViewTransition(() => navigate('/'))
      else navigate('/')
    } catch (err: unknown) {
      let message = 'خطای ورود'
      if (err instanceof Error) {
        message = err.message
      } else if (err && typeof err === 'object' && 'response' in err) {
        const axiosErr = err as { response?: { data?: { error?: string; detail?: string } } }
        message = axiosErr.response?.data?.error || axiosErr.response?.data?.detail || message
      }
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  const handleSSOLogin = async (provider: SSOProviderInfo) => {
    setSsoLoading(true)
    setError('')
    try {
      const res = await api.post('/sso/initiate/', {
        provider_slug: provider.slug,
        redirect_uri: `${window.location.origin}/sso/callback/${provider.slug}/`,
      })
      const { redirect_url } = res.data
      if (redirect_url) {
        window.location.href = redirect_url
      } else {
        setError('SSO initiation failed: no redirect URL')
        setSsoLoading(false)
      }
    } catch (err: unknown) {
      let message = 'SSO login failed'
      if (err && typeof err === 'object' && 'response' in err) {
        const axiosErr = err as { response?: { data?: { error?: string; detail?: string } } }
        message = axiosErr.response?.data?.error || axiosErr.response?.data?.detail || message
      }
      setError(message)
      setSsoLoading(false)
    }
  }

  return (
    <div
      data-theme="light"
      className="relative isolate min-h-screen flex items-center justify-center overflow-hidden bg-nx-navy p-6 pt-[max(1.5rem,calc(env(safe-area-inset-top,0px)+1.5rem))] pb-[max(1.5rem,calc(env(safe-area-inset-bottom,0px)+1.5rem))]"
    >
      {/* Marked backdrop — the glass bends these pixels in every browser */}
      <div
        data-glisse-backdrop=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <img
          src={loginBackdrop}
          alt=""
          draggable={false}
          className="h-full w-full select-none object-cover object-center sm:object-right"
          style={{ viewTransitionName: 'nx-hero' }}
        />
        {/* A sheet of glass over the artwork: the photograph stays readable
            but the login card has a soft bed to sit on. */}
        <div className="absolute inset-0 bg-white/10 backdrop-blur-[6px]" />
        <div className="absolute inset-0 bg-gradient-to-b from-nx-navy/35 via-transparent to-nx-navy/45" />
      </div>

      <Glass
        variant="regular"
        className="relative mx-auto w-full max-w-[22rem]"
        style={{ borderRadius: 26, padding: 24 }}
      >
        <div className="flex flex-col items-center mb-7">
          <img
            src={logo}
            alt={branding.name || 'Nexivo'}
            draggable={false}
            className="h-24 w-auto select-none"
          />
          <p className="mt-3 text-center text-[11px] font-semibold leading-5 text-black">
            سامانه برخط مدیریتی سفرهای کرمان خودرو
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mx-auto w-full max-w-[17rem] space-y-3">
          <div>
            <label htmlFor="username" className="mb-2 block text-sm font-medium text-nx-navy">
              نام کاربری
            </label>
            <Input
              id="username"
              name="username"
              type="text"
              size="lg"
              value={username}
              onValueChange={setUsername}
              placeholder="نام کاربری خود را وارد کنید"
              autoComplete="username"
              dir="rtl"
              required
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-2 block text-sm font-medium text-nx-navy">
              رمز عبور
            </label>
            <Input
              id="password"
              name="password"
              type="password"
              size="lg"
              value={password}
              onValueChange={setPassword}
              placeholder="رمز عبور خود را وارد کنید"
              autoComplete="current-password"
              dir="rtl"
              required
            />
          </div>

          {mfaRequired && (
            <div>
              <label htmlFor="totp-code" className="mb-2 block text-sm font-medium text-nx-navy">
                کد ۶ رقمی Google Authenticator
              </label>
              <Input
                id="totp-code"
                name="totp-code"
                type="text"
                size="lg"
                value={totpCode}
                onValueChange={(v: string) => setTotpCode(v.replace(/[^0-9]/g, '').slice(0, 6))}
                placeholder="------"
                autoComplete="one-time-code"
                inputMode="numeric"
                dir="ltr"
                required
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-nx-danger-200 bg-nx-danger-50 p-3 text-sm text-nx-danger-700">
              {error}
            </div>
          )}

          <div className="flex justify-center pt-1">
            <Button type="submit" variant="filled" size="md" loading={loading}>
              {loading ? 'در حال ورود...' : mfaRequired ? 'تأیید کد' : 'ورود'}
            </Button>
          </div>
        </form>

        {/* SSO Login Options */}
        {ssoProviders.length > 0 && (
          <>
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-nx-border" />
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="px-3 text-nx-muted">یا ورود با SSO</span>
              </div>
            </div>

            <div className="space-y-3">
              {ssoProviders.map((provider) => (
                <Button
                  key={provider.id}
                  type="button"
                  size="lg"
                  loading={ssoLoading}
                  onClick={() => handleSSOLogin(provider)}
                  style={{ width: '100%' }}
                  icon={
                    provider.logo_url ? (
                      <img src={provider.logo_url} alt="" className="h-5 w-5 object-contain" />
                    ) : (
                      <span aria-hidden="true">{provider.protocol === 'oidc' ? '🔑' : '🛡️'}</span>
                    )
                  }
                >
                  ورود با {provider.name}
                </Button>
              ))}
            </div>
          </>
        )}
      </Glass>
    </div>
  )
}
