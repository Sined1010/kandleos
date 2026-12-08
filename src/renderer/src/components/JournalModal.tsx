import { BookOpen, X } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { notice } from '../../../mobile/Notice'
import { getLang, locale, msg, t } from '../../../shared/i18n'
import {
  forecastsInPeriod, forecastStats, hideFuture, hideFutureForecasts, inPeriod, journalCsv, journalForecasts, journalGroups, journalInsights,
  journalRounds, journalStats, journalTrades, MIN_FORECASTS, type ForecastStats, type Group, type Insight, type JournalTrade, type Period, type Stats
} from '../../../shared/journal'
import { PATTERN_NAME } from '../../../shared/patterns'
import type { ExitReason } from '../../../shared/practice'
import { tfLabel } from '../../../shared/types'
import { backdropClose } from '../lib/backdrop'
import { pct1 } from '../lib/replayForecast'
import { THEME } from '../lib/theme'
import { usePractice } from '../services/practice'
import { useStore } from '../store/useStore'
import { resultColor, signedMoney, signedR, STATE_LABEL } from './PracticeCard'
import { AT_FRONT, when } from './PracticePanel'

const PERIODS: [Period, string][] = [['round', msg('Letzte Runde')], ['7d', msg('7 Tage')], ['30d', msg('30 Tage')], ['all', msg('Alles')]]
/** Start of the summary sentence per period. */
const LEAD: Record<Period, string> = {
  round: msg('In der letzten Runde'), '7d': msg('In den letzten 7 Tagen'), '30d': msg('In den letzten 30 Tagen'), all: msg('Insgesamt')
}
const TITLE: Record<Insight['kind'], string> = { good: msg('Das läuft gut'), bad: msg('Das kostet dich Geld'), pattern: msg('Dein bestes Muster') }
const TITLE_COLOR: Record<Insight['kind'], string> = { good: THEME.up, bad: THEME.down, pattern: 'var(--color-accent)' }
const EXIT: Record<ExitReason, string> = {
  target: msg('Ziel'), stop: msg('Stop'), manual: msg('von Hand'), edge: msg('Ende'), replayEnd: msg('Replay beendet'), delete: msg('Box gelöscht')
}
const WOULD = { target: msg('hätte Ziel erreicht'), stop: msg('hätte Stop erreicht'), edge: msg('hätte nichts erreicht') }
const COLS = [msg('Datum'), msg('Wert'), msg('Richtung'), msg('Muster'), msg('KI-Prognose'), msg('Trend'), msg('Ausstieg'), msg('Ergebnis'), 'R']
/** Column names of journalCsv, in its order (spec 6.6). */
const CSV_HEAD = [
  msg('Gebucht am'), msg('Wert'), msg('Kerzengröße'), msg('Richtung'), msg('Einstieg Zeit'), msg('Einstieg Preis'), msg('Stück'), msg('Stop'), msg('Ziel'),
  msg('Ausstieg Zeit'), msg('Ausstieg Preis (Schnitt)'), msg('Ausstiegsart'), msg('Ergebnis'), msg('Währung'), 'R', msg('Muster'), msg('KI-Prognose'),
  msg('Trend'), msg('Hätte')
]
const AI_ORDER = ['with', 'against', 'none']
/** Texts with a count: [one, several] (no plural engine; `one` when n === 1). */
const SUMMARY = [msg('{when}: {sum} aus {n} Übungs-Trade.'), msg('{when}: {sum} aus {n} Übungs-Trades.')]
const HIDDEN = [msg('{n} Trade aus diesem Zeitraum ausgeblendet'), msg('{n} Trades aus diesem Zeitraum ausgeblendet')]
const HIDDEN_FC = [msg('{n} Prognose aus diesem Zeitraum ausgeblendet'), msg('{n} Prognosen aus diesem Zeitraum ausgeblendet')]
const WINS_OF = [msg('{wins} von {n} Trade im Plus'), msg('{wins} von {n} Trades im Plus')]
const plural = (texts: string[], n: number) => texts[n === 1 ? 0 : 1]
const H3 = 'mb-2 text-xs font-semibold text-muted'

const num = (v: number, digits = 2) => v.toLocaleString(locale(), { maximumFractionDigits: digits })
const pct = (v: number) => `${num(v * 100, 0)} %`
const rate = (s: Stats) => (s.count ? s.wins / s.count : null)
const ordered = (gs: Group[], order: string[]) => [...gs].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))

/** The insight sentence in the current language, without its lead (the card shows that as its title). */
function insightBody(i: Insight): string {
  // R figures as beside the bars (the sentence adds the " R" itself); counts as plain numbers.
  const show = (k: string, v: number) => (k === 'avgR' || k === 'leftR' ? signedR(v).replace(/ R$/, '') : num(v))
  const params = Object.fromEntries(Object.entries(i.params).map(([k, v]) => [k, typeof v === 'number' ? show(k, v) : t(v)]))
  const text = t(i.text, params)
  const lead = `${t(TITLE[i.kind])}: `
  const body = text.startsWith(lead) ? text.slice(lead.length) : text
  return body.charAt(0).toUpperCase() + body.slice(1)
}

/** "with" / "against" for a direction (forecast or trend) seen from the trade's side. */
const side = (x: JournalTrade, d: 'up' | 'down') => ((d === 'up') === (x.open.type === 'long') ? t('mit') : t('gegen'))

function exitText(x: JournalTrade): string {
  const n = x.exits.length
  const parts = [x.aborted ? t(STATE_LABEL.aborted) : x.end ? t(EXIT[x.end]) : '–']
  if (n > 1) parts.push(t('{n} Ausstiege', { n }))
  // Sold by hand: what the trade would have reached (booked once the replay got there).
  if (x.end === 'manual' && !x.aborted) parts.push(x.after ? t(WOULD[x.after.would]) : t('hätte: offen'))
  return parts.join(' · ')
}

/** Arrow and the value of the period before ("↑ von 49 %"). */
function Versus({ now, before, show }: { now: number | null; before: number | null | undefined; show: (v: number) => string }) {
  if (now === null || before == null) return null
  const arrow = show(now) === show(before) ? '→' : now > before ? '↑' : '↓'
  return <div>{t('{arrow} von {value}', { arrow, value: show(before) })}</div>
}

function Tile({ label, value, color, children }: { label: string; value: React.ReactNode; color?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-bg/60 px-3.5 py-3">
      <div className="text-muted">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums text-white" style={{ color }}>
        {value}
      </div>
      <div className="mt-1 flex flex-col gap-0.5 text-xs text-muted">{children}</div>
    </div>
  )
}

/**
 * How accurate the settled replay forecasts were: the direction share only from MIN_FORECASTS clear ones on, the
 * deviation and the 80 % band over all of them (from MIN_FORECASTS forecasts on).
 */
function AiTile({ s }: { s: ForecastStats }) {
  const few = s.n < MIN_FORECASTS
  const fewClear = s.clear < MIN_FORECASTS
  const unclear = s.n - s.clear
  return (
    <Tile label={t('KI-Genauigkeit im Replay')} value={fewClear ? '–' : pct(s.hits / s.clear)}>
      {few ? (
        <>
          <div>{t(plural([msg('{n} gewertete Prognose'), msg('{n} gewertete Prognosen')], s.n), { n: s.n })}</div>
          <div>{t('Noch zu wenige Prognosen für eine Aussage')}</div>
        </>
      ) : (
        <>
          <div>{t('Richtung stimmte in {hits} von {n}', { hits: s.hits, n: s.clear })}</div>
          {fewClear && <div>{t('Noch zu wenige klare Prognosen für eine Aussage')}</div>}
          {unclear > 0 && <div>{t('{n} ohne klare Richtung', { n: unclear })}</div>}
          <div>{t('Im Schnitt {err} daneben (Kurs bleibt gleich: {naive})', { err: pct1(s.err), naive: pct1(s.naive) })}</div>
          <div>{t('Im 80 %-Bereich: {in80}', { in80: pct(s.in80) })}</div>
        </>
      )}
    </Tile>
  )
}

/** One bar per group: its share of trades in profit; beside it how many, and the average R. */
function Bars({ title, groups }: { title: string; groups: Group[] }) {
  return (
    <div className="mb-4">
      <h3 className={H3}>{title}</h3>
      {!groups.length ? (
        <p className="text-xs text-muted">{t('Keine Trades mit dieser Angabe')}</p>
      ) : (
        <div className="grid grid-cols-[10rem_1fr_auto] items-center gap-x-3 gap-y-1.5 text-xs">
          {groups.map((g) => {
            const avg = g.sumR / g.n
            return (
              <Fragment key={g.key}>
                <span className="truncate">{t(g.label)}</span>
                <div className="h-2 rounded bg-line">
                  <div className="h-2 rounded" style={{ width: `${(g.wins / g.n) * 100}%`, background: resultColor(avg, signedR(avg)) ?? 'var(--color-accent)' }} />
                </div>
                <span className="text-right tabular-nums">
                  {t('{wins} von {n}', { wins: g.wins, n: g.n })} · <b style={{ color: resultColor(avg, signedR(avg)) }}>{signedR(avg)}</b>
                </span>
              </Fragment>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Summed result over the period (fees included); in R when the trades are in several account currencies. */
function Curve({ stats }: { stats: Stats }) {
  const codes = Object.keys(stats.money)
  const one = codes.length === 1 ? codes[0] : null
  const vals = [0, ...stats.curve.map((c) => (one ? c.sum[one] : c.r))]
  // No spread: one argument per trade overflows the engine's limit with a very large (imported) history.
  const lo = vals.reduce((a, b) => Math.min(a, b))
  const span = vals.reduce((a, b) => Math.max(a, b)) - lo || 1
  const W = 400, H = 140
  const y = (v: number) => H - 6 - ((v - lo) / span) * (H - 12)
  const points = vals.map((v, i) => `${(i / (vals.length - 1)) * W},${y(v)}`).join(' ')
  const show = (v: number) => (one ? signedMoney(v, one) : signedR(v))
  const last = vals[vals.length - 1]
  return (
    <div>
      <h3 className={H3}>{t('Kontoverlauf')}</h3>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${t('Kontoverlauf')}: ${show(last)}`} className="h-40 w-full rounded-lg border border-line bg-bg/60">
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke={THEME.line} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <polyline fill="none" stroke="var(--color-accent)" strokeWidth={2} points={points} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex justify-between gap-3 text-xs text-muted">
        <span>{one ? t('Ergebnis aufsummiert, nach Gebühren') : t('In R, weil die Trades in mehreren Kontowährungen gebucht sind')}</span>
        <span className="tabular-nums" style={{ color: resultColor(last, show(last)) }}>
          {show(last)}
        </span>
      </div>
    </div>
  )
}

/** The journal: practice trades of every account, as sentences, figures, bars, curve and list (spec 5.2). */
export default function JournalModal({ onClose }: { onClose: () => void }): React.JSX.Element {
  const lines = usePractice((s) => s.lines)
  const loaded = usePractice((s) => s.loaded)
  const replay = useStore((s) => s.replay)
  const [period, setPeriod] = useState<Period>('all')
  const [symbol, setSymbol] = useState('')
  // Into the window, so keys act here and not on what opened it (the replay menu's button would stay behind it).
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => dialog.current?.focus(), [])
  useEffect(() => {
    // The dialog role makes the replay's Esc wait (ChartArea), so this one closes the window.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Ids of waiting/open replay trades as one string: unchanged while autoplay only moves the fronts, so the trades stay.
  const liveKey = useStore((s) =>
    Object.values(s.replay).flatMap((r) => r.trades.filter((x) => x.state === 'waiting' || x.state === 'open').map((x) => x.id)).join('\n')
  )
  const all = useMemo(() => journalTrades(lines, new Set(liveKey ? liveKey.split('\n') : [])), [lines, liveKey])
  const fcAll = useMemo(() => journalForecasts(lines), [lines])
  const v = useMemo(() => {
    // In a running replay: nothing known only after its front (earliest front per symbol), except the running rounds' own trades.
    const fronts: Record<string, number> = {}
    for (const r of Object.values(replay)) fronts[r.symbol] = Math.min(fronts[r.symbol] ?? Infinity, r.front.time)
    const rounds = new Set(Object.values(replay).map((r) => r.round))
    const trades = symbol ? all.filter((x) => x.open.symbol === symbol) : all
    const fcs = symbol ? fcAll.filter((f) => f.symbol === symbol) : fcAll
    // 'Letzte Runde' = newest round of trades and forecasts together (of the chosen symbol, as before for trades).
    const last = journalRounds(trades, fcs)
    const time = Date.now()
    const p = inPeriod(trades, period, time, last)
    const now = hideFuture(p.now, fronts, rounds)
    const fc = hideFutureForecasts(forecastsInPeriod(fcs, period, time, last), fronts, rounds)
    const groups = journalGroups(now.shown)
    return {
      shown: now.shown, hidden: now.hidden, stats: journalStats(now.shown), groups, insights: journalInsights(groups),
      before: p.before && journalStats(hideFuture(p.before, fronts, rounds).shown), fc: forecastStats(fc.shown), fcHidden: fc.hidden
    }
  }, [all, fcAll, replay, symbol, period])
  const symbols = useMemo(() => [...new Set([...all.map((x) => x.open.symbol), ...fcAll.map((f) => f.symbol)])].sort(), [all, fcAll])
  const hasRound = all.some((x) => x.open.ctx) || fcAll.length > 0

  const exportCsv = async () => {
    try {
      const name = `kandleos-journal-${new Date().toISOString().slice(0, 10)}.csv`
      const path = await window.api.journal.saveCsv(journalCsv(v.shown, getLang(), CSV_HEAD.map((h) => t(h))), name)
      if (path) notice(t('Gespeichert: {path}', { path }), undefined, 5000)
    } catch (err) {
      console.error('Journal-Export fehlgeschlagen:', err)
      notice(t('Speichern fehlgeschlagen'), undefined, 5000)
    }
  }

  const { stats, before, shown } = v
  const money = Object.entries(stats.money)
  const oneMoney = money.length === 1 && before && Object.keys(before.money).length === 1 && money[0][0] in before.money ? money[0][0] : null
  const sum = money.map(([c, x]) => signedMoney(x, c)).join(' · ')
  // The sum is coloured, so the sentence is split at its placeholder. It counts every trade in the list, as the sum
  // includes the aborted ones; how many of them were aborted follows in the second line.
  const aborted = shown.filter((x) => x.aborted).length
  const [head, tail] = t(plural(SUMMARY, shown.length), { when: t(LEAD[period]), n: shown.length }).split('{sum}')
  const chip = (on: boolean) => `rounded-md px-2.5 py-1 disabled:opacity-40 ${on ? 'bg-brand text-white shadow-glow' : 'text-muted enabled:hover:text-white'}`
  const button = 'rounded-md border border-line px-2.5 py-1 text-slate-200 enabled:hover:bg-line disabled:opacity-40'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" {...backdropClose(onClose)}>
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="journal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-[1120px] max-w-[95vw] flex-col rounded-xl border border-line bg-panel/95 text-sm shadow-2xl outline-none backdrop-blur"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <BookOpen size={18} className="text-accent" />
          <div className="mr-auto">
            <h2 id="journal-title" className="text-base font-semibold text-white">
              {t('Journal')}
            </h2>
            <p className="text-xs text-muted">{t('Deine Übungs-Trades und die KI im Rückblick')}</p>
          </div>
          <div role="group" aria-label={t('Zeitraum')} className="flex gap-1 text-xs">
            {PERIODS.map(([p, label]) => (
              <button
                key={p}
                aria-pressed={period === p}
                disabled={p === 'round' && !hasRound}
                data-hint={p === 'round' && !hasRound ? t('Gibt es erst für neue Übungs-Trades') : undefined}
                aria-description={p === 'round' && !hasRound ? t('Gibt es erst für neue Übungs-Trades') : undefined}
                onClick={() => setPeriod(p)}
                className={chip(period === p)}
              >
                {t(label)}
              </button>
            ))}
          </div>
          <select
            aria-label={t('Wert')}
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="rounded-lg bg-bg px-2 py-1 text-xs outline-none ring-1 ring-line focus:ring-accent"
          >
            <option value="">{t('Alle Werte')}</option>
            {symbols.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button onClick={exportCsv} disabled={!shown.length} className={`${button} text-xs`}>
            {t('CSV exportieren')}
          </button>
          <button onClick={onClose} className="text-muted hover:text-white" aria-label={t('Schließen')}>
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-slate-300">
          {!loaded ? (
            <p className="text-muted">{t('Übungskonto nicht geladen')}</p>
          ) : !all.length && !fcAll.length ? (
            <p className="text-muted">
              {liveKey
                ? t('Noch keine abgeschlossenen Übungs-Trades. Offene Trades erscheinen hier, sobald sie beendet sind.')
                : t('Noch keine Übungs-Trades. Starte ein Replay und zeichne eine Long- oder Short-Box.')}
            </p>
          ) : (
            <>
              {v.hidden > 0 && (
                <p className="mb-3 text-xs text-amber-500" data-hint="" data-hint-detail={t('Sie liegen im laufenden Replay noch in der Zukunft und sind nach dem Replay wieder da.')}>
                  {t(plural(HIDDEN, v.hidden), { n: v.hidden })}
                </p>
              )}
              {v.fcHidden > 0 && (
                <p className="mb-3 text-xs text-amber-500" data-hint="" data-hint-detail={t('Sie liegen im laufenden Replay noch in der Zukunft und sind nach dem Replay wieder da.')}>
                  {t(plural(HIDDEN_FC, v.fcHidden), { n: v.fcHidden })}
                </p>
              )}
              {!shown.length ? (
                <>
                  <p className="text-muted">{t('Keine Trades in dieser Auswahl.')}</p>
                  {v.fc.n > 0 && (
                    <div className="mt-4 grid grid-cols-4 gap-3">
                      <AiTile s={v.fc} />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="text-xl font-semibold leading-snug text-white">
                    {head}
                    <span style={{ color: money.length === 1 ? resultColor(money[0][1], sum) : undefined }}>{sum}</span>
                    {tail}
                    <br />
                    {t(aborted ? msg('{wins} im Plus, {losses} im Minus, {aborted} abgebrochen.') : msg('{wins} im Plus, {losses} im Minus.'), {
                      wins: stats.wins, losses: shown.filter((x) => !x.aborted && x.result < 0).length, aborted
                    })}
                  </p>

                  <div className="mt-4 grid grid-cols-3 gap-3">
                    {v.insights.map((i) => (
                      <div key={i.kind} className="flex flex-col gap-1.5 rounded-lg border border-line bg-bg/60 p-3.5">
                        <div className="font-semibold" style={{ color: TITLE_COLOR[i.kind] }}>
                          {t(TITLE[i.kind])}
                        </div>
                        <div className="leading-snug text-slate-200">{insightBody(i)}</div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 grid grid-cols-4 gap-3">
                    <Tile label={t('Trefferquote')} value={stats.count ? pct(stats.wins / stats.count) : '–'}>
                      <div>{t(plural(WINS_OF, stats.count), { wins: stats.wins, n: stats.count })}</div>
                      <Versus now={rate(stats)} before={before && rate(before)} show={pct} />
                    </Tile>
                    <Tile
                      label={t('Gewinn / Verlust')}
                      value={money.map(([c, x]) => (
                        <div key={c} style={{ color: resultColor(x, signedMoney(x, c)) }}>
                          {signedMoney(x, c)}
                        </div>
                      ))}
                    >
                      <div>{t('nach Gebühren')}</div>
                      {oneMoney && <Versus now={stats.money[oneMoney]} before={before?.money[oneMoney]} show={(x) => signedMoney(x, oneMoney)} />}
                    </Tile>
                    <Tile
                      label={t('Schnitt je Trade')}
                      value={stats.count ? signedR(stats.avgR) : '–'}
                      color={resultColor(stats.avgR, signedR(stats.avgR))}
                    >
                      <div>{t('R = dein Risiko bis zum Stop')}</div>
                      <Versus now={stats.count ? stats.avgR : null} before={before?.count ? before.avgR : null} show={signedR} />
                      <div>
                        {t('Profitfaktor {pf} (Gewinne geteilt durch Verluste)', { pf: stats.profitFactorR === null ? '–' : num(stats.profitFactorR) })}
                      </div>
                    </Tile>
                    <AiTile s={v.fc} />
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-6">
                    <div>
                      <p className="mb-3 text-xs text-muted">{t('Balken: Anteil der Trades im Plus. Rechts: wie viele im Plus, und der Schnitt je Trade in R.')}</p>
                      <Bars title={t('Mit oder gegen die KI-Prognose')} groups={ordered(v.groups.ai, AI_ORDER)} />
                      <Bars title={t('Nach Kerzenmuster beim Einstieg')} groups={[...v.groups.patterns].sort((a, b) => b.n - a.n)} />
                      <Bars title={t('Mit oder gegen den Trend')} groups={ordered(v.groups.trend, AI_ORDER)} />
                    </div>
                    <Curve stats={stats} />
                  </div>

                  <h3 className={`${H3} mt-2`}>{t('Trades')}</h3>
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="text-muted">
                      <tr>
                        {COLS.map((c, i) => (
                          <th key={c} className={`py-1 pr-3 font-normal ${i >= 7 ? 'text-right' : ''}`}>
                            {t(c)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((x) => {
                        const o = x.open, c = o.ctx, last = x.exits.at(-1)
                        const zone = Object.values(replay).find((r) => r.symbol === o.symbol)?.timeZone
                        return (
                          <tr key={o.id} className={`border-t border-line/60 ${x.aborted ? 'text-muted' : ''}`}>
                            <td className="py-1 pr-3">{when(last?.time ?? o.time, o.tf, !!last && AT_FRONT.includes(last.reason), zone)}</td>
                            <td className="py-1 pr-3 text-slate-200">
                              {o.symbol} <span className="text-muted">{tfLabel(o.tf)}</span>
                            </td>
                            <td className="py-1 pr-3">{o.type === 'long' ? t('Long') : t('Short')}</td>
                            <td className="py-1 pr-3">{c?.patterns?.map((p) => t(PATTERN_NAME[p])).join(', ') || '–'}</td>
                            <td className="py-1 pr-3">{!c ? '–' : c.fc ? `${c.fc === 'up' ? t('steigt') : t('fällt')} · ${side(x, c.fc)}` : t('keine klare')}</td>
                            <td className="py-1 pr-3">{c?.trend ? `${c.trend === 'up' ? t('aufwärts') : t('abwärts')} · ${side(x, c.trend)}` : '–'}</td>
                            <td className="py-1 pr-3">{exitText(x)}</td>
                            <td className="py-1 pr-3 text-right" style={{ color: resultColor(x.result, signedMoney(x.result, o.currency)) }}>
                              {signedMoney(x.result, o.currency)}
                            </td>
                            <td className="py-1 text-right">{x.aborted ? '–' : signedR(x.r)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
