import { ChevronUp, CircleQuestionMark, Pause, Play, Settings, SkipForward, TrendingDown, TrendingUp, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { locale, msg, t } from '../../../shared/i18n'
import { ledger } from '../../../shared/practice'
import { isCrypto, TF_SECONDS } from '../../../shared/types'
import { notice } from '../../../mobile/Notice'
import { accountCurrency } from '../lib/fx'
import { accountChange } from '../lib/practice'
import { presentEdge } from '../lib/replay'
import { usePractice } from '../services/practice'
import { useEventsUi } from '../store/eventsUi'
import { replayOf, useStore } from '../store/useStore'
import { Menu } from './Menu'
import { money } from './PositionCard'
import { resultColor, signedPct } from './PracticeCard'

const SPEEDS = [1, 3, 10] as const
const AHEAD = { loading: msg('Lade weitere Kerzen …'), end: msg('Gegenwart erreicht'), error: msg('Weitere Kerzen konnten nicht geladen werden') }
const btn = 'rounded px-1.5 py-0.5 text-muted enabled:hover:bg-line enabled:hover:text-white disabled:opacity-40'
/** The box tools are how one trades in replay; here as well as in the drawing bar's "Trade" group. */
const TRADE = [
  ['long', TrendingUp, msg('Long'), msg('Long-Position')],
  ['short', TrendingDown, msg('Short'), msg('Short-Position')]
] as const

/** The bar at the bottom of the chart; shows the replay time itself. */
export default function ReplayBar(p: {
  /** 'pick': choosing the start (hint, date field, Start, ✕); 'on': replay runs (▶/⏸, ⏭, speed, ?, ✕). */
  mode: 'pick' | 'on'
  playing: boolean
  speed: 1 | 3 | 10
  /** Why no further candle comes. */
  ahead: 'loading' | 'end' | 'error' | null
  /** Start of the last candle shown. */
  last?: number
  onPlay: () => void
  onNext: () => void
  onSpeed: (s: 1 | 3 | 10) => void
  /** Pick mode: the entered date in unix seconds. */
  onStartAt: (time: number) => void
  /** Ends the replay or the picking. */
  onExit: () => void
  onHelp: () => void
}): React.JSX.Element {
  const time = useStore((s) => replayOf(s)?.time)
  const tool = useStore((s) => s.tool)
  const tf = useStore((s) => s.timeframe)
  const zone = useStore((s) => replayOf(s)?.timeZone)
  const [date, setDate] = useState('')
  // Practice account: balance and change since the last reset; before the first one the calculator's account.
  const lines = usePractice((s) => s.lines)
  const book = useMemo(() => ledger(lines), [lines])
  // Hooks first, never behind `??` (a skipped hook breaks React once the first reset line exists).
  const posAccount = useStore((s) => s.posAccount)
  const posCurrency = useStore((s) => s.posCurrency)
  const language = useStore((s) => s.language)
  const { balance, pct } = accountChange(book, posAccount)
  const cur = book.currency ?? accountCurrency(posCurrency, language)
  const openPractice = () => {
    useEventsUi.setState({ side: 'practice' })
    // The Practice tab sits outside the fullscreen chart.
    if (document.fullscreenElement) void document.exitFullscreen()
  }
  const start = (e: React.FormEvent) => {
    e.preventDefault()
    const s = useStore.getState()
    // datetime-local is read in the local zone; an empty field gives NaN.
    const at = new Date(date).getTime() / 1000
    if (!(at <= Date.now() / 1000)) return notice(t('Der Zeitpunkt liegt in der Zukunft'))
    if (at > presentEdge(Date.now() / 1000, s.timeframe, isCrypto(s.symbol))) return notice(t('So nah an der Gegenwart ist noch kein Replay möglich'))
    p.onStartAt(at)
  }
  const exit = p.mode === 'on' ? t('Replay beenden (Übungszeichnungen verschwinden)') : t('Schließen')
  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      // Wraps to a second line rather than reach past the chart (narrow window, long texts).
      className="flex flex-wrap items-center justify-center gap-1.5 rounded-lg bg-panel/90 px-2 py-1.5 text-xs text-slate-200 shadow-glow ring-1 ring-accent/40 backdrop-blur"
    >
      {p.mode === 'pick' ? (
        <form onSubmit={start} className="flex items-center gap-1.5">
          <span className="text-muted">{t('Kerze im Chart anklicken oder Datum wählen')}</span>
          <input
            type="datetime-local"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label={t('Startzeitpunkt')}
            data-hint={t('Startzeitpunkt')}
            className="rounded bg-bg px-1.5 py-0.5 text-slate-200 ring-1 ring-line [color-scheme:dark] focus:outline-none focus:ring-accent"
          />
          <button type="submit" aria-label={t('Starten')} className="rounded bg-brand px-2 py-0.5 font-semibold text-white hover:brightness-110">
            {t('Starten')}
          </button>
        </form>
      ) : (
        <>
          {TRADE.map(([id, Icon, name, full]) => (
            <button
              key={id}
              onClick={() => useStore.getState().setTool(id)}
              aria-pressed={tool === id}
              aria-label={t(full)}
              data-hint={`${t(full)} · ${t('Im Replay: setzt einen Übungs-Trade')}`}
              className={`flex items-center gap-1 rounded px-1.5 py-0.5 ${tool === id ? 'bg-brand text-white' : 'text-muted hover:bg-line hover:text-white'}`}
            >
              <Icon size={14} />
              {/* Words only from 1200 px: in the narrowest window (1000 px, side tab open) the bar must still fit the chart. */}
              <span className="hidden min-[1200px]:inline">{t(name)}</span>
            </button>
          ))}
          <span aria-hidden className="h-4 border-l border-line" />
          <button onClick={p.onPlay} disabled={p.ahead === 'end'} data-hint={p.playing ? t('Anhalten') : t('Abspielen')} aria-label={p.playing ? t('Anhalten') : t('Abspielen')} className={btn}>
            {p.playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button onClick={p.onNext} disabled={p.ahead === 'end'} data-hint={t('Eine Kerze weiter')} aria-label={t('Eine Kerze weiter')} className={btn}>
            <SkipForward size={14} />
          </button>
          <div className="flex items-center gap-0.5 border-l border-line pl-1.5">
            {SPEEDS.map((n) => (
              <button
                key={n}
                onClick={() => p.onSpeed(n)}
                aria-pressed={p.speed === n}
                data-hint={t('Tempo {n}×', { n })}
                aria-label={t('Tempo {n}×', { n })}
                className={`rounded px-1.5 py-0.5 tabular-nums ${p.speed === n ? 'bg-brand text-white' : 'text-muted hover:bg-line hover:text-white'}`}
              >
                {n}×
              </button>
            ))}
            <ReplaySettings />
          </div>
          {time !== undefined && (
            <span className="border-l border-line pl-1.5 tabular-nums">
              {/* Day candles and larger: the date the chart gives the last candle (the replay time may lie days after it). */}
              {t('bis {date}', {
                date:
                  TF_SECONDS[tf] >= 86400
                    ? new Date((p.last ?? time) * 1000).toLocaleDateString(locale(), { dateStyle: 'medium', timeZone: zone ?? 'UTC' })
                    : new Date(time * 1000).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })
              })}
            </span>
          )}
          <button onClick={openPractice} data-hint={t('Übungs-Trades zeigen')} aria-description={t('Übungs-Trades zeigen')} className="border-l border-line pl-1.5 tabular-nums hover:text-white">
            {t('Übungskonto {amount}', { amount: money(balance, cur) })} <span style={{ color: resultColor(pct, signedPct(pct)) }}>{signedPct(pct)}</span>
          </button>
          {/* Only once no candle is left ahead, so the bar rarely changes width. */}
          {p.ahead && <span className="border-l border-line pl-1.5 text-muted">{t(AHEAD[p.ahead])}</span>}
          <button onClick={p.onHelp} data-hint={t('Tastenkürzel')} aria-label={t('Tastenkürzel')} className={btn}>
            <CircleQuestionMark size={14} />
          </button>
        </>
      )}
      <button onClick={p.onExit} data-hint={exit} aria-label={exit} className={btn}>
        <X size={14} />
      </button>
    </div>
  )
}

/** Gear button with a menu: which settled results pause playback (AI forecast, candlestick pattern). */
function ReplaySettings(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const holdAi = useStore((s) => s.replayHoldAi)
  const holdPatterns = useStore((s) => s.replayHoldPatterns)
  const patternsOn = useStore((s) => s.indicators.patterns.on)
  // The bar stops pointerdown, so outside clicks are caught in the capture phase (keys: Menu).
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
  }, [open])
  return (
    <div ref={ref} className="relative ml-1">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        data-hint={t('Replay-Einstellungen')}
        aria-label={t('Replay-Einstellungen')}
        className={`relative flex items-center gap-0.5 ${btn}`}
      >
        <Settings size={14} />
        <ChevronUp size={10} />
        {(holdAi || (holdPatterns && patternsOn)) && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-brand" />}
      </button>
      {open && (
        <Menu
          label={t('Replay-Einstellungen')}
          className="absolute bottom-full right-0 z-40 mb-2"
          backdrop={false}
          opener={ref.current?.querySelector('button')}
          rows={[
            { heading: t('Bei Ergebnis anhalten') },
            { label: t('KI-Prognose'), on: holdAi, run: () => useStore.getState().setReplayHoldAi(!holdAi) },
            patternsOn
              ? { label: t('Kerzenmuster'), on: holdPatterns, run: () => useStore.getState().setReplayHoldPatterns(!holdPatterns) }
              : { label: t('Kerzenmuster'), on: holdPatterns, reason: t('Kerzenmuster unter „Indikatoren“ einschalten') }
          ]}
          footer={t('Hinweis und ✓/✗-Pille kommen immer; angehalten wird ca. 4 s.')}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}

/** The keyboard shortcuts (PC), centred over the chart; '?' or the bar's ? button opens it, Esc closes it (ChartArea). */
export function ShortcutHelp({ onClose }: { onClose: () => void }): React.JSX.Element {
  const rows: [key: string, label: string, replayOnly?: boolean][] = [
    [t('Leertaste'), `${t('Abspielen')} / ${t('Anhalten')}`, true],
    ['→', t('Eine Kerze weiter'), true],
    ['←', t('Eine Kerze zurück'), true],
    ['Esc', t('Zeichnung oder Auswahl abbrechen, sonst Replay beenden')],
    [t('Strg+Z'), t('Rückgängig')],
    [t('Strg+Y, Strg+Umschalt+Z'), t('Wiederholen')],
    [t('Entf, Rücktaste'), t('Ausgewählte Zeichnung löschen')],
    [t('Umschalt+F'), t('Vollbild')],
    ['?', t('Diese Übersicht')]
  ]
  return (
    <div
      role="dialog"
      aria-label={t('Tastenkürzel')}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute left-1/2 top-1/2 z-40 w-96 max-w-[calc(100%-16px)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-panel/95 p-3 text-xs text-slate-300 shadow-2xl backdrop-blur"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-semibold text-white">{t('Tastenkürzel')}</span>
        <button onClick={onClose} data-hint={t('Schließen')} aria-label={t('Schließen')} className="text-muted hover:text-white">
          <X size={16} />
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([key, label, replayOnly]) => (
          <div key={key} className="contents">
            <dt>
              <kbd className="rounded bg-bg px-1.5 py-0.5 font-sans text-white ring-1 ring-line">{key}</kbd>
            </dt>
            <dd>
              {label}
              {replayOnly && <span className="text-muted"> · {t('Nur im Replay')}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
