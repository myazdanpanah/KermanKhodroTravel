/**
 * Chart colours for canvas renderers (ECharts).
 *
 * A canvas cannot read Tailwind classes, so charts need colour strings. They all
 * live here, named by role, instead of as loose hex values inside widget code.
 * CSS surfaces keep using the `nx-*` tokens; this file mirrors the same family
 * for the pixels that ECharts draws itself.
 */

/** Series colours: one name per hue, stable across every widget. */
export const CHART_SERIES = {
  blue: '#3678F6',
  teal: '#24C6B2',
  amber: '#F59E0B',
  violet: '#8B5CF6',
  pink: '#EC4899',
  sky: '#0EA5E9',
  orange: '#F97316',
  green: '#10B981',
  red: '#EF4444',
  indigo: '#6366F1',
  lime: '#84CC16',
  cyan: '#06B6D4',
  slate: '#64748B',
  tealDark: '#14B8A6',
} as const

/** Default series order when a widget has no palette of its own. */
export const CHART_PALETTE = [
  CHART_SERIES.indigo, CHART_SERIES.amber, CHART_SERIES.green, CHART_SERIES.red, CHART_SERIES.violet,
  CHART_SERIES.cyan, CHART_SERIES.orange, CHART_SERIES.lime, CHART_SERIES.pink, CHART_SERIES.slate,
]

/** The ERP order: the product's own brand hues first. */
export const CHART_PALETTE_ERP = [
  CHART_SERIES.red, CHART_SERIES.orange, CHART_SERIES.amber, CHART_SERIES.blue, CHART_SERIES.violet,
  CHART_SERIES.teal, CHART_SERIES.pink, CHART_SERIES.sky, CHART_SERIES.green, CHART_SERIES.slate,
]

/** Text, line and surface colours on the light theme. */
export const CHART_INK = {
  light: {
    text: '#0F172A',
    label: '#1E293B',
    muted: '#64748B',
    faint: '#94A3B8',
    empty: '#9CA3AF',
    border: '#E2E8F0',
    grid: '#F1F5F9',
    /** A guide line that must read against a white card. */
    gridLine: '#E5E7EB',
    surface: '#FFFFFF',
    /** Second-level label: a step lighter than `label`. */
    labelSoft: '#334155',
  },
  dark: {
    text: '#F8FAFC',
    label: '#E2E8F0',
    muted: '#CBD5E1',
    faint: '#94A3B8',
    border: '#334155',
    grid: '#1E293B',
    surface: '#0F1B2E',
    /** A panel that sits above the page: tooltips and popovers. */
    raised: '#1E293B',
  },
} as const

/**
 * Status inks for the small legacy dashboards that still draw Ant Design
 * `Statistic` values. Kept apart from `CHART_SERIES` so a theme change here
 * never shifts a chart series.
 */
export const CHART_STATUS = {
  info: '#1890FF',
  warning: '#FAAD14',
  success: '#52C41A',
  danger: '#FF4D4F',
  neutral: '#8C8C8C',
} as const

/**
 * Document-designer canvas: the paper, the ink and the faint guides that show
 * a frame layout. The user picks these with a colour input, so they stay
 * strings; they sit here so no page hard-codes them.
 */
export const REPORT_INK = {
  paper: '#FFFFFF',
  text: '#111827',
  ink: '#000000',
  box: '#F0F0F0',
  guide: '#94A3B822',
} as const

/** The optional dark tooltip a widget can pick in its settings. */
export const CHART_TOOLTIP_DARK = { bg: '#1A1A2E', text: '#E2E8F0' } as const

/** Sequential ramp for heat maps, low value to high value. */
export const CHART_HEATMAP_BLUES = [
  '#F7FBFF', '#DEEBF7', '#C6DBEF', '#9ECAE1', '#6BAED6', '#4292C6', '#2171B5', '#08519C', '#08306B',
]

/** Shorter ramp for the geography map. */
export const CHART_HEATMAP_STEPS = ['#E0F3F8', '#ABD9E9', '#74ADD1', '#4575B4', '#313695']
