/** Office calendar: Jalali month view, event dialog, invitations and responses. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CalendarDays, ChevronLeft, ChevronRight, Clock, MapPin, Plus, RefreshCw, Trash2, UserRoundPlus, X,
} from 'lucide-react'

import {
  Button, Chip, Dialog, EmptyState, ErrorState, Field, ListSkeleton, PageHeader, SegmentedTabs,
  Select, StatusPill, Surface, Switch, inputClass,
} from '../../components/ui'
import JalaliDateInput from '../../components/JalaliDateInput'
import { useToast } from '../../components/Toast'
import { confirmAction } from '../../components/ConfirmDialog'
import { apiErrorMessage } from '../../lib/apiError'
import {
  JALALI_MONTHS, formatJalali, jalaliToIso, todayIso, todayJalali, type JalaliDate,
} from '../../lib/jalali'
import {
  calendarApi, type CalendarConflict, type CalendarEventItem, type CalendarGuestInput,
  type CalendarMeta, type CalendarRecurrence, type CalendarResponse,
} from '../../api/calendar'

const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const EVENT_TONE: Record<string, 'info' | 'warning' | 'success'> = {
  meeting: 'info', reminder: 'warning', event: 'success',
}
const RESPONSE_LABEL: Record<string, string> = {
  pending: 'در انتظار', accepted: 'پذیرفتم', declined: 'رد کردم', tentative: 'شاید',
}
const RESPONSE_TONE: Record<string, 'neutral' | 'success' | 'danger' | 'warning'> = {
  pending: 'neutral', accepted: 'success', declined: 'danger', tentative: 'warning',
}
const persianDigits = (text: string | number) =>
  String(text).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])

function localDateParts(iso: string) {
  const date = new Date(iso)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return { dateIso: `${y}-${m}-${d}`, time: `${hh}:${mm}` }
}

function combineDateTime(dateIso: string, time: string): string {
  if (!dateIso) return ''
  return new Date(`${dateIso}T${time || '09:00'}:00`).toISOString()
}

function endOfDay(dateIso: string): string {
  return new Date(`${dateIso}T23:59:00`).toISOString()
}

function daysInJalaliMonth(year: number, month: number): number {
  if (month <= 6) return 31
  if (month <= 11) return 30
  return jalaliToIso({ year, month, day: 30 }) ? 30 : 29
}

/** Column index with Saturday as 0 (Iranian week). */
function weekdayOffset(iso: string): number {
  const jsDay = new Date(`${iso}T12:00:00`).getDay()
  return (jsDay + 1) % 7
}

interface FormState {
  title: string
  description: string
  event_type: string
  location: string
  all_day: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  recurrence: CalendarRecurrence
  recurrenceUntil: string
  attendeeIds: number[]
  guests: CalendarGuestInput[]
}

function emptyForm(): FormState {
  const today = todayIso()
  return {
    title: '', description: '', event_type: 'meeting', location: '', all_day: false,
    startDate: today, startTime: '09:00', endDate: today, endTime: '10:00',
    recurrence: 'none', recurrenceUntil: '', attendeeIds: [], guests: [],
  }
}

export default function CalendarPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [meta, setMeta] = useState<CalendarMeta | null>(null)
  const [cursor, setCursor] = useState<JalaliDate>(() => todayJalali())
  const [events, setEvents] = useState<CalendarEventItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [view, setView] = useState<'month' | 'list'>('month')
  const [typeFilter, setTypeFilter] = useState('')
  const [selectedDay, setSelectedDay] = useState<string>('')

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [conflicts, setConflicts] = useState<CalendarConflict[]>([])
  const [formErrors, setFormErrors] = useState<{ title?: string; startDate?: string; recurrenceUntil?: string; guest?: string }>({})
  const [formAttempt, setFormAttempt] = useState(0)

  useEffect(() => {
    if (dialogOpen) setFormErrors({})
  }, [dialogOpen])

  const [detail, setDetail] = useState<CalendarEventItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [attendeeToAdd, setAttendeeToAdd] = useState('')

  const grid = useMemo(() => {
    const days = daysInJalaliMonth(cursor.year, cursor.month)
    const firstIso = jalaliToIso({ year: cursor.year, month: cursor.month, day: 1 })
    const offset = firstIso ? weekdayOffset(firstIso) : 0
    const cells: { day: number | null; iso: string }[] = []
    for (let i = 0; i < offset; i += 1) cells.push({ day: null, iso: '' })
    for (let day = 1; day <= days; day += 1) {
      cells.push({ day, iso: jalaliToIso({ year: cursor.year, month: cursor.month, day }) })
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, iso: '' })
    return cells
  }, [cursor])

  const firstIso = jalaliToIso({ year: cursor.year, month: cursor.month, day: 1 })
  const lastIso = jalaliToIso({
    year: cursor.year, month: cursor.month, day: daysInJalaliMonth(cursor.year, cursor.month),
  })

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const [metaRes, eventsRes] = await Promise.all([
        meta ? Promise.resolve({ data: { data: meta } }) : calendarApi.meta(),
        calendarApi.events(firstIso, lastIso, typeFilter || undefined),
      ])
      if (!meta) setMeta(metaRes.data.data)
      setEvents(eventsRes.data.data || [])
    } catch (err) {
      setLoadError(true)
      toast(apiErrorMessage(err, 'خطا در دریافت تقویم'), 'error')
    } finally {
      setLoading(false)
    }
  }, [firstIso, lastIso, meta, toast, typeFilter])

  useEffect(() => {
    void load()
  }, [load])

  const eventsByDay = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {}
    for (const item of events) {
      const day = item.occurrence_date
      if (!map[day]) map[day] = []
      map[day].push(item)
    }
    return map
  }, [events])

  const dayEvents = selectedDay ? eventsByDay[selectedDay] || [] : []
  const upcoming = useMemo(
    () => [...events].sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    [events],
  )

  const shiftMonth = (delta: number) => {
    setSelectedDay('')
    setCursor((prev) => {
      let month = prev.month + delta
      let year = prev.year
      if (month < 1) { month = 12; year -= 1 }
      if (month > 12) { month = 1; year += 1 }
      return { year, month, day: 1 }
    })
  }

  const goToday = () => {
    setSelectedDay('')
    setCursor(todayJalali())
  }

  const openCreate = (dateIso?: string) => {
    setEditingId(null)
    setConflicts([])
    const base = emptyForm()
    if (dateIso) {
      base.startDate = dateIso
      base.endDate = dateIso
    }
    setForm(base)
    setAttendeeToAdd('')
    setDialogOpen(true)
  }

  const openEdit = (item: CalendarEventItem) => {
    const start = localDateParts(item.starts_at)
    const end = localDateParts(item.ends_at)
    setEditingId(item.id)
    setConflicts([])
    setForm({
      title: item.title,
      description: item.description || '',
      event_type: item.event_type,
      location: item.location || '',
      all_day: item.all_day,
      startDate: start.dateIso,
      startTime: start.time,
      endDate: end.dateIso,
      endTime: end.time,
      recurrence: item.recurrence,
      recurrenceUntil: item.recurrence_until || '',
      attendeeIds: item.attendees.filter((a) => a.user_id && !a.is_organizer).map((a) => a.user_id as number),
      guests: item.attendees.filter((a) => a.is_guest).map((a) => ({ name: a.name, email: a.email })),
    })
    setAttendeeToAdd('')
    setDetail(null)
    setDialogOpen(true)
  }

  const buildPayload = (force = false) => {
    const startsAt = form.all_day
      ? combineDateTime(form.startDate, '00:00')
      : combineDateTime(form.startDate, form.startTime)
    const endsAt = form.all_day
      ? endOfDay(form.endDate || form.startDate)
      : combineDateTime(form.endDate || form.startDate, form.endTime)
    return {
      title: form.title.trim(),
      description: form.description,
      event_type: form.event_type as 'meeting' | 'reminder' | 'event',
      location: form.location,
      all_day: form.all_day,
      starts_at: startsAt,
      ends_at: endsAt,
      recurrence: form.recurrence,
      recurrence_until: form.recurrence === 'none' ? null : form.recurrenceUntil || null,
      attendee_ids: form.attendeeIds,
      guests: form.guests.filter((g) => g.name.trim() && g.email.trim()),
      force,
    }
  }

  const save = async (force = false) => {
    const titleMissing = !form.title.trim()
    const startMissing = !form.startDate
    const recurrenceMissing = form.recurrence !== 'none' && !form.recurrenceUntil
    const invalidGuest = form.guests.findIndex((g) => !g.name.trim() || !g.email.trim())
    if (titleMissing || startMissing || recurrenceMissing || invalidGuest >= 0) {
      setFormErrors({
        title: titleMissing ? 'عنوان رویداد را وارد کنید.' : undefined,
        startDate: startMissing ? 'تاریخ شروع را انتخاب کنید.' : undefined,
        recurrenceUntil: recurrenceMissing ? 'تاریخ پایان تکرار را انتخاب کنید.' : undefined,
        guest: invalidGuest >= 0 ? 'نام و ایمیل مهمان بیرونی را کامل کنید.' : undefined,
      })
      setFormAttempt((n) => n + 1)
      toast(
        titleMissing ? 'عنوان رویداد الزامی است'
          : startMissing ? 'تاریخ شروع الزامی است'
            : recurrenceMissing ? 'برای رویداد تکرارشونده تاریخ پایان تکرار لازم است'
              : 'برای مهمان بیرونی نام و ایمیل لازم است',
        'error'
      )
      return
    }
    setFormErrors({})
    setSaving(true)
    setConflicts([])
    try {
      const payload = buildPayload(force)
      if (editingId) {
        await calendarApi.updateEvent(editingId, payload)
      } else {
        await calendarApi.createEvent(payload)
      }
      toast(editingId ? 'رویداد به‌روزرسانی شد' : 'رویداد ساخته شد', 'success')
      setDialogOpen(false)
      await load()
    } catch (err) {
      const errConflicts = (err as { response?: { status?: number; data?: { data?: { conflicts?: CalendarConflict[] } } } })
        ?.response?.data?.data?.conflicts
      if ((err as { response?: { status?: number } })?.response?.status === 409 && errConflicts?.length) {
        setConflicts(errConflicts)
        toast('برای برخی دعوت‌شدگان تعارض زمانی وجود دارد', 'error')
      } else {
        toast(apiErrorMessage(err, 'ثبت رویداد انجام نشد'), 'error')
      }
    } finally {
      setSaving(false)
    }
  }

  const removeEvent = async (item: CalendarEventItem) => {
    const confirmed = await confirmAction({
      title: 'لغو رویداد',
      message: 'این رویداد لغو شود؟ همهٔ دعوت‌شدگان اطلاع می‌گیرند.',
      confirmText: 'لغو رویداد',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await calendarApi.deleteEvent(item.id)
      toast('رویداد لغو شد', 'success')
      setDetail(null)
      await load()
    } catch (err) {
      toast(apiErrorMessage(err, 'لغو رویداد انجام نشد'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const removeOccurrence = async (item: CalendarEventItem) => {
    if (!item.is_recurring) {
      await removeEvent(item)
      return
    }
    const confirmed = await confirmAction({
      title: 'لغو این رخداد',
      message: 'فقط همین رخداد لغو شود؟',
      confirmText: 'لغو رخداد',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await calendarApi.cancelOccurrence(item.id, item.occurrence_date)
      toast('این رخداد لغو شد', 'success')
      setDetail(null)
      await load()
    } catch (err) {
      toast(apiErrorMessage(err, 'لغو رخداد انجام نشد'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const respond = async (item: CalendarEventItem, response: CalendarResponse) => {
    setBusy(true)
    try {
      await calendarApi.respond(item.id, response)
      toast('پاسخ شما ثبت شد', 'success')
      const respondedAt = new Date().toISOString()
      const updated: CalendarEventItem = {
        ...item,
        my_response: response,
        attendees: item.attendees.map((a) =>
          a.id === item.my_attendee_id ? { ...a, response, responded_at: respondedAt } : a,
        ),
      }
      setDetail(updated)
      setEvents((prev) => prev.map((e) => (e.id === item.id ? { ...e, my_response: response } : e)))
      await load()
    } catch (err) {
      toast(apiErrorMessage(err, 'ثبت پاسخ انجام نشد'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const addAttendee = () => {
    if (!attendeeToAdd) return
    const id = Number(attendeeToAdd)
    if (!form.attendeeIds.includes(id)) {
      setForm((prev) => ({ ...prev, attendeeIds: [...prev.attendeeIds, id] }))
    }
    setAttendeeToAdd('')
  }

  const userOptions = (meta?.users || []).filter((u) => !form.attendeeIds.includes(u.id))

  return (
    <div dir="rtl" className="space-y-4">
      <PageHeader
        title="تقویم اداری"
        subtitle="جلسات، یادآورها و رویدادها — همه با تاریخ شمسی"
        icon={CalendarDays}
        actions={(
          <>
            <Button variant="secondary" icon={RefreshCw} onClick={() => void load()}>به‌روزرسانی</Button>
            <Button icon={Plus} onClick={() => openCreate(displaySelectedIso())}>رویداد جدید</Button>
          </>
        )}
      />

      <Surface padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button variant="secondary" size="sm" icon={ChevronRight} onClick={() => shiftMonth(-1)} aria-label="ماه قبل">
              ماه قبل
            </Button>
            <Button variant="secondary" size="sm" onClick={goToday}>امروز</Button>
            <Button variant="secondary" size="sm" icon={ChevronLeft} onClick={() => shiftMonth(1)} aria-label="ماه بعد">
              ماه بعد
            </Button>
            <h2 className="ms-2 text-sm font-bold text-nx-navy dark:text-white">
              {JALALI_MONTHS[cursor.month - 1]} {persianDigits(cursor.year)}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              ariaLabel="نوع رویداد"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="min-w-[140px]"
            >
              <option value="">همهٔ انواع</option>
              {(meta?.event_types || []).map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </Select>
            <SegmentedTabs
              label="نمای تقویم"
              value={view}
              onChange={(v) => setView(v as 'month' | 'list')}
              items={[
                { value: 'month', label: 'نمای ماه' },
                { value: 'list', label: 'فهرست پیش‌رو' },
              ]}
            />
          </div>
        </div>
      </Surface>

      {loadError ? (
        <ErrorState description="ارتباط با سرور برقرار نشد." onRetry={() => void load()} />
      ) : loading ? (
        <Surface><ListSkeleton rows={5} /></Surface>
      ) : view === 'month' ? (
        <Surface padding="sm">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-nx-muted dark:text-nx-mist">
            {WEEKDAYS.map((day) => <div key={day} className="py-1">{day}</div>)}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {grid.map((cell, index) => {
              if (!cell.day) return <div key={`empty-${index}`} className="min-h-[74px] rounded-lg" />
              const dayItems = eventsByDay[cell.iso] || []
              const isToday = cell.iso === todayIso()
              const isSelected = cell.iso === selectedDay
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDay(cell.iso)}
                  onDoubleClick={() => openCreate(cell.iso)}
                  className={`min-h-[74px] rounded-lg border p-1.5 text-start transition ${
                    isSelected
                      ? 'border-nx-blue bg-nx-blue/10'
                      : 'border-nx-border/70 hover:border-nx-blue/50 dark:border-nx-navy-border/70'
                  }`}
                >
                  <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${
                    isToday ? 'bg-nx-blue text-white' : 'text-nx-navy dark:text-white'
                  }`}>
                    {persianDigits(cell.day)}
                  </span>
                  <div className="mt-1 space-y-0.5">
                    {dayItems.slice(0, 2).map((item, idx) => (
                      <span
                        key={`${item.id}-${idx}`}
                        className="block truncate rounded bg-nx-cream px-1 py-0.5 text-xs text-nx-navy dark:bg-nx-navy-elevated dark:text-nx-mist"
                      >
                        {item.title}
                      </span>
                    ))}
                    {dayItems.length > 2 && (
                      <span className="block text-[9px] text-nx-muted">+{persianDigits(dayItems.length - 2)}</span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </Surface>
      ) : (
        <Surface padding="sm">
          {upcoming.length === 0 ? (
            <EmptyState icon={CalendarDays} title="رویدادی در این ماه نیست" description="رویداد جدید بسازید یا ماه را عوض کنید." />
          ) : (
            <div className="space-y-2">
              {upcoming.map((item) => (
                <EventRow key={`${item.id}-${item.occurrence_date}`} item={item} onOpen={() => setDetail(item)} />
              ))}
            </div>
          )}
        </Surface>
      )}

      {view === 'month' && selectedDay && (
        <Surface>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-nx-navy dark:text-white">
              رویدادهای {formatJalali(selectedDay)}
            </h3>
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => openCreate(selectedDay)}>رویداد در این روز</Button>
          </div>
          {dayEvents.length === 0 ? (
            <p className="text-xs text-nx-muted dark:text-nx-mist">در این روز رویدادی ثبت نشده است.</p>
          ) : (
            <div className="space-y-2">
              {dayEvents.map((item, idx) => (
                <EventRow key={`${item.id}-${item.occurrence_date}-${idx}`} item={item} onOpen={() => setDetail(item)} />
              ))}
            </div>
          )}
        </Surface>
      )}

      <EventDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editingId !== null}
        form={form}
        setForm={setForm}
        meta={meta}
        userOptions={userOptions}
        attendeeToAdd={attendeeToAdd}
        setAttendeeToAdd={setAttendeeToAdd}
        addAttendee={addAttendee}
        conflicts={conflicts}
        errors={formErrors}
        attempt={formAttempt}
        saving={saving}
        onSave={() => void save(false)}
        onForce={() => void save(true)}
      />

      <Dialog
        open={Boolean(detail)}
        onOpenChange={(open) => { if (!open) setDetail(null) }}
        title={detail?.title}
        size="lg"
        footer={detail ? (
          <div className="flex flex-wrap items-center gap-2">
            {detail.my_attendee_id && !detail.attendees.find((a) => a.id === detail.my_attendee_id)?.is_organizer && (
              <>
                <Button size="sm" disabled={busy} onClick={() => void respond(detail, 'accepted')}>پذیرفتم</Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void respond(detail, 'tentative')}>شاید</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void respond(detail, 'declined')}>رد می‌کنم</Button>
              </>
            )}
            {detail.event_type === 'meeting' && (
              <Button size="sm" variant="secondary" onClick={() => navigate(`/erp/office/meetings?event=${detail.id}`)}>
                صورت‌جلسه و مصوبه‌ها
              </Button>
            )}
            {detail.can_manage && (
              <Button size="sm" variant="ghost" icon={Trash2} disabled={busy}
                className="text-nx-danger-600 dark:text-nx-danger-300"
                onClick={() => void removeOccurrence(detail)}>
                {detail.is_recurring ? 'لغو همین رخداد' : 'لغو رویداد'}
              </Button>
            )}
            {detail.can_manage && detail.is_recurring && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void removeEvent(detail)}>
                لغو کل سری
              </Button>
            )}
          </div>
        ) : null}
      >
        {detail && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={EVENT_TONE[detail.event_type] || 'info'}>{detail.event_type_display}</StatusPill>
              {detail.is_recurring && <StatusPill tone="neutral">{detail.recurrence_display}</StatusPill>}
              {detail.is_recurring && (
                <span className="text-nx-muted dark:text-nx-mist">تا {formatJalali(detail.recurrence_until)}</span>
              )}
            </div>
            <p className="flex items-center gap-1.5 text-nx-navy dark:text-white">
              <Clock className="h-3.5 w-3.5 text-nx-muted" />
              {formatJalali(detail.occurrence_date)}
              {!detail.all_day && ` · ${persianDigits(localDateParts(detail.starts_at).time)} تا ${persianDigits(localDateParts(detail.ends_at).time)}`}
              {detail.all_day && ' · تمام‌روز'}
            </p>
            {detail.location && (
              <p className="flex items-center gap-1.5 text-nx-navy dark:text-white">
                <MapPin className="h-3.5 w-3.5 text-nx-muted" />{detail.location}
              </p>
            )}
            {detail.description && (
              <p className="whitespace-pre-line leading-6 text-nx-navy dark:text-white">{detail.description}</p>
            )}
            <div>
              <h4 className="mb-1.5 text-xs font-bold text-nx-navy dark:text-white">دعوت‌شدگان</h4>
              <div className="space-y-1.5">
                {detail.attendees.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-nx-border/70 px-2.5 py-1.5 dark:border-nx-navy-border/70">
                    <span className="text-nx-navy dark:text-white">
                      {a.name}
                      {a.is_guest && <Chip className="ms-1.5">مهمان بیرونی</Chip>}
                      {a.is_organizer && <Chip className="ms-1.5">دعوت‌کننده</Chip>}
                      {a.email && <span className="ms-2 text-xs text-nx-muted">{a.email}</span>}
                    </span>
                    <StatusPill tone={RESPONSE_TONE[a.response] || 'neutral'}>{RESPONSE_LABEL[a.response]}</StatusPill>
                  </div>
                ))}
              </div>
            </div>
            {detail.can_manage && (
              <Button size="sm" variant="secondary" onClick={() => openEdit(detail)}>ویرایش رویداد</Button>
            )}
          </div>
        )}
      </Dialog>
    </div>
  )

  function displaySelectedIso(): string {
    return selectedDay || jalaliToIso(cursor) || todayIso()
  }
}

function EventRow({ item, onOpen }: { item: CalendarEventItem; onOpen: () => void }) {
  const start = localDateParts(item.starts_at)
  const end = localDateParts(item.ends_at)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-nx-border/70 bg-white/70 px-3 py-2 text-start transition hover:border-nx-blue/60 dark:border-nx-navy-border/70 dark:bg-nx-navy/60"
    >
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold text-nx-navy dark:text-white">{item.title}</span>
        <span className="mt-0.5 block text-xs text-nx-muted dark:text-nx-mist">
          {formatJalali(item.occurrence_date)}
          {item.all_day ? ' · تمام‌روز' : ` · ${persianDigits(start.time)}${item.ends_at ? ` تا ${persianDigits(end.time)}` : ''}`}
          {item.location ? ` · ${item.location}` : ''}
          {` · ${persianDigits(item.attendees.length)} نفر`}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {item.is_recurring && <StatusPill tone="neutral">{item.recurrence_display}</StatusPill>}
        <StatusPill tone={EVENT_TONE[item.event_type] || 'info'}>{item.event_type_display}</StatusPill>
        {item.my_response && item.my_response !== 'pending' && (
          <StatusPill tone={RESPONSE_TONE[item.my_response] || 'neutral'}>{RESPONSE_LABEL[item.my_response]}</StatusPill>
        )}
      </span>
    </button>
  )
}

function EventDialog({
  open, onOpenChange, editing, form, setForm, meta, userOptions, attendeeToAdd, setAttendeeToAdd,
  addAttendee, conflicts, errors, attempt, saving, onSave, onForce,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editing: boolean
  form: FormState
  setForm: React.Dispatch<React.SetStateAction<FormState>>
  meta: CalendarMeta | null
  userOptions: CalendarMetaUser[]
  attendeeToAdd: string
  setAttendeeToAdd: (value: string) => void
  addAttendee: () => void
  conflicts: CalendarConflict[]
  errors: { title?: string; startDate?: string; recurrenceUntil?: string; guest?: string }
  attempt: number
  saving: boolean
  onSave: () => void
  onForce: () => void
}) {
  const selectedUsers = form.attendeeIds.map((id) => meta?.users.find((u) => u.id === id)).filter(Boolean)
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? 'ویرایش رویداد' : 'رویداد جدید'}
      size="lg"
      footer={(
        <>
          {conflicts.length > 0 && (
            <Button variant="secondary" disabled={saving} onClick={onForce}>ثبت با وجود تعارض</Button>
          )}
          <Button disabled={saving} loading={saving} onClick={onSave}>ذخیره</Button>
        </>
      )}
    >
      <div className="space-y-3">
        <Field label="عنوان" required error={errors.title} shakeKey={attempt}>
          <input
            className={inputClass}
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
            placeholder="مثلاً جلسه بررسی بودجه"
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="نوع رویداد">
            <Select
              ariaLabel="نوع رویداد"
              value={form.event_type}
              onChange={(e) => setForm((prev) => ({ ...prev, event_type: e.target.value }))}
            >
              {(meta?.event_types || []).map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="مکان">
            <input
              className={inputClass}
              value={form.location}
              onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
              placeholder="اتاق جلسات یا لینک"
            />
          </Field>
        </div>

        <div className="flex items-center gap-2">
          <Switch
            checked={form.all_day}
            onCheckedChange={(checked) => setForm((prev) => ({ ...prev, all_day: checked }))}
          />
          <span className="text-xs text-nx-navy dark:text-white">رویداد تمام‌روز است</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="تاریخ شروع" required error={errors.startDate} shakeKey={attempt}>
            <JalaliDateInput
              value={form.startDate}
              onChange={(iso) => setForm((prev) => ({
                ...prev, startDate: iso, endDate: prev.endDate && prev.endDate >= iso ? prev.endDate : iso,
              }))}
            />
          </Field>
          {!form.all_day && (
            <Field label="ساعت شروع">
              <input
                type="time"
                dir="ltr"
                className={inputClass}
                value={form.startTime}
                onChange={(e) => setForm((prev) => ({ ...prev, startTime: e.target.value }))}
              />
            </Field>
          )}
          <Field label="تاریخ پایان">
            <JalaliDateInput
              value={form.endDate}
              minIso={form.startDate || undefined}
              onChange={(iso) => setForm((prev) => ({ ...prev, endDate: iso || prev.startDate }))}
            />
          </Field>
          {!form.all_day && (
            <Field label="ساعت پایان">
              <input
                type="time"
                dir="ltr"
                className={inputClass}
                value={form.endTime}
                onChange={(e) => setForm((prev) => ({ ...prev, endTime: e.target.value }))}
              />
            </Field>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="تکرار">
            <Select
              ariaLabel="تکرار"
              value={form.recurrence}
              onChange={(e) => setForm((prev) => ({
                ...prev, recurrence: e.target.value as CalendarRecurrence,
              }))}
            >
              {(meta?.recurrences || []).map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </Select>
          </Field>
          {form.recurrence !== 'none' && (
            <Field label="تاریخ پایان تکرار" required error={errors.recurrenceUntil} shakeKey={attempt}>
              <JalaliDateInput
                value={form.recurrenceUntil}
                minIso={form.startDate || undefined}
                onChange={(iso) => setForm((prev) => ({ ...prev, recurrenceUntil: iso }))}
              />
            </Field>
          )}
        </div>

        <Field label="توضیحات">
          <textarea
            className={`${inputClass} min-h-[70px]`}
            value={form.description}
            onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
            rows={3}
          />
        </Field>

        <div className="rounded-xl border border-nx-border/70 p-3 dark:border-nx-navy-border/70">
          <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-nx-navy dark:text-white">
            <UserRoundPlus className="h-3.5 w-3.5 text-nx-blue" /> دعوت کاربران شرکت
          </h4>
          <div className="flex flex-wrap items-end gap-2">
            <Select
              ariaLabel="افزودن کاربر"
              value={attendeeToAdd}
              onChange={(e) => setAttendeeToAdd(e.target.value)}
              className="min-w-[200px] flex-1"
            >
              <option value="">— انتخاب کاربر —</option>
              {userOptions.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}{u.division_name ? ` — ${u.division_name}` : ''}
                </option>
              ))}
            </Select>
            <Button size="sm" variant="secondary" disabled={!attendeeToAdd} onClick={addAttendee}>افزودن</Button>
          </div>
          {selectedUsers.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {selectedUsers.map((u) => u && (
                <Chip key={u.id} className="gap-1">
                  {u.name}
                  <button
                    type="button"
                    aria-label={`حذف ${u.name}`}
                    className="text-nx-muted transition hover:text-nx-danger-600"
                    onClick={() => setForm((prev) => ({
                      ...prev, attendeeIds: prev.attendeeIds.filter((id) => id !== u.id),
                    }))}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Chip>
              ))}
            </div>
          )}

          <div className="mt-4 border-t border-nx-border/60 pt-3 dark:border-nx-navy-border/60">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-nx-navy dark:text-white">دعوت مهمان بیرونی</h4>
              <Button
                size="sm"
                variant="secondary"
                icon={Plus}
                onClick={() => setForm((prev) => ({ ...prev, guests: [...prev.guests, { name: '', email: '' }] }))}
              >
                افزودن مهمان
              </Button>
            </div>
            {form.guests.length === 0 ? (
              <p className="text-xs text-nx-muted dark:text-nx-mist">
                مهمان بیرونی با نام و ایمیل دعوت می‌شود و دعوت‌نامه با ایمیل برای او ارسال می‌شود.
              </p>
            ) : (
              <div className="space-y-2">
                {errors.guest ? (
                  <p className="text-[11px] text-nx-danger-600" role="alert">{errors.guest}</p>
                ) : null}
                {form.guests.map((guest, index) => (
                  <div key={index} className="flex flex-wrap items-center gap-2">
                    <input
                      className={`${inputClass} min-w-[120px] flex-1`}
                      placeholder="نام مهمان"
                      value={guest.name}
                      onChange={(e) => setForm((prev) => {
                        const next = [...prev.guests]
                        next[index] = { ...next[index], name: e.target.value }
                        return { ...prev, guests: next }
                      })}
                    />
                    <input
                      className={`${inputClass} min-w-[160px] flex-1`}
                      placeholder="ایمیل مهمان"
                      dir="ltr"
                      type="email"
                      value={guest.email}
                      onChange={(e) => setForm((prev) => {
                        const next = [...prev.guests]
                        next[index] = { ...next[index], email: e.target.value }
                        return { ...prev, guests: next }
                      })}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="حذف مهمان"
                      onClick={() => setForm((prev) => ({
                        ...prev, guests: prev.guests.filter((_, i) => i !== index),
                      }))}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {conflicts.length > 0 && (
          <div className="rounded-lg border border-nx-warning-500/40 bg-nx-warning-50/60 p-2.5 text-xs text-nx-warning-700 dark:bg-nx-warning-900/20 dark:text-nx-warning-300">
            <p className="font-bold">تعارض زمانی:</p>
            <ul className="mt-1 list-disc space-y-0.5 ps-4">
              {conflicts.map((c, idx) => (
                <li key={`${c.event_id}-${idx}`}>
                  «{c.title}» — {formatJalali(c.starts_at)} {persianDigits(localDateParts(c.starts_at).time)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Dialog>
  )
}

type CalendarMetaUser = CalendarMeta['users'][number]
