/** Office meetings: list of meetings, minutes editor and decision-to-task conversion. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  CalendarCheck2, CheckSquare2, ClipboardList, Clock, FileText, MapPin, Plus, Trash2, Users,
} from 'lucide-react'

import {
  Button, Chip, Dialog, EmptyState, ErrorState, Field, ListSkeleton, PageHeader, SegmentedTabs,
  Select, StatusPill, Surface, inputClass,
} from '../../components/ui'
import JalaliDateInput from '../../components/JalaliDateInput'
import { useToast } from '../../components/Toast'
import { confirmAction } from '../../components/ConfirmDialog'
import { apiErrorMessage } from '../../lib/apiError'
import { formatJalali, todayIso } from '../../lib/jalali'
import {
  calendarApi, type CalendarEventItem, type CalendarMeta, type MeetingDecisionDto, type MeetingMinutesDto,
} from '../../api/calendar'

const persianDigits = (text: string | number) =>
  String(text).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])

function localTime(iso: string): string {
  const date = new Date(iso)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00`)
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

interface DecisionForm {
  title: string
  description: string
  assigneeId: string
  dueDate: string
}

function emptyDecision(): DecisionForm {
  return { title: '', description: '', assigneeId: '', dueDate: '' }
}

export default function MeetingsPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [meta, setMeta] = useState<CalendarMeta | null>(null)
  const [events, setEvents] = useState<CalendarEventItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const [openEventId, setOpenEventId] = useState<number | null>(null)
  const [minutes, setMinutes] = useState<MeetingMinutesDto | null>(null)
  const [minutesLoading, setMinutesLoading] = useState(false)
  const [minutesError, setMinutesError] = useState('')
  const [agenda, setAgenda] = useState('')
  const [minutesText, setMinutesText] = useState('')
  const [savingMinutes, setSavingMinutes] = useState(false)
  const [decisionForm, setDecisionForm] = useState<DecisionForm>(emptyDecision)
  const [savingDecision, setSavingDecision] = useState(false)
  const [busyDecisionId, setBusyDecisionId] = useState<number | null>(null)
  const [boardChoice, setBoardChoice] = useState<Record<number, string>>({})
  const [decisionError, setDecisionError] = useState('')
  const [decisionAttempt, setDecisionAttempt] = useState(0)
  const [boardErrors, setBoardErrors] = useState<Record<number, string>>({})
  const [boardAttempt, setBoardAttempt] = useState(0)
  const [columnChoice, setColumnChoice] = useState<Record<number, string>>({})

  const rangeFrom = useMemo(() => addDaysIso(todayIso(), -120), [])
  const rangeTo = useMemo(() => addDaysIso(todayIso(), 180), [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const [metaRes, eventsRes] = await Promise.all([
        meta ? Promise.resolve({ data: { data: meta } }) : calendarApi.meta(),
        calendarApi.events(rangeFrom, rangeTo, 'meeting'),
      ])
      if (!meta) setMeta(metaRes.data.data)
      setEvents(eventsRes.data.data || [])
    } catch (err) {
      setLoadError(true)
      toast(apiErrorMessage(err, 'خطا در دریافت جلسات'), 'error')
    } finally {
      setLoading(false)
    }
  }, [meta, rangeFrom, rangeTo, toast])

  useEffect(() => {
    void load()
  }, [load])

  const loadMinutes = useCallback(async (eventId: number) => {
    setMinutesLoading(true)
    setMinutesError('')
    try {
      const res = await calendarApi.minutes(eventId)
      setMinutes(res.data.data)
      setAgenda(res.data.data.agenda || '')
      setMinutesText(res.data.data.minutes || '')
    } catch (err) {
      const message = apiErrorMessage(err, 'خطا در دریافت صورت‌جلسه')
      setMinutes(null)
      setMinutesError(message)
      toast(message, 'error')
    } finally {
      setMinutesLoading(false)
    }
  }, [toast])

  const openMinutesFor = useCallback((eventId: number) => {
    setOpenEventId(eventId)
    setMinutes(null)
    setMinutesError('')
    void loadMinutes(eventId)
  }, [loadMinutes])

  useEffect(() => {
    const eventParam = searchParams.get('event')
    if (!eventParam) return
    const id = Number(eventParam)
    if (!Number.isFinite(id)) return
    openMinutesFor(id)
  }, [openMinutesFor, searchParams])

  const closeMinutes = () => {
    setOpenEventId(null)
    setMinutes(null)
    setMinutesError('')
    setDecisionForm(emptyDecision())
    if (searchParams.get('event')) {
      const next = new URLSearchParams(searchParams)
      next.delete('event')
      setSearchParams(next, { replace: true })
    }
  }

  const nowIso = new Date().toISOString()
  const upcoming = useMemo(
    () => events.filter((e) => e.ends_at >= nowIso).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    [events, nowIso],
  )
  const past = useMemo(
    () => events.filter((e) => e.ends_at < nowIso).sort((a, b) => b.starts_at.localeCompare(a.starts_at)),
    [events, nowIso],
  )
  const shown = tab === 'upcoming' ? upcoming : past
  const openEvent = events.find((e) => e.id === openEventId) || null

  const saveMinutes = async () => {
    if (!openEvent) return
    setSavingMinutes(true)
    try {
      const res = await calendarApi.saveMinutes(openEvent.id, { agenda, minutes: minutesText })
      setMinutes(res.data.data)
      toast('صورت‌جلسه ذخیره شد', 'success')
    } catch (err) {
      toast(apiErrorMessage(err, 'ذخیرهٔ صورت‌جلسه انجام نشد'), 'error')
    } finally {
      setSavingMinutes(false)
    }
  }

  const addDecision = async () => {
    if (!openEvent) return
    if (!decisionForm.title.trim()) {
      setDecisionError('عنوان مصوبه را وارد کنید.')
      setDecisionAttempt((n) => n + 1)
      toast('عنوان مصوبه الزامی است', 'error')
      return
    }
    setDecisionError('')
    setSavingDecision(true)
    try {
      await calendarApi.createDecision(openEvent.id, {
        title: decisionForm.title.trim(),
        description: decisionForm.description,
        assignee_id: decisionForm.assigneeId ? Number(decisionForm.assigneeId) : null,
        due_date: decisionForm.dueDate || null,
        due_date_jalali: decisionForm.dueDate ? formatJalali(decisionForm.dueDate) : '',
      })
      setDecisionForm(emptyDecision())
      toast('مصوبه ثبت شد', 'success')
      await loadMinutes(openEvent.id)
    } catch (err) {
      toast(apiErrorMessage(err, 'ثبت مصوبه انجام نشد'), 'error')
    } finally {
      setSavingDecision(false)
    }
  }

  const removeDecision = async (decision: MeetingDecisionDto) => {
    if (!openEvent) return
    const confirmed = await confirmAction({
      title: 'حذف مصوبه',
      message: 'این مصوبه حذف شود؟',
      confirmText: 'حذف مصوبه',
    })
    if (!confirmed) return
    setBusyDecisionId(decision.id)
    try {
      await calendarApi.deleteDecision(decision.id)
      toast('مصوبه حذف شد', 'success')
      await loadMinutes(openEvent.id)
    } catch (err) {
      toast(apiErrorMessage(err, 'حذف مصوبه انجام نشد'), 'error')
    } finally {
      setBusyDecisionId(null)
    }
  }

  const convertDecision = async (decision: MeetingDecisionDto) => {
    if (!openEvent) return
    const boardId = Number(boardChoice[decision.id] || '')
    if (!boardId) {
      setBoardErrors((prev) => ({ ...prev, [decision.id]: 'برد مقصد را انتخاب کنید.' }))
      setBoardAttempt((n) => n + 1)
      toast('ابتدا برد مقصد را انتخاب کنید', 'error')
      return
    }
    setBoardErrors((prev) => { const next = { ...prev }; delete next[decision.id]; return next })
    setBusyDecisionId(decision.id)
    try {
      const columnId = Number(columnChoice[decision.id] || '')
      const res = await calendarApi.decisionToTask(decision.id, {
        board_id: boardId,
        ...(columnId ? { column_id: columnId } : {}),
      })
      toast(res.data.message || 'مصوبه به وظیفه تبدیل شد', 'success')
      await loadMinutes(openEvent.id)
    } catch (err) {
      toast(apiErrorMessage(err, 'تبدیل مصوبه به وظیفه انجام نشد'), 'error')
    } finally {
      setBusyDecisionId(null)
    }
  }

  return (
    <div dir="rtl" className="space-y-4">
      <PageHeader
        title="جلسات و صورت‌جلسه‌ها"
        subtitle="مدیریت جلسات، ثبت صورت‌جلسه و تبدیل مصوبه‌ها به وظیفه"
        icon={CalendarCheck2}
        actions={(
          <Button variant="secondary" icon={CalendarCheck2} onClick={() => navigate('/erp/office/calendar')}>
            تقویم اداری
          </Button>
        )}
      />

      <Surface padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedTabs
            label="فهرست جلسات"
            value={tab}
            onChange={(v) => setTab(v as 'upcoming' | 'past')}
            items={[
              { value: 'upcoming', label: `پیش‌رو (${persianDigits(upcoming.length)})` },
              { value: 'past', label: `برگزارشده (${persianDigits(past.length)})` },
            ]}
          />
          <Button variant="secondary" size="sm" onClick={() => void load()}>به‌روزرسانی</Button>
        </div>
      </Surface>

      {loadError ? (
        <ErrorState description="ارتباط با سرور برقرار نشد." onRetry={() => void load()} />
      ) : loading ? (
        <Surface><ListSkeleton rows={5} /></Surface>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={CalendarCheck2}
          title="جلسه‌ای در این بخش نیست"
          description="از صفحهٔ تقویم یک رویداد از نوع جلسه بسازید."
          action={<Button onClick={() => navigate('/erp/office/calendar')}>رفتن به تقویم</Button>}
        />
      ) : (
        <div className="space-y-2">
          {shown.map((event) => (
            <Surface key={`${event.id}-${event.occurrence_date}`} padding="sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <h3 className="truncate text-sm font-bold text-nx-navy dark:text-white">{event.title}</h3>
                  <p className="flex flex-wrap items-center gap-2 text-xs text-nx-muted dark:text-nx-mist">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatJalali(event.occurrence_date)}
                      {!event.all_day && ` · ${persianDigits(localTime(event.starts_at))} تا ${persianDigits(localTime(event.ends_at))}`}
                    </span>
                    {event.location && (
                      <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{event.location}</span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" />{persianDigits(event.attendees.length)} دعوت‌شده
                    </span>
                  </p>
                  {event.description && (
                    <p className="line-clamp-2 text-xs leading-5 text-nx-navy dark:text-nx-mist">{event.description}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {event.has_minutes && <Chip>صورت‌جلسه دارد</Chip>}
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={FileText}
                    onClick={() => openMinutesFor(event.id)}
                  >
                    صورت‌جلسه و مصوبه‌ها
                  </Button>
                </div>
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Dialog
        open={openEventId !== null}
        onOpenChange={(open) => { if (!open) closeMinutes() }}
        title={openEvent ? `صورت‌جلسه: ${openEvent.title}` : 'صورت‌جلسه'}
        size="lg"
        footer={minutes?.can_edit ? (
          <Button disabled={savingMinutes} loading={savingMinutes} onClick={() => void saveMinutes()}>
            ذخیرهٔ صورت‌جلسه
          </Button>
        ) : null}
      >
        {minutesLoading ? (
          <ListSkeleton rows={4} />
        ) : minutesError ? (
          <ErrorState
            title="صورت‌جلسه دریافت نشد"
            description={minutesError}
            onRetry={() => { if (openEventId !== null) void loadMinutes(openEventId) }}
          />
        ) : !minutes ? (
          <p className="text-xs text-nx-muted dark:text-nx-mist">صورت‌جلسه‌ای برای این جلسه ثبت نشده است.</p>
        ) : (
          <div className="space-y-4 text-xs">
            {openEvent && (
              <p className="flex flex-wrap items-center gap-2 text-xs text-nx-muted dark:text-nx-mist">
                <span>{formatJalali(openEvent.occurrence_date)}</span>
                {!openEvent.all_day && <span>{persianDigits(localTime(openEvent.starts_at))} تا {persianDigits(localTime(openEvent.ends_at))}</span>}
                {openEvent.location && <span>· {openEvent.location}</span>}
              </p>
            )}

            <Field label="دستور جلسه">
              {minutes.can_edit ? (
                <textarea
                  className={`${inputClass} min-h-[70px]`}
                  value={agenda}
                  rows={3}
                  onChange={(e) => setAgenda(e.target.value)}
                  placeholder="مواردی که در جلسه بررسی می‌شود"
                />
              ) : (
                <p className="whitespace-pre-line rounded-lg border border-nx-border/70 p-2.5 leading-6 text-nx-navy dark:border-nx-navy-border/70 dark:text-white">
                  {minutes.agenda || 'ثبت نشده'}
                </p>
              )}
            </Field>

            <Field label="متن صورت‌جلسه">
              {minutes.can_edit ? (
                <textarea
                  className={`${inputClass} min-h-[110px]`}
                  value={minutesText}
                  rows={5}
                  onChange={(e) => setMinutesText(e.target.value)}
                  placeholder="خلاصهٔ مذاکرات و نتیجهٔ جلسه"
                />
              ) : (
                <p className="whitespace-pre-line rounded-lg border border-nx-border/70 p-2.5 leading-6 text-nx-navy dark:border-nx-navy-border/70 dark:text-white">
                  {minutes.minutes || 'ثبت نشده'}
                </p>
              )}
            </Field>

            <div className="border-t border-nx-border/60 pt-3 dark:border-nx-navy-border/60">
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-nx-navy dark:text-white">
                <ClipboardList className="h-3.5 w-3.5 text-nx-blue" /> مصوبه‌ها
              </h4>
              {minutes.decisions.length === 0 ? (
                <p className="text-xs text-nx-muted dark:text-nx-mist">مصوبه‌ای ثبت نشده است.</p>
              ) : (
                <div className="space-y-2">
                  {minutes.decisions.map((decision) => {
                    const selectedBoardId = boardChoice[decision.id] || ''
                    const board = (meta?.boards || []).find((b) => String(b.id) === selectedBoardId)
                    const selectedColumnId = columnChoice[decision.id] || ''
                    return (
                      <div
                        key={decision.id}
                        className="rounded-xl border border-nx-border/70 p-2.5 dark:border-nx-navy-border/70"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-nx-navy dark:text-white">{decision.title}</p>
                            {decision.description && (
                              <p className="mt-0.5 whitespace-pre-line text-xs leading-5 text-nx-muted dark:text-nx-mist">
                                {decision.description}
                              </p>
                            )}
                            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-nx-muted dark:text-nx-mist">
                              {decision.assignee_name && <span>مسئول: {decision.assignee_name}</span>}
                              {decision.due_date && <span>سررسید: {formatJalali(decision.due_date)}</span>}
                            </p>
                          </div>
                          {minutes.can_edit && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label="حذف مصوبه"
                              disabled={busyDecisionId === decision.id}
                              className="text-nx-danger-600 dark:text-nx-danger-300"
                              onClick={() => void removeDecision(decision)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>

                        {decision.board_card ? (
                          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-nx-teal-ink dark:text-nx-teal">
                            <CheckSquare2 className="h-3.5 w-3.5" />
                            به کارت برد «{decision.board_card.board_name}» / {decision.board_card.column_name} تبدیل شد
                          </p>
                        ) : minutes.can_edit && (
                          <div className="mt-2 flex flex-wrap items-end gap-2">
                            <Field label="برد مقصد" error={boardErrors[decision.id]} shakeKey={boardAttempt} className="min-w-[150px] flex-1">
                              <Select
                                ariaLabel="برد مقصد"
                                value={selectedBoardId}
                                onChange={(e) => {
                                  setBoardChoice((prev) => ({ ...prev, [decision.id]: e.target.value }))
                                  setBoardErrors((prev) => { const next = { ...prev }; delete next[decision.id]; return next })
                                }}
                              >
                                <option value="">— برد مقصد —</option>
                                {(meta?.boards || []).map((b) => (
                                  <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                              </Select>
                            </Field>
                            <Select
                              ariaLabel="ستون مقصد"
                              value={selectedColumnId}
                              onChange={(e) => setColumnChoice((prev) => ({
                                ...prev, [decision.id]: e.target.value,
                              }))}
                              className="min-w-[130px] flex-1"
                              disabled={!board}
                            >
                              <option value="">— ستون (اختیاری) —</option>
                              {(board?.columns || []).map((c) => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                              ))}
                            </Select>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyDecisionId === decision.id || !selectedBoardId}
                              onClick={() => void convertDecision(decision)}
                            >
                              تبدیل به وظیفه
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {minutes.can_edit && (
                <div className="mt-3 rounded-xl border border-dashed border-nx-border p-3 dark:border-nx-navy-border">
                  <h5 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-nx-navy dark:text-white">
                    <Plus className="h-3.5 w-3.5 text-nx-blue" /> مصوبهٔ جدید
                  </h5>
                  <div className="space-y-2">
                    <Field label="عنوان مصوبه" required error={decisionError} shakeKey={decisionAttempt}>
                      <input
                        className={inputClass}
                        value={decisionForm.title}
                        onChange={(e) => { setDecisionForm((prev) => ({ ...prev, title: e.target.value })); setDecisionError('') }}
                        placeholder="مثلاً تهیه گزارش بودجه"
                      />
                    </Field>
                    <Field label="شرح">
                      <textarea
                        className={`${inputClass} min-h-[60px]`}
                        rows={2}
                        value={decisionForm.description}
                        onChange={(e) => setDecisionForm((prev) => ({ ...prev, description: e.target.value }))}
                      />
                    </Field>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Field label="مسئول پیگیری">
                        <Select
                          ariaLabel="مسئول پیگیری"
                          value={decisionForm.assigneeId}
                          onChange={(e) => setDecisionForm((prev) => ({ ...prev, assigneeId: e.target.value }))}
                        >
                          <option value="">— بدون مسئول —</option>
                          {(meta?.users || []).map((u) => (
                            <option key={u.id} value={u.id}>{u.name}</option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="سررسید">
                        <JalaliDateInput
                          value={decisionForm.dueDate}
                          onChange={(iso) => setDecisionForm((prev) => ({ ...prev, dueDate: iso }))}
                        />
                      </Field>
                    </div>
                    <Button
                      size="sm"
                      disabled={savingDecision}
                      loading={savingDecision}
                      onClick={() => void addDecision()}
                    >
                      افزودن مصوبه
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {!minutes.can_edit && (
              <div className="flex items-center gap-2">
                <StatusPill tone="neutral">فقط خواندن</StatusPill>
                <span className="text-xs text-nx-muted dark:text-nx-mist">
                  ویرایش صورت‌جلسه فقط برای دعوت‌کننده یا مدیر است.
                </span>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  )
}
