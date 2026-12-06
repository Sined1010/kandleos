import type { AutoscaleInfo, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, Time } from 'lightweight-charts'
import { THEME } from './theme'

// Replay: the outcome of each settled AI forecast above its last bar — a dot and "✓ 24.7 %", the mark in the
// candles' teal/rose, the miss in the forecast's amber. A series primitive, as a series marker has one colour only.

export interface ForecastPill {
  time: number
  high: number
  ok: boolean
  /** The miss, already formatted (pct1). */
  err: string
}

/** Height of one pill (dot and text); pills on one bar stack upwards. */
export const PILL_STEP = 26
const R = 4
const GAP = 6
const FONT = '600 12px system-ui, "Segoe UI", sans-serif'

class Renderer implements IPrimitivePaneRenderer {
  constructor(private readonly owner: ForecastPills) {}

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    const { chart, series, pills, color } = this.owner
    if (!chart || !series || !pills.length) return
    const ts = chart.timeScale()
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      ctx.save()
      ctx.font = FONT
      ctx.textBaseline = 'alphabetic'
      const level = new Map<number, number>()
      for (const p of pills) {
        const x = ts.timeToCoordinate(p.time as Time)
        const yHigh = series.priceToCoordinate(p.high)
        if (x === null || yHigh === null || x < -60 || x > mediaSize.width + 60) continue
        const k = level.get(p.time) ?? 0
        level.set(p.time, k + 1)
        const cy = yHigh - GAP - R - k * PILL_STEP
        const mark = p.ok ? THEME.up : THEME.down
        ctx.fillStyle = mark
        ctx.beginPath()
        ctx.arc(x, cy, R, 0, Math.PI * 2)
        ctx.fill()
        const sign = p.ok ? '✓' : '✗'
        const rest = ` ${p.err}`
        const w1 = ctx.measureText(sign).width
        const left = x - (w1 + ctx.measureText(rest).width) / 2
        const base = cy - R - 4
        ctx.fillText(sign, left, base)
        ctx.fillStyle = color
        ctx.fillText(rest, left + w1, base)
      }
      ctx.restore()
    })
  }
}

class View implements IPrimitivePaneView {
  private readonly view: Renderer
  constructor(owner: ForecastPills) {
    this.view = new Renderer(owner)
  }
  zOrder() {
    return 'top' as const
  }
  renderer(): IPrimitivePaneRenderer {
    return this.view
  }
}

export class ForecastPills implements ISeriesPrimitive<Time> {
  chart: SeriesAttachedParameter<Time>['chart'] | null = null
  series: ISeriesApi<'Candlestick'> | null = null
  private readonly views = [new View(this)]

  /** Most pills on one bar: the price scale keeps room above the highs for them. */
  private readonly stack: number

  /** `color`: the forecast's amber. */
  constructor(readonly pills: ForecastPill[], readonly color: string) {
    const per = new Map<number, number>()
    for (const p of pills) per.set(p.time, (per.get(p.time) ?? 0) + 1)
    this.stack = Math.max(0, ...per.values())
  }

  attached({ chart, series, requestUpdate }: SeriesAttachedParameter<Time>): void {
    this.chart = chart
    this.series = series as ISeriesApi<'Candlestick'>
    // Attaching alone does not redraw: a pill settled without a new bar would wait for the next scroll.
    requestUpdate()
  }
  autoscaleInfo(): AutoscaleInfo | null {
    return this.stack ? { priceRange: null, margins: { above: this.stack * PILL_STEP + 10, below: 0 } } : null
  }
  detached(): void {
    this.chart = this.series = null
  }
  paneViews(): readonly IPrimitivePaneView[] {
    return this.views
  }
}
