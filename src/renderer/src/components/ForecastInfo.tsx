import { ArrowUp, BrainCircuit, ChevronDown, ChevronRight, Gauge, Info, Sparkles, TriangleAlert, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { forecastCandles, probabilityAbove, Q, trend, type BacktestResult } from '../../../shared/forecast'
import { locale, msg, t } from '../../../shared/i18n'
import { ask } from '../../../mobile/MessageBox'
import { formatPrice } from '../lib/format'
import { IS_MOBILE } from '../lib/platform'
import { useStore, type ForecastView } from '../store/useStore'
import type { Timeframe } from '../../../shared/types'
import { useSummary } from './ForecastQuality'
import AnalysisTab from './AnalysisTab'
import { backdropClose } from '../lib/backdrop'

export interface ForecastResult {
  /** Bar times of the forecast steps. */
  times: number[]
  /** Per step the 21 quantile values as shown (calibrated if switched on). */
  steps: number[][]
  /** The same as the model gave them, uncalibrated (kept in the archive). */
  raw: number[][]
  /** Median forecast wick lengths above and below the candle body per step, for forecast candles. */
  upperWicks: number[]
  lowerWicks: number[]
  /** Last close the forecast starts from, and its bar time. */
  base: number
  baseTime: number
  /** Backtest against the real past, null when the history is too short for one; 'pending' while it runs. */
  check: BacktestResult | null | 'pending'
  /** Backtests being computed while `check` is pending, once the history for them is loaded. */
  checkTotal?: number
  /** Factor the ranges were calibrated by (see bandScale), null when not calibrated. */
  bandScale: number | null
  /** The latest backtest's median over the real bars after its cutoff (starting at the cutoff close). */
  backtestPath: { time: number; value: number }[] | null
}

const pct = (v: number, digits = 1) => `${(v * 100).toLocaleString(locale(), { maximumFractionDigits: digits })} %`
const signed = (v: number) => `${v >= 0 ? '+' : ''}${pct(v)}`
// probabilityAbove stays within 1-99 %; at the caps the model says nothing finer.
const chance = (up: number) => (up >= 0.99 ? '≥ 99 %' : up <= 0.01 ? '≤ 1 %' : pct(up, 0))

/** Values of one forecast step, shown next to the crosshair. */
export function ForecastTip({ result, index, x, y, width, height, intraday, candles }: {
  result: ForecastResult
  index: number
  x: number
  y: number
  /** Chart size, to keep the box inside it. */
  width: number
  height: number
  intraday: boolean
  /** Forecast drawn as candles: also show that step's candle. */
  candles: boolean
}) {
  const q = result.steps[index]
  const up = probabilityAbove(q, result.base)
  const date = new Date(result.times[index] * 1000).toLocaleString(locale(), {
    dateStyle: 'medium',
    ...(intraday && { timeStyle: 'short' })
  })
  const range = (lo: number, hi: number) => `${formatPrice(q[lo])} – ${formatPrice(q[hi])}`
  const candle = candles
    ? forecastCandles(result.base, result.steps.map((v) => v[Q.median]), result.upperWicks, result.lowerWicks)[index]
    : null
  const rows: [string, string][] = [
    [t('Median'), `${formatPrice(q[Q.median])} (${signed(q[Q.median] / result.base - 1)})`],
    ...(candle
      ? ([
          [t('Eröffnung'), formatPrice(candle.open)],
          [t('Hoch / Tief'), `${formatPrice(candle.high)} / ${formatPrice(candle.low)}`]
        ] as [string, string][])
      : []),
    [t('50 %-Bereich'), range(Q.p25, Q.p75)],
    [t('80 %-Bereich'), range(Q.p10, Q.p90)],
    [t('90 %-Bereich'), range(Q.p05, Q.p95)],
    [t('Über {price}', { price: formatPrice(result.base) }), chance(up)]
  ]
  const flipX = x > width - 260
  const flipY = y > height - 170
  return (
    <div
      className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-line bg-panel/95 backdrop-blur px-2.5 py-2 text-xs shadow-2xl shadow-black/50"
      style={{
        left: x,
        top: y,
        transform: `translate(${flipX ? 'calc(-100% - 14px)' : '14px'}, ${flipY ? 'calc(-100% - 14px)' : '14px'})`
      }}
    >
      <p className="mb-1 font-medium text-[#ffd54f]">
        {t('Prognose')} · {date} <span className="font-normal text-muted">({t('Kerze {n}', { n: index + 1 })})</span>
      </p>
      <table className="tabular-nums">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="pr-3 text-muted">{k}</td>
              <td className="text-right text-slate-200">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const HEADLINE = {
  up: msg('Fazit: eher steigend'),
  down: msg('Fazit: eher fallend'),
  flat: msg('Fazit: keine klare Richtung')
}

/** Card under the forecast button: the forecast in plain words, with the backtest below; folds to its headline. */
export function ForecastSummary({ result, intraday, showCheck, symbol, timeframe, onDetails, onOpenAnalysis }: {
  result: ForecastResult
  intraday: boolean
  /** Backtest switched on in the settings. */
  showCheck: boolean
  symbol: string
  timeframe: Timeframe
  /** Opens the "Prognose-Qualität" panel. */
  onDetails: () => void
  /** Opens the TradingAgents analysis panel. */
  onOpenAnalysis: () => void
}) {
  // Starts folded each time a forecast is shown.
  const [open, setOpen] = useState(false)
  const [help, setHelp] = useState(false)
  const row = useSummary(symbol, timeframe, result.steps.length, open)
  const end = result.steps[result.steps.length - 1]
  const up = probabilityAbove(end, result.base)
  const check = result.check === 'pending' ? null : result.check
  const worse = showCheck && check !== null && check.error > check.naiveError
  const date = new Date(result.times[result.times.length - 1] * 1000).toLocaleString(locale(), {
    dateStyle: 'medium',
    ...(intraday && { timeStyle: 'short' })
  })
  return (
    // The card sits on the chart and gets a light KandleOS glow so it stands out from the candles (PC and phone).
    <div className="w-80 max-w-[calc(100vw-5.5rem)] rounded-lg border border-indigo-400/40 bg-panel/95 px-2.5 py-2 text-xs shadow-[0_0_20px_-6px_rgba(99,102,241,0.7)] backdrop-blur">
      {help && <ForecastHelp onClose={() => setHelp(false)} />}
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 text-left font-semibold text-slate-200 hover:text-white"
      >
        {worse && <TriangleAlert size={13} className="shrink-0 text-orange-400" />}
        <span className="flex-1">{t(HEADLINE[trend(up)])}</span>
        <span
          data-hint={t('Wahrscheinlichkeit für einen höheren Kurs: {p}', { p: chance(up) })}
          className="inline-flex shrink-0 items-center gap-0.5 tabular-nums text-slate-300"
        >
          {t('Chance')}
          <ArrowUp size={12} />
          {chance(up)}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <p className="mt-1 text-slate-300">
            {t('In {n} Kerzen (bis {date}) liegt der Kurs laut KI mit 80 % Wahrscheinlichkeit zwischen {lo} und {hi} ({from} bis {to}).', {
              n: result.steps.length,
              date,
              lo: formatPrice(end[Q.p10]),
              hi: formatPrice(end[Q.p90]),
              from: signed(end[Q.p10] / result.base - 1),
              to: signed(end[Q.p90] / result.base - 1)
            })}
          </p>
          <p className="mt-1 text-slate-300">{t('Wahrscheinlichkeit für einen höheren Kurs: {p}', { p: chance(up) })}</p>
          {worse && (
            <p className="mt-1 text-orange-400">
              {t('Im Rückblick war „Kurs bleibt gleich“ genauer. Diese Prognose mit Vorsicht betrachten.')}
            </p>
          )}
          {showCheck && (
            <div className="mt-2 border-t border-line pt-1">
              <ForecastCheck check={result.check} total={result.checkTotal} scale={result.bandScale} />
            </div>
          )}
          <div className="mt-1 text-muted">
            <span className="text-slate-300">{t('Bilanz deiner Prognosen:')}</span>{' '}
            {row
              ? t('{n} ausgewertet, {k} unabhängig · im 80 %-Bereich {p}', {
                  n: row.settled,
                  k: row.independent,
                  p: pct(row.sum.shown.in80 / row.settled, 0)
                })
              : t('noch keine ausgewertet')}
          </div>
          <button
            onClick={onDetails}
            className="mt-1.5 inline-flex items-center gap-1 rounded bg-line/60 px-2 py-0.5 text-slate-200 hover:bg-line hover:text-white"
          >
            <Gauge size={13} />
            {t('Details …')}
          </button>
          <div className="mt-2 flex items-center justify-between gap-2 text-muted">
            <span>{t('Keine Anlageberatung')}</span>
            <button
              onClick={() => setHelp(true)}
              data-hint={t('Begriffe und Einstellungen erklärt')}
              aria-description={t('Begriffe und Einstellungen erklärt')}
              className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-line hover:text-white"
            >
              <Info size={13} />
              {t('Was bedeutet das?')}
            </button>
          </div>
          {/* After the whole summary: a second opinion from the AI agents on this value. */}
          <button
            onClick={onOpenAnalysis}
            className={`mt-2 flex w-full items-center gap-1.5 border-t border-line pt-1.5 text-left font-semibold text-indigo-300 hover:text-white ${IS_MOBILE ? 'min-h-11' : ''}`}
          >
            <BrainCircuit size={13} className="shrink-0" />
            <span className="flex-1">{t('Mit TradingAgents prüfen')}</span>
            <ChevronRight size={13} className="shrink-0" />
          </button>
        </>
      )}
    </div>
  )
}

/** One-line summary of how well the model forecast this chart's own recent past. */
export function ForecastCheck({ check, total, scale }: {
  check: BacktestResult | null | 'pending'
  /** Backtests being computed, once known. */
  total?: number
  scale: number | null
}) {
  if (check === 'pending')
    return (
      <div className="mt-1 animate-pulse text-muted">
        <span className="text-slate-300">{t('Rückblick:')}</span>{' '}
        {total ? t('prüfe {n} frühere Prognosen …', { n: total }) : t('lade Historie für den Rückblick …')}
        {useStore.getState().forecastRun.calibrate && <span className="text-amber-200"> · {t('Bereiche werden angepasst …')}</span>}
      </div>
    )
  if (!check)
    return (
      <div className="mt-1 text-muted" data-hint="" data-hint-detail={t('Für einen Rückblick muss vor dem Prognosezeitraum noch genug Historie liegen.')}>
        {t('Rückblick: zu wenig Historie')}
      </div>
    )
  const title =
    t('Das Modell hat {runs}× ab früheren Zeitpunkten je {steps} Kerzen prognostiziert (die jüngste davon grau gepunktet im Chart) und wurde mit dem echten Verlauf verglichen.', { runs: check.runs, steps: check.steps }) +
    '\n' +
    t('Ø Abweichung: mittlerer Abstand des Medians zum echten Schlusskurs.') +
    '\n' +
    t('Im 80 %-Bereich: Anteil echter Kurse innerhalb des 80 %-Bereichs; gut sind etwa 80 % (im 50 %-Bereich: {in50}, ideal etwa 50 %).', { in50: pct(check.inside50, 0) }) +
    '\n' +
    t('Richtung: ob der Median am Ende richtig über oder unter dem Startkurs lag.') +
    '\n' +
    t('Gegenüber „unverändert“: Rückblick mit festem Kurs, also der einfachsten Schätzung, dass der Kurs ab dem früheren Zeitpunkt gleich bleibt. Orange: Diese Schätzung lag näher, die KI-Prognose hat bei diesem Chart also womöglich nichts gebracht.') +
    '\n' +
    t('Vergangene Treffsicherheit ist keine Garantie für die Zukunft.') +
    (scale === null
      ? ''
      : '\n' + t('Bereiche angepasst: Die Unsicherheitsbereiche sind um den Faktor {f} gestreckt (über 1) oder gestaucht (unter 1), damit im Rückblick 80 % der echten Kurse im 80 %-Bereich lagen. Die Werte oben gelten für das Modell ohne Anpassung.', { f: scale.toLocaleString(locale(), { maximumFractionDigits: 2 }) }))
  return (
    <div className="pointer-events-auto mt-1 w-fit text-muted" data-hint="" data-hint-detail={title}>
      <span className="text-slate-300">{t('Rückblick:')}</span>{' '}
      {t('Ø Abweichung {error} · im 80 %-Bereich {in80} · Richtung {hits}/{runs} richtig', {
        error: pct(check.error),
        in80: pct(check.inside80, 0),
        hits: check.direction,
        runs: check.runs
      })}
      {check.naiveError > 0 && (
        // Relative to "unchanged": below 0 means the model missed the real closes by more than the start price did.
        <NaiveComparison skill={1 - check.error / check.naiveError} />
      )}
      {scale !== null && (
        <span className="text-amber-200"> · {t('Bereiche ×{f} angepasst', { f: scale.toLocaleString(locale(), { maximumFractionDigits: 2 }) })}</span>
      )}
    </div>
  )
}

function NaiveComparison({ skill }: { skill: number }) {
  const p = pct(Math.abs(skill), 0)
  return skill >= 0 ? (
    <span> · {t('{p} genauer als „unverändert“', { p })}</span>
  ) : (
    <span className="text-orange-400"> · {t('{p} ungenauer als „unverändert“', { p })}</span>
  )
}

const BANDS: [keyof ForecastView, string, string][] = [
  ['band50', msg('50 %-Bereich'), msg('wo der Kurs am wahrscheinlichsten liegt')],
  ['band80', msg('80 %-Bereich'), msg('übliche Schwankung')],
  ['band90', msg('90 %-Bereich'), msg('auch seltene Ausschläge')]
]

/** Row of buttons choosing one value. */
function Segments<V extends string | number>({
  value,
  options,
  onChange
}: {
  value: V
  options: [V, string][]
  onChange: (v: V) => void
}) {
  return (
    <div className="flex gap-1 rounded-lg bg-bg p-0.5 ring-1 ring-line">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={`flex-1 rounded-md px-2 py-1 ${value === v ? 'bg-brand text-white shadow-glow' : 'text-muted hover:text-white'}`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

// Glossary for the forecast: [section, [term, explanation][]].
const HELP: [string, [string, string][]][] = [
  [
    msg('Darstellung'),
    [
      [msg('Fazit'), msg('Die Prognose in Worten, neben dem Knopf: Richtung, Spanne des 80 %-Bereichs am Ende und Wahrscheinlichkeit für einen höheren Kurs. „Eher steigend“ über 60 %, „eher fallend“ unter 40 %, dazwischen „keine klare Richtung“. Ein Klick auf die Überschrift klappt die Karte auf.')],
      [msg('Median'), msg('Die mittlere Prognose: Laut Modell liegt der Kurs je zur Hälfte darüber oder darunter. Im Chart die gestrichelte Linie.')],
      [msg('Kerzen'), msg('Zeigt den Median als Kerzen mit der prognostizierten typischen Dochtlänge. Das ist der wahrscheinlichste Verlauf, keine echten Kursschwankungen.')]
    ]
  ],
  [
    msg('Unsicherheitsbereiche'),
    [
      [msg('50 / 80 / 90 %-Bereich'), msg('Mit dieser Wahrscheinlichkeit liegt der Kurs laut Modell im jeweiligen Bereich. Je weiter in der Zukunft, desto breiter der Fächer.')],
      [msg('Werte beim Überfahren'), msg('Kasten mit Median, Bereichen und der Wahrscheinlichkeit, dass der Kurs über dem aktuellen Kurs liegt.')]
    ]
  ],
  [
    msg('Berechnung'),
    [
      [msg('Prognose-Länge'), msg('Wie viele Kerzen in die Zukunft prognostiziert werden. Je weiter, desto unsicherer. Auto nimmt bis zu 64, je nach vorhandener Historie.')],
      [msg('Rückblick'), msg('Das Modell prognostiziert ab bis zu 30 früheren Zeitpunkten, jeder mit mindestens 512 Kerzen Vorgeschichte, und wird mit dem echten Verlauf verglichen; dafür lädt die App bei Bedarf ältere Kerzen nach. Die Prognose erscheint sofort, der Rückblick ein paar Sekunden später. Die jüngste dieser Prognosen ist grau gepunktet im Chart. Mit 3 Rückblicken schwanken die Werte allein durch Zufall um rund ±24 Prozentpunkte, mit 30 um rund ±5.')],
      [msg('Bereiche anpassen'), msg('Streckt oder staucht die Bereiche so, dass im Rückblick 80 % der echten Kurse im 80 %-Bereich lagen. Der Median bleibt gleich.')],
      [msg('Automatisch aktualisieren'), msg('Rechnet die Prognose neu, sobald eine neue Kerze beginnt. Der Rückblick von vorher bleibt dabei stehen.')],
      [msg('Prognosen archivieren'), msg('Jede angezeigte Prognose wird lokal gespeichert (höchstens eine je Kerze) und nach Ablauf ihres Zeitraums mit dem echten Kurs verglichen. So entsteht eine Bilanz aus echten Prognosen statt aus nachgerechneten.')]
    ]
  ],
  [
    msg('Werte im Rückblick'),
    [
      [msg('Ø Abweichung'), msg('Mittlerer Abstand des Medians zum echten Schlusskurs, in Prozent des Kurses.')],
      [msg('Im 80 %-Bereich'), msg('Anteil der echten Kurse innerhalb des 80 %-Bereichs. Gut sind etwa 80 %; deutlich weniger heißt, die Bereiche sind zu schmal, deutlich mehr, sie sind zu breit.')],
      [msg('Richtung'), msg('Wie oft der Median am Ende richtig über oder unter dem Startkurs lag. Etwa die Hälfte entspricht dem Zufall.')],
      [msg('Gegenüber „unverändert“'), msg('Rückblick mit festem Kurs: Ab einem früheren Zeitpunkt wird die KI-Prognose mit der einfachsten Schätzung verglichen, dass der Kurs gleich bleibt. Beispiel: Stand der Kurs damals bei 100 €, lautet die einfache Schätzung für jede folgende Kerze 100 €. Orange: Die einfache Schätzung lag näher am echten Verlauf, die KI-Prognose hat bei diesem Chart also womöglich nichts gebracht. Ohne Farbe: Die KI lag näher, das macht sie aber noch nicht verlässlich.')],
      [msg('Bereiche ×… angepasst'), msg('Faktor, um den die Bereiche gestreckt (über 1) oder gestaucht (unter 1) wurden. Die übrigen Rückblick-Werte gelten für das Modell ohne Anpassung.')],
      [msg('Anpassung geprüft'), msg('Prüfung der Anpassung: Der Faktor wird nur aus der älteren Hälfte der Rückblicke berechnet und an der jüngeren Hälfte getestet. Erst ab 10 Rückblicken.')],
      [msg('Stimmt „Chance ↑“?'), msg('Sagte die KI zum Beispiel 70 % Chance auf einen höheren Kurs, sollte der Kurs in etwa 70 % solcher Fälle auch gestiegen sein. Unter 5 Fällen steht „zu wenige“.')],
      [msg('Bilanz / unabhängig'), msg('Ausgewertete Prognosen aus dem Archiv. Unabhängig sind die, deren Zeiträume sich nicht überschneiden – nur sie zählen als eigene Belege. Unter 10 unabhängigen ist die Bilanz ein erster Eindruck.')]
    ]
  ],
  [
    msg('Grenzen'),
    [
      [msg('Was das Modell weiß'), msg('Chronos-2 kennt nur den Kursverlauf, keine Nachrichten, Zahlen oder Stimmung. Bei Kursen schlägt es die Annahme „unverändert“ oft nur knapp oder gar nicht, besonders bei Krypto. Vergangene Treffsicherheit ist keine Garantie, und die Prognose ist keine Anlageberatung.')]
    ]
  ]
]

/** Explains every term and setting of the forecast. Portalled: the settings popover's backdrop blur would trap a fixed overlay. */
function ForecastHelp({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" {...backdropClose(onClose)}>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="forecast-help-title"
        className="max-h-[85vh] w-[520px] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-line bg-panel/95 p-5 text-xs leading-relaxed text-slate-300 shadow-2xl backdrop-blur"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="forecast-help-title" className="text-base font-semibold text-white">
            {t('KI-Prognose: Begriffe und Einstellungen')}
          </h2>
          <button onClick={onClose} className="text-muted hover:text-white" aria-label={t('Schließen')}>
            <X size={18} />
          </button>
        </div>
        {HELP.map(([section, items]) => (
          <section key={section}>
            <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wider text-muted">{t(section)}</h3>
            <dl className="space-y-1.5">
              {items.map(([term, text]) => (
                <div key={term}>
                  <dt className="font-semibold text-slate-200">{t(term)}</dt>
                  <dd>{t(text)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>,
    document.body
  )
}

/** What a forecast shows and how it is computed; display changes only redraw, the others recompute. */
export function ForecastSettings({ symbol, onClose, onOpenAnalysis, onSetup }: {
  symbol: string
  onClose: () => void
  onOpenAnalysis: () => void
  onSetup: () => void
}) {
  const [tab, setTab] = useState<'forecast' | 'analysis'>('forecast')
  const ids = useId()
  // "KI-Prognose" wears the KI button's look, so the menu reads as that button's; "Analyse" stays calmer.
  // Tabs as screen readers and keyboards expect them: only the chosen one is a tab stop, arrow keys switch.
  const tabButton = (id: 'forecast' | 'analysis') => (
    <button
      role="tab"
      id={`${ids}-${id}`}
      aria-selected={tab === id}
      aria-controls={`${ids}-panel`}
      tabIndex={tab === id ? 0 : -1}
      onClick={() => setTab(id)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        const other = id === 'forecast' ? 'analysis' : 'forecast'
        setTab(other)
        document.getElementById(`${ids}-${other}`)?.focus()
      }}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 font-semibold ${IS_MOBILE ? 'min-h-11' : 'py-1.5'} ${
        tab !== id
          ? 'text-muted hover:text-white'
          : id === 'forecast'
            ? 'bg-brand text-white shadow-glow'
            : 'bg-indigo-950/70 text-indigo-100 ring-1 ring-indigo-300/35'
      }`}
    >
      {id === 'forecast' ? <Sparkles size={14} className="text-amber-200" /> : <BrainCircuit size={14} />}
      {id === 'forecast' ? t('KI-Prognose') : t('Analyse')}
    </button>
  )
  const view = useStore((s) => s.forecastView)
  const set = useStore((s) => s.setForecastView)
  const run = useStore((s) => s.forecastRun)
  const setRun = useStore((s) => s.setForecastRun)
  const check = (key: keyof ForecastView, label: string, hint?: string) => (
    <label key={key} className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1 hover:bg-line">
      <input
        type="checkbox"
        checked={view[key] as boolean}
        onChange={(e) => set({ [key]: e.target.checked })}
        className="mt-0.5 accent-accent"
      />
      <span>
        <span className="text-slate-200">{t(label)}</span>
        {hint && <span className="block text-[11px] text-muted">{t(hint)}</span>}
      </span>
    </label>
  )
  const style = (value: ForecastView['style'], label: string) => (
    <button
      onClick={() => set({ style: value })}
      aria-pressed={view.style === value}
      className={`flex-1 rounded-md px-2 py-1 ${view.style === value ? 'bg-brand text-white shadow-glow' : 'text-muted hover:text-white'}`}
    >
      {t(label)}
    </button>
  )
  const heading = 'px-1 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted'
  const [help, setHelp] = useState(false)
  return (
    <>
      {help && <ForecastHelp onClose={() => setHelp(false)} />}
      {/* On the phone the panel opens from the header: it and its backdrop must cover the chart's card and the watchlist
          (both z-30), so a tap there closes the panel. */}
      <div className={`fixed inset-0 ${IS_MOBILE ? 'z-[35]' : 'z-20'}`} onClick={onClose} />
      <div
        role="dialog"
        aria-label={t('Prognose-Anzeige')}
        onPointerDown={(e) => e.stopPropagation()}
        // On the phone the watchlist sheet covers the bottom of the screen; the menu must end above it. On the PC it ends
        // 16 px above the time-range footer (menu top 128 px + footer 32 px + 16 px).
        // shortcut: fixed to today's top bar and footer heights, measure the chart box if those change.
        className={`absolute right-0 top-full ${IS_MOBILE ? 'z-40' : 'z-30'} mt-2 ${IS_MOBILE ? 'max-h-[calc(100dvh-20rem)]' : 'max-h-[calc(100vh-11rem)]'} flex w-64 flex-col rounded-xl border border-line bg-panel/95 text-xs shadow-2xl shadow-black/50 backdrop-blur`}
      >
        {/* Points up at the button that opened the menu: the slider button on the PC, the KI button on the phone. */}
        <div className={`absolute -top-1.5 ${IS_MOBILE ? 'right-[19px]' : 'right-3'} h-3 w-3 rotate-45 border-l border-t border-indigo-300/60 bg-panel`} />
        {/* The tabs stay put while the content scrolls; the menu always opens on the forecast. */}
        <div role="tablist" className="relative mx-2 mt-2 flex gap-0.5 rounded-lg bg-bg p-0.5 ring-1 ring-line">
          {tabButton('forecast')}
          {tabButton('analysis')}
        </div>
        <div role="tabpanel" id={`${ids}-panel`} aria-labelledby={`${ids}-${tab}`} className="min-h-0 flex-1 overflow-y-auto p-2">
          {tab === 'analysis' ? (
            <AnalysisTab
              symbol={symbol}
              onOpenAnalysis={() => {
                onOpenAnalysis()
                onClose()
              }}
              onSetup={() => {
                onSetup()
                onClose()
              }}
              onClose={onClose}
            />
          ) : (
            <>
              {/* What the forecast is, before its display options. */}
              <div className="flex items-start gap-2 px-1 pb-1">
                <span className="flex-1 text-[11px] leading-snug text-muted">
                  {t('Chronos-2 · statistische Prognose aus dem Kursverlauf, lokal berechnet. Keine Anlageberatung.')}
                </span>
                <button
                  onClick={() => setHelp(true)}
                  data-hint={t('Begriffe und Einstellungen erklärt')}
                  aria-label={t('Begriffe und Einstellungen erklärt')}
                  className="shrink-0 rounded p-0.5 text-muted hover:bg-line hover:text-white"
                >
                  <Info size={15} />
                </button>
              </div>
              <div className="mx-1 mt-1 h-px bg-line" />
              <p className={heading}>{t('Darstellung')}</p>
              <div className="flex gap-1 rounded-lg bg-bg p-0.5 ring-1 ring-line">
                {style('line', msg('Linie (Median)'))}
                {style('candles', msg('Kerzen'))}
              </div>
              {view.style === 'candles' && (
                <p className="px-1 pt-1.5 text-[11px] leading-snug text-muted">
                  {t('Je Schritt eine Kerze: Schlusskurs-Median der Prognose, dazu die prognostizierte typische Dochtlänge. Sie zeigt den wahrscheinlichsten Verlauf, keine echten Kursschwankungen.')}
                </p>
              )}
              <p className={heading}>{t('Unsicherheitsbereiche')}</p>
              {BANDS.map(([key, label, hint]) => check(key, label, hint))}
              <p className={heading}>{t('Zusätzlich')}</p>
              {check('hover', msg('Werte beim Überfahren'))}
              <p className={heading}>{t('Berechnung')}</p>
              <p className="px-1 pb-1 text-slate-200">{t('Prognose-Länge')}</p>
              <Segments
                value={run.horizon}
                options={[
                  ['auto', t('Auto')],
                  [8, '8'],
                  [16, '16'],
                  [32, '32']
                ]}
                onChange={(horizon) => setRun({ horizon })}
              />
              <p className="px-1 pb-1.5 pt-1 text-[11px] leading-snug text-muted">
                {t('Kerzen in die Zukunft; Auto: bis 64, je nach vorhandener Historie')}
              </p>
              <p className="px-1 pb-1 text-slate-200">{t('Rückblick')}</p>
              <Segments
                value={run.backtestRuns}
                options={[
                  [0, t('Aus')],
                  [10, '10'],
                  [30, '30']
                ]}
                onChange={(backtestRuns) => setRun({ backtestRuns })}
              />
              <p className="px-1 pb-1 pt-1 text-[11px] leading-snug text-muted">
                {t('Treffsicherheit früherer Prognosen (die jüngste grau im Chart): mehr ist aussagekräftiger, rechnet aber länger')}
              </p>
              <label className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1 hover:bg-line">
                <input
                  type="checkbox"
                  checked={run.calibrate}
                  onChange={(e) => setRun({ calibrate: e.target.checked })}
                  className="mt-0.5 accent-accent"
                />
                <span>
                  <span className="text-slate-200">{t('Bereiche anpassen')}</span>
                  <span className="block text-[11px] leading-snug text-muted">
                    {run.backtestRuns
                      ? t('Bereiche so breit machen, wie sie im Rückblick hätten sein müssen; der Median bleibt gleich. Mit 30 Rückblicken am verlässlichsten.')
                      : t('Braucht den Rückblick (10 oder 30).')}
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1 hover:bg-line">
                <input
                  type="checkbox"
                  checked={run.autoUpdate}
                  onChange={(e) => setRun({ autoUpdate: e.target.checked })}
                  className="mt-0.5 accent-accent"
                />
                <span>
                  <span className="text-slate-200">{t('Automatisch aktualisieren')}</span>
                  <span className="block text-[11px] text-muted">{t('Neu berechnen, sobald eine neue Kerze beginnt')}</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1 hover:bg-line">
                <input
                  type="checkbox"
                  checked={run.archive}
                  onChange={(e) => setRun({ archive: e.target.checked })}
                  className="mt-0.5 accent-accent"
                />
                <span>
                  <span className="text-slate-200">{t('Prognosen archivieren')}</span>
                  <span className="block text-[11px] leading-snug text-muted">
                    {t('Speichert jede Prognose lokal und vergleicht sie später mit dem echten Kurs.')}
                  </span>
                </span>
              </label>
              {/* The archive lives on the PC; clearing it stays there. */}
              {!IS_MOBILE && <button
                onClick={async () => {
                  if (await ask(t('Alle archivierten Prognosen und die Bilanz löschen?'), t('Löschen'), { danger: true })) void window.api.archive.clear()
                }}
                className="ml-6 rounded px-1 py-0.5 text-[11px] text-muted underline-offset-2 hover:text-white hover:underline"
              >
                {t('Archiv löschen')}
              </button>}
            </>
          )}
        </div>
      </div>
    </>
  )
}
