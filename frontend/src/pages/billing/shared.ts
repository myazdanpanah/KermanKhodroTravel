/** Shared types and formatting for the KKT billing screens. */
import { inputClass } from '../../components/ui'

export interface Balance {
  invoices: number
  manual_debts: number
  payments: number
  credits: number
  balance: number
}

export interface Payer {
  code: string
  name: string
  parent: string | null
  parent_name: string | null
  children_count: number
  national_id: string
  economic_code: string
  registration_number: string
  address: string
  postal_code: string
  phone: string
  mobile: string
  email: string
  customer_type: 'legal' | 'individual'
  is_active?: boolean
  balance?: Balance
}

export type AgingBucketKey = 'd0_30' | 'd31_60' | 'd61_90' | 'd90_plus'

export interface AgingBuckets {
  d0_30: number
  d31_60: number
  d61_90: number
  d90_plus: number
}

export interface AgingRow extends AgingBuckets {
  payer_code: string
  payer_name: string
  total_open: number
}

export interface AgingReport {
  as_of: string
  rows: AgingRow[]
  totals: AgingBuckets & { total_open: number }
}

export interface Invoice {
  id: number
  letter_number: string
  payer: string
  payer_code: string
  invoice_type: string
  amount: number
  issue_date: string
  issue_date_jalali: string
  period_range?: string
  start_date?: string | null
  end_date?: string | null
  file_path: string
  file_id?: number | null
  pdf_file_id?: number | null
  letter_file_id?: number | null
  items_count?: number
  created_at: string
}

export interface Payment {
  id: number
  payment_code: string
  payer_code: string
  payer_name: string
  payment_date: string
  payment_date_jalali?: string
  amount: number
  tracking_number: string
  description: string
  created_at: string
  created_by_name: string
}

export const normalizeBilit = (text: string) => text.replace(/بلیط/g, 'بلیت')

export const toPersianDigits = (input: string | number | undefined | null) =>
  String(input ?? '').replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])

export const num = (value: number | undefined | null) =>
  toPersianDigits(Number(value || 0).toLocaleString('en-US'))

export const rial = (value: number | undefined | null) => `${num(value)} ریال`

/** The kit's field recipe — the same input every module uses. */
export const INPUT = inputClass

/**
 * Card surfaces: exactly the classes of the kit's `Surface`, kept here for the
 * few places that need the class rather than the component (modals, inline
 * panels). Cards and fields read as the same 15% glass as the rest of the app.
 */
export const CARD =
  'rounded-xl border border-nx-border bg-white text-nx-navy shadow-sm dark:border-nx-navy-border dark:bg-nx-navy dark:text-white'

/** Ledger tables: a glass band for head and foot, one hairline per row. */
export const THEAD = 'bg-white/60 text-xs text-nx-navy/80 dark:bg-white/5 dark:text-nx-mist'
export const TFOOT = 'bg-white/55 dark:bg-white/5'
export const TR =
  'border-t border-nx-navy/10 transition hover:bg-white/50 dark:border-white/10 dark:hover:bg-white/5'
export const TD = 'px-4 py-3'
export const TH = 'px-4 py-3 font-medium'
