import { useState } from 'react'
import { Lock, Unlock, KeyRound, Eye, EyeOff, ShieldAlert, CheckCircle2, Trash2 } from 'lucide-react'
import { useDashboardStore } from '../store/dashboardStore'
import { useToast } from './Toast'
import api from '../api/client'
import { confirmAction } from './ConfirmDialog'
import { useActionLock } from '../lib/useActionLock'
import { Button, Dialog, Field, StatusPill, Surface, inputClass } from './ui'

interface DesignLockModalProps {
  isOpen: boolean
  onClose: () => void
  dashboardId: number
}

export default function DesignLockModal({ isOpen, onClose, dashboardId }: DesignLockModalProps) {
  const { toast } = useToast()
  const {
    isDesignLocked,
    sessionUnlocked,
    setDesignLockState,
    setSessionUnlocked,
  } = useDashboardStore()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<'unlock' | 'change'>('unlock')
  // A failing field turns red and shakes; the message sits under it.
  const [errors, setErrors] = useState<{ password?: string; confirmPassword?: string; currentPassword?: string }>({})
  const [attempt, setAttempt] = useState(0)
  const { busy, runOnce } = useActionLock()

  if (!isOpen) return null

  const locked = Boolean(isDesignLocked && !sessionUnlocked)
  const changing = Boolean(sessionUnlocked && activeTab === 'change')

  // Handler: Temporary unlock in session (Verify password)
  const handleSessionUnlock = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password.trim()) {
      setErrors({ password: 'رمز قفل طراحی را وارد کنید.' })
      setAttempt((value) => value + 1)
      toast('رمز قفل طراحی را وارد کنید', 'error')
      return
    }
    setErrors({})
    setLoading(true)
    try {
      const res = await api.post(`/dashboards/${dashboardId}/design-lock/`, {
        action: 'verify',
        password: password.trim(),
      })
      if (res.data.valid) {
        setSessionUnlocked(true, password.trim())
        toast('قفل طراحی برای این نشست با موفقیت باز شد', 'success')
        setPassword('')
        onClose()
      } else {
        toast(res.data.error || 'رمز قفل طراحی نادرست است', 'error')
      }
    } catch (err: unknown) {
      const errorMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'رمز قفل طراحی نادرست است'
      toast(errorMsg, 'error')
    } finally {
      setLoading(false)
    }
  }

  // Handler: Global unlock
  const handleGlobalUnlock = async () => {
    if (!password.trim()) {
      setErrors({ password: 'رمز قفل طراحی را وارد کنید.' })
      setAttempt((value) => value + 1)
      toast('رمز قفل طراحی را وارد کنید', 'error')
      return
    }
    setErrors({})
    setLoading(true)
    try {
      await api.post(`/dashboards/${dashboardId}/design-lock/`, {
        action: 'unlock',
        password: password.trim(),
      })
      setDesignLockState(false, true)
      setSessionUnlocked(true, password.trim())
      toast('قفل طراحی برای تمام کاربران باز شد', 'success')
      setPassword('')
      onClose()
    } catch (err: unknown) {
      const errorMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'خطا در باز کردن قفل'
      toast(errorMsg, 'error')
    } finally {
      setLoading(false)
    }
  }

  // Handler: Re-lock immediately
  const handleReLock = async () => {
    setLoading(true)
    try {
      await api.post(`/dashboards/${dashboardId}/design-lock/`, {
        action: 'lock',
      })
      setDesignLockState(true, true)
      setSessionUnlocked(false, '')
      toast('چینش داشبورد مجدداً قفل شد', 'success')
      onClose()
    } catch (err: unknown) {
      const errorMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'خطا در قفل کردن داشبورد'
      toast(errorMsg, 'error')
    } finally {
      setLoading(false)
    }
  }

  // Handler: Set or change password and lock
  const handleSetLock = async (e: React.FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    if (!currentPassword.trim()) next.currentPassword = 'رمز فعلی را وارد کنید.'
    if (!password.trim()) next.password = 'رمز جدید را وارد کنید.'
    if (!confirmPassword.trim()) next.confirmPassword = 'تکرار رمز را وارد کنید.'
    else if (password !== confirmPassword) next.confirmPassword = 'رمز عبور و تکرار آن یکسان نیستند.'
    setErrors(next)
    setAttempt((value) => value + 1)
    if (next.currentPassword || next.password || next.confirmPassword) {
      toast(next.currentPassword || next.password || next.confirmPassword || '', 'error')
      return
    }
    setLoading(true)
    try {
      await api.post(`/dashboards/${dashboardId}/design-lock/`, {
        action: 'set_lock',
        password: password.trim(),
        current_password: currentPassword.trim(),
      })
      setDesignLockState(true, true)
      // Also unlock for creator session
      setSessionUnlocked(true, password.trim())
      toast('رمز قفل با موفقیت تنظیم شد و چینش قفل گردید', 'success')
      setPassword('')
      setConfirmPassword('')
      setCurrentPassword('')
      onClose()
    } catch (err: unknown) {
      const errorMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'خطا در تنظیم رمز'
      toast(errorMsg, 'error')
    } finally {
      setLoading(false)
    }
  }

  // Handler: Remove password and lock completely
  const handleRemoveLock = () =>
    runOnce(async () => {
      if (
        !(await confirmAction({
          title: 'حذف قفل طراحی',
          message: 'آیا مطمئن هستید که می‌خواهید قفل طراحی و رمز آن را به طور کامل حذف کنید؟',
          confirmText: 'حذف قفل',
        }))
      ) {
        return
      }
      setLoading(true)
      try {
        await api.post(`/dashboards/${dashboardId}/design-lock/`, {
          action: 'remove_lock',
          password: password.trim(),
        })
        setDesignLockState(false, false)
        setSessionUnlocked(false, '')
        toast('قفل طراحی و رمز آن با موفقیت حذف شدند', 'success')
        setPassword('')
        onClose()
      } catch (err: unknown) {
        const errorMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'خطا در حذف قفل طراحی'
        toast(errorMsg, 'error')
      } finally {
        setLoading(false)
      }
    })

  const passwordField = (
    <Field label="رمز قفل طراحی" required error={errors.password} shakeKey={attempt}>
      <div className="relative">
        <input
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }))
          }}
          placeholder="رمز قفل را وارد کنید…"
          className={inputClass}
          autoFocus
        />
        <Button
          variant="ghost"
          size="sm"
          icon={showPassword ? EyeOff : Eye}
          aria-label={showPassword ? 'پنهان کردن رمز' : 'نمایش رمز'}
          className="absolute end-1 top-1/2 -translate-y-1/2"
          onClick={() => setShowPassword(!showPassword)}
        />
      </div>
    </Field>
  )

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={locked ? 'قفل طراحی داشبورد' : 'مدیریت قفل طراحی'}
      size="sm"
      footer={
        locked ? (
          <>
            <Button variant="secondary" size="sm" loading={loading} onClick={handleGlobalUnlock}>
              قفل‌گشایی دائم
            </Button>
            <Button type="submit" form="design-unlock-form" size="sm" icon={Unlock} loading={loading}>
              بازگشایی و ویرایش
            </Button>
          </>
        ) : sessionUnlocked ? (
          changing ? (
            <>
              <Button variant="secondary" size="sm" onClick={() => setActiveTab('unlock')}>
                انصراف
              </Button>
              <Button type="submit" form="design-password-form" size="sm" loading={loading}>
                ذخیره رمز جدید
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="danger"
                size="sm"
                icon={Trash2}
                className="me-auto"
                loading={busy}
                onClick={handleRemoveLock}
              >
                حذف کامل قفل
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setActiveTab('change')}>
                تغییر رمز قفل
              </Button>
              <Button variant="danger" size="sm" icon={Lock} loading={loading} onClick={handleReLock}>
                قفل کردن مجدد
              </Button>
            </>
          )
        ) : (
          <>
            <Button variant="secondary" size="sm" onClick={onClose}>
              انصراف
            </Button>
            <Button type="submit" form="design-lock-form" size="sm" icon={Lock} loading={loading}>
              تنظیم رمز و قفل کردن چینش
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <StatusPill tone={locked ? 'danger' : 'success'} dot>
            {locked ? 'چینش قفل است' : sessionUnlocked ? 'در این نشست باز است' : 'قفل فعال نیست'}
          </StatusPill>
          <span className="text-[11px] text-nx-muted dark:text-nx-mist">
            {locked
              ? 'برای تغییر، رمز قفل را وارد کنید'
              : sessionUnlocked
                ? 'می‌توانید نمودارها را تغییر دهید'
                : 'محافظت از چینش با رمز اختصاصی'}
          </span>
        </div>

        {locked && (
          <form id="design-unlock-form" onSubmit={handleSessionUnlock} className="space-y-3">
            <Surface padding="sm" className="flex items-start gap-2 bg-amber-50/70 dark:bg-amber-950/20">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="text-xs leading-relaxed text-nx-navy dark:text-nx-mist">
                چینش، ابعاد و نمودارهای این داشبورد قفل شده است. برای هر تغییر یا جابه‌جایی، رمز اختصاصی قفل را وارد کنید.
              </p>
            </Surface>
            {passwordField}
          </form>
        )}

        {sessionUnlocked && !changing && (
          <Surface padding="sm" className="flex items-start gap-2 bg-emerald-50/70 dark:bg-emerald-950/20">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p className="text-xs leading-relaxed text-nx-navy dark:text-nx-mist">
              قفل طراحی برای این نشست باز است. می‌توانید نمودارها را اضافه، حذف، ویرایش یا جابه‌جا کنید.
            </p>
          </Surface>
        )}

        {changing && (
          <form id="design-password-form" onSubmit={handleSetLock} className="space-y-3">
            <Field label="رمز فعلی" required error={errors.currentPassword} shakeKey={attempt}>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => { setCurrentPassword(e.target.value); if (errors.currentPassword) setErrors((prev) => ({ ...prev, currentPassword: undefined })) }}
                placeholder="رمز فعلی…"
                className={inputClass}
              />
            </Field>
            <Field label="رمز جدید" required>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="رمز جدید…"
                className={inputClass}
              />
            </Field>
            <Field label="تکرار رمز جدید" required error={errors.confirmPassword} shakeKey={attempt}>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value)
                  if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: undefined }))
                }}
                placeholder="تکرار رمز جدید…"
                className={inputClass}
              />
            </Field>
          </form>
        )}

        {!isDesignLocked && !sessionUnlocked && (
          <form id="design-lock-form" onSubmit={handleSetLock} className="space-y-3">
            <Surface padding="sm" className="flex items-start gap-2 bg-nx-blue/5 dark:bg-nx-blue/10">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-nx-blue" />
              <p className="text-xs leading-relaxed text-nx-navy dark:text-nx-mist">
                با تنظیم رمز قفل طراحی، هیچ‌کس (حتی مدیرعامل) نمی‌تواند چیدمان یا نمودارهای داشبورد را تغییر دهد، مگر اینکه رمز اختصاصی شما را وارد کند.
              </p>
            </Surface>
            {passwordField}
            <Field label="تکرار رمز عبور" required error={errors.confirmPassword} shakeKey={attempt}>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value)
                  if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: undefined }))
                }}
                placeholder="تکرار رمز…"
                className={inputClass}
              />
            </Field>
          </form>
        )}
      </div>
    </Dialog>
  )
}
