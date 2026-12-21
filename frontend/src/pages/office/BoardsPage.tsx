import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  GripVertical,
  ImagePlus,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  Settings2,
  Square,
  Trash2,
  Users,
} from 'lucide-react'
import {
  boardsApi,
  type BoardCardDto,
  type BoardColumnDto,
  type BoardDetailDto,
  type BoardMetaDto,
  type BoardSummaryDto,
  type BoardTimeReportDto,
  type CardDetailDto,
  type BoardVisibility,
} from '../../api/boards'
import { useToast } from '../../components/Toast'
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import JalaliDateInput from '../../components/JalaliDateInput'
import { formatJalali } from '../../lib/jalali'
import { apiErrorMessage } from '../../lib/apiError'
import {
  Button,
  Dialog,
  EmptyState,
  Field,
  FilterTabs,
  PageHeader,
  Select,
  Skeleton,
  StatusPill,
  Surface,
  inputClass,
} from '../../components/ui'

const PRIORITY_TONE: Record<string, 'neutral' | 'info' | 'warning' | 'danger'> = {
  low: 'neutral',
  normal: 'info',
  high: 'warning',
  urgent: 'danger',
}
const PRIORITY_LABEL: Record<string, string> = {
  low: 'کم',
  normal: 'عادی',
  high: 'زیاد',
  urgent: 'فوری',
}

function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  if (total === 0) return '۰ دقیقه'
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} دقیقه`
  if (m === 0) return `${h} ساعت`
  return `${h} ساعت و ${m} دقیقه`
}

function dueParts(value: string | null): { date: string; time: string } {
  if (!value) return { date: '', time: '17:00' }
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return { date: '', time: '17:00' }
  return {
    date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
  }
}

const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const COVER_MAX_BYTES = 5 * 1024 * 1024

const BOARD_TINTS = [
  'from-sky-200/70 to-cyan-100/60 dark:from-sky-900/60 dark:to-nx-navy',
  'from-violet-200/70 to-fuchsia-100/60 dark:from-violet-900/60 dark:to-nx-navy',
  'from-amber-200/70 to-orange-100/60 dark:from-amber-900/60 dark:to-nx-navy',
  'from-emerald-200/70 to-teal-100/60 dark:from-emerald-900/60 dark:to-nx-navy',
  'from-rose-200/70 to-pink-100/60 dark:from-rose-900/60 dark:to-nx-navy',
]

const VIEW_TABS = [
  { value: 'board', label: 'برد' },
  { value: 'mine', label: 'کارهای من' },
  { value: 'report', label: 'گزارش زمان' },
]

/* ────────────────────────────────────────────────────────────────────────── */
/* Board create / edit                                                        */
/* ────────────────────────────────────────────────────────────────────────── */

function BoardFormDialog({
  open,
  onOpenChange,
  meta,
  board,
  onSaved,
  onDeleted,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  meta: BoardMetaDto | null
  board: BoardSummaryDto | null
  onSaved: (board: BoardDetailDto) => void
  onDeleted: (id: number) => void
}) {
  const { toast } = useToast()
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [errors, setErrors] = useState<{ name?: string; division?: string; team?: string }>({})
  const [attempt, setAttempt] = useState(0)
  const [coverUrl, setCoverUrl] = useState('')
  const [coverBusy, setCoverBusy] = useState(false)
  const [coverError, setCoverError] = useState('')
  const [coverAttempt, setCoverAttempt] = useState(0)
  const coverInput = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState({
    name: '',
    description: '',
    visibility: 'team' as BoardVisibility,
    division_id: '',
    team_id: '',
    reminder_enabled: true,
    reminder_hours_before: '24',
    remind_overdue: true,
  })

  useEffect(() => {
    if (!open) return
    setErrors({})
    setCoverUrl(board?.cover_image || '')
    setForm({
      name: board?.name || '',
      description: board?.description || '',
      visibility: board?.visibility || 'team',
      division_id: board?.division ? String(board.division) : '',
      team_id: board?.team ? String(board.team) : '',
      reminder_enabled: board?.reminder_enabled ?? true,
      reminder_hours_before: String(board?.reminder_hours_before ?? 24),
      remind_overdue: board?.remind_overdue ?? true,
    })
  }, [open, board])

  const uploadCover = async (file: File) => {
    if (!board) return
    if (!COVER_TYPES.includes(file.type)) {
      setCoverError('فرمت تصویر مجاز نیست؛ فقط JPG، PNG، WEBP یا GIF انتخاب کنید.')
      setCoverAttempt((n) => n + 1)
      toast('فرمت تصویر مجاز نیست؛ فقط JPG، PNG، WEBP یا GIF انتخاب کنید', 'error')
      return
    }
    if (file.size > COVER_MAX_BYTES) {
      setCoverError('حجم تصویر باید کمتر از ۵ مگابایت باشد.')
      setCoverAttempt((n) => n + 1)
      toast('حجم تصویر باید کمتر از ۵ مگابایت باشد', 'error')
      return
    }
    setCoverError('')
    setCoverBusy(true)
    try {
      const res = await boardsApi.uploadCover(board.id, file)
      setCoverUrl(res.data.data.cover_image)
      onSaved(res.data.data)
      toast('تصویر برد ذخیره شد', 'success')
    } catch (err) {
      toast(apiErrorMessage(err, 'بارگذاری تصویر انجام نشد'), 'error')
    } finally {
      setCoverBusy(false)
    }
  }

  const removeCover = async () => {
    if (!board) return
    setCoverBusy(true)
    try {
      const res = await boardsApi.clearCover(board.id)
      setCoverUrl('')
      onSaved(res.data.data)
      toast('تصویر برد حذف شد', 'success')
    } catch (err) {
      toast(apiErrorMessage(err, 'حذف تصویر انجام نشد'), 'error')
    } finally {
      setCoverBusy(false)
    }
  }

  const teams = useMemo(
    () =>
      (meta?.teams || []).filter(
        (team) => !form.division_id || String(team.division) === form.division_id,
      ),
    [meta, form.division_id],
  )

  const remove = async () => {
    if (!board) return
    if (
      !(await confirmAction({
        title: 'حذف برد',
        message: `برد «${board.name}» حذف شود؟ ستون‌ها و کارت‌های آن از فهرست بردها کنار می‌روند.`,
        confirmText: 'حذف برد',
      }))
    ) {
      return
    }
    setDeleting(true)
    try {
      await boardsApi.close(board.id)
      toast('برد حذف شد', 'success')
      onOpenChange(false)
      onDeleted(board.id)
    } catch (err) {
      toast(apiErrorMessage(err, 'حذف برد انجام نشد'), 'error')
    } finally {
      setDeleting(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const next: { name?: string; division?: string; team?: string } = {}
    if (!form.name.trim()) next.name = 'نام برد را وارد کنید.'
    if (form.visibility === 'division' && !form.division_id) next.division = 'واحد را انتخاب کنید.'
    if (form.visibility === 'team' && !form.team_id) next.team = 'تیم را انتخاب کنید.'
    setErrors(next)
    setAttempt((value) => value + 1)
    const first = next.name || next.division || next.team
    if (first) {
      toast(first, 'error')
      return
    }
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      visibility: form.visibility,
      division_id: form.division_id ? Number(form.division_id) : null,
      team_id: form.team_id ? Number(form.team_id) : null,
      reminder_enabled: form.reminder_enabled,
      reminder_hours_before: Number(form.reminder_hours_before) || 24,
      remind_overdue: form.remind_overdue,
    }
    setSaving(true)
    try {
      const res = board
        ? await boardsApi.update(board.id, payload)
        : await boardsApi.create(payload)
      toast(res.data.message || 'برد ذخیره شد', 'success')
      onSaved(res.data.data)
      onOpenChange(false)
    } catch (err) {
      toast(apiErrorMessage(err, 'ذخیره برد انجام نشد'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={board ? 'تنظیمات برد' : 'برد جدید'}
      size="md"
      footer={
        <>
          {board?.can_manage && (
            <Button
              variant="danger"
              size="sm"
              icon={Trash2}
              className="me-auto"
              loading={deleting}
              onClick={remove}
            >
              حذف برد
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          <Button type="submit" form="board-form" size="sm" loading={saving}>
            ذخیره
          </Button>
        </>
      }
    >
      <form id="board-form" onSubmit={submit} className="space-y-3">
        <Field label="نام برد" required error={errors.name} shakeKey={attempt}>
          <input
            value={form.name}
            onChange={(e) => {
              setForm({ ...form, name: e.target.value })
              setErrors((current) => ({ ...current, name: undefined }))
            }}
            className={inputClass}
            placeholder="مثلاً وظایف تیم اداری"
          />
        </Field>
        <Field label="توضیحات">
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className={inputClass}
          />
        </Field>
        {board && (
          <Field label="تصویر برد" error={coverError} shakeKey={coverAttempt} hint="این تصویر روی کارت برد در فهرست بردها دیده می‌شود.">
            <div className="flex flex-wrap items-center gap-3">
              {coverUrl ? (
                <img
                  src={coverUrl}
                  alt=""
                  className="h-16 w-24 rounded-lg border border-nx-border object-cover dark:border-nx-navy-border"
                />
              ) : (
                <div className="flex h-16 w-24 items-center justify-center rounded-lg border border-dashed border-nx-border text-nx-muted dark:text-nx-mist dark:border-nx-navy-border">
                  <ImagePlus className="h-5 w-5" />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={coverInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void uploadCover(file)
                    e.target.value = ''
                  }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  icon={ImagePlus}
                  loading={coverBusy}
                  onClick={() => coverInput.current?.click()}
                >
                  انتخاب تصویر
                </Button>
                {coverUrl && (
                  <Button variant="ghost" size="sm" icon={Trash2} onClick={removeCover}>
                    حذف تصویر
                  </Button>
                )}
              </div>
            </div>
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="دامنهٔ دسترسی">
            <Select
              value={form.visibility}
              onChange={(e) => setForm({ ...form, visibility: e.target.value as BoardVisibility })}
            >
              {(meta?.visibilities || []).map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="واحد" error={errors.division} shakeKey={attempt}>
            <Select
              value={form.division_id}
              onChange={(e) => {
                setForm({ ...form, division_id: e.target.value, team_id: '' })
                setErrors((current) => ({ ...current, division: undefined }))
              }}
            >
              <option value="">بدون واحد</option>
              {(meta?.divisions || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
          {form.visibility === 'team' && (
            <Field label="تیم" error={errors.team} shakeKey={attempt}>
              <Select
                value={form.team_id}
                onChange={(e) => {
                  setForm({ ...form, team_id: e.target.value })
                  setErrors((current) => ({ ...current, team: undefined }))
                }}
              >
                <option value="">انتخاب تیم…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="یادآوری چند ساعت قبل از سررسید">
            <Select
              value={form.reminder_hours_before}
              onChange={(e) => setForm({ ...form, reminder_hours_before: e.target.value })}
            >
              {['2', '6', '12', '24', '48', '72'].map((h) => (
                <option key={h} value={h}>
                  {h} ساعت
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="space-y-2 rounded-xl bg-nx-cream/60 p-3 text-xs text-nx-muted dark:bg-nx-navy-elevated dark:text-nx-mist">
          <p className="font-semibold text-nx-navy dark:text-white">کانال‌های یادآوری</p>
          <p>اعلان داخلی، ایمیل و پیام‌رسان داخلی برای مسئول کار ارسال می‌شود.</p>
          <label className="flex items-center justify-between gap-2">
            یادآوری فعال باشد
            <Button
              size="sm"
              variant={form.reminder_enabled ? 'primary' : 'secondary'}
              onClick={() => setForm({ ...form, reminder_enabled: !form.reminder_enabled })}
            >
              {form.reminder_enabled ? 'روشن' : 'خاموش'}
            </Button>
          </label>
          <label className="flex items-center justify-between gap-2">
            یادآوری کارهای عقب‌افتاده
            <Button
              size="sm"
              variant={form.remind_overdue ? 'primary' : 'secondary'}
              onClick={() => setForm({ ...form, remind_overdue: !form.remind_overdue })}
            >
              {form.remind_overdue ? 'روشن' : 'خاموش'}
            </Button>
          </label>
        </div>
      </form>
    </Dialog>
  )
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Members                                                                    */
/* ────────────────────────────────────────────────────────────────────────── */

function MembersDialog({
  open,
  onOpenChange,
  board,
  meta,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  board: BoardDetailDto | null
  meta: BoardMetaDto | null
  onSaved: (board: BoardDetailDto) => void
}) {
  const { toast } = useToast()
  const [userId, setUserId] = useState('')
  const [role, setRole] = useState('member')
  const [busy, setBusy] = useState(false)

  const add = async () => {
    if (!board || !userId) return
    setBusy(true)
    try {
      const res = await boardsApi.addMember(board.id, { user_id: Number(userId), role })
      onSaved(res.data.data)
      setUserId('')
      toast('عضو اضافه شد', 'success')
    } catch (err) {
      toast(apiErrorMessage(err, 'افزودن عضو انجام نشد'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: number) => {
    if (!board) return
    try {
      const res = await boardsApi.removeMember(board.id, id)
      onSaved(res.data.data)
      toast('عضو حذف شد', 'success')
    } catch (err) {
      toast(apiErrorMessage(err, 'حذف عضو انجام نشد'), 'error')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="اعضای برد" size="md">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="کاربر" className="min-w-[12rem] flex-1">
            <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">انتخاب کاربر…</option>
              {(meta?.users || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                  {u.team_name ? ` — ${u.team_name}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="نقش" className="w-32 shrink-0">
            <Select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="member">عضو</option>
              <option value="manager">مدیر برد</option>
            </Select>
          </Field>
          <Button size="sm" icon={Plus} loading={busy} onClick={add}>
            افزودن
          </Button>
        </div>
        <ul className="divide-y divide-nx-border dark:divide-nx-navy-border">
          {(board?.members || []).map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0 truncate text-nx-navy dark:text-white">{m.user_name}</span>
              <span className="flex items-center gap-2">
                <StatusPill tone={m.role === 'manager' ? 'info' : 'neutral'}>
                  {m.role_display}
                </StatusPill>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  className="text-nx-danger-600"
                  onClick={() => remove(m.user)}
                >
                  حذف
                </Button>
              </span>
            </li>
          ))}
          {board && board.members.length === 0 && (
            <li className="py-3 text-xs text-nx-muted dark:text-nx-mist">هنوز عضوی اضافه نشده است.</li>
          )}
        </ul>
      </div>
    </Dialog>
  )
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Column create / rename                                                     */
/* ────────────────────────────────────────────────────────────────────────── */

function ColumnDialog({
  open,
  onOpenChange,
  board,
  column,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  board: BoardDetailDto | null
  column: BoardColumnDto | null
  onSaved: (board: BoardDetailDto) => void
}) {
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { busy, runOnce } = useActionLock()

  useEffect(() => {
    if (!open) return
    setName(column?.name || '')
    setNameError('')
  }, [open, column])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!board) return
    setAttempt((value) => value + 1)
    if (!name.trim()) {
      setNameError('نام ستون را وارد کنید.')
      toast('نام ستون را وارد کنید', 'error')
      return
    }
    setNameError('')
    setSaving(true)
    try {
      const res = column
        ? await boardsApi.updateColumn(board.id, column.id, { name: name.trim() })
        : await boardsApi.addColumn(board.id, { name: name.trim() })
      onSaved(res.data.data)
      toast(res.data.message || 'ستون ذخیره شد', 'success')
      onOpenChange(false)
    } catch (err) {
      toast(apiErrorMessage(err, 'ذخیره ستون انجام نشد'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const cardCount = column?.cards.length ?? 0
  const hasCards = cardCount > 0

  const remove = () =>
    runOnce(async () => {
      if (!board || !column || hasCards) return
      if (
        !(await confirmAction({
          title: 'حذف ستون',
          message: `ستون «${column.name}» حذف شود؟ ستون‌هایی که کارت دارند حذف نمی‌شوند.`,
          confirmText: 'حذف ستون',
        }))
      ) {
        return
      }
      setDeleting(true)
      try {
        const res = await boardsApi.deleteColumn(board.id, column.id)
        onSaved(res.data.data)
        toast(res.data.message || 'ستون حذف شد', 'success')
        onOpenChange(false)
      } catch (err) {
        toast(apiErrorMessage(err, 'حذف ستون انجام نشد'), 'error')
      } finally {
        setDeleting(false)
      }
    })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={column ? 'تغییر نام ستون' : 'ستون جدید'}
      size="sm"
      footer={
        <>
          {column && (
            <Button
              variant="danger"
              size="sm"
              icon={Trash2}
              className="me-auto"
              loading={deleting}
              disabled={busy || hasCards}
              title={hasCards ? 'این ستون کارت دارد و حذف نمی‌شود' : undefined}
              onClick={remove}
            >
              حذف ستون
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          <Button type="submit" form="column-form" size="sm" loading={saving}>
            ذخیره
          </Button>
        </>
      }
    >
      <form id="column-form" onSubmit={submit} className="space-y-3">
        <Field label="نام ستون" required error={nameError} shakeKey={attempt}>
          <input
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setNameError('')
            }}
            className={inputClass}
            placeholder="مثلاً در حال بررسی"
          />
        </Field>
        {hasCards && (
          <p className="text-[11px] text-nx-muted dark:text-nx-mist">
            این ستون {cardCount} کارت دارد. برای حذف ستون، اول کارت‌ها را به ستون دیگری ببرید.
          </p>
        )}
      </form>
    </Dialog>
  )
}

/* ────────────────────────────────────────────────────────────────────────── */
/* New card                                                                   */
/* ────────────────────────────────────────────────────────────────────────── */

function NewCardDialog({
  open,
  onOpenChange,
  board,
  meta,
  columnId,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  board: BoardDetailDto | null
  meta: BoardMetaDto | null
  columnId: number | null
  onCreated: (card: CardDetailDto) => void
}) {
  const { toast } = useToast()
  const [saving, setSaving] = useState(false)
  const [titleError, setTitleError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState({
    title: '',
    description: '',
    column_id: '',
    assignee_id: '',
    priority: 'normal',
    due_date: '',
    due_time: '17:00',
    time_estimate_minutes: '',
  })

  useEffect(() => {
    if (!open) return
    setTitleError('')
    setForm({
      title: '',
      description: '',
      column_id: columnId ? String(columnId) : board?.columns[0] ? String(board.columns[0].id) : '',
      assignee_id: '',
      priority: 'normal',
      due_date: '',
      due_time: '17:00',
      time_estimate_minutes: '',
    })
  }, [open, columnId, board])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!board) return
    setAttempt((value) => value + 1)
    if (!form.title.trim()) {
      setTitleError('عنوان کارت را وارد کنید.')
      toast('عنوان کارت را وارد کنید', 'error')
      return
    }
    setTitleError('')
    setSaving(true)
    try {
      const res = await boardsApi.createCard(board.id, {
        title: form.title.trim(),
        description: form.description.trim(),
        column_id: form.column_id ? Number(form.column_id) : undefined,
        assignee_id: form.assignee_id ? Number(form.assignee_id) : null,
        priority: form.priority,
        due_at: form.due_date ? `${form.due_date}T${form.due_time || '17:00'}:00` : null,
        due_at_jalali: form.due_date ? formatJalali(form.due_date) : '',
        time_estimate_minutes: form.time_estimate_minutes
          ? Number(form.time_estimate_minutes)
          : null,
      })
      toast('کارت ساخته شد', 'success')
      onCreated(res.data.data)
      onOpenChange(false)
    } catch (err) {
      toast(apiErrorMessage(err, 'ساخت کارت انجام نشد'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="کار جدید"
      size="md"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          <Button type="submit" form="new-card-form" size="sm" loading={saving}>
            ساخت کارت
          </Button>
        </>
      }
    >
      <form id="new-card-form" onSubmit={submit} className="space-y-3">
        <Field label="عنوان" required error={titleError} shakeKey={attempt}>
          <input
            autoFocus
            value={form.title}
            onChange={(e) => {
              setForm({ ...form, title: e.target.value })
              setTitleError('')
            }}
            className={inputClass}
          />
        </Field>
        <Field label="توضیحات">
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className={inputClass}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ستون">
            <Select
              value={form.column_id}
              onChange={(e) => setForm({ ...form, column_id: e.target.value })}
            >
              {(board?.columns || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="مسئول">
            <Select
              value={form.assignee_id}
              onChange={(e) => setForm({ ...form, assignee_id: e.target.value })}
            >
              <option value="">بدون مسئول</option>
              {(meta?.users || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="اولویت">
            <Select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              {(meta?.priorities || []).map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="برآورد زمان (دقیقه)">
            <input
              type="number"
              min={0}
              value={form.time_estimate_minutes}
              onChange={(e) => setForm({ ...form, time_estimate_minutes: e.target.value })}
              className={inputClass}
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <JalaliDateInput
            label="سررسید"
            value={form.due_date}
            onChange={(iso) => setForm({ ...form, due_date: iso })}
          />
          <Field label="ساعت سررسید">
            <input
              type="time"
              value={form.due_time}
              onChange={(e) => setForm({ ...form, due_time: e.target.value })}
              className={inputClass}
            />
          </Field>
        </div>
      </form>
    </Dialog>
  )
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Card detail                                                                */
/* ────────────────────────────────────────────────────────────────────────── */

function CardDialog({
  cardId,
  open,
  onOpenChange,
  board,
  meta,
  onChanged,
}: {
  cardId: number | null
  open: boolean
  onOpenChange: (open: boolean) => void
  board: BoardDetailDto | null
  meta: BoardMetaDto | null
  onChanged: () => void
}) {
  const { toast } = useToast()
  const [card, setCard] = useState<CardDetailDto | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [comment, setComment] = useState('')
  const [manual, setManual] = useState({ minutes: '30', note: '' })
  const [manualError, setManualError] = useState('')
  const [manualAttempt, setManualAttempt] = useState(0)
  const [tick, setTick] = useState(Date.now())
  const [titleError, setTitleError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'normal',
    assignee_id: '',
    due_date: '',
    due_time: '17:00',
    estimate: '',
    column_id: '',
  })

  const fill = useCallback((data: CardDetailDto) => {
    setCard(data)
    const due = dueParts(data.due_at)
    setForm({
      title: data.title,
      description: data.description,
      priority: data.priority,
      assignee_id: data.assignee ? String(data.assignee) : '',
      due_date: due.date,
      due_time: due.time,
      estimate: data.time_estimate_minutes ? String(data.time_estimate_minutes) : '',
      column_id: String(data.column),
    })
  }, [])

  const load = useCallback(async () => {
    if (!cardId) return
    setLoading(true)
    try {
      const res = await boardsApi.getCard(cardId)
      fill(res.data.data)
    } catch (err) {
      toast(apiErrorMessage(err, 'کارت بارگذاری نشد'), 'error')
      onOpenChange(false)
    } finally {
      setLoading(false)
    }
  }, [cardId, fill, toast, onOpenChange])

  useEffect(() => {
    if (!open || !cardId) {
      setCard(null)
      return
    }
    let cancelled = false
    setLoading(true)
    boardsApi
      .getCard(cardId)
      .then((res) => {
        if (!cancelled) fill(res.data.data)
      })
      .catch((err) => {
        if (cancelled) return
        toast(apiErrorMessage(err, 'کارت بارگذاری نشد'), 'error')
        onOpenChange(false)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cardId])

  useEffect(() => {
    if (!card?.running_entry_id) return
    const timer = window.setInterval(() => setTick(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [card?.running_entry_id])

  const save = async () => {
    if (!card) return
    setAttempt((value) => value + 1)
    if (!form.title.trim()) {
      setTitleError('عنوان کارت را وارد کنید.')
      toast('عنوان کارت را وارد کنید', 'error')
      return
    }
    setTitleError('')
    setSaving(true)
    try {
      const res = await boardsApi.updateCard(card.id, {
        title: form.title.trim(),
        description: form.description.trim(),
        priority: form.priority,
        assignee_id: form.assignee_id ? Number(form.assignee_id) : null,
        due_at: form.due_date ? `${form.due_date}T${form.due_time || '17:00'}:00` : null,
        due_at_jalali: form.due_date ? formatJalali(form.due_date) : '',
        time_estimate_minutes: form.estimate ? Number(form.estimate) : null,
      })
      if (form.column_id && Number(form.column_id) !== card.column) {
        await boardsApi.moveCard(card.id, { column_id: Number(form.column_id), position: 999 })
      }
      fill(res.data.data)
      toast('کارت ذخیره شد', 'success')
      onChanged()
    } catch (err) {
      toast(apiErrorMessage(err, 'ذخیره کارت انجام نشد'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const archive = async () => {
    if (!card) return
    if (
      !(await confirmAction({
        title: 'بایگانی کارت',
        message: 'این کارت بایگانی شود؟',
        confirmText: 'بایگانی',
      }))
    ) {
      return
    }
    try {
      await boardsApi.deleteCard(card.id)
      toast('کارت بایگانی شد', 'success')
      onOpenChange(false)
      onChanged()
    } catch (err) {
      toast(apiErrorMessage(err, 'بایگانی کارت انجام نشد'), 'error')
    }
  }

  const addComment = async () => {
    if (!card || !comment.trim()) return
    try {
      const res = await boardsApi.addComment(card.id, comment.trim())
      setCard(res.data.data)
      setComment('')
      onChanged()
    } catch (err) {
      toast(apiErrorMessage(err, 'ثبت نظر انجام نشد'), 'error')
    }
  }

  const start = async () => {
    if (!card) return
    try {
      const res = await boardsApi.startTimer(card.id)
      setCard(res.data.data)
      toast('تایمر شروع شد', 'success')
    } catch (err) {
      toast(apiErrorMessage(err, 'شروع تایمر انجام نشد'), 'error')
    }
  }

  const stop = async () => {
    if (!card) return
    try {
      const res = await boardsApi.stopTimer(card.id)
      setCard(res.data.data)
      toast('تایمر متوقف شد', 'success')
      onChanged()
    } catch (err) {
      toast(apiErrorMessage(err, 'توقف تایمر انجام نشد'), 'error')
    }
  }

  const logTime = async () => {
    if (!card) return
    const minutes = Number(manual.minutes)
    if (!minutes || minutes <= 0) {
      setManualError('مدت زمان را به دقیقه وارد کنید.')
      setManualAttempt((n) => n + 1)
      toast('مدت زمان را به دقیقه وارد کنید', 'error')
      return
    }
    setManualError('')
    try {
      const res = await boardsApi.logTime(card.id, { minutes, note: manual.note.trim() })
      setCard(res.data.data)
      setManual({ minutes: '30', note: '' })
      toast('زمان ثبت شد', 'success')
      onChanged()
    } catch (err) {
      toast(apiErrorMessage(err, 'ثبت زمان انجام نشد'), 'error')
    }
  }

  const removeTime = async (entryId: number) => {
    try {
      await boardsApi.deleteTime(entryId)
      await load()
      onChanged()
    } catch (err) {
      toast(apiErrorMessage(err, 'حذف ثبت زمان انجام نشد'), 'error')
    }
  }

  const runningMinutes = card?.running_started_at
    ? Math.max(0, Math.floor((tick - new Date(card.running_started_at).getTime()) / 60000))
    : 0

  const events = card?.events || []

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={card ? card.title : 'کارت'}
      size="lg"
      footer={
        <>
          {card?.can_manage && (
            <Button variant="danger" size="sm" icon={Trash2} onClick={archive} className="me-auto">
              بایگانی
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
            بستن
          </Button>
          {card?.can_edit && (
            <Button size="sm" loading={saving} onClick={save}>
              ذخیره
            </Button>
          )}
        </>
      }
    >
      {loading || !card ? (
        <div className="space-y-2">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-9 w-2/3" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={PRIORITY_TONE[card.priority] || 'neutral'}>
              {PRIORITY_LABEL[card.priority] || card.priority_display}
            </StatusPill>
            {card.is_overdue && (
              <StatusPill tone="danger" dot>
                عقب‌افتاده
              </StatusPill>
            )}
            {card.is_done && (
              <StatusPill tone="success" dot>
                انجام‌شده
              </StatusPill>
            )}
            {card.due_at_jalali && (
              <StatusPill tone="info">
                <CalendarDays className="h-3 w-3" /> {card.due_at_jalali}
              </StatusPill>
            )}
            <span className="text-[11px] text-nx-muted dark:text-nx-mist">سازنده: {card.created_by_name}</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="عنوان" required error={titleError} shakeKey={attempt}>
              <input
                value={form.title}
                disabled={!card.can_edit}
                onChange={(e) => {
                  setForm({ ...form, title: e.target.value })
                  setTitleError('')
                }}
                className={inputClass}
              />
            </Field>
            <Field label="ستون">
              <Select
                value={form.column_id}
                disabled={!card.can_edit || !board || board.id !== card.board}
                onChange={(e) => setForm({ ...form, column_id: e.target.value })}
              >
                {(board && board.id === card.board ? board.columns : []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="مسئول">
              <Select
                value={form.assignee_id}
                disabled={!card.can_edit}
                onChange={(e) => setForm({ ...form, assignee_id: e.target.value })}
              >
                <option value="">بدون مسئول</option>
                {(meta?.users || []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="اولویت">
              <Select
                value={form.priority}
                disabled={!card.can_edit}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                {(meta?.priorities || []).map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-2 sm:col-span-2">
              <JalaliDateInput
                label="سررسید"
                value={form.due_date}
                onChange={(iso) => setForm({ ...form, due_date: iso })}
              />
              <Field label="ساعت سررسید">
                <input
                  type="time"
                  value={form.due_time}
                  disabled={!card.can_edit}
                  onChange={(e) => setForm({ ...form, due_time: e.target.value })}
                  className={inputClass}
                />
              </Field>
            </div>
            <Field label="برآورد زمان (دقیقه)">
              <input
                type="number"
                min={0}
                value={form.estimate}
                disabled={!card.can_edit}
                onChange={(e) => setForm({ ...form, estimate: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="توضیحات">
            <textarea
              rows={3}
              value={form.description}
              disabled={!card.can_edit}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputClass}
            />
          </Field>

          {/* Time tracking */}
          <Surface padding="sm" className="space-y-3 bg-nx-cream/40 dark:bg-nx-navy-elevated">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-nx-navy dark:text-white">
                  <Clock className="h-4 w-4 text-nx-blue" /> ترکینگ زمان
                </p>
                <p className="mt-1 text-[11px] text-nx-muted dark:text-nx-mist">
                  مجموع ثبت‌شده: {formatMinutes(card.time_spent_minutes)}
                  {card.time_estimate_minutes
                    ? ` — برآورد: ${formatMinutes(card.time_estimate_minutes)}`
                    : ''}
                </p>
              </div>
              {card.running_entry_id ? (
                <div className="flex items-center gap-2">
                  <StatusPill tone="warning" dot>
                    در حال انجام — {formatMinutes(runningMinutes)}
                  </StatusPill>
                  <Button size="sm" variant="danger" icon={Square} onClick={stop}>
                    توقف
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="secondary" icon={Play} onClick={start}>
                  شروع تایمر
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <Field label="ثبت دستی (دقیقه)" error={manualError} shakeKey={manualAttempt} className="w-32 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={manual.minutes}
                  onChange={(e) => { setManual({ ...manual, minutes: e.target.value }); setManualError('') }}
                  className={inputClass}
                />
              </Field>
              <Field label="توضیح" className="min-w-[10rem] flex-1">
                <input
                  value={manual.note}
                  onChange={(e) => setManual({ ...manual, note: e.target.value })}
                  className={inputClass}
                  placeholder="اختیاری"
                />
              </Field>
              <Button size="sm" variant="secondary" onClick={logTime}>
                ثبت زمان
              </Button>
            </div>

            {card.time_entries.length > 0 && (
              <ul className="divide-y divide-nx-border text-[11px] dark:divide-nx-navy-border">
                {card.time_entries.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate text-nx-navy dark:text-white">
                      {entry.user_name} — {formatMinutes(entry.minutes)}
                      {entry.is_running ? ' (در حال انجام)' : ''}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </span>
                    <span className="flex items-center gap-2 text-nx-muted dark:text-nx-mist">
                      <span>{formatJalali(entry.started_at.slice(0, 10))}</span>
                      {(entry.is_mine || card.can_manage) && (
                        <button
                          type="button"
                          onClick={() => removeTime(entry.id)}
                          className="text-nx-danger-600 hover:underline"
                          aria-label="حذف ثبت زمان"
                        >
                          حذف
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Surface>

          {/* Comments */}
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-bold text-nx-navy dark:text-white">
              <MessageSquare className="h-4 w-4 text-nx-blue" /> نظرها ({card.comments.length})
            </p>
            <ul className="space-y-1.5">
              {card.comments.map((c) => (
                <li
                  key={c.id}
                  className="rounded-lg bg-white/70 px-3 py-2 text-xs dark:bg-nx-navy-elevated"
                >
                  <span className="font-semibold text-nx-navy dark:text-white">{c.author_name}</span>
                  <span className="mx-1 text-nx-muted dark:text-nx-mist">·</span>
                  <span className="text-nx-muted dark:text-nx-mist">{c.body}</span>
                </li>
              ))}
              {card.comments.length === 0 && (
                <li className="text-[11px] text-nx-muted dark:text-nx-mist">هنوز نظری ثبت نشده است.</li>
              )}
            </ul>
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className={inputClass}
                placeholder="نظر خود را بنویسید…"
              />
              <Button size="sm" variant="secondary" onClick={addComment}>
                ثبت
              </Button>
            </div>
          </div>

          {events.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-bold text-nx-navy dark:text-white">تاریخچه</p>
              <ul className="space-y-1 text-[11px] text-nx-muted dark:text-nx-mist">
                {events.map((ev) => (
                  <li key={ev.id}>
                    {ev.actor_name} — {ev.action}
                    {ev.note ? ` · ${ev.note}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Page                                                                       */
/* ────────────────────────────────────────────────────────────────────────── */

export default function BoardsPage() {
  const { toast } = useToast()
  const [meta, setMeta] = useState<BoardMetaDto | null>(null)
  const [boards, setBoards] = useState<BoardSummaryDto[]>([])
  const [boardId, setBoardId] = useState<number | null>(null)
  const [board, setBoard] = useState<BoardDetailDto | null>(null)
  const [view, setView] = useState<'board' | 'mine' | 'report'>('board')
  const [loading, setLoading] = useState(true)
  const [loadingBoard, setLoadingBoard] = useState(false)
  const [openCardId, setOpenCardId] = useState<number | null>(null)
  const [newCardColumn, setNewCardColumn] = useState<number | null>(null)
  const [showNewCard, setShowNewCard] = useState(false)
  const [showBoardForm, setShowBoardForm] = useState(false)
  const [editingBoard, setEditingBoard] = useState<BoardSummaryDto | null>(null)
  const [showMembers, setShowMembers] = useState(false)
  const [myTasks, setMyTasks] = useState<BoardCardDto[]>([])
  const [report, setReport] = useState<BoardTimeReportDto | null>(null)
  const [columnDialog, setColumnDialog] = useState<{ open: boolean; column: BoardColumnDto | null }>({
    open: false,
    column: null,
  })
  const dragged = useRef<number | null>(null)
  const draggedColumn = useRef<number | null>(null)

  const loadBoards = useCallback(async () => {
    try {
      const res = await boardsApi.list()
      const rows = res.data.data || []
      setBoards(rows)
      // Start on the board grid; keep an open board only if it still exists.
      setBoardId((current) => (current && rows.some((row) => row.id === current) ? current : null))
    } catch (err) {
      toast(apiErrorMessage(err, 'دریافت بردها انجام نشد'), 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  const loadBoard = useCallback(
    async (id: number) => {
      setLoadingBoard(true)
      try {
        const res = await boardsApi.get(id)
        setBoard(res.data.data)
      } catch (err) {
        toast(apiErrorMessage(err, 'دریافت برد انجام نشد'), 'error')
      } finally {
        setLoadingBoard(false)
      }
    },
    [toast],
  )

  const refresh = useCallback(async () => {
    if (boardId) await loadBoard(boardId)
    if (view === 'mine') {
      try {
        const res = await boardsApi.myTasks()
        setMyTasks(res.data.data || [])
      } catch {
        /* ignore */
      }
    }
    if (view === 'report') {
      try {
        const res = await boardsApi.report(boardId ? { board: boardId } : undefined)
        setReport(res.data.data)
      } catch {
        /* ignore */
      }
    }
  }, [boardId, view, loadBoard])

  useEffect(() => {
    void boardsApi
      .meta()
      .then((res) => setMeta(res.data.data))
      .catch(() => setMeta(null))
    void loadBoards()
  }, [loadBoards])

  useEffect(() => {
    if (boardId) void loadBoard(boardId)
    else setBoard(null)
  }, [boardId, loadBoard])

  useEffect(() => {
    if (view === 'mine') {
      boardsApi
        .myTasks()
        .then((res) => setMyTasks(res.data.data || []))
        .catch(() => setMyTasks([]))
    }
    if (view === 'report') {
      boardsApi
        .report(boardId ? { board: boardId } : undefined)
        .then((res) => setReport(res.data.data))
        .catch(() => setReport(null))
    }
  }, [view, boardId])

  const handleBoardSaved = (saved: BoardDetailDto) => {
    setBoards((rows) => {
      const rest = rows.filter((row) => row.id !== saved.id)
      return [saved, ...rest]
    })
    // Saving the settings from the grid keeps the grid on screen. Only a board
    // that is already open refreshes its own view.
    if (boardId === saved.id) setBoard(saved)
  }

  const onDrop = async (columnId: number, index: number) => {
    const id = dragged.current
    dragged.current = null
    if (!id) return
    try {
      await boardsApi.moveCard(id, { column_id: columnId, position: index })
      await refresh()
    } catch (err) {
      toast(apiErrorMessage(err, 'جابه‌جایی کارت انجام نشد'), 'error')
    }
  }

  const moveColumn = async (targetId: number) => {
    const id = draggedColumn.current
    draggedColumn.current = null
    if (!board || !id || id === targetId) return
    const ids = board.columns.map((column) => column.id)
    const from = ids.indexOf(id)
    const to = ids.indexOf(targetId)
    if (from < 0 || to < 0) return
    const next = [...ids]
    next.splice(from, 1)
    next.splice(to, 0, id)
    const byId = new Map(board.columns.map((column) => [column.id, column]))
    setBoard({
      ...board,
      columns: next.map((columnId, index) => ({
        ...byId.get(columnId)!,
        position: index,
      })),
    })
    try {
      const res = await boardsApi.reorderColumns(board.id, next)
      setBoard(res.data.data)
    } catch (err) {
      toast(apiErrorMessage(err, 'تغییر ترتیب ستون‌ها انجام نشد'), 'error')
      await loadBoard(board.id)
    }
  }

  const moveColumnByStep = async (column: BoardColumnDto, step: -1 | 1) => {
    if (!board) return
    const index = board.columns.findIndex((item) => item.id === column.id)
    const target = board.columns[index + step]
    if (!target) return
    draggedColumn.current = column.id
    await moveColumn(target.id)
  }

  const selectedBoard = boards.find((b) => b.id === boardId) || null

  const openTasks = useMemo(
    () => myTasks.filter((task) => !task.is_done),
    [myTasks],
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title="بردهای وظایف"
        subtitle="تقسیم کار تیمی، زمان‌بندی، ترکینگ زمان و یادآوری خودکار"
        icon={ClipboardList}
        actions={
          <>
            {boardId && selectedBoard && (
              <Button
                variant="secondary"
                size="sm"
                icon={Users}
                onClick={() => setShowMembers(true)}
              >
                اعضا
              </Button>
            )}
            {selectedBoard?.can_manage && (
              <Button
                variant="secondary"
                size="sm"
                icon={Settings2}
                onClick={() => {
                  setEditingBoard(board)
                  setShowBoardForm(true)
                }}
              >
                تنظیمات برد
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={Plus}
              onClick={() => {
                setEditingBoard(null)
                setShowBoardForm(true)
              }}
            >
              برد جدید
            </Button>
          </>
        }
      >
        {boards.length > 0 && boardId && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={ArrowRight}
              onClick={() => setBoardId(null)}
            >
              همه بردها
            </Button>
            <span className="text-sm font-bold text-nx-navy dark:text-white">
              {selectedBoard?.name || ''}
            </span>
            <FilterTabs
              items={VIEW_TABS}
              value={view}
              onChange={(next) => setView(next as typeof view)}
              label="نمای برد"
            />
          </div>
        )}
      </PageHeader>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : boards.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="هنوز بردی ساخته نشده است"
          description="برد واحد یا تیم را بسازید تا وظایف، مسئول هر کار و زمان صرف‌شده یک‌جا دیده شود."
          action={
            <Button
              icon={Plus}
              onClick={() => {
                setEditingBoard(null)
                setShowBoardForm(true)
              }}
            >
              ساخت برد
            </Button>
          }
        />
      ) : !boardId ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {boards.map((item, index) => (
            <Surface
              key={item.id}
              padding="none"
              className="relative overflow-hidden transition hover:shadow-lg"
            >
              {/* The glass surface paints its own background, so the tint sits on its own layer. */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${
                  BOARD_TINTS[index % BOARD_TINTS.length]
                }`}
              />
              <div className="relative">
              <button
                type="button"
                onClick={() => setBoardId(item.id)}
                className="block w-full text-right"
              >
                {item.cover_image ? (
                  <img src={item.cover_image} alt="" className="h-28 w-full object-cover" />
                ) : (
                  <div className="flex h-28 w-full items-center justify-center bg-white/20 text-nx-muted dark:bg-nx-navy/30 dark:text-nx-mist">
                    <ClipboardList className="h-8 w-8" />
                  </div>
                )}
                <div className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-bold text-nx-navy dark:text-white">
                      {item.name}
                    </h3>
                    <StatusPill tone="info">{item.visibility_display}</StatusPill>
                  </div>
                  <p className="line-clamp-2 min-h-[2rem] text-xs text-nx-muted dark:text-nx-mist">
                    {item.description || 'بدون توضیح'}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-nx-muted dark:text-nx-mist">
                    <span className="inline-flex items-center gap-1">
                      <ClipboardList className="h-3 w-3" /> {item.card_count} کارت
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" /> {item.members.length} عضو
                    </span>
                    {item.team_name && <span>{item.team_name}</span>}
                  </div>
                </div>
              </button>
              {item.can_manage && (
                <div className="flex justify-end border-t border-nx-border/60 px-3 py-2 dark:border-nx-navy-border/60">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Settings2}
                    onClick={() => {
                      setEditingBoard(item)
                      setShowBoardForm(true)
                    }}
                  >
                    تنظیمات
                  </Button>
                </div>
              )}
              </div>
            </Surface>
          ))}
        </div>
      ) : (
        <>
          {view === 'board' && (
            <div className="space-y-3">
              {selectedBoard && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-nx-muted dark:text-nx-mist">
                    {selectedBoard.description || 'بدون توضیح'} — دامنه:{' '}
                    {selectedBoard.visibility_display}
                    {selectedBoard.team_name ? ` (${selectedBoard.team_name})` : ''}
                  </p>
                  <span className="flex flex-wrap items-center gap-2">
                    {board?.can_manage && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Plus}
                        onClick={() => setColumnDialog({ open: true, column: null })}
                      >
                        ستون جدید
                      </Button>
                    )}
                    <Button
                      size="sm"
                      icon={Plus}
                      onClick={() => {
                        setNewCardColumn(board?.columns[0]?.id ?? null)
                        setShowNewCard(true)
                      }}
                    >
                      کار جدید
                    </Button>
                  </span>
                </div>
              )}

              {loadingBoard && !board ? (
                <div className="flex gap-3">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-64 w-72 shrink-0" />
                  ))}
                </div>
              ) : board ? (
                <div className="flex items-start gap-3 overflow-x-auto pb-3">
                  {board.columns.map((column, columnIndex) => (
                    <section
                      key={column.id}
                      className="w-[19rem] shrink-0"
                      onDragOver={(e) => {
                        if (draggedColumn.current) e.preventDefault()
                      }}
                      onDrop={(e) => {
                        if (!draggedColumn.current) return
                        e.preventDefault()
                        e.stopPropagation()
                        void moveColumn(column.id)
                      }}
                    >
                      <Surface
                        padding="sm"
                        className="flex max-h-[calc(100vh-16rem)] flex-col bg-white/70 dark:bg-nx-navy/70"
                      >
                        <div
                          className={`flex items-center justify-between gap-2 ${
                            board.can_manage ? 'cursor-grab' : ''
                          }`}
                          draggable={board.can_manage}
                          onDragStart={(e) => {
                            if (!board.can_manage) return
                            draggedColumn.current = column.id
                            e.dataTransfer.effectAllowed = 'move'
                            e.dataTransfer.setData('text/plain', `column-${column.id}`)
                          }}
                          onDragEnd={() => {
                            draggedColumn.current = null
                          }}
                        >
                          <h3 className="flex items-center gap-1.5 text-xs font-bold text-nx-navy dark:text-white">
                            {column.is_done ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-nx-teal-ink dark:text-nx-teal" />
                            ) : (
                              <span className="h-2 w-2 rounded-full bg-nx-blue" />
                            )}
                            {column.name}
                            <span className="text-nx-muted dark:text-nx-mist">({column.cards.length})</span>
                          </h3>
                          {board.can_manage && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={ChevronRight}
                                disabled={columnIndex === 0}
                                aria-label={`انتقال ستون ${column.name} به راست`}
                                onClick={() => void moveColumnByStep(column, -1)}
                              />
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={ChevronLeft}
                                disabled={columnIndex === board.columns.length - 1}
                                aria-label={`انتقال ستون ${column.name} به چپ`}
                                onClick={() => void moveColumnByStep(column, 1)}
                              />
                            </>
                          )}
                          {board.can_manage && (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Pencil}
                              aria-label={`تغییر نام ستون ${column.name}`}
                              onClick={() => setColumnDialog({ open: true, column })}
                            />
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={Plus}
                            aria-label="کار جدید در این ستون"
                            onClick={() => {
                              setNewCardColumn(column.id)
                              setShowNewCard(true)
                            }}
                          />
                        </div>

                        <div
                          className="mt-2 min-h-[3rem] flex-1 space-y-2 overflow-y-auto pe-1"
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            void onDrop(column.id, column.cards.length)
                          }}
                        >
                          {column.cards.map((card) => (
                            <button
                              key={card.id}
                              type="button"
                              draggable
                              onDragStart={(e) => {
                                dragged.current = card.id
                                e.dataTransfer.effectAllowed = 'move'
                                e.dataTransfer.setData('text/plain', String(card.id))
                              }}
                              onDragEnd={() => {
                                dragged.current = null
                              }}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                void onDrop(card.column, card.position)
                              }}
                              onClick={() => setOpenCardId(card.id)}
                              className="w-full cursor-grab rounded-lg border border-nx-border bg-white p-2.5 text-right shadow-sm transition hover:border-nx-blue/50 dark:border-nx-navy-border dark:bg-nx-navy-elevated"
                            >
                              <span className="flex items-start justify-between gap-2">
                                <span className="min-w-0 flex-1 text-xs font-semibold text-nx-navy dark:text-white">
                                  {card.title}
                                </span>
                                <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-nx-muted dark:text-nx-mist" />
                              </span>
                              <span className="mt-1.5 flex flex-wrap items-center gap-1">
                                <StatusPill tone={PRIORITY_TONE[card.priority] || 'neutral'}>
                                  {PRIORITY_LABEL[card.priority]}
                                </StatusPill>
                                {card.assignee_name && (
                                  <span className="rounded-full bg-nx-blue/10 px-2 py-0.5 text-[10px] font-semibold text-nx-blue">
                                    {card.assignee_name}
                                  </span>
                                )}
                                {card.due_at_jalali && (
                                  <span
                                    className={`inline-flex items-center gap-0.5 text-[10px] ${
                                      card.is_overdue ? 'text-nx-danger-600' : 'text-nx-muted dark:text-nx-mist'
                                    }`}
                                  >
                                    <CalendarDays className="h-3 w-3" /> {card.due_at_jalali}
                                  </span>
                                )}
                              </span>
                              <span className="mt-1.5 flex items-center gap-2 text-[10px] text-nx-muted dark:text-nx-mist">
                                <span className="inline-flex items-center gap-0.5">
                                  <Clock className="h-3 w-3" /> {formatMinutes(card.time_spent_minutes)}
                                </span>
                                {card.comments_count > 0 && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <MessageSquare className="h-3 w-3" /> {card.comments_count}
                                  </span>
                                )}
                                {card.is_overdue && (
                                  <span className="inline-flex items-center gap-0.5 text-nx-danger-600">
                                    <AlertCircle className="h-3 w-3" /> عقب‌افتاده
                                  </span>
                                )}
                              </span>
                            </button>
                          ))}
                          {column.cards.length === 0 && (
                            <p className="rounded-lg border border-dashed border-nx-border px-2 py-4 text-center text-[11px] text-nx-muted dark:text-nx-mist dark:border-nx-navy-border">
                              کارت را اینجا بکشید
                            </p>
                          )}
                        </div>
                      </Surface>
                    </section>
                  ))}

                </div>
              ) : (
                <EmptyState icon={ClipboardList} title="برد انتخاب‌شده پیدا نشد" />
              )}
            </div>
          )}

          {view === 'mine' && (
            <Surface padding="none">
              {openTasks.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="کار بازی ندارید"
                  description="کارت‌هایی که به شما واگذار شده و هنوز انجام نشده‌اند اینجا دیده می‌شوند."
                  className="border-0 bg-transparent dark:bg-transparent"
                />
              ) : (
                <ul className="divide-y divide-nx-border dark:divide-nx-navy-border">
                  {openTasks.map((task) => (
                    <li key={task.id}>
                      <button
                        type="button"
                        onClick={() => setOpenCardId(task.id)}
                        className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-right transition hover:bg-nx-cream/60 dark:hover:bg-nx-navy-elevated"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-nx-navy dark:text-white">
                            {task.title}
                          </span>
                          <span className="block text-[11px] text-nx-muted dark:text-nx-mist">
                            {task.board_name} / {task.column_name}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          {task.is_overdue && <StatusPill tone="danger">عقب‌افتاده</StatusPill>}
                          <StatusPill tone={PRIORITY_TONE[task.priority] || 'neutral'}>
                            {PRIORITY_LABEL[task.priority]}
                          </StatusPill>
                          {task.due_at_jalali && (
                            <span className="text-[11px] text-nx-muted dark:text-nx-mist">
                              {task.due_at_jalali}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-[11px] text-nx-muted dark:text-nx-mist">
                            <Clock className="h-3 w-3" /> {formatMinutes(task.time_spent_minutes)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Surface>
          )}

          {view === 'report' && (
            <div className="grid gap-3 lg:grid-cols-2">
              <Surface>
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-nx-navy dark:text-white">
                    <BarChart3 className="h-4 w-4 text-nx-blue" /> زمان به تفکیک کاربر
                  </h3>
                  <StatusPill tone="info">
                    مجموع {formatMinutes(report?.total_minutes || 0)}
                  </StatusPill>
                </div>
                <ul className="mt-3 divide-y divide-nx-border text-xs dark:divide-nx-navy-border">
                  {(report?.by_user || []).map((row) => (
                    <li key={row.user} className="flex items-center justify-between gap-2 py-2">
                      <span className="text-nx-navy dark:text-white">{row.user_name}</span>
                      <span className="text-nx-muted dark:text-nx-mist">
                        {formatMinutes(row.minutes)} · {row.entries} ثبت
                      </span>
                    </li>
                  ))}
                  {!report?.by_user?.length && (
                    <li className="py-3 text-nx-muted dark:text-nx-mist">در این برد زمانی ثبت نشده است.</li>
                  )}
                </ul>
              </Surface>
              <Surface>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-nx-navy dark:text-white">
                  <Clock className="h-4 w-4 text-nx-blue" /> زمان به تفکیک کارت
                </h3>
                <ul className="mt-3 divide-y divide-nx-border text-xs dark:divide-nx-navy-border">
                  {(report?.by_card || []).map((row) => (
                    <li key={row.card} className="flex items-center justify-between gap-2 py-2">
                      <span className="min-w-0 truncate text-nx-navy dark:text-white">
                        {row.title}
                      </span>
                      <span className="shrink-0 text-nx-muted dark:text-nx-mist">
                        {formatMinutes(row.minutes)}
                      </span>
                    </li>
                  ))}
                  {!report?.by_card?.length && (
                    <li className="py-3 text-nx-muted dark:text-nx-mist">در این برد زمانی ثبت نشده است.</li>
                  )}
                </ul>
              </Surface>
            </div>
          )}
        </>
      )}

      <ColumnDialog
        open={columnDialog.open}
        onOpenChange={(next) => setColumnDialog((current) => ({ ...current, open: next }))}
        board={board}
        column={columnDialog.column}
        onSaved={(saved) => {
          setBoard(saved)
          setBoards((rows) =>
            rows.map((row) =>
              row.id === saved.id
                ? { ...row, card_count: saved.card_count, can_manage: saved.can_manage }
                : row,
            ),
          )
        }}
      />
      <BoardFormDialog
        open={showBoardForm}
        onOpenChange={setShowBoardForm}
        meta={meta}
        board={editingBoard}
        onSaved={handleBoardSaved}
        onDeleted={(id) => {
          setBoards((rows) => rows.filter((row) => row.id !== id))
          setEditingBoard(null)
          if (boardId === id) {
            setBoardId(null)
            setBoard(null)
          }
        }}
      />
      <MembersDialog
        open={showMembers}
        onOpenChange={setShowMembers}
        board={board}
        meta={meta}
        onSaved={(saved) => {
          setBoard(saved)
          setBoards((rows) => rows.map((row) => (row.id === saved.id ? { ...row, members: saved.members } : row)))
        }}
      />
      <NewCardDialog
        open={showNewCard}
        onOpenChange={setShowNewCard}
        board={board}
        meta={meta}
        columnId={newCardColumn}
        onCreated={async (created) => {
          await refresh()
          setOpenCardId(created.id)
        }}
      />
      <CardDialog
        cardId={openCardId}
        open={openCardId !== null}
        onOpenChange={(next) => {
          if (!next) setOpenCardId(null)
        }}
        board={board}
        meta={meta}
        onChanged={refresh}
      />
    </div>
  )
}
