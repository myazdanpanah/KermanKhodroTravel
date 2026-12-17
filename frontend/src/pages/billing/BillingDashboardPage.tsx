import { useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts'
import api from '../../api/client'
import { useToast } from '../../components/Toast'
import { useAuthStore } from '../../store/authStore'
import { rial, num, toPersianDigits } from './shared'
import PayerStatementModal from './PayerStatementModal'
import BankBalancesModal from './BankBalancesModal'
import { PageHeader, Spinner, Surface } from '../../components/ui'
import { CHART_INK, CHART_SERIES } from '../../lib/chartTokens'
import {
  LayoutDashboard, Wallet, ReceiptText, AlertCircle, Landmark, PieChart as PieIcon,
  Calendar
} from 'lucide-react'

interface Summary {
  totals: { invoices: number; manual_debts: number; payments: number; credits: number }
  outstanding: number
  bank_balance: number
  per_service: { invoice_type: string; amount: number }[]
  per_payer: { payer_code: string; payer: string; amount: number }[]
  monthly: {
    month?: string
    label?: string
    issue_date: string
    issue_date_jalali: string
    amount: number
    invoiced?: number
    paid?: number
  }[]
  approvals: { status: string; count: number }[]
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'در انتظار تأیید',
  approved: 'تأیید شده',
  rejected: 'رد شده',
}

const COLOR_PALETTE = [CHART_SERIES.blue, CHART_SERIES.teal, CHART_SERIES.amber, CHART_SERIES.violet, CHART_SERIES.pink, CHART_SERIES.sky, CHART_SERIES.orange, CHART_SERIES.green, CHART_SERIES.indigo, CHART_INK.light.muted]

export default function BillingDashboardPage() {
  const { toast } = useToast()
  const user = useAuthStore((s) => s.user)
  const canViewDetailedPayments = Boolean(
    user?.is_superuser ||
      ['admin', 'ceo', 'deputy', 'finance', 'financial_manager', 'finance_manager', 'vice_ceo', 'deputy_ceo', 'ghaem_magham'].includes(
        (user?.role || '').toLowerCase()
      )
  )
  const [data, setData] = useState<Summary | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedPayer, setSelectedPayer] = useState<{ code: string; name: string } | null>(null)
  const [bankModalOpen, setBankModalOpen] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const trendRef = useRef<HTMLDivElement>(null)
  const servicePieRef = useRef<HTMLDivElement>(null)
  const payerPieRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api
      .get('/billing/dashboard/summary/')
      .then((res) => setData(res.data))
      .catch((err) => {
        if (err.response?.status === 403) {
          toast('شما مجوز مشاهده خلاصه مالی را ندارید', 'error')
        } else {
          toast('خطا در دریافت خلاصهٔ مالی', 'error')
        }
      })
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadTick])

  // 1. Process Monthly Trend data: fixed 12-month period for chronological display on the curve
  const filteredMonthly = useMemo(() => {
    if (!data?.monthly) return []
    // The backend provides newest first (up to 12 months); slice 12 and reverse for chronological timeline (left to right)
    return [...data.monthly].slice(0, 12).reverse()
  }, [data?.monthly])

  // 2. Process Services: Top 5 + "سایر خدمات" as the 6th slice
  const processedServices = useMemo(() => {
    if (!data?.per_service) return []
    const list = [...data.per_service]
    if (list.length <= 5) return list

    const top5 = list.slice(0, 5)
    const remainder = list.slice(5).reduce((acc, cur) => acc + (cur.amount || 0), 0)
    if (remainder > 0) {
      top5.push({ invoice_type: 'باقی خدمات', amount: remainder })
    }
    return top5
  }, [data?.per_service])

  // 3. Process Top 10 Debtors (unpaid debt = debts - payments > 0)
  const top10Debtors = useMemo(() => {
    if (!data?.per_payer) return []
    return data.per_payer.slice(0, 10)
  }, [data?.per_payer])

  // Initialize Monthly Trend Area-Stack-Gradient chart with Invoiced & Collected series
  useEffect(() => {
    if (!trendRef.current || filteredMonthly.length === 0) return
    const isDark = document.documentElement.classList.contains('dark')
    const axisColor = isDark ? CHART_INK.dark.faint : CHART_INK.light.muted
    const splitColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(100,116,139,0.12)'
    const textColor = isDark ? CHART_INK.dark.label : CHART_INK.light.text

    const chart = echarts.init(trendRef.current)
    chart.setOption({
      textStyle: { fontFamily: 'Vazirmatn' },
      color: [CHART_SERIES.blue, CHART_SERIES.teal],
      legend: {
        data: ['صورت‌حساب‌های صادره', 'دریافت‌ها (وصول‌شده)'],
        top: 0,
        textStyle: { color: textColor, fontFamily: 'Vazirmatn', fontSize: 11 },
      },
      tooltip: {
        trigger: 'axis',
        textStyle: { fontFamily: 'Vazirmatn' },
        axisPointer: {
          type: 'cross',
          label: {
            backgroundColor: CHART_SERIES.blue,
            fontFamily: 'Vazirmatn',
            formatter: (p: any) => toPersianDigits(p.value),
          },
        },
        formatter: (params: any) => {
          let html = `<div dir="rtl" class="text-xs p-1 leading-5" style="font-family: Vazirmatn, sans-serif;">
            <strong>${params[0]?.name || ''}</strong><br/>`
          params.forEach((item: any) => {
            const dot = `<span style="display:inline-block;margin-left:5px;border-radius:10px;width:9px;height:9px;background-color:${item.color};"></span>`
            html += `${dot} ${item.seriesName}: <span class="font-bold" style="color:${item.color}">${num(item.value)} ریال</span><br/>`
          })
          html += `</div>`
          return html
        },
      },
      grid: {
        left: 16,
        right: 20,
        top: 36,
        bottom: 24,
        containLabel: true,
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: filteredMonthly.map((m) => toPersianDigits(m.label || m.issue_date_jalali || m.month)),
        axisLine: { lineStyle: { color: splitColor } },
        axisLabel: {
          color: axisColor,
          fontFamily: 'Vazirmatn',
          fontSize: 11,
          formatter: (val: string) => toPersianDigits(val),
        },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          color: axisColor,
          fontFamily: 'Vazirmatn',
          formatter: (val: number) => num(val),
        },
        splitLine: { lineStyle: { color: splitColor } },
      },
      series: [
        {
          name: 'صورت‌حساب‌های صادره',
          type: 'line',
          smooth: true,
          lineStyle: { width: 3, color: CHART_SERIES.blue },
          showSymbol: false,
          areaStyle: {
            opacity: 0.8,
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(54, 120, 246, 0.65)' },
              { offset: 1, color: 'rgba(54, 120, 246, 0.04)' },
            ]),
          },
          emphasis: { focus: 'series' },
          data: filteredMonthly.map((m) => m.invoiced ?? m.amount ?? 0),
        },
        {
          name: 'دریافت‌ها (وصول‌شده)',
          type: 'line',
          smooth: true,
          lineStyle: { width: 3, color: CHART_SERIES.teal },
          showSymbol: false,
          areaStyle: {
            opacity: 0.8,
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(36, 198, 178, 0.65)' },
              { offset: 1, color: 'rgba(36, 198, 178, 0.04)' },
            ]),
          },
          emphasis: { focus: 'series' },
          data: filteredMonthly.map((m) => m.paid ?? 0),
        },
      ],
    })

    const onResize = () => chart.resize()
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      chart.dispose()
    }
  }, [filteredMonthly])

  // Initialize Service Breakdown Pie (pie-padAngle)
  useEffect(() => {
    if (!servicePieRef.current || processedServices.length === 0) return
    const isDark = document.documentElement.classList.contains('dark')
    const textColor = isDark ? CHART_INK.dark.label : CHART_INK.light.text

    const chart = echarts.init(servicePieRef.current)
    chart.setOption({
      textStyle: { fontFamily: 'Vazirmatn' },
      tooltip: {
        trigger: 'item',
        textStyle: { fontFamily: 'Vazirmatn' },
        formatter: (params: any) => {
          return `<div dir="rtl" class="text-xs p-1 leading-5" style="font-family: Vazirmatn, sans-serif;">
            <strong>${params.name}</strong><br/>
            مبلغ: <span class="font-bold">${num(params.value)} ریال</span><br/>
            سهم: <span class="font-bold text-blue-500">${toPersianDigits(Number(params.percent).toFixed(1))}٪</span>
          </div>`
        },
      },
      legend: {
        bottom: 0,
        textStyle: { color: textColor, fontFamily: 'Vazirmatn', fontSize: 11 },
        type: 'scroll',
      },
      color: COLOR_PALETTE,
      series: [
        {
          name: 'تفکیک خدمت',
          type: 'pie',
          radius: ['42%', '66%'],
          center: ['50%', '42%'],
          avoidLabelOverlap: true,
          minAngle: 4,
          padAngle: 3,
          itemStyle: {
            borderRadius: 8,
            borderColor: isDark ? CHART_INK.dark.surface : CHART_INK.light.surface,
            borderWidth: 2,
          },
          labelLayout: {
            hideOverlap: true,
          },
          label: {
            show: true,
            position: 'outer',
            alignTo: 'none',
            lineHeight: 14,
            formatter: (p: any) => {
              if (p.percent < 3) return ''
              const name = String(p.name || '')
              const shortName = name.length > 15 ? `${name.slice(0, 14)}…` : name
              return `\u2067${shortName}: ${toPersianDigits(Number(p.percent).toFixed(0))}٪\u2069`
            },
            color: textColor,
            fontFamily: 'Vazirmatn',
            fontSize: 10.5,
          },
          labelLine: {
            show: true,
            length: 10,
            length2: 6,
            smooth: true,
            lineStyle: {
              color: isDark ? CHART_INK.light.muted : CHART_INK.dark.muted,
              width: 1,
            },
          },
          emphasis: {
            label: { show: true, fontSize: 12, fontWeight: 'bold' },
          },
          data: (() => {
            const sorted = [...processedServices].sort((a, b) => b.amount - a.amount)
            if (sorted.length <= 8) {
              return sorted.map((item) => ({
                name: item.invoice_type || 'بدون دسته‌بندی',
                value: item.amount,
                itemStyle: item.invoice_type === 'بدون دسته‌بندی' ? { color: CHART_SERIES.amber } : undefined,
              }))
            }
            const top = sorted.slice(0, 7).map((item) => ({
              name: item.invoice_type || 'بدون دسته‌بندی',
              value: item.amount,
              itemStyle: item.invoice_type === 'بدون دسته‌بندی' ? { color: CHART_SERIES.amber } : undefined,
            }))
            const others = sorted.slice(7).reduce((sum, item) => sum + item.amount, 0)
            return [...top, { name: 'سایر', value: others, itemStyle: { color: isDark ? CHART_INK.light.muted : CHART_INK.light.faint } }]
          })(),
        },
      ],
    })

    const onResize = () => chart.resize()
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      chart.dispose()
    }
  }, [processedServices])

  // Initialize Top 10 Debtors Pie (pie-padAngle)
  useEffect(() => {
    if (!payerPieRef.current || top10Debtors.length === 0) return
    const isDark = document.documentElement.classList.contains('dark')
    const textColor = isDark ? CHART_INK.dark.label : CHART_INK.light.text

    const chart = echarts.init(payerPieRef.current)
    chart.setOption({
      textStyle: { fontFamily: 'Vazirmatn' },
      tooltip: {
        trigger: 'item',
        textStyle: { fontFamily: 'Vazirmatn' },
        formatter: (params: any) => {
          return `<div dir="rtl" class="text-xs p-1 leading-5" style="font-family: Vazirmatn, sans-serif;">
            <strong>${params.name}</strong><br/>
            مانده بدهی پرداخت‌نشده: <span class="font-bold text-rose-500">${num(params.value)} ریال</span><br/>
            سهم از بدهی‌های برتر: <span class="font-bold">${toPersianDigits(Number(params.percent).toFixed(1))}٪</span>
          </div>`
        },
      },
      legend: {
        bottom: 0,
        textStyle: { color: textColor, fontFamily: 'Vazirmatn', fontSize: 11 },
        type: 'scroll',
      },
      color: [CHART_SERIES.red, CHART_SERIES.orange, CHART_SERIES.amber, CHART_SERIES.blue, CHART_SERIES.violet, CHART_SERIES.teal, CHART_SERIES.pink, CHART_SERIES.sky, CHART_SERIES.tealDark, CHART_INK.light.muted],
      series: [
        {
          name: '۱۰ بدهکار برتر',
          type: 'pie',
          radius: ['42%', '66%'],
          center: ['50%', '42%'],
          avoidLabelOverlap: true,
          minAngle: 4,
          padAngle: 3,
          itemStyle: {
            borderRadius: 8,
            borderColor: isDark ? CHART_INK.dark.surface : CHART_INK.light.surface,
            borderWidth: 2,
          },
          labelLayout: {
            hideOverlap: true,
          },
          label: {
            show: true,
            position: 'outer',
            alignTo: 'none',
            lineHeight: 14,
            formatter: (p: any) => {
              if (p.percent < 3) return ''
              const name = String(p.name || '')
              const shortName = name.length > 15 ? `${name.slice(0, 14)}…` : name
              return `\u2067${shortName}: ${toPersianDigits(Number(p.percent).toFixed(0))}٪\u2069`
            },
            color: textColor,
            fontFamily: 'Vazirmatn',
            fontSize: 10.5,
          },
          labelLine: {
            show: true,
            length: 10,
            length2: 6,
            smooth: true,
            lineStyle: {
              color: isDark ? CHART_INK.light.muted : CHART_INK.dark.muted,
              width: 1,
            },
          },
          emphasis: {
            label: { show: true, fontSize: 12, fontWeight: 'bold' },
          },
          data: (() => {
            const sorted = [...top10Debtors].sort((a, b) => b.amount - a.amount)
            if (sorted.length <= 8) {
              return sorted.map((p) => ({ name: p.payer, value: p.amount }))
            }
            const top = sorted.slice(0, 7).map((p) => ({ name: p.payer, value: p.amount }))
            const others = sorted.slice(7).reduce((sum, p) => sum + p.amount, 0)
            return [...top, { name: 'سایر', value: others, itemStyle: { color: isDark ? CHART_INK.light.muted : CHART_INK.light.faint } }]
          })(),
        },
      ],
    })

    chart.on('click', (params: any) => {
      if (!canViewDetailedPayments) return
      const match = top10Debtors.find((p) => p.payer === params.name)
      if (match) {
        setSelectedPayer({ code: match.payer_code, name: match.payer })
      }
    })

    const onResize = () => chart.resize()
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      chart.dispose()
    }
  }, [top10Debtors])

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-slate-500 dark:text-nx-mist">
        <Spinner size="lg" className="text-nx-blue" aria-label="در حال بارگذاری" />
        <p className="text-sm">در حال بارگذاری داشبورد مالی…</p>
      </div>
    )
  }
  if (!data) {
    return <div className="p-10 text-center text-sm text-nx-muted dark:text-nx-mist">داده‌ای برای نمایش نیست.</div>
  }

  const cards: {
    label: string
    value: number
    icon: typeof Wallet
    color: string
    onClick?: () => void
  }[] = [
    { label: 'جمع صورت‌حساب‌ها', value: data.totals.invoices, icon: ReceiptText, color: 'text-nx-blue bg-nx-blue/10' },
    { label: 'جمع پرداخت‌ها', value: data.totals.payments, icon: Wallet, color: 'text-emerald-500 bg-emerald-500/10' },
    { label: 'مانده وصول‌نشده', value: data.outstanding, icon: AlertCircle, color: 'text-rose-500 bg-rose-500/10' },
    {
      label: 'مانده موجودی بانک‌ها',
      value: data.bank_balance ?? 0,
      icon: Landmark,
      color: 'text-nx-teal-ink dark:text-nx-teal bg-nx-teal/10',
      onClick: () => setBankModalOpen(true),
    },
  ]

  return (
    <div className="space-y-5" dir="rtl">
      <PageHeader
        title="داشبورد مالی"
        subtitle="خلاصهٔ شاخص‌های مالی، نمودار روند، تفکیک خدمات و مانده بدهکاران"
        icon={LayoutDashboard}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, color, onClick }) => {
          const inner = (
            <>
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${color}`}>
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <span className="text-xs text-nx-muted dark:text-nx-mist">{label}</span>
                <p className="truncate text-lg font-bold text-nx-navy dark:text-white">{rial(value)}</p>
              </div>
            </>
          )
          return onClick ? (
            <Surface
              key={label}
              as="button"
              onClick={onClick}
              className="flex w-full items-center gap-3 text-right cursor-pointer transition hover:border-nx-teal/50 hover:shadow-md"
            >
              {inner}
            </Surface>
          ) : (
            <Surface key={label} className="flex items-center gap-3">
              {inner}
            </Surface>
          )
        })}
      </div>

      {/* 1. Monthly Trend: Dual Gradient Area Curves (Invoices & Collections) - Fixed 12-month */}
      <Surface>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <div>
            <h2 className="text-sm font-semibold text-nx-navy dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-nx-blue" />
              روند ماهانه صدور صورت‌حساب‌ها و دریافت‌ها (دوره ۱۲ ماهه)
            </h2>
            <p className="text-xs text-nx-muted dark:text-nx-mist">مقایسه تحلیلی روند صدور فاکتورها و دریافت‌های وصول‌شده در ۱۲ ماه اخیر</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-nx-blue/25 bg-nx-blue/10 px-3 py-1 text-xs font-medium text-nx-blue dark:border-nx-blue/25 dark:text-nx-blue-300">
            <Calendar className="h-3.5 w-3.5" />
            دورهٔ ۱۲ ماهه
          </span>
        </div>
        <div ref={trendRef} className="mt-2 h-72 w-full" />
      </Surface>

      {/* 2. Top 10 Debtors (pie-padAngle) & 3. Services Breakdown (Top 5 + باقی خدمات) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Top 10 Debtors Pie Chart */}
        <Surface className="flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-nx-navy dark:text-white flex items-center gap-2">
              <PieIcon className="w-4 h-4 text-rose-500" />
              ۱۰ شرکت با بیشترین بدهی پرداخت‌نشده
            </h2>
          </div>
          <div ref={payerPieRef} className="h-72 w-full my-auto" />
          {top10Debtors.length > 0 && (
            <div className="mt-3 border-t border-nx-border pt-3 dark:border-nx-navy-border">
              <div className="max-h-36 overflow-y-auto space-y-1.5 text-xs pl-3.5 pr-2">
                {top10Debtors.map((row, idx) => (
                  <div
                    key={row.payer_code}
                    onClick={() => {
                      if (canViewDetailedPayments) {
                        setSelectedPayer({ code: row.payer_code, name: row.payer })
                      }
                    }}
                    className={`group flex items-center justify-between rounded-lg border-b border-nx-border/60 px-2 py-1.5 transition-colors dark:border-white/5 ${
                      canViewDetailedPayments
                        ? 'cursor-pointer hover:bg-white/40 dark:hover:bg-white/5'
                        : 'cursor-default'
                    }`}
                    title={canViewDetailedPayments ? 'مشاهده ریز گردش و کاردکس حساب' : undefined}
                  >
                    <span className="flex items-center gap-1.5 truncate font-medium text-nx-navy group-hover:text-nx-blue dark:text-nx-mist dark:group-hover:text-nx-blue-300">
                      <span className="w-4 text-[10px] text-nx-muted dark:text-nx-mist">{toPersianDigits(idx + 1)}.</span>
                      {row.payer}
                    </span>
                    <span className="shrink-0 font-bold text-rose-600 dark:text-rose-400">{rial(row.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Surface>

        {/* Services Breakdown Pie Chart: Top 5 + باقی خدمات */}
        <Surface className="flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-nx-navy dark:text-white flex items-center gap-2">
              <PieIcon className="w-4 h-4 text-nx-blue" />
              صورت‌حساب به تفکیک خدمت (۵ خدمت برتر + سایر)
            </h2>
            {processedServices.some((s) => s.invoice_type === 'بدون دسته‌بندی') && (
              <span className="rounded-full bg-nx-warning-100 px-2 py-0.5 text-[11px] font-medium text-nx-warning-700 dark:bg-nx-warning-900 dark:text-nx-warning-300">
                شامل بدون دسته‌بندی
              </span>
            )}
          </div>
          <div ref={servicePieRef} className="h-72 w-full my-auto" />
          {processedServices.length > 0 && (
            <div className="mt-3 border-t border-nx-border pt-3 dark:border-nx-navy-border">
              <div className="max-h-36 space-y-1.5 overflow-y-auto pe-1 text-xs">
                {processedServices.map((row) => (
                  <div key={row.invoice_type} className="flex items-center justify-between border-b border-nx-border/60 py-1 dark:border-white/5">
                    <span className={`flex items-center gap-1.5 ${
                      row.invoice_type === 'بدون دسته‌بندی'
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : row.invoice_type === 'باقی خدمات'
                        ? 'font-medium italic text-nx-muted'
                        : 'text-nx-navy dark:text-nx-mist'
                    }`}>
                      {row.invoice_type === 'بدون دسته‌بندی' && <AlertCircle className="h-3.5 w-3.5" />}
                      {row.invoice_type}
                    </span>
                    <span className="font-medium text-nx-navy dark:text-white">{rial(row.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Surface>
      </div>

      {/* Issuance Requests Status */}
      <Surface>
        <h2 className="mb-3 text-sm font-semibold text-nx-navy dark:text-white">وضعیت درخواست‌های صدور</h2>
        <ul className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          {data.approvals.length === 0 && <li className="col-span-3 text-xs text-nx-muted dark:text-nx-mist">درخواستی ثبت نشده است.</li>}
          {data.approvals.map((row) => (
            <li key={row.status} className="flex items-center justify-between rounded-xl border border-nx-border bg-white/25 p-3 dark:border-nx-navy-border dark:bg-white/5">
              <span className="text-nx-muted dark:text-nx-mist">{STATUS_LABELS[row.status] || row.status}</span>
              <span className="font-bold text-nx-navy dark:text-white">{num(row.count)}</span>
            </li>
          ))}
        </ul>
      </Surface>
      {/* Bank / Cash Balance Modal */}
      {bankModalOpen && (
        <BankBalancesModal
          onClose={() => setBankModalOpen(false)}
          onChanged={() => setReloadTick((tick) => tick + 1)}
        />
      )}
      {/* Statement Ledger Modal (internal managers only) */}
      {canViewDetailedPayments && selectedPayer && (
        <PayerStatementModal
          payerCode={selectedPayer.code}
          payerName={selectedPayer.name}
          onClose={() => setSelectedPayer(null)}
        />
      )}
    </div>
  )
}
