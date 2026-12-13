/**
 * Shared Jalali date input for the whole app.
 *
 * `PersianCalendar` from `@seydanloo/persian-calendar` does the day maths, RTL
 * layout, holidays and keyboard navigation; this wrapper owns the field and
 * shows the calendar in one Glisse `Modal`, portalled to the body so the whole
 * page dims behind it instead of only the card the field sits in. Form state
 * stays ISO Gregorian (what the API stores).
 */
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays } from 'lucide-react'
import { Modal } from 'glisse'
import { PersianCalendar } from '@seydanloo/persian-calendar'
import { Button } from './ui'
import {
  formatJalali,
  isoToJalali,
  jalaliToIso,
  todayIso,
  type JalaliDate,
} from '../lib/jalali'

export interface JalaliDateInputProps {
  /** ISO Gregorian value ('YYYY-MM-DD'); '' for empty. */
  value: string
  /** Receives an ISO Gregorian date, or '' when cleared. */
  onChange: (iso: string) => void
  label?: string
  placeholder?: string
  disabled?: boolean
  /** ISO bounds. */
  minIso?: string
  maxIso?: string
  id?: string
  className?: string
}

const persianDigits = (text: string) =>
  text.replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])

export default function JalaliDateInput({
  value,
  onChange,
  label,
  placeholder = 'انتخاب تاریخ',
  disabled = false,
  minIso,
  maxIso,
  id,
  className,
}: JalaliDateInputProps) {
  const [open, setOpen] = useState(false)
  const jalaliValue = isoToJalali(value)
  const minDate = isoToJalali(minIso) ?? undefined
  const maxDate = isoToJalali(maxIso) ?? undefined
  const shown = formatJalali(value)

  const pick = (date: JalaliDate | null) => {
    onChange(jalaliToIso(date))
    setOpen(false)
  }

  /** "Today" respects the same bounds as the grid. */
  const pickToday = () => {
    const today = todayIso()
    const date = minIso && today < minIso ? minIso : maxIso && today > maxIso ? maxIso : today
    pick(isoToJalali(date))
  }

  return (
    <div className={className}>
      {label && (
        <label
          htmlFor={id}
          className="mb-1.5 block text-sm font-[650] text-slate-600 dark:text-nx-mist"
        >
          {label}
        </label>
      )}
      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-[1.25rem] border border-[rgba(15,23,42,0.1)] bg-white/[0.72] px-3.5 text-start text-[13px] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(15,23,42,0.04)] transition focus:border-nx-blue focus:outline-none focus:ring-1 focus:ring-nx-blue disabled:opacity-60 dark:border-white/[0.14] dark:bg-white/[0.08] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
      >
        <span
          className={
            shown
              ? 'truncate text-nx-navy dark:text-white'
              : 'truncate text-nx-muted dark:text-nx-mist'
          }
        >
          {shown ? persianDigits(shown) : placeholder}
        </span>
        <CalendarDays className="h-4 w-4 shrink-0 text-nx-muted dark:text-nx-mist" />
      </button>

      {createPortal(
        <Modal
          open={open}
          onOpenChange={setOpen}
          title="انتخاب تاریخ"
          size="lg"
          className="nx-date-modal"
          footer={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onChange('')
                  setOpen(false)
                }}
              >
                پاک کردن
              </Button>
              <Button size="sm" onClick={pickToday}>
                امروز
              </Button>
            </>
          }
        >
          <div className="flex justify-center pb-1">
            <PersianCalendar
              value={jalaliValue}
              minDate={minDate}
              maxDate={maxDate}
              onChange={pick}
              ariaLabel="تقویم شمسی"
            />
          </div>
        </Modal>,
        document.body,
      )}
    </div>
  )
}
