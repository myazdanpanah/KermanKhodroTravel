import { useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useToast } from '../components/Toast'
import { useAuthStore } from '../store/authStore'
import { useBrandingStore } from '../store/brandingStore'
import { Save, Upload, FileText, Image as ImageIcon, PenTool, Stamp, Building2, CreditCard, User, FolderOpen, Eye, X, LayoutTemplate } from 'lucide-react'
import { toPersianDigits } from '../utils/kpiFormat'
import { inputClass } from '../components/ui'

/**
 * Settings → سربرگ و اطلاعات نامه
 *
 * Everything the letter generator needs lives here: the letterhead text
 * (company identity, banks, manager), the uploaded logo/signature/stamp, and
 * the official Word template. Values are read by the generator from
 * `CompanySettings` — no hard-coded text.
 */

interface BillingSettings {
  company_name: string
  national_id: string
  economic_code: string
  registration_number: string
  address: string
  postal_code: string
  phone: string
  bank_name1: string
  account_number1: string
  shaba_number1: string
  bank_name2: string
  account_number2: string
  shaba_number2: string
  logo_path: string
  signature_path: string
  stamp_path: string
  word_template_path: string
  word_template_subsidiary_path: string
  word_template_credit_path: string
  word_template_plain_path: string
  word_template_subsidiary_plain_path: string
  word_template_credit_plain_path: string
  letterhead_path: string
  letterhead_docx_path: string
  letterhead_config: Record<string, number | boolean | string>
  legal_note: string
  manager_name: string
  manager_position: string
  approved_output_path: string
  logo_url?: string
  signature_url?: string
  stamp_url?: string
  letterhead_url?: string
}

const EMPTY: BillingSettings = {
  company_name: '',
  national_id: '',
  economic_code: '',
  registration_number: '',
  address: '',
  postal_code: '',
  phone: '',
  bank_name1: '',
  account_number1: '',
  shaba_number1: '',
  bank_name2: '',
  account_number2: '',
  shaba_number2: '',
  logo_path: '',
  signature_path: '',
  stamp_path: '',
  word_template_path: '',
  word_template_subsidiary_path: '',
  word_template_credit_path: '',
  word_template_plain_path: '',
  word_template_subsidiary_plain_path: '',
  word_template_credit_plain_path: '',
  letterhead_path: '',
  letterhead_docx_path: '',
  letterhead_config: {
    number_top_mm: 26,
    number_left_mm: 22,
    date_top_mm: 34,
    date_left_mm: 22,
    attachment_top_mm: 42,
    attachment_left_mm: 22,
    body_margin_top_mm: 65,
    body_margin_bottom_mm: 35,
    body_margin_side_mm: 25,
  },
  legal_note: '',
  manager_name: '',
  manager_position: '',
  approved_output_path: '',
}

const LABEL = 'block text-xs font-medium text-slate-700 dark:text-nx-mist mb-1.5'

function Field({
  label,
  value,
  onChange,
  placeholder,
  textarea = false,
  disabled = false,
  hint,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  textarea?: boolean
  disabled?: boolean
  hint?: string
}) {
  return (
    <div>
      <label className={LABEL}>{label}</label>
      {textarea ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={2}
          disabled={disabled}
          className={`${inputClass} resize-none disabled:opacity-60`}
        />
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className={`${inputClass} disabled:opacity-60`}
        />
      )}
      {hint && <p className="mt-1 text-[10px] text-slate-500 dark:text-nx-mist/70">{hint}</p>}
    </div>
  )
}

function AssetUpload({
  title,
  hint,
  icon: Icon,
  currentPath,
  currentUrl,
  accept,
  canEdit,
  onUpload,
  uploading,
  imagePreview = true,
  error,
  shakeKey,
}: {
  title: string
  hint: string
  icon: React.ElementType
  currentPath: string
  currentUrl?: string
  accept: string
  canEdit: boolean
  onUpload: (file: File) => void
  uploading: boolean
  imagePreview?: boolean
  error?: string
  shakeKey?: number
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const fileName = currentPath ? currentPath.split('/').pop() : ''
  const isImage = imagePreview && /\.(png|jpe?g|webp|gif)$/i.test(currentPath || '')

  return (
    <div className="rounded-xl border border-slate-200 dark:border-nx-navy-border bg-slate-50/70 dark:bg-nx-navy p-4 shadow-xs">
      <div className="flex items-center gap-2 mb-2">
        <Icon className="w-4 h-4 text-nx-blue" />
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h4>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-nx-mist/80 mb-3 leading-5">{hint}</p>

      <div className="flex items-center gap-3">
        <div className="w-20 h-16 rounded-lg border border-dashed border-slate-300 dark:border-nx-navy-border bg-white dark:bg-nx-navy-elevated flex items-center justify-center overflow-hidden shrink-0">
          {isImage ? (
            <img src={currentUrl || `/media/${currentPath}`} alt={title} className="max-w-full max-h-full object-contain" />
          ) : (
            <Icon className="w-6 h-6 text-slate-400 dark:text-nx-mist/50" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-slate-600 dark:text-nx-mist truncate" title={currentPath}>
            {fileName || 'فایلی بارگذاری نشده است'}
          </p>
          <button
            key={shakeKey}
            type="button"
            disabled={!canEdit || uploading}
            onClick={() => inputRef.current?.click()}
            className={`mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-50 ${error ? 'animate-nx-shake bg-nx-danger-500/10 text-nx-danger-600' : 'bg-nx-blue/15 text-nx-blue hover:bg-nx-blue/25'}`}
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'در حال بارگذاری…' : 'انتخاب فایل'}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) onUpload(file)
              e.target.value = ''
            }}
          />
          {error ? <p className="mt-1.5 text-[11px] text-nx-danger-600">{error}</p> : null}
        </div>
      </div>
    </div>
  )
}

export default function BillingLetterheadTab() {
  const { toast } = useToast()
  const user = useAuthStore((s) => s.user)
  const canEdit = Boolean(user?.permissions?.manage_settings || user?.role === 'admin' || user?.role === 'ceo')

  const [form, setForm] = useState<BillingSettings>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)
  const [assetError, setAssetError] = useState<{ type: string; message: string } | null>(null)
  const [assetAttempt, setAssetAttempt] = useState(0)
  const [previewModalOpen, setPreviewModalOpen] = useState(false)

  const setCfg = (key: string, value: number) => {
    setForm((prev) => ({
      ...prev,
      letterhead_config: {
        ...(prev.letterhead_config || {}),
        [key]: value,
      },
    }))
  }

  const load = async () => {
    try {
      const res = await api.get('/billing/settings/')
      setForm({ ...EMPTY, ...res.data })
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'خطا در دریافت تنظیمات سربرگ', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const set = (key: keyof BillingSettings) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const save = async () => {
    setSaving(true)
    try {
      const res = await api.put('/billing/settings/', form)
      setForm({ ...EMPTY, ...res.data })
      toast('اطلاعات سربرگ ذخیره شد', 'success')
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'خطا در ذخیره تنظیمات', 'error')
    } finally {
      setSaving(false)
    }
  }

  const uploadAsset = async (type: 'logo' | 'signature' | 'stamp' | 'letterhead', file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setAssetError({ type, message: 'حجم فایل باید کمتر از ۵ مگابایت باشد.' })
      setAssetAttempt((n) => n + 1)
      toast('حجم فایل باید کمتر از ۵ مگابایت باشد', 'error')
      return
    }
    setAssetError(null)
    setUploading(type)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await api.post(`/billing/settings/upload-asset/?type=${type}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setForm((prev) => ({
        ...prev,
        [`${type}_path`]: res.data.path,
        ...(res.data.url ? { [`${type}_url`]: res.data.url } : {}),
      }))
      if (type === 'logo') {
        // The letterhead logo is the system logo: splash, sidebar and favicon.
        await useBrandingStore.getState().load()
      }
      toast('فایل بارگذاری شد', 'success')
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'خطا در بارگذاری فایل', 'error')
    } finally {
      setUploading(null)
    }
  }

  const uploadWordTemplate = async (
    kind: 'debt' | 'subsidiary' | 'credit' | 'letterhead',
    file: File,
    plain = false,
  ) => {
    if (!file.name.toLowerCase().endsWith('.docx')) {
      toast('فقط فایل Word با پسوند .docx پذیرفته می‌شود', 'error')
      return
    }
    setUploading(`word-${kind}${plain ? '-plain' : ''}`)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await api.post(
        `/billing/settings/upload-template/?kind=${kind}${plain ? '&plain=1' : ''}`,
        fd,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      )
      const field = plain
        ? kind === 'debt'
          ? 'word_template_plain_path'
          : kind === 'subsidiary'
            ? 'word_template_subsidiary_plain_path'
            : 'word_template_credit_plain_path'
        : kind === 'debt'
          ? 'word_template_path'
          : kind === 'subsidiary'
            ? 'word_template_subsidiary_path'
            : kind === 'credit'
              ? 'word_template_credit_path'
              : 'letterhead_docx_path'
      setForm((prev) => ({ ...prev, [field]: res.data.path }))
      toast('قالب Word بارگذاری شد و از این پس در سامانه استفاده می‌شود', 'success')
    } catch (err: unknown) {
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast(apiError || 'خطا در بارگذاری قالب Word', 'error')
    } finally {
      setUploading(null)
    }
  }

  if (loading) {
    return <div className="text-sm text-nx-muted dark:text-nx-mist py-10 text-center">در حال بارگذاری…</div>
  }

  return (
    <div className="space-y-5" dir="rtl">
      <div className="rounded-xl border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy-elevated p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-1">
          <FileText className="w-5 h-5 text-nx-blue" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">سربرگ و اطلاعات نامه</h3>
        </div>
        <p className="text-xs text-slate-600 dark:text-nx-mist leading-6">
          این مقادیر همان چیزی است که روی نامه‌ها و صورتحساب‌های تولیدشده چاپ می‌شود؛ هر تغییری
          اینجا بدهید، از دفعهٔ بعد در فایل Word و PDF استفاده می‌شود.
          {!canEdit && ' برای ویرایش، مجوز «مدیریت تنظیمات» لازم است.'}
        </p>
      </div>

      {/* Company identity */}
      <section className="rounded-xl border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <Building2 className="w-4 h-4 text-nx-blue" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">اطلاعات شرکت</h4>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="نام شرکت" value={form.company_name} onChange={set('company_name')} disabled={!canEdit} placeholder="شرکت خدمات مسافرت هوایی …" />
          <Field label="تلفن" value={form.phone} onChange={set('phone')} disabled={!canEdit} placeholder="۰۳۴-۳۱۲۳۴۵۶۷" />
          <Field label="شناسه ملی" value={form.national_id} onChange={set('national_id')} disabled={!canEdit} />
          <Field label="کد اقتصادی" value={form.economic_code} onChange={set('economic_code')} disabled={!canEdit} />
          <Field label="شماره ثبت" value={form.registration_number} onChange={set('registration_number')} disabled={!canEdit} />
          <Field label="کد پستی" value={form.postal_code} onChange={set('postal_code')} disabled={!canEdit} />
          <div className="md:col-span-2">
            <Field label="آدرس" value={form.address} onChange={set('address')} disabled={!canEdit} textarea placeholder="نشانی کامل برای درج در سربرگ" />
          </div>
        </div>
      </section>

      {/* Banks */}
      <section className="rounded-xl border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <CreditCard className="w-4 h-4 text-nx-blue" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">اطلاعات بانکی</h4>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <p className="md:col-span-2 text-[11px] text-slate-500 dark:text-nx-mist/80">حساب اول</p>
          <Field label="نام بانک ۱" value={form.bank_name1} onChange={set('bank_name1')} disabled={!canEdit} placeholder="ملت" />
          <Field label="شماره حساب ۱" value={form.account_number1} onChange={set('account_number1')} disabled={!canEdit} />
          <div className="md:col-span-2">
            <Field label="شماره شبا ۱" value={form.shaba_number1} onChange={set('shaba_number1')} disabled={!canEdit} placeholder="IR..." />
          </div>

          <p className="md:col-span-2 text-[11px] text-slate-500 dark:text-nx-mist/80 mt-2">حساب دوم (اختیاری)</p>
          <Field label="نام بانک ۲" value={form.bank_name2} onChange={set('bank_name2')} disabled={!canEdit} placeholder="سامان" />
          <Field label="شماره حساب ۲" value={form.account_number2} onChange={set('account_number2')} disabled={!canEdit} />
          <div className="md:col-span-2">
            <Field label="شماره شبا ۲" value={form.shaba_number2} onChange={set('shaba_number2')} disabled={!canEdit} placeholder="IR..." />
          </div>
        </div>
      </section>

      {/* Manager */}
      <section className="rounded-xl border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <User className="w-4 h-4 text-nx-blue" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">امضاکنندهٔ نامه</h4>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="نام مدیر" value={form.manager_name} onChange={set('manager_name')} disabled={!canEdit} />
          <Field label="سمت" value={form.manager_position} onChange={set('manager_position')} disabled={!canEdit} placeholder="مدیر امور اداری و مالی" />
          <div className="md:col-span-2">
            <Field
              label="متن پانویس قانونی"
              value={form.legal_note}
              onChange={set('legal_note')}
              disabled={!canEdit}
              textarea
              hint="در انتهای هر سه اعلامیه (بدهی، زیرمجموعه و بستانکاری) چاپ می‌شود."
            />
          </div>
        </div>
      </section>

      {/* Assets */}
      <section className="rounded-xl border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <ImageIcon className="w-4 h-4 text-nx-blue" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">فایل‌های سربرگ</h4>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <AssetUpload
            title="لوگو"
            hint="PNG یا JPG با پس‌زمینهٔ شفاف پیشنهاد می‌شود (حداکثر ۳ مگابایت)."
            icon={ImageIcon}
            currentPath={form.logo_path}
            currentUrl={form.logo_url}
            accept="image/png,image/jpeg,image/webp"
            canEdit={canEdit}
            uploading={uploading === 'logo'}
            error={assetError?.type === 'logo' ? assetError.message : undefined}
            shakeKey={assetAttempt}
            onUpload={(file) => uploadAsset('logo', file)}
          />
          <AssetUpload
            title="امضای مدیر"
            hint="تصویر امضا با پس‌زمینهٔ شفاف؛ پایین نامه درج می‌شود."
            icon={PenTool}
            currentPath={form.signature_path}
            accept="image/png,image/jpeg,image/webp"
            canEdit={canEdit}
            uploading={uploading === 'signature'}
            error={assetError?.type === 'signature' ? assetError.message : undefined}
            shakeKey={assetAttempt}
            onUpload={(file) => uploadAsset('signature', file)}
          />
          <AssetUpload
            title="مهر شرکت"
            hint="تصویر مهر رسمی؛ کنار امضا چاپ می‌شود."
            icon={Stamp}
            currentPath={form.stamp_path}
            accept="image/png,image/jpeg,image/webp"
            canEdit={canEdit}
            uploading={uploading === 'stamp'}
            error={assetError?.type === 'stamp' ? assetError.message : undefined}
            shakeKey={assetAttempt}
            onUpload={(file) => uploadAsset('stamp', file)}
          />
          <AssetUpload
            title="قالب Word — اعلامیه بدهی (اصلی)"
            hint="فایل .docx با placeholderهای {{ letter_date }}، {{ letter_number }}، {{ payer }}، {{ period_range }}، {{ service_type }} و {{ total_debt }}."
            icon={FileText}
            currentPath={form.word_template_path}
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            canEdit={canEdit}
            uploading={uploading === 'word-debt'}
            imagePreview={false}
            onUpload={(file) => uploadWordTemplate('debt', file)}
          />
          <AssetUpload
            title="قالب Word — اعلامیه بدهی (شرکت زیرمجموعه)"
            hint="همان placeholderها به‌اضافهٔ {{ subsidiary }} برای نام شرکت زیرمجموعه."
            icon={FileText}
            currentPath={form.word_template_subsidiary_path}
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            canEdit={canEdit}
            uploading={uploading === 'word-subsidiary'}
            imagePreview={false}
            onUpload={(file) => uploadWordTemplate('subsidiary', file)}
          />
          <AssetUpload
            title="قالب Word — اعلامیه بستانکاری"
            hint="placeholderها: {{ total_credit }} به‌جای مبلغ بدهی. اگر خالی باشد، قالب داخلی سیستم استفاده می‌شود."
            icon={FileText}
            currentPath={form.word_template_credit_path}
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            canEdit={canEdit}
            uploading={uploading === 'word-credit'}
            imagePreview={false}
            onUpload={(file) => uploadWordTemplate('credit', file)}
          />
          <AssetUpload
            title="قالب Word بدون سربرگ — اعلامیه بدهی (اصلی)"
            hint="نسخه خام برای دریافت نامه بدون سربرگ، امضا و مهر. همان placeholderهای قالب رسمی. اگر خالی باشد، نامه خام داخلی تولید می‌شود."
            icon={FileText}
            currentPath={form.word_template_plain_path}
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            canEdit={canEdit}
            uploading={uploading === 'word-debt-plain'}
            imagePreview={false}
            onUpload={(file) => uploadWordTemplate('debt', file, true)}
          />
          <AssetUpload
            title="قالب Word بدون سربرگ — اعلامیه بدهی (شرکت زیرمجموعه)"
            hint="نسخه خام برای دریافت نامه بدون سربرگ، امضا و مهر. همان placeholderها به‌اضافهٔ {{ subsidiary }}."
            icon={FileText}
            currentPath={form.word_template_subsidiary_plain_path}
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            canEdit={canEdit}
            uploading={uploading === 'word-subsidiary-plain'}
            imagePreview={false}
            onUpload={(file) => uploadWordTemplate('subsidiary', file, true)}
          />
          <AssetUpload
            title="قالب Word بدون سربرگ — اعلامیه بستانکاری"
            hint="نسخه خام برای دریافت نامه بدون سربرگ، امضا و مهر. placeholderها: {{ total_credit }}."
            icon={FileText}
            currentPath={form.word_template_credit_plain_path}
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            canEdit={canEdit}
            uploading={uploading === 'word-credit-plain'}
            imagePreview={false}
            onUpload={(file) => uploadWordTemplate('credit', file, true)}
          />
          <AssetUpload
            title="تصویر سربرگ رسمی نامه اداری (A4)"
            hint="تصویر سربرگ رسمی آژانس کرمان خودرو با رزولوشن بالا (PNG یا JPG تا ۵ مگابایت). متن، تاریخ و شماره نامه روی این سربرگ چاپ می‌شوند."
            icon={FileText}
            currentPath={form.letterhead_path}
            currentUrl={form.letterhead_url}
            accept="image/png,image/jpeg,image/webp"
            canEdit={canEdit}
            uploading={uploading === 'letterhead'}
            onUpload={(file) => uploadAsset('letterhead', file)}
          />
          <AssetUpload
            title="قالب Word — سربرگ نامه رسمی اداری"
            hint="فایل .docx با placeholderهای {{ letter_date }}، {{ letter_number }}، {{ recipient }} و {{ body }}."
            icon={FileText}
            currentPath={form.letterhead_docx_path}
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            canEdit={canEdit}
            uploading={uploading === 'word-letterhead'}
            imagePreview={false}
            onUpload={(file) => uploadWordTemplate('letterhead', file)}
          />
        </div>
      </section>

      {/* Letterhead Coordinates & Placeholders Config */}
      <section className="rounded-xl border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <LayoutTemplate className="w-4 h-4 text-nx-blue" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              تنظیمات جانمایی شماره، تاریخ و حاشیه‌های سربرگ نامه (A4)
            </h4>
          </div>
          <button
            type="button"
            onClick={() => setPreviewModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-nx-blue/40 bg-nx-blue/10 text-xs font-bold text-nx-blue hover:bg-nx-blue/20 transition shadow-xs"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>پیش‌نمایش زنده سربرگ روی ابعاد A4</span>
          </button>
        </div>
        <p className="text-xs text-slate-600 dark:text-nx-mist mb-4 leading-6">
          موقعیت دقیق قرارگیری شماره نامه، تاریخ، پیوست و حاشیه‌های شروع و پایان متن نامه را بر حسب میلی‌متر (mm) متناسب با طراحی سربرگ رسمی آژانس تنظیم فرمایید.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          <div>
            <label className={LABEL}>فاصله شماره نامه از بالای برگه (mm):</label>
            <input
              type="number"
              min={5}
              max={100}
              value={Number(form.letterhead_config?.number_top_mm ?? 26)}
              onChange={(e) => setCfg('number_top_mm', Number(e.target.value))}
              disabled={!canEdit}
              className={inputClass}
            />
          </div>
          <div>
            <label className={LABEL}>فاصله شماره نامه از سمت چپ برگه (mm):</label>
            <input
              type="number"
              min={5}
              max={150}
              value={Number(form.letterhead_config?.number_left_mm ?? 22)}
              onChange={(e) => setCfg('number_left_mm', Number(e.target.value))}
              disabled={!canEdit}
              className={inputClass}
            />
          </div>
          <div>
            <label className={LABEL}>فاصله تاریخ نامه از بالای برگه (mm):</label>
            <input
              type="number"
              min={5}
              max={100}
              value={Number(form.letterhead_config?.date_top_mm ?? 34)}
              onChange={(e) => setCfg('date_top_mm', Number(e.target.value))}
              disabled={!canEdit}
              className={inputClass}
            />
          </div>
          <div>
            <label className={LABEL}>فاصله تاریخ نامه از سمت چپ برگه (mm):</label>
            <input
              type="number"
              min={5}
              max={150}
              value={Number(form.letterhead_config?.date_left_mm ?? 22)}
              onChange={(e) => setCfg('date_left_mm', Number(e.target.value))}
              disabled={!canEdit}
              className={inputClass}
            />
          </div>
          <div>
            <label className={LABEL}>فاصله پیوست از بالای برگه (mm):</label>
            <input
              type="number"
              min={5}
              max={120}
              value={Number(form.letterhead_config?.attachment_top_mm ?? 42)}
              onChange={(e) => setCfg('attachment_top_mm', Number(e.target.value))}
              disabled={!canEdit}
              className={inputClass}
            />
          </div>
          <div>
            <label className={LABEL}>فاصله پیوست از سمت چپ برگه (mm):</label>
            <input
              type="number"
              min={5}
              max={150}
              value={Number(form.letterhead_config?.attachment_left_mm ?? 22)}
              onChange={(e) => setCfg('attachment_left_mm', Number(e.target.value))}
              disabled={!canEdit}
              className={inputClass}
            />
          </div>
          <div>
            <label className={LABEL}>حاشیه شروع متن نامه از بالا (Margin Top mm):</label>
            <input
              type="number"
              min={30}
              max={150}
              value={Number(form.letterhead_config?.body_margin_top_mm ?? 65)}
              onChange={(e) => setCfg('body_margin_top_mm', Number(e.target.value))}
              disabled={!canEdit}
              className={inputClass}
            />
          </div>
          <div>
            <label className={LABEL}>حاشیه انتهای متن نامه از پایین (Margin Bottom mm):</label>
            <input
              type="number"
              min={15}
              max={100}
              value={Number(form.letterhead_config?.body_margin_bottom_mm ?? 35)}
              onChange={(e) => setCfg('body_margin_bottom_mm', Number(e.target.value))}
              disabled={!canEdit}
              className={inputClass}
            />
          </div>
          <div>
            <label className={LABEL}>حاشیه طرفین برگه (Side Margin mm):</label>
            <input
              type="number"
              min={10}
              max={60}
              value={Number(form.letterhead_config?.body_margin_side_mm ?? 25)}
              onChange={(e) => setCfg('body_margin_side_mm', Number(e.target.value))}
              disabled={!canEdit}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      {/* Output path */}
      <section className="rounded-xl border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <FolderOpen className="w-4 h-4 text-nx-blue" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">مسیر ذخیرهٔ فایل‌های تأییدشده</h4>
        </div>
        <Field
          label="مسیر (اختیاری)"
          value={form.approved_output_path}
          onChange={set('approved_output_path')}
          disabled={!canEdit}
          placeholder="پیش‌فرض: media/approved"
          hint="فایل‌ها همیشه در دیتابیس هم ذخیره می‌شوند؛ این مسیر فقط محل نسخهٔ دیسکی است."
        />
      </section>

      {canEdit && (
        <div className="flex justify-end">
          <button
            onClick={save}
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-nx-blue text-white text-sm font-medium hover:brightness-110 transition disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'در حال ذخیره…' : 'ذخیرهٔ اطلاعات سربرگ'}
          </button>
        </div>
      )}

      {/* Live A4 Letterhead Preview Modal */}
      {previewModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm animate-fadeIn overflow-y-auto"
          dir="rtl"
        >
          <div className="flex max-h-[95vh] w-full max-w-4xl flex-col rounded-2xl bg-slate-100 dark:bg-nx-surface border border-slate-300 dark:border-nx-border shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-nx-border bg-white dark:bg-nx-surface-raised">
              <div className="flex items-center gap-2">
                <LayoutTemplate className="w-4 h-4 text-nx-blue" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  پیش‌نمایش زنده جانمایی سربرگ رسمی روی برگه A4
                </h4>
              </div>
              <button aria-label="بستن پیش‌نمایش سربرگ"
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-200 dark:hover:bg-nx-surface"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-300/80 dark:bg-slate-950 flex justify-center">
              <div
                className="relative bg-white text-slate-900 shadow-2xl"
                style={{
                  width: '210mm',
                  minHeight: '297mm',
                  fontFamily: 'Vazirmatn, Tahoma, sans-serif',
                  boxSizing: 'border-box',
                  paddingTop: `${form.letterhead_config?.body_margin_top_mm ?? 65}mm`,
                  paddingBottom: `${form.letterhead_config?.body_margin_bottom_mm ?? 35}mm`,
                  paddingLeft: `${form.letterhead_config?.body_margin_side_mm ?? 25}mm`,
                  paddingRight: `${form.letterhead_config?.body_margin_side_mm ?? 25}mm`,
                }}
              >
                {/* Background image preview if uploaded */}
                {form.letterhead_path && (
                  <div
                    className="absolute inset-0 pointer-events-none z-0"
                    style={{
                      backgroundImage: `url(${form.letterhead_url || `/media/${form.letterhead_path}`})`,
                      backgroundSize: '100% 100%',
                      backgroundPosition: 'center',
                      backgroundRepeat: 'no-repeat',
                    }}
                  />
                )}

                {/* Default Header if no background uploaded */}
                {!form.letterhead_path && (
                  <header
                    className="absolute top-0 left-0 right-0 border-b-2 border-slate-800 pb-3"
                    style={{
                      paddingTop: '16mm',
                      paddingLeft: `${form.letterhead_config?.body_margin_side_mm ?? 25}mm`,
                      paddingRight: `${form.letterhead_config?.body_margin_side_mm ?? 25}mm`,
                    }}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        {form.logo_path && (
                          <img
                            src={form.logo_url || `/media/${form.logo_path}`}
                            alt="لوگو"
                            className="h-14 w-auto max-w-[120px] object-contain"
                          />
                        )}
                        <div>
                          <h1 className="text-sm font-black text-slate-900">
                            {form.company_name || 'شرکت خدمات مسافرت هوایی، جهانگردی و زیارتی کرمان خودرو'}
                          </h1>
                          <p className="text-[10px] font-semibold text-slate-600 mt-0.5">
                            سامانه اتوماسیون و مکاتبات اداری
                          </p>
                        </div>
                      </div>
                      <div className="text-center pt-2">
                        <span className="text-xs font-bold text-slate-700">« به نام خدا »</span>
                      </div>
                      <div className="w-24" />
                    </div>
                  </header>
                )}

                {/* Simulated Meta Box Positioned by Coordinates */}
                <div
                  className="absolute z-10 text-xs"
                  style={{
                    top: `${form.letterhead_config?.number_top_mm ?? 26}mm`,
                    left: `${form.letterhead_config?.number_left_mm ?? 22}mm`,
                    minWidth: '55mm',
                    direction: 'rtl',
                    lineHeight: '1.8',
                  }}
                >
                  <div className="flex items-center justify-between text-[11pt]">
                    <span className="font-bold text-slate-800 ml-2">شماره:</span>
                    <span
                      dir="ltr"
                      className="font-mono font-bold text-slate-900"
                      style={{ unicodeBidi: 'isolate', display: 'inline-block' }}
                    >
                      {toPersianDigits('1405/ص/000041')}
                    </span>
                  </div>
                  <div
                    className="flex items-center justify-between text-[11pt]"
                    style={{
                      marginTop: `${Math.max(
                        0,
                        (Number(form.letterhead_config?.date_top_mm ?? 34)) -
                          (Number(form.letterhead_config?.number_top_mm ?? 26)) -
                          6,
                      )}mm`,
                    }}
                  >
                    <span className="font-bold text-slate-800 ml-2">تاریخ:</span>
                    <span className="font-semibold text-slate-900">{toPersianDigits('1405/09/08')}</span>
                  </div>
                  <div
                    className="flex items-center justify-between text-[11pt]"
                    style={{
                      marginTop: `${Math.max(
                        0,
                        (Number(form.letterhead_config?.attachment_top_mm ?? 42)) -
                          (Number(form.letterhead_config?.date_top_mm ?? 34)) -
                          6,
                      )}mm`,
                    }}
                  >
                    <span className="font-bold text-slate-800 ml-2">پیوست:</span>
                    <span className="font-semibold text-slate-900">دارد ({toPersianDigits('1')} برگ)</span>
                  </div>
                </div>

                {/* Simulated Body */}
                <div className="relative z-10 space-y-4 text-justify text-[12pt] leading-[2.1] text-slate-900">
                  <p className="font-bold">به: مدیریت محترم سازمان / شرکت ...</p>
                  <p className="font-bold border-b border-slate-300 pb-1">موضوع: معرفی‌نامه و اعلام خدمات مسافرتی</p>
                  <p style={{ textIndent: '12mm' }}>
                    با سلام و احترام، بدین‌وسیله به استحضار می‌رساند این متن جهت نمونه‌گیری و سنجش دقت جانمایی حاشیه‌ها، سربرگ و فیلدهای شماره و تاریخ روی ابعاد استاندارد برگه A4 طراحی گردیده است. شما می‌توانید با تغییر اعداد در فرم تنظیمات، موقعیت قرارگیری را دقیقاً منطبق بر سربرگ چاپی خود تراز فرمایید.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
