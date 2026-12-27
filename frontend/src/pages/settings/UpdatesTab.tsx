import { useCallback, useEffect, useState } from 'react'
import {
  ArrowDownToLine, CalendarClock, CheckCircle2, CloudUpload, Database,
  HardDriveDownload, RefreshCw, RotateCcw, ServerCog, Trash2, UploadCloud,
} from 'lucide-react'
import api from '../../api/client'
import { useToast } from '../../components/Toast'
import { confirmAction, confirmWithNote } from '../../components/ConfirmDialog'
import {
  Button, EmptyState, Field, Select, Skeleton, StatusPill, Surface, SurfaceHeader,
  Switch, inputClass,
} from '../../components/ui'

interface UpdateSettings {
  repository: string
  track_branch: string
  ftp_host: string
  ftp_port: number
  ftp_username: string
  ftp_directory: string
  ftp_use_tls: boolean
  ftp_configured: boolean
  ftp_password_set: boolean
  github_token_set: boolean
  schedule_enabled: boolean
  schedule_weekday: number
  schedule_time: string
}

interface BackupRow {
  id: number
  filename: string
  kind: 'database' | 'media'
  size_bytes: number
  created_at: string
  ftp_uploaded_at: string | null
}

interface UpdateRequestRow {
  id: number
  scheduled_for: string
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  message: string
  requested_at: string
  finished_at: string | null
}

interface Overview {
  version: string
  settings: UpdateSettings
  backups: BackupRow[]
  requests: UpdateRequestRow[]
}

interface CheckResult {
  local_version: string
  remote_version: string
  behind_by: number | null
  commits: Array<{ sha: string; message: string; date: string }>
  checked_at: string
  error: string
}

const WEEKDAYS = ['شنبه', 'یک‌شنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه']

const STATUS_TONE: Record<UpdateRequestRow['status'], 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  queued: 'info',
  running: 'warning',
  done: 'success',
  failed: 'danger',
  cancelled: 'neutral',
}

const STATUS_LABEL: Record<UpdateRequestRow['status'], string> = {
  queued: 'در انتظار',
  running: 'در حال اجرا',
  done: 'انجام شد',
  failed: 'ناموفق',
  cancelled: 'لغو شد',
}

function formatBytes(value: number): string {
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} مگابایت`
  if (value >= 1024) return `${(value / 1024).toLocaleString('fa-IR', { maximumFractionDigits: 0 })} کیلوبایت`
  return `${value.toLocaleString('fa-IR')} بایت`
}

function formatDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('fa-IR', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

/** ISO string for the picked weekday and time, in the browser's time zone. */
function nextWindow(weekday: number, time: string): string {
  const [hours, minutes] = time.split(':').map((part) => Number(part) || 0)
  const now = new Date()
  const target = new Date(now)
  // JS counts from Sunday; the page counts from Saturday.
  const targetDay = (weekday + 1) % 7
  const delta = (targetDay - now.getDay() + 7) % 7
  target.setDate(now.getDate() + delta)
  target.setHours(hours, minutes, 0, 0)
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 7)
  return target.toISOString()
}

export default function UpdatesTab() {
  const { toast } = useToast()
  const [overview, setOverview] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [checkResult, setCheckResult] = useState<CheckResult | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [form, setForm] = useState<UpdateSettings | null>(null)
  const [ftpPassword, setFtpPassword] = useState('')
  const [githubToken, setGithubToken] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await api.get('/updates/')
      setOverview(res.data)
      setForm(res.data.settings)
    } catch {
      toast('خطا در دریافت وضعیت به‌روزرسانی', 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { void load() }, [load])

  const check = async () => {
    setChecking(true)
    try {
      const res = await api.post('/updates/check/')
      setCheckResult(res.data)
      if (res.data.error) toast(res.data.error, 'error')
      else if ((res.data.behind_by ?? 0) > 0) toast(`${res.data.behind_by} تغییر تازه روی گیت‌هاب هست`, 'info')
      else toast('سامانه به‌روز است', 'success')
    } catch {
      toast('بررسی نسخه ناموفق بود', 'error')
    } finally {
      setChecking(false)
    }
  }

  const createBackup = async (kind: 'database' | 'media') => {
    setBusy(kind)
    try {
      await api.post('/updates/backups/', { kind })
      toast(kind === 'database' ? 'بکاپ دیتابیس گرفته شد' : 'بکاپ فایل‌ها گرفته شد', 'success')
      await load()
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast(detail || 'گرفتن بکاپ ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  const download = async (row: BackupRow) => {
    setBusy(`download-${row.id}`)
    try {
      const res = await api.get(`/updates/backups/${row.id}/download/`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data as Blob)
      const link = document.createElement('a')
      link.href = url
      link.download = row.filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      toast('دانلود شروع شد', 'success')
    } catch {
      toast('دانلود ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  const sendToFtp = async (row: BackupRow) => {
    setBusy(`ftp-${row.id}`)
    try {
      await api.post(`/updates/backups/${row.id}/ftp/`)
      toast('فایل به سرور FTP فرستاده شد', 'success')
      await load()
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast(detail || 'ارسال به FTP ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  const removeBackup = async (row: BackupRow) => {
    const ok = await confirmAction({ message: `فایل «${row.filename}» حذف شود؟` })
    if (!ok) return
    setBusy(`delete-${row.id}`)
    try {
      await api.delete(`/updates/backups/${row.id}/delete/`)
      toast('فایل بکاپ حذف شد', 'success')
      await load()
    } catch {
      toast('حذف ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  // The file name has to be typed: a database restore replaces every row.
  const restore = async (row: BackupRow) => {
    const { ok, value } = await confirmWithNote({
      title: 'بازگردانی از بکاپ',
      tone: 'danger',
      confirmText: 'بازگردانی',
      message: row.kind === 'database'
        ? 'دیتابیس فعلی با این بکاپ جایگزین می‌شود و داده‌های امروز از دست می‌روند. برای تأیید، نام فایل را بنویسید.'
        : 'فایل‌های آپلودی این بکاپ روی فایل‌های فعلی نوشته می‌شوند. برای تأیید، نام فایل را بنویسید.',
      input: { label: 'نام فایل بکاپ', placeholder: row.filename },
    })
    if (!ok) return
    if (value.trim() !== row.filename) {
      toast('نام فایل درست نبود؛ بازگردانی انجام نشد', 'error')
      return
    }
    setBusy(`restore-${row.id}`)
    try {
      const res = await api.post(`/updates/backups/${row.id}/restore/`, { confirm: value.trim() })
      toast(res.data?.detail || 'بازگردانی انجام شد', 'success')
      await load()
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast(detail || 'بازگردانی ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  const saveSettings = async (extra: Record<string, unknown> = {}) => {
    if (!form) return
    setBusy('save')
    try {
      const payload: Record<string, unknown> = {
        repository: form.repository,
        track_branch: form.track_branch,
        ftp_host: form.ftp_host,
        ftp_port: form.ftp_port,
        ftp_username: form.ftp_username,
        ftp_directory: form.ftp_directory,
        ftp_use_tls: form.ftp_use_tls,
        schedule_enabled: form.schedule_enabled,
        schedule_weekday: form.schedule_weekday,
        schedule_time: form.schedule_time,
        ...extra,
      }
      if (ftpPassword) payload.ftp_password = ftpPassword
      if (githubToken) payload.github_token = githubToken
      const res = await api.put('/updates/settings/', payload)
      setForm(res.data.settings)
      setFtpPassword('')
      setGithubToken('')
      setOverview((prev) => (prev ? { ...prev, settings: res.data.settings } : prev))
      toast('تنظیمات ذخیره شد', 'success')
    } catch {
      toast('ذخیره تنظیمات ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  const testFtp = async () => {
    setBusy('test-ftp')
    try {
      const res = await api.post('/updates/ftp/test/')
      toast(res.data.detail, 'success')
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast(detail || 'اتصال برقرار نشد', 'error')
    } finally {
      setBusy(null)
    }
  }

  const requestUpdate = async () => {
    if (!form) return
    const when = nextWindow(form.schedule_weekday, form.schedule_time)
    const ok = await confirmAction({
      message: `آپدیت در ${WEEKDAYS[form.schedule_weekday]} ساعت ${form.schedule_time} اجرا شود؟ سامانه اول بکاپ می‌گیرد و اگر نسخهٔ تازه بالا نیاید، برمی‌گردد.`,
    })
    if (!ok) return
    setBusy('request')
    try {
      await api.post('/updates/requests/', { scheduled_for: when })
      await saveSettings({ schedule_enabled: true })
      toast('درخواست آپدیت ثبت شد', 'success')
      await load()
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast(detail || 'ثبت درخواست ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  // Runs the update in this moment: the host agent picks any queued request
  // whose time has come, so a time a few seconds from now is "right now".
  const updateNow = async () => {
    const ok = await confirmAction({
      message: 'نسخهٔ تازه همین حالا نصب شود؟ سامانه اول بکاپ می‌گیرد و اگر نسخهٔ تازه بالا نیاید، برمی‌گردد.',
    })
    if (!ok) return
    setBusy('update-now')
    try {
      await api.post('/updates/requests/', {
        scheduled_for: new Date(Date.now() + 5000).toISOString(),
        target_commit: checkResult?.commits[0]?.sha || '',
      })
      toast('درخواست آپدیت فوری ثبت شد. عامل سرور آن را اجرا می‌کند.', 'success')
      await load()
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast(detail || 'ثبت درخواست فوری ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  // One press: check GitHub, queue the update for this moment, then follow
  // the request until the host agent reports back.
  const updateInstantly = async () => {
    const ok = await confirmAction({
      message: 'نسخهٔ تازه همین حالا بررسی و نصب شود؟ سامانه اول بکاپ می‌گیرد و اگر نسخهٔ تازه بالا نیاید، برمی‌گردد.',
    })
    if (!ok) return
    setBusy('update-now')
    try {
      const res = await api.post('/updates/requests/now/')
      if (res.data?.check) setCheckResult(res.data.check)
      if (res.data?.already_up_to_date) {
        toast('سامانه به‌روز است؛ نسخهٔ تازه‌ای وجود ندارد', 'success')
        return
      }
      const requestId = res.data?.request?.id as number | undefined
      toast('درخواست آپدیت فوری ثبت شد؛ اجرا شروع می‌شود', 'info')
      await load()
      if (!requestId) return
      for (let i = 0; i < 20; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 3000))
        const overviewRes = await api.get('/updates/')
        setOverview(overviewRes.data)
        const row = (overviewRes.data.requests as UpdateRequestRow[]).find(
          (item) => item.id === requestId
        )
        if (row?.status === 'done') {
          toast('آپدیت نصب شد؛ صفحه چند لحظهٔ دیگر تازه می‌شود', 'success')
          break
        }
        if (row?.status === 'failed') {
          toast(row.message || 'آپدیت ناموفق بود', 'error')
          break
        }
        if (i === 19) {
          toast('درخواست ثبت شد ولی هنوز اجرا نشده. عامل آپدیت روی سرور فعال باشد.', 'info')
        }
      }
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast(detail || 'ثبت درخواست آپدیت فوری ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  const cancelRequest = async (row: UpdateRequestRow) => {
    setBusy(`cancel-${row.id}`)
    try {
      await api.post(`/updates/requests/${row.id}/cancel/`)
      toast('درخواست لغو شد', 'success')
      await load()
    } catch {
      toast('لغو ناموفق بود', 'error')
    } finally {
      setBusy(null)
    }
  }

  if (loading || !form) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    )
  }

  const behind = checkResult?.behind_by ?? 0

  return (
    <div className="space-y-6">
      {/* ── Version ─────────────────────────────────────────── */}
      <Surface padding="lg">
        <SurfaceHeader
          icon={RefreshCw}
          title="نسخهٔ سامانه"
          subtitle={<>نسخهٔ نصب‌شده: <span className="font-mono">{overview?.version || '—'}</span></>}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={RefreshCw} onClick={check} loading={checking}>
                بررسی نسخهٔ تازه
              </Button>
              <Button
                icon={ArrowDownToLine}
                onClick={() => void updateInstantly()}
                loading={busy === 'update-now'}
              >
                آپدیت در لحظه
              </Button>
            </div>
          }
        />
        {checkResult && !checkResult.error && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <StatusPill tone={behind > 0 ? 'warning' : 'success'} dot>
                {behind > 0 ? `${behind.toLocaleString('fa-IR')} تغییر تازه` : 'به‌روز'}
              </StatusPill>
              <span className="text-nx-muted dark:text-nx-mist">
                شاخهٔ {checkResult.local_version} روی شاخهٔ گیت‌هاب بررسی شد.
              </span>
            </div>
            {behind > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-nx-border px-3 py-2 dark:border-nx-navy-border">
                <span className="text-xs text-nx-navy dark:text-white">
                  نسخهٔ تازه روی گیت آماده است. می‌توانی همین حالا نصب کنی یا در بازهٔ آپدیت بگذاری.
                </span>
                <Button icon={ArrowDownToLine} onClick={updateNow} loading={busy === 'update-now'}>
                  آپدیت همین حالا
                </Button>
              </div>
            )}
            {checkResult.commits.length > 0 && (
              <ul className="space-y-2">
                {checkResult.commits.slice(0, 5).map((commit) => (
                  <li
                    key={commit.sha}
                    className="rounded-lg border border-nx-border px-3 py-2 text-xs dark:border-nx-navy-border"
                  >
                    <span className="me-2 font-mono text-nx-muted dark:text-nx-mist">{commit.sha}</span>
                    {commit.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Surface>

      {/* ── GitHub ──────────────────────────────────────────── */}
      <Surface padding="lg">
        <SurfaceHeader
          icon={RefreshCw}
          title="گیت‌هاب (نسخهٔ تازه)"
          subtitle="برای ریپازیتوری خصوصی، توکن با دسترسی خواندن بگذارید. بررسی نسخه روزی یک بار انجام می‌شود."
        />
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="ریپازیتوری" hint="owner/repo">
            <input
              className={inputClass}
              value={form.repository}
              onChange={(e) => setForm({ ...form, repository: e.target.value })}
              dir="ltr"
            />
          </Field>
          <Field label="شاخه">
            <input
              className={inputClass}
              value={form.track_branch}
              onChange={(e) => setForm({ ...form, track_branch: e.target.value })}
              dir="ltr"
            />
          </Field>
          <Field
            label="توکن گیت‌هاب"
            hint={form.github_token_set ? 'توکن ذخیره شده است. برای تغییر، توکن تازه را بنویسید.' : 'بدون توکن فقط برای ریپازیتوری عمومی کار می‌کند.'}
          >
            <input
              className={inputClass}
              type="password"
              value={githubToken}
              onChange={(e) => setGithubToken(e.target.value)}
              placeholder={form.github_token_set ? '••••••••' : ''}
              autoComplete="new-password"
              dir="ltr"
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button icon={CheckCircle2} onClick={() => saveSettings()} loading={busy === 'save'}>
            ذخیره تنظیمات گیت‌هاب
          </Button>
        </div>
      </Surface>

      {/* ── Backups ─────────────────────────────────────────── */}
      <Surface padding="lg">
        <SurfaceHeader
          icon={HardDriveDownload}
          title="بکاپ‌ها"
          subtitle="دیتابیس و فایل‌های آپلودی. فایل‌ها در سرور می‌مانند تا دانلود، فرستادن به FTP یا بازگردانی شوند."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={Database} onClick={() => createBackup('database')} loading={busy === 'database'}>
                بکاپ دیتابیس
              </Button>
              <Button variant="secondary" icon={UploadCloud} onClick={() => createBackup('media')} loading={busy === 'media'}>
                بکاپ فایل‌ها
              </Button>
            </div>
          }
        />
        {overview && overview.backups.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={HardDriveDownload}
              title="هنوز بکاپی گرفته نشده"
              description="قبل از هر آپدیت یک بکاپ دیتابیس بگیرید."
              action={<Button onClick={() => createBackup('database')}>گرفتن بکاپ دیتابیس</Button>}
            />
          </div>
        ) : (
          <ul className="mt-4 space-y-2">
            {overview?.backups.map((row) => (
              <li
                key={row.id}
                className="flex flex-col gap-3 rounded-lg border border-nx-border p-3 sm:flex-row sm:items-center sm:justify-between dark:border-nx-navy-border"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={row.kind === 'database' ? 'info' : 'neutral'}>
                      {row.kind === 'database' ? 'دیتابیس' : 'فایل‌ها'}
                    </StatusPill>
                    <span className="truncate font-mono text-xs text-nx-navy dark:text-white">{row.filename}</span>
                    {row.ftp_uploaded_at && <StatusPill tone="success" dot>روی FTP</StatusPill>}
                  </div>
                  <p className="text-[11px] text-nx-muted dark:text-nx-mist">
                    {formatBytes(row.size_bytes)} · {formatDate(row.created_at)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={ArrowDownToLine}
                    onClick={() => download(row)}
                    loading={busy === `download-${row.id}`}
                    title="دانلود"
                    aria-label={`دانلود ${row.filename}`}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={RotateCcw}
                    onClick={() => restore(row)}
                    loading={busy === `restore-${row.id}`}
                    title="بازگردانی این بکاپ"
                    aria-label={`بازگردانی ${row.filename}`}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={CloudUpload}
                    onClick={() => sendToFtp(row)}
                    disabled={!form.ftp_configured}
                    loading={busy === `ftp-${row.id}`}
                    title={form.ftp_configured ? 'ارسال به FTP' : 'اول سرور FTP را تنظیم کنید'}
                    aria-label={`ارسال ${row.filename} به FTP`}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    onClick={() => removeBackup(row)}
                    loading={busy === `delete-${row.id}`}
                    title="حذف"
                    aria-label={`حذف ${row.filename}`}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Surface>

      {/* ── FTP ─────────────────────────────────────────────── */}
      <Surface padding="lg">
        <SurfaceHeader
          icon={ServerCog}
          title="سرور FTP برای بکاپ"
          subtitle="بکاپ‌ها یک‌جا روی این سرور نگه داشته می‌شوند تا اگر سرور اصلی از دست رفت، در دسترس باشند."
        />
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="آدرس سرور" hint="مثال: backup.example.com">
            <input
              className={inputClass}
              value={form.ftp_host}
              onChange={(e) => setForm({ ...form, ftp_host: e.target.value })}
              placeholder="backup.example.com"
              dir="ltr"
            />
          </Field>
          <Field label="پورت">
            <input
              className={inputClass}
              type="number"
              value={form.ftp_port}
              onChange={(e) => setForm({ ...form, ftp_port: Number(e.target.value) || 21 })}
              dir="ltr"
            />
          </Field>
          <Field label="نام کاربری">
            <input
              className={inputClass}
              value={form.ftp_username}
              onChange={(e) => setForm({ ...form, ftp_username: e.target.value })}
              dir="ltr"
            />
          </Field>
          <Field
            label="رمز عبور"
            hint={form.ftp_password_set ? 'رمز ذخیره شده است. برای تغییر، رمز تازه را بنویسید.' : 'رمز عبور ذخیره نشده است.'}
          >
            <input
              className={inputClass}
              type="password"
              value={ftpPassword}
              onChange={(e) => setFtpPassword(e.target.value)}
              placeholder={form.ftp_password_set ? '••••••••' : ''}
              autoComplete="new-password"
              dir="ltr"
            />
          </Field>
          <Field label="پوشهٔ مقصد" hint="اگر نباشد ساخته می‌شود.">
            <input
              className={inputClass}
              value={form.ftp_directory}
              onChange={(e) => setForm({ ...form, ftp_directory: e.target.value })}
              dir="ltr"
            />
          </Field>
          <Field label="اتصال امن (FTPS)" hint="اگر سرور پشتیبانی می‌کند روشن بگذارید.">
            <div className="flex h-10 items-center">
              <Switch checked={form.ftp_use_tls} onCheckedChange={(checked) => setForm({ ...form, ftp_use_tls: checked })} />
            </div>
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button icon={CheckCircle2} onClick={() => saveSettings()} loading={busy === 'save'}>
            ذخیره تنظیمات FTP
          </Button>
          <Button variant="secondary" icon={ServerCog} onClick={testFtp} loading={busy === 'test-ftp'} disabled={!form.ftp_host}>
            تست اتصال
          </Button>
        </div>
      </Surface>

      {/* ── Window ──────────────────────────────────────────── */}
      <Surface padding="lg">
        <SurfaceHeader
          icon={CalendarClock}
          title="بازهٔ آپدیت"
          subtitle="سامانه یک بار در این بازه چک می‌کند، بکاپ می‌گیرد و نسخهٔ تازه را نصب می‌کند. اگر نسخهٔ تازه بالا نیاید، خودش برمی‌گردد."
        />
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="فعال">
            <div className="flex h-10 items-center">
              <Switch
                checked={form.schedule_enabled}
                onCheckedChange={(checked) => setForm({ ...form, schedule_enabled: checked })}
              />
            </div>
          </Field>
          <Field label="روز هفته">
            <Select
              value={String(form.schedule_weekday)}
              onChange={(e) => setForm({ ...form, schedule_weekday: Number(e.target.value) })}
              className="min-w-0"
            >
              {WEEKDAYS.map((day, index) => (
                <option key={day} value={index}>{day}</option>
              ))}
            </Select>
          </Field>
          <Field label="ساعت">
            <input
              className={inputClass}
              type="time"
              value={form.schedule_time}
              onChange={(e) => setForm({ ...form, schedule_time: e.target.value })}
              dir="ltr"
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button icon={CalendarClock} onClick={requestUpdate} loading={busy === 'request'}>
            درخواست آپدیت در این بازه
          </Button>
          <Button variant="secondary" onClick={() => saveSettings()} loading={busy === 'save'}>
            ذخیره بازه
          </Button>
        </div>

        {overview && overview.requests.length > 0 && (
          <ul className="mt-4 space-y-2">
            {overview.requests.map((row) => (
              <li
                key={row.id}
                className="flex flex-col gap-2 rounded-lg border border-nx-border p-3 sm:flex-row sm:items-center sm:justify-between dark:border-nx-navy-border"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={STATUS_TONE[row.status]} dot>{STATUS_LABEL[row.status]}</StatusPill>
                    <span className="text-xs text-nx-navy dark:text-white">{formatDate(row.scheduled_for)}</span>
                  </div>
                  {row.message && (
                    <p className="text-[11px] text-nx-muted dark:text-nx-mist">{row.message}</p>
                  )}
                </div>
                {(row.status === 'queued' || row.status === 'failed') && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => cancelRequest(row)}
                    loading={busy === `cancel-${row.id}`}
                  >
                    لغو
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Surface>
    </div>
  )
}
