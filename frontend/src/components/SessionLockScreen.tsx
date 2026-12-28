/**
 * Session lock, the way Windows locks a workstation.
 *
 * Thirty minutes with no pointer, key or scroll input locks the screen. The
 * session token is kept — background work continues — but the app is covered
 * by the lock card, a chime rings, and the only way back in is the account
 * password. A reload does not bypass it (see sessionLockStore).
 *
 * The card is the login card: the same photograph, the same sheet of glass,
 * the same Glisse `Input` and `Button` — a locked session and a signed-out one
 * are one screen with two different verbs.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Lock, LogOut, Volume2 } from 'lucide-react'
import { Button, Glass, Input } from 'glisse'
import api from '../api/client'
import { useAuthStore } from '../store/authStore'
import { useSessionLockStore } from '../store/sessionLockStore'
import { playSessionLockChime } from '../lib/notificationChime'
import UserAvatar from './UserAvatar'

export const IDLE_LIMIT_MS = 30 * 60 * 1000
/** How often the idle clock is read; activity itself only updates a timestamp. */
const IDLE_POLL_MS = 15_000

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const

export default function SessionLockScreen() {
  const navigate = useNavigate()
  const token = useAuthStore((s) => s.token)
  const user = useAuthStore((s) => s.user)
  const setAuth = useAuthStore((s) => s.setAuth)
  const logout = useAuthStore((s) => s.logout)
  const locked = useSessionLockStore((s) => s.locked)
  const lock = useSessionLockStore((s) => s.lock)
  const unlock = useSessionLockStore((s) => s.unlock)

  const [password, setPassword] = useState('')
  const [mfaRequired, setMfaRequired] = useState(false)
  const [totpCode, setTotpCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lastActivity = useRef(Date.now())

  // Signing out (or a 401) clears the token; a stale flag would then lock the
  // next person straight after they log in.
  useEffect(() => {
    if (!token && locked) unlock()
  }, [token, locked, unlock])

  // Idle watch — paused while the lock is up, so the covered page cannot keep
  // the clock alive behind the lock card.
  useEffect(() => {
    if (!token || locked) return
    lastActivity.current = Date.now()
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity.current >= IDLE_LIMIT_MS) lock()
    }, IDLE_POLL_MS)

    const markActivity = () => {
      lastActivity.current = Date.now()
    }
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return
      // A tab left in the background for longer than the limit locks on return.
      if (Date.now() - lastActivity.current >= IDLE_LIMIT_MS) lock()
      else lastActivity.current = Date.now()
    }

    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, markActivity, { passive: true }))
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(timer)
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, markActivity))
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [token, locked, lock])

  useEffect(() => {
    if (locked) {
      setPassword('')
      setTotpCode('')
      setMfaRequired(false)
      setError('')
    }
  }, [locked])

  // The shell's own fixed chrome (the ERP rail, bars) can out-paint a fixed
  // overlay in some stacking contexts; while locked it is taken out of the
  // picture entirely, so only the lock card and its photograph remain.
  useEffect(() => {
    document.body.classList.toggle('nx-session-locked', locked)
    return () => document.body.classList.remove('nx-session-locked')
  }, [locked])

  const submit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault()
      if (!user?.username) return
      setBusy(true)
      setError('')
      try {
        const payload: Record<string, string> = { username: user.username, password }
        if (mfaRequired) payload.totp_code = totpCode
        const res = await api.post('/auth/login/', payload)
        if (res.data.mfa_required) {
          setMfaRequired(true)
          return
        }
        setAuth(res.data.token, { ...res.data.user, isStaff: res.data.user.is_staff }, res.data.refresh)
        lastActivity.current = Date.now()
        unlock()
        setPassword('')
        setTotpCode('')
        setMfaRequired(false)
      } catch (err: unknown) {
        const response = (err as { response?: { status?: number; data?: { error?: string; detail?: string } } })?.response
        // The API answers in English; the lock is a Persian screen, so a bad
        // password always reads as one clear Persian line.
        setError(response ? 'رمز عبور نادرست است یا حساب غیرفعال شده است' : 'ارتباط با سرور برقرار نشد؛ دوباره تلاش کنید')
      } finally {
        setBusy(false)
      }
    },
    [password, mfaRequired, totpCode, setAuth, unlock, user?.username]
  )

  const signOut = useCallback(() => {
    unlock()
    logout()
    navigate('/login')
  }, [logout, navigate, unlock])

  if (!locked || !token) return null

  // Portalled to <body>: the shell's own fixed chrome (sidebar, bars) must not
  // paint over the lock, whatever stacking context it created.
  return createPortal(
    <div
      dir="rtl"
      data-theme="light"
      role="dialog"
      aria-modal="true"
      aria-label="نشست قفل شده است"
      className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden bg-nx-navy p-6"
    >
      <div data-glisse-backdrop="" aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <img src="/brand/login-hero.webp" alt="" className="h-full w-full select-none object-cover" draggable={false} />
        <div className="absolute inset-0 bg-white/10 backdrop-blur-[6px]" />
        <div className="absolute inset-0 bg-gradient-to-b from-nx-navy/35 via-transparent to-nx-navy/45" />
      </div>

      <Glass
        variant="regular"
        className="relative mx-auto w-full max-w-[22rem]"
        style={{ borderRadius: 26, padding: 24 }}
      >
        <div className="mb-5 flex flex-col items-center">
          {/* The lock wears the signed-in account's own face, like a Mac lock screen. */}
          <UserAvatar
            src={user?.avatar_url}
            name={[user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username}
            className="h-24 w-24 text-3xl ring-2 ring-white/70"
          />
          <p className="mt-3 text-center text-xl font-bold leading-7 text-black">
            {[user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username || 'کاربر'}
          </p>
          <div className="mt-3 flex items-center gap-2 rounded-full bg-white/45 px-3 py-1 text-[11px] font-semibold text-nx-navy">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            نشست قفل شد
          </div>
        </div>

        <form onSubmit={submit} className="mx-auto w-full max-w-[17rem] space-y-3">
          <p className="text-center text-[11px] leading-5 text-nx-navy/80">
            برای ادامه، رمز عبور حساب خود را دوباره وارد کنید.
            <br />
            سامانه پس از ۳۰ دقیقه از آخرین فعالیت، قفل می‌شود.
          </p>

          <div>
            <label htmlFor="lock-username" className="mb-2 block text-sm font-medium text-nx-navy">
              نام کاربری
            </label>
            <Input id="lock-username" size="lg" value={user?.username || ''} readOnly dir="rtl" />
          </div>

          <div>
            <label htmlFor="lock-password" className="mb-2 block text-sm font-medium text-nx-navy">
              رمز عبور
            </label>
            <Input
              id="lock-password"
              type="password"
              size="lg"
              value={password}
              onValueChange={setPassword}
              placeholder="رمز عبور خود را وارد کنید"
              autoComplete="current-password"
              dir="rtl"
              autoFocus
              required
            />
          </div>

          {mfaRequired && (
            <div>
              <label htmlFor="lock-totp" className="mb-2 block text-sm font-medium text-nx-navy">
                کد ۶ رقمی Google Authenticator
              </label>
              <Input
                id="lock-totp"
                type="text"
                size="lg"
                value={totpCode}
                onValueChange={(v: string) => setTotpCode(v.replace(/[^0-9]/g, '').slice(0, 6))}
                placeholder="------"
                autoComplete="one-time-code"
                inputMode="numeric"
                dir="ltr"
                autoFocus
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
            <Button type="submit" variant="filled" size="md" loading={busy} disabled={!password || (mfaRequired && totpCode.length !== 6)}>
              {busy ? 'در حال بررسی...' : mfaRequired ? 'تأیید کد' : 'باز کردن قفل'}
            </Button>
          </div>
        </form>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={signOut}
            icon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            خروج و ورود با حساب دیگر
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={playSessionLockChime}
            icon={<Volume2 className="h-3.5 w-3.5" aria-hidden="true" />}
            title="برای آزمایش، صدای قفل را دوباره پخش می‌کند"
          >
            پخش صدا
          </Button>
        </div>
      </Glass>
    </div>,
    document.body
  )
}
