import {
  CandlestickSeries,
  createSeriesMarkers,
  createChart,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TickMarkType,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type AutoscaleInfo,
  type SeriesType,
  type Time,
  type UTCTimestamp
} from 'lightweight-charts'
import { Moon, SlidersHorizontal, Sparkles, Sunrise, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { barZone, futureTimes, wall } from '../../../shared/calendar'
import { fillGap, mergeTick } from '../../../shared/candles'
import { flowAsset, flowsPerBar } from '../../../shared/chain'
import { candleDates } from '../../../shared/eventChart'
import { HISTORY_LIMIT, mayLoadOlder, OLDER_RETRY_MS, prependOlder } from '../../../shared/history'
import { backtest, bandScale, checkCutoffs, forecastCandles, historyNeeded, Q, scaleBands, type BacktestResult } from '../../../shared/forecast'
import type { Decision } from '../../../shared/agents'
import { locale, msg, t } from '../../../shared/i18n'
import { phaseAt } from '../../../shared/market'
import { barsKey, regularBars, regularTail, RESULT_TAIL, settledAt, type PatternResult } from '../../../shared/patterns'
import { entryContext } from '../lib/entryContext'
import { setSnapChart } from '../lib/chartSnap'
import {
  FORECAST_MIN_BARS,
  forecastSteps,
  isCrypto,
  TF_MONTHS,
  TF_SECONDS,
  tfLabel,
  type Candle,
  type CandleData,
  type CandleProvider,
  type Timeframe
} from '../../../shared/types'
import { BandSeries, ShadeSeries } from '../lib/bandSeries'
import { VolumeProfileView } from '../lib/volumeProfileView'
import { decimal, fixed, ipcError, wholeCoins } from '../lib/format'
import { THEME } from '../lib/theme'
import { adx, atr, bollinger, ema, lastBarRunning, macd, rsi, sma, squeeze, stochastic, supertrend, vwap } from '../lib/indicators'
import { RANGES, rangeStartIndex, type RangeId } from '../lib/ranges'
import { sessionLine } from '../lib/sessionLine'
import { cachedCandles, fetchCandles, loadCandles, watchCandles } from '../services/marketData'
import { IS_MOBILE } from '../lib/platform'
import { usePcStatus } from '../lib/pcStatus'
import { ask, tell } from '../../../mobile/MessageBox'
import MobileKiButton from '../../../mobile/MobileKiButton'
import PriceTags, { noteTicks, trackTicks, type Tag } from '../../../mobile/PriceTag'
import { useBack } from '../../../mobile/useBack'
import { metaFor, useChartMeta } from '../store/chartMeta'
import { drawingsKey, replayOf, setEntryContextSource, useQuotes, useStore } from '../store/useStore'
import { afterStart, aheadBefore, appendNewer, barEnd, finished, presentEdge, replayBundleMs } from '../lib/replay'
import { gradeOf, outcomeText, type ForecastOutcome } from '../lib/replayForecast'
import { ForecastPills, PILL_STEP } from '../lib/forecastPills'
import { resultsNotice } from '../lib/patternText'
import { live, loadReveal, straddles } from '../lib/practice'
import { notice, PartLines, type TextPart } from '../../../mobile/Notice'
import { alarmClock, isArmed } from '../../../shared/alarms'
import { drawingOf, lineNow } from '../lib/lineAlarms'
import AgentsPanel from './AgentsPanel'
import ForecastQuality from './ForecastQuality'
import { archiveForecast, settleDue, type ArchiveContext } from '../services/archive'
import AgentsSetup from './AgentsSetup'
import DrawingOverlay from './DrawingOverlay'
import EventLayer from './EventLayer'
import PatternLayer from './PatternLayer'
import ReplayChip from './ReplayChip'
import { loadEvents, useEventsData } from '../services/events'
import { usePractice } from '../services/practice'
import ForecastLoader, { BrandLoader } from './ForecastLoader'
import FullscreenButton from './FullscreenButton'
import SnapButton from './SnapButton'
import Logo from './Logo'
import { ForecastSettings, ForecastSummary, ForecastTip, type ForecastResult } from './ForecastInfo'
import IndicatorLegend, { type LegendGroup } from './IndicatorLegend'
import MarketBadge, { QuoteChip } from './MarketBadge'
import ReplayBar, { ShortcutHelp } from './ReplayBar'
import { usePatternsUi } from '../store/patternsUi'

const { up: UP, down: DOWN, line: LINE } = THEME
/** Exchange flows: coins onto exchanges (grey) and withdrawn (indigo); neutral, as neither is a buy or a sale. */
const FLOW_IN = '#a3a9c2'
const FLOW_OUT = '#818cf8'
const SESSION_TITLE = { pre: msg('Vorbörse'), post: msg('Nachbörse'), close: msg('Schluss') }
// Line and tag colours: orange (sunrise) before, indigo (moon) after the session, grey for the regular close.
const SESSION_TAG = { pre: { color: '#fb923c', ink: '#0a0c16' }, post: { color: '#a5b4fc', ink: '#0a0c16' }, close: { color: '#5d6375', ink: '#fff' } }
const FORECAST = '#ffd54f'
const ALARM = '#a78bfa'
// Bars left of the view at which the section before the oldest bar is loaded.
const OLDER_MARGIN = 50
// Replay: candles left ahead at which the next section loads; empty sections in a row that end it (a halted stock).
const AHEAD_LOW = 30
const EMPTY_MAX = 5
// How long a settled replay forecast's notice shows, and playback waits with "pause at AI result".
const HOLD_MS = 4000
const OLDER_HINT = {
  loading: msg('Lade ältere Kerzen …'),
  end: msg('Keine älteren Daten'),
  limit: msg('Grenze von 10.000 Kerzen erreicht'),
  error: msg('Ältere Kerzen konnten nicht geladen werden')
}
// Width of the analysis panel (w-[400px] in AgentsPanel).
const AGENTS_WIDTH = 400
const PC_NONE = msg('Die KI-Prognose rechnet KandleOS auf deinem PC. Dafür das Handy einmal mit dem PC koppeln. Jetzt koppeln?')
const PC_OFF = msg('PC nicht erreichbar. Die KI-Prognose rechnet dein PC – ist er an und im selben WLAN oder VPN?')
// Some exchanges quote in a minor unit (London: pence), which is easy to misread as the main currency.
export const MINOR_UNITS: Record<string, string> = { GBp: 'GBp (Pence)', ZAc: 'ZAc (Cent)', ILA: 'ILA (Agorot)' }

interface ChartApi {
  chart: IChartApi
  candles: ISeriesApi<'Candlestick'>
  volume: ISeriesApi<'Histogram'>
}
interface IndicatorSeries {
  series: ISeriesApi<SeriesType>
  calc: (closes: number[], data: Candle[]) => number[]
  color?: (v: number, i: number) => string
}

const ts = (s: number) => s as UTCTimestamp
const toBar = (c: Candle) => ({ time: ts(c.time), open: c.open, high: c.high, low: c.low, close: c.close })
const toVol = (c: Candle) => ({ time: ts(c.time), value: c.volume, color: (c.close >= c.open ? UP : DOWN) + '55' })
/** `timeZone`: for day and longer bars the zone they are dated in; intraday times show in the local zone. */
const fmtTime = (time: Time, opts: Intl.DateTimeFormatOptions, timeZone?: string) =>
  new Date((time as number) * 1000).toLocaleString(locale(), { ...opts, timeZone })

function tickMark(time: Time, type: TickMarkType, timeZone?: string): string {
  if (type === TickMarkType.Year) return fmtTime(time, { year: 'numeric' }, timeZone)
  if (type === TickMarkType.Month) return fmtTime(time, { month: 'short' }, timeZone)
  if (type === TickMarkType.DayOfMonth) return fmtTime(time, { day: '2-digit', month: '2-digit' }, timeZone)
  return fmtTime(time, { hour: '2-digit', minute: '2-digit' }, timeZone)
}

/** Price target, entry and stop of a TradingAgents analysis: price, colour, title, line style. */
function agentLevelList(d: Decision | null): [number | null, string, string, LineStyle][] {
  if (!d) return []
  return [
    [d.priceTarget, THEME.brandTo, t('KI-Ziel'), LineStyle.Dashed],
    [d.entry, THEME.drawing, t('Einstieg'), LineStyle.Dotted],
    [d.stopLoss, THEME.down, t('Stop'), LineStyle.Dashed]
  ]
}

/** `full`: the phone's full screen, whose buttons and legend sit over the top of the chart. */
export default function ChartArea({ full = false }: { full?: boolean }) {
  const symbol = useStore((s) => s.symbol)
  const timeframe = useStore((s) => s.timeframe)
  const finnhubKey = useStore((s) => s.finnhubKey)
  const eventsOn = useStore((s) => s.eventsOn)
  const stockSource = useStore((s) => s.stockSource)
  const yahooExtra = useStore((s) => s.yahooExtra)
  const indicators = useStore((s) => s.indicators)
  // BTC/ETH exchange flows (Events): bars in their own pane from daily candles up, holdings as a line on request.
  const loadedFlows = useEventsData((s) => (eventsOn && s.symbol === symbol ? s.result?.flows : undefined))
  // The pane follows the coin and the settings, not the data: it must not come and go (and rebuild every indicator
  // pane twice) while the flows load. Until they are there it stays empty.
  const flowCoin = eventsOn && TF_SECONDS[timeframe] >= 86400 ? flowAsset(symbol) : undefined
  const flowBars = useStore((s) => s.flowBars) && !!flowCoin
  const flowSupply = useStore((s) => s.flowSupply)
  const select = useStore((s) => s.select)
  const range = useStore((s) => s.range)
  const setRange = useStore((s) => s.setRange)
  const extendedHours = useStore((s) => s.extendedHours)
  const toggleExtendedHours = useStore((s) => s.toggleExtendedHours)
  // Pre-market and after-hours candles exist only for intraday stock charts.
  const extendable = !isCrypto(symbol) && TF_SECONDS[timeframe] < 86400
  const extended = extendedHours && extendable
  const extDetail = extendable
    ? t('Vorbörse und Nachbörse (US-Aktien, 10:00–15:30 und 22:00–02:00 deutscher Zeit) als Kerzen zeigen, grau hinterlegt')
    : t('Vor-/Nachbörse gibt es nur bei Aktien und Kerzen unter einem Tag')
  // Bar replay (PC only): running in this tab, or waiting for the start.
  const replayOn = useStore((s) => !IS_MOBILE && !!replayOf(s))
  const replayPick = useStore((s) => !IS_MOBILE && s.replayPick)
  const quote = useQuotes((s) => s.quotes[symbol])
  const forecastView = useStore((s) => s.forecastView)
  const forecastRun = useStore((s) => s.forecastRun)
  const maxSteps = forecastRun.horizon === 'auto' ? 64 : forecastRun.horizon
  const containerRef = useRef<HTMLDivElement>(null)
  const legendRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const dataRef = useRef<Candle[]>([])
  const [api, setApi] = useState<ChartApi | null>(null)
  // The phone's share menu takes the chart picture without this component: it finds the chart here (chartSnap.ts).
  useEffect(() => {
    setSnapChart(api?.chart ?? null)
    return () => setSnapChart(null)
  }, [api])
  const [data, setData] = useState<Candle[]>([])
  const [indicatorSeries, setIndicatorSeries] = useState<IndicatorSeries[]>([])
  const [legend, setLegend] = useState<LegendGroup[]>([])
  const [valueTags, setValueTags] = useState<Tag[]>([])
  const [status, setStatus] = useState<string | null>(null)
  // Currency and exchange time zone of the loaded candles; the phone's header reads them too. The forecast's time
  // axis follows that exchange's calendar.
  const { currency, timeZone: exchangeZone } = metaFor(useChartMeta(), symbol)
  // Replay time: the end of the last candle shown. Nothing from after it may show (events, flows, quotes, alarms).
  // Capped by the stored replay time: after a candle size change the old bars stay for a frame, and the end of an
  // hour bar read as a day bar lies a day ahead.
  const replayTime = useStore((s) => (IS_MOBILE ? undefined : replayOf(s)?.time))
  const until =
    replayTime === undefined ? undefined : Math.min(replayTime, data.length ? barEnd(data[data.length - 1].time, timeframe, exchangeZone) : Infinity)
  // Exchange flows of the UTC days over by then; the same object while that day stays (flowsPerBar keeps its
  // unusual days per list).
  const untilDay = until === undefined ? undefined : wall(until, 'UTC').date
  const flowDays = useMemo(
    () => (loadedFlows && untilDay ? { ...loadedFlows, days: loadedFlows.days.filter((d) => d.date < untilDay) } : loadedFlows),
    [loadedFlows, untilDay]
  )
  const flowsRef = useRef(flowDays)
  flowsRef.current = flowDays
  const timezoneRef = useRef<string | undefined>(undefined)
  const [fc, setFc] = useState<{
    state: 'idle' | 'loading' | 'shown' | 'error'
    pct?: number
    error?: string
    result?: ForecastResult
  }>({ state: 'idle' })
  // A new practice order records the chart around its entry (the journal): same bars as the pattern pills, the shown forecast.
  const fcRef = useRef<ForecastResult | null>(null)
  fcRef.current = fc.state === 'shown' && fc.result ? fc.result : null
  useEffect(() => {
    const intraday = TF_SECONDS[timeframe] < 86400
    setEntryContextSource(() => {
      const front = replayOf(useStore.getState())?.front.time
      if (front === undefined) return undefined
      const bars = dataRef.current
      return entryContext(regularBars(bars, (t) => phaseAt(symbol, exchangeZone, t), extended, intraday).map((i) => bars[i]), fcRef.current, front)
    })
    return () => setEntryContextSource(null)
  }, [symbol, timeframe, exchangeZone, extended])
  // Forecast step under the crosshair, for the value box.
  const [fcHover, setFcHover] = useState<{ x: number; y: number; index: number } | null>(null)
  // Replay: the outcome's notice text again while the mouse is on its pill.
  const [pillTip, setPillTip] = useState<{ x: number; y: number; parts: TextPart[] } | null>(null)
  const [fcMenu, setFcMenu] = useState(false)
  // Comprehensive analysis with TradingAgents (opened from the KI-Prognose menu): side panel, its setup
  // dialog and the levels of the analysis shown.
  const [agentsOpen, setAgentsOpen] = useState(false)
  // "Prognose-Qualität" panel (from the forecast card); it takes the same right edge as the analysis panel.
  const [qualityOpen, setQualityOpen] = useState(false)
  // On the phone the panels cover the screen; nothing beside them moves aside.
  const sideOpen = !IS_MOBILE && !replayOn && (agentsOpen || qualityOpen)
  useBack('forecast-menu', fcMenu, () => setFcMenu(false))
  useBack('agents', agentsOpen, () => setAgentsOpen(false))
  useBack('quality', qualityOpen, () => setQualityOpen(false))
  const pcOff = usePcStatus((s) => IS_MOBILE && s.state !== 'online')
  // The phone header's cell for the forecast button; the header is drawn before the chart.
  const [kiSlot, setKiSlot] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (IS_MOBILE) setKiSlot(document.getElementById('mobile-ki'))
  }, [])
  const [agentsSetup, setAgentsSetup] = useState(false)
  const [agentLevels, setAgentLevels] = useState<Decision | null>(null)
  // Bumped whenever a forecast becomes stale, so a late result is dropped instead of drawn on the wrong chart.
  const fcRun = useRef(0)
  // Older history loaded on scrolling left: one section at a time, from the source of the first load.
  // `gen` changes with symbol, candle size or source, so a late section is dropped instead of prepended;
  // `ready` waits for the first load's view, since the previous chart's scrolled-left view applies until then.
  const older = useRef({ gen: 0, ready: false, busy: false, done: false, retryAt: 0, provider: undefined as CandleProvider | undefined })
  const [olderHint, setOlderHint] = useState<'loading' | 'end' | 'limit' | 'error' | null>(null)
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // The last candle size whose replay cut had candles; a size without such old data goes back to it.
  const goodTf = useRef<{ timeframe: Timeframe; range: RangeId | null } | null>(null)
  // Replay steps of the load effect; `flush` shows a step still bundled.
  const stepRef = useRef<{ forward: (bundled?: boolean) => boolean; back: () => void; flush: () => void } | null>(null)
  // Settled replay forecasts and pattern results: notice, and with `held` (playback, "pause at AI/pattern result") the hold below. Set by the load effect.
  const outcomeRef = useRef<((outcomes: ForecastOutcome[], held: boolean, patterns?: PatternResult[]) => void) | null>(null)
  // Playback waits until then; the notice has its own timer, so the pause needs this one.
  const holdUntil = useRef(0)
  const [playing, setPlaying] = useState(false)
  // Switched off during a pause: playback goes on at once.
  const holdAi = useStore((s) => s.replayHoldAi)
  useEffect(() => {
    if (!holdAi) holdUntil.current = 0
  }, [holdAi])
  const holdPatterns = useStore((s) => s.replayHoldPatterns)
  // Also the patterns switched off (Indikatoren): their pause makes no sense without them.
  const patternsOn = useStore((s) => s.indicators.patterns.on)
  useEffect(() => {
    if (!holdPatterns || !patternsOn) holdUntil.current = 0
  }, [holdPatterns, patternsOn])
  // For runForecast: its async closure sees the `playing` of the click.
  const playingRef = useRef(false)
  playingRef.current = playing
  // Whether the shown forecast is recorded in the replay (switching it off then hides the open ones' bands).
  const countedRef = useRef(false)
  const [speed, setSpeed] = useState<1 | 3 | 10>(1)
  const [ahead, setAhead] = useState<'loading' | 'end' | 'error' | null>(null)

  /** Shows a hint at the left edge; all but "loading" fade after a few seconds. */
  const hint = (h: typeof olderHint) => {
    clearTimeout(hintTimer.current)
    setOlderHint(h)
    if (h && h !== 'loading') hintTimer.current = setTimeout(() => setOlderHint(null), 4000)
  }

  /** Puts the next older section in front; also used by the forecast check, which needs more history. */
  const fetchOlder = (): Promise<'added' | 'end' | 'limit' | 'error' | 'busy'> => {
    const o = older.current
    const bars = dataRef.current
    if (!api || !bars.length || o.done) return Promise.resolve(o.done ? 'end' : 'error')
    if (!mayLoadOlder(o, Date.now())) return Promise.resolve(o.busy ? 'busy' : 'error')
    const gen = o.gen
    o.busy = true
    hint('loading')
    return loadCandles(symbol, timeframe, finnhubKey, extended, { before: bars[0].time, provider: o.provider })
      .then(({ candles }): 'added' | 'end' | 'limit' | 'error' => {
        if (gen !== older.current.gen) return 'error'
        const merged = prependOlder(dataRef.current, candles)
        const added = merged.length - dataRef.current.length
        if (added <= 0) {
          o.done = true
          hint('end')
          return 'end'
        }
        // Keep the view where it was: logical indexes shift by the number of bars put in front.
        const view = api.chart.timeScale().getVisibleLogicalRange()
        api.candles.setData(merged.map(toBar))
        api.volume.setData(merged.map(toVol))
        if (view) api.chart.timeScale().setVisibleLogicalRange({ from: view.from + added, to: view.to + added })
        dataRef.current = merged
        setData([...merged])
        o.done = merged.length >= HISTORY_LIMIT
        hint(o.done ? 'limit' : null)
        return o.done ? 'limit' : 'added'
      })
      .catch((): 'error' => {
        if (gen !== older.current.gen) return 'error'
        o.retryAt = Date.now() + OLDER_RETRY_MS
        hint('error')
        return 'error'
      })
      .finally(() => {
        if (gen === older.current.gen) o.busy = false
      })
  }
  const loadOlder = () => void fetchOlder()
  // The range subscription is made once; it always calls the current loadOlder.
  const loadOlderRef = useRef(loadOlder)
  loadOlderRef.current = loadOlder

  /** Scrolls to the preset's span, or to the last 150 bars when no preset is active; returns the first bar shown. */
  const showRange = (bars: Candle[], id: RangeId | null) => {
    if (!api || !bars.length) return 0
    const from = id ? rangeStartIndex(bars.map((c) => c.time), id) : Math.max(0, bars.length - 150)
    // Free space right of the last bar; a few yearly bars would otherwise leave half the chart empty.
    const margin = id ? 3 : Math.min(10, Math.max(2, Math.round(bars.length / 10)))
    api.chart.timeScale().setVisibleLogicalRange({ from, to: bars.length + margin })
    return from
  }

  // History + live updates for the current symbol/timeframe.
  useEffect(() => {
    if (!api) return
    let active = true
    const seconds = TF_SECONDS[timeframe]
    const months = TF_MONTHS[timeframe]
    const intraday = seconds < 86400
    // A day, week or month bar carries a date, not a moment: read in the local zone west of UTC, Binance's January
    // bar (00:00 UTC) would say "Dec". barZone: UTC for such date labels, else the exchange's zone.
    const dateZone = () => (intraday ? undefined : barZone(dataRef.current.slice(-50).map((c) => c.time), timezoneRef.current ?? 'UTC'))
    api.chart.applyOptions({
      timeScale: { timeVisible: intraday, tickMarkFormatter: (t: Time, type: TickMarkType) => tickMark(t, type, dateZone()) },
      localization: {
        timeFormatter: (t: Time) =>
          fmtTime(t, intraday ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }, dateZone())
      }
    })
    // A forecast belongs to the candles it was made from: it goes with them (also when a stored copy is replaced).
    const dropForecast = () => {
      fcRun.current++
      lastCheck.current = null
      setFc({ state: 'idle' })
    }
    dropForecast()
    dataRef.current = []
    // Month-based candles already come with all the history there is.
    Object.assign(older.current, { gen: older.current.gen + 1, ready: false, busy: false, done: !!months, retryAt: 0, provider: undefined })
    hint(null)
    setData([])
    api.candles.setData([])
    api.volume.setData([])
    // Dragging a price axis turns its auto-scale off; a new symbol or candle size would keep the old price range.
    api.chart.panes().forEach((p) => p.priceScale('right').applyOptions({ autoScale: true }))
    setStatus(t('Lade {symbol} …', { symbol }))
    // A replay is the same symbol: currency and zone stay while its cut loads (show sets the replay's own).
    if (!replayOn) useChartMeta.setState({ symbol, currency: '', timeZone: undefined })

    // The candle moves with every tick; the indicators and the rest that read `data` follow at most 4 times a
    // second: a busy stock sends several trades a second, and each copy recomputes every indicator over all bars.
    // In replay they follow at most every 0.5 or 1 s (replayBundleMs), and the replay time with them.
    let soon: ReturnType<typeof setTimeout> | undefined
    // Written to this chart's tab: a tab switch remounts the chart after activeTab has changed. An ended replay stays ended.
    const tab = useStore.getState().activeTab
    const writeTime = () => {
      const last = dataRef.current.at(-1)
      if (!replayOn || !last) return
      const time = barEnd(last.time, timeframe, timezoneRef.current)
      useStore.setState((s) => {
        const r = s.replay[tab]
        return r?.symbol === symbol && r.time !== time ? { replay: { ...s.replay, [tab]: { ...r, time } } } : {}
      })
    }
    const commit = () => {
      clearTimeout(soon)
      soon = undefined
      if (!active) return
      setData([...dataRef.current])
      writeTime()
    }
    const push = (bar: Candle) => {
      const arr = dataRef.current
      if (!active || !arr.length || bar.time < arr[arr.length - 1].time) return
      if (bar.time === arr[arr.length - 1].time) arr[arr.length - 1] = bar
      else arr.push(bar)
      if (arr.length > HISTORY_LIMIT + 500) {
        // A chart left open for days would grow without end (and every tick works over all bars): the oldest go,
        // as a new array (a running backtest holds the old one), and the view stays where it was.
        const cut = arr.length - HISTORY_LIMIT
        const kept = arr.slice(cut)
        const view = api.chart.timeScale().getVisibleLogicalRange()
        api.candles.setData(kept.map(toBar))
        api.volume.setData(kept.map(toVol))
        if (view) api.chart.timeScale().setVisibleLogicalRange({ from: view.from - cut, to: view.to - cut })
        dataRef.current = kept
        // Full again: scrolling left would only find what was just cut.
        older.current.done = true
        return commit()
      }
      api.candles.update(toBar(bar))
      api.volume.update(toVol(bar))
      soon ??= setTimeout(commit, replayOn ? replayBundleMs(arr.length) : 250)
    }

    // fresh: from the source; otherwise the stored copy (phone: file, PC: memory), shown at once until fresh candles arrive.
    const show = ({ candles: bars, currency, timezone, provider }: CandleData, fresh = true) => {
        if (!active) return
        if (!bars.length) return setStatus(t('Keine Daten für {symbol}', { symbol }))
        // Fresh candles over a stored copy: a forecast started meanwhile was made from the old bars.
        if (fresh && dataRef.current.length) dropForecast()
        const last = bars[bars.length - 1].close
        const precision = last < 1 ? 6 : last < 10 ? 4 : 2
        const format = (p: number) => fixed(p, precision)
        // The volume margin below the candles would otherwise label the axis with negative prices.
        const negative = bars.some((b) => b.low < 0)
        api.candles.applyOptions({
          priceFormat: {
            type: 'custom',
            minMove: 10 ** -precision,
            formatter: format,
            // noteTicks: PriceTags hides the axis numbers its tags run into.
            tickmarksFormatter: (ps: number[]) => (noteTicks(api.candles, ps), ps.map((p) => (p < 0 && !negative ? '' : format(p))))
          }
        })
        api.candles.setData(bars.map(toBar))
        api.volume.setData(bars.map(toVol))
        const shownFrom = showRange(bars, useStore.getState().range)
        dataRef.current = bars
        setData([...bars])
        timezoneRef.current = timezone
        useChartMeta.setState({ symbol, currency, timeZone: timezone })
        older.current.provider = provider
        // Over the stored copy "Loading …" stays until fresh candles come: old bars must not pass for current ones.
        if (!fresh) return
        setStatus(null)
        // The chart applies the new view on its next frame and reports the previous chart's view before it;
        // its frame was requested first, so by this one only the new view counts.
        requestAnimationFrame(() => {
          if (!active) return
          older.current.ready = true
          // A short history may already show its left edge.
          if (shownFrom < OLDER_MARGIN) loadOlderRef.current()
        })
      }
    if (replayOn) {
      const r = replayOf(useStore.getState())
      // A sync may have ended it since the render; the next render runs this again.
      if (!r) return
      // Finnhub has no sections with pre-market candles (stocks.ts stockCandles): Yahoo sends them then.
      const provider = r.provider === 'finnhub' && extended ? 'yahoo' : r.provider
      const section = (before: number) => loadCandles(symbol, timeframe, finnhubKey, extended, { before, provider }).then((d) => d.candles)
      // An empty cut means the source has nothing that old in this candle size: back to the last size that worked.
      const tooOld = () => {
        notice(t('Für diese Kerzengröße gibt es so alte Daten nicht'))
        const good = goodTf.current
        const s = useStore.getState()
        if (!good || good.timeframe === timeframe) s.endReplay()
        else if (good.range) s.setRange(good.range)
        else s.setTimeframe(good.timeframe)
      }
      // The candles after the replay time, loaded a section ahead; `reach`: `before` of the last section.
      const crypto = isCrypto(symbol)
      // present: the last section reached now and the source answered with bars (not a halted stock, not an empty reply).
      const st = { ready: false, ahead: [] as Candle[], reach: 0, empty: 0, state: null as 'loading' | 'end' | 'error' | null, present: false }
      // The bar names why no candle comes only once the buffer is empty: "end" with candles left would grey out ⏭.
      const showAhead = () => setAhead(st.ahead.length ? null : st.state)
      // The present is reached and every bar shown: open forecasts are settled on the bars they got (settleAtEnd).
      const settleEnd = (): ForecastOutcome[] => (!st.ahead.length && st.present ? useStore.getState().settleReplayAtEnd(tab, timeframe) : [])
      const mark = (state: typeof st.state) => {
        st.state = state
        showAhead()
      }
      mark(null)
      const more = (): void => {
        if (!st.ready || st.state === 'loading' || st.state === 'end') return
        const last = (st.ahead.at(-1) ?? dataRef.current.at(-1)!).time
        // Whole seconds: Yahoo answers a fractional period with HTTP 400.
        const edge = presentEdge(Math.floor(Date.now() / 1000), timeframe, crypto)
        const before = aheadBefore(last, st.reach, timeframe, crypto, edge)
        mark('loading')
        section(before).then(
          (candles) => {
            if (!active) return
            const add = appendNewer(last, candles, before, timeframe, r.timeZone, st.reach)
            // No bar to connect to: a hint, never a gap in the chart.
            if (!add) return mark('error')
            st.reach = before
            st.ahead.push(...add)
            st.empty = add.length ? 0 : st.empty + 1
            // Nothing new up to the present, or five empty sections in a row (a halted stock): the end.
            const end = !add.length && (before >= edge || st.empty >= EMPTY_MAX)
            st.present = !add.length && before >= edge && candles.length > 0
            mark(end ? 'end' : null)
            if (end) report(settleEnd(), false)
            if (!add.length && !end) more()
          },
          () => active && mark('error')
        )
      }
      // The last AI line and until when it shows: a pattern result on the next bars keeps it on top instead of replacing it.
      let ai: { parts: TextPart[]; until: number } = { parts: [], until: 0 }
      const report = (outcomes: ForecastOutcome[], held: boolean, patterns: PatternResult[] = []): void => {
        // Nothing new settled: no notice (the kept AI lines only join a new one).
        if (!outcomes.length && !patterns.length) return
        if (outcomes.length) ai = { parts: outcomes.map(outcomeText), until: Date.now() + HOLD_MS }
        const kept = Date.now() < ai.until ? ai.parts : []
        const parts = [...kept, ...(patterns.length ? [resultsNotice(patterns)] : [])]
        if (!parts.length) return
        notice(parts, undefined, HOLD_MS)
        const s = useStore.getState()
        if (!held || !((outcomes.length && s.replayHoldAi) || (patterns.length && s.replayHoldPatterns))) return
        holdUntil.current = Date.now() + HOLD_MS
        // The bar it settled on shows during the pause (with its pill).
        commit()
      }
      outcomeRef.current = report
      // The practice file read only after the present was reached: its settlement waited for it (the store books nothing before).
      const unsubPractice = usePractice.subscribe((p, prev) => {
        if (active && p.loaded && !prev.loaded && st.state === 'end') report(settleEnd(), false)
      })
      /** Reveals the next candle; false when none comes now (end, error). `bundled`: playback, the rest follows with push's timer. */
      const forward = (bundled = false): boolean => {
        if (!st.ready) return true
        const bar = st.ahead.shift()
        if (!bar) {
          const was = st.state
          // After an error one new try per step, but playback stops.
          if (was === null || was === 'error') more()
          return was === null || was === 'loading'
        }
        const rt = useStore.getState().replay[tab]
        // A bar reaching over the front would run waiting/open trades through prices before the front.
        if (rt?.trades.some((x) => live(rt, x)) && straddles(bar, rt.front.time, timeframe, rt.timeZone)) {
          st.ahead.unshift(bar)
          notice(t('Zum Weiterspielen eine andere Kerzengröße wählen'))
          return false
        }
        push(bar)
        // One notice for both: forecasts this bar completes, and (at the present) the rest on the bars they got.
        const outcomes = [...useStore.getState().revealBar(tab, bar, timeframe), ...settleEnd()]
        // Not after an error: playback would ask again on every tick.
        if (st.ahead.length < AHEAD_LOW && st.state === null) more()
        showAhead()
        if (!bundled) commit()
        // Patterns this bar settles, on the regular bars the pattern layer reads (rt.timeZone: the zone show() put in the chart meta).
        let pats: PatternResult[] = []
        const phaseOf = (time: number) => phaseAt(symbol, rt?.timeZone, time)
        // A shaded pre/post bar settles nothing: skip it before regularTail walks back over the whole pre/post run.
        const shaded = extended && intraday && ['pre', 'post'].includes(phaseOf(bar.time) ?? '')
        if (rt && !shaded && useStore.getState().indicators.patterns.on && afterStart(bar.time, rt.start, timeframe, rt.timeZone)) {
          const tail = regularTail(dataRef.current, phaseOf, extended, intraday, RESULT_TAIL)
          // Safety net: push may have dropped the bar (older than the last one), then it is not the tail's end.
          if (tail.at(-1)?.time === bar.time) pats = settledAt(tail, tail.length - 1)
        }
        // Held only while playback runs: a held → key also steps bundled, and a manual step gets only the notice.
        report(outcomes, playingRef.current, pats)
        return true
      }
      const back = (): void => {
        const bars = dataRef.current
        if (!st.ready || bars.length < 2) return
        // The forecast of the kept AI line may be unsettled again.
        ai = { parts: [], until: 0 }
        st.ahead.unshift(bars.at(-1)!)
        const kept = bars.slice(0, -1)
        api.candles.setData(kept.map(toBar))
        api.volume.setData(kept.map(toVol))
        dataRef.current = kept
        useStore.getState().markReplayBack(tab)
        if (st.state === 'end') st.state = null
        st.present = false
        showAhead()
        dropForecast()
        commit()
      }
      // Pause: shows a pending step at once.
      stepRef.current = {
        forward,
        back,
        flush: () => {
          if (soon) commit()
        }
      }
      let retry: ReturnType<typeof setTimeout> | undefined
      const load = (): void => {
        const time = replayOf(useStore.getState())?.time
        if (time === undefined) return
        // Not past the present edge: after a size change Alpaca would be asked for recent bars it refuses.
        section(Math.min(time, presentEdge(Math.floor(Date.now() / 1000), timeframe, crypto))).then(
          (candles) => {
            if (!active) return
            const shown = finished(candles, time, timeframe, r.timeZone)
            if (!shown.length) return tooOld()
            // A date start can leave the replay time past the front: a smaller size then shows bars after it, which count
            // for trades in order; with running trades a bar over the front and all after it wait ahead (→ meets the lock).
            const rt = useStore.getState().replay[tab]
            const { reveal, keep } = loadReveal(shown, rt?.front.time ?? 0, timeframe, r.timeZone, !!rt?.trades.some((x) => live(rt, x)))
            // Nothing before the bar over the front: this size has no data to show there.
            if (!keep) return tooOld()
            st.ahead.unshift(...shown.slice(keep))
            show({ candles: shown.slice(0, keep), currency: r.currency, timezone: r.timeZone, provider })
            for (const b of reveal) useStore.getState().revealBar(tab, b, timeframe)
            goodTf.current = { timeframe, range: useStore.getState().range }
            st.ready = true
            more()
          },
          (e: Error) => {
            if (!active) return
            setStatus(ipcError(e))
            retry = setTimeout(load, 15_000)
          }
        )
      }
      load()
      return () => {
        // Steps still bundled (playing): a size change, tab switch or reload starts at the last candle shown.
        if (soon) writeTime()
        active = false
        stepRef.current = null
        outcomeRef.current = null
        unsubPractice()
        fcRun.current++
        clearTimeout(retry)
        clearTimeout(soon)
      }
    }
    goodTf.current = null
    // A sync can switch the tab's symbol past setSymbol: a replay left from the old symbol would come back with it.
    const st = useStore.getState()
    if (!IS_MOBILE && st.replay[st.activeTab] && st.replay[st.activeTab].symbol !== symbol) st.endReplay()
    const kept = cachedCandles(symbol, timeframe, extended)
    if (kept?.candles.length) show(kept, false)
    // Without fresh candles the stored ones come back (stale); it keeps asking until fresh ones arrive.
    let retry: ReturnType<typeof setTimeout> | undefined
    // After an error: 15 s, doubling up to 5 minutes (an unknown symbol keeps failing).
    let wait = 15_000
    const load = (first: boolean) =>
      loadCandles(symbol, timeframe, finnhubKey, extended)
        .then((d) => {
          if (!active) return
          if (!d.stale) return show(d)
          // Shown again on every try, the stored copy would reset the view each time.
          if (first) show(d)
          setStatus(t('Gespeicherter Stand, keine neuen Kurse: {error}', { error: d.stale }))
          // At most a minute here: the stored copy is shown, fresh candles should follow soon after the network is back.
          retry = setTimeout(() => load(false), Math.min(wait, 60_000))
          wait = Math.min(wait * 2, 300_000)
        })
        .catch((e: Error) => {
          if (!active) return
          setStatus(ipcError(e))
          // The network may still be coming up (start, wake from sleep): ask again.
          retry = setTimeout(() => load(first), wait)
          wait = Math.min(wait * 2, 300_000)
        })
    load(true)
    // After a dropped stream or a sleep the bars in between are missing: the newest page fills them in. Not for stock
    // bars of a day or longer: Yahoo stamps today's bar with the quote time, which would add a second bar for today.
    // The gap starts at the last bar seen before it (`seen`, taken while all was running), not at the last bar now: a
    // quote or stream bar after waking would already start a bar behind the gap. It holds for every try until a page
    // went in.
    let refillRetry: ReturnType<typeof setTimeout> | undefined
    let refillWait = 5_000
    let seen: number | undefined
    let gapFrom: number | undefined
    const lastTime = () => dataRef.current[dataRef.current.length - 1]?.time
    const refill = (): void => {
      if (!active || !(isCrypto(symbol) || (seconds < 86400 && !months))) return
      gapFrom ??= seen ?? lastTime()
      const since = gapFrom
      if (since === undefined) return
      clearTimeout(refillRetry)
      // A tick replaces the newest bar object (push): the same object at the answer means none came meanwhile.
      const newest = dataRef.current[dataRef.current.length - 1]
      fetchCandles(symbol, timeframe, finnhubKey, extended)
        .then(({ candles }) => {
          if (!active) return
          refillWait = 5_000
          gapFrom = undefined
          const bars = fillGap(dataRef.current, candles, since, dataRef.current[dataRef.current.length - 1] !== newest)
          if (!bars) return
          // The chart keeps the view itself: at the newest bar it moves with it, scrolled back it stays.
          api.candles.setData(bars.map(toBar))
          api.volume.setData(bars.map(toVol))
          dataRef.current = bars
          setData([...bars])
        })
        .catch(() => {
          // Right after waking the network is often not back yet; stocks have no reconnect to try again.
          if (!active) return
          // wake and a reconnect may both have asked: one retry, not two.
          clearTimeout(refillRetry)
          refillRetry = setTimeout(refill, refillWait)
          refillWait = Math.min(refillWait * 2, 300_000)
        })
    }
    // A sleeping PC runs no timers: a tick far later than planned means it woke up.
    let tickAt = Date.now()
    const wake = setInterval(() => {
      if (Date.now() - tickAt > 90_000) refill()
      else seen = lastTime()
      tickAt = Date.now()
    }, 30_000)

    const stop = isCrypto(symbol)
      ? watchCandles(symbol, timeframe, push, refill)
      : useQuotes.subscribe((s, prev) => {
          const q = s.quotes[symbol]
          const arr = dataRef.current
          if (!q || q === prev.quotes[symbol] || !arr.length) return
          // Day and month-based bars end at calendar edges, read in the zone the source dates its bars in; intraday bars
          // step on the exchange's clock (2h/4h bars are built on it).
          const zone = months || seconds === 86400 ? barZone(arr.map((c) => c.time), timezoneRef.current) : timezoneRef.current
          // With extended hours shown, pre-market and after-hours prices move the chart too.
          const tick = extended && q.ext && q.ext.time >= q.time ? q.ext : q
          push(mergeTick(arr[arr.length - 1], tick.price, tick.time, seconds, months, zone))
        })
    return () => {
      active = false
      // Also on unmount (a tab switch remounts the chart): a forecast still running for these candles is dropped.
      fcRun.current++
      clearTimeout(retry)
      clearTimeout(refillRetry)
      clearTimeout(soon)
      clearInterval(wake)
      stop()
    }
  }, [api, symbol, timeframe, finnhubKey, extended, stockSource, yahooExtra, replayOn])

  // Replay playback; declared after the load effect, whose cleanup drops the steps first. Pausing shows the last step at once.
  useEffect(() => {
    if (!replayOn) return setPlaying(false)
    if (!playing) return void (holdUntil.current = 0) // a pause ends the hold, so Play starts at once
    const id = setInterval(() => {
      if (Date.now() < holdUntil.current) return
      if (stepRef.current?.forward(true) === false) setPlaying(false)
    }, 1000 / speed)
    return () => {
      clearInterval(id)
      stepRef.current?.flush()
    }
  }, [playing, speed, replayOn])

  // Keys (PC): '?' toggles the shortcut list; Space, arrows and Esc drive the replay. Capture phase, so this decides
  // before the drawing overlay and the chart tabs (Space selects a tab there). Store state is read at the key press.
  const [help, setHelp] = useState(false)
  useEffect(() => {
    if (IS_MOBILE) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, textarea, select, [contenteditable="true"]')) return
      const s = useStore.getState()
      // A window or menu is open: its keys and buttons get the key (MessageBox carries only aria-modal).
      const popup = !!document.querySelector('[role="dialog"], [role="menu"], [aria-modal="true"], [data-esc]')
      // The overview is a dialog itself: '?' still closes it.
      if (e.key === '?') {
        if (!e.repeat && (help || !popup)) setHelp((h) => !h)
        return
      }
      if (e.key === 'Escape') {
        if (help) setHelp(false)
        // A draft, tool, selection, pattern card, fullscreen or popup takes Esc first.
        else if (s.tool !== 'cursor' || s.selectedId !== null || document.fullscreenElement || usePatternsUi.getState().open || popup) return
        // A held Esc that just closed a window or menu must not go on to end the replay: repeats only swallow the key.
        else if (s.replayPick) { if (!e.repeat) s.setReplayPick(false) }
        else if (replayOf(s)) { if (!e.repeat) s.endReplay() }
        else return
        e.stopPropagation()
        return
      }
      if (!replayOf(s) || e.ctrlKey || e.altKey || e.metaKey || popup) return
      // Held Space does not toggle again; it is still kept from a focused button, which would toggle twice.
      if (e.key === ' ') {
        if (!e.repeat) setPlaying((p) => !p)
      } else if (e.key === 'ArrowRight') stepRef.current?.forward(e.repeat)
      else if (e.key === 'ArrowLeft') stepRef.current?.back()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [help])

  // Insider dealings, filings and news of the open symbol, refreshed every 15 minutes (main keeps them as long).
  // A failed source is asked once more after about a minute, when main has let go of the failed answer.
  useEffect(() => {
    if (!eventsOn) return
    let retry: ReturnType<typeof setTimeout> | undefined
    const load = (again: boolean) =>
      loadEvents(symbol, finnhubKey).then(() => {
        const s = useEventsData.getState()
        const failed = s.state === 'error' || !!s.result?.notes.some((n) => n.state === 'error')
        if (again && failed && s.symbol === symbol) retry = setTimeout(() => void load(false), 65_000)
      })
    void load(true)
    const timer = setInterval(() => void load(true), 15 * 60_000)
    return () => {
      clearInterval(timer)
      clearTimeout(retry)
    }
  }, [symbol, finnhubKey, eventsOn])

  // Scrolling near the oldest bar loads the section before it.
  useEffect(() => {
    if (!api) return
    const onRange = (r: { from: number } | null) => {
      if (r && r.from < OLDER_MARGIN) loadOlderRef.current()
    }
    api.chart.timeScale().subscribeVisibleLogicalRangeChange(onRange)
    return () => api.chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange)
  }, [api])

  // Grey background behind pre-market and after-hours candles. Rebuilt when bars are added, not on every tick.
  useEffect(() => {
    if (!api || !extended || !data.length) return
    const zone = exchangeZone
    const shade = api.chart.addCustomSeries(
      new ShadeSeries(),
      { priceScaleId: 'session', priceLineVisible: false, lastValueVisible: false, autoscaleInfoProvider: () => null },
      0
    )
    shade.setSeriesOrder(0)
    shade.setData(
      data.flatMap((c) => {
        const phase = phaseAt(symbol, zone, c.time)
        return phase === 'pre' || phase === 'post' ? [{ time: ts(c.time), shade: true as const }] : []
      })
    )
    return () => api.chart.removeSeries(shade)
  },[api, extended, data.length, exchangeZone, symbol])

  // Whether the last bar is still forming: the squeeze leaves it unjudged until it is finished. Re-checked every
  // 30 s so the bell (close, open) is noticed; an unchanged answer does not re-render.
  const [running, setLastRunning] = useState(true)
  // In replay the last candle shown is finished.
  const lastRunning = running && !replayOn
  const lastTime = data.at(-1)?.time
  useEffect(() => {
    const check = () =>
      setLastRunning(
        lastTime === undefined ||
          lastBarRunning({
            step: TF_SECONDS[timeframe],
            phase: phaseAt(symbol, exchangeZone, Date.now() / 1000),
            extended,
            lastTime,
            // The zone the live ticks are laid on (mergeTick below; day bars by the zone the source dates them in).
            zone: TF_SECONDS[timeframe] === 86400 ? barZone(data.slice(-50).map((c) => c.time), timezoneRef.current) : timezoneRef.current,
            now: Date.now() / 1000
          })
      )
    check()
    const id = setInterval(check, 30_000)
    return () => clearInterval(id)
  }, [symbol, exchangeZone, timeframe, extended, lastTime])

  // Squeeze: grey behind the bars while the Bollinger bands lie inside the Keltner channel, a neutral dot where
  // that ends. Rebuilt when bars are added or loaded and when the last bar finishes, not on every tick.
  const sq = indicators.squeeze
  // Changes when a bar is added or loaded, on another symbol (same bar count and start: BTC and ETH) and when the
  // last bar is final; not on a tick of the running bar.
  const sqKey = barsKey(data, lastRunning)
  useEffect(() => {
    if (!api || !sq.on || !data.length) return
    const { on, released } = squeeze(data, sq.period, sq.mult, sq.kcMult, lastRunning)
    const shade = api.chart.addCustomSeries(
      new ShadeSeries(),
      {
        priceScaleId: 'squeeze',
        priceLineVisible: false,
        lastValueVisible: false,
        autoscaleInfoProvider: () => null,
        // Brand indigo, clearly apart from the neutral grey of pre-market and after-hours (checked side by side).
        fill: 'rgba(99, 102, 241, 0.13)'
      },
      0
    )
    shade.setSeriesOrder(0)
    shade.setData(data.flatMap((c, i) => (on[i] ? [{ time: ts(c.time), shade: true as const }] : [])))
    const dots = createSeriesMarkers(
      api.candles,
      data.flatMap((c, i) =>
        released[i] ? [{ time: ts(c.time), position: 'belowBar' as const, shape: 'circle' as const, color: '#e6e8f2', size: 0.6 }] : []
      )
    )
    return () => {
      dots.detach()
      api.chart.removeSeries(shade)
    }
  }, [api, sq.on, sq.period, sq.mult, sq.kcMult, sqKey])

  // Volume profile behind the candles; it recomputes itself when the view or the bars in it change.
  const vp = indicators.vp
  const vpView = useRef<VolumeProfileView | null>(null)
  useEffect(() => {
    if (!api || !vp.on) return
    const view = new VolumeProfileView(vp.rows)
    api.candles.attachPrimitive(view)
    vpView.current = view
    return () => {
      api.candles.detachPrimitive(view)
      vpView.current = null
    }
  }, [api, vp.on, vp.rows])
  useEffect(() => vpView.current?.setCandles(data), [data, api, vp.on, vp.rows])

  // A preset with the already loaded candle size only needs a scroll; otherwise the load above applies it.
  // Declared after the load effect, which empties dataRef first when the candle size changes.
  useEffect(() => {
    if (range) showRange(dataRef.current, range)
  }, [api, range])

  // (Re)build indicator series; oscillators get their own panes, which share the main time scale.
  useEffect(() => {
    if (!api) return
    const { chart } = api
    const list: IndicatorSeries[] = []
    const line = (color: string, calc: IndicatorSeries['calc'], pane = 0) => {
      const series = chart.addSeries(
        LineSeries,
        { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false },
        pane
      )
      // An oscillator's own axis: PriceTags hides the numbers its value tag runs into (pane 0 goes by the candles).
      if (pane > 0) trackTicks(series)
      list.push({ series, calc })
      return series
    }
    // Latest value as a rounded tag on the pane's axis (PriceTags), dark text on the light indicator colours.
    const tags: Tag[] = []
    const valueTag = (series: ISeriesApi<SeriesType>, color: string) => tags.push({ series, color, ink: THEME.bg })
    const guides = (series: ISeriesApi<SeriesType>, color: string, levels: number[]) => {
      valueTag(series, color)
      for (const price of levels)
        series.createPriceLine({ price, color: '#5d6375', lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false })
    }
    const groups: LegendGroup[] = []
    const legend = (pane: number, label: string, color: string, series: ISeriesApi<SeriesType>[], osc?: boolean) =>
      groups.push({ pane, label, color, series, osc })
    const { sma: s, ema: e, ema3, bb, vwap: vw, supertrend: st, rsi: r, macd: m, stoch, atr: at, adx: ad, squeeze: sqz } = indicators
    // The squeeze draws in its own effect (shaded bars, dots); the legend only names it.
    if (sqz.on) legend(0, `Squeeze ${sqz.period} ${decimal(String(sqz.mult))} ${decimal(String(sqz.kcMult))}`, '#a5b4fc', [])
    // The profile spreads each bar's volume over its range (no tick data); the legend says so.
    if (indicators.vp.on) legend(0, `Volume Profile ${indicators.vp.rows} · ${t('Schätzung aus Kerzen')}`, '#22d3ee', [])
    // Indicators with several lines are computed once per data change, not once per line.
    const once = <T,>(f: (c: number[], d: Candle[]) => T) => {
      let seen: Candle[] | undefined
      let value: T
      return (c: number[], d: Candle[]) => (d === seen ? value : ((seen = d), (value = f(c, d))))
    }
    if (s.on) legend(0, `SMA ${s.period}`, '#f5c542', [line('#f5c542', (c) => sma(c, s.period))])
    if (e.on) legend(0, `EMA ${e.period}`, '#42a5f5', [line('#42a5f5', (c) => ema(c, e.period))])
    if (ema3.on) {
      legend(0, `EMA ${ema3.fast} ${ema3.mid} ${ema3.slow}`, '#26c6da', [
        line('#26c6da', (c) => ema(c, ema3.fast)),
        line('#ffa726', (c) => ema(c, ema3.mid)),
        line('#ec407a', (c) => ema(c, ema3.slow))
      ])
    }
    if (bb.on) {
      const calc = once((c) => bollinger(c, bb.period, bb.mult))
      legend(0, `BB ${bb.period} ${decimal(String(bb.mult))}`, '#9c6ade', [
        line('#9c6ade', (c, d) => calc(c, d).upper),
        line('#9c6ade88', (c, d) => calc(c, d).mid),
        line('#9c6ade', (c, d) => calc(c, d).lower)
      ])
    }
    if (vw.on) {
      const series = line('#e0e0e0', (_, d) => vwap(d))
      series.applyOptions({ lineStyle: LineStyle.Dashed })
      legend(0, 'VWAP', '#e0e0e0', [series])
    }
    if (st.on) {
      // Line series bridge gaps, so one line is coloured per point. A segment takes the colour of its start
      // point, so the last point before a trend flip is transparent to hide the jump to the other side.
      let r = supertrend([], st.period, st.mult)
      const series = chart.addSeries(
        LineSeries,
        { lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false },
        0
      )
      list.push({
        series,
        calc: (_, d) => (r = supertrend(d, st.period, st.mult)).value,
        color: (_, i) =>
          i + 1 < r.rising.length && r.rising[i + 1] !== r.rising[i] ? 'transparent' : r.rising[i] ? UP : DOWN
      })
      legend(0, `Supertrend ${st.period} ${decimal(String(st.mult))}`, UP, [series])
    }
    let pane = 1
    if (r.on) {
      const series = line('#b388ff', (c) => rsi(c, r.period), pane)
      guides(series, '#b388ff', [70, 30])
      legend(pane++, `RSI ${r.period}`, '#b388ff', [series], true)
    }
    if (m.on) {
      const calc = once((c) => macd(c, m.fast, m.slow, m.signal))
      const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane)
      trackTicks(hist)
      list.push({ series: hist, calc: (c, d) => calc(c, d).hist, color: (v) => (v >= 0 ? UP : DOWN) + '99' })
      const macdLine = line('#42a5f5', (c, d) => calc(c, d).line, pane)
      legend(pane, `MACD ${m.fast} ${m.slow} ${m.signal}`, '#42a5f5', [macdLine, line('#ff9800', (c, d) => calc(c, d).signal, pane++), hist])
    }
    if (stoch.on) {
      const calc = once((_, d) => stochastic(d, stoch.period, stoch.smoothK, stoch.smoothD))
      const k = line('#42a5f5', (c, d) => calc(c, d).k, pane)
      guides(k, '#42a5f5', [80, 20])
      legend(pane, `${t('Stochastik')} ${stoch.period} ${stoch.smoothK} ${stoch.smoothD}`, '#42a5f5', [k, line('#ff9800', (c, d) => calc(c, d).d, pane++)], true)
    }
    if (at.on) {
      const series = line('#b0bec5', (_, d) => atr(d, at.period), pane)
      valueTag(series, '#b0bec5')
      legend(pane++, `ATR ${at.period}`, '#b0bec5', [series])
    }
    if (ad.on) {
      // Pink, not amber: amber belongs to the AI forecast alone.
      const series = line('#f472b6', (_, d) => adx(d, ad.period), pane)
      guides(series, '#f472b6', [25])
      legend(pane++, `ADX ${ad.period}`, '#f472b6', [series], true)
    }
    if (flowBars) {
      // Net flow per bar: grey = more coins onto exchanges, indigo = more withdrawn; unusual days full, the rest faint.
      // Neutral colours on purpose: coins moving onto an exchange are no sale (Events list says so too).
      const asset = flowCoin!
      let bars: ReturnType<typeof flowsPerBar> = []
      // Bar dates change only when a bar is added, not on every price tick.
      let dates = { key: '', list: [] as string[] }
      const perBar = (d: Candle[]) => {
        const key = `${d.length}|${d[0]?.time}|${d.at(-1)?.time}`
        if (key !== dates.key) dates = { key, list: candleDates(d.map((c) => c.time), 'UTC') }
        return (bars = flowsPerBar(flowsRef.current?.days ?? [], dates.list))
      }
      const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'volume' } }, pane)
      trackTicks(hist)
      list.push({
        series: hist,
        calc: (_, d) => perBar(d).map((b) => (b ? b.in - b.out : NaN)),
        color: (v, i) => (v > 0 ? FLOW_IN : FLOW_OUT) + (bars[i]?.unusual ? '' : '66')
      })
      const shown: ISeriesApi<SeriesType>[] = [hist]
      if (flowSupply) {
        // Own invisible scale: the holdings (millions) and the daily flows (thousands) do not share an axis.
        const supply = chart.addSeries(
          LineSeries,
          { color: '#e6e8f2aa', lineWidth: 1, priceScaleId: 'flowSupply', priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false },
          pane
        )
        list.push({ series: supply, calc: () => bars.map((b) => b?.supply ?? NaN) })
        shown.push(supply)
      }
      const n = wholeCoins
      groups.push({
        pane: pane++,
        label: t('Börsen-Nettofluss {coin}', { coin: asset }),
        color: FLOW_OUT,
        series: shown,
        format: (v, i) =>
          i === 1 ? t('auf Börsen {n}', { n: n(v) })
          : Math.round(v) === 0 ? t('ausgeglichen')
          : v > 0 ? t('+{n} eingezahlt', { n: n(v) })
          : t('−{n} abgezogen', { n: n(v) })
      })
    }
    chart.panes().forEach((p, i) => i > 0 && p.setStretchFactor(0.3))
    setIndicatorSeries(list)
    setLegend(groups)
    setValueTags(tags)
    return () => {
      list.forEach((i) => chart.removeSeries(i.series))
      // The data effect below may still run with this list in the same commit (new symbol: new data and flows at
      // once). setData on a removed series puts its points back on the time scale for good, and every bar after
      // them then sits at a wrong index (event badges on the wrong candle). Emptied, the old list writes nothing.
      list.length = 0
      while (chart.panes().length > 1) chart.removePane(chart.panes().length - 1)
    }
  }, [api, indicators, flowBars, flowSupply, flowCoin])

  useEffect(() => {
    const closes = data.map((c) => c.close)
    for (const { series, calc, color } of indicatorSeries) {
      const v = calc(closes, data)
      series.setData(
        data.flatMap((c, i) =>
          Number.isNaN(v[i]) ? [] : [{ time: ts(c.time), value: v[i], ...(color && { color: color(v[i], i) }) }]
        )
      )
    }
    // flowDays: the exchange flows arrive after the candles and change once a day.
  }, [data, indicatorSeries, flowDays])

  const toggleForecast = async () => {
    if (fc.state !== 'shown') {
      // On the phone the PC computes; the model (480 MB) only loads there after a yes.
      if (IS_MOBILE) {
        const pc = usePcStatus.getState().state
        const title = t('KI-Prognose')
        if (pc === 'none') {
          if (await ask(t(PC_NONE), t('Jetzt koppeln'), { title })) window.dispatchEvent(new Event('kandleos:pair'))
          return
        }
        if (pc !== 'online') return tell(t(PC_OFF), { title })
        if (
          !(await window.api.modelReady()) &&
          !(await ask(t('Das Prognosemodell fehlt am PC. Jetzt am PC laden (ca. 480 MB)?'), t('Laden'), { title }))
        )
          return
      }
      return void runForecast()
    }
    // Also stops the check still running for it.
    fcRun.current++
    // Still counted when settled, but its band does not come back. All of them: an older open one must not pop up instead.
    // Not for a forecast that does not count (after ←, other size): the counting ones were never switched off.
    if (replayOn && countedRef.current) useStore.getState().hideReplayForecasts(useStore.getState().activeTab)
    setFc({ state: 'idle' })
  }

  const archiveContext = (auto: boolean): ArchiveContext => ({
    symbol,
    timeframe,
    provider: older.current.provider,
    extended,
    timeZone: timezoneRef.current,
    auto
  })
  // A forecast made in replay is practice: it never goes into the archive (the mode it was made in counts).
  const keep = (r: ForecastResult, auto: boolean) => !replayOn && archiveForecast(r, archiveContext(auto))

  // Settle this symbol's finished forecasts when it is opened.
  useEffect(() => {
    void settleDue(symbol)
  }, [symbol])

  // The last check of this chart and its calibration factor, reused by the automatic refresh.
  const lastCheck = useRef<{ check: BacktestResult | null; scale: number | null; path: ForecastResult['backtestPath'] } | null>(null)

  /**
   * Backtests after the forecast is shown: loads older bars until `runs` backtests with enough history fit,
   * then compares them with what really followed. A forecast made stale meanwhile drops the result.
   */
  /** `replayTab`: the replay tab the forecast was recorded in; its entry gets the factor. */
  const runCheck = async (run: number, shown: ForecastResult, n: number, runs: number, calibrate: boolean, replayTab?: string) => {
    const { raw } = shown
    const update = (patch: Partial<ForecastResult>) =>
      setFc((f) => (run === fcRun.current && f.result ? { ...f, result: { ...f.result, ...patch } } : f))
    // With calibration the forecast is archived once its factor is known (or without one if the check fails).
    const archiveNow = (scale: number | null) => calibrate && keep({ ...shown, bandScale: scale }, false)
    // The bars can be reloaded without a new forecast (extended hours, source or key changed); this check's
    // fetchOlder still carries the old settings then, so it must stop before it touches the new bars.
    const gen = older.current.gen
    const stale = () => run !== fcRun.current || gen !== older.current.gen
    const drop = () => run === fcRun.current && update({ check: null, checkTotal: undefined })
    try {
      for (let tries = 0; dataRef.current.length < historyNeeded(n, runs) && tries < 40; tries++) {
        if (stale()) return drop()
        const r = await fetchOlder()
        if (stale()) return drop()
        // The user scrolling left is loading a section already; wait for it instead of stopping.
        if (r === 'busy') await new Promise((ok) => setTimeout(ok, 300))
        else if (r !== 'added') break
      }
      if (stale()) return drop()
      // Not the bars after the base (live: newer candles, replay: revealed meanwhile): they would leak into the factor.
      const bars = dataRef.current.filter((c) => c.time <= shown.baseTime)
      const closes = bars.map((c) => c.close)
      // The newest bar is still moving: no backtest is scored against it.
      const cutoffs = checkCutoffs(bars.length - 1, n, runs)
      if (!cutoffs.length) {
        lastCheck.current = { check: null, scale: null, path: null }
        archiveNow(null)
        return update({ check: null })
      }
      update({ checkTotal: cutoffs.length })
      const past = await window.api.forecast(
        cutoffs.map((c) => closes.slice(0, c)),
        cutoffs.map((_, k) => k)
      )
      if (stale()) return drop()
      const check = backtest(closes, cutoffs, past, n)
      // Calibration only stretches the ranges around the median; the backtest line keeps the raw model's accuracy.
      const scale = calibrate ? bandScale(closes, cutoffs, past, n) : null
      const c = cutoffs[0]
      // The latest backtest's median over the real bars that followed its cutoff.
      const path = [
        { time: bars[c - 1].time, value: closes[c - 1] },
        ...past[0].slice(0, n).map((q, i) => ({ time: bars[c + i].time, value: q[Q.median] }))
      ]
      lastCheck.current = { check, scale, path }
      const patch = { check, checkTotal: undefined, bandScale: scale, steps: scale === null ? raw : scaleBands(raw, scale), backtestPath: path }
      update(patch)
      if (replayTab) useStore.getState().updateReplayForecast(replayTab, shown.baseTime, { factor: scale, shown: { ...shown, ...patch } })
      archiveNow(scale)
    } catch {
      // A failed check leaves the forecast as it is.
      if (run === fcRun.current) {
        update({ check: null, checkTotal: undefined })
        archiveNow(null)
      }
    }
  }

  /** Computes the forecast; `quiet` keeps the shown one (and the view) until the new one is ready. */
  const runForecast = async (quiet = false) => {
    if (!api) return
    // A copy: live ticks keep changing the chart's bars while the model runs.
    const bars = dataRef.current.slice()
    // Replay: only a forecast from the front bar (not after ←) is recorded and settled; taken at the start of the run.
    const rs = useStore.getState()
    const tab = rs.activeTab
    const r = replayOn ? replayOf(rs) : undefined
    const counts = !!r && !r.back && barEnd(bars.at(-1)!.time, timeframe, timezoneRef.current) === r.front.time
    const run = ++fcRun.current
    if (!quiet) setFc({ state: 'loading' })
    const stop = quiet
      ? () => {}
      : window.api.onForecastProgress((pct) => run === fcRun.current && setFc({ state: 'loading', pct }))
    try {
      const closes = bars.map((c) => c.close)
      const times = bars.map((c) => c.time)
      // Wick lengths above and below each body, for the forecast candles.
      const upper = bars.map((c) => c.high - Math.max(c.open, c.close))
      const lower = bars.map((c) => Math.min(c.open, c.close) - c.low)
      const { horizon, backtestRuns, calibrate } = useStore.getState().forecastRun
      const n = forecastSteps(timeframe, bars.length, horizon === 'auto' ? 64 : horizon)
      // Widen the view so the whole forecast is visible, already for the loader's ghost candles; the left edge stays
      // where the user put it.
      const view = api.chart.timeScale().getVisibleLogicalRange()
      if (!quiet && view && view.to < bars.length + n)
        api.chart.timeScale().setVisibleLogicalRange({ from: view.from, to: bars.length + n + 2 })
      // The close on its own (grouping it with the wicks made it measurably worse in backtests) and the two
      // wick series as a group of their own; the backtests follow once the forecast is shown.
      const [live, liveUpper, liveLower] = await window.api.forecast([closes, upper, lower], [0, 1, 1])
      if (run !== fcRun.current) return
      const median = (q: number[][]) => q.slice(0, n).map((v) => v[Q.median])
      const last = bars[bars.length - 1]
      const raw = live.slice(0, n)
      // The automatic refresh keeps the last check, so the ranges do not change with every new candle.
      const reuse = quiet && backtestRuns ? lastCheck.current : null
      const scale = reuse && calibrate ? reuse.scale : null
      const result: ForecastResult = {
        times: futureTimes(times, TF_SECONDS[timeframe], n, timezoneRef.current, TF_MONTHS[timeframe]),
        raw,
        steps: scale === null ? raw : scaleBands(raw, scale),
        bandScale: scale,
        upperWicks: median(liveUpper),
        lowerWicks: median(liveLower),
        base: last.close,
        baseTime: last.time,
        check: !backtestRuns ? null : reuse ? reuse.check : 'pending',
        backtestPath: reuse?.path ?? null
      }
      setFc({ state: 'shown', result })
      countedRef.current = counts
      if (counts) {
        // Recorded at once, not after the check: switching off or ← must not take a bad forecast out of the rating.
        const outcomes = useStore.getState().addReplayForecast(tab, {
          baseTime: result.baseTime, base: result.base, tf: timeframe, steps: result.raw, factor: result.bandScale, shown: result, hidden: false,
          bars: dataRef.current.filter((c) => c.time > result.baseTime)
        })
        outcomeRef.current?.(outcomes, playingRef.current)
      } else if (r) notice(t('Diese Prognose zählt nicht – zum Werten an der vordersten Kerze einschalten'), undefined, 4000)
      // Archived as shown: with calibration that waits for the check's factor.
      const awaitFactor = calibrate && backtestRuns > 0 && !reuse
      if (!awaitFactor) keep(result, quiet)
      if (backtestRuns && !reuse) void runCheck(run, result, n, backtestRuns, calibrate, counts ? tab : undefined)
    } catch (e) {
      const error = ipcError(e)
      // A failed refresh keeps the forecast already shown.
      if (run === fcRun.current && !quiet) setFc({ state: 'error', error })
    } finally {
      stop()
    }
  }

  // Changed forecast length or backtest depth: recompute a shown forecast.
  useEffect(() => {
    if (fc.state === 'shown') void runForecast()
  }, [forecastRun.horizon, forecastRun.backtestRuns, forecastRun.calibrate])

  // Automatic refresh: a new candle has begun, so the shown forecast is recomputed over the new history.
  // Keyed on the newest bar, not the count: older bars loaded in front change nothing about the forecast.
  const newest = data[data.length - 1]?.time ?? 0
  const lastNewest = useRef(0)
  useEffect(() => {
    const grew = lastNewest.current > 0 && newest > lastNewest.current
    lastNewest.current = newest
    if (grew && forecastRun.autoUpdate && fc.state === 'shown' && !replayOn) void runForecast(true)
  }, [newest])

  // Replay: an open forecast's band comes back after a tab switch or reload (not once switched off, not after ←).
  const fcOpen = useStore((s) => (IS_MOBILE ? undefined : replayOf(s)?.forecasts))
  const fcBack = useStore((s) => !IS_MOBILE && !!replayOf(s)?.back)
  const hasData = data.length > 0
  useEffect(() => {
    if (!replayOn || fc.state !== 'idle' || fcBack || !hasData) return
    const f = fcOpen?.filter((x) => !x.hidden && x.tf === timeframe).at(-1)
    if (!f) return
    countedRef.current = true
    setFc({ state: 'shown', result: f.shown })
  }, [fcOpen, fcBack, fc.state, timeframe, hasData])

  // Replay: a pill with the outcome at the last bar of each settled forecast (from the store; `fc` is empty after ←).
  // Hovering a pill shows its notice text again.
  const fcDone = useStore((s) => (IS_MOBILE ? undefined : replayOf(s)?.fcDone))
  useEffect(() => {
    if (!api || !fcDone?.length) return
    const bars = new Map(data.map((c) => [c.time, c]))
    const shown = fcDone.filter((o) => o.tf === timeframe && bars.has(o.time)).sort((a, b) => a.time - b.time)
    const pills = new ForecastPills(shown.map((o) => ({ time: o.time, high: bars.get(o.time)!.high, grade: gradeOf(o) })))
    api.candles.attachPrimitive(pills)
    // The pill sits just above its candle's high: the mouse on that candle, up to PILL_STEP per pill above the high.
    const onMove = (p: MouseEventParams<Time>) => {
      const here = p.point ? shown.filter((x) => x.time === p.time) : []
      const high = here.length ? api.candles.priceToCoordinate(bars.get(here[0].time)!.high) : null
      // Pills on one candle stack upwards.
      const on = p.point && high !== null && p.point.y <= high && p.point.y >= high - PILL_STEP * here.length - 8
      setPillTip(on ? { x: p.point!.x, y: p.point!.y, parts: here.map(outcomeText) } : null)
    }
    api.chart.subscribeCrosshairMove(onMove)
    return () => {
      api.chart.unsubscribeCrosshairMove(onMove)
      setPillTip(null)
      api.candles.detachPrimitive(pills)
    }
  }, [api, fcDone, data, timeframe])

  // Draws a computed forecast the way the forecast settings say; a settings change only redraws.
  useEffect(() => {
    const r = fc.result
    if (!api || !r) return
    const { chart } = api
    const view = forecastView
    // Everything starts at the last close so the projection visibly continues the chart.
    const start = { time: ts(r.baseTime) }
    const series: ISeriesApi<SeriesType>[] = []
    const band = (lo: number, hi: number, fill: string, autoscale = true) => {
      const s = chart.addCustomSeries(
        new BandSeries(),
        { fill, priceLineVisible: false, lastValueVisible: false, ...(!autoscale && { autoscaleInfoProvider: () => null }) },
        0
      )
      s.setData([
        { ...start, lower: r.base, upper: r.base },
        ...r.steps.map((v, i) => ({ time: ts(r.times[i]), lower: v[lo], upper: v[hi] }))
      ])
      series.push(s)
    }
    const line = (points: { time: number; value: number }[], color: string, lineWidth: 1 | 2, lineStyle: LineStyle) => {
      const s = chart.addSeries(
        LineSeries,
        { color, lineWidth, lineStyle, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false },
        0
      )
      s.setData(points.map((p) => ({ time: ts(p.time), value: p.value })))
      series.push(s)
    }
    // The bands overlap, so the fan gets denser towards the median. The outer 90 % band may run off the
    // chart rather than squeeze the candles.
    if (view.band90) band(Q.p05, Q.p95, 'rgba(255, 213, 79, 0.07)', false)
    if (view.band80) band(Q.p10, Q.p90, 'rgba(255, 213, 79, 0.10)')
    if (view.band50) band(Q.p25, Q.p75, 'rgba(255, 213, 79, 0.16)')
    const medians = r.steps.map((v) => v[Q.median])
    if (view.style === 'candles') {
      // Forecast candles in amber, hollow when rising, so they never pass for real ones.
      const s = chart.addSeries(
        CandlestickSeries,
        {
          upColor: 'rgba(255, 213, 79, 0.08)',
          downColor: 'rgba(255, 213, 79, 0.45)',
          borderUpColor: FORECAST,
          borderDownColor: FORECAST,
          wickUpColor: FORECAST,
          wickDownColor: FORECAST,
          priceLineVisible: false,
          lastValueVisible: false
        },
        0
      )
      s.setData(forecastCandles(r.base, medians, r.upperWicks, r.lowerWicks).map((c, i) => ({ time: ts(r.times[i]), ...c })))
      series.push(s)
    } else {
      const path = [{ time: r.baseTime, value: r.base }, ...medians.map((value, i) => ({ time: r.times[i], value }))]
      line(path, FORECAST, 2, LineStyle.Dashed)
    }
    if (r.backtestPath) line(r.backtestPath, '#b0bec5aa', 1, LineStyle.Dotted)
    return () => series.forEach((s) => chart.removeSeries(s))
  }, [api, fc.result, forecastView])

  // Price target, entry and stop of the TradingAgents analysis as labelled lines on the price axis.
  const levels = replayOn ? [] : agentLevelList(agentLevels)
  useEffect(() => {
    if (!api || !agentLevels || replayOn) return
    // Lines only: their tags and titles are drawn rounded by PriceTags.
    const lines = levels.flatMap(([price, color, , lineStyle]) =>
      price === null ? [] : [api.candles.createPriceLine({ price, color, lineStyle, lineWidth: 1, axisLabelVisible: false })]
    )
    // Keep the levels in view: the price scale also spans them, not only the candles.
    const prices = levels.flatMap(([p]) => (p === null ? [] : [p]))
    api.candles.applyOptions({
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const r = original()
        if (!r?.priceRange) return r
        const { minValue, maxValue } = r.priceRange
        return { ...r, priceRange: { minValue: Math.min(minValue, ...prices), maxValue: Math.max(maxValue, ...prices) } }
      }
    })
    return () => {
      lines.forEach((l) => api.candles.removePriceLine(l))
      api.candles.applyOptions({ autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => original() })
    }
  }, [api, agentLevels, replayOn])

  // US stocks outside the regular session: the pre-/after-market price, or with those candles shown the regular close.
  // Orange (sunrise) and indigo (moon) as the watchlist icons, long dashes: the forecast line is yellow and short-dashed.
  // In replay the live quote, its alarms and the analysis levels belong to the future.
  const session = replayOn ? null : sessionLine(quote, extended)
  useEffect(() => {
    if (!api || !session) return
    const close = session.kind === 'close'
    // Line only: its tag and title are drawn rounded by PriceTags, like the last price.
    const line = api.candles.createPriceLine({
      price: session.price,
      color: SESSION_TAG[session.kind].color,
      lineStyle: close ? LineStyle.Dotted : LineStyle.LargeDashed,
      lineWidth: 1,
      axisLabelVisible: false
    })
    return () => api.candles.removePriceLine(line)
    // Primitives, so the 15 s quote refresh does not rebuild an unchanged line.
  }, [api, session?.price, session?.kind])

  // Armed price alarms of this symbol as dashed lines (set on the phone). Line alarms show along their line instead
  // (DrawingOverlay), with a tag where the line is now.
  const alarmPrices = useStore((s) => (replayOn ? '' : s.alarms.filter((a) => a.symbol === symbol && !a.line && isArmed(a)).map((a) => a.price).join(',')))
  const listKey = useStore(drawingsKey)
  const lineAlarmList = useStore((s) => s.alarms)
  const drawingLists = useStore((s) => s.drawings)
  const quoteTime = useQuotes((s) => s.quotes[symbol]?.time)
  // Only a horizontal line's value is fixed, so only it keeps a tag on the price axis; a sloped line shows its clock
  // on the line itself (DrawingOverlay).
  const lineTags = replayOn ? [] : lineAlarmList.flatMap((a) => {
    if (a.line?.key !== listKey || !isArmed(a) || drawingOf(a, drawingLists)?.type !== 'hline') return []
    const price = lineNow(a, drawingLists, alarmClock(quoteTime))
    return price === null ? [] : [{ price, color: ALARM, ink: THEME.bg, label: '⏰' }]
  })
  useEffect(() => {
    if (!api || !alarmPrices) return
    const lines = alarmPrices.split(',').map((p) =>
      api.candles.createPriceLine({ price: Number(p), color: ALARM, lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false })
    )
    return () => lines.forEach((l) => api.candles.removePriceLine(l))
  }, [api, alarmPrices])

  // Value box for the forecast step under the crosshair.
  useEffect(() => {
    const result = fc.result
    if (!api || !result || !forecastView.hover) return
    const onMove = (p: MouseEventParams<Time>) => {
      const index = p.time === undefined ? -1 : result.times.indexOf(p.time as number)
      setFcHover(index >= 0 && p.point ? { x: p.point.x, y: p.point.y, index } : null)
    }
    api.chart.subscribeCrosshairMove(onMove)
    return () => {
      api.chart.unsubscribeCrosshairMove(onMove)
      setFcHover(null)
    }
  }, [api, fc.result, forecastView.hover])

  /** Starts the replay at `time` with the live load's source, currency and zone; not over stored or missing candles. */
  const startAt = (time: number) => {
    if (!dataRef.current.length || status) return
    // The front is the last bar the replay shows. A start before the loaded bars has none yet: time 0 lets the first
    // revealed bar set it, and orders stay blocked till then (orderBlock).
    const last = finished(dataRef.current, time, timeframe, timezoneRef.current).at(-1)
    const front = last ? { time: barEnd(last.time, timeframe, timezoneRef.current), close: last.close } : { time: 0, close: NaN }
    useStore.getState().startReplay(time, { provider: older.current.provider, currency, timeZone: timezoneRef.current }, front)
  }
  // Picking the start: the candle under the mouse stands out and what the replay hides first is dimmed.
  const [pickTime, setPickTime] = useState<number | null>(null)
  const [, redraw] = useState(0)
  useEffect(() => {
    if (!api || !replayPick) return
    const onMove = (p: MouseEventParams<Time>) => {
      const end = p.time === undefined || !p.point ? Infinity : barEnd(p.time as number, timeframe, timezoneRef.current)
      // Only a candle a click would start at.
      setPickTime(end <= Math.min(Date.now() / 1000, presentEdge(Date.now() / 1000, timeframe, isCrypto(symbol))) ? (p.time as number) : null)
    }
    // Scrolling or zooming moves the candle under a still mouse.
    const onRange = () => redraw((n) => n + 1)
    api.chart.subscribeCrosshairMove(onMove)
    api.chart.timeScale().subscribeVisibleLogicalRangeChange(onRange)
    return () => {
      api.chart.unsubscribeCrosshairMove(onMove)
      api.chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange)
      setPickTime(null)
    }
  }, [api, replayPick, timeframe, symbol])
  const pickX = api && replayPick && pickTime !== null ? api.chart.timeScale().timeToCoordinate(pickTime as Time) : null
  // Picking the start: a click on a finished candle starts there; the chart stays movable.
  useEffect(() => {
    if (!api || !replayPick) return
    const onClick = (p: MouseEventParams<Time>) => {
      if (p.time === undefined) return
      const end = barEnd(p.time as number, timeframe, timezoneRef.current)
      if (end > Date.now() / 1000) notice(t('Die laufende Kerze ist kein Startpunkt'))
      else if (end > presentEdge(Date.now() / 1000, timeframe, isCrypto(symbol))) notice(t('So nah an der Gegenwart ist noch kein Replay möglich'))
      else startAt(end)
    }
    api.chart.subscribeClick(onClick)
    return () => api.chart.unsubscribeClick(onClick)
  }, [api, replayPick, timeframe, symbol, status, currency])
  // A tab switch remounts the chart: picking ends with it.
  useEffect(() => () => useStore.getState().setReplayPick(false), [])

  // Declared last on purpose: React runs effect cleanups in declaration order, so the chart is removed after its series.
  useEffect(() => {
    const chart = createChart(containerRef.current!, {
      autoSize: true,
      layout: {
        background: { color: THEME.bg },
        textColor: THEME.text,
        fontSize: 11,
        // Allowed by the library's licence: About links to tradingview.com and shows the NOTICE text.
        attributionLogo: false,
        panes: { separatorColor: LINE, separatorHoverColor: THEME.brandFrom + '55' }
      },
      grid: { vertLines: { color: THEME.grid }, horzLines: { color: THEME.grid } },
      // Crosshair in the icon's indigo; its axis labels are drawn rounded by PriceTags.
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: THEME.brandFrom + '99', labelVisible: false },
        horzLine: { color: THEME.brandFrom + '99', labelVisible: false }
      },
      rightPriceScale: { borderColor: LINE },
      // 0.3 px per bar (default 0.5): about 1,100 bars on a phone, 4,000 on a wide window.
      timeScale: { borderColor: LINE, rightOffset: 10, minBarSpacing: 0.3, tickMarkFormatter: tickMark },
      localization: { locale: locale() }
    })
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      wickUpColor: UP,
      wickDownColor: DOWN,
      borderVisible: false,
      // KandleOS draws its own, rounded last-price tag (src/mobile/PriceTag.tsx).
      lastValueVisible: false
    })
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.25 } })
    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      lastValueVisible: false,
      priceLineVisible: false
    })
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
    setApi({ chart, candles, volume })
    return () => chart.remove()
  }, [])

  // In full screen the candles start below the buttons and the legend, which would otherwise hide the newest highs.
  useEffect(() => {
    const box = containerRef.current
    const leg = legendRef.current
    if (!api || !box || !leg) return
    const margins = (top: number) => api.candles.priceScale().applyOptions({ scaleMargins: { top, bottom: 0.25 } })
    if (!full) return margins(0.08)
    const fit = () => {
      const gap = leg.getBoundingClientRect().bottom - box.getBoundingClientRect().top + 8
      // The price pane is the top one; RSI, MACD … below it make it shorter than the chart.
      const h = api.chart.panes()[0]?.getHeight() || box.clientHeight
      margins(h ? Math.min(0.4, Math.max(0.08, gap / h)) : 0.08)
    }
    // After the chart's own layout, which sets the panes' heights. Turning the phone and a legend that wraps onto
    // more lines change the gap.
    const id = requestAnimationFrame(fit)
    const watch = new ResizeObserver(fit)
    watch.observe(box)
    watch.observe(leg)
    return () => {
      cancelAnimationFrame(id)
      watch.disconnect()
    }
    // indicatorSeries: a new or removed lower pane changes the price pane's height.
  }, [api, full, indicatorSeries])

  // Buttons, card and currency sign sit beside the price axis, whose width is only known after the chart's first
  // layout and changes with the prices; the time scale's width changes with it, so that redraws them.
  const [, setAxisWidth] = useState(0)
  useEffect(() => {
    if (!api) return
    const ts = api.chart.timeScale()
    const sync = () => {
      const w = api.chart.priceScale('right').width()
      setAxisWidth(w)
      // The phone's full-screen buttons (MobileApp, outside the chart) keep left of the axis.
      if (IS_MOBILE) document.documentElement.style.setProperty('--axis-w', `${w}px`)
    }
    ts.subscribeSizeChange(sync)
    return () => ts.unsubscribeSizeChange(sync)
  }, [api])

  const fcLabel =
    fc.state === 'shown'
      ? t('Prognose aus')
      : fc.state === 'loading'
        ? fc.pct !== undefined && fc.pct < 100
          ? t('Lade Modell {pct} %', { pct: fc.pct })
          : t('Rechne …')
        : t('KI-Prognose')
  const fcDetail =
    data.length && data.length < FORECAST_MIN_BARS
      ? t('Zu wenige Kerzen für eine Prognose: {n} von mindestens {min}. Eine kürzere Kerzengröße wählen.', {
          n: data.length,
          min: FORECAST_MIN_BARS
        })
      : t(
          'Statistische Prognose der nächsten {n} Kerzen mit Chronos-2, lokal berechnet: Median (gestrichelt) mit Fächer aus 50/80/90 %-Bereichen, Werte beim Überfahren, dazu ein Rückblick auf die Treffsicherheit. Keine Anlageberatung.',
          { n: forecastSteps(timeframe, data.length, maxSteps) }
        ) + (fc.state === 'idle' ? ' ' + t('Beim ersten Mal wird das Modell geladen (ca. 480 MB).') : '')
  const settingsMenu = fcMenu && (
    <ForecastSettings
      symbol={symbol}
      onSetup={() => setAgentsSetup(true)}
      onClose={() => setFcMenu(false)}
      onOpenAnalysis={() => {
        if (replayOn) return notice(t('Im Replay nicht verfügbar'))
        setQualityOpen(false)
        setAgentsOpen(true)
      }}
    />
  )
  const summary = fc.result && (
    <ForecastSummary
      result={fc.result}
      intraday={TF_SECONDS[timeframe] < 86400}
      showCheck={forecastRun.backtestRuns > 0}
      symbol={symbol}
      timeframe={timeframe}
      onDetails={() => {
        if (replayOn) return notice(t('Im Replay nicht verfügbar'))
        setAgentsOpen(false)
        setQualityOpen(true)
      }}
      onOpenAnalysis={() => {
        if (replayOn) return notice(t('Im Replay nicht verfügbar'))
        setQualityOpen(false)
        setAgentsOpen(true)
      }}
    />
  )
  return (
    <div ref={rootRef} className="absolute inset-0 flex flex-col">
      {/* A second finger is zooming, not choosing: only the first one clears the selection. */}
      <div className="relative min-h-0 flex-1" onPointerDown={(e) => e.isPrimary && select(null)}>
        {/* isolate: keeps the chart canvases' z-indexes from stacking above the drawing overlay */}
        {/* The analysis panel takes the right edge; the chart narrows so its price axis (with the target line) stays visible. */}
        <div ref={containerRef} className={`absolute inset-0 isolate ${replayPick ? 'cursor-crosshair' : ''}`} style={{ right: sideOpen ? AGENTS_WIDTH : 0 }} />
        {api && pickX !== null && (
          // Start candle (accent band) and the bars the replay hides at first (dimmed), over the plot area only.
          // No z-index: above the candles, below the legend and the drawings that follow it.
          <div className="pointer-events-none absolute left-0 top-0" style={{ width: api.chart.timeScale().width(), bottom: api.chart.timeScale().height() }}>
            <div className="absolute inset-y-0 bg-accent/20" style={{ left: pickX - api.chart.timeScale().options().barSpacing / 2, width: api.chart.timeScale().options().barSpacing }} />
            <div className="absolute inset-y-0 right-0 border-l border-accent bg-bg/70" style={{ left: Math.max(0, pickX + api.chart.timeScale().options().barSpacing / 2) }} />
          </div>
        )}
        {api && currency && (
          // In the empty corner below the price axis (the chart library has no axis title; tick labels fill the axis itself).
          <span
            className="absolute bottom-0 z-10 flex items-center justify-center text-[11px] font-medium text-slate-300"
            style={{
              right: sideOpen ? AGENTS_WIDTH : 0,
              width: api.chart.priceScale('right').width(),
              height: api.chart.timeScale().height()
            }}
            data-hint={t('Währung der Kurse')}
          >
            {MINOR_UNITS[currency] ?? currency}
          </span>
        )}
        {api && indicators.patterns.on && (
          <PatternLayer chart={api.chart} series={api.candles} data={data} symbol={symbol} timeframe={timeframe} timeZone={exchangeZone} extended={extended} lastRunning={lastRunning} />
        )}
        {api && eventsOn && <EventLayer chart={api.chart} series={api.candles} data={data} symbol={symbol} timeframe={timeframe} timeZone={exchangeZone} currency={currency} until={until} />}
        {api && <DrawingOverlay chart={api.chart} series={api.candles} data={data} timeZone={exchangeZone} replayTime={until} />}
        {api && data.length > 0 && (
          <PriceTags
            chart={api.chart}
            series={api.candles}
            right={sideOpen ? AGENTS_WIDTH : 0}
            crossColor={THEME.brandFrom}
            tags={[
              { price: data[data.length - 1].close, color: data[data.length - 1].close >= data[data.length - 1].open ? UP : DOWN },
              ...(session ? [{ price: session.price, ...SESSION_TAG[session.kind], label: t(SESSION_TITLE[session.kind]) }] : []),
              ...(alarmPrices ? alarmPrices.split(',').map((p) => ({ price: Number(p), color: ALARM, ink: THEME.bg, label: '⏰' })) : []),
              ...lineTags,
              ...levels.flatMap(([price, color, label]) => (price === null ? [] : [{ price, color, label }])),
              ...valueTags
            ]}
          />
        )}
        {api && fc.state === 'loading' && data.length > 0 && (
          <ForecastLoader
            chart={api.chart}
            series={api.candles}
            time={data[data.length - 1].time}
            price={data[data.length - 1].close}
            // Average high-low of the last 20 candles; a flat chart falls back to 0.2 % of the price.
            range={data.slice(-20).reduce((s, c) => s + c.high - c.low, 0) / Math.min(20, data.length) || data[data.length - 1].close * 0.002}
            count={forecastSteps(timeframe, data.length, maxSteps)}
            right={(sideOpen ? AGENTS_WIDTH : 0) + api.chart.priceScale('right').width()}
            bottom={api.chart.timeScale().height()}
          />
        )}
        {api && <IndicatorLegend chart={api.chart} groups={legend} fmt={(v) => api.candles.priceFormatter().format(v)} main={false} />}
        <div
          ref={legendRef}
          className="chart-legend pointer-events-none absolute left-3 top-2 text-xs text-muted"
          // Wraps before the buttons at the top right (about 200 px wide, plus the 320 px summary card) instead of running under them.
          style={{ right: (sideOpen ? AGENTS_WIDTH : 0) + (api?.chart.priceScale('right').width() ?? 60) + (IS_MOBILE ? 12 : fc.result ? 547 : 215) }}
        >
          {/* One flex row, centred: the chips differ in content (icons, dots), so baseline alignment would stagger them.
              The phone shows symbol, price and market state in its header instead. */}
          <div className="flex flex-wrap items-center gap-2">
            {!IS_MOBILE && (
              <>
                <span>
                  <span className="font-semibold text-white">{symbol}</span> · {tfLabel(timeframe)}
                </span>
                {/* In replay the live quote and market state belong to the chart's future; hidden but keeping
                    their room, so the replay chip after them does not jump on start. Status as quiet text after the
                    price, a thin line, then Replay: the only button in this line. */}
                <span
                  // Frozen at its width when replay starts: the hidden live quote keeps updating and must not push the
                  // chip around. Left out of a chart picture (snap-gone), where the empty room would only be a gap.
                  ref={(el) => {
                    if (!el) return
                    if (!replayOn) return void ((el.style.width = ''), (el.style.flexWrap = ''), (el.style.overflow = ''))
                    if (!el.style.width) (el.style.width = `${el.getBoundingClientRect().width}px`), (el.style.flexWrap = 'nowrap'), (el.style.overflow = 'hidden')
                  }}
                  className={`inline-flex flex-wrap items-center gap-2 ${replayOn ? 'snap-gone invisible' : ''}`}
                >
                  <QuoteChip quote={quote} currency={currency} />
                  <MarketBadge symbol={symbol} timeZone={exchangeZone} ext={quote?.ext?.phase} sep={!!quote} />
                </span>
                {/* Line and chip wrap together, so a narrow chart never leaves the line alone at a row's end. */}
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden className="h-3.5 w-px bg-line" />
                  <ReplayChip />
                </span>
              </>
            )}
            {fc.state === 'error' && <span className="text-down">{fc.error}</span>}
          </div>
          {api && <IndicatorLegend chart={api.chart} groups={legend} fmt={(v) => api.candles.priceFormatter().format(v)} main />}
        </div>
        {/* The forecast is the app's headline feature: a large button at the top right, beside the price axis,
            with its display settings right next to it and the summary card to its left. */}
        {/* On the phone the card sits at the bottom of the chart and opens upwards: beside or under the button it
            would cover the symbol, price and market lines. */}
        {IS_MOBILE && summary && (
          <div
            className="absolute left-2 z-30 flex justify-end"
            style={{ bottom: (api?.chart.timeScale().height() ?? 28) + 8, right: (api?.chart.priceScale('right').width() ?? 60) + 8 }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {summary}
          </div>
        )}
        {!IS_MOBILE && (
        <div
          className="absolute top-2 z-30 flex items-start gap-2"
          style={{ right: (sideOpen ? AGENTS_WIDTH : 0) + (api?.chart.priceScale('right').width() ?? 60) + 12 }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {summary}
          <div className="snap-hide relative flex">
            <button
              onClick={toggleForecast}
              aria-label={fcLabel}
              disabled={fc.state === 'loading' || data.length < FORECAST_MIN_BARS}
              data-hint={fcLabel}
              data-hint-detail={fcDetail}
              aria-description={fcDetail}
              className={`inline-flex items-center gap-1.5 rounded-l-lg px-3 py-1.5 text-sm font-semibold transition disabled:opacity-40 ${
                fc.state === 'shown'
                  ? 'bg-panel/90 text-slate-200 ring-1 ring-accent/60 backdrop-blur hover:bg-line'
                  : 'bg-brand text-white shadow-glow enabled:hover:brightness-110'
              } ${fc.state === 'loading' ? 'animate-pulse disabled:cursor-wait disabled:opacity-90' : 'disabled:cursor-not-allowed'} ${pcOff && fc.state !== 'shown' ? 'opacity-40 grayscale' : ''}`}
            >
              {fc.state === 'shown' ? <X size={15} /> : <Sparkles size={15} className="text-amber-200" />}
              {fcLabel}
            </button>
            <button
              onClick={() => setFcMenu((o) => !o)}
              aria-expanded={fcMenu}
              aria-haspopup="dialog"
              data-hint={t('Prognose-Anzeige einstellen')}
              data-hint-detail={t('Prognose-Anzeige: Linie oder Kerzen, Bereiche, Rückblick – und die umfassende Analyse mit TradingAgents')}
              aria-description={t('Prognose-Anzeige: Linie oder Kerzen, Bereiche, Rückblick – und die umfassende Analyse mit TradingAgents')}
              aria-label={t('Prognose-Anzeige einstellen')}
              className={`rounded-r-lg border-l border-white/20 px-2 transition ${
                fc.state === 'shown'
                  ? 'bg-panel/90 text-slate-200 ring-1 ring-accent/60 backdrop-blur hover:bg-line'
                  : 'bg-brand text-white shadow-glow hover:brightness-110'
              }`}
            >
              <SlidersHorizontal size={15} />
            </button>
            {settingsMenu}
          </div>
        </div>
        )}
        {/* The phone shows the forecast button in its header (src/mobile/MobileHeader.tsx), not over the chart. */}
        {IS_MOBILE &&
          kiSlot &&
          createPortal(
            <MobileKiButton
              state={fc.state}
              pct={fc.pct}
              disabled={data.length < FORECAST_MIN_BARS}
              pcOff={pcOff}
              onToggle={() => void toggleForecast()}
              onSettings={() => setFcMenu(true)}
              settings={settingsMenu}
            />,
            kiSlot
          )}
        {fc.result && fcHover && !pillTip && (
          // Static wrapper: the tip still places itself against the chart box.
          <div className="snap-hide">
          <ForecastTip
            result={fc.result}
            index={fcHover.index}
            x={fcHover.x}
            y={fcHover.y}
            width={containerRef.current?.clientWidth ?? 0}
            height={containerRef.current?.clientHeight ?? 0}
            intraday={TF_SECONDS[timeframe] < 86400}
            candles={forecastView.style === 'candles'}
          />
          </div>
        )}
        {pillTip && (
          <div
            className="snap-hide pointer-events-none absolute z-30 w-max max-w-xs whitespace-pre-line rounded-lg border border-line bg-panel/95 px-3 py-2 text-xs text-white shadow-xl shadow-black/40"
            style={{ left: Math.max(4, Math.min(pillTip.x + 12, (containerRef.current?.clientWidth ?? 0) - 330)), top: Math.max(4, pillTip.y - 52) }}
          >
            <PartLines parts={pillTip.parts} />
          </div>
        )}
        {!IS_MOBILE && (replayOn || replayPick) && (
          // With its settings menu open above the notice (z-[65], App), which would cover the menu.
          <div className="snap-hide absolute left-1/2 z-30 w-max -translate-x-1/2 has-[[role=menu]]:z-[66]" style={{ bottom: (api?.chart.timeScale().height() ?? 28) + 8 }}>
            <ReplayBar
              mode={replayOn ? 'on' : 'pick'}
              playing={playing}
              speed={speed}
              ahead={ahead}
              last={data.at(-1)?.time}
              onPlay={() => setPlaying((p) => !p)}
              onNext={() => stepRef.current?.forward()}
              onSpeed={setSpeed}
              onStartAt={startAt}
              onExit={() => (replayOn ? useStore.getState().endReplay() : useStore.getState().setReplayPick(false))}
              onHelp={() => setHelp((h) => !h)}
            />
          </div>
        )}
        {help && <ShortcutHelp onClose={() => setHelp(false)} />}
        {status && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted">
            {/* A new symbol or candle size loading into the empty chart. */}
            {!data.length && status === t('Lade {symbol} …', { symbol }) && <BrandLoader />}
            {/* Over candles (the phone's stored copy) the message needs a background to stay readable. */}
            {data.length ? <span className="rounded-md border border-line bg-panel/90 px-2 py-1 text-xs backdrop-blur">{status}</span> : status}
          </div>
        )}
        {olderHint && !status && (
          <div className="snap-hide pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 rounded-md border border-line bg-panel/80 px-2 py-1 text-xs text-muted backdrop-blur">
            {t(OLDER_HINT[olderHint])}
          </div>
        )}
        <AgentsPanel
          open={agentsOpen && !replayOn}
          setupOpen={agentsSetup}
          symbol={symbol}
          price={quote?.price ?? data[data.length - 1]?.close}
          onClose={() => setAgentsOpen(false)}
          onSetup={() => setAgentsSetup(true)}
          onLevels={setAgentLevels}
        />
        <ForecastQuality
          open={qualityOpen && !replayOn}
          symbol={symbol}
          timeframe={timeframe}
          result={fc.result ?? null}
          onClose={() => setQualityOpen(false)}
        />
      </div>
      {agentsSetup && <AgentsSetup onClose={() => setAgentsSetup(false)} />}
      {/* mobile-ranges: hidden in the phone's full screen (mobile.css). */}
      <div className="mobile-ranges relative flex h-8 shrink-0 items-center border-t border-line bg-panel px-2">
        {/* The picture's footer (lib/chartSnap.ts fills in the text): over the bar, only while a picture is taken; it's cut like the picture when the side panel is open. */}
        <div className="snap-show absolute inset-y-0 left-0 z-10 items-center gap-2 bg-panel px-3 text-xs text-muted" style={{ right: sideOpen ? AGENTS_WIDTH : 0 }}>
          <span data-snap="name" className="min-w-0 truncate text-sm font-semibold text-slate-100" />
          <span data-snap="detail" className="shrink-0" />
          <span className="ml-auto shrink-0">
            <Logo small />
          </span>
        </div>
        <div className="flex gap-0.5 overflow-x-auto" role="group" aria-label={t('Zeitraum')}>
          {RANGES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRange(r.id)}
              data-hint={t('{title} ({tf}-Kerzen)', { title: t(r.title), tf: tfLabel(r.tf) })}
              aria-description={t('{title} ({tf}-Kerzen)', { title: t(r.title), tf: tfLabel(r.tf) })}
              aria-pressed={range === r.id}
              className={`rounded-md px-2 py-0.5 text-xs ${range === r.id ? 'bg-brand text-white shadow-glow' : 'text-muted hover:bg-line hover:text-white'}`}
            >
              {t(r.label)}
            </button>
          ))}
        </div>
        <button
          onClick={toggleExtendedHours}
          disabled={!extendable}
          aria-pressed={extendedHours}
          aria-label={t('Vor-/Nachbörse')}
          data-hint={t('Vor-/Nachbörse')}
          data-hint-detail={extDetail}
          aria-description={extDetail}
          className={`ml-auto flex items-center gap-1 rounded-md px-2 py-0.5 text-xs disabled:opacity-40 ${
            extended ? 'bg-brand text-white shadow-glow' : 'text-muted enabled:hover:bg-line enabled:hover:text-white'
          }`}
        >
          <Sunrise size={IS_MOBILE ? 14 : 12} />
          <Moon size={IS_MOBILE ? 13 : 11} />
          {!IS_MOBILE && t('Vor-/Nachbörse')}
        </button>
        {!IS_MOBILE && (
          <SnapButton
            symbol={symbol}
            timeframe={timeframe}
            replayBar={replayOn ? data.at(-1)?.time : undefined}
            chart={api?.chart ?? null}
            // The chart and the bar below it; the analysis panel at the right edge is not part of the picture.
            area={() => {
              const r = rootRef.current?.getBoundingClientRect()
              return r ? new DOMRect(r.x, r.y, r.width - (sideOpen ? AGENTS_WIDTH : 0), r.height) : null
            }}
          />
        )}
        {!IS_MOBILE && <FullscreenButton />}
      </div>
    </div>
  )
}
