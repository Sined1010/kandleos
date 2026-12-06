import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitiveHoveredItem,
  SeriesAttachedParameter,
  Time
} from 'lightweight-charts'
import { stemLength } from '../../../shared/eventChart'
import { PATTERN_HIT } from './patternHit'
import { THEME } from './theme'

// Candlestick patterns at the last finished bars: a dashed frame around the pattern's candles and a pill with its
// name below (or above, where an event badge already hangs below). A series primitive like EventBadges, so it moves
// with zoom and scroll without lag.

export interface PatternMark {
  /** Hover/click id 'pat:<end bar time>'; never all digits, those are event badges. */
  id: string
  /** Bar times of the first and last candle of each framed piece (several when shaded pre/post bars lie between). */
  pieces: { from: number; to: number }[]
  /** High and low of the pattern bars. */
  hi: number
  lo: number
  label: string
  side: 'below' | 'above'
  /** Both sides taken by event badges: the pill goes beyond the outermost badge. */
  outer: boolean
}

/** Replay: a small round pill with a pattern's result (✓/✗, "–" barely moved) or "…" while it waits, under its middle candle. */
export interface ResultMark {
  /** Hover id 'res:<end bar time>:<PatternId>'; never 'pat:', that stays with the current group's card. */
  id: string
  time: number
  lo: number
  text: '✓' | '✗' | '–' | '…'
  color: string
  /** An event badge hangs below one of its bars: the pill goes beyond the badges (as the name pill with `outer`). */
  clear: boolean
}

type Box = { id: string; x1: number; y1: number; x2: number; y2: number }

const H = 20
/** Diameter of a result pill. */
const D = 16
const PAD = 6
const STEM = 14
const FONT = '500 11px system-ui, "Segoe UI", sans-serif'

class Renderer implements IPrimitivePaneRenderer {
  constructor(private readonly owner: PatternMarks) {}

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    const { chart, series, marks, results } = this.owner
    const boxes: Box[] = []
    this.owner.boxes = boxes
    if (!chart || !series || (!marks.length && !results.length)) return
    const ts = chart.timeScale()
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      ctx.save()
      ctx.font = FONT
      ctx.strokeStyle = THEME.pattern
      ctx.lineWidth = 1
      // What a result pill must not cover: the current frame, its stem and its name pill.
      const taken: Box[] = []
      for (const m of marks) {
        // High and low of the pattern bars only: shaded pre/post bars between them stay out of the frame.
        const yHi = series.priceToCoordinate(m.hi)
        const yLo = series.priceToCoordinate(m.lo)
        if (yHi === null || yLo === null) continue
        const top = yHi - PAD
        const bottom = yLo + PAD
        const half = Math.max(3, ts.options().barSpacing / 2) + 2
        let last: { left: number; right: number } | null = null
        for (const p of m.pieces) {
          const x1 = ts.timeToCoordinate(p.from as Time)
          const x2 = ts.timeToCoordinate(p.to as Time)
          if (x1 === null || x2 === null) continue
          const left = x1 - half
          const right = x2 + half
          ctx.beginPath()
          ctx.roundRect(left, top, right - left, bottom - top, 6)
          ctx.fillStyle = THEME.pattern
          ctx.globalAlpha = 0.08
          ctx.fill()
          ctx.globalAlpha = 0.55
          ctx.setLineDash([4, 3])
          ctx.stroke()
          ctx.setLineDash([])
          boxes.push({ id: m.id, x1: left, y1: top, x2: right, y2: bottom })
          taken.push({ id: m.id, x1: left, y1: top, x2: right, y2: bottom })
          last = { left, right }
        }
        if (!last) continue

        // The pill hangs at the last piece (the newest bars) and stays inside the pane on every side.
        const text = m.label + '  ⓘ'
        const w = ctx.measureText(text).width + 16
        const mid = (last.left + last.right) / 2
        const cx = Math.max(w / 2 + 2, Math.min(mid, mediaSize.width - w / 2 - 2))
        const dir = m.side === 'below' ? 1 : -1
        const edge = m.side === 'below' ? bottom : top
        // Beyond event badges: up to their third level, as EventBadges stacks them.
        const stem = m.outer ? stemLength(true, 3) + H + 4 : STEM
        const end = edge + dir * stem
        const pillTop = Math.max(2, Math.min(m.side === 'below' ? end : end - H, mediaSize.height - H - 2))
        const stemEnd = m.side === 'below' ? pillTop : pillTop + H
        ctx.globalAlpha = 0.6
        ctx.beginPath()
        ctx.moveTo(mid, edge)
        ctx.lineTo(mid, stemEnd)
        ctx.stroke()
        taken.push({ id: m.id, x1: mid - 1, y1: Math.min(edge, stemEnd), x2: mid + 1, y2: Math.max(edge, stemEnd) })
        ctx.globalAlpha = 1
        ctx.beginPath()
        ctx.roundRect(cx - w / 2, pillTop, w, H, H / 2)
        ctx.fillStyle = THEME.bg
        ctx.fill()
        ctx.globalAlpha = 0.7
        ctx.stroke()
        ctx.globalAlpha = 1
        ctx.fillStyle = THEME.pattern
        ctx.textBaseline = 'middle'
        ctx.textAlign = 'center'
        ctx.fillText(text, cx, pillTop + H / 2 + 0.5)
        const pill = { id: m.id, x1: cx - w / 2, y1: pillTop, x2: cx + w / 2, y2: pillTop + H }
        boxes.push(pill)
        taken.push(pill)
      }

      // Result pills under the candles, each moved down below anything it would cover (current frame, stem and name
      // pill, pills drawn before, also those of neighbouring candles at narrow bar spacing). Given in end-bar order:
      // deterministic.
      // Their boxes go first: hitTest takes the first hit, and they are drawn on top.
      ctx.font = '600 10px system-ui, "Segoe UI", sans-serif'
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'center'
      const own: Box[] = []
      const covers = (bs: Box[], x: number, y: number) => bs.find((b) => x + D / 2 > b.x1 && x - D / 2 < b.x2 && y + D > b.y1 && y < b.y2)
      for (const r of results) {
        const x = ts.timeToCoordinate(r.time as Time)
        // Off-screen pills (timeToCoordinate also gives coordinates beyond the pane) cost nothing and get no box:
        // after 1D→5m there can be a thousand of them.
        if (x === null || x < -D || x > mediaSize.width + D) continue
        const yLo = series.priceToCoordinate(r.lo)
        // Its candles end below the pane (manual price scale): no pill at the edge for a candle out of sight.
        if (yLo === null || yLo > mediaSize.height) continue
        let y = yLo + (r.clear ? stemLength(true, 3) + H + 4 : PAD)
        // y grows with each step, so this ends. The current pattern first, then result pills, without a new array per step.
        for (let h; (h = covers(taken, x, y) ?? covers(own, x, y)); ) y = h.y2 + 2
        // Inside the pane, as the name pill; where it would then cover something (badges' room, another pill) it is left out.
        if (y > mediaSize.height - D - 2) {
          y = mediaSize.height - D - 2
          if (r.clear || covers(taken, x, y) || covers(own, x, y)) continue
        }
        ctx.beginPath()
        ctx.arc(x, y + D / 2, D / 2, 0, Math.PI * 2)
        ctx.fillStyle = THEME.bg
        ctx.fill()
        ctx.strokeStyle = r.color
        ctx.globalAlpha = 0.8
        ctx.stroke()
        ctx.globalAlpha = 1
        ctx.fillStyle = r.color
        ctx.fillText(r.text, x, y + D / 2 + 0.5)
        own.push({ id: r.id, x1: x - D / 2, y1: y, x2: x + D / 2, y2: y + D })
      }
      boxes.unshift(...own)
      ctx.restore()
    })
  }
}

class View implements IPrimitivePaneView {
  private readonly view: Renderer
  constructor(owner: PatternMarks) {
    this.view = new Renderer(owner)
  }
  zOrder() {
    return 'top' as const
  }
  renderer(): IPrimitivePaneRenderer {
    return this.view
  }
}

export class PatternMarks implements ISeriesPrimitive<Time> {
  chart: IChartApi | null = null
  series: ISeriesApi<'Candlestick'> | null = null
  marks: PatternMark[] = []
  results: ResultMark[] = []
  /** Frames and pills as drawn last (media pixels), for hover and click. */
  boxes: Box[] = []
  private request: (() => void) | null = null
  private readonly views = [new View(this)]

  attached({ chart, series, requestUpdate }: SeriesAttachedParameter<Time>): void {
    this.chart = chart
    this.series = series as ISeriesApi<'Candlestick'>
    this.request = requestUpdate
  }
  detached(): void {
    this.chart = this.series = this.request = null
  }
  setMarks(marks: PatternMark[]): void {
    this.marks = marks
    this.request?.()
  }
  setResults(results: ResultMark[]): void {
    this.results = results
    this.request?.()
  }
  paneViews(): readonly IPrimitivePaneView[] {
    return this.views
  }
  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    const b = this.boxes.find((r) => x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2)
    if (!b) return null
    // Result pills only show a tooltip, a click does nothing: the default cursor, no pointer.
    return b.id.startsWith('res:') ? { externalId: b.id, zOrder: PATTERN_HIT.zOrder } : { externalId: b.id, ...PATTERN_HIT }
  }
}
