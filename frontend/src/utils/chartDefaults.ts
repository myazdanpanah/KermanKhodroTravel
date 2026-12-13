/**
 * Default ECharts configurations for different chart types.
 */

import type { EChartsOption } from 'echarts'
import { CHART_HEATMAP_STEPS } from '../lib/chartTokens'

/** Font configuration stored on widget.chartConfig. */
export interface FontConfig {
  /** Axis/category/label text size (px). */
  labelSize?: number
  /** Value/number text size (px). */
  valueSize?: number
  /** Optional explicit font family override. */
  fontFamily?: string
}

/** Read a FontConfig off a chartConfig object (defensive). */
export function readFontConfig(cfg: Record<string, unknown> | undefined): FontConfig {
  // Dashboards must look identical: per-widget typography overrides stored by
  // older dashboards are intentionally ignored in favour of the global scale.
  void cfg
  return {}
}

const BASE_FONT_FAMILY = "'Vazirmatn', Tahoma, Arial, sans-serif"

/** Resolve an effective font family for ECharts. */
export function resolveFontFamily(cfg: Record<string, unknown> | undefined): string {
  void cfg
  return BASE_FONT_FAMILY
}

const baseTheme = {
  backgroundColor: 'transparent',
  textStyle: {
    fontFamily: BASE_FONT_FAMILY,
  },
}

export function getChartDefaults(chartType: string): EChartsOption {
  const base: EChartsOption = {
    ...baseTheme,
    // Titles render centered across all chart types.
    title: {
      left: 'center',
      textAlign: 'center',
      textVerticalAlign: 'top',
    },
    grid: {
      top: 24,
      right: 12,
      bottom: 16,
      left: 12,
      containLabel: true,
    },
    tooltip: {
      trigger: 'axis',
      textStyle: { fontFamily: BASE_FONT_FAMILY },
    },
    legend: {
      textStyle: { fontFamily: BASE_FONT_FAMILY },
    },
  }

  switch (chartType) {
    case 'bar':
    case 'stacked_bar':
      return {
        ...base,
        xAxis: {
          type: 'category',
          data: [],
        },
        yAxis: {
          type: 'value',
        },
        series: [],
      }

    case 'line':
      return {
        ...base,
        xAxis: {
          type: 'category',
          data: [],
        },
        yAxis: {
          type: 'value',
        },
        series: [],
      }

    case 'pie':
    case 'donut':
      return {
        ...base,
        tooltip: {
          trigger: 'item',
        },
        series: [
          {
            type: 'pie',
            radius: chartType === 'donut' ? ['42%', '70%'] : ['0%', '70%'],
            center: ['50%', '42%'],
            avoidLabelOverlap: true,
            padAngle: 3,
            itemStyle: {
              borderRadius: 8,
              borderWidth: 2,
            },
            data: [],
          },
        ],
      }

    case 'area':
      return {
        ...base,
        xAxis: {
          type: 'category',
          data: [],
          boundaryGap: false,
        },
        yAxis: {
          type: 'value',
        },
        series: [],
      }

    case 'scatter':
      return {
        ...base,
        xAxis: {
          type: 'value',
        },
        yAxis: {
          type: 'value',
        },
        series: [],
      }

    case 'gauge':
      return {
        ...base,
        series: [
          {
            type: 'gauge',
            radius: '88%',
            center: ['50%', '55%'],
            detail: { formatter: '{value}' },
            data: [{ value: 0, name: '' }],
          },
        ],
      }

    case 'heatmap':
      return {
        ...base,
        tooltip: {
          position: 'top',
        },
        grid: {
          top: 24,
          right: 50,
          bottom: 40,
          left: 50,
          containLabel: true,
        },
        xAxis: {
          type: 'category',
          data: [],
          splitArea: { show: true },
        },
        yAxis: {
          type: 'category',
          data: [],
          splitArea: { show: true },
        },
        visualMap: {
          min: 0,
          max: 100,
          calculable: true,
          orient: 'vertical' as const,
          right: 0,
          top: 'center',
        },
        series: [],
      }

    case 'treemap':
      return {
        ...base,
        tooltip: {
          formatter: '{b}: {c}',
        },
        series: [],
      }

    case 'sankey':
      return {
        ...base,
        tooltip: {
          trigger: 'item' as const,
        },
        series: [],
      }

    case 'funnel':
      return {
        ...base,
        tooltip: {
          trigger: 'item' as const,
          formatter: '{b}: {c}',
        },
        series: [{
          type: 'funnel',
          left: '5%',
          top: 15,
          bottom: 15,
          width: '90%',
        }],
      }

    case 'radar':
      return {
        ...base,
        tooltip: {},
        radar: {
          indicator: [],
        },
        series: [],
      }

    case 'graph':
      return {
        ...base,
        tooltip: {},
        series: [],
      }

    case 'map':
      return {
        ...base,
        tooltip: {
          trigger: 'item' as const,
        },
        visualMap: {
          min: 0,
          max: 100,
          calculable: true,
          inRange: {
            color: [...CHART_HEATMAP_STEPS],
          },
          text: ['بالا', 'پایین'],
          textStyle: {
            fontFamily: "'Vazirmatn', Tahoma, Arial, sans-serif",
          },
        },
        series: [],
      }

    default:
      return base
  }
}
