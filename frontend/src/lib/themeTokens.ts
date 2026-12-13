/**
 * Colours that are not part of a page's own style: the brand defaults the
 * backend overrides, the install banner of the PWA, and the ink of a printed
 * card in its own window. They live outside the pages so no file hard-codes a
 * hex, and outside `chartTokens` so a chart palette change never moves the
 * brand.
 */

/** Fallback brand colours until `/auth/company/branding/` answers. */
export const BRAND_COLOR = {
  primary: '#3678F6',
  accent: '#24C6B2',
} as const

/** Background and theme colour of the web app manifest (deep navy). */
export const PWA_INK = {
  background: '#0b1524',
  theme: '#0b1524',
} as const

/** Paper and text of a card printed through `printCardElement`. */
export const PRINT_INK = {
  paper: '#FFFFFF',
  text: '#0F172A',
} as const
