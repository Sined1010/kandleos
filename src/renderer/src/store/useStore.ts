import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { fileStorage } from './fileStorage'
import { isCrypto, TF_SECONDS, type Candle, type Quote, type StockSource, type Timeframe } from '../../../shared/types'
import { ledger, type EntryCtx, type PracticeLine } from '../../../shared/practice'
import {
  atFront, closeOutLines, exitTrade, fillTrade, immediate, moneyAfterDeletes, movesFilledEntry, openEndsNotBefore, orderBlock, placeOrder, practiceMoney, reconcile, reveal,
  resetPlan, settleDeleted, steppedBack,
  type Front, type Sizing
} from '../lib/practice'
import { drawingsKey, reloadDrawings, withoutAlarmEnds, type SavedChart } from '../lib/charts'
import { rangeById, type RangeId } from '../lib/ranges'
import { moveSymbolTo, type WatchSort } from '../lib/watchlist'
import { LMSTUDIO_URL, OLLAMA_URL, type AnalystId, type ProviderId } from '../../../shared/agents'
import { t, type Lang } from '../../../shared/i18n'
import { alarmClock, checkAlarm, dropAlarmsOf, dropAlarmsOfTab, isArmed, mergeTriggered, newLineAlarm, nextRound, restartLine, seenFired, seenOnLoad, type Alarm, type NativeTrigger } from '../../../shared/alarms'
import { endAhead, lineMoved, lineParts } from '../../../shared/lineAlarm'
import { armBox, settlePairs } from '../../../shared/boxAlarm'
import type { BoxDrawing } from '../lib/positionBox'
import { cleanPositionPrefs, type PositionPrefs } from '../lib/fx'
import { lineNow } from '../lib/lineAlarms'
import { cleanLast, remember, type BarMode, type LastTools } from '../lib/toolGroups'
import { pushStep, recordStep, runStep, type Dir, type History } from '../lib/undo'
import { historyKey, replayOf, shownDrawings, withShown, type ReplayTab } from '../lib/replay'
import { addForecast, patchForecast, revealForecasts, settleAtEnd, type ForecastOutcome, type ReplayForecast } from '../lib/replayForecast'
import { cleanIndicators, emptySync, MAX_TABS, type SyncState } from '../../../shared/sync'
import { STORE_VERSION, storeShapeOk } from '../../../shared/storeShape'
import type { FeedStatus } from '../services/marketData'
import { DEFAULT_INDICATORS } from '../lib/indicatorDefaults'

export type Point = { time: number; price: number }
/**
 * `color` is the user's choice; missing means the tool's own colours. `alarmUntil`: end of the alarms on its lines
 * (seconds); missing = no end (shared/lineAlarm.ts).
 */
export type Drawing = { color?: string; alarmUntil?: number } & (
  | { id: string; type: 'trend' | 'fib'; p1: Point; p2: Point }
  | { id: string; type: 'hline'; price: number }
  | { id: string; type: 'vline'; time: number }
  // Tools added later store their clicks as a point list; the older shapes above keep their saved format.
  | {
      id: string
      type: 'ray' | 'rect' | 'channel' | 'elliott' | 'abc' | 'measure' | 'fibext' | 'fibfan' | 'fibtime' | 'triangle' | 'wxy' | 'wxyxz' | 'sine' | 'avwap'
      points: Point[]
    }
  | { id: string; type: 'text'; points: Point[]; text: string; size?: number }
  // Position box (lib/positionBox.ts): entry (time = left edge), target and stop (price only), right edge (time only).
  | { id: string; type: 'long' | 'short'; points: Point[] }
)
export type Tool = 'cursor' | Drawing['type']
export { drawingsKey, historyKey, replayOf, shownDrawings, type SavedChart }
export interface Folder {
  id: string
  name: string
  symbols: string[]
  collapsed: boolean
}

/** What a shown forecast draws; changing it redraws without recomputing. */
export interface ForecastView {
  /** Median as a dashed line, or as candles built from the close, high and low forecasts. */
  style: 'line' | 'candles'
  band50: boolean
  band80: boolean
  band90: boolean
  /** Value box for the forecast step under the mouse. */
  hover: boolean
}

/** How a forecast is computed; changing it recomputes a shown forecast. */
export interface ForecastRun {
  /** Longest forecast in candles; 'auto' allows Chronos-2's full 64 steps where the history allows. */
  horizon: 'auto' | 8 | 16 | 32
  /**
   * Number of earlier forecasts compared with what really happened (accuracy line and the latest one drawn
   * grey over the real bars); 0 switches the backtest off and saves computing it.
   */
  backtestRuns: 0 | 10 | 30
  /** Stretch or shrink the ranges so that in the backtests 80 % of the real closes lay in the 80 % range. */
  calibrate: boolean
  /** Recompute a shown forecast whenever a new candle begins. */
  autoUpdate: boolean
  /** Keep every shown forecast in the local archive and settle it against the real closes later. */
  archive: boolean
}

/** Choices for the analysis with TradingAgents; the API keys themselves live encrypted in the main process. */
export interface AgentsConfig {
  provider: ProviderId
  /** Chosen models per provider, so switching providers keeps each one's choice. */
  models: Partial<Record<ProviderId, { deep: string; quick: string }>>
  analysts: AnalystId[]
  debateRounds: number
  ollamaUrl: string
  /** LM Studio's local server (shared/agents.ts LMSTUDIO_URL by default). */
  lmstudioUrl: string
}

/** One chart tab; the active one is mirrored in the store's symbol, timeframe and range. */
export interface ChartTab {
  id: string
  symbol: string
  timeframe: Timeframe
  range: RangeId | null
  /** Saved chart this tab was loaded from or saved as; it counts only while the tab shows that chart's symbol. */
  chartId?: string
}
export { MAX_TABS }

export interface Indicators {
  sma: { on: boolean; period: number }
  ema: { on: boolean; period: number }
  bb: { on: boolean; period: number; mult: number }
  /** Bollinger bands (`mult`) inside the Keltner channel (`kcMult` × average true range). */
  squeeze: { on: boolean; period: number; mult: number; kcMult: number }
  ema3: { on: boolean; fast: number; mid: number; slow: number }
  vwap: { on: boolean }
  /** Volume profile of the visible bars in `rows` price levels. */
  vp: { on: boolean; rows: number }
  supertrend: { on: boolean; period: number; mult: number }
  rsi: { on: boolean; period: number }
  macd: { on: boolean; fast: number; slow: number; signal: number }
  stoch: { on: boolean; period: number; smoothK: number; smoothD: number }
  atr: { on: boolean; period: number }
  adx: { on: boolean; period: number }
  /** Candlestick patterns at the last finished bars (one switch for all, no parameters). */
  patterns: { on: boolean }
}

interface State extends PositionPrefs {
  /** Symbol, timeframe and range of the active tab; the rest of the app only ever reads these. */
  symbol: string
  timeframe: Timeframe
  tabs: ChartTab[]
  activeTab: string
  /** Opens a new tab with the current chart (up to MAX_TABS). */
  addTab: () => void
  closeTab: (id: string) => void
  selectTab: (id: string) => void
  folders: Folder[]
  /** Watchlist symbols kept above all folders, in the order they were pinned; synced like the folders. */
  pinned: string[]
  /** Pins a symbol, or unpins it when it is pinned. */
  togglePin: (symbol: string) => void
  /** The watchlist as a list of folders, or as folder tiles that open one at a time. */
  watchlistView: 'list' | 'folders'
  setWatchlistView: (view: 'list' | 'folders') => void
  /** Display order inside each folder; per device, not synced and never changes `folders`. */
  watchlistSort: WatchSort
  setWatchlistSort: (sort: WatchSort) => void
  /** Display names per symbol (automatic or set by the user); missing means "show the ticker". */
  names: Record<string, string>
  finnhubKey: string
  indicators: Indicators
  drawings: Record<string, Drawing[]>
  tool: Tool
  selectedId: string | null
  setSymbol: (symbol: string) => void
  setTimeframe: (tf: Timeframe) => void
  /** Active time-range preset (also picks its candle size); null after a manual timeframe choice. */
  range: RangeId | null
  setRange: (id: RangeId) => void
  /** Intraday stock charts include pre-market and after-hours candles. */
  extendedHours: boolean
  toggleExtendedHours: () => void
  forecastView: ForecastView
  setForecastView: (patch: Partial<ForecastView>) => void
  forecastRun: ForecastRun
  setForecastRun: (patch: Partial<ForecastRun>) => void
  agentsConfig: AgentsConfig
  setAgentsConfig: (patch: Partial<AgentsConfig>) => void
  /** Interface language; English unless chosen otherwise. */
  language: Lang
  setLanguage: (lang: Lang) => void
  /** An empty name removes it, so the automatic name is looked up again. */
  setName: (symbol: string, name: string) => void
  addFolder: (name: string) => string
  renameFolder: (id: string, name: string) => void
  removeFolder: (id: string) => void
  toggleFolder: (id: string) => void
  setAllCollapsed: (collapsed: boolean) => void
  addToFolder: (id: string, symbol: string) => void
  removeFromFolder: (id: string, symbol: string) => void
  /** Into folder `toId` in front of `before`, or at its end; also reorders within one folder. */
  moveSymbol: (symbol: string, fromId: string, toId: string, before?: string | null) => void
  setFinnhubKey: (key: string) => void
  /** Where stock prices come from; null until chosen in the first-start window (Yahoo is never on by default). */
  stockSource: StockSource | null
  /** With Alpaca: indices, commodities and other exchanges come from Yahoo (confirmed for private use). */
  yahooExtra: boolean
  setStockSource: (source: StockSource, yahooExtra?: boolean) => void
  /** Whether the disclaimer shown on first start has been confirmed. */
  disclaimerAccepted: boolean
  acceptDisclaimer: () => void
  /** The phone's one-time hint that a long press on the tab button lists all tabs. */
  tabHintSeen: boolean
  setTabHintSeen: () => void
  /** Events tab: which groups the list and the markers show. */
  eventFilters: { insider: boolean; filings: boolean; news: boolean; chain: boolean }
  setEventFilter: (group: 'insider' | 'filings' | 'news' | 'chain', on: boolean) => void
  /** BTC/ETH: daily exchange flows as bars in a pane under the chart, and the exchanges' holdings as a line there. */
  flowBars: boolean
  setFlowBars: (on: boolean) => void
  flowSupply: boolean
  setFlowSupply: (on: boolean) => void
  /** Events (insider markers, list, sources asked) are off until the user switches them on. */
  eventsOn: boolean
  setEventsOn: (on: boolean) => void
  /** Ids of the important events seen per symbol (shared/events.ts unseen). */
  eventsSeen: Record<string, string[]>
  markEventsSeen: (symbol: string, ids: string[]) => void
  /** Alarm firings seen on this device (shared/alarms.ts firedKey); not synced, each device ticks off its own. */
  alarmsSeen: string[]
  /** Opening the alarm list (AlarmList) marks every current firing seen. */
  markAlarmsSeen: () => void
  /** Ask GitHub once a day for a newer release; off unless the user turns it on. */
  updateCheck: boolean
  /** Newest release found by the last check (automatic or clicked), and when the automatic one last succeeded. */
  updateLatest: string | null
  updateCheckedAt: number
  setIndicator: <K extends keyof Indicators>(name: K, patch: Partial<Indicators[K]>) => void
  /** Replaces several indicators in one change (a setup's check box). */
  setIndicators: (patch: Partial<Indicators>) => void
  setTool: (tool: Tool) => void
  select: (id: string | null) => void
  addDrawing: (d: Drawing) => void
  updateDrawing: (d: Drawing) => void
  removeDrawing: (id: string) => void
  clearDrawings: () => void
  /** Undo steps per historyKey (lib/undo.ts, lib/replay.ts); memory only, not in partialize. */
  history: Record<string, History>
  /** Bar replay per tab id (lib/replay.ts); memory only, not in partialize nor synced. */
  replay: Record<string, ReplayTab>
  /** Waiting for the start: a click on a candle or a date (ChartArea). */
  replayPick: boolean
  setReplayPick: (on: boolean) => void
  /** The journal window (JournalModal); memory only, not in partialize. */
  journalOpen: boolean
  setJournalOpen: (on: boolean) => void
  /** Over a running replay of the tab its open trades are booked first. */
  startReplay: (time: number, src: Pick<ReplayTab, 'provider' | 'currency' | 'timeZone'>, front: Front) => void
  endReplay: () => void
  /**
   * A bar of tab `tab` revealed: the front moves on and its practice trades run through it (lib/practice.ts reveal),
   * as do its open AI forecasts; returns the forecasts settled by this bar.
   */
  revealBar: (tab: string, bar: Candle, tf: Timeframe) => ForecastOutcome[]
  /** Replay settings menu, "Bei Ergebnis anhalten" → KI-Prognose: playback stops when an AI forecast is settled. */
  replayHoldAi: boolean
  setReplayHoldAi: (on: boolean) => void
  /** Replay settings menu, "Bei Ergebnis anhalten" → Kerzenmuster: playback stops when a candlestick pattern result is settled. */
  replayHoldPatterns: boolean
  setReplayHoldPatterns: (on: boolean) => void
  /** Records a forecast shown at the front; settles it at once if its bars are all there. */
  addReplayForecast: (tab: string, f: ReplayForecast) => ForecastOutcome[]
  /** The replay reached the present: open forecasts of size `tf` settled on the bars they got (replayForecast settleAtEnd). */
  settleReplayAtEnd: (tab: string, tf: Timeframe) => ForecastOutcome[]
  updateReplayForecast: (tab: string, baseTime: number, patch: Partial<Pick<ReplayForecast, 'factor' | 'shown' | 'hidden'>>) => void
  /** All open forecasts of the tab hidden (they still count). */
  hideReplayForecasts: (tab: string) => void
  /** ← in tab `tab`: no trading until forward to the front again. */
  markReplayBack: (tab: string) => void
  /** The practice box `boxId` (already in the list, built complete) becomes an order; at the front's close it fills at once. */
  placePracticeOrder: (boxId: string, sizing: Sizing) => void
  /** Sells (buys back) `qty` of the open trade at the front's close; undefined = the whole rest. */
  closePracticeTrade: (boxId: string, qty?: number) => void
  /** Risk per trade of a waiting practice order (and of the next ones, posRiskPct). */
  setPracticeRisk: (boxId: string, riskPct: number) => void
  /** A new practice account; only while no trade of any tab is waiting or open. */
  resetPractice: (start: number, currency: string) => void
  /** 'empty': nothing to do; 'gone': the step no longer fits (changed elsewhere) and was dropped. */
  undoDrawing: () => 'done' | 'empty' | 'gone'
  redoDrawing: () => 'done' | 'empty' | 'gone'
  charts: SavedChart[]
  /** Saves the active chart; with overwriteId replaces that saved chart (same id). Links the active tab. Returns the id. */
  saveChart: (name: string, overwriteId?: string) => string
  /** 'here' replaces the active tab's chart, 'new' opens a tab (the caller checked MAX_TABS). Links the tab. */
  loadChart: (id: string, where: 'here' | 'new') => void
  renameChart: (id: string, name: string) => void
  /** Removes it; tabs linked to it lose the link, their drawings stay. */
  deleteChart: (id: string) => void
  /** Price alarms (shared/alarms.ts); for now set and checked on the phone. */
  alarms: Alarm[]
  /** PC ↔ phone sync bookkeeping (shared/sync.ts, services/sync.ts). */
  sync: SyncState
  /** Phone: check alarms every 15 s with a permanent notification instead of every 15 min. */
  instantAlarms: boolean
  /** Drawing magnet (lib/magnet.ts): points near a bar's open/high/low/close snap onto it. Per device. */
  magnet: boolean
  /** PC drawing bar shows tool names (lib/toolGroups.ts). Per device. */
  toolbarWide: boolean
  /** PC drawing bar opens over the chart on hover (with toolbarWide off). Per device, not synced. */
  toolbarAuto: boolean
  /** Last used tool per drawing-bar group, shown on the group's button. Per device. */
  toolLast: LastTools
  /** Sets both bar flags at once, so never both are on (lib/toolGroups.ts barMode). */
  setToolbarMode: (mode: BarMode) => void
  /** The box's position card folded to its header row. Per device. */
  posCompact: boolean
  setMagnet: (on: boolean) => void
  addAlarm: (a: Alarm) => void
  removeAlarm: (id: string) => void
  /** Arms a triggered alarm again, counting only bars from now on. */
  /** `now`: seconds on the exchange's clock (alarmClock). */
  rearmAlarm: (id: string, now: number) => void
  /** Takes in what the Android background check found (shared/alarms.ts mergeTriggered). */
  applyNative: (list: NativeTrigger[]) => void
  /**
   * Alarm on one line of a drawing in the visible chart on or off (shared/lineAlarm.ts). `now` on the exchange's
   * clock, `current` the last price. 'at-price': the price is on the line; 'no-price': the line has no price.
   */
  toggleLineAlarm: (drawingId: string, part: string, now: number, current: number) => 'at-price' | 'no-price' | void
  /** A position box's target and stop armed (again) together, in the visible chart (shared/boxAlarm.ts armBox). */
  armBoxAlarms: (drawingId: string, now: number, current: number | undefined) => void
  /** End of the alarms on a drawing's lines (seconds); undefined = no end. */
  setAlarmUntil: (drawingId: string, until: number | undefined) => void
}

const chartTab = (symbol: string, timeframe: Timeframe, range: RangeId | null): ChartTab => ({
  id: crypto.randomUUID(),
  symbol,
  timeframe,
  range
})
const firstTab = chartTab('BTCUSDT', '1h', null)
/** Applies a chart change to the top-level fields and to the active tab. */
const syncTab = (s: State, patch: Partial<Omit<ChartTab, 'id'>>) => ({
  ...patch,
  tabs: s.tabs.map((t) => (t.id === s.activeTab ? { ...t, ...patch } : t))
})
const showTab = (t: ChartTab) => ({
  activeTab: t.id,
  symbol: t.symbol,
  timeframe: t.timeframe,
  range: t.range,
  selectedId: null,
  tool: 'cursor' as const
})
/** Books practice lines (services/practice.ts), set by App.tsx; until then nothing is booked and orders stay blocked. */
export type PracticeHooks = { book(lines: PracticeLine[]): void; lines(): PracticeLine[]; loaded(): boolean }
let hooks: PracticeHooks = { book: () => {}, lines: () => [], loaded: () => false }
export const setPracticeHooks = (h: PracticeHooks): void => void (hooks = h)
/** The chart's view at the front (ChartArea: patterns, forecast, trend); none until a chart registers. */
let entrySource: (() => Omit<EntryCtx, 'round'> | undefined) | null = null
export const setEntryContextSource = (fn: (() => Omit<EntryCtx, 'round'> | undefined) | null): void => void (entrySource = fn)
/** The entry context of a new order: the round is always there. */
const ctxNow = (r: ReplayTab): EntryCtx => ({ round: r.round, ...entrySource?.() })
/** Money for a fill, counting the lines this change is about to book; a deleted box's money is free at once. */
const moneyNow = (s: State, pending: PracticeLine[]) => moneyAfterDeletes([...hooks.lines(), ...pending], Object.values(s.replay), Date.now())
/**
 * One state change that may book practice lines: `fn` collects them in `out`, booked once the state is set. Every line
 * booked here is booked at a front (revealed bars book through revealBar), so each takes its `seen` from atFront.
 */
function booking(fn: (s: State, out: PracticeLine[]) => Partial<State>): void {
  const out: PracticeLine[] = []
  useStore.setState((s) => fn(s, out))
  if (out.length) hooks.book(out.map(atFront))
}
/** A drawing command: in replay the active tab's trades follow their boxes (reconcile); undo never takes a booking back. */
function drawingSet(update: (s: State) => Partial<State>): void {
  booking((s, out) => {
    const patch = update(s)
    const before = replayOf(s)
    const raw = before && patch.replay?.[s.activeTab]
    if (!raw) return patch
    // A filled box's entry never moves, whatever the path (drag, card, undo, redo): the whole change is refused.
    if (movesFilledEntry(before, raw.drawings)) return {}
    // An open trade's end never lies before the front (as when dragging): drawing and trade get the same end.
    const r = openEndsNotBefore(raw)
    const res = reconcile(r, () => moneyNow(s, out), Date.now(), () => ctxNow(r))
    if (r === raw && !res.lines.length && res.trades.length === r.trades.length && res.trades.every((t, i) => t === r.trades[i])) return patch
    out.push(...res.lines)
    return { ...patch, replay: { ...patch.replay, [s.activeTab]: { ...r, trades: res.trades } } }
  })
}
/** Tab `tab`'s replay ended: its entry and its practice undo stack go, its open trades' exits go to `out` (every way out). */
const replayEnded = (s: State, tab: string, out: PracticeLine[]) => {
  const r = s.replay[tab]
  if (!r) return { replay: s.replay, history: s.history }
  out.push(...closeOutLines(r, Date.now()))
  const { [tab]: _, ...replay } = s.replay
  const { [`${tab}:${r.symbol}:replay`]: _h, ...history } = s.history
  return { replay, history }
}
const fcStamp = () => ({ at: Date.now(), id: () => crypto.randomUUID() })
/** The open forecasts of these replay tabs dropped unrated (their bars no longer fit); settled ones (fcDone) stay. */
const dropForecasts = (replay: Record<string, ReplayTab>, tabs: string[], keep: (f: ReplayForecast, r: ReplayTab) => boolean = () => false): Partial<State> => {
  const hit = tabs.filter((id) => replay[id]?.forecasts?.some((f) => !keep(f, replay[id])))
  return hit.length ? { replay: { ...replay, ...Object.fromEntries(hit.map((id) => [id, { ...replay[id], forecasts: replay[id].forecasts!.filter((f) => keep(f, replay[id])) }])) } } : {}
}
/** Extended hours change only stock bars below one day (ChartArea extendable). */
const sameBars = (f: ReplayForecast, r: ReplayTab) => isCrypto(r.symbol) || TF_SECONDS[f.tf] >= 86400
/** The drawing lists with one drawing's passed alarm end removed (shared/lineAlarm.ts endAhead). */
const endsAhead = (drawings: Record<string, Drawing[]>, key: string, id: string, now: number) => {
  const list = drawings[key]
  const d = list?.find((x) => x.id === id)
  return d && endAhead(d, now) !== d ? { ...drawings, [key]: list.map((x) => (x === d ? endAhead(x, now) : x)) } : drawings
}
const isBox = (d: Drawing | undefined): d is BoxDrawing => d?.type === 'long' || d?.type === 'short'
const BOX_PAIR = ['target', 'stop']
/** A line alarm after its drawing changed: it starts watching anew (shared/alarms.ts restartLine). */
function restartAlarm(a: Alarm, d: Drawing, drawings: Record<string, Drawing[]>, price: number | undefined, now: number): Alarm {
  // A box's target and stop keep their fixed direction and look at the entry anew.
  if (a.box && isBox(d)) return isArmed(a) ? armBox(a, d, price, now) : a
  const at = lineNow(a, drawings, now)
  return at === null ? a : restartLine(a, now, price ?? at, at)
}
/** A drawing action's result with its undo step added (lib/undo.ts); alarms compare by id (restarts are new objects). */
function recorded(s: State, patch: Partial<State>): Partial<State> {
  const key = historyKey(s)
  const before = shownDrawings(s) ?? []
  const kept = patch.alarms && new Set(patch.alarms.map((a) => a.id))
  const dropped = kept ? s.alarms.filter((a) => a.line?.key === drawingsKey(s) && !kept.has(a.id)) : []
  const step = recordStep(before, shownDrawings({ ...s, ...patch }) ?? before, dropped)
  return step ? { ...patch, history: { ...s.history, [key]: pushStep(s.history[key], step) } } : patch
}
/** Undo or redo the visible chart's last drawing step; a step changed elsewhere since is dropped ('gone'). */
function stepDrawing(dir: Dir): 'done' | 'empty' | 'gone' {
  const s = useStore.getState()
  const key = historyKey(s)
  const practice = replayOf(s)
  const q = useQuotes.getState().quotes[s.symbol]
  const now = alarmClock(q?.time)
  const r = practice
    ? // Practice drawings carry no alarms: their steps run on the practice list alone.
      runStep({ drawings: { [key]: practice.drawings }, alarms: [], history: s.history }, key, dir, 0, () => null)
    : // Without a price an armed line alarm comes back off: its old side could fire at once (a box waits for its entry).
      runStep(s, key, dir, now, (a, d, drawings) =>
        q?.price === undefined && isArmed(a) && !(a.box && isBox(d)) ? null : restartAlarm(a, d, drawings, q?.price, now)
      )
  if (r.kind === 'gone') useStore.setState({ history: r.history })
  // A step that would move a filled practice box's entry no longer fits: dropped like a step changed elsewhere.
  if (r.kind === 'done' && practice && movesFilledEntry(practice, r.drawings[key] ?? [])) {
    const h = s.history[key]!
    useStore.setState({ history: { ...s.history, [key]: dir === 'undo' ? { ...h, undo: h.undo.slice(0, -1) } : { ...h, redo: h.redo.slice(0, -1) } } })
    return 'gone'
  }
  if (r.kind === 'done')
    drawingSet(() => ({
      ...(practice ? withShown(s, r.drawings[key]) : { drawings: r.drawings, alarms: r.alarms }),
      history: r.history,
      // A tool still in hand (half a drawing on the phone) keeps the selection off, so Delete cannot hit a hidden pick.
      selectedId: s.tool === 'cursor' ? r.selectedId : null
    }))
  return r.kind
}
/** Target and stop of a box armed (again) at `now`; the entry line and other alarms stay as they are. */
function armedBox(alarms: Alarm[], symbol: string, key: string, d: BoxDrawing, now: number, current: number | undefined): Alarm[] {
  const mine = (part: string) => (a: Alarm) => a.line?.key === key && a.line.drawing === d.id && a.line.part === part
  const rest = alarms.filter((a) => !BOX_PAIR.some((p) => mine(p)(a)))
  const pair = BOX_PAIR.map((part) => {
    const old = alarms.find(mine(part)) ?? { id: crypto.randomUUID(), symbol, op: 'above' as const, price: 0, createdAt: now, line: { key, drawing: d.id, part } }
    return armBox(old, d, current, now)
  })
  return [...rest, ...pair]
}
const folder = (name: string, symbols: string[]): Folder => ({ id: crypto.randomUUID(), name, symbols, collapsed: false })
const mapFolder = (s: State, id: string, fn: (f: Folder) => Folder) => ({
  folders: s.folders.map((f) => (f.id === id ? fn(f) : f))
})
const withSymbol = (f: Folder, symbol: string): Folder =>
  f.symbols.includes(symbol) ? f : { ...f, symbols: [...f.symbols, symbol] }
const withoutSymbol = (f: Folder, symbol: string): Folder => ({ ...f, symbols: f.symbols.filter((x) => x !== symbol) })
/** A symbol that left the watchlist is no longer pinned (re-adding it later must not bring the pin back). */
const keepPins = (pinned: string[], folders: Folder[]) => ({ folders, pinned: pinned.filter((x) => folders.some((f) => f.symbols.includes(x))) })

const storage = fileStorage<unknown>(
  () => window.api.storeGet(),
  (text) => window.api.storeSet(text)
)
/** True in a session that saves nothing (the stored data could not be taken in). */
export const storeStopped = (): boolean => storage.isStopped()
/** After a sync closed tabs: their replays end like a closed tab's (open trades booked once). */
export const endReplaysOfGoneTabs = (): void =>
  booking((s, out) => {
    let next = { replay: s.replay, history: s.history }
    for (const id of Object.keys(s.replay)) if (!s.tabs.some((t) => t.id === id)) next = replayEnded({ ...s, ...next }, id, out)
    return next.replay === s.replay ? {} : next
  })

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      symbol: firstTab.symbol,
      timeframe: firstTab.timeframe,
      tabs: [firstTab],
      activeTab: firstTab.id,
      addTab: () =>
        set((s) => {
          if (s.tabs.length >= MAX_TABS) return {}
          const t = chartTab(s.symbol, s.timeframe, s.range)
          return { tabs: [...s.tabs, t], ...showTab(t) }
        }),
      closeTab: (id) =>
        booking((s, out) => {
          const i = s.tabs.findIndex((t) => t.id === id)
          if (s.tabs.length < 2 || i < 0) return {}
          const tabs = s.tabs.filter((t) => t.id !== id)
          // A closed tab's drawings can never be shown again, nor their line alarms fire.
          const drawings = Object.fromEntries(Object.entries(s.drawings).filter(([k]) => !k.startsWith(`${id}:`)))
          const alarms = dropAlarmsOfTab(s.alarms, id)
          const history = Object.fromEntries(Object.entries(s.history).filter(([k]) => !k.startsWith(`${id}:`)))
          const { replay } = replayEnded(s, id, out)
          // Closing the active tab shows its right neighbour, or the left one at the end.
          return id === s.activeTab
            ? { tabs, drawings, alarms, history, replay, ...showTab(tabs[Math.min(i, tabs.length - 1)]) }
            : { tabs, drawings, alarms, history, replay }
        }),
      selectTab: (id) =>
        set((s) => {
          const t = s.tabs.find((x) => x.id === id)
          return t && id !== s.activeTab ? showTab(t) : {}
        }),
      // Created on first start, when the language is still the default English.
      folders: [folder('Crypto', ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']), folder('Stocks', ['AAPL', 'NVDA', 'MSFT', 'TSLA'])],
      pinned: [],
      togglePin: (symbol) =>
        set((s) => ({ pinned: s.pinned.includes(symbol) ? s.pinned.filter((x) => x !== symbol) : [...s.pinned, symbol] })),
      watchlistView: 'list',
      setWatchlistView: (watchlistView) => set({ watchlistView }),
      watchlistSort: 'own',
      setWatchlistSort: (watchlistSort) => set({ watchlistSort }),
      names: {},
      stockSource: null,
      yahooExtra: false,
      setStockSource: (stockSource, yahooExtra = false) =>
        set({ stockSource, yahooExtra: stockSource === 'alpaca' && yahooExtra }),
      disclaimerAccepted: false,
      acceptDisclaimer: () => set({ disclaimerAccepted: true }),
      tabHintSeen: false,
      setTabHintSeen: () => set({ tabHintSeen: true }),
      eventFilters: { insider: true, filings: true, news: true, chain: true },
      flowBars: true,
      setFlowBars: (flowBars) => set({ flowBars }),
      flowSupply: false,
      setFlowSupply: (flowSupply) => set({ flowSupply }),
      setEventFilter: (group, on) => set((s) => ({ eventFilters: { ...s.eventFilters, [group]: on } })),
      // Off by default, also for files from before this field (merge keeps the default when it is missing).
      eventsOn: false,
      setEventsOn: (eventsOn) => set({ eventsOn }),
      eventsSeen: {},
      markEventsSeen: (symbol, ids) => set((s) => ({ eventsSeen: { ...s.eventsSeen, [symbol]: ids } })),
      alarmsSeen: [],
      markAlarmsSeen: () =>
        set((s) => {
          const next = seenFired(s.alarms)
          // Unchanged: the same state object, so nothing re-renders and nothing is written.
          return next.length === s.alarmsSeen.length && next.every((k, i) => k === s.alarmsSeen[i]) ? s : { alarmsSeen: next }
        }),
      updateCheck: false,
      updateLatest: null,
      updateCheckedAt: 0,
      finnhubKey: window.api.keyGet(),
      indicators: structuredClone(DEFAULT_INDICATORS),
      drawings: {},
      tool: 'cursor',
      selectedId: null,
      setSymbol: (symbol) =>
        booking((s, out) => ({
          ...syncTab(s, { symbol }),
          ...(symbol !== s.symbol && replayEnded(s, s.activeTab, out)),
          selectedId: null,
          tool: 'cursor' as const
        })),
      setTimeframe: (timeframe) =>
        set((s) => ({ ...syncTab(s, { timeframe, range: null }), ...(timeframe !== s.timeframe && dropForecasts(s.replay, [s.activeTab])) })),
      range: null,
      setRange: (range) =>
        set((s) => {
          const timeframe = rangeById(range).tf
          return { ...syncTab(s, { range, timeframe }), ...(timeframe !== s.timeframe && dropForecasts(s.replay, [s.activeTab])) }
        }),
      extendedHours: false,
      toggleExtendedHours: () => set((s) => ({ extendedHours: !s.extendedHours, ...dropForecasts(s.replay, Object.keys(s.replay), sameBars) })),
      forecastView: { style: 'candles', band50: true, band80: true, band90: true, hover: true },
      setForecastView: (patch) => set((s) => ({ forecastView: { ...s.forecastView, ...patch } })),
      forecastRun: { horizon: 'auto', backtestRuns: 30, calibrate: false, autoUpdate: false, archive: true },
      setForecastRun: (patch) => set((s) => ({ forecastRun: { ...s.forecastRun, ...patch } })),
      agentsConfig: {
        provider: 'anthropic',
        models: {},
        analysts: ['market', 'social', 'news', 'fundamentals'],
        debateRounds: 1,
        ollamaUrl: OLLAMA_URL,
        lmstudioUrl: LMSTUDIO_URL
      },
      setAgentsConfig: (patch) => set((s) => ({ agentsConfig: { ...s.agentsConfig, ...patch } })),
      language: 'en',
      setLanguage: (language) => set({ language }),
      setName: (symbol, name) =>
        set((s) => {
          const { [symbol]: _, ...rest } = s.names
          return { names: name ? { ...rest, [symbol]: name } : rest }
        }),
      addFolder: (name) => {
        const f = folder(name, [])
        set((s) => ({ folders: [...s.folders, f] }))
        return f.id
      },
      renameFolder: (id, name) => set((s) => mapFolder(s, id, (f) => ({ ...f, name }))),
      removeFolder: (id) => set((s) => keepPins(s.pinned, s.folders.filter((f) => f.id !== id))),
      toggleFolder: (id) => set((s) => mapFolder(s, id, (f) => ({ ...f, collapsed: !f.collapsed }))),
      setAllCollapsed: (collapsed) => set((s) => ({ folders: s.folders.map((f) => ({ ...f, collapsed })) })),
      addToFolder: (id, symbol) => set((s) => mapFolder(s, id, (f) => withSymbol({ ...f, collapsed: false }, symbol))),
      removeFromFolder: (id, symbol) => set((s) => keepPins(s.pinned, mapFolder(s, id, (f) => withoutSymbol(f, symbol)).folders)),
      moveSymbol: (symbol, fromId, toId, before) =>
        set((s) => ({ folders: moveSymbolTo(s.folders, symbol, fromId, toId, before) })),
      setFinnhubKey: (finnhubKey) => {
        set({ finnhubKey })
        void window.api.keySet(finnhubKey)
      },
      setIndicator: (name, patch) =>
        set((s) => ({ indicators: { ...s.indicators, [name]: { ...s.indicators[name], ...patch } } })),
      setIndicators: (patch) => set((s) => ({ indicators: { ...s.indicators, ...patch } })),
      setTool: (tool) => set((s) => ({ tool, selectedId: null, toolLast: remember(s.toolLast, tool) })),
      select: (selectedId) => set({ selectedId }),
      addDrawing: (d) => set((s) => recorded(s, withShown(s, [...(shownDrawings(s) ?? []), d]))),
      updateDrawing: (d) =>
        drawingSet((s) => {
          const key = drawingsKey(s)
          const old = (shownDrawings(s) ?? []).find((x) => x.id === d.id)
          const next = withShown(s, (shownDrawings(s) ?? []).map((x) => (x.id === d.id ? d : x)))
          // A practice patch (no `drawings`) never touches alarms.
          if (!('drawings' in next) || !old || !lineMoved(old, d) || !s.alarms.some((a) => a.line?.key === key && a.line.drawing === d.id))
            return recorded(s, next)
          const q = useQuotes.getState().quotes[s.symbol]
          const now = alarmClock(q?.time)
          // A line the edit took away (a ray turned to the left) takes its alarm with it.
          const alarms = s.alarms
            .filter((a) => a.line?.key !== key || a.line.drawing !== d.id || lineParts(d).includes(a.line.part))
            .map((a) => (a.line?.key !== key || a.line.drawing !== d.id ? a : restartAlarm(a, d, next.drawings, q?.price, now)))
          return recorded(s, { ...next, alarms })
        }),
      // In replay the real drawings keep their alarms: no `alarms` in the patch.
      removeDrawing: (id) =>
        drawingSet((s) =>
          recorded(s, {
            ...withShown(s, (shownDrawings(s) ?? []).filter((d) => d.id !== id)),
            ...(!replayOf(s) && { alarms: dropAlarmsOf(s.alarms, drawingsKey(s), [id]) }),
            selectedId: null
          })
        ),
      clearDrawings: () =>
        drawingSet((s) =>
          recorded(s, { ...withShown(s, []), ...(!replayOf(s) && { alarms: dropAlarmsOf(s.alarms, drawingsKey(s)) }), selectedId: null })
        ),
      history: {},
      replay: {},
      replayPick: false,
      setReplayPick: (on) => set(on ? { replayPick: true, tool: 'cursor', selectedId: null } : { replayPick: false }),
      journalOpen: false,
      setJournalOpen: (journalOpen) => set({ journalOpen }),
      startReplay: (time, src, front) =>
        booking((s, out) => {
          const ended = replayEnded(s, s.activeTab, out)
          // A stack left from an earlier replay of this symbol (orphaned by a sync) would only hold dead steps.
          const { [`${drawingsKey(s)}:replay`]: _, ...history } = ended.history
          const replay = { ...ended.replay, [s.activeTab]: { symbol: s.symbol, time, start: time, ...src, front, round: Date.now(), trades: [], drawings: [] } }
          return { replay, history, replayPick: false, selectedId: null, tool: 'cursor' as const }
        }),
      endReplay: () =>
        booking((s, out) =>
          s.replay[s.activeTab] ? { ...replayEnded(s, s.activeTab, out), selectedId: null, tool: 'cursor' as const } : {}
        ),
      revealBar: (tab, bar, tf) => {
        const s = get()
        const r = s.replay[tab]
        // Other tabs' deleted boxes count as booked (their money is free), as in moneyNow.
        const others = Object.entries(s.replay).flatMap(([k, x]) => (k === tab ? [] : [settleDeleted(x, Date.now())]))
        const booked = [...hooks.lines(), ...others.flatMap((o) => o.lines)]
        const res = r && reveal(r, bar, tf, (pending, mine) => practiceMoney([...booked, ...pending], [...others.flatMap((o) => o.trades), ...mine]), Date.now())
        if (!res) return []
        const fc = revealForecasts(res.tab, bar, tf, fcStamp())
        set({ replay: { ...s.replay, [tab]: fc.tab } })
        if (res.lines.length) hooks.book(res.lines)
        // A booking of its own: a bad forecast line must not take the trade lines with it.
        if (fc.lines.length) hooks.book(fc.lines)
        return fc.done
      },
      replayHoldAi: true,
      setReplayHoldAi: (replayHoldAi) => set({ replayHoldAi }),
      replayHoldPatterns: false,
      setReplayHoldPatterns: (replayHoldPatterns) => set({ replayHoldPatterns }),
      addReplayForecast: (tab, f) => {
        const s = get()
        const r = s.replay[tab]
        if (!r || !hooks.loaded()) return []
        const fc = addForecast(r, f, fcStamp())
        set({ replay: { ...s.replay, [tab]: fc.tab } })
        if (fc.lines.length) hooks.book(fc.lines)
        return fc.done
      },
      settleReplayAtEnd: (tab, tf) => {
        const s = get()
        const r = s.replay[tab]
        if (!r || !hooks.loaded()) return []
        const fc = settleAtEnd(r, tf, fcStamp())
        if (fc.tab === r) return []
        set({ replay: { ...s.replay, [tab]: fc.tab } })
        if (fc.lines.length) hooks.book(fc.lines)
        return fc.done
      },
      updateReplayForecast: (tab, baseTime, patch) =>
        set((s) => {
          const r = s.replay[tab]
          const forecasts = patchForecast(r?.forecasts, baseTime, patch)
          return r && forecasts !== r.forecasts ? { replay: { ...s.replay, [tab]: { ...r, forecasts } } } : {}
        }),
      hideReplayForecasts: (tab) =>
        set((s) => {
          const r = s.replay[tab]
          return r?.forecasts?.some((f) => !f.hidden)
            ? { replay: { ...s.replay, [tab]: { ...r, forecasts: r.forecasts.map((f) => ({ ...f, hidden: true })) } } }
            : {}
        }),
      markReplayBack: (tab) =>
        set((s) => (s.replay[tab] && !s.replay[tab].back ? { replay: { ...s.replay, [tab]: { ...s.replay[tab], back: true } } } : {})),
      placePracticeOrder: (boxId, sizing) =>
        booking((s, out) => {
          const r = replayOf(s)
          const box = r?.drawings.find((d) => d.id === boxId)
          if (!r || !isBox(box) || r.trades.some((t) => t.id === boxId)) return {}
          const { currency } = ledger(hooks.lines())
          // The caller checked this too; the store never books against an unloaded file or without an account size.
          if (orderBlock(r, hooks.loaded(), { kind: (s.posAccount ?? 0) > 0 ? 'ready' : 'off' }, currency, sizing.currency)) return {}
          // First order ever (or none since the file began): the account starts from the position calculator.
          if (currency === null) out.push({ v: 1, at: Date.now(), reset: { id: crypto.randomUUID(), start: s.posAccount!, currency: sizing.currency } })
          let t = placeOrder(box, s.symbol, s.timeframe, r.front, sizing, ctxNow(r))
          if (immediate(t)) {
            const res = fillTrade(t, t.lastClose, r.front.time, moneyNow(s, out), Date.now())
            t = res.trade
            out.push(...res.lines)
          }
          return { replay: { ...s.replay, [s.activeTab]: { ...r, trades: [...r.trades, t] } } }
        }),
      closePracticeTrade: (boxId, qty) =>
        booking((s, out) => {
          const r = replayOf(s)
          const t = r?.trades.find((x) => x.id === boxId)
          if (!r || !t || steppedBack(r)) return {}
          const res = exitTrade(t, qty ?? Infinity, r.front.close, r.front.time, 'manual', Date.now())
          out.push(...res.lines)
          return { replay: { ...s.replay, [s.activeTab]: { ...r, trades: r.trades.map((x) => (x.id === boxId ? res.trade : x)) } } }
        }),
      setPracticeRisk: (boxId, riskPct) =>
        set((s) => {
          const r = replayOf(s)
          const live = r?.trades.find((x) => x.id === boxId && x.state === 'waiting')
          if (!r || !live || steppedBack(r)) return {}
          const trades = r.trades.map((x) => (x === live ? { ...x, sizing: { ...x.sizing, riskPct } } : x))
          return { posRiskPct: riskPct, replay: { ...s.replay, [s.activeTab]: { ...r, trades } } }
        }),
      // Deleted boxes waiting for their booking are booked first (into the old account), then the account starts anew.
      resetPractice: (start, currency) =>
        booking((s, out) => {
          const plan = hooks.loaded() && resetPlan(s.replay, Date.now())
          if (!plan) return {}
          out.push(...plan.lines, { v: 1, at: Date.now(), reset: { id: crypto.randomUUID(), start, currency } })
          return plan.replay === s.replay ? {} : { replay: plan.replay }
        }),
      undoDrawing: () => stepDrawing('undo'),
      redoDrawing: () => stepDrawing('redo'),
      toggleLineAlarm: (drawingId, part, now, current) => {
        const s = get()
        // Practice drawings carry no alarms.
        if (replayOf(s)) return
        const key = drawingsKey(s)
        const mine = s.alarms.find((a) => a.line?.key === key && a.line.drawing === drawingId && a.line.part === part)
        if (mine) return void set({ alarms: s.alarms.filter((a) => a !== mine) })
        // The line runs on in the bars of the timeframe it is armed on (lineAlarm.ts).
        const line = { key, drawing: drawingId, part, tf: s.timeframe }
        const d = s.drawings[key]?.find((x) => x.id === drawingId)
        if (isBox(d) && BOX_PAIR.includes(part)) {
          const a = armBox({ id: crypto.randomUUID(), symbol: s.symbol, op: 'above', price: 0, createdAt: now, line }, d, current, now)
          return void set({ alarms: [...s.alarms, a], drawings: endsAhead(s.drawings, key, drawingId, now) })
        }
        const at = lineNow({ id: '', symbol: s.symbol, op: 'above', price: 0, createdAt: now, line }, s.drawings, now)
        if (at === null) return 'no-price'
        const a = newLineAlarm(s.symbol, line, at, current, now)
        if (a === 'at-price') return a
        // An end that has passed would let the new alarm run out at once.
        set({ alarms: [...s.alarms, a], drawings: endsAhead(s.drawings, key, drawingId, now) })
      },
      armBoxAlarms: (drawingId, now, current) =>
        set((s) => {
          if (replayOf(s)) return {}
          const key = drawingsKey(s)
          const d = s.drawings[key]?.find((x) => x.id === drawingId)
          if (!isBox(d)) return {}
          return { alarms: armedBox(s.alarms, s.symbol, key, d, now, current), drawings: endsAhead(s.drawings, key, drawingId, now) }
        }),
      setAlarmUntil: (drawingId, until) =>
        drawingSet((s) =>
          recorded(
            s,
            withShown(
              s,
              (shownDrawings(s) ?? []).map((x) => {
                if (x.id !== drawingId) return x
                const { alarmUntil: _, ...rest } = x
                return (until === undefined ? rest : { ...rest, alarmUntil: until }) as Drawing
              })
            )
          )
        ),
      charts: [],
      alarms: [],
      sync: emptySync(),
      instantAlarms: false,
      magnet: true,
      toolbarWide: false,
      toolbarAuto: false,
      toolLast: {},
      setToolbarMode: (mode) => set({ toolbarWide: mode === 'open', toolbarAuto: mode === 'auto' }),
      posCompact: false,
      posAccount: null,
      posCurrency: null,
      posRiskPct: 1,
      posFee: 0,
      posSpread: 0,
      posFractional: false,
      fxRates: {},
      fxManual: {},
      setMagnet: (magnet) => set({ magnet }),
      saveChart: (name, overwriteId) => {
        const id = overwriteId ?? crypto.randomUUID()
        set((s) => {
          // Copies, so drawing on afterwards never changes what was saved.
          const c: SavedChart = {
            id,
            name: name.trim(),
            symbol: s.symbol,
            timeframe: s.timeframe,
            drawings: withoutAlarmEnds(structuredClone(s.drawings[drawingsKey(s)] ?? [])),
            indicators: structuredClone(s.indicators),
            savedAt: Date.now()
          }
          const exists = s.charts.some((x) => x.id === id)
          return {
            charts: exists ? s.charts.map((x) => (x.id === id ? c : x)) : [...s.charts, c],
            tabs: s.tabs.map((t) => (t.id === s.activeTab ? { ...t, chartId: id } : t))
          }
        })
        return id
      },
      loadChart: (id, where) =>
        booking((s, out) => {
          const c = s.charts.find((x) => x.id === id)
          if (!c) return {}
          // Saved charts carry no alarms: no alarm end on the copies.
          const drawings = withoutAlarmEnds(structuredClone(c.drawings))
          if (where === 'new') {
            if (s.tabs.length >= MAX_TABS) return {}
            const t = { ...chartTab(c.symbol, c.timeframe, null), chartId: id }
            return {
              tabs: [...s.tabs, t],
              drawings: { ...s.drawings, [drawingsKey({ activeTab: t.id, symbol: c.symbol })]: drawings },
              ...showTab(t)
            }
          }
          const tabs = s.tabs.map((t) =>
            t.id === s.activeTab ? { ...t, symbol: c.symbol, timeframe: c.timeframe, range: null, chartId: id } : t
          )
          const key = drawingsKey({ activeTab: s.activeTab, symbol: c.symbol })
          // Drawings unchanged since saving keep their alarms (loading the chart open again); replaced ones lose theirs.
          const loaded = reloadDrawings(c.drawings, s.drawings[key] ?? [])
          const ended = replayEnded(s, s.activeTab, out)
          const { [key]: _, ...history } = ended.history
          return {
            replay: ended.replay,
            history,
            tabs,
            symbol: c.symbol,
            timeframe: c.timeframe,
            range: null,
            drawings: { ...s.drawings, [key]: loaded.drawings },
            alarms: dropAlarmsOf(s.alarms, key, loaded.replaced),
            selectedId: null,
            tool: 'cursor' as const
          }
        }),
      renameChart: (id, name) =>
        set((s) => ({ charts: s.charts.map((c) => (c.id === id && name.trim() ? { ...c, name: name.trim() } : c)) })),
      deleteChart: (id) =>
        set((s) => ({
          charts: s.charts.filter((c) => c.id !== id),
          tabs: s.tabs.map((t) => (t.chartId === id ? { ...t, chartId: undefined } : t))
        })),
      addAlarm: (a) => set((s) => ({ alarms: [...s.alarms, a] })),
      removeAlarm: (id) => set((s) => ({ alarms: s.alarms.filter((a) => a.id !== id) })),
      rearmAlarm: (id, now) =>
        set((s) => {
          const a = s.alarms.find((x) => x.id === id)
          // A box's target or stop comes back with its partner: the pair decides a trade together.
          const d = a?.box && a.line ? s.drawings[a.line.key]?.find((x) => x.id === a.line!.drawing) : undefined
          if (a?.line && isBox(d)) {
            const price = useQuotes.getState().quotes[a.symbol]?.price
            return { alarms: armedBox(s.alarms, a.symbol, a.line.key, d, now, price), drawings: endsAhead(s.drawings, a.line.key, d.id, now) }
          }
          return {
            // A run-out line alarm armed again: its passed end goes, so it watches again (a new end can be dragged).
            drawings: ((line) => (line ? endsAhead(s.drawings, line.key, line.drawing, now) : s.drawings))(a?.line),
            alarms: s.alarms.map((x) => {
              if (x.id !== id) return x
              const { triggeredAt: _t, triggeredPrice: _p, expiredAt: _e, cancelledAt: _x, ...armed } = x
              // createdAt goes along with the sync (checkedUntil does not), so the other device starts there too.
              const round = nextRound(x, now)
              const again = { ...armed, createdAt: round, checkedUntil: round }
              if (!x.line) return again
              // A line has moved on since: the direction follows from where the price is against the line now.
              const at = lineNow(again, s.drawings, now)
              const price = useQuotes.getState().quotes[x.symbol]?.price
              return at === null || price === undefined ? again : restartLine(again, round, price, at)
            })
          }
        }),
      applyNative: (list) => set((s) => ({ alarms: settlePairs(mergeTriggered(s.alarms, list)) }))
    }),
    {
      name: 'kandleos',
      // v6: alarms; v7: sync bookkeeping (both filled in by merge, nothing to convert); v8: candles as the forecast view.
      version: STORE_VERSION,
      // v1 had a flat watchlist; keep the user's symbols by splitting them into two folders.
      migrate: (persisted, version) => {
        // Written by a newer KandleOS (one installed again over it): saving it back as this version would drop its new fields.
        if (version > STORE_VERSION) throw new Error('newer-store')
        const p = persisted as Record<string, unknown>
        if (version < 2 && Array.isArray(p.watchlist)) {
          const list = p.watchlist as string[]
          p.folders = [folder('Krypto', list.filter(isCrypto)), folder('Aktien', list.filter((s) => !isCrypto(s)))]
          delete p.watchlist
        }
        // v2 kept the API key in this file; move it to the encrypted key file. It stays in the
        // returned state for this session, and partialize leaves it out of every future write.
        if (version < 3) {
          if (typeof p.finnhubKey === 'string' && p.finnhubKey) void window.api.keySet(p.finnhubKey)
          // An empty legacy key must not blank out one already in the key file.
          else delete p.finnhubKey
        }
        // v3 kept drawings per symbol, shared by all tabs; every existing tab gets its own copy.
        if (version < 4 && p.drawings) {
          if (!Array.isArray(p.tabs) || !p.tabs.length) {
            const { symbol = firstTab.symbol, timeframe = firstTab.timeframe, range = null } = p as Partial<State>
            p.tabs = [{ ...firstTab, symbol, timeframe, range }]
            p.activeTab = firstTab.id
          }
          const old = p.drawings as Record<string, Drawing[]>
          p.drawings = Object.fromEntries(
            (p.tabs as ChartTab[]).flatMap((t) => Object.entries(old).map(([sym, list]) => [`${t.id}:${sym}`, list]))
          )
        }
        // v4 offered 3, 5 or 10 backtests; those were too few to trust, so a backtest that was on becomes 30.
        if (version < 5) {
          const run = p.forecastRun as Partial<ForecastRun> | undefined
          if (run && [3, 5, 10].includes(run.backtestRuns as number)) run.backtestRuns = 30
        }
        // Candles became the default view in v8; the old default 'line' switches over once, a later choice stays.
        if (version < 8) {
          const view = p.forecastView as Partial<ForecastView> | undefined
          if (view?.style === 'line') view.style = 'candles'
        }
        return p as unknown as State
      },
      // Synchronous read lets the store hydrate before the first render (no flash of defaults).
      // Indicators added in later versions are missing from older files; fill them with their defaults.
      merge: (persisted, current) => {
        // A first start has no file. A field of the wrong kind would break the app at every start: refuse the file instead.
        if (!storeShapeOk(persisted ?? {}, STORE_VERSION)) throw new Error('store-shape')
        const p = (persisted ?? {}) as Partial<State>
        const { backtest, ...view } = (p.forecastView ?? {}) as Partial<ForecastView> & { backtest?: boolean }
        const s = {
          ...current,
          ...p,
          indicators: cleanIndicators(current.indicators, p.indicators),
          forecastView: { ...current.forecastView, ...view },
          // The backtest used to be a display switch of its own; switched off, it now means depth 0.
          forecastRun: { ...current.forecastRun, ...(backtest === false && { backtestRuns: 0 as const }), ...p.forecastRun },
          agentsConfig: { ...current.agentsConfig, ...p.agentsConfig },
          eventFilters: { ...current.eventFilters, ...p.eventFilters },
          // Files from before saved charts have none.
          charts: p.charts ?? [],
          alarms: Array.isArray(p.alarms) ? p.alarms.flatMap((a: unknown) => checkAlarm(a) ?? []) : [],
          pinned: Array.isArray(p.pinned) ? p.pinned.filter((x) => typeof x === 'string') : [],
          sync: { ...emptySync(), ...p.sync },
          toolLast: cleanLast(p.toolLast),
          ...cleanPositionPrefs(p)
        }
        // Files from before tabs hold a single chart; it becomes the first tab.
        const tabs = p.tabs?.length
          ? p.tabs.slice(0, MAX_TABS)
          : [{ ...firstTab, symbol: s.symbol, timeframe: s.timeframe, range: s.range }]
        return { ...s, alarmsSeen: seenOnLoad(p.alarmsSeen, s.alarms), tabs, ...showTab(tabs.find((t) => t.id === p.activeTab) ?? tabs[0]) }
      },
      storage,
      // A file the app cannot take in (merge or migration threw): keep it as it is instead of saving defaults over it.
      onRehydrateStorage: () => (_state, err) => {
        if (!err) return
        storage.stop()
        console.error('Store nicht lesbar:', err)
        const why = (err as Error).message
        if (why === 'newer-store')
          window.api.notify(t('Gespeicherte Daten stammen von einer neueren Version'), t('Bitte KandleOS aktualisieren. Änderungen werden in dieser Sitzung nicht gespeichert.'))
        else if (why === 'store-busy')
          window.api.notify(t('Gespeicherte Daten gesperrt'), t('Ein anderes Programm hält die Datei fest. Änderungen werden in dieser Sitzung nicht gespeichert; bitte KandleOS neu starten.'))
        else window.api.notify(t('Gespeicherte Daten waren beschädigt'), t('Änderungen werden in dieser Sitzung nicht gespeichert.'))
      },
      partialize: ({
        symbol,
        timeframe,
        tabs,
        activeTab,
        range,
        extendedHours,
        forecastView,
        forecastRun,
        agentsConfig,
        language,
        folders,
        pinned,
        watchlistView,
        watchlistSort,
        names,
        indicators,
        drawings,
        charts,
        alarms,
        instantAlarms,
        magnet,
        toolbarWide,
        toolbarAuto,
        toolLast,
        posCompact,
        posAccount,
        posCurrency,
        posRiskPct,
        posFee,
        posSpread,
        posFractional,
        fxRates,
        fxManual,
        sync,
        stockSource,
        yahooExtra,
        disclaimerAccepted,
        tabHintSeen,
        eventFilters,
        flowBars,
        flowSupply,
        eventsOn,
        eventsSeen,
        alarmsSeen,
        replayHoldAi,
        replayHoldPatterns,
        updateCheck,
        updateLatest,
        updateCheckedAt
      }) => ({
        updateCheck,
        updateLatest,
        updateCheckedAt,
        stockSource,
        yahooExtra,
        language,
        agentsConfig,
        range,
        extendedHours,
        forecastView,
        forecastRun,
        disclaimerAccepted,
        tabHintSeen,
        eventFilters,
        flowBars,
        flowSupply,
        eventsOn,
        eventsSeen,
        alarmsSeen,
        replayHoldAi,
        replayHoldPatterns,
        names,
        symbol,
        timeframe,
        tabs,
        activeTab,
        folders,
        pinned,
        watchlistView,
        watchlistSort,
        indicators,
        drawings,
        charts,
        alarms,
        instantAlarms,
        magnet,
        toolbarWide,
        toolbarAuto,
        toolLast,
        posCompact,
        posAccount,
        posCurrency,
        posRiskPct,
        posFee,
        posSpread,
        posFractional,
        fxRates,
        fxManual,
        sync
      })
    }
  )
)

/** Live quotes change several times per second, so they live outside the persisted store. */
/** stockError: why the stock source (Alpaca) sent no prices on the last poll, else null. */
export const useQuotes = create<{ quotes: Record<string, Quote>; feed: FeedStatus; stockError: string | null }>(() => ({
  quotes: {},
  feed: { state: 'off' },
  stockError: null
}))
export const setStockError = (stockError: string | null): void => useQuotes.setState({ stockError })
export const setFeedStatus = (feed: FeedStatus): void => useQuotes.setState({ feed })
// Finnhub ticks name no exchange; keep the time zone an earlier Yahoo quote reported.
export const setQuote = (symbol: string, q: Quote): void =>
  useQuotes.setState((s) => ({
    quotes: { ...s.quotes, [symbol]: { ...q, timezone: q.timezone ?? s.quotes[symbol]?.timezone } }
  }))
