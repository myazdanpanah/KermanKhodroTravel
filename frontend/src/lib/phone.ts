/**
 * Iranian phone numbers, one recipe for every form.
 *
 * Typing is forgiving (Persian digits, `+98`, spaces, dashes all accepted) and
 * the stored value is always canonical: `09xxxxxxxxx` for a mobile, or
 * `0xxxxxxxxxx` for a landline. The serializer applies the same rules, so a
 * value that passes here cannot become a 20-character free-text string in the
 * database.
 */

const DIGIT_MAP = '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'
const ASCII = '01234567890123456789'

export const PHONE_ERROR = 'شمارهٔ موبایل باید به شکل ۰۹۱۲۱۲۳۴۵۶۷ باشد.'

/** Persian/Arabic digits → ASCII digits; everything else is dropped by callers. */
function toAsciiDigits(raw: string): string {
  return (raw || '')
    .split('')
    .map((ch) => {
      const at = DIGIT_MAP.indexOf(ch)
      return at === -1 ? ch : ASCII[at]
    })
    .join('')
}

/** Every digit of the input, Persian numbers converted. */
export function phoneDigits(raw: string): string {
  return toAsciiDigits(raw).replace(/[^\d]/g, '')
}

/** Canonical value, or an empty/invalid result when the input is not usable. */
export function normalizePhone(raw: string): { value: string; valid: boolean; empty: boolean } {
  const digits = phoneDigits(raw)
  if (!digits) return { value: '', valid: false, empty: true }

  let local = digits
  if (local.startsWith('0098')) local = local.slice(4)
  else if (local.startsWith('98') && local.length === 12) local = local.slice(2)
  else if (local.startsWith('0')) local = local.slice(1)

  // Mobile: 9xxxxxxxxx. Landline: area code + number, also ten digits.
  if (local.length === 10) {
    return { value: `0${local}`, valid: true, empty: false }
  }
  return { value: '', valid: false, empty: false }
}

/**
 * What the input shows while typing: digits only, at most 11 of them, with the
 * country prefix folded away so pasting `+98 912 …` lands on a usable number.
 */
export function formatPhoneInput(raw: string): string {
  let digits = phoneDigits(raw)
  if (digits.startsWith('0098')) digits = digits.slice(4)
  else if (digits.startsWith('98') && digits.length > 10) digits = digits.slice(2)
  if (digits.length === 10 && digits.startsWith('9')) digits = `0${digits}`
  return digits.slice(0, 11)
}

/** Display form for a stored number: `0912 123 4567`. */
export function formatPhoneDisplay(raw?: string | null): string {
  const { value, valid } = normalizePhone(raw || '')
  if (!valid) return raw || ''
  return `${value.slice(0, 4)} ${value.slice(4, 7)} ${value.slice(7)}`
}
