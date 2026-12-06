import { Activity, Bell, ChevronDown, Folder as FolderIcon, FolderPlus, Info, Rewind, Search, Settings } from 'lucide-react'
import WatchStar, { removeFromWatchlist } from './WatchStar'
import { useEffect, useState } from 'react'
import { locale, msg, t } from '../../../shared/i18n'
import { isCrypto, tfLabel, type StockSource, type Timeframe } from '../../../shared/types'
import type { FeedStatus } from '../services/marketData'
import { replayOf, useQuotes, useStore, type Indicators } from '../store/useStore'
import AlarmsModal from './AlarmsModal'
import CompanyInfoButton from './CompanyInfo'
import Logo from './Logo'
import SavedCharts from './SavedCharts'
import SymbolSearch from './SymbolSearch'
import UpdateBadge from './UpdateBadge'
import { SETUPS, setupOn, setupPatch, setupsOf } from '../lib/setups'
import { PATTERN_NAME } from '../../../shared/patterns'
import { usePatternsUi } from '../store/patternsUi'

export default function TopBar({ onOpenSettings, onOpenAbout }: { onOpenSettings: () => void; onOpenAbout: () => void }) {
  const symbol = useStore((s) => s.symbol)
  const setSymbol = useStore((s) => s.setSymbol)
  const [menuOpen, setMenuOpen] = useState(false)
  const [alarmsOpen, setAlarmsOpen] = useState(false)
  const replayOn = useStore((s) => !!replayOf(s))
  const replayPick = useStore((s) => s.replayPick)
  const [replayMenu, setReplayMenu] = useState(false)
  const startOrEnd = () => (replayOn ? useStore.getState().endReplay() : useStore.getState().setReplayPick(!replayPick))
  useEffect(() => {
    if (!replayMenu) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setReplayMenu(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [replayMenu])

  return (
    // Narrow window or page zoom: below 1280 px the buttons show only their icon, below 1024 px the search shrinks and the
    // candle sizes move into the dropdown (`max-xl:` / `max-lg:` below and in Logo, WatchStar, SavedCharts).
    <header className="relative flex h-12 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <Logo />
      {/* Hairline in the icon's gradient under the bar. */}
      <div className="pointer-events-none absolute inset-x-0 -bottom-px h-px bg-brand opacity-40" />

      <div className="flex items-center gap-2 rounded-lg bg-bg px-2.5 py-1.5 ring-1 ring-line transition focus-within:shadow-glow focus-within:ring-accent">
        <Search size={14} className="text-muted" />
        <SymbolSearch
          value={symbol}
          onPick={setSymbol}
          placeholder={t('Symbol oder Name suchen')}
          inputClassName="w-44 max-lg:w-24 bg-transparent font-medium uppercase text-white outline-none placeholder:normal-case placeholder:font-normal placeholder:text-muted/60"
        />
        <span className="rounded bg-line px-1.5 text-[10px] uppercase text-muted max-lg:hidden">{isCrypto(symbol) ? t('Krypto') : t('Aktie')}</span>
      </div>

      <AddToWatchlist symbol={symbol} />
      {!isCrypto(symbol) && <CompanyInfoButton symbol={symbol} />}

      <TimeframePicker />

      <div className="relative">
        <button
          onClick={() => setMenuOpen((o) => !o)}
          aria-expanded={menuOpen}
          aria-label={t('Indikatoren')}
          title={t('Indikatoren')}
          className="flex items-center gap-1.5 rounded px-2 py-1 text-muted hover:bg-line hover:text-white"
        >
          <Activity size={15} /> <span className="max-xl:hidden">{t('Indikatoren')}</span>
        </button>
        {menuOpen && <IndicatorMenu onClose={() => setMenuOpen(false)} />}
      </div>
      {/* Price alarms for the open symbol (also in the watchlist's right-click menu). */}
      <button
        onClick={() => setAlarmsOpen(true)}
        title={t('Kurs-Alarme für {symbol}', { symbol })}
        aria-label={t('Alarme')}
        className="flex items-center gap-1.5 rounded px-2 py-1 text-muted hover:bg-line hover:text-white"
      >
        <Bell size={15} /> <span className="max-xl:hidden">{t('Alarme')}</span>
      </button>
      {alarmsOpen && <AlarmsModal symbol={symbol} onClose={() => setAlarmsOpen(false)} />}
      {/* While replay runs the wrapper carries colour and glow: one gradient over both parts, so they read as one button. */}
      <div className={`relative flex items-stretch rounded ${replayOn || replayPick ? 'bg-brand text-white shadow-glow' : ''}`}>
        <button
          onClick={startOrEnd}
          aria-pressed={replayOn || replayPick}
          aria-label={t('Replay')}
          title={t('Replay: an einen Zeitpunkt in der Vergangenheit springen und Kerze für Kerze weiterlaufen lassen')}
          className={`flex items-center gap-1.5 rounded-l px-2 py-1 ${replayOn || replayPick ? '' : 'text-muted hover:bg-line hover:text-white'}`}
        >
          <Rewind size={15} /> <span className="max-xl:hidden">{t('Replay')}</span>
        </button>
        <button
          onClick={() => setReplayMenu((o) => !o)}
          aria-expanded={replayMenu}
          aria-haspopup="menu"
          aria-label={t('Replay-Menü')}
          title={t('Replay-Menü')}
          className={`flex items-center rounded-r px-0.5 py-1 ${replayOn || replayPick ? 'border-l border-white/25' : 'text-muted hover:bg-line hover:text-white'}`}
        >
          <ChevronDown size={14} />
        </button>
        {replayMenu && (
          <>
            {/* Above the chart's forecast button (z-30), as in SavedCharts. */}
            <div className="fixed inset-0 z-40" onClick={() => setReplayMenu(false)} />
            {/* role="menu" makes ChartArea leave Esc alone, so Esc here only closes the menu. */}
            <div role="menu" className="absolute left-0 top-full z-50 mt-1 w-44 rounded-lg border border-line bg-panel/95 py-1 shadow-2xl shadow-black/50 backdrop-blur">
              <button
                role="menuitem"
                onClick={() => {
                  setReplayMenu(false)
                  startOrEnd()
                }}
                className="flex w-full items-center px-3 py-1 text-left text-sm text-white hover:bg-bg"
              >
                {replayOn ? t('Replay beenden') : t('Replay starten')}
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  setReplayMenu(false)
                  useStore.getState().setJournalOpen(true)
                }}
                className="flex w-full items-center px-3 py-1 text-left text-sm text-white hover:bg-bg"
              >
                {t('Journal')}
              </button>
            </div>
          </>
        )}
      </div>
      <SavedCharts />

      <UpdateBadge />
      <FeedBadge onClick={onOpenSettings} />
      <button
        onClick={onOpenSettings}
        className="rounded p-1.5 text-muted hover:bg-line hover:text-white"
        title={t('Einstellungen')}
        aria-label={t('Einstellungen')}
      >
        <Settings size={16} />
      </button>
      <button
        onClick={onOpenAbout}
        className="rounded p-1.5 text-muted hover:bg-line hover:text-white"
        title={t('Über KandleOS, Haftung, Datenschutz, Lizenzen')}
        aria-label={t('Über KandleOS')}
      >
        <Info size={16} />
      </button>
    </header>
  )
}

// Shown as buttons; every candle size, these included, is in the dropdown next to them.
const MAIN: Timeframe[] = ['15m', '1h', '4h', '1D', '1W', '1M']
const GROUPS: [title: string, items: [Timeframe, string][]][] = [
  [msg('Minuten'), [['1m', msg('1 Minute')], ['5m', msg('5 Minuten')], ['15m', msg('15 Minuten')], ['30m', msg('30 Minuten')]]],
  [msg('Stunden'), [['1h', msg('1 Stunde')], ['2h', msg('2 Stunden')], ['4h', msg('4 Stunden')]]],
  [msg('Tage'), [['1D', msg('1 Tag')], ['1W', msg('1 Woche')]]],
  [msg('Monate'), [['1M', msg('1 Monat')], ['3M', msg('1 Quartal')], ['6M', msg('1 Halbjahr')], ['12M', msg('1 Jahr')]]]
]

/** Main candle sizes as buttons, the rest in a dropdown; a size picked there shows on the dropdown button. */
function TimeframePicker() {
  const timeframe = useStore((s) => s.timeframe)
  const setTimeframe = useStore((s) => s.setTimeframe)
  const [open, setOpen] = useState(false)
  const pick = (tf: Timeframe) => {
    setTimeframe(tf)
    setOpen(false)
  }
  const other = !MAIN.includes(timeframe)
  const btn = (active: boolean) => `rounded-md px-2 py-0.5 text-xs ${active ? 'bg-brand text-white shadow-glow' : 'text-muted hover:text-white'}`
  return (
    <div className="relative flex rounded-lg bg-bg p-0.5 ring-1 ring-line" role="group" aria-label={t('Zeiteinheit')}>
      {MAIN.map((tf) => (
        <button key={tf} onClick={() => pick(tf)} aria-pressed={tf === timeframe} className={`${btn(tf === timeframe)} max-lg:hidden`}>
          {tfLabel(tf)}
        </button>
      ))}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`${t('Alle Kerzengrößen')}: ${tfLabel(timeframe)}`}
        title={t('Alle Kerzengrößen')}
        className={`${btn(other)} flex items-center gap-0.5 ${other ? '' : 'max-lg:bg-brand max-lg:text-white max-lg:shadow-glow'}`}
      >
        {/* Narrow: the buttons are hidden, so the dropdown names the size in use. */}
        {other ? tfLabel(timeframe) : <span className="hidden max-lg:inline">{tfLabel(timeframe)}</span>}
        <ChevronDown size={14} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            role="menu"
            className="absolute right-0 top-full z-20 mt-1 w-44 rounded-lg border border-line bg-panel/95 backdrop-blur py-1 shadow-2xl shadow-black/50"
          >
            {GROUPS.map(([title, items]) => (
              <div key={title}>
                <p className="px-3 pb-0.5 pt-1.5 text-[10px] uppercase tracking-wider text-muted">{t(title)}</p>
                {items.map(([tf, name]) => (
                  <button
                    key={tf}
                    role="menuitemradio"
                    aria-checked={tf === timeframe}
                    onClick={() => pick(tf)}
                    className={`flex w-full items-center px-3 py-1 text-sm text-left hover:bg-bg ${tf === timeframe ? 'text-accent' : 'text-white'}`}
                  >
                    {t(name)}
                    <span className="ml-auto text-xs text-muted/60">{tfLabel(tf)}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** The badge always names the stock source (red with the reason when Alpaca sends nothing); with a Finnhub key its connection follows. */
const SOURCE: Record<StockSource, [dot: string, label: string, hint: string]> = {
  alpaca: ['bg-up', msg('Alpaca · IEX'), msg('Aktienkurse über Alpaca: Echtzeit von der Börse IEX, alle 5 s. Klicken für die Einstellungen.')],
  yahoo: ['bg-muted', msg('Yahoo · verzögert'), msg('Aktienkurse alle 15 s über Yahoo Finance (nur für private Zwecke). Klicken für die Einstellungen.')],
  none: ['bg-muted', msg('Nur Krypto'), msg('Keine Datenquelle für Aktien gewählt. Klicken für die Einstellungen.')]
}

const FEED: Record<Exclude<FeedStatus['state'], 'off'>, [dot: string, label: string, hint: string]> = {
  checking: ['bg-yellow-400 animate-pulse', msg('Finnhub · prüfe Key …'), msg('API-Key wird geprüft.')],
  connecting: ['bg-yellow-400 animate-pulse', msg('Finnhub · verbinde …'), msg('Key gültig, Echtzeit-Verbindung wird aufgebaut.')],
  live: ['bg-up', msg('Finnhub · live'), msg('Key gültig, Echtzeit-Verbindung aktiv.')],
  error: ['bg-down', msg('Finnhub · Fehler'), msg('Aktienkurse kommen ersatzweise über die gewählte Datenquelle.')]
}

/** Stock data source and, when a key is set, the Finnhub connection; opens the settings on click. */
function FeedBadge({ onClick }: { onClick: () => void }) {
  const feed = useQuotes((s) => s.feed)
  const source = useStore((s) => s.stockSource) ?? 'none'
  // Alpaca rejecting the key, Yahoo refusing every symbol, or offline (stocks.ts stockQuotes).
  const stockError = useQuotes((s) => (source === 'none' ? null : s.stockError))
  const yahooExtra = useStore((s) => s.yahooExtra)
  const [okDot, label, hint] = SOURCE[source]
  const dot = stockError ? 'bg-down' : okDot
  const finnhub = feed.state === 'off' ? null : FEED[feed.state]
  const details = [
    t(hint),
    stockError,
    yahooExtra && t('Indizes, Rohstoffe und Börsen außerhalb der USA über Yahoo Finance (nur für private Zwecke).'),
    finnhub && t(finnhub[2]),
    feed.detail,
    feed.state === 'live' &&
      (feed.lastTrade
        ? t('Letzter Trade: {time}', { time: new Date(feed.lastTrade * 1000).toLocaleTimeString(locale()) })
        : t('Noch keine Trades empfangen (Börse evtl. geschlossen).'))
  ]
  return (
    <button
      onClick={onClick}
      title={details.filter(Boolean).join('\n')}
      className="ml-auto flex min-w-0 items-center gap-1.5 rounded px-2 py-1 text-xs text-muted hover:bg-line hover:text-white"
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      {/* Narrow: only the dots, the details are in the tooltip; a long text gives way instead of pushing the bar wider. */}
      <span className="min-w-0 truncate max-xl:hidden">
        {t(label)}
        {yahooExtra && ' + Yahoo'}
        {stockError && <span className="ml-1 text-down">({stockError})</span>}
      </span>
      {finnhub && (
        <>
          <span className={`ml-2 h-2 w-2 shrink-0 rounded-full ${finnhub[0]}`} aria-hidden />
          <span className="min-w-0 truncate max-xl:hidden">
            {t(finnhub[1])}
            {feed.state === 'error' && feed.detail && <span className="ml-1.5 text-down">({feed.detail})</span>}
          </span>
        </>
      )}
    </button>
  )
}

/** The star as on the phone: adds the open chart to the chosen folder, or (blue, already in one) takes it out. */
function AddToWatchlist({ symbol }: { symbol: string }) {
  const folders = useStore((s) => s.folders)
  const addToFolder = useStore((s) => s.addToFolder)
  const addFolder = useStore((s) => s.addFolder)
  const [open, setOpen] = useState(false)
  const inWatchlist = folders.some((f) => f.symbols.includes(symbol))

  const put = (folderId: string) => {
    addToFolder(folderId, symbol)
    setOpen(false)
  }
  const item = 'flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-bg'
  return (
    <div className="relative">
      <WatchStar
        on={inWatchlist}
        onClick={() => (inWatchlist ? void removeFromWatchlist(symbol) : setOpen((o) => !o))}
        title={inWatchlist ? t('Aus Watchlist löschen') : t('{symbol} zur Watchlist hinzufügen', { symbol })}
      />
      {open && !inWatchlist && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute left-0 top-full z-20 mt-1 w-56 rounded-lg border border-line bg-panel/95 backdrop-blur py-1 shadow-2xl shadow-black/50">
            <p className="px-3 py-1 text-[10px] uppercase tracking-wider text-muted">{t('{symbol} hinzufügen zu', { symbol })}</p>
            {folders.map((f) => (
              <button key={f.id} role="menuitem" onClick={() => put(f.id)} className={`${item} text-white`}>
                <FolderIcon size={14} className="shrink-0 text-muted" />
                <span className="truncate">{f.name}</span>
                <span className="ml-auto text-xs text-muted/60">{f.symbols.length}</span>
              </button>
            ))}
            <div className="my-1 h-px bg-line" />
            <button role="menuitem" onClick={() => put(addFolder(t('Neuer Ordner')))} className={`${item} text-muted`}>
              <FolderPlus size={14} className="shrink-0" /> {t('Neuer Ordner')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// [field, label, step]; below: drawn in its own pane under the chart (ChartArea), which groups it in the menu.
const ROWS: Record<Exclude<keyof Indicators, 'patterns'>, { label: string; params: [string, string, number?][]; below?: true }> = {
  sma: { label: 'SMA', params: [['period', msg('Periode')]] },
  ema: { label: 'EMA', params: [['period', msg('Periode')]] },
  ema3: { label: msg('3-fach EMA'), params: [['fast', msg('Kurz')], ['mid', msg('Mittel')], ['slow', msg('Lang')]] },
  bb: { label: 'Bollinger Bands', params: [['period', msg('Periode')], ['mult', msg('StdAbw'), 0.1]] },
  squeeze: { label: 'Squeeze', params: [['period', msg('Periode')], ['mult', 'BB', 0.1], ['kcMult', 'Keltner', 0.1]] },
  vwap: { label: 'VWAP', params: [] },
  vp: { label: 'Volume Profile', params: [['rows', msg('Stufen')]] },
  supertrend: { label: 'Supertrend', params: [['period', msg('ATR-Periode')], ['mult', msg('Faktor'), 0.1]] },
  rsi: { label: 'RSI', params: [['period', msg('Periode')]], below: true },
  macd: { label: 'MACD', params: [['fast', 'Fast'], ['slow', 'Slow'], ['signal', 'Signal']], below: true },
  stoch: { label: msg('Stochastik'), params: [['period', msg('Periode')], ['smoothK', '%K'], ['smoothD', '%D']], below: true },
  atr: { label: 'ATR', params: [['period', msg('Periode')]], below: true },
  adx: { label: 'ADX', params: [['period', msg('Periode')]], below: true }
}
const HEAD = 'px-1 pb-1 text-[11px] uppercase tracking-wide text-muted'
const SUBHEAD = 'px-1 pb-0.5 pt-1.5 text-xs font-medium text-slate-300'

/**
 * A number field that may be empty or out of range while typing (so a value can be deleted and retyped); only valid
 * values reach the chart, and leaving the field shows the value in use again.
 */
function NumberField(p: { label: string; title: string; min: number; max: number; step: number; value: number; onValue(v: number): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="number"
      title={p.title}
      aria-label={p.label}
      min={p.min}
      max={p.max}
      step={p.step}
      value={draft ?? p.value}
      onChange={(e) => {
        setDraft(e.target.value)
        const v = Number(e.target.value)
        // A whole-number step means a period: 14.5 would break the indicator.
        const whole = !Number.isInteger(p.step) || Number.isInteger(v)
        if (e.target.value !== '' && whole && v >= p.min && v <= p.max) p.onValue(v)
      }}
      onBlur={() => setDraft(null)}
      className="w-12 rounded bg-bg px-1 py-0.5 text-right text-xs outline-none ring-1 ring-line focus:ring-accent"
    />
  )
}

const PATTERNS_INFO = msg(
  'Zeigt bekannte Kerzenmuster (Hammer, Engulfing, Morning Star, Harami, Doji, Three White Soldiers und ihre Gegenstücke) an den letzten 3 fertigen Kerzen. Fahr über das Schild oder tippe es an, um die Erklärung zu sehen. „Im Rückblick richtig“ zählt, wie oft der Kurs bei diesem Wert 5 Kerzen nach dem Muster in die angedeutete Richtung lief, „ohne Muster“ dasselbe nach jedem Rückgang oder Anstieg ohne dieses Muster. Erst der Abstand zeigt, ob das Muster etwas bringt: Kräht der Hahn, scheint in 70 % der Fälle die Sonne – im Sommer aber ohnehin an 70 % der Tage. Auch „bisher besser“ kann Zufall sein, etwa jedes 20. Muster zeigt das rein zufällig.'
)

export function IndicatorMenu({ onClose }: { onClose: () => void }) {
  const indicators = useStore((s) => s.indicators)
  const setIndicator = useStore((s) => s.setIndicator)
  const setIndicators = useStore((s) => s.setIndicators)
  const patterns = usePatternsUi((s) => s.current)
  // Setup whose explanation is open.
  const [info, setInfo] = useState<string | null>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const row = (name: keyof typeof ROWS) => {
    const cfg = indicators[name] as unknown as Record<string, number | boolean>
    const of = setupsOf(name).filter((s) => setupOn(indicators, s))
    return (
      <div key={name} className="flex items-center gap-2 rounded px-1 py-1.5 hover:bg-bg">
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={cfg.on as boolean}
            onChange={(e) => setIndicator(name, { on: e.target.checked })}
            className="accent-accent"
          />
          {/* Name and setup tag wrap under each other when a row with three fields is short of room (phone). */}
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
            <span className="text-white">{t(ROWS[name].label)}</span>
            {of.map((s) => (
              <span key={s.id} className="whitespace-nowrap text-xs text-muted">
                · {t(s.short)}
              </span>
            ))}
          </span>
        </label>
        {ROWS[name].params.map(([field, label, step = 1]) => (
          <NumberField
            key={field}
            label={`${t(ROWS[name].label)} ${t(label)}`}
            title={t(label)}
            min={step}
            max={500}
            step={step}
            value={cfg[field] as number}
            onValue={(v) => setIndicator(name, { [field]: v })}
          />
        ))}
      </div>
    )
  }
  const names = Object.keys(ROWS) as (keyof typeof ROWS)[]

  return (
    <>
      <div className="fixed inset-0 z-10" onClick={onClose} />
      {/* Scrolls instead of running off a small window or phone screen; above the forecast button (z-30). */}
      <div data-esc className="absolute left-0 top-full z-40 mt-1 max-h-[calc(100dvh-7rem)] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-line bg-panel/95 backdrop-blur p-2 shadow-2xl shadow-black/50">
        <div className={HEAD}>{t('Indikatoren')}</div>
        <div className={SUBHEAD}>{t('Setups')}</div>
        {SETUPS.map((s) => (
          <div key={s.id} className="rounded px-1 py-1.5 hover:bg-bg">
            <div className="flex items-center gap-2">
              <label className="flex flex-1 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={setupOn(indicators, s)}
                  onChange={(e) => setIndicators(setupPatch(indicators, s, e.target.checked))}
                  className="accent-accent"
                />
                <span className="text-white">{t(s.label)}</span>
              </label>
              <button
                onClick={() => setInfo((o) => (o === s.id ? null : s.id))}
                aria-label={t('Was bedeutet das?')}
                aria-expanded={info === s.id}
                title={t('Was bedeutet das?')}
                className="rounded p-0.5 text-muted hover:text-white"
              >
                <Info size={14} />
              </button>
            </div>
            {info === s.id && (
              <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-300">
                {t(s.info)} <span className="text-muted">{t('Keine Anlageberatung')}.</span>
              </p>
            )}
          </div>
        ))}
        <div className={SUBHEAD}>{t('Im Chart')}</div>
        {names.filter((n) => !ROWS[n].below).map(row)}
        <div className={SUBHEAD}>{t('Unter dem Chart')}</div>
        {names.filter((n) => ROWS[n].below).map(row)}
        <div className="my-2 border-t border-line" />
        <div className={HEAD}>{t('Kerzenmuster')}</div>
        <div className="rounded px-1 py-1.5 hover:bg-bg">
          <div className="flex items-center gap-2">
            <label className="flex flex-1 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={indicators.patterns.on}
                onChange={(e) => setIndicator('patterns', { on: e.target.checked })}
                className="accent-accent"
              />
              <span className="text-white">{t('Kerzenmuster anzeigen')}</span>
            </label>
            <button
              onClick={() => setInfo((o) => (o === 'patterns' ? null : 'patterns'))}
              aria-label={t('Was bedeutet das?')}
              aria-expanded={info === 'patterns'}
              title={t('Was bedeutet das?')}
              className="rounded p-0.5 text-muted hover:text-white"
            >
              <Info size={14} />
            </button>
          </div>
          {indicators.patterns.on && (
            <p className="mt-0.5 pl-6 text-xs text-muted">
              {patterns.length ? t('derzeit: {names}', { names: patterns.map((id) => PATTERN_NAME[id]).join(' · ') }) : t('derzeit kein Muster')}
            </p>
          )}
          {info === 'patterns' && (
            <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-300">
              {t(PATTERNS_INFO)} <span className="text-muted">{t('Keine Anlageberatung')}.</span>
            </p>
          )}
        </div>
      </div>
    </>
  )
}
