<template>
  <VChart class="trend-chart" :option="option" autoresize />
</template>

<script setup>
/**
 * Bar / line trend chart.
 *
 * Restyled to the dashboard's chart language: recessive axes and gridlines, a
 * 2px line weight, 8px markers, rounded data-ends anchored to the baseline, and
 * a tooltip that matches the panel chrome. A single series carries no legend —
 * the panel title already names it.
 *
 * Requires: echarts, vue-echarts.
 */
import { computed } from 'vue'
import { useQuasar } from 'quasar'
import VChart from 'vue-echarts'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components'
import { readChartTokens } from 'src/composables/utils/chartTokens'

use([CanvasRenderer, BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent])

const $q = useQuasar()

const props = defineProps({
  labels: { type: Array, required: true },
  values: { type: Array, required: true },
  type: { type: String, default: 'bar' }, // 'bar' | 'line'
  color: { type: String, default: '#2e4fd4' },
  valueFormatter: { type: Function, default: (v) => `₱${Number(v).toLocaleString('en-PH')}` },
})

// Read from the design system rather than pasted, so the axis, grid and tooltip
// follow the theme. ECharts is canvas-rendered and cannot resolve a custom
// property itself; `$q.dark.isActive` is the dependency that rebuilds the option
// when the theme flips.
const tokens = computed(() => {
  void $q.dark.isActive
  return readChartTokens({
    ink: '--dash-ink',
    ink3: '--dash-ink-3',
    line: '--dash-line',
    lineSoft: '--dash-line-soft',
    surface: '--dash-surface',
    wash: '--dash-accent-wash-strong',
  })
})

// Peso figures get compact axis labels; the tooltip still shows them in full.
function compactPeso(v) {
  const n = Number(v)
  if (Math.abs(n) >= 1_000_000) return `₱${(n / 1_000_000).toFixed(1)}M`
  if (Math.abs(n) >= 1_000) return `₱${Math.round(n / 1_000)}k`
  return `₱${n}`
}

const option = computed(() => {
  const { ink, ink3, line, lineSoft, surface, wash } = tokens.value

  return {
    grid: { left: 8, right: 12, top: 18, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: props.type === 'line' ? 'line' : 'shadow',
        lineStyle: { color: ink3, width: 1, type: 'dashed' },
        shadowStyle: { color: wash },
      },
      backgroundColor: surface,
      borderColor: line,
      borderWidth: 1,
      padding: [9, 12],
      textStyle: { color: ink, fontSize: 12 },
      extraCssText: 'box-shadow: var(--dash-shadow-lg); border-radius: 8px;',
      valueFormatter: (v) => props.valueFormatter(v),
    },
    xAxis: {
      type: 'category',
      data: props.labels,
      axisLine: { lineStyle: { color: line } },
      axisLabel: { color: ink3, fontSize: 11.5 },
      axisTick: { show: false },
      boundaryGap: props.type === 'bar',
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: ink3, fontSize: 11.5, formatter: compactPeso },
      // Gridlines are reference, not content: solid but barely there. Dashed rules
      // add texture the eye has to resolve before it can read the data.
      splitLine: { lineStyle: { color: lineSoft } },
    },
    series: [
      {
        type: props.type,
        name: 'Payroll',
        data: props.values,
        itemStyle: {
          color: props.color,
          // Rounded data-end only, anchored square to the baseline.
          borderRadius: props.type === 'bar' ? [4, 4, 0, 0] : 0,
        },
        lineStyle: props.type === 'line' ? { width: 2, color: props.color } : undefined,
        areaStyle:
          props.type === 'line'
            ? {
                // A whisper of fill to seat the line on the baseline without
                // reading as an area chart.
                color: {
                  type: 'linear',
                  x: 0,
                  y: 0,
                  x2: 0,
                  y2: 1,
                  colorStops: [
                    { offset: 0, color: `${props.color}22` },
                    { offset: 1, color: `${props.color}00` },
                  ],
                },
              }
            : undefined,
        smooth: props.type === 'line' ? 0.28 : false,
        symbol: 'circle',
        symbolSize: 8,
        showSymbol: props.type === 'line',
        emphasis: { itemStyle: { borderColor: surface, borderWidth: 2 } },
        barMaxWidth: 30,
      },
    ],
  }
})
</script>

<style scoped>
.trend-chart {
  width: 100%;
  height: 210px;
  min-height: 160px;
  flex: 1;
}

@media (min-width: 1441px) {
  .trend-chart {
    height: 236px;
  }
}

@media (max-width: 1024px) {
  .trend-chart {
    height: 180px;
  }
}
</style>
