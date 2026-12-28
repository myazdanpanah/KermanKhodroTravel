import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../api/client'
import { apiErrorMessage } from '../../lib/apiError'
import { confirmAction } from '../../components/ConfirmDialog'
import { useToast } from '../../components/Toast'
import { useAuthStore } from '../../store/authStore'
import JalaliDateInput from '../../components/JalaliDateInput'
import { isoToJalali, formatJalali, todayIso } from '../../lib/jalali'
import { INPUT, TD, TH, THEAD, TR, rial, toPersianDigits, type Payer } from './shared'

// The Jalali picker draws its own label at 14px/semibold, so every plain field
// on this form uses the same label instead of a smaller, lighter one.
const LABEL = 'block text-sm font-[650] text-slate-600 dark:text-nx-mist mb-1.5'

/** A field-level error message under its control; it shakes once on each failed submit. */
function FieldError({ message, shakeKey }: { message?: string; shakeKey: number }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!message || !ref.current) return
    ref.current.classList.remove('animate-nx-shake')
    void ref.current.offsetWidth
    ref.current.classList.add('animate-nx-shake')
  }, [message, shakeKey])
  if (!message) return null
  return <p ref={ref} className="mt-1 text-[11px] text-nx-danger-600">{message}</p>
}
import { Button, ComboBox, FilterTabs, PageHeader, Progress, StatusPill, Surface, TableLoading, Dialog } from '../../components/ui'
import {
  FileSpreadsheet, Plus, Send, CheckCircle2, XCircle, Download, Trash2,
  PencilLine, Save, Eye,
} from 'lucide-react'

type ServiceKey = 'flight' | 'train' | 'hotel' | 'service'

const SERVICES: { key: ServiceKey; label: string; field: 'flight_data' | 'train_data' | 'hotel_data' | 'service_data' }[] = [
  { key: 'flight', label: 'پرواز', field: 'flight_data' },
  { key: 'train', label: 'قطار', field: 'train_data' },
  { key: 'hotel', label: 'هتل', field: 'hotel_data' },
  { key: 'service', label: 'خدمات', field: 'service_data' },
]

type FieldType = 'text' | 'passenger' | 'money' | 'number' | 'date'

interface ManualField {
  key: string
  label: string
  type: FieldType
  required?: boolean
}

// Every column of the three Excel layouts, so a manual row is indistinguishable
// from an uploaded one.
const MANUAL_FIELDS: Record<ServiceKey, ManualField[]> = {
  flight: [
    { key: 'قرارداد', label: 'شماره قرارداد', type: 'text' },
    { key: 'نام مسافر', label: 'نام مسافر', type: 'passenger', required: true },
    { key: 'مسیر', label: 'مسیر', type: 'text' },
    { key: 'شماره بلیط', label: 'شماره بلیط', type: 'text' },
    { key: 'تاریخ پرواز', label: 'تاریخ پرواز', type: 'date' },
    { key: 'بدهکار', label: 'بدهکار', type: 'money' },
    { key: 'بستانکار', label: 'بستانکار', type: 'money' },
  ],
  train: [
    { key: 'قرارداد', label: 'شماره قرارداد', type: 'text' },
    { key: 'نام مسافر', label: 'نام مسافر', type: 'passenger', required: true },
    { key: 'مسیر', label: 'مسیر', type: 'text' },
    { key: 'شماره بلیط', label: 'شماره بلیط', type: 'text' },
    { key: 'تاریخ قطار', label: 'تاریخ قطار', type: 'date' },
    { key: 'بدهکار', label: 'بدهکار', type: 'money' },
    { key: 'بستانکار', label: 'بستانکار', type: 'money' },
  ],
  hotel: [
    { key: 'قرارداد', label: 'شماره قرارداد', type: 'text' },
    { key: 'نام مسافر', label: 'نام مسافر', type: 'passenger', required: true },
    { key: 'هتل', label: 'هتل', type: 'text' },
    { key: 'نوع اتاق', label: 'نوع اتاق', type: 'text' },
    { key: 'تعداد نفرات', label: 'تعداد نفرات', type: 'number' },
    { key: 'تاریخ ورود', label: 'تاریخ ورود', type: 'date' },
    { key: 'تاریخ خروج', label: 'تاریخ خروج', type: 'date' },
    { key: 'بدهکار', label: 'بدهکار', type: 'money' },
    { key: 'بستانکار', label: 'بستانکار', type: 'money' },
  ],
  service: [
    { key: 'قرارداد', label: 'شماره قرارداد', type: 'text' },
    { key: 'نام مسافر', label: 'نام مسافر', type: 'passenger', required: true },
    { key: 'شرح خدمات', label: 'شرح خدمات', type: 'text' },
    { key: 'تاریخ', label: 'تاریخ', type: 'date' },
    { key: 'توضیحات', label: 'توضیحات', type: 'text' },
    { key: 'بدهکار', label: 'بدهکار', type: 'money' },
    { key: 'بستانکار', label: 'بستانکار', type: 'money' },
  ],
}

type Block = { columns: string[]; rows: Record<string, unknown>[]; totals: Record<string, number> }
const EMPTY_BLOCK: Block = { columns: [], rows: [], totals: {} }
const EMPTY_BLOCKS: Record<ServiceKey, Block> = { flight: EMPTY_BLOCK, train: EMPTY_BLOCK, hotel: EMPTY_BLOCK, service: EMPTY_BLOCK }

/** Service names are matched loosely: Arabic yeh/kaf, ZWNJ and spacing all differ. */
const normalizeServiceName = (value: string): string =>
  value
    .replace(/\u064a/g, '\u06cc')
    .replace(/\u0643/g, '\u06a9')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

interface ApprovalFile {
  id: number
  service_type: string
  file_name: string
}

interface Approval {
  id: number
  requester?: number
  requester_name: string
  requester_username?: string
  payer_code: string
  payer_name: string
  service_type: string
  letter_number: string
  letter_date?: string
  service_letters?: Record<string, string>
  service_category?: string
  period_range: string
  service_data?: Record<string, any>[]
  flight_data?: Record<string, any>[]
  train_data?: Record<string, any>[]
  hotel_data?: Record<string, any>[]
  payment_reminder_at?: string | null
  created_at?: string
  rejection_reason?: string
  status: 'pending' | 'approved' | 'rejected'
  status_display: string
  generation_error: string
  files: ApprovalFile[]
}

interface ServiceCategory {
  id: number
  name: string
  code: string
  parent: number | null
  is_active: boolean
}

const statusTone = (status: string): 'info' | 'danger' | 'warning' =>
  status === 'approved' ? 'info' : status === 'rejected' ? 'danger' : 'warning'

const isMoneyCol = (colName: string): boolean => {
  const normalized = colName.trim().toLowerCase()
  if (
    normalized === 'ردیف' ||
    normalized === 'row' ||
    normalized === 'id' ||
    normalized === 'index' ||
    normalized.includes('شماره') ||
    normalized.includes('کد') ||
    normalized.includes('قرارداد') ||
    normalized.includes('تعداد') ||
    normalized.includes('بلیت') ||
    normalized.includes('بلیط') ||
    normalized.includes('اتاق') ||
    normalized.includes('شناسه') ||
    normalized.includes('تاریخ')
  ) {
    return false
  }
  return (
    normalized.includes('بدهکار') ||
    normalized.includes('بستانکار') ||
    normalized.includes('مانده') ||
    normalized.includes('مبلغ') ||
    normalized.includes('قیمت') ||
    normalized.includes('هزینه') ||
    normalized.includes('خالص') ||
    normalized.includes('ناخالص') ||
    normalized.includes('مالیات') ||
    normalized.includes('عوارض') ||
    normalized.includes('تخفیف') ||
    normalized.includes('کارمزد') ||
    normalized.includes('کمیسیون') ||
    normalized.includes('ریال')
  )
}

const formatTableCell = (colName: string, val: unknown): string => {
  if (val == null || val === '') return '—'
  if (isMoneyCol(colName)) {
    const numVal = typeof val === 'number' ? val : Number(String(val).replace(/,/g, ''))
    if (!isNaN(numVal)) {
      return rial(numVal)
    }
  }
  return toPersianDigits(String(val))
}

export default function BillingIssuePage() {
  const { toast } = useToast()
  const user = useAuthStore((s) => s.user)
  const privileged = user?.role === 'ceo' || user?.role === 'admin'
  const canIssue = privileged || Boolean(user?.permissions?.issue)
  const canApprove = privileged || Boolean(user?.permissions?.approve)

  const [payers, setPayers] = useState<Payer[]>([])
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [categories, setCategories] = useState<ServiceCategory[]>([])
  const [passengers, setPassengers] = useState<string[]>([])
  // The services catalog feeds the «شرح خدمات» dropdown of the manual editor.
  const serviceCatalog = useMemo(
    () => categories.filter((category) => category.is_active).map((category) => category.name),
    [categories]
  )
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [previewApproval, setPreviewApproval] = useState<Approval | null>(null)
  // Messages for the fields that failed the last submit; the field turns red.
  const [errors, setErrors] = useState<{ payer?: string; dates?: string; range?: string }>({})
  const [attempt, setAttempt] = useState(0)

  const previewTotal = useMemo(() => {
    if (!previewApproval) return 0
    let totalDebt = 0
    let totalCredit = 0
    for (const blockKey of ['flight_data', 'train_data', 'hotel_data', 'service_data'] as const) {
      const rows = (previewApproval[blockKey] as Record<string, any>[]) || []
      for (const r of rows) {
        const parseNum = (v: any) => {
          if (typeof v === 'number') return v
          if (!v) return 0
          const s = String(v).replace(/[^\d.-]/g, '')
          const n = Number(s)
          return isNaN(n) ? 0 : n
        }
        const debt = parseNum(r['بدهکار'] ?? r['مانده'] ?? r['مبلغ'])
        const credit = parseNum(r['بستانکار'])
        totalDebt += debt
        totalCredit += credit
      }
    }
    const net = totalDebt - totalCredit
    return net > 0 ? net : totalDebt
  }, [previewApproval])

  // Arriving from a notification: ?request=<id> points at the approval row.
  const [searchParams] = useSearchParams()
  const focusedRequest = searchParams.get('request')
  const rowRefs = useRef<Record<number, HTMLTableRowElement | null>>({})

  useEffect(() => {
    if (!focusedRequest) return
    const row = rowRefs.current[Number(focusedRequest)]
    if (row) row.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusedRequest, approvals])

  const [payerCode, setPayerCode] = useState('')
  const [letterNumber, setLetterNumber] = useState('')
  const [letterDate, setLetterDate] = useState(todayIso())
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [reminderDate, setReminderDate] = useState('')
  const [reminderTime, setReminderTime] = useState('09:00')
  const [serviceCategoryId, setServiceCategoryId] = useState('')
  const [activeService, setActiveService] = useState<ServiceKey>('flight')
  const [blocks, setBlocks] = useState<Record<ServiceKey, Block>>(EMPTY_BLOCKS)
  const [uploading, setUploading] = useState<ServiceKey | null>(null)

  // Manual row editor — a grid, so several passengers can be entered at once.
  const [manualOpen, setManualOpen] = useState(false)
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const [draftRows, setDraftRows] = useState<Record<string, string>[]>([])
  // Inline editing of an uploaded or manually added row (same table, no new panel).
  const [editingRow, setEditingRow] = useState<number | null>(null)
  const [editDraft, setEditDraft] = useState<Record<string, string>>({})

  const startJalali = useMemo(() => isoToJalali(startDate), [startDate])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [payersRes, approvalsRes, categoriesRes, passengersRes] = await Promise.all([
        api.get('/billing/payers/'),
        api.get('/billing/approvals/'),
        api.get('/billing/service-categories/'),
        api.get('/billing/passengers/'),
      ])
      setPayers(payersRes.data)
      setApprovals(approvalsRes.data)
      setCategories(categoriesRes.data)
      setPassengers(passengersRes.data)
    } catch {
      toast('خطا در دریافت اطلاعات صدور', 'error')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!payerCode) {
      setLetterNumber('')
      return
    }
    api
      .get('/billing/next-letter/', {
        params: { payer_code: payerCode, year: isoToJalali(startDate)?.year ?? '' },
      })
      .then((res) => setLetterNumber(res.data.letter_number))
      .catch(() => setLetterNumber(''))
  }, [payerCode, startDate])

  // The service type is derived from what was actually uploaded.
  const uploadedLabels = SERVICES.filter((service) => blocks[service.key].rows.length > 0).map((service) => {
    if (service.key !== 'service') return service.label
    const category = categories.find((item) => String(item.id) === serviceCategoryId)
    if (category?.name) return category.name
    const rowNames = Array.from(
      new Set(
        blocks.service.rows
          .map((row) => String(row['شرح خدمات'] || '').trim())
          .filter(Boolean)
      )
    )
    return rowNames.length ? rowNames.slice(0, 3).join('، ') : service.label
  })
  const serviceType = uploadedLabels.join('، ')

  // A batch may mix flight, hotel and service workbooks: each file is typed by
  // the server from its own columns and merged into its block, so one approval
  // produces one invoice and one letter per service.
  const uploadExcels = async (files: File[]) => {
    setUploading(activeService)
    const merged: Record<ServiceKey, { columns: string[]; rows: Record<string, unknown>[] }> = {
      flight: { columns: [], rows: [] },
      train: { columns: [], rows: [] },
      hotel: { columns: [], rows: [] },
      service: { columns: [], rows: [] },
    }
    const labels: string[] = []
    let failures = 0

    for (const file of files) {
      try {
        const fd = new FormData()
        fd.append('file', file)
        const up = await api.post('/billing/upload/excel/', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        const detected = (up.data.detected_type || activeService) as ServiceKey
        const processed = await api.post('/billing/process/excel/', {
          tmp_id: up.data.tmp_id,
          type: detected,
        })
        merged[detected].columns = processed.data.columns
        merged[detected].rows.push(...processed.data.rows)
        labels.push(`${SERVICES.find((item) => item.key === detected)?.label || detected}: ${processed.data.rows.length} ردیف`)
      } catch (err: unknown) {
        failures += 1
        const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
        toast(`${file.name}: ${apiError || 'خطای خواندن فایل'}`, 'error')
      }
    }

    setBlocks((prev) => {
      const next = { ...prev }
      for (const key of SERVICES.map((service) => service.key)) {
        if (merged[key].rows.length === 0) continue
        const existing = prev[key]
        const rows = [...existing.rows, ...merged[key].rows].map((row, index) => ({ ...row, ردیف: index + 1 }))
        next[key] = {
          columns: merged[key].columns.length ? merged[key].columns : existing.columns,
          rows,
          totals: {},
        }
      }
      return next
    })
    if (labels.length) toast(`خوانده شد — ${labels.join('، ')}`, 'success')
    if (failures && labels.length === 0) toast('هیچ فایلی خوانده نشد', 'error')
    setUploading(null)
  }

  const clearBlock = (service: ServiceKey) =>
    setBlocks((prev) => ({ ...prev, [service]: { ...EMPTY_BLOCK } }))

  const blockTotals = (service: ServiceKey) => {
    const rows = blocks[service].rows
    const debt = rows.reduce((sum, row) => sum + Number(row['بدهکار'] || 0), 0)
    const credit = rows.reduce((sum, row) => sum + Number(row['بستانکار'] || 0), 0)
    return { debt, credit, balance: debt - credit }
  }

  const openManualEditor = () => {
    // Start with three blank lines: the common case is a group, not one person.
    setDraftRows([{}, {}, {}])
    setManualOpen(true)
  }

  const blankRow = (): Record<string, string> =>
    Object.fromEntries(MANUAL_FIELDS[activeService].map((field) => [field.key, '']))

  const addDraftRow = () => setDraftRows((rows) => [...rows, blankRow()])

  const setDraftCell = (index: number, key: string, value: string) =>
    setDraftRows((rows) => rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)))

  const removeDraftRow = (index: number) =>
    setDraftRows((rows) => rows.filter((_, i) => i !== index))

  // Convert between a stored row (canonical Excel columns) and the friendly
  // draft fields of the editor, so an uploaded row edits exactly like a manual one.
  const draftFromRow = (service: ServiceKey, row: Record<string, unknown>): Record<string, string> => {
    const draft: Record<string, string> = {}
    for (const field of MANUAL_FIELDS[service]) {
      draft[field.key] = row[field.key] == null ? '' : String(row[field.key])
    }
    if (service === 'hotel') {
      const range = String(row['تاریخ ورود و خروج'] || '')
      const checkIn = range.match(/ورود:\s*([^\s]+)/)
      const checkOut = range.match(/خروج:\s*([^\s]+)/)
      if (checkIn && checkIn[1] !== '—') draft['تاریخ ورود'] = checkIn[1]
      if (checkOut && checkOut[1] !== '—') draft['تاریخ خروج'] = checkOut[1]
    }
    return draft
  }

  const rowFromDraft = (service: ServiceKey, draft: Record<string, string>): Record<string, unknown> => {
    const row: Record<string, unknown> = {}
    for (const field of MANUAL_FIELDS[service]) {
      const raw = String(draft[field.key] || '').trim()
      if (field.type === 'money' || field.type === 'number') {
        row[field.key] = Number(raw.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))) || 0
      } else {
        row[field.key] = raw
      }
    }
    if (service === 'hotel') {
      row['تاریخ ورود و خروج'] = `ورود: ${row['تاریخ ورود'] || '—'}  خروج: ${row['تاریخ خروج'] || '—'}`
      delete row['تاریخ ورود']
      delete row['تاریخ خروج']
      row['تعداد نفرات'] = Number(row['تعداد نفرات'] || 1)
    }
    row['مانده'] = Number(row['بدهکار'] || 0) - Number(row['بستانکار'] || 0)
    return row
  }

  const startEditRow = (index: number) => {
    setEditingRow(index)
    setEditDraft(draftFromRow(activeService, blocks[activeService].rows[index] as Record<string, unknown>))
  }

  const saveEditRow = () => {
    if (editingRow === null) return
    const missing = MANUAL_FIELDS[activeService].find(
      (field) => field.required && !String(editDraft[field.key] || '').trim()
    )
    if (missing) {
      toast(`${missing.label} را وارد کنید`, 'error')
      return
    }
    const updated = rowFromDraft(activeService, editDraft)
    const target = editingRow
    setBlocks((prev) => {
      const rows = prev[activeService].rows.map((row, i) =>
        i === target ? ({ ...updated, ردیف: i + 1 } as Record<string, unknown>) : row
      )
      return { ...prev, [activeService]: { ...prev[activeService], rows, totals: {} } }
    })
    setEditingRow(null)
    setEditDraft({})
    toast('ردیف ویرایش شد', 'success')
  }

  const commitDrafts = async () => {
    const fields = MANUAL_FIELDS[activeService]
    const filled = draftRows.filter((row) => Object.values(row).some((value) => String(value || '').trim()))
    if (filled.length === 0) {
      toast('حداقل یک ردیف را پر کنید', 'error')
      return
    }
    for (const [index, draft] of filled.entries()) {
      const missing = fields.find((field) => field.required && !String(draft[field.key] || '').trim())
      if (missing) {
        toast(`ردیف ${index + 1}: ${missing.label} را وارد کنید`, 'error')
        return
      }
    }

    // A typed service must land on an existing catalog entry when it matches one
    // and be added to the catalog when it does not, so free text never drifts
    // into a parallel list of near-duplicate services.
    const resolvedNames = new Map<string, string>()
    if (activeService === 'service') {
      for (const category of categories) resolvedNames.set(normalizeServiceName(category.name), category.name)
      const unknown = new Set<string>()
      for (const draft of filled) {
        const raw = String(draft['شرح خدمات'] || '').trim()
        if (raw && !resolvedNames.has(normalizeServiceName(raw))) unknown.add(raw)
      }
      const created: string[] = []
      const failed: string[] = []
      for (const name of unknown) {
        try {
          const res = await api.post('/billing/service-categories/', { name, code: '' })
          const savedName = String(res.data?.name || name)
          resolvedNames.set(normalizeServiceName(name), savedName)
          created.push(savedName)
        } catch {
          failed.push(name)
        }
      }
      if (created.length) {
        toast(`خدمت جدید به فهرست خدمات اضافه شد: ${created.join('، ')}`, 'success')
        api
          .get('/billing/service-categories/')
          .then((res) => setCategories(res.data))
          .catch(() => {})
      }
      if (failed.length) toast(`ثبت خدمت جدید ناموفق بود: ${failed.join('، ')}`, 'error')
    }
    const resolved = filled.map((draft) =>
      activeService === 'service' && draft['شرح خدمات']
        ? {
            ...draft,
            'شرح خدمات':
              resolvedNames.get(normalizeServiceName(String(draft['شرح خدمات']))) || String(draft['شرح خدمات']).trim(),
          }
        : draft
    )
    const newRows = resolved.map((draft) => rowFromDraft(activeService, draft))

    setBlocks((prev) => {
      const current = prev[activeService]
      const rows: Record<string, unknown>[] = [...current.rows, ...newRows].map((item, index) => ({ ...item, ردیف: index + 1 }))
      return {
        ...prev,
        [activeService]: {
          columns: current.columns.length ? current.columns : defaultColumns(activeService),
          rows,
          totals: {},
        },
      }
    })
    setDraftRows([{}, {}, {}])
    setManualOpen(false)
    toast(`${newRows.length} ردیف به جدول اضافه شد`, 'success')
  }

  const removeManualRow = (service: ServiceKey, index: number) => {
    setBlocks((prev) => {
      const rows = prev[service].rows.filter((_, i) => i !== index).map((item, i) => ({ ...item, ردیف: i + 1 }))
      return { ...prev, [service]: { ...prev[service], rows } }
    })
  }

  const periodRange =
    startDate && endDate ? `از ${formatJalali(startDate)} تا ${formatJalali(endDate)}` : ''

  const submit = async (approveNow: boolean) => {
    const next: typeof errors = {}
    if (!payerCode) next.payer = 'شرکت طرف حساب را انتخاب کنید.'
    if (!letterDate) next.dates = 'تاریخ نامه را انتخاب کنید.'
    else if (!startDate || !endDate) next.dates = 'تاریخ شروع و تاریخ پایان را انتخاب کنید.'
    else if (endDate < startDate) next.range = 'تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.'
    setErrors(next)
    setAttempt((value) => value + 1)
    if (next.payer || next.dates || next.range) {
      toast(next.payer || next.dates || next.range || '', 'error')
      return
    }
    if (!serviceType) {
      toast('حداقل یک فایل یا ردیف خدمت لازم است', 'error')
      return
    }
    setSaving(true)
    try {
      const payer = payers.find((p) => p.code === payerCode)
      const res = await api.post('/billing/approvals/', {
        payer_code: payerCode,
        payer_name: payer?.name || '',
        service_type: serviceType,
        letter_number: letterNumber,
        letter_date: formatJalali(letterDate),
        service_category: categories.find((item) => String(item.id) === serviceCategoryId)?.name || '',
        start_day: startJalali?.day || 1,
        end_day: isoToJalali(endDate)?.day || 1,
        month: startJalali ? String(startJalali.month) : '',
        year: startJalali?.year || 0,
        period_range: periodRange,
        flight_data: blocks.flight.rows,
        train_data: blocks.train.rows,
        hotel_data: blocks.hotel.rows,
        service_data: blocks.service.rows,
        payment_reminder_at: reminderDate ? new Date(`${reminderDate}T${reminderTime || '09:00'}:00`).toISOString() : null,
      })
      toast('درخواست صدور ثبت شد', 'success')

      if (approveNow) {
        await api.post(`/billing/approvals/${res.data.id}/approve/`, {})
        toast('تأیید شد و فایل‌ها تولید شدند', 'success')
      }
      setBlocks({ flight: { ...EMPTY_BLOCK }, train: { ...EMPTY_BLOCK }, hotel: { ...EMPTY_BLOCK }, service: { ...EMPTY_BLOCK } })
      setServiceCategoryId('')
      setReminderDate('')
      void load()
    } catch (err: unknown) {
      const data = (err as { response?: { data?: { error?: string } } })?.response?.data
      toast(data?.error || 'خطا در ثبت درخواست', 'error')
    } finally {
      setSaving(false)
    }
  }

  const downloadFile = async (file: { id: number; file_name: string }) => {
    try {
      const res = await api.get(`/billing/files/${file.id}/download/`, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([res.data]))
      const link = document.createElement('a')
      link.href = url
      link.download = file.file_name
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'دانلود فایل ناموفق بود؛ دوباره تلاش کنید.', 'error')
    }
  }

  const act = async (id: number, action: 'approve' | 'reject') => {
    const reason = action === 'reject' ? window.prompt('دلیل رد درخواست:') || '' : ''
    if (action === 'reject' && !reason) return
    try {
      await api.post(`/billing/approvals/${id}/${action}/`, action === 'reject' ? { reason } : {})
      toast(action === 'approve' ? 'درخواست تأیید و فایل‌ها تولید شد' : 'درخواست رد شد', 'success')
      void load()
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'خطا در انجام عملیات', 'error')
    }
  }

  const removeApproval = async (id: number) => {
    const ok = await confirmAction({
      message: 'این درخواست حذف شود؟ شماره نامهٔ آن آزاد می‌شود و در صدور بعدی قابل استفاده است.',
    })
    if (!ok) return
    try {
      await api.delete(`/billing/approvals/${id}/`)
      toast('درخواست حذف شد و شماره آزاد شد', 'success')
      void load()
    } catch (err: unknown) {
      toast(apiErrorMessage(err, 'خطا در حذف درخواست'), 'error')
    }
  }

  const active = blocks[activeService]
  const displayColumns = active.columns.length ? active.columns : defaultColumns(activeService)
  const totals = blockTotals(activeService)

  if (!canIssue && !canApprove) {
    return <div className="p-10 text-center text-sm text-nx-muted dark:text-nx-mist">برای صدور صورت‌حساب مجوز لازم است.</div>
  }

  return (
    <div className="space-y-4" dir="rtl">
      <PageHeader
        title="صدور صورت‌حساب"
        subtitle="ثبت فروش خدمات، محاسبهٔ مانده و تولید اعلامیهٔ رسمی"
        icon={Plus}
      />

      <Surface className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="md:col-span-2">
            <label className={`${LABEL} ${errors.payer ? 'text-nx-danger-600 dark:text-nx-danger-300' : ''}`}>
              شرکت طرف حساب
            </label>
            <ComboBox
              ariaLabel="شرکت طرف حساب"
              placeholder="انتخاب شرکت…"
              value={payerCode}
              onChange={(value) => {
                setPayerCode(value)
                if (errors.payer) setErrors((prev) => ({ ...prev, payer: undefined }))
              }}
              items={payers.map((p) => ({ value: p.code, label: `${p.code} — ${p.name}` }))}
            />
            <FieldError message={errors.payer} shakeKey={attempt} />
          </div>
          <div>
            <label className={`${LABEL}`}>شماره نامه</label>
            <input value={letterNumber} readOnly className={INPUT} placeholder="YYYY/CODE/NNNNN" />
          </div>
          <div>
            <JalaliDateInput label="تاریخ نامه" value={letterDate} onChange={setLetterDate} />
            <FieldError message={errors.dates} shakeKey={attempt} />
          </div>
          <JalaliDateInput label="تاریخ شروع *" value={startDate} onChange={setStartDate} />
          <div>
            <JalaliDateInput label="تاریخ پایان *" value={endDate} onChange={setEndDate} />
            <FieldError message={errors.range} shakeKey={attempt} />
          </div>
          <JalaliDateInput label="یادآور پیگیری پرداخت (اختیاری)" value={reminderDate} onChange={setReminderDate} />
          {reminderDate && (
            <div>
              <label className={`${LABEL}`}>ساعت یادآور پرداخت</label>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className={INPUT}
              />
            </div>
          )}
          <div className="md:col-span-2">
            <label className={`${LABEL}`}>نوع خدمت (از فایل تعیین می‌شود)</label>
            <input readOnly value={serviceType} className={INPUT} placeholder="هنوز فایلی بارگذاری نشده است" />
          </div>
          {blocks.service.rows.length > 0 && (
            <div className="md:col-span-2">
              <label className={`${LABEL}`}>دستهٔ خدمت (برای نام‌گذاری دقیق)</label>
              <ComboBox
                ariaLabel="دستهٔ خدمت"
                placeholder="خدمات (عمومی)"
                value={serviceCategoryId}
                onChange={setServiceCategoryId}
                items={[
                  { value: '', label: 'خدمات (عمومی)' },
                  ...categories
                    .filter((c) => c.is_active)
                    .map((c) => ({ value: String(c.id), label: c.name })),
                ]}
              />
            </div>
          )}
        </div>

        <div className="border-b border-nx-border pb-3 dark:border-nx-navy-border">
          <FilterTabs
            label="نوع خدمت"
            value={activeService}
            onChange={(value) => {
              setActiveService(value as ServiceKey)
              setEditingRow(null)
              setEditDraft({})
            }}
            items={SERVICES.map((service) => ({
              value: service.key,
              label:
                blocks[service.key].rows.length > 0
                  ? `${service.label} (${toPersianDigits(blocks[service.key].rows.length)})`
                  : service.label,
            }))}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            icon={FileSpreadsheet}
            loading={Boolean(uploading)}
            disabled={Boolean(uploading)}
            onClick={() => uploadInputRef.current?.click()}
          >
            {uploading ? 'در حال خواندن…' : 'بارگذاری اکسل (چند فایل هم‌زمان)'}
          </Button>
          <input
            ref={uploadInputRef}
            type="file"
            accept=".xlsx,.xls"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || [])
              if (files.length) void uploadExcels(files)
              e.target.value = ''
            }}
          />
          <Button variant="secondary" onClick={openManualEditor} icon={PencilLine} className="py-2.5">
            افزودن دستی خدمت
          </Button>
          {active.rows.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => clearBlock(activeService)} className="text-nx-danger-600 dark:text-nx-danger-300">
              <Trash2 className="h-3.5 w-3.5" /> پاک کردن ردیف‌ها
            </Button>
          )}
          {active.rows.length > 0 && (
            <span className="text-xs text-nx-muted dark:text-nx-mist">
              بدهکاری: <strong className="text-nx-navy dark:text-white">{rial(totals.debt)}</strong>
              {' '}— بستانکاری: <strong className="text-nx-navy dark:text-white">{rial(totals.credit)}</strong>
              {' '}— مانده: <strong className="text-nx-navy dark:text-white">{rial(totals.balance)}</strong>
            </span>
          )}
        </div>

        {uploading && (
          <Progress className="w-full" aria-label="در حال خواندن فایل‌های اکسل" />
        )}

        {active.rows.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-nx-border dark:border-nx-navy-border">
            <table className="w-full min-w-[720px] text-xs">
              <thead className={THEAD}>
                <tr>
                  {displayColumns.map((column) => (
                    <th key={column} className="whitespace-nowrap px-3 py-2 text-right font-medium">{column}</th>
                  ))}
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {active.rows.slice(0, 100).map((row, index) =>
                  editingRow === index ? (
                    <tr key={index} className={`${TR} bg-white/60 dark:bg-white/5`}>
                      <td colSpan={displayColumns.length} className="px-3 py-3">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
                          {MANUAL_FIELDS[activeService].map((field) => (
                            <div key={field.key} className="min-w-0">
                              <label className="mb-1 block text-[11px] font-medium text-nx-muted dark:text-nx-mist">
                                {field.label}{field.required ? ' *' : ''}
                              </label>
                              {field.type === 'passenger' || field.key === 'شرح خدمات' ? (
                                <ComboBox
                                  ariaLabel={field.label}
                                  placeholder={field.label}
                                  value={editDraft[field.key] || ''}
                                  onChange={(value) => setEditDraft((prev) => ({ ...prev, [field.key]: value }))}
                                  onInputChange={(text) => setEditDraft((prev) => ({ ...prev, [field.key]: text }))}
                                  allowCustom
                                  className="w-full"
                                  items={(field.type === 'passenger' ? passengers : serviceCatalog).map((name) => ({ value: name, label: name }))}
                                />
                              ) : (
                                <input
                                  type={field.type === 'money' || field.type === 'number' ? 'number' : 'text'}
                                  value={editDraft[field.key] || ''}
                                  onChange={(e) => setEditDraft((prev) => ({ ...prev, [field.key]: e.target.value }))}
                                  placeholder={field.type === 'date' ? '1404/03/02' : undefined}
                                  className={`${INPUT} w-full min-w-0`}
                                  dir={field.type === 'money' || field.type === 'number' || field.type === 'date' ? 'ltr' : 'rtl'}
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <div className="flex items-center gap-1">
                          <Button size="sm" icon={Save} onClick={saveEditRow}>
                            ثبت
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingRow(null)
                              setEditDraft({})
                            }}
                          >
                            انصراف
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr key={index} className={TR}>
                      {displayColumns.map((column) => (
                        <td key={column} className="whitespace-nowrap px-3 py-2 text-nx-navy dark:text-nx-mist">
                          {formatTableCell(column, row[column])}
                        </td>
                      ))}
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => startEditRow(index)}
                            aria-label="ویرایش ردیف"
                            title="ویرایش ردیف"
                            className="text-nx-blue"
                          >
                            <PencilLine className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeManualRow(activeService, index)}
                            aria-label="حذف ردیف"
                            className="text-nx-danger-600 dark:text-nx-danger-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end gap-3">
          {canIssue && (
            <Button variant="secondary" onClick={() => void submit(false)} disabled={saving} icon={Send} className="py-2.5">
              ثبت و ارسال برای تأیید
            </Button>
          )}
          {canApprove && (
            <Button onClick={() => void submit(true)} disabled={saving} icon={CheckCircle2} className="px-6 py-2.5">
              ثبت، تأیید و صدور
            </Button>
          )}
        </div>
      </Surface>

      <Surface padding="none" className="overflow-x-auto">
        <div className="border-b border-nx-border px-4 py-3 text-sm font-semibold text-nx-navy dark:border-nx-navy-border dark:text-white">درخواست‌های صدور</div>
        <table className="w-full min-w-[760px] text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={`${TH} text-right`}>شماره نامه</th>
              <th className={`${TH} text-right`}>شرکت</th>
              <th className={`${TH} text-right`}>نوع خدمت</th>
              <th className={`${TH} text-right`}>بازه</th>
              <th className={`${TH} text-right`}>وضعیت</th>
              <th className={`${TH} text-right`}>فایل‌ها</th>
              <th className={TH} />
            </tr>
          </thead>
          <tbody>
            {loading && <TableLoading colSpan={7} />}
            {!loading && approvals.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-xs text-nx-muted dark:text-nx-mist">درخواستی ثبت نشده است.</td></tr>}
            {approvals.map((approval) => (
              <tr
                key={approval.id}
                ref={(el) => {
                  rowRefs.current[approval.id] = el
                }}
                className={`${TR} ${
                  String(approval.id) === focusedRequest ? 'bg-nx-blue/10 ring-1 ring-inset ring-nx-blue/60' : ''
                }`}
              >
                <td className={`${TD} font-medium text-nx-navy dark:text-white`} dir="ltr">
                  {approval.service_letters && Object.keys(approval.service_letters).length > 0
                    ? Object.entries(approval.service_letters).map(([key, letter]) => (
                        <div key={key} className="text-[11px]">
                          {letter}
                          <span className="mr-1 text-nx-muted dark:text-nx-mist">({SERVICES.find((s) => s.key === key)?.label || key})</span>
                        </div>
                      ))
                    : approval.letter_number || '—'}
                </td>
                <td className={`${TD} text-nx-navy dark:text-nx-mist`}>{approval.payer_name}</td>
                <td className={`${TD} text-nx-navy dark:text-nx-mist`}>{approval.service_type}</td>
                <td className={`${TD} text-nx-navy dark:text-nx-mist`}>{approval.period_range}</td>
                <td className={TD}>
                  <StatusPill tone={statusTone(approval.status)}>{approval.status_display}</StatusPill>
                </td>
                <td className={TD}>
                  <div className="flex flex-wrap gap-2">
                    {approval.files
                      .filter((file) => !file.file_name.toLowerCase().startsWith('invoice_'))
                      .map((file) => (
                        <button
                          key={file.id}
                          onClick={() => void downloadFile(file)}
                          className="inline-flex items-center gap-1 text-[11px] text-nx-blue hover:underline"
                        >
                          <Download className="w-3 h-3" /> {file.file_name}
                        </button>
                      ))}
                    {approval.files.filter((file) => !file.file_name.toLowerCase().startsWith('invoice_')).length === 0 && (
                      <span className="text-[11px] text-nx-muted dark:text-nx-mist/60">—</span>
                    )}
                  </div>
                  {approval.generation_error && <p className="mt-1 text-[10px] text-rose-500 dark:text-rose-400">{approval.generation_error}</p>}
                </td>
                <td className={TD}>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setPreviewApproval(approval)}
                      title="مشاهده ریز اطلاعات"
                      className="text-nx-blue"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    {approval.status === 'pending' && canApprove && (
                      <>
                        <Button variant="ghost" size="sm" onClick={() => void act(approval.id, 'approve')} title="تأیید و صدور" className="text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => void act(approval.id, 'reject')} title="رد" className="text-nx-danger-600 dark:text-nx-danger-300">
                          <XCircle className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    {approval.status === 'pending' && (canApprove || approval.requester === user?.id) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void removeApproval(approval.id)}
                        title="حذف درخواست"
                        aria-label="حذف درخواست"
                        className="text-nx-danger-600 hover:bg-nx-danger-100 dark:text-nx-danger-300 dark:hover:bg-nx-danger-900/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>

      <Dialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        title={`افزودن دستی خدمت — ${SERVICES.find((s) => s.key === activeService)?.label}`}
        size="lg"
        className="nx-dialog-studio"
      >
            <p className="mb-4 text-sm leading-6 text-nx-navy/80 dark:text-nx-mist">ردیف‌ها مثل ردیف‌های اکسل به همان جدول اضافه و با ثبت درخواست در دیتابیس ذخیره می‌شوند. در فهرست‌های کشویی می‌توانید نام تازه را دستی تایپ کنید و همان نام ذخیره می‌شود.</p>

            <div className="overflow-x-auto rounded-xl border border-nx-border dark:border-nx-navy-border">
              <table className="w-full min-w-[980px] text-sm">
                <thead className={THEAD}>
                  <tr>
                    <th className="px-3 py-3 text-right font-medium">#</th>
                    {MANUAL_FIELDS[activeService].map((field) => (
                      <th key={field.key} className="px-3 py-3 text-right text-sm font-semibold whitespace-nowrap">
                        {field.label}{field.required ? ' *' : ''}
                      </th>
                    ))}
                    <th className="px-3 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {draftRows.map((draft, index) => (
                    <tr key={index} className={TR}>
                      <td className="px-3 py-2.5 text-sm text-nx-muted dark:text-nx-mist">{index + 1}</td>
                      {MANUAL_FIELDS[activeService].map((field) => (
                        <td key={field.key} className="px-2 py-2.5">
                          {field.type === 'passenger' || field.key === 'شرح خدمات' ? (
                            <ComboBox
                              ariaLabel={field.label}
                              placeholder={field.label}
                              value={draft[field.key] || ''}
                              onChange={(value) => setDraftCell(index, field.key, value)}
                              onInputChange={(text) => setDraftCell(index, field.key, text)}
                              allowCustom
                              className="min-w-[150px] text-sm"
                              items={(field.type === 'passenger' ? passengers : serviceCatalog).map((name) => ({
                                value: name,
                                label: name,
                              }))}
                            />
                          ) : (
                            <input
                              type={field.type === 'money' || field.type === 'number' ? 'number' : 'text'}
                              value={draft[field.key] || ''}
                              onChange={(e) => setDraftCell(index, field.key, e.target.value)}
                              placeholder={field.type === 'date' ? '1404/03/02' : undefined}
                              className={`${INPUT} min-w-[120px] text-sm py-2.5`}
                              dir={field.type === 'money' || field.type === 'number' || field.type === 'date' ? 'ltr' : 'rtl'}
                            />
                          )}
                        </td>
                      ))}
                      <td className="px-2 py-2.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeDraftRow(index)}
                          aria-label="حذف ردیف"
                          className="text-nx-danger-600 dark:text-nx-danger-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {activeService === 'service' && (
              <p className="mt-3 text-xs leading-6 text-nx-muted dark:text-nx-mist">
                «شرح خدمات» را از فهرست خدمات انتخاب کنید؛ اگر نام تازه‌ای بنویسید، هنگام ثبت به فهرست خدمات سامانه اضافه می‌شود و دفعهٔ بعد پیشنهاد داده می‌شود. دستهٔ انتخابی صفحه به‌عنوان نوع صورت‌حساب استفاده می‌شود.
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="secondary" onClick={addDraftRow} icon={Plus}>
                  ردیف جدید
                </Button>
                <p className="text-xs text-nx-muted dark:text-nx-mist">هر تعداد مسافر را می‌توانید در یک نشست وارد کنید؛ مانده خودکار محاسبه می‌شود.</p>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setManualOpen(false)}>بستن</Button>
                <Button onClick={() => void commitDrafts()} icon={Save}>
                  ثبت ردیف‌ها
                </Button>
              </div>
            </div>
      </Dialog>
      {/* Approval Detail Preview Card Modal (before approve/reject) */}
      {previewApproval && (
        <Dialog
          open
          onOpenChange={(next) => { if (!next) setPreviewApproval(null) }}
          size="lg"
          className="nx-dialog-wide"
          title={
            <span className="flex flex-col gap-0.5">
              <span className="text-base font-bold">جزئیات درخواست صدور صورت‌حساب — {previewApproval.payer_name}</span>
              <span className="text-[11px] font-normal text-nx-muted dark:text-nx-mist">
                شماره نامه: <span className="font-mono">{previewApproval.letter_number || '—'}</span>
                {' • '}کد شرکت: <span className="font-mono">{previewApproval.payer_code}</span>
                {' • '}نوع خدمت: {previewApproval.service_type}
                {' • '}دوره: {previewApproval.period_range}
              </span>
            </span>
          }
          footer={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {previewApproval.status === 'pending' && (canApprove || previewApproval.requester === user?.id) && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const id = previewApproval.id
                      setPreviewApproval(null)
                      void removeApproval(id)
                    }}
                    className="text-nx-danger-600 dark:text-nx-danger-300"
                  >
                    <Trash2 className="h-4 w-4" /> حذف درخواست
                  </Button>
                  {canApprove && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const id = previewApproval.id
                          setPreviewApproval(null)
                          void act(id, 'reject')
                        }}
                        className="border-nx-danger-500 text-nx-danger-600 hover:bg-nx-danger-100 dark:border-nx-danger-500/40 dark:text-nx-danger-300 dark:hover:bg-nx-danger-900/40"
                      >
                        <XCircle className="h-4 w-4" /> رد درخواست
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          const id = previewApproval.id
                          setPreviewApproval(null)
                          void act(id, 'approve')
                        }}
                      >
                        <CheckCircle2 className="h-4 w-4" /> تأیید و صدور صورت‌حساب
                      </Button>
                    </>
                  )}
                </>
              )}
              <Button variant="secondary" size="sm" onClick={() => setPreviewApproval(null)}>
                بستن
              </Button>
            </div>
          }
        >
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="rounded-xl border border-nx-border bg-white/35 p-3 dark:border-white/5 dark:bg-white/5">
                  <span className="block text-nx-muted dark:text-nx-mist">صادرکننده / درخواست‌کننده</span>
                  <span className="mt-1 block font-semibold text-nx-navy dark:text-white">
                    {previewApproval.requester_name || previewApproval.requester_username || '—'}
                  </span>
                </div>
                <div className="rounded-xl border border-nx-border bg-white/35 p-3 dark:border-white/5 dark:bg-white/5">
                  <span className="block text-nx-muted dark:text-nx-mist">تاریخ ثبت</span>
                  <span className="mt-1 block font-semibold text-nx-navy dark:text-white">
                    {previewApproval.created_at ? formatJalali(previewApproval.created_at) : '—'}
                  </span>
                </div>
                <div className="rounded-xl border border-nx-border bg-white/35 p-3 dark:border-white/5 dark:bg-white/5">
                  <span className="block text-nx-muted dark:text-nx-mist">یادآور پیگیری پرداخت</span>
                  <span className="mt-1 block font-semibold text-nx-navy dark:text-white">
                    {previewApproval.payment_reminder_at ? formatJalali(previewApproval.payment_reminder_at) : 'تنظیم نشده'}
                  </span>
                </div>
                <div className="rounded-xl border border-nx-border bg-white/35 p-3 dark:border-white/5 dark:bg-white/5">
                  <span className="block text-nx-muted dark:text-nx-mist">جمع کل / مبلغ نهایی</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 mt-1 block">
                    {rial(previewTotal)}
                  </span>
                </div>
                <div className="rounded-xl border border-nx-border bg-white/35 p-3 dark:border-white/5 dark:bg-white/5">
                  <span className="block text-nx-muted dark:text-nx-mist">وضعیت</span>
                  <span className="mt-1 inline-block">
                    <StatusPill tone={statusTone(previewApproval.status)}>{previewApproval.status_display}</StatusPill>
                  </span>
                </div>
              </div>

              {(['flight_data', 'train_data', 'hotel_data', 'service_data'] as const).map((blockKey) => {
                const rows = previewApproval[blockKey] || []
                if (!rows.length) return null
                const blockTitle =
                  blockKey === 'flight_data'
                    ? 'ردیف‌های پرواز'
                    : blockKey === 'train_data'
                      ? 'ردیف‌های قطار'
                      : blockKey === 'hotel_data'
                        ? 'ردیف‌های هتل'
                        : 'ردیف‌های خدمات'
                const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r))))
                return (
                  <div key={blockKey} className="overflow-hidden rounded-xl border border-nx-border dark:border-nx-navy-border">
                    <div className="bg-white/45 px-4 py-2 text-xs font-bold text-nx-navy dark:bg-white/5 dark:text-white">
                      {blockTitle} ({rows.length} ردیف)
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-white/30 text-nx-muted dark:bg-white/5 dark:text-nx-mist">
                          <tr>
                            {cols.map((c) => (
                              <th key={c} className="whitespace-nowrap px-3 py-2 text-right font-semibold">{c}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-nx-border/70 dark:divide-white/5">
                          {rows.map((r, rIdx) => (
                            <tr key={rIdx} className="hover:bg-white/40 dark:hover:bg-white/5">
                              {cols.map((c) => (
                                <td key={c} className="whitespace-nowrap px-3 py-2 text-nx-navy dark:text-slate-200">
                                  {formatTableCell(c, r[c])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              })}
            </div>
        </Dialog>
      )}
    </div>
  )
}

function defaultColumns(service: ServiceKey): string[] {
  return {
    flight: ['ردیف', 'قرارداد', 'نام مسافر', 'مسیر', 'شماره بلیت', 'تاریخ پرواز', 'بدهکار', 'بستانکار', 'مانده'],
    train: ['ردیف', 'قرارداد', 'نام مسافر', 'مسیر', 'شماره بلیت', 'تاریخ قطار', 'بدهکار', 'بستانکار', 'مانده'],
    hotel: ['ردیف', 'قرارداد', 'نام مسافر', 'هتل', 'نوع اتاق', 'تعداد نفرات', 'تاریخ ورود و خروج', 'بدهکار', 'بستانکار', 'مانده'],
    service: ['ردیف', 'قرارداد', 'نام مسافر', 'شرح خدمات', 'تاریخ', 'توضیحات', 'بدهکار', 'بستانکار', 'مانده'],
  }[service]
}
