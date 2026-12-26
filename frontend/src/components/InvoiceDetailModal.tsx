import { useState, useEffect, useRef } from 'react'
import {
  Download,
  Calendar,
  Building2,
  Tag,
  Printer,
  FileText,
  Layers,
  UserCheck,
  CheckCircle2,
} from 'lucide-react'
import { Spinner } from 'glisse'
import api from '../api/client'
import { useToast } from './Toast'
import { printCardElement } from '../utils/printCard'
import { Button, Dialog } from './ui'

export interface InvoiceItemDetail {
  id: number
  service_type?: string
  passenger_name?: string
  destination?: string
  hotel_name?: string
  ticket_number?: string
  room_type?: string
  contract_number?: string
  guest_count?: number
  item_date?: string
  description?: string
  debt_amount?: number
  credit_amount?: number
  amount?: number
}

export interface InvoiceFullDetail {
  id: number | string
  letter_number: string
  payer: string
  payer_code: string
  invoice_type: string
  amount: number
  issue_date?: string
  issue_date_jalali?: string
  period_range?: string
  description?: string
  requester_name?: string
  approved_by_name?: string
  items_count?: number
  items?: InvoiceItemDetail[]
  pdf_url?: string
  letter_url?: string
}

interface InvoiceDetailModalProps {
  invoiceIdOrCode: string | number
  onClose: () => void
  initialData?: Partial<InvoiceFullDetail>
}

const toPersianDigits = (n: number | string) =>
  String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])

const formatRials = (val: number | string) => {
  const num = Number(val) || 0
  return toPersianDigits(num.toLocaleString('fa-IR')) + ' ریال'
}

const formatTomans = (val: number | string) => {
  const num = Math.floor((Number(val) || 0) / 10)
  return toPersianDigits(num.toLocaleString('fa-IR')) + ' تومان'
}

export default function InvoiceDetailModal({
  invoiceIdOrCode,
  onClose,
  initialData,
}: InvoiceDetailModalProps) {
  const [data, setData] = useState<InvoiceFullDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const { toast } = useToast()
  const cardPrintRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true

    const fetchDetail = async () => {
      setLoading(true)
      try {
        // Try preview entity endpoint first
        let res
        try {
          res = await api.get(`/messaging/entities/preview/invoice/${invoiceIdOrCode}/`)
        } catch {
          // Fallback to billing invoice endpoint if ID is numeric
          if (!isNaN(Number(invoiceIdOrCode))) {
            res = await api.get(`/billing/invoices/${invoiceIdOrCode}/`)
          }
        }

        if (active && res?.data) {
          setData(res.data)
        }
      } catch {
        if (active && initialData) {
          setData(initialData as InvoiceFullDetail)
        } else {
          toast('خطا در دریافت جزئیات صورت‌حساب', 'error')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    if (invoiceIdOrCode) {
      fetchDetail()
    }

    return () => {
      active = false
    }
  }, [invoiceIdOrCode, initialData, toast])

  const invoice = data || (initialData as InvoiceFullDetail)

  const downloadPdf = async () => {
    if (!invoice?.id) return
    try {
      const endpoint = `/billing/invoices/${invoice.id}/download-pdf/`
      const res = await api.get(endpoint, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `صورت‌حساب_${invoice.invoice_type || 'مالی'}_${String(invoice.letter_number).replace(/\//g, '-')}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      toast('صورت‌حساب PDF دانلود شد', 'success')
    } catch {
      toast('دانلود صورت‌حساب ناموفق بود', 'error')
    }
  }

  const downloadLetter = async (plain = false) => {
    if (!invoice?.id) return
    try {
      const endpoint = `/billing/invoices/${invoice.id}/download-letter/${plain ? '?mode=plain' : ''}`
      const res = await api.get(endpoint, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([res.data]))
      const link = document.createElement('a')
      link.href = url
      link.download = `نامه_${plain ? 'خام' : 'رسمی'}_${invoice.invoice_type || 'مالی'}_${String(invoice.letter_number).replace(/\//g, '-')}.docx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      toast(plain ? 'نامه خام (Word) دانلود شد' : 'نامه رسمی (Word) دانلود شد', 'success')
    } catch {
      toast(plain ? 'دانلود نامه خام ناموفق بود' : 'دانلود نامه رسمی ناموفق بود', 'error')
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => { if (!next) onClose() }}
      size="lg"
      className="nx-dialog-wide"
      title={
        <span className="flex flex-col gap-0.5">
          <span className="text-[10px] font-semibold text-nx-muted dark:text-nx-mist">
            شناسنامه و کارت صورت‌حساب مالی{' '}
            <span dir="ltr">#{toPersianDigits(invoice?.letter_number || '')}</span>
          </span>
          <span className="text-base font-bold">{invoice?.payer || 'صورت‌حساب خدمات'}</span>
        </span>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              icon={Printer}
              onClick={() => printCardElement(cardPrintRef.current, `صورت‌حساب ${invoice?.letter_number || ''}`)}
            >
              چاپ کارت
            </Button>
            <Button icon={Download} onClick={downloadPdf}>دانلود فایل PDF رسمی</Button>
            <Button variant="secondary" icon={FileText} onClick={() => void downloadLetter(false)}>
              نامه با سربرگ و امضا و مهر
            </Button>
            <Button variant="secondary" icon={FileText} onClick={() => void downloadLetter(true)}>
              نامه خام
            </Button>
          </div>
          <Button variant="secondary" onClick={onClose}>بستن کارت</Button>
        </div>
      }
    >
        <div ref={cardPrintRef} className="space-y-5">
          {loading && !invoice ? (
            <div className="flex flex-col items-center gap-3 py-20 text-center text-nx-muted dark:text-nx-mist">
              <Spinner size="md" aria-label="در حال بارگذاری جزئیات صورت‌حساب" />
              <p className="text-xs">در حال بارگذاری جزئیات صورت‌حساب…</p>
            </div>
          ) : (
            <>
              {/* Key Specifications Grid */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/45 bg-white/45 p-3.5 text-xs dark:border-white/10 dark:bg-white/5 sm:grid-cols-4">
                <div className="space-y-1">
                  <span className="text-nx-muted dark:text-nx-mist text-[11px] flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5" />
                    شرکت طرف‌حساب:
                  </span>
                  <p className="text-sm font-bold text-nx-navy dark:text-white truncate">
                    {invoice?.payer || '—'}
                  </p>
                  {invoice?.payer_code && (
                    <span className="text-[10px] text-slate-400 font-medium">
                      کد: {toPersianDigits(invoice.payer_code)}
                    </span>
                  )}
                  <span className="text-[11px] text-slate-500 dark:text-nx-mist flex items-center gap-1 pt-0.5">
                    <UserCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    صادرکننده: <strong className="text-slate-700 dark:text-slate-200">{invoice?.requester_name || '—'}</strong>
                  </span>
                  {invoice?.approved_by_name && (
                    <span className="text-[11px] text-slate-500 dark:text-nx-mist flex items-center gap-1 pt-0.5">
                      <CheckCircle2 className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      تأییدکننده: <strong className="text-slate-700 dark:text-slate-200">{invoice.approved_by_name}</strong>
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <span className="text-nx-muted dark:text-nx-mist text-[11px] flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5" />
                    نوع خدمت:
                  </span>
                  <p className="text-sm font-bold text-nx-navy dark:text-white">
                    {invoice?.invoice_type || 'خدمات رفاهی و اقامتی'}
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="text-nx-muted dark:text-nx-mist text-[11px] flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    تاریخ صدور:
                  </span>
                  <p className="text-sm font-bold text-nx-navy dark:text-white">
                    {toPersianDigits(invoice?.issue_date_jalali || invoice?.issue_date || '—')}
                  </p>
                  {invoice?.period_range && (
                    <span className="text-[10px] text-slate-400 block truncate" title={invoice.period_range}>
                      بازه: {toPersianDigits(invoice.period_range)}
                    </span>
                  )}
                </div>

                <div className="space-y-1 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 p-2.5 rounded-xl">
                  <span className="text-emerald-700 dark:text-emerald-300 text-[10px] font-bold block">
                    مبلغ کل صورت‌حساب:
                  </span>
                  <p className="font-bold text-emerald-800 dark:text-emerald-200 text-sm">
                    {formatRials(invoice?.amount || 0)}
                  </p>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium block">
                    ({formatTomans(invoice?.amount || 0)})
                  </span>
                </div>
              </div>

              {/* Description if any */}
              {invoice?.description && (
                <div className="rounded-xl border border-white/45 bg-white/45 p-3 text-xs leading-relaxed text-nx-muted dark:border-white/10 dark:bg-white/5 dark:text-nx-mist">
                  <span className="mb-0.5 block text-sm font-bold text-nx-navy dark:text-white">توضیحات صورت‌حساب:</span>
                  {invoice.description}
                </div>
              )}

              {/* Line Items Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs text-sm font-bold text-nx-navy dark:text-white flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-emerald-600" />
                    <span>ریز اقلام و خدمات ارائه‌شده</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-nx-navy text-slate-600 dark:text-nx-mist font-normal">
                      {invoice?.items?.length || 0} مورد
                    </span>
                  </h3>
                </div>

                {invoice?.items && invoice.items.length > 0 ? (
                  <div className="border border-slate-200 dark:border-nx-navy-border rounded-2xl overflow-hidden shadow-xs">
                    <div className="overflow-x-auto max-h-72">
                      <table className="w-full text-xs text-right divide-y divide-slate-100 dark:divide-nx-navy-border">
                        <thead className="bg-slate-100 dark:bg-nx-navy sticky top-0 text-[11px] font-bold text-slate-600 dark:text-nx-mist">
                          <tr>
                            <th className="py-2.5 px-3">#</th>
                            <th className="py-2.5 px-3">نام مسافر / مهمان</th>
                            <th className="py-2.5 px-3">مقصد / هتل</th>
                            <th className="py-2.5 px-3">شماره بلیت / اتاق</th>
                            <th className="py-2.5 px-3">تاریخ خدمت</th>
                            <th className="py-2.5 px-3">شرح خدمت</th>
                            <th className="py-2.5 px-3 text-left">مبلغ (ریال)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-nx-navy-border/60 bg-white dark:bg-nx-navy-elevated">
                          {invoice.items.map((it, idx) => (
                            <tr key={it.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                              <td className="py-2.5 px-3 text-slate-400 font-medium">{toPersianDigits(idx + 1)}</td>
                              <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-white whitespace-nowrap">
                                {it.passenger_name || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 dark:text-nx-mist whitespace-nowrap">
                                {it.destination || it.hotel_name || '—'}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-slate-500 text-[11px] whitespace-nowrap" dir="ltr">
                                {it.ticket_number || it.room_type || it.contract_number || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                                {toPersianDigits(it.item_date || '—')}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 max-w-xs truncate" title={it.description || ''}>
                                {it.description || it.service_type || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-left font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap" dir="ltr">
                                {toPersianDigits((it.amount || it.debt_amount || 0).toLocaleString())}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-slate-50 dark:bg-nx-navy font-bold text-slate-700 dark:text-white border-t border-slate-200 dark:border-nx-navy-border">
                          <tr>
                            <td colSpan={6} className="py-2.5 px-3 text-right">جمع کل اقلام:</td>
                            <td className="py-2.5 px-3 text-left font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
                              {toPersianDigits((invoice.amount || 0).toLocaleString())} ریال
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="bg-slate-50 dark:bg-nx-navy rounded-2xl p-6 text-center border border-dashed border-slate-200 dark:border-nx-navy-border">
                    <p className="text-xs text-slate-500 dark:text-nx-mist mb-1">
                      صورت‌حساب به صورت سرجمع ثبت شده یا ریز اقلام آن مستقیماً در فایل ضمیمه (PDF / Word) قابل مشاهده است.
                    </p>
                    <p className="text-[11px] text-slate-400">
                      جهت مشاهده مشخصات تفصیلی، می‌توانید فایل رسمی PDF را با دکمه زیر دانلود فرمایید.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
    </Dialog>
  )
}
