import { useEffect, useState, useCallback, useRef } from 'react'
import * as echarts from 'echarts'
import { Search, X, MoveHorizontal } from 'lucide-react'
import { applyRTL } from '../utils/rtlConfig'
import { getChartDefaults } from '../utils/chartDefaults'
import { formatKpiValue, toPersianDigits, type KpiFormat } from '../utils/kpiFormat'
import { formatJalali } from '../lib/jalali'
import { type DashboardFilter } from '../store/dashboardStore'
import { useAuthStore } from '../store/authStore'
import { isMapRegistered, registerMap } from '../utils/mapRegistry'
import { getPaletteColors } from '../utils/palettes'
import api from '../api/client'
import PayerStatementModal from '../pages/billing/PayerStatementModal'

const MANAGER_STATEMENT_ROLES = new Set([
  'admin',
  'ceo',
  'finance',
  'financial_manager',
  'finance_manager',
  'deputy',
  'vice_ceo',
  'deputy_ceo',
  'ghaem_magham',
])

function canOpenCustomerStatement(user: ReturnType<typeof useAuthStore.getState>['user']): boolean {
  if (!user) return false
  if (user.is_superuser) return true
  const role = (user.role || '').trim().toLowerCase()
  if (role === 'shareholder' || role === 'chairman') return false
  return MANAGER_STATEMENT_ROLES.has(role)
}

/** Smooth count-up animation for KPI & Leader KPI numeric values */
function AnimatedNumber({ value, format }: { value: number; format?: KpiFormat }) {
  const [display, setDisplay] = useState(0)

  useEffect(() => {
    const target = Number.isFinite(value) ? value : 0
    if (target === 0) {
      setDisplay(0)
      return
    }
    const duration = 3300
    let startTime: number | null = null
    let rafId = 0

    const step = (ts: number) => {
      if (startTime === null) startTime = ts
      const elapsed = ts - startTime
      const progress = Math.min(elapsed / duration, 1)
      // Smooth quartic ease-out for refined deceleration
      const eased = 1 - Math.pow(1 - progress, 4)
      setDisplay(target * eased)
      if (progress < 1) {
        rafId = requestAnimationFrame(step)
      } else {
        setDisplay(target)
      }
    }

    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [value])

  return <>{formatKpiValue(display, format)}</>
}

/** Smooth typewriter reveal animation for KPI names/labels */
function AnimatedTypedText({ text }: { text: string }) {
  const [len, setLen] = useState(0)

  useEffect(() => {
    const full = text || ''
    if (!full) {
      setLen(0)
      return
    }
    setLen(0)
    const stepMs = Math.max(32, Math.min(70, Math.floor(1100 / Math.max(1, full.length))))
    const timer = window.setInterval(() => {
      setLen((prev) => {
        if (prev >= full.length) {
          window.clearInterval(timer)
          return prev
        }
        return prev + 1
      })
    }, stepMs)
    return () => window.clearInterval(timer)
  }, [text])

  return (
    <span>
      {text.slice(0, len)}
      {len < text.length && (
        <span className="inline-block w-0.5 h-[0.85em] bg-current align-middle mr-0.5 animate-pulse" />
      )}
    </span>
  )
}

/** Animated lazy-loading skeleton tailored to each BI widget type */
function WidgetLoadingSkeleton({ chartType }: { chartType: string }) {
  if (chartType === 'kpi' || chartType === 'leader_kpi') {
    return (
      <div className="flex flex-col items-center justify-center h-full w-full p-4 gap-3 animate-pulse">
        <div className="h-4 w-24 rounded-full bg-slate-200 dark:bg-zinc-700" />
        <div className="h-9 w-36 rounded-xl bg-slate-200/90 dark:bg-zinc-700/90" />
        <div className="h-3 w-28 rounded-full bg-slate-200/70 dark:bg-zinc-700/70" />
      </div>
    )
  }
  if (chartType === 'pie' || chartType === 'donut' || chartType === 'gauge') {
    return (
      <div className="flex flex-col items-center justify-center h-full w-full p-4 gap-4 animate-pulse">
        <div className="h-32 w-32 rounded-full border-[14px] border-slate-200 dark:border-zinc-700" />
        <div className="flex gap-2">
          <div className="h-2.5 w-12 rounded-full bg-slate-200 dark:bg-zinc-700" />
          <div className="h-2.5 w-12 rounded-full bg-slate-200 dark:bg-zinc-700" />
          <div className="h-2.5 w-12 rounded-full bg-slate-200 dark:bg-zinc-700" />
        </div>
      </div>
    )
  }
  if (chartType === 'table' || chartType === 'pivot_table') {
    return (
      <div className="flex flex-col h-full w-full p-3 gap-2.5 animate-pulse">
        <div className="h-7 w-full rounded-lg bg-slate-200 dark:bg-zinc-700" />
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-6 w-full rounded-md bg-slate-100 dark:bg-zinc-800" />
        ))}
      </div>
    )
  }
  return (
    <div className="flex flex-col justify-end h-full w-full p-4 gap-3 animate-pulse">
      <div className="flex items-end justify-around h-36 gap-2 px-2">
        <div className="w-full h-[45%] rounded-t-lg bg-slate-200 dark:bg-zinc-700" />
        <div className="w-full h-[75%] rounded-t-lg bg-slate-200/90 dark:bg-zinc-700/90" />
        <div className="w-full h-[58%] rounded-t-lg bg-slate-200 dark:bg-zinc-700" />
        <div className="w-full h-[90%] rounded-t-lg bg-slate-200/90 dark:bg-zinc-700/90" />
        <div className="w-full h-[65%] rounded-t-lg bg-slate-200 dark:bg-zinc-700" />
      </div>
      <div className="h-2 w-full rounded-full bg-slate-200/70 dark:bg-zinc-700/70" />
    </div>
  )
}

interface Widget {
  id: string
  title: string
  chartType: string
  datasetId: number | null
  chartConfig: Record<string, unknown>
  queryConfig: Record<string, unknown>
  columnTypes?: Record<string, string>
}

interface ChartWidgetProps {
  widget: Widget
  dashboardFilters?: DashboardFilter[]
  dashboardControlFilters?: Array<{ col: string; op: string; val: string | number | (string | number)[]; datasetId?: number | null }>
  onFilter?: (filter: DashboardFilter) => void
  onDrillDown?: (col: string, value: string) => void
  drillBreadcrumb?: Array<{ col: string; value: string }>
  onDrillUp?: (index: number) => void
}

/**
 * Chart types that do NOT use aggregation (raw rows only).
 */
const NO_AGG_TYPES = new Set(['table', 'sankey', 'graph'])
/** Chart types that render as simple HTML cards (not ECharts). */
const CARD_TYPES = new Set(['table', 'pivot_table', 'kpi', 'leader_kpi'])

export function transformToPivotTable(
  data: Record<string, unknown>[],
  rowDimension: string,
  colDimension: string,
  metricKey?: string,
  options?: { showRowTotals?: boolean; showColTotals?: boolean }
) {
  const showRowTotals = options?.showRowTotals !== false
  const showColTotals = options?.showColTotals !== false

  const colValuesSet = new Set<string>()
  const rowValuesSet = new Set<string>()
  const cellMap = new Map<string, number>()

  for (const item of data) {
    const rVal = String(item[rowDimension] ?? '').trim()
    let cVal = String(item[colDimension] ?? '').trim()
    if (!cVal) cVal = 'بدون دسته‌بندی'
    if (!rVal) continue

    let mVal = 0
    // Detect the aggregated metric value (any column that is neither the row nor column dimension)
    const metricCandidates = Object.keys(item).filter((k) => k !== rowDimension && k !== colDimension)
    if (metricKey && item[metricKey] !== undefined && metricKey !== rowDimension && metricKey !== colDimension) {
      mVal = Number(item[metricKey]) || 0
    } else if (metricCandidates.length > 0 && item[metricCandidates[0]] !== undefined) {
      mVal = Number(item[metricCandidates[0]]) || 0
    } else {
      mVal = 1
    }

    rowValuesSet.add(rVal)
    colValuesSet.add(cVal)
    const current = cellMap.get(`${rVal}:::${cVal}`) || 0
    cellMap.set(`${rVal}:::${cVal}`, current + mVal)
  }

  // Sort columns alphabetically, putting 'بدون دسته‌بندی' at the end
  const colValues = Array.from(colValuesSet).sort((a, b) => {
    if (a === 'بدون دسته‌بندی') return 1
    if (b === 'بدون دسته‌بندی') return -1
    return a.localeCompare(b, 'fa')
  })
  const rowValues = Array.from(rowValuesSet).sort((a, b) => a.localeCompare(b, 'fa'))

  const colTotals: Record<string, number> = {}
  colValues.forEach((c) => { colTotals[c] = 0 })
  let grandTotal = 0

  const rows = rowValues.map((rVal) => {
    const rowObj: Record<string, unknown> = { [rowDimension]: rVal }
    let rowSum = 0
    for (const cVal of colValues) {
      const val = cellMap.get(`${rVal}:::${cVal}`) || 0
      rowObj[cVal] = val
      rowSum += val
      colTotals[cVal] = (colTotals[cVal] || 0) + val
    }
    if (showRowTotals) {
      rowObj['جمع کل'] = rowSum
    }
    grandTotal += rowSum
    return rowObj
  })

  // Sort rows descending by row total so largest contributors come first
  if (showRowTotals) {
    rows.sort((a, b) => (Number(b['جمع کل']) || 0) - (Number(a['جمع کل']) || 0))
  }

  const footerRow: Record<string, unknown> = { [rowDimension]: 'جمع کل' }
  for (const cVal of colValues) {
    footerRow[cVal] = colTotals[cVal] || 0
  }
  if (showRowTotals) {
    footerRow['جمع کل'] = grandTotal
  }

  const columns = [
    rowDimension,
    ...colValues,
    ...(showRowTotals ? ['جمع کل'] : [])
  ]

  return {
    columns,
    colValues,
    rows,
    footerRow: showColTotals ? footerRow : null,
    rowDimension,
    colDimension,
  }
}

/**
 * Chart types where all selected columns are treated as metrics (no GROUP BY dimension).
 */  const ALL_METRIC_TYPES = new Set(['kpi'])

/** Column types that support numeric aggregation. */
const NUMERIC_TYPES = new Set([
  'BIGINT', 'INTEGER', 'SMALLINT', 'DOUBLE PRECISION',
  'REAL', 'NUMERIC', 'DECIMAL', 'FLOAT', 'INT64', 'FLOAT64',
])

/** Check if a column type is numeric. */
function isNumericType(colType: string | undefined): boolean {
  return NUMERIC_TYPES.has((colType || '').toUpperCase())
}

function buildMetrics(
  chartType: string,
  queryConfig: Record<string, unknown> | undefined,
  columnTypes?: Record<string, string>,
  chartConfig?: Record<string, unknown>
): Record<string, string> | undefined {
  // Charts that never aggregate
  if (NO_AGG_TYPES.has(chartType)) return undefined

  // KPI with dual-metric formula calculation
  if (chartType === 'kpi') {
    const kpiFormula = (chartConfig?.kpiFormula as any)
    if (kpiFormula?.enabled && kpiFormula.metricA?.col && kpiFormula.metricB?.col) {
      return {
        [kpiFormula.metricA.col]: kpiFormula.metricA.agg || 'SUM',
        [kpiFormula.metricB.col]: kpiFormula.metricB.agg || 'SUM',
      }
    }
  }

  // Use explicit metrics if provided
  if (queryConfig?.metrics && typeof queryConfig.metrics === 'object') {
    const m = queryConfig.metrics as Record<string, string>
    if (Object.keys(m).length === 0) return undefined
    // Filter out metrics for columns not in the columns list (stale metrics)
    const cols = new Set((queryConfig?.columns as string[]) || [])
    const filtered: Record<string, string> = {}
    for (const [col, func] of Object.entries(m)) {
      if (cols.has(col)) {
        filtered[col] = func
      }
    }
    return Object.keys(filtered).length > 0 ? filtered : undefined
  }

  const cols = (queryConfig?.columns as string[]) || []
  if (cols.length === 0) return undefined

  // KPI: no dimension — all columns are metrics (only numeric)
  if (ALL_METRIC_TYPES.has(chartType)) {
    const metricCols = columnTypes
      ? cols.filter(c => isNumericType(columnTypes[c]))
      : cols.filter(c => !columnTypes || isNumericType(columnTypes[c]))
    if (metricCols.length === 0) return undefined
    const metrics: Record<string, string> = {}
    for (const col of metricCols) {
      metrics[col] = 'SUM'
    }
    return metrics
  }

  // Heatmap: first two columns = x/y dimensions, third = value metric
  if (chartType === 'heatmap') {
    if (cols.length >= 3 && (!columnTypes || isNumericType(columnTypes[cols[2]]))) {
      return { [cols[2]]: 'SUM' }
    }
    return undefined
  }

  // Treemap: first column = dimension, second = value metric
  if (chartType === 'treemap') {
    if (cols.length >= 2 && (!columnTypes || isNumericType(columnTypes[cols[1]]))) {
      return { [cols[1]]: 'SUM' }
    }
    return undefined
  }

  // Leader KPI: first column = dimension, COUNT all rows
  if (chartType === 'leader_kpi') {
    if (cols.length === 0) return undefined
    // If there's a second column, COUNT it; otherwise COUNT(*) via first col
    const countCol = cols.length > 1 ? cols[1] : cols[0]
    return { [countCol]: 'COUNT' }
  }

  // Everything else: first column = dimension, rest = numeric SUM metrics
  const dimCount = 1
  const metricCols = cols.slice(dimCount)
  const numericMetricCols = columnTypes
    ? metricCols.filter(c => isNumericType(columnTypes[c]))
    : metricCols
  if (numericMetricCols.length === 0) return undefined
  const metrics: Record<string, string> = {}
  for (const col of numericMetricCols) {
    metrics[col] = 'SUM'
  }
  return metrics
}

interface QueryResult {
  columns: string[]
  data: Record<string, unknown>[]
  row_count: number
}

/** Default fallback colors when no palette is configured. */
const FALLBACK_COLORS = [
  '#6366f1', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6',
  '#06b6d4', '#f97316', '#84cc16', '#ec4899', '#64748b',
]

/** Resolve palette colors from chartConfig, falling back to defaults. Cycles colors as needed. */
function resolveColors(customConfig: Record<string, unknown>, count: number): string[] {
  let base: string[]
  const paletteId = customConfig.paletteId as string | undefined
  if (paletteId) {
    base = getPaletteColors(paletteId, Math.max(count, 10))
  } else {
    const colors = customConfig.colors as string[] | undefined
    base = (colors && colors.length > 0) ? colors : FALLBACK_COLORS
  }
  const result: string[] = []
  for (let i = 0; i < count; i++) {
    result.push(base[i % base.length])
  }
  return result
}

/**
 * Sort rows by a numeric value column and optionally cap to top-N.
 * `sortBy` ∈ {'asc','desc'}; absent → keep original order (still honors sortLimit).
 * Always returns a fresh array.
 */
function applySortLimit(
  data: Record<string, unknown>[],
  valueCol: string,
  sortBy: string | undefined,
  sortLimit: number | undefined,
): Record<string, unknown>[] {
  if (sortBy === 'asc' || sortBy === 'desc') {
    const sorted = [...data].sort((a, b) => {
      const aVal = Number(a[valueCol]) || 0
      const bVal = Number(b[valueCol]) || 0
      return sortBy === 'asc' ? aVal - bVal : bVal - aVal
    })
    return sortLimit && sortLimit > 0 ? sorted.slice(0, sortLimit) : sorted
  }
  if (sortLimit && sortLimit > 0) {
    return data.slice(0, sortLimit)
  }
  return [...data]
}

/** Read chartConfig.sortBy as a clean string. */
function readSortBy(cfg: Record<string, unknown>): string | undefined {
  const v = cfg.sortBy
  return v === 'asc' || v === 'desc' ? v : undefined
}

/** Per-key color: explicit override beats cycled palette. */
function resolveKeyedColors(
  customConfig: Record<string, unknown>,
  keys: string[],
  overrideField: string,
): string[] {
  const overrides = (customConfig[overrideField] as Record<string, string> | undefined) || {}
  const palette = resolveColors(customConfig, Math.max(keys.length, 10))
  return keys.map((k, i) => overrides[k] || palette[i % palette.length])
}

/** A single conditional-formatting rule. */
interface ConditionalRule {
  column: string
  op: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'between'
  value: number
  value2?: number // for 'between'
  color: string
}

/** Read conditional rules off chartConfig (defensive). */
function readConditionalRules(cfg: Record<string, unknown> | undefined): ConditionalRule[] {
  const raw = (cfg?.conditionalRules as Array<Record<string, unknown>> | undefined) || []
  const out: ConditionalRule[] = []
  for (const r of raw) {
    const op = r.op as ConditionalRule['op']
    if (!op || typeof r.value !== 'number' || typeof r.color !== 'string') continue
    out.push({
      column: String(r.column ?? ''),
      op,
      value: r.value,
      value2: typeof r.value2 === 'number' ? r.value2 : undefined,
      color: r.color,
    })
  }
  return out
}

/**
 * Evaluate conditional rules against a value. Returns the first matching
 * rule's color, or null. Earlier rules win (first-match precedence).
 */
function evalConditionalRules(rules: ConditionalRule[], value: number): string | null {
  for (const r of rules) {
    let hit = false
    switch (r.op) {
      case 'gt': hit = value > r.value; break
      case 'gte': hit = value >= r.value; break
      case 'lt': hit = value < r.value; break
      case 'lte': hit = value <= r.value; break
      case 'eq': hit = value === r.value; break
      case 'between': hit = r.value2 !== undefined && value >= r.value && value <= r.value2; break
    }
    if (hit) return r.color
  }
  return null
}

function buildChartOption(
  chartType: string,
  queryResult: QueryResult,
  customConfig: Record<string, unknown>
): Record<string, unknown> {
  const { columns, data } = queryResult
  const defaults = getChartDefaults(chartType) as Record<string, unknown>
  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark')

  // Extract widget style overrides
  const ws = customConfig.widgetStyle as { legendPosition?: string; tooltipStyle?: string } | undefined
  const legendPos = ws?.legendPosition || 'bottom'
  const tooltipBg = ws?.tooltipStyle === 'dark' ? '#1a1a2e' : undefined
  const tooltipFg = ws?.tooltipStyle === 'dark' ? '#e2e8f0' : undefined

  // One label size everywhere; dashboards must not drift apart.
  const labelFontSize = 11

  // Axis label formatter with Persian digits and automatic Jalali date conversion
  const persianAxisFormatter = (val: unknown) => {
    if (typeof val === 'number') return toPersianDigits(val.toLocaleString())
    const str = String(val ?? '')
    if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}.*)?$/.test(str)) {
      const jalali = formatJalali(str)
      if (jalali) return toPersianDigits(jalali)
    }
    return toPersianDigits(str)
  }

  // Conditional formatting rules
  const condRules = readConditionalRules(customConfig)

  if (data.length === 0 || columns.length === 0) {
    return {
      ...defaults,
      graphic: {
        type: 'text',
        left: 'center',
        top: 'middle',
        style: {
          text: 'داده\u200cای موجود نیست',
          fontSize: 14,
          fill: '#9ca3af',
        },
      },
    }
  }

  // For pie / donut chart
  if (chartType === 'pie' || chartType === 'donut') {
    const labelCol = columns[0]
    const valueCol = columns.length > 1 ? columns[1] : columns[0]

    // Apply Google Data Studio-style top-N smart aggregation into 'سایر' (Others)
    const sortBy = readSortBy(customConfig) || 'desc'
    const sortLimit = customConfig.sortLimit as number | undefined
    // Default to top 8 slices (top 7 + "سایر") to keep it spacious and clean like ERP
    const effectiveLimit = (sortLimit && sortLimit > 0) ? sortLimit : 8

    // Sort descending by value so major contributors lead
    const sorted = [...data].sort((a, b) => {
      const aVal = Number(a[valueCol]) || 0
      const bVal = Number(b[valueCol]) || 0
      return sortBy === 'asc' ? aVal - bVal : bVal - aVal
    })

    let pieData: { name: string; value: number }[]
    if (sorted.length > effectiveLimit) {
      const topItems = sorted.slice(0, effectiveLimit - 1).map((row) => ({
        name: String(row[labelCol] ?? ''),
        value: Number(row[valueCol]) || 0,
      }))
      const othersVal = sorted.slice(effectiveLimit - 1).reduce((sum, row) => sum + (Number(row[valueCol]) || 0), 0)
      pieData = [
        ...topItems,
        { name: 'سایر', value: othersVal },
      ]
    } else {
      pieData = sorted.map((row) => ({
        name: String(row[labelCol] ?? ''),
        value: Number(row[valueCol]) || 0,
      }))
    }

    const VIBRANT_ERP_PALETTE = [
      '#EF4444', '#F97316', '#F59E0B', '#3678F6', '#8B5CF6',
      '#24C6B2', '#EC4899', '#0EA5E9', '#10B981', '#64748B'
    ]

    // Per-slice colors: explicit overrides beat palette, conditional rules beat overrides
    const sliceKeys = pieData.map((d) => d.name)
    const sliceColors = resolveKeyedColors(customConfig, sliceKeys, 'sliceColors')
    const othersIdx = pieData.findIndex((d) => d.name === 'سایر')
    if (othersIdx !== -1 && !((customConfig.sliceColors as Record<string, string>)?.[ 'سایر'])) {
      sliceColors[othersIdx] = isDark ? '#64748b' : '#94a3b8'
    }

    const pieDefaults = getChartDefaults(chartType) as Record<string, unknown>
    return {
      ...pieDefaults,
      ...customConfig,
      color: VIBRANT_ERP_PALETTE,
      tooltip: {
        trigger: 'item',
        backgroundColor: isDark ? '#1e293b' : '#ffffff',
        borderColor: isDark ? '#334155' : '#e2e8f0',
        borderWidth: 1,
        textStyle: { fontFamily: 'Vazirmatn', color: isDark ? '#f8fafc' : '#0f172a' },
        formatter: (p: any) =>
          `<div dir="rtl" style="font-family: Vazirmatn; font-size: 11.5px; padding: 4px; line-height: 1.6;">
            <strong style="color: ${p.color || '#3678F6'};">${p.name}</strong><br/>
            مقدار: <span style="font-weight: bold;">${toPersianDigits(Number(p.value).toLocaleString())}</span><br/>
            سهم: <span style="font-weight: bold; color: ${p.color || '#3678F6'};">${toPersianDigits(Number(p.percent).toFixed(1))}٪</span>
          </div>`,
      },
      legend: legendPos === 'hidden' ? { show: false } : {
        show: true,
        type: 'scroll',
        bottom: 0,
        textStyle: { fontFamily: 'Vazirmatn', fontSize: 11, color: isDark ? '#cbd5e1' : '#64748b' },
        pageIconColor: isDark ? '#94A3B8' : '#64748B',
        pageTextStyle: { color: isDark ? '#94A3B8' : '#64748B', fontFamily: 'Vazirmatn' },
      },
      series: [
        {
          type: 'pie',
          radius: chartType === 'donut' ? ['40%', '62%'] : ['0%', '62%'],
          center: ['50%', '43%'],
          avoidLabelOverlap: true,
          minAngle: 4,
          padAngle: 3,
          itemStyle: {
            borderRadius: 8,
            borderColor: isDark ? '#0f1b2e' : '#ffffff',
            borderWidth: 2,
          },
          labelLayout: {
            hideOverlap: true,
          },
          data: pieData.map((d, i) => ({
            ...d,
            itemStyle: {
              color: evalConditionalRules(condRules, d.value) || sliceColors[i] || VIBRANT_ERP_PALETTE[i % VIBRANT_ERP_PALETTE.length],
            },
          })),
          label: {
            show: true,
            position: 'outer',
            formatter: (p: any) => {
              if (p.percent < 2.5) return ''
              return `\u2067${p.name}: ${toPersianDigits(Number(p.percent).toFixed(0))}٪\u2069`
            },
            fontFamily: 'Vazirmatn',
            fontSize: 11,
            color: isDark ? '#e2e8f0' : '#334155',
            backgroundColor: 'transparent',
            borderColor: 'transparent',
            textBorderColor: 'transparent',
            lineHeight: 15,
          },
          labelLine: {
            show: true,
            length: 14,
            length2: 12,
            smooth: true,
            lineStyle: {
              width: 1.2,
            },
          },
          emphasis: {
            label: {
              show: true,
              fontSize: 12,
              fontWeight: 'bold',
            },
            itemStyle: {
              shadowBlur: 10,
              shadowOffsetX: 0,
              shadowColor: 'rgba(0, 0, 0, 0.2)',
            },
          },
        },
      ],
    }
  }

  // For scatter plot
  if (chartType === 'scatter') {
    const xCol = columns[0]
    const yCol = columns.length > 1 ? columns[1] : columns[0]
    const sizeCol = columns.length > 2 ? columns[2] : null

    const scatterData = data.map((row) => {
      const x = Number(row[xCol]) || 0
      const y = Number(row[yCol]) || 0
      const size = sizeCol ? Number(row[sizeCol]) || 10 : 10
      return [x, y, size]
    })

    return {
      ...defaults,
      ...customConfig,
      tooltip: {
        trigger: 'item',
        formatter: `{a}<br/>${xCol}: {c0}<br/>${yCol}: {c1}`,
      },
      xAxis: { type: 'value', name: xCol },
      yAxis: { type: 'value', name: yCol },
      series: [{
        type: 'scatter',
        symbolSize: sizeCol ? (val: number[]) => Math.sqrt(val[2]) * 2 : 12,
        data: scatterData,
        itemStyle: { color: (customConfig.singleColor as string) || resolveColors(customConfig, 1)[0] },
      }],
    }
  }

  // For gauge chart
  if (chartType === 'gauge') {
    const valueCol = columns[columns.length - 1]
    const rawVal = data.length > 0 ? Number(data[0][valueCol]) || 0 : 0

    const gaugeDefaults = getChartDefaults('gauge') as Record<string, unknown>
    return {
      ...gaugeDefaults,
      ...customConfig,
      series: [{
        type: 'gauge',
        radius: '88%',
        center: ['50%', '55%'],
        min: 0,
        max: 100,
        progress: { show: true, width: 16 },
        axisLine: { lineStyle: { width: 16 } },
        axisTick: { show: false },
        splitLine: { length: 8, lineStyle: { width: 2 } },
        pointer: { width: 5 },
        axisLabel: { distance: 16, fontSize: 10, fontFamily: 'Vazirmatn', formatter: (val: number) => toPersianDigits(val) },
        detail: { valueAnimation: true, fontSize: 22, offsetCenter: [0, '68%'], fontFamily: 'Vazirmatn', formatter: (val: number) => toPersianDigits(val) },
        title: { offsetCenter: [0, '90%'] },
        data: [{ value: rawVal, name: valueCol }],
      }],
    }
  }

  // For heatmap chart — x/y dimensions + value
  if (chartType === 'heatmap') {
    const xCol = columns[0]
    const yCol = columns.length > 1 ? columns[1] : columns[0]
    const valueCol = columns.length > 2 ? columns[2] : columns[0]

    const xCats = [...new Set(data.map((r) => String(r[xCol] ?? '')))]
    const yCats = [...new Set(data.map((r) => String(r[yCol] ?? '')))]

    const heatData: [number, number, number][] = []
    let maxVal = 0
    for (const row of data) {
      const xi = xCats.indexOf(String(row[xCol] ?? ''))
      const yi = yCats.indexOf(String(row[yCol] ?? ''))
      const val = Number(row[valueCol]) || 0
      if (val > maxVal) maxVal = val
      heatData.push([xi, yi, val])
    }

    const heatmapDefaults = getChartDefaults('heatmap') as Record<string, unknown>
    return {
      ...heatmapDefaults,
      ...customConfig,
      tooltip: {
        position: 'top',
        formatter: (p: { value?: [number, number, number] }) => {
          const v = p.value || [0, 0, 0]
          return `${xCats[v[0]]} × ${yCats[v[1]]}<br/>مقدار: ${v[2]}`
        },
      },
      xAxis: { type: 'category' as const, data: xCats, splitArea: { show: true }, axisLabel: { fontSize: 11 } },
      yAxis: { type: 'category' as const, data: yCats, splitArea: { show: true }, axisLabel: { fontSize: 11 } },
      visualMap: {
        min: 0,
        max: maxVal || 100,
        calculable: true,
        orient: 'vertical' as const,
        right: 0,
        top: 'center',
        inRange: {
          color: ['#f7fbff', '#deebf7', '#c6dbef', '#9ecae1', '#6baed6', '#4292c6', '#2171b5', '#08519c', '#08306b'],
        },
      },
      grid: { top: 20, right: 80, bottom: 40, left: 80, containLabel: true },
      series: [{
        type: 'heatmap',
        data: heatData,
        label: { show: data.length <= 50, fontSize: 10 },
        emphasis: {
          itemStyle: { shadowBlur: 10, shadowColor: 'rgba(0, 0, 0, 0.5)' },
        },
      }],
    }
  }

  // For treemap chart — hierarchical rectangles
  if (chartType === 'treemap') {
    const labelCol = columns[0]
    const valueCol = columns.length > 1 ? columns[1] : columns[0]

    const treemapData = data.map((row) => ({
      name: String(row[labelCol] ?? ''),
      value: Number(row[valueCol]) || 0,
    }))

    const treemapDefaults = getChartDefaults('treemap') as Record<string, unknown>
    return {
      ...treemapDefaults,
      ...customConfig,
      tooltip: {
        textStyle: { fontFamily: 'Vazirmatn' },
        formatter: (p: { name?: string; value?: number }) => `${p.name}: ${toPersianDigits(Number(p.value ?? 0).toLocaleString())}`,
      },
      series: [{
        type: 'treemap',
        left: 8,
        right: 8,
        top: 8,
        bottom: 8,
        width: 'auto',
        height: 'auto',
        data: treemapData,
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        label: {
          show: true,
          formatter: '{b}',
          fontSize: 12,
          color: '#fff',
        },
        itemStyle: {
          borderColor: '#fff',
          borderWidth: 2,
          gapWidth: 2,
        },
        levels: [{
          itemStyle: { borderColor: '#fff', borderWidth: 4, gapWidth: 4 },
          upperLabel: { show: false },
        }],
      }],
    }
  }

  // For sankey chart — flow diagram
  if (chartType === 'sankey') {
    // Expect columns: source, target, value
    const srcCol = columns[0]
    const tgtCol = columns.length > 1 ? columns[1] : columns[0]
    const valCol = columns.length > 2 ? columns[2] : columns[0]

    const nodeSet = new Set<string>()
    const links: Array<{ source: string; target: string; value: number }> = []
    for (const row of data) {
      const src = String(row[srcCol] ?? '')
      const tgt = String(row[tgtCol] ?? '')
      const val = Number(row[valCol]) || 0
      nodeSet.add(src)
      nodeSet.add(tgt)
      links.push({ source: src, target: tgt, value: val })
    }
    const nodes = [...nodeSet].map((name) => ({ name }))

    const paletteColors = resolveColors(customConfig, nodes.length)
    const nodeColorMap: Record<string, string> = {}
    nodes.forEach((n, i) => { nodeColorMap[n.name] = paletteColors[i % paletteColors.length] })

    const sankeyDefaults = getChartDefaults('sankey') as Record<string, unknown>
    return {
      ...sankeyDefaults,
      ...customConfig,
      tooltip: { trigger: 'item' as const },
      series: [{
        type: 'sankey',
        data: nodes.map((n) => ({ ...n, itemStyle: { color: nodeColorMap[n.name] } })),
        links,
        orient: 'horizontal' as const,
        lineStyle: { color: 'gradient' as const, curveness: 0.5 },
        label: { fontSize: 11 },
        emphasis: { focus: 'adjacency' as const },
      }],
    }
  }

  // For funnel chart — conversion pipeline
  if (chartType === 'funnel') {
    const labelCol = columns[0]
    const valueCol = columns.length > 1 ? columns[1] : columns[0]

    const funnelData = data
      .map((row) => ({
        name: String(row[labelCol] ?? ''),
        value: Number(row[valueCol]) || 0,
      }))
      .sort((a, b) => b.value - a.value)

    const funnelDefaults = getChartDefaults('funnel') as Record<string, unknown>
    return {
      ...funnelDefaults,
      ...customConfig,
      tooltip: {
        trigger: 'item' as const,
        textStyle: { fontFamily: 'Vazirmatn' },
        formatter: (p: any) => `${p.name}: ${toPersianDigits(Number(p.value).toLocaleString())}`,
      },
      series: [{
        type: 'funnel',
        left: '5%',
        top: 15,
        bottom: 15,
        width: '90%',
        min: 0,
        max: funnelData.length > 0 ? funnelData[0].value : 100,
        minSize: '0%',
        maxSize: '100%',
        sort: 'descending' as const,
        gap: 2,
        label: {
          show: true,
          position: 'inside' as const,
          formatter: (p: any) => `${p.name}: ${toPersianDigits(Number(p.value).toLocaleString())}`,
          fontFamily: 'Vazirmatn',
          fontSize: 12,
          color: '#fff',
        },
        itemStyle: {
          borderColor: '#fff',
          borderWidth: 1,
        },
        emphasis: {
          label: { fontSize: 14 },
        },
        data: funnelData,
      }],
    }
  }

  // For radar chart — multi-axis comparison
  if (chartType === 'radar') {
    const dimCol = columns[0]
    const metricCols = columns.slice(1)
    if (metricCols.length === 0) return defaults

    // Build indicator from metric column names
    const indicator = metricCols.map((col) => {
      const maxVal = Math.max(...data.map((r) => Number(r[col]) || 0), 1)
      return { name: col, max: maxVal * 1.2 }
    })

    // Each row is a series
    const seriesData = data.map((row) => ({
      name: String(row[dimCol] ?? ''),
      value: metricCols.map((col) => Number(row[col]) || 0),
    }))

    const radarDefaults = getChartDefaults('radar') as Record<string, unknown>
    const radarColors = resolveColors(customConfig, seriesData.length)

    return {
      ...radarDefaults,
      ...customConfig,
      tooltip: {},
      legend: data.length > 1 ? { show: true, bottom: 0 } : { show: false },
      radar: {
        indicator,
        shape: 'polygon' as const,
        splitNumber: 5,
        axisName: { fontSize: 11 },
      },
      series: [{
        type: 'radar',
        data: seriesData.map((s, i) => ({
          ...s,
          symbol: 'circle',
          symbolSize: 6,
          lineStyle: { width: 2 },
          areaStyle: { opacity: 0.15 },
          itemStyle: { color: radarColors[i % radarColors.length] },
        })),
      }],
    }
  }

  // For graph/network chart — relationship visualization
  if (chartType === 'graph') {
    // Expect columns: source, target, [weight]
    const srcCol = columns[0]
    const tgtCol = columns.length > 1 ? columns[1] : columns[0]
    const weightCol = columns.length > 2 ? columns[2] : null

    const nodeMap = new Map<string, number>()
    const links: Array<{ source: string; target: string; value?: number }> = []

    for (const row of data) {
      const src = String(row[srcCol] ?? '')
      const tgt = String(row[tgtCol] ?? '')
      nodeMap.set(src, (nodeMap.get(src) || 0) + 1)
      nodeMap.set(tgt, (nodeMap.get(tgt) || 0) + 1)
      links.push({
        source: src,
        target: tgt,
        value: weightCol ? Number(row[weightCol]) || 1 : 1,
      })
    }

    const graphColors = resolveColors(customConfig, nodeMap.size)
    const nodes = [...nodeMap.entries()].map(([name, degree], i) => ({
      name,
      symbolSize: Math.min(30 + degree * 5, 60),
      itemStyle: { color: graphColors[i % graphColors.length] },
    }))

    const graphDefaults = getChartDefaults('graph') as Record<string, unknown>
    return {
      ...graphDefaults,
      ...customConfig,
      tooltip: {},
      series: [{
        type: 'graph',
        layout: 'force' as const,
        data: nodes,
        links,
        roam: true,
        draggable: true,
        force: {
          repulsion: 200,
          edgeLength: [80, 160],
          gravity: 0.1,
        },
        label: {
          show: true,
          fontSize: 10,
          position: 'right' as const,
        },
        lineStyle: {
          color: '#ccc',
          curveness: 0.1,
        },
        emphasis: {
          focus: 'adjacency' as const,
          lineStyle: { width: 3 },
        },
      }],
    }
  }

  // For map chart — geographic visualization
  if (chartType === 'map') {
    const regionCol = columns[0]
    const valueCol = columns.length > 1 ? columns[1] : columns[0]
    const mapName = (customConfig as Record<string, unknown>).mapName as string || 'iran'

    const mapData = data.map((row) => ({
      name: String(row[regionCol] ?? ''),
      value: Number(row[valueCol]) || 0,
    }))

    // If the map isn't registered yet, throw so the caller can handle async loading
    if (!isMapRegistered(mapName)) {
      throw new Error(`MAP_NOT_REGISTERED:${mapName}`)
    }

    const mapDefaults = getChartDefaults('map') as Record<string, unknown>
    return {
      ...mapDefaults,
      ...customConfig,
      tooltip: {
        trigger: 'item' as const,
        formatter: (p: { name?: string; value?: number }) => `${p.name}: ${p.value}`,
      },
      visualMap: {
        min: 0,
        max: Math.max(...mapData.map((d) => d.value), 1),
        calculable: true,
        inRange: {
          color: ['#e0f3f8', '#abd9e9', '#74add1', '#4575b4', '#313695'],
        },
        text: ['بالا', 'پایین'],
        textStyle: {
          fontFamily: "'Vazirmatn', Tahoma, Arial, sans-serif",
        },
      },
      series: [{
        type: 'map',
        map: mapName,
        roam: true,
        label: { show: false },
        data: mapData,
        emphasis: {
          label: { show: true, fontSize: 12, fontWeight: 'bold' as const },
          itemStyle: { areaColor: '#f59e0b' },
        },
      }],
    }
  }

  // For bar, bar_horizontal, stacked_bar, line, area charts — first column = category, remaining = series
  const categoryCol = columns[0]
  const valueCols = columns.slice(1)
  // Sort/limit target column = first metric (or the category column itself if none)
  const sortValueCol = valueCols.length > 0 ? valueCols[0] : categoryCol
  const sortBy = readSortBy(customConfig) || (chartType.includes('bar') ? 'desc' : undefined)
  const sortLimit = customConfig.sortLimit as number | undefined
  // Google Data Studio defaults to Top 10 for bar charts if limit is not specified
  const effectiveBarLimit = (sortLimit && sortLimit > 0) ? sortLimit : (chartType.includes('bar') ? 10 : undefined)
  const sortedData = applySortLimit(data, sortValueCol, sortBy, effectiveBarLimit)
  const categoryData = sortedData.map((row) => String(row[categoryCol] ?? ''))

  const isHorizontal = chartType === 'bar_horizontal'
  const actualType = isHorizontal ? 'bar' : chartType

  const barColors = resolveKeyedColors(customConfig, valueCols, 'seriesColors')
  const isStacked = chartType === 'stacked_bar'
  const seriesType = isStacked ? 'bar' : (chartType === 'area' ? 'line' : actualType)

  const series = valueCols.map((col, idx) => ({
    name: col,
    type: seriesType,
    stack: isStacked ? 'total' : undefined,
    data: sortedData.map((row) => {
      const v = Number(row[col]) || 0
      return {
        value: v,
        itemStyle: condRules.length > 0
          ? { color: evalConditionalRules(condRules, v) || barColors[idx % barColors.length] }
          : undefined,
      }
    }),
    smooth: chartType === 'line' || chartType === 'area',
    areaStyle: chartType === 'area' ? { opacity: 0.25 } : undefined,
    itemStyle: {
      color: barColors[idx % barColors.length],
      borderRadius: isHorizontal ? [0, 6, 6, 0] : [6, 6, 0, 0],
    },
    barMaxWidth: 32,
  }))

  const tooltipConfig = {
    trigger: 'axis' as const,
    backgroundColor: tooltipBg || (isDark ? '#1e293b' : '#ffffff'),
    borderColor: isDark ? '#334155' : '#e2e8f0',
    borderWidth: 1,
    textStyle: {
      fontFamily: 'Vazirmatn',
      color: tooltipFg || (isDark ? '#f8fafc' : '#0f172a'),
      fontSize: 12,
    },
    axisPointer: {
      type: chartType === 'bar' || isStacked ? ('shadow' as const) : ('cross' as const),
      shadowStyle: {
        color: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.04)',
      },
    },
    formatter: (params: any) => {
      if (!Array.isArray(params) || params.length === 0) return ''
      const header = `<div dir="rtl" style="font-family: Vazirmatn; font-weight: bold; margin-bottom: 4px; border-bottom: 1px solid ${isDark ? '#334155' : '#f1f5f9'}; padding-bottom: 3px;">${params[0].axisValueLabel}</div>`
      const lines = params.map((p: any) => {
        const marker = p.marker || ''
        const seriesName = p.seriesName || ''
        const val = typeof p.value === 'object' && p.value !== null ? p.value.value : p.value
        return `<div dir="rtl" style="font-family: Vazirmatn; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 2px;">
          <span>${marker} ${seriesName}</span>
          <span style="font-weight: bold;">${toPersianDigits(Number(val || 0).toLocaleString())}</span>
        </div>`
      })
      return `<div dir="rtl" style="padding: 2px 4px;">${header}${lines.join('')}</div>`
    },
  }

  // Horizontal bar: swap xAxis and yAxis
  if (isHorizontal) {
    return {
      ...defaults,
      ...customConfig,
      tooltip: tooltipConfig,
      legend: valueCols.length > 1 ? (legendPos === 'hidden' ? { show: false } : { show: true, [legendPos]: 10, textStyle: { fontFamily: 'Vazirmatn', fontSize: 11, color: isDark ? '#cbd5e1' : '#64748b' } }) : { show: false },
      grid: {
        top: valueCols.length > 1 ? 32 : 16,
        right: 16,
        bottom: 16,
        left: 16,
        containLabel: true,
      },
      xAxis: {
        type: 'value' as const,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: {
          lineStyle: {
            color: isDark ? '#1e293b' : '#f1f5f9',
            type: 'dashed',
          },
        },
        axisLabel: { fontSize: labelFontSize, color: isDark ? '#94a3b8' : '#64748b', formatter: persianAxisFormatter },
      },
      yAxis: {
        type: 'category' as const,
        data: categoryData,
        axisLine: { lineStyle: { color: isDark ? '#334155' : '#e2e8f0' } },
        axisTick: { show: false },
        axisLabel: {
          fontSize: labelFontSize,
          color: isDark ? '#94a3b8' : '#64748b',
          overflow: 'truncate',
          width: 90,
          ellipsis: '...',
          formatter: (val: string) => toPersianDigits(val),
        },
      },
      series,
    }
  }

  return {
    ...defaults,
    ...customConfig,
    tooltip: tooltipConfig,
    legend: valueCols.length > 1 ? (legendPos === 'hidden' ? { show: false } : { show: true, [legendPos]: 10, textStyle: { fontFamily: 'Vazirmatn', fontSize: 11, color: isDark ? '#cbd5e1' : '#64748b' } }) : { show: false },
    grid: {
      top: valueCols.length > 1 ? 32 : 16,
      right: 12,
      bottom: valueCols.length > 1 ? 30 : 16,
      left: 12,
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      data: categoryData,
      axisLine: { lineStyle: { color: isDark ? '#334155' : '#e2e8f0' } },
      axisTick: { show: false },
      axisLabel: {
        rotate: categoryData.length > 5 ? 25 : 0,
        fontSize: labelFontSize,
        color: isDark ? '#94a3b8' : '#64748b',
        hideOverlap: true,
        overflow: 'truncate',
        width: 80,
        ellipsis: '...',
        formatter: (val: string) => toPersianDigits(val),
      },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: {
        lineStyle: {
          color: isDark ? '#1e293b' : '#f1f5f9',
          type: 'dashed',
        },
      },
      axisLabel: {
        fontSize: labelFontSize,
        color: isDark ? '#94a3b8' : '#64748b',
        formatter: persianAxisFormatter,
      },
    },
    series,
  }
}

export default function ChartWidget({
  widget,
  dashboardFilters = [],
  dashboardControlFilters = [],
  onFilter,
  onDrillDown,
  drillBreadcrumb = [],
  onDrillUp,
}: ChartWidgetProps) {
  const chartRef = useRef<HTMLDivElement>(null)
  const chartInstance = useRef<echarts.ECharts | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tableData, setTableData] = useState<{ columns: string[]; rows: Record<string, unknown>[] } | null>(null)
  const [pivotData, setPivotData] = useState<{
    columns: string[]
    colValues: string[]
    rows: Record<string, unknown>[]
    footerRow: Record<string, unknown> | null
    rowDimension: string
    colDimension: string
  } | null>(null)
  const [pivotSearch, setPivotSearch] = useState('')
  const [kpiData, setKpiData] = useState<{ value: string; rawValue?: number; breakdown?: string } | null>(null)
  const [leaderData, setLeaderData] = useState<{ name: string; value: number } | null>(null)
  const [statementPayer, setStatementPayer] = useState<{ code: string; name: string } | null>(null)
  const { user } = useAuthStore()

  const handleCustomerCellClick = async (row: Record<string, unknown>, col: string) => {
    if (!canOpenCustomerStatement(user)) return
    const rawCode = row.payer_code != null ? String(row.payer_code).trim() : ''
    const rawName = String(row.payer_name ?? row.payer ?? row[col] ?? '').trim()
    if (rawCode) {
      setStatementPayer({ code: rawCode, name: rawName || rawCode })
      return
    }
    if (!rawName) return
    try {
      const res = await api.get('/billing/payers/', { params: { search: rawName } })
      const list = Array.isArray(res.data) ? res.data : (res.data?.results || [])
      const match =
        list.find((p: any) => String(p.name || '').trim() === rawName) ||
        list[0]
      if (match?.code) {
        setStatementPayer({ code: String(match.code), name: String(match.name || rawName) })
      }
    } catch {
      // ignore lookup error
    }
  }

  const usesECharts = !CARD_TYPES.has(widget.chartType)
  const chartBgColor = (widget.chartConfig as Record<string, unknown>)?.bgColor as string | undefined
  const chartBgImage = (widget.chartConfig as Record<string, unknown>)?.bgImage as string | undefined

  // Initialize and dispose chart instance (skip for non-ECharts types)
  useEffect(() => {
    if (!chartRef.current || !usesECharts) return

    const chart = echarts.init(chartRef.current, undefined, { renderer: 'canvas' })
    chartInstance.current = chart

    const resizeObserver = new ResizeObserver(() => {
      if (!chart.isDisposed()) {
        chart.resize()
      }
    })
    resizeObserver.observe(chartRef.current)

    return () => {
      resizeObserver.disconnect()
      if (!chart.isDisposed()) {
        chart.dispose()
      }
      chartInstance.current = null
    }
  }, [usesECharts])

  const fetchData = useCallback(async () => {
    setTableData(null)
    setPivotData(null)
    setKpiData(null)
    setLeaderData(null)
    setError(null)

    if (usesECharts && (!chartInstance.current || chartInstance.current.isDisposed())) {
      return
    }

    if (!widget.datasetId) {
      if (usesECharts && chartInstance.current && !chartInstance.current.isDisposed()) {
        chartInstance.current.setOption({
          graphic: {
            type: 'text',
            left: 'center',
            top: 'middle',
            style: {
              text: 'منبع داده تعیین نشده\nاز پنل تنظیمات، مجموعه داده را انتخاب کنید',
              fontSize: 13,
              fill: '#9ca3af',
              textAlign: 'center',
              lineHeight: 20,
            },
          },
        }, true)
      }
      return
    }

    setLoading(true)

    try {
      const isPivot = widget.chartType === 'pivot_table' || Boolean((widget.chartConfig as any)?.pivotConfig?.enabled)
      const pivotConfig = (widget.chartConfig as any)?.pivotConfig

      let metrics = buildMetrics(widget.chartType, widget.queryConfig, widget.columnTypes, widget.chartConfig)

      // Merge all filter sources: widget-level, dashboard control, cross-chart, and drill-down
      const widgetFilters = (widget.queryConfig?.filters as Array<{col: string; op: string; val: string | number | (string | number)[]}>) || []
      const widgetColumns = (widget.queryConfig?.columns as string[]) || []
      const drillFilters = (drillBreadcrumb || []).map((crumb) => ({
        col: crumb.col, op: 'eq' as const, val: crumb.value,
      }))
      const mergedFilters = [
        ...widgetFilters,
        // Dashboard-level control filters (only if the column exists in this widget's dataset and matches datasetId)
        ...dashboardControlFilters.filter((f) =>
          (f.datasetId === undefined || f.datasetId === null || f.datasetId === widget.datasetId) &&
          (widgetColumns.length === 0 || widgetColumns.includes(f.col))
        ),
        // Cross-chart filters from chart click interactions
        ...dashboardFilters
          .filter((f) => f.sourceWidgetId !== widget.id && widgetColumns.includes(f.col))
          .map((f) => ({ col: f.col, op: f.op, val: f.val })),
        ...drillFilters,
      ]

      const customSql = widget.queryConfig?.custom_sql as string | undefined

      let reqColumns = (widget.queryConfig?.columns as string[]) || undefined
      const kpiFormula = (widget.chartConfig as any)?.kpiFormula
      if (widget.chartType === 'kpi' && kpiFormula?.enabled && kpiFormula.metricA?.col && kpiFormula.metricB?.col) {
        reqColumns = Array.from(new Set([kpiFormula.metricA.col, kpiFormula.metricB.col]))
      }

      let pivotDimensions: string[] | undefined
      if (isPivot && pivotConfig?.rowDimension && pivotConfig?.colDimension) {
        pivotDimensions = [pivotConfig.rowDimension, pivotConfig.colDimension]
        const mCol = pivotConfig.metricCol || 'id'
        const rawAgg = pivotConfig.aggFunc || 'COUNT'
        // When counting rows/invoices per customer and service type, COUNT is the primary aggregator
        const actualAgg =
          mCol === pivotConfig.colDimension || mCol === pivotConfig.rowDimension || rawAgg === 'COUNT_DISTINCT'
            ? 'COUNT'
            : rawAgg
        metrics = {
          [mCol]: actualAgg,
        }
        reqColumns = Array.from(
          new Set([pivotConfig.rowDimension, pivotConfig.colDimension, mCol].filter(Boolean))
        )
      }

      const res = await api.post(`/datasets/${widget.datasetId}/query/`, {
        columns: reqColumns,
        dimensions: pivotDimensions,
        metrics: metrics || undefined,
        date_truncs: widget.queryConfig?.date_truncs || undefined,
        filters: mergedFilters.length > 0 ? mergedFilters : undefined,
        custom_sql: customSql || undefined,
      })

      const result: QueryResult = res.data

      const chart = chartInstance.current
      if (usesECharts && (!chart || chart.isDisposed())) return

      if (isPivot && pivotConfig?.rowDimension && pivotConfig?.colDimension) {
        const transformed = transformToPivotTable(
          result.data,
          pivotConfig.rowDimension,
          pivotConfig.colDimension,
          pivotConfig.metricCol,
          {
            showRowTotals: pivotConfig.showRowTotals !== false,
            showColTotals: pivotConfig.showColTotals !== false,
          }
        )
        setPivotData(transformed)
      } else if (widget.chartType === 'table') {
        setTableData({ columns: result.columns, rows: result.data })
      } else if (widget.chartType === 'leader_kpi') {
        // Leader KPI: first column = dimension (name), last column = metric (count)
        const dimCol = result.columns[0]
        const valueCol = result.columns.length > 1 ? result.columns[result.columns.length - 1] : result.columns[0]
        if (result.data.length > 0 && dimCol) {
          let bestRow = result.data[0]
          let bestVal = Number(bestRow[valueCol]) || 0
          for (const row of result.data) {
            const v = Number(row[valueCol]) || 0
            if (v > bestVal) {
              bestVal = v
              bestRow = row
            }
          }
          setLeaderData({ name: String(bestRow[dimCol] ?? ''), value: bestVal })
        }
      } else if (widget.chartType === 'kpi') {
        const kpiFormula = (widget.chartConfig as any)?.kpiFormula
        let num = 0
        let breakdownText = ''

        if (kpiFormula?.enabled && kpiFormula.metricA?.col && kpiFormula.metricB?.col && result.data.length > 0) {
          const row = result.data[0]
          const colA = kpiFormula.metricA.col
          const colB = kpiFormula.metricB.col
          const valA = Number(row[colA] ?? row[`${(kpiFormula.metricA.agg || 'sum').toLowerCase()}_${colA}`] ?? Object.values(row)[0]) || 0
          const valB = Number(row[colB] ?? row[`${(kpiFormula.metricB.agg || 'sum').toLowerCase()}_${colB}`] ?? Object.values(row)[1]) || 0

          switch (kpiFormula.operator) {
            case 'subtract':
              num = valA - valB
              break
            case 'percent':
              num = valB !== 0 ? (valA / valB) * 100 : 0
              break
            case 'divide':
              num = valB !== 0 ? valA / valB : 0
              break
            case 'add':
              num = valA + valB
              break
            case 'multiply':
              num = valA * valB
              break
            case 'custom':
              try {
                const expr = (kpiFormula.customExpression || 'A - B')
                  .replace(/A/g, String(valA))
                  .replace(/B/g, String(valB))
                num = Number(Function(`"use strict"; return (${expr})`)()) || 0
              } catch {
                num = 0
              }
              break
            default:
              num = valA - valB
          }

          if (kpiFormula.showBreakdown !== false) {
            const opSymbol =
              kpiFormula.operator === 'subtract' ? '−' :
              kpiFormula.operator === 'add' ? '+' :
              kpiFormula.operator === 'percent' ? '÷ (درصد)' :
              kpiFormula.operator === 'divide' ? '÷' :
              kpiFormula.operator === 'multiply' ? '×' :
              kpiFormula.customExpression || 'فرمول'

            const labelA = kpiFormula.metricA.label || colA
            const labelB = kpiFormula.metricB.label || colB
            breakdownText = `${labelA}: ${toPersianDigits(Number(valA).toLocaleString())} ${opSymbol} ${labelB}: ${toPersianDigits(Number(valB).toLocaleString())}`
          }
        } else {
          const metricCols = Object.keys(metrics || {})
          const valueCol = metricCols[0] || result.columns[result.columns.length - 1]
          const rawVal = result.data.length > 0 ? result.data[0][valueCol] : 0
          num = Number(rawVal) || 0
        }

        const fmt = (widget.chartConfig as Record<string, unknown>)?.kpiFormat as KpiFormat | undefined
        const formatted = formatKpiValue(num, fmt)

        setKpiData({ value: formatted, rawValue: num, breakdown: breakdownText })
      } else {
        if (!chart) return
        const chartOption = buildChartOption(
          widget.chartType,
          result,
          widget.chartConfig || {}
        )
        const isRTL = document.documentElement.dir === 'rtl'
        const finalOption = applyRTL(
          chartOption as import('echarts').EChartsOption,
          isRTL
        )
        chart.setOption(finalOption as Record<string, unknown>, true)
        requestAnimationFrame(() => {
          if (!chart.isDisposed()) {
            chart.resize()
          }
        })

        // Add cross-chart filter click handler
        if (onFilter) {
          chart.off('click')
          chart.on('click', (params: { seriesType?: string; name?: string; value?: unknown }) => {
            // For pie/donut: click slice → filter by category
            if (params.seriesType === 'pie' && params.name) {
              const dimCol = result.columns[0]
              onFilter({
                col: dimCol,
                op: 'eq',
                val: params.name,
                sourceWidgetId: widget.id,
              })
            }
            // For bar/line/area: click bar → filter by category
            if ((params.seriesType === 'bar' || params.seriesType === 'line') && params.name) {
              const dimCol = result.columns[0]
              onFilter({
                col: dimCol,
                op: 'eq',
                val: params.name,
                sourceWidgetId: widget.id,
              })
            }
          })
        }
      }
    } catch (err: unknown) {
      console.error('Chart fetch error:', err)
      let message = 'خطا در بارگذاری داده'
      if (err instanceof Error && err.message.startsWith('MAP_NOT_REGISTERED:')) {
        const mapName = err.message.split(':')[1]
        const mapUrl = (widget.chartConfig as Record<string, unknown>)?.mapUrl as string | undefined
        if (mapUrl) {
          try {
            await registerMap(mapName, mapUrl)
            // Re-fetch and render after registering the map
            setLoading(true)
            const retryRes = await api.post(`/datasets/${widget.datasetId}/query/`, {
              columns: widget.queryConfig?.columns || undefined,
              metrics: buildMetrics(widget.chartType, widget.queryConfig, widget.columnTypes) || undefined,
              date_truncs: widget.queryConfig?.date_truncs || undefined,
            })
            const retryResult: QueryResult = retryRes.data
            const chart = chartInstance.current
            if (chart && !chart.isDisposed()) {
              const retryOption = buildChartOption(widget.chartType, retryResult, widget.chartConfig || {})
              const retryFinal = applyRTL(retryOption as import('echarts').EChartsOption, document.documentElement.dir === 'rtl')
              chart.setOption(retryFinal as Record<string, unknown>, true)
              requestAnimationFrame(() => {
                if (!chart.isDisposed()) {
                  chart.resize()
                }
              })
              setError(null)
            }
            return
          } catch {
            message = `خطا در بارگذاری فایل نقشه از آدرس: ${mapUrl}`
          }
        } else {
          message = `نقشه "${mapName}" ثبت نشده است. لطفاً فایل GeoJSON نقشه را در تنظیمات نمودار تنظیم کنید.`
        }
      } else if (err instanceof Error) {
        message = err.message
      }
      setError(message)
    } finally {
      setLoading(false)
    }
  }, [usesECharts, widget, dashboardFilters, dashboardControlFilters, drillBreadcrumb, onFilter])

  useEffect(() => {
    const timer = setTimeout(() => fetchData(), 0)
    return () => clearTimeout(timer)
  }, [fetchData])

  if (loading && CARD_TYPES.has(widget.chartType)) {
    return <WidgetLoadingSkeleton chartType={widget.chartType} />
  }

  if (
    (widget.chartType === 'pivot_table' || (widget.chartType === 'table' && Boolean((widget.chartConfig as any)?.pivotConfig?.enabled))) &&
    pivotData
  ) {
    const filteredRows = pivotSearch.trim()
      ? pivotData.rows.filter((r) =>
          String(r[pivotData.rowDimension] ?? '').includes(pivotSearch.trim())
        )
      : pivotData.rows

    return (
      <div className="h-full flex flex-col overflow-hidden text-xs bg-white dark:bg-nx-navy" dir="rtl">
        {/* Search bar & summary header — ERP Card Style */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200/80 dark:border-nx-navy-border bg-slate-50/80 dark:bg-nx-navy-elevated/60 shrink-0">
          <div className="relative flex-1 max-w-[220px] sm:max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={pivotSearch}
              onChange={(e) => setPivotSearch(e.target.value)}
              placeholder={`جستجو در ${pivotData.rowDimension}…`}
              className="w-full text-xs pr-8 pl-6 py-1.5 rounded-xl border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy text-slate-800 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-nx-blue/30 focus:border-nx-blue transition-all"
            />
            {pivotSearch && (
              <button
                onClick={() => setPivotSearch('')}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
                title="پاک کردن جستجو"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-200/70 dark:bg-white/10 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              {toPersianDigits(filteredRows.length)} سطر
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-[10px] font-semibold text-nx-blue dark:text-blue-400">
              {toPersianDigits(pivotData.colValues.length)} {pivotData.colDimension}
            </span>
          </div>
        </div>

        {/* Pivot Matrix Table — Enhanced Touch / Mobile Momentum Scrolling */}
        <div className="flex-1 overflow-auto touch-pan-x overscroll-contain select-text scrollbar-thin">
          <table className="w-full min-w-max text-right border-collapse">
            <thead className="sticky top-0 z-20 bg-slate-50/95 dark:bg-nx-navy-elevated/95 backdrop-blur-xs border-b border-slate-200 dark:border-nx-navy-border shadow-xs">
              <tr>
                {/* Frozen Row Dimension Column Header */}
                <th className="py-2.5 px-3.5 font-bold text-slate-800 dark:text-slate-100 sticky right-0 z-30 bg-slate-100 dark:bg-nx-navy-elevated border-l border-slate-200 dark:border-nx-navy-border shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.06)] dark:shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.4)] whitespace-nowrap text-xs">
                  {pivotData.rowDimension}
                </th>
                {pivotData.colValues.map((colName) => (
                  <th
                    key={colName}
                    className="py-2.5 px-3 text-center font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap min-w-[95px] text-xs border-b border-slate-200/80 dark:border-nx-navy-border"
                  >
                    {colName}
                  </th>
                ))}
                {pivotData.columns.includes('جمع کل') && (
                  <th className="py-2.5 px-3.5 text-center font-extrabold text-nx-blue dark:text-blue-400 bg-blue-50/70 dark:bg-nx-blue/20 min-w-[105px] border-r border-slate-200 dark:border-nx-navy-border whitespace-nowrap text-xs">
                    جمع کل
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={pivotData.columns.length + 1}
                    className="py-10 text-center text-slate-400 dark:text-nx-mist text-xs"
                  >
                    موردی یافت نشد.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const rowLabel = String(row[pivotData.rowDimension] ?? '')
                  return (
                    <tr
                      key={`${rowLabel}-${idx}`}
                      className="group even:bg-slate-50/40 dark:even:bg-white/[0.02] hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors"
                    >
                      {/* Frozen Row Dimension Cell */}
                      <td className="py-2 px-3.5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap sticky right-0 z-10 bg-white dark:bg-nx-navy group-hover:bg-blue-50/40 dark:group-hover:bg-nx-navy-elevated group-even:bg-slate-50/60 dark:group-even:bg-white/[0.03] border-l border-slate-200/90 dark:border-nx-navy-border shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.06)] dark:shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.4)] transition-colors">
                        {rowLabel}
                      </td>
                      {pivotData.colValues.map((colName) => {
                        const val = Number(row[colName]) || 0
                        return (
                          <td
                            key={colName}
                            className="py-2 px-3 text-center whitespace-nowrap font-mono tabular-nums text-xs transition-colors"
                          >
                            {val > 0 ? (
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {toPersianDigits(val.toLocaleString())}
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600 font-light select-none">—</span>
                            )}
                          </td>
                        )
                      })}
                      {pivotData.columns.includes('جمع کل') && (
                        <td className="py-2 px-3.5 text-center font-bold text-slate-900 dark:text-white bg-blue-50/30 dark:bg-blue-950/20 border-r border-slate-200 dark:border-nx-navy-border whitespace-nowrap font-mono tabular-nums text-xs">
                          {toPersianDigits((Number(row['جمع کل']) || 0).toLocaleString())}
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
            {pivotData.footerRow && (
              <tfoot className="sticky bottom-0 z-20 bg-slate-100/95 dark:bg-nx-navy-elevated/95 backdrop-blur-xs font-bold text-slate-900 dark:text-white border-t-2 border-slate-200 dark:border-nx-navy-border shadow-xs">
                <tr>
                  <td className="py-2.5 px-3.5 sticky right-0 z-30 bg-slate-100 dark:bg-nx-navy-elevated border-l border-slate-300 dark:border-nx-navy-border shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.06)] font-extrabold text-slate-900 dark:text-white">
                    جمع کل
                  </td>
                  {pivotData.colValues.map((colName) => (
                    <td key={colName} className="py-2.5 px-3 text-center whitespace-nowrap font-mono tabular-nums text-xs font-bold text-slate-800 dark:text-slate-100">
                      {toPersianDigits((Number(pivotData.footerRow![colName]) || 0).toLocaleString())}
                    </td>
                  ))}
                  {pivotData.columns.includes('جمع کل') && (
                    <td className="py-2.5 px-3.5 text-center font-black text-emerald-700 dark:text-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/40 border-r border-slate-300 dark:border-nx-navy-border whitespace-nowrap font-mono tabular-nums text-xs">
                      {toPersianDigits((Number(pivotData.footerRow!['جمع کل']) || 0).toLocaleString())}
                    </td>
                  )}
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Mobile Swipe Guidance Bar */}
        {pivotData.colValues.length > 1 && (
          <div className="sm:hidden flex items-center justify-between px-3 py-1 bg-slate-50 dark:bg-nx-navy-elevated/70 border-t border-slate-200/80 dark:border-nx-navy-border text-[10px] text-slate-500 dark:text-nx-mist shrink-0">
            <span className="flex items-center gap-1">
              <MoveHorizontal className="w-3.5 h-3.5 text-nx-blue animate-pulse" />
              <span>برای پیمایش ستون‌ها به طرفین بکشید</span>
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {toPersianDigits(pivotData.colValues.length)} ستون
            </span>
          </div>
        )}
      </div>
    )
  }

  if (widget.chartType === 'table' && tableData) {
    const columnLabels = ((widget.chartConfig as Record<string, unknown>)?.columnLabels as Record<string, string>) || {}
    const statementLockAllowed = canOpenCustomerStatement(user)
    const hasCustomerCol = tableData.columns.some((c) => c === 'payer_code' || c === 'payer_name' || c === 'payer')
    const statementClickEnabled =
      (widget.chartConfig as Record<string, unknown>)?.enableCustomerStatementClick !== false && hasCustomerCol
    const tableSearchTerm = pivotSearch.trim().toLowerCase()
    const visibleRows = tableSearchTerm
      ? tableData.rows.filter((row) =>
          tableData.columns.some((col) =>
            String(row[col] ?? '').toLowerCase().includes(tableSearchTerm)
          )
        )
      : tableData.rows

    return (
      <div className="h-full flex flex-col overflow-hidden text-xs bg-white dark:bg-nx-navy" dir="rtl">
        {/* Search bar & summary header — matches Pivot Table style */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-nx-navy-border bg-slate-50/70 dark:bg-white/[0.03] shrink-0">
          <div className="relative flex-1 min-w-[140px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={pivotSearch}
              onChange={(e) => setPivotSearch(e.target.value)}
              placeholder="جستجو در جدول..."
              className="w-full pr-8 pl-6 py-1 text-xs rounded-lg border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-nx-blue"
            />
            {pivotSearch && (
              <button
                type="button"
                onClick={() => setPivotSearch('')}
                className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-200/70 dark:bg-white/10 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              {toPersianDigits(visibleRows.length)} سطر
            </span>
          </div>
        </div>

        {/* Drill-down breadcrumb */}
        {drillBreadcrumb.length > 0 && onDrillUp && (
          <div className="flex items-center gap-1 px-3 py-1.5 bg-nx-blue/10 dark:bg-nx-blue/20 text-xs border-b border-slate-200 dark:border-nx-navy-border shrink-0">
            <button onClick={() => onDrillUp(-1)} className="text-nx-blue hover:text-nx-blue font-medium">
              همه
            </button>
            {drillBreadcrumb.map((crumb, idx) => (
              <span key={idx} className="flex items-center gap-1">
                <span className="text-nx-mist">/</span>
                <button
                  onClick={() => onDrillUp(idx)}
                  className="text-nx-blue hover:text-nx-blue"
                >
                  {crumb.value}
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-auto touch-pan-x overscroll-contain select-text scrollbar-thin">
          <table className="w-full min-w-max text-right border-collapse">
            <thead className="sticky top-0 z-20 bg-slate-50/95 dark:bg-nx-navy-elevated/95 backdrop-blur-xs border-b border-slate-200 dark:border-nx-navy-border shadow-xs">
              <tr>
                {tableData.columns.map((col) => (
                  <th
                    key={col}
                    className="py-2.5 px-3.5 text-right font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap text-xs border-b border-slate-200/80 dark:border-nx-navy-border"
                  >
                    {columnLabels[col]?.trim() || col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={tableData.columns.length}
                    className="py-10 text-center text-slate-400 dark:text-nx-mist text-xs"
                  >
                    موردی یافت نشد.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row, idx) => (
                  <tr
                    key={idx}
                    className="even:bg-slate-50/40 dark:even:bg-white/[0.02] hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors"
                  >
                    {tableData.columns.map((col, colIdx) => {
                      const raw = row[col]
                      const isNumeric = typeof raw === 'number'
                      const cellVal = Number(raw)
                      const condBg = !Number.isNaN(cellVal)
                        ? evalConditionalRules(readConditionalRules(widget.chartConfig || {}), cellVal)
                        : null
                      const isCustomerCol = col === 'payer_name' || col === 'payer' || col === 'payer_code'
                      const canClickStatement = isCustomerCol && statementClickEnabled && statementLockAllowed
                      const blockNonManagerCustomerClick = isCustomerCol && statementClickEnabled && !statementLockAllowed
                      const cellClickable = canClickStatement || (!blockNonManagerCustomerClick && Boolean(onDrillDown))
                      return (
                        <td
                          key={col}
                          title={canClickStatement ? 'مشاهده کارت عملکرد مشتری' : undefined}
                          className={`py-2 px-3.5 text-right whitespace-nowrap text-xs transition-colors ${
                            canClickStatement
                              ? 'font-semibold text-nx-blue dark:text-blue-400 hover:underline cursor-pointer'
                              : colIdx === 0
                                ? 'font-semibold text-slate-900 dark:text-slate-100'
                                : isNumeric
                                  ? 'font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200'
                                  : 'text-slate-700 dark:text-slate-200'
                          } ${
                            !canClickStatement && cellClickable
                              ? 'cursor-pointer hover:bg-nx-blue/10 dark:hover:bg-nx-blue/30'
                              : ''
                          }`}
                          style={condBg ? { backgroundColor: condBg } : undefined}
                          onClick={
                            canClickStatement
                              ? (e) => {
                                  e.stopPropagation()
                                  void handleCustomerCellClick(row, col)
                                }
                              : !blockNonManagerCustomerClick && onDrillDown
                                ? () => onDrillDown(col, String(raw ?? ''))
                                : undefined
                          }
                        >
                          {raw != null && raw !== '' ? (
                            isNumeric ? (
                              toPersianDigits((raw as number).toLocaleString())
                            ) : (
                              String(raw)
                            )
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600 font-light select-none">—</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {statementPayer && (
          <PayerStatementModal
            payerCode={statementPayer.code}
            payerName={statementPayer.name}
            onClose={() => setStatementPayer(null)}
          />
        )}
      </div>
    )
  }

  if (widget.chartType === 'leader_kpi') {
    if (loading && !leaderData) {
      return <WidgetLoadingSkeleton chartType="leader_kpi" />
    }
    if (error) {
      return (
        <div className="flex items-center justify-center h-full p-4">
          <span className="text-sm text-nx-danger-500 text-center">خطا: {error}</span>
        </div>
      )
    }
    if (leaderData) {
      const cfg = widget.chartConfig || {}
      const condColor = evalConditionalRules(readConditionalRules(cfg), leaderData.value)
      const leaderColor = condColor || (cfg.singleColor as string) || undefined

      return (
        <div className="flex flex-col items-center justify-center h-full w-full p-2 gap-2 flex-1 animate-in fade-in duration-500">
          <span className="text-nx-warning-500 text-3xl">🏆</span>
          <span
            className="font-extrabold leading-none text-nx-blue dark:text-nx-blue text-center"
            style={{ fontSize: '28px', color: leaderColor }}
          >
            <AnimatedTypedText text={leaderData.name} />
          </span>
          <span className="text-sm text-nx-muted dark:text-nx-mist font-semibold">
            <AnimatedNumber value={leaderData.value} format={(cfg.kpiFormat as KpiFormat) || undefined} />
          </span>
        </div>
      )
    }
    return (
      <div className="flex items-center justify-center h-full w-full text-nx-mist text-sm">
        منبع داده تعیین نشده
      </div>
    )
  }

  if (widget.chartType === 'kpi') {
    if (loading && !kpiData) {
      return <WidgetLoadingSkeleton chartType="kpi" />
    }
    if (error) {
      return (
        <div className="flex items-center justify-center h-full p-4">
          <span className="text-sm text-nx-danger-500 text-center">خطا: {error}</span>
        </div>
      )
    }
    if (kpiData) {
      const cfg = widget.chartConfig || {}
      // Color precedence: conditional rule → explicit singleColor → default
      const kpiVal = kpiData.rawValue ?? 0
      const condColor = evalConditionalRules(readConditionalRules(cfg), kpiVal)
      const kpiColor =
        condColor ||
        (cfg.singleColor as string) ||
        undefined

      return (
        <div className="flex flex-col items-center justify-center h-full w-full p-2 flex-1 animate-in fade-in duration-500">
          <span
            className="font-extrabold leading-none text-nx-blue dark:text-nx-blue text-center"
            style={{
              fontSize: '32px',
              color: kpiColor,
            }}
          >
            {kpiData.rawValue !== undefined ? (
              <AnimatedNumber value={kpiData.rawValue} format={(cfg.kpiFormat as KpiFormat) || undefined} />
            ) : (
              kpiData.value
            )}
          </span>
          {kpiData.breakdown && (
            <p className="text-[11px] text-slate-500 dark:text-nx-mist mt-2.5 text-center max-w-[95%] truncate font-medium" title={kpiData.breakdown}>
              <AnimatedTypedText text={kpiData.breakdown} />
            </p>
          )}
        </div>
      )
    }
    return (
      <div className="flex items-center justify-center h-full w-full text-nx-mist text-sm">
        منبع داده تعیین نشده
      </div>
    )
  }

  if (widget.chartType === 'table' && error) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <span className="text-sm text-nx-danger-500 text-center">خطا: {error}</span>
      </div>
    )
  }

  if (error && !loading) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <span className="text-sm text-nx-danger-500 text-center">خطا: {error}</span>
      </div>
    )
  }

  const containerStyle: React.CSSProperties = {
    height: '100%',
    width: '100%',
    minHeight: 0,
    flex: 1,
    backgroundColor: chartBgColor || undefined,
    backgroundImage: chartBgImage ? `url(${chartBgImage})` : undefined,
    backgroundSize: chartBgImage ? 'cover' : undefined,
    backgroundPosition: chartBgImage ? 'center' : undefined,
  }

  return (
    <div className="relative w-full h-full flex-1">
      {loading && (
        <div className="absolute inset-0 z-10 bg-white/80 dark:bg-nx-navy/80 backdrop-blur-[1px]">
          <WidgetLoadingSkeleton chartType={widget.chartType} />
        </div>
      )}
      <div
        ref={chartRef}
        dir="ltr"
        style={containerStyle}
        className={`w-full h-full flex-1 transition-opacity duration-500 ${loading ? 'opacity-20' : 'opacity-100'}`}
      />
    </div>
  )
}
