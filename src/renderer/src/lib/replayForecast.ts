// AI forecasts during bar replay: remembered per replay tab, fed the revealed bars and settled after n bars with
// the archive's rule (settleEntry), so a practice round shows how well the forecast did. Pure functions.
import { settleEntry, type ArchiveEntry } from '../../../shared/archive.ts'
import { probabilityAbove, scaleBands, trend } from '../../../shared/forecast.ts'
import { locale, msg, t } from '../../../shared/i18n.ts'
import type { TextPart } from '../../../mobile/Notice'
import type { PracticeLine } from '../../../shared/practice.ts'
import type { Candle, Timeframe } from '../../../shared/types.ts'
import type { ForecastResult } from '../components/ForecastInfo'
import type { ReplayTab } from './replay.ts'

/** An open replay forecast of one tab (memory only). bars: revealed after baseTime, unique times, ascending, at most n. */
export type ReplayForecast = {
  baseTime: number; base: number; tf: Timeframe
  /** Raw model quantiles (21 per step); n = steps.length. */
  steps: number[][]
  /** Calibration factor, null = none (yet). */
  factor: number | null
  /** What the chart drew, to show the band again. */
  shown: ForecastResult
  /** Switched off by the user: still counts, band not restored. */
  hidden: boolean
  bars: Candle[]
}
/**
 * time: start of the n-th bar after the base (where the pill sits); tf: candle size it was made for (pill only there);
 * planned: the forecast's own length when the replay reached the present before it (n bars rated, memory only).
 * up: chance of a higher close at the forecast's end as shown (what the summary card said); missing on old lines.
 */
export type ForecastOutcome = {
  baseTime: number; time: number; tf: Timeframe; n: number; dir: boolean; err: number; naive: number; in80: number; planned?: number
  up?: number
}
type Stamp = { at: number; id: () => string }
type Step = { tab: ReplayTab; lines: PracticeLine[]; done: ForecastOutcome[] }

export function putForecast(list: ReplayForecast[] | undefined, f: ReplayForecast): ReplayForecast[] {
  return [...(list ?? []).filter((x) => x.baseTime !== f.baseTime), f].sort((a, b) => a.baseTime - b.baseTime)
}

export function patchForecast(
  list: ReplayForecast[] | undefined, baseTime: number, patch: Partial<Pick<ReplayForecast, 'factor' | 'shown' | 'hidden'>>
): ReplayForecast[] | undefined {
  if (!list?.some((f) => f.baseTime === baseTime)) return list
  return list.map((f) => (f.baseTime === baseTime ? { ...f, ...patch } : f))
}

/** Settles every forecast with all its bars; those settleForecast cannot rate leave without an outcome. */
export function takeReady(list: ReplayForecast[], zone: string | undefined): { open: ReplayForecast[]; done: ForecastOutcome[] } {
  const open: ReplayForecast[] = []
  const done: ForecastOutcome[] = []
  for (const f of list) {
    if (f.bars.length < f.steps.length) open.push(f)
    else {
      const o = settleForecast(f, zone)
      if (o) done.push(o)
    }
  }
  return { open, done }
}

export function feedForecasts(
  list: ReplayForecast[] | undefined, bar: Candle, tf: Timeframe, zone: string | undefined
): { open: ReplayForecast[]; done: ForecastOutcome[] } {
  // Another candle size (any path that changes it) drops the forecast unrated: its bars no longer match its steps.
  const fed = (list ?? []).filter((f) => f.tf === tf).map((f) =>
    bar.time <= f.baseTime || f.bars.length >= f.steps.length || f.bars.some((b) => b.time === bar.time) ? f : { ...f, bars: [...f.bars, bar] }
  )
  return takeReady(fed, zone)
}

// Unchanged lists keep their reference: the chart's store queries must not see every revealed bar as a change.
const settled = (tab: ReplayTab, open: ReplayForecast[], done: ForecastOutcome[], tf: Timeframe, stamp: Stamp): Step => {
  const old = tab.forecasts ?? []
  const same = open.length === old.length && open.every((f, i) => f === old[i])
  return {
    tab: { ...tab, forecasts: same ? tab.forecasts : open, fcDone: done.length ? [...(tab.fcDone ?? []), ...done] : tab.fcDone },
    lines: done.map((o) => outcomeLine(o, { id: stamp.id(), symbol: tab.symbol, tf, round: tab.round, seen: tab.front.time, at: stamp.at })),
    done
  }
}

/** The forecast half of a revealed bar (the store only calls this): `tab` is the tab after reveal(). */
export function revealForecasts(tab: ReplayTab, bar: Candle, tf: Timeframe, stamp: Stamp): Step {
  if (!tab.forecasts?.length) return { tab, lines: [], done: [] }
  const { open, done } = feedForecasts(tab.forecasts, bar, tf, tab.timeZone)
  return settled(tab, open, done, tf, stamp)
}

/** Same for a forecast recorded at the front: put, settle what is complete, lines with seen = tab.front.time. */
export function addForecast(tab: ReplayTab, f: ReplayForecast, stamp: Stamp): Step {
  // A cancelled check never delivers; a restored band must not show "running" forever.
  const kept = { ...f, shown: { ...f.shown, check: f.shown.check === 'pending' ? null : f.shown.check } }
  const { open, done } = takeReady(putForecast(tab.forecasts, kept), tab.timeZone)
  return settled(tab, open, done, f.tf, stamp)
}

/**
 * The replay reached the present: no bar comes any more, so open forecasts of this candle size are settled on the bars
 * they got (n = those bars). Only here, not on "end replay", which would let a running forecast be cut at a good moment.
 */
export function settleAtEnd(tab: ReplayTab, tf: Timeframe, stamp: Stamp): Step {
  if (!tab.forecasts?.some((f) => f.tf === tf && f.bars.length)) return { tab, lines: [], done: [] }
  const open: ReplayForecast[] = []
  const done: ForecastOutcome[] = []
  for (const f of tab.forecasts) {
    if (f.tf !== tf || !f.bars.length) {
      open.push(f)
      continue
    }
    const o = settleForecast({ ...f, steps: f.steps.slice(0, f.bars.length) }, tab.timeZone)
    // Clear or not is what the whole forecast said, not its cut-off step.
    if (o) done.push({ ...o, planned: f.steps.length, up: chanceOf(f) })
  }
  return settled(tab, open, done, tf, stamp)
}

export function settleForecast(f: ReplayForecast, zone: string | undefined): ForecastOutcome | null {
  const n = f.steps.length
  if (f.bars.length < n) return null
  const bars = f.bars.slice(0, n)
  if (bars.some((b) => !(b.close > 0))) return null
  const e: ArchiveEntry = {
    // Bar times, not calendar slots: a holiday in the replay must not make the forecast wait.
    times: bars.map((b) => b.time), timeZone: zone ?? 'UTC', steps: f.steps, factor: f.factor, base: f.base, baseTime: f.baseTime,
    timeframe: f.tf,
    // Not read by settleEntry.
    id: '', symbol: '', provider: 'binance', extended: false, createdAt: 0, auto: false, appVersion: ''
  }
  const s = settleEntry(e, bars, Infinity)
  if (typeof s === 'string') return null
  const o = { baseTime: f.baseTime, time: bars[n - 1].time, tf: f.tf, n, dir: s.dir, err: s.err, naive: s.naive, in80: s.hits.shown.in80, up: s.up }
  // What parsePracticeLine would reject is not settled: memory and the journal file must not drift apart.
  const ok = (v: number): boolean => Number.isFinite(v) && v >= 0
  return ok(o.err) && ok(o.naive) && ok(o.in80) && o.in80 <= 1 && ok(o.up) && o.up <= 1 ? o : null
}

/** Chance of a higher close at the last step, scaled as shown (settleEntry's `up` over all steps). */
const chanceOf = (f: ReplayForecast): number =>
  probabilityAbove((f.factor ? scaleBands(f.steps, f.factor) : f.steps)[f.steps.length - 1], f.base)

export function outcomeLine(
  o: ForecastOutcome, ctx: { id: string; symbol: string; tf: Timeframe; round: number; seen: number; at: number }
): PracticeLine {
  const { id, symbol, tf, round, seen, at } = ctx
  const up = o.up === undefined ? {} : { up: o.up }
  return { v: 1, at, seen, forecast: { id, symbol, tf, round, baseTime: o.baseTime, time: o.time, n: o.n, dir: o.dir, err: o.err, naive: o.naive, in80: o.in80, ...up } }
}

/** A share as a percentage with one decimal: 0.0183 → 1.8 % (1,8 % in German). */
export const pct1 = (share: number): string =>
  `${(share * 100).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`

/**
 * unclear: the forecast gave 40–60 % for a higher close (the summary card's "no clear direction"), so its direction is
 * not rated; better/worse: direction right, and as close as "price stays the same" or not (the 27.10. caution rule);
 * wrong: direction missed. Without `up` (old lines) every forecast counts as clear.
 */
export type Grade = 'better' | 'worse' | 'wrong' | 'unclear'
export const gradeOf = (o: Pick<ForecastOutcome, 'dir' | 'err' | 'naive' | 'up'>): Grade =>
  o.up !== undefined && trend(o.up) === 'flat' ? 'unclear' : !o.dir ? 'wrong' : o.err <= o.naive ? 'better' : 'worse'

const VERDICT: Record<Grade, string> = {
  better: msg('Richtung stimmte, genauer als „Kurs bleibt gleich“'),
  worse: msg('Richtung stimmte, aber ungenauer als „Kurs bleibt gleich“'),
  wrong: msg('Richtung falsch'),
  unclear: msg('keine klare Richtung')
}

/** Hint once a replay forecast has been settled: the verdict, the numbers below it in grey. */
export const outcomeText = (o: ForecastOutcome): TextPart => {
  const prefix = o.planned && o.planned > o.n ? t('KI-Prognose nach {k} von {n} Kerzen', { k: o.n, n: o.planned }) : t('KI-Prognose')
  const numbers = { err: pct1(o.err), naive: pct1(o.naive), a: Math.round(o.in80 * o.n), n: o.n }
  return {
    head: `${prefix}: ${t(VERDICT[gradeOf(o)])}`,
    detail:
      o.up === undefined
        ? t('Abweichung {err} · Kurs bleibt gleich {naive} · im 80 %-Bereich: {a} von {n} Kerzen', numbers)
        : t('Chance ↑ {up} · Abweichung {err} · Kurs bleibt gleich {naive} · im 80 %-Bereich: {a} von {n} Kerzen', {
            ...numbers, up: `${Math.round(o.up * 100).toLocaleString(locale())} %`
          })
  }
}
