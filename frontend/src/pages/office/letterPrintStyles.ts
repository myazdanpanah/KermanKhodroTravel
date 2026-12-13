/**
 * Letter sheet: every print-only measurement and ink lives here.
 *
 * The canvas is laid out in millimetres of paper, scaled by the editor zoom, so
 * a value written twice in the modal can drift. Named helpers keep one source.
 */

/** One millimetre in CSS pixels at 96 dpi. */
export const MM_TO_PX = 0.3528

/** Ink of a printed letter: body text, rules and faint marks. */
export const LETTER_INK = {
  text: '#111827',
  line: '#1E293B',
  muted: '#94A3B8',
} as const

/** A font size given in paper millimetres. */
export function letterFont(mm: number, zoom: number, factor = 1.1): string {
  return `${mm * MM_TO_PX * zoom * factor}px`
}

/** The A4 sheet itself. */
export function sheetStyle(width: number, height: number, fontFamily: string) {
  return { width, height, fontFamily }
}

/** Image or letterhead artwork that fills the sheet. */
export function letterheadLayerStyle(uri: string) {
  return { backgroundImage: `url(${uri})`, backgroundSize: '100% 100%', backgroundPosition: 'center' }
}

/** A placed element, in paper millimetres scaled by the zoom. */
export function elementBoxStyle(
  el: { x: number; y: number; w: number; h: number; type: string },
  zoom: number,
  growsWithContent: boolean,
) {
  return {
    position: 'absolute' as const,
    left: el.x * zoom,
    top: el.y * zoom,
    width: el.w * zoom,
    height: growsWithContent ? undefined : el.h * zoom,
    minHeight: el.h * zoom,
  }
}

/** A rule the designer drew, with its own colour and thickness. */
export function ruleStyle(color: string | undefined, thickness: number | undefined) {
  return { width: '100%', height: Math.max(1, thickness || 1.5), backgroundColor: color || LETTER_INK.line }
}

/** A frame the designer drew. */
export function frameStyle(color: string | undefined, background: string | undefined) {
  return { width: '100%', height: '100%', border: `1px solid ${color || LETTER_INK.muted}`, background: background || 'transparent' }
}
