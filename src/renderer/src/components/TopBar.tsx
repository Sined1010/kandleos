import { Activity, Bell, ChevronDown, Folder as FolderIcon, FolderPlus, Info, Search, Settings } from 'lucide-react'
import WatchStar, { removeFromWatchlist } from './WatchStar'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { armedCount } from '../../../shared/alarms'
import { locale, msg, t } from '../../../shared/i18n'
import { isCrypto, tfLabel, type StockSource, type Timeframe } from '../../../shared/types'
import type { FeedStatus } from '../services/marketData'
import { useQuotes, useStore, type Indicators } from '../store/useStore'
import AlarmsModal from './AlarmsModal'
import { IDLE, ON } from './barLook'
import { useBarHint } from './BarHint'
import CompanyInfoButton from './CompanyInfo'
import Logo from './Logo'
import SavedCharts from './SavedCharts'
import SymbolSearch from './SymbolSearch'
import UpdateBadge from './UpdateBadge'
import { fitLevel } from '../lib/barFit'
import { indicatorsOn, SETUPS, setupOn, setupPatch, setupsOf } from '../lib/setups'
import { PATTERN_NAME } from '../../../shared/patterns'
import { usePatternsUi } from '../store/patternsUi'

/** The number beside an active button (alarms set, indicators on). */
const Count = ({ n }: { n: number }) => <span className="rounded bg-blue-400/20 px-1 text-[11px] font-semibold leading-4 text-blue-300">{n}</span>
/** Thin line between the bar's groups. */
const Sep = ({ className = '' }: { className?: string }) => <span aria-hidden className={`h-5 w-px shrink-0 bg-line ${className}`} />
const BTN = 'flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1'

/**
 * How much the bar shows: everything, compact (no logo name, Crypto/Stock tag or the source's extra text, a shorter
 * search) or icons only. Measured instead of tied to the window width, because what fits depends on the update badge,
 * the source text, a saved chart's name and the language. Sets `data-compact` / `data-icons` on the bar, which its parts
 * read as `in-data-compact:` / `in-data-icons:`. Labels never wrap or shrink, so the measured widths are exact.
 */
function useBarFit() {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const bar = ref.current!
    const show = (level: number) => (bar.toggleAttribute('data-compact', level >= 1), bar.toggleAttribute('data-icons', level >= 2))
    const fit = () => {
      const width = bar.getBoundingClientRect().width
      const level = fitLevel((level) => {
        show(level)
        bar.style.width = 'max-content'
        const need = bar.getBoundingClientRect().width
        bar.style.width = ''
        return need
      }, width)
      show(level)
    }
    let frame = 0
    const later = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    }
    // The bar's own size (window, zoom) and each part's (late fonts, the star's animation); parts that come and go are
    // watched anew. Text changes count too, also hidden ones (a shorter source text may let a fuller level fit again);
    // attributes do not, so the bar's own data-* switches cannot loop.
    const sizes = new ResizeObserver(later)
    const watch = () => {
      sizes.disconnect()
      sizes.observe(bar)
      for (const el of bar.children) sizes.observe(el)
    }
    const parts = new MutationObserver((changes) => {
      if (changes.some((c) => c.target === bar)) watch()
      later()
    })
    fit()
    watch()
    parts.observe(bar, { childList: true, subtree: true, characterData: true })
    return () => (cancelAnimationFrame(frame), sizes.disconnect(), parts.disconnect())
  }, [])
  return ref
}

/**
 * Three groups: the open symbol (search, star, company, alarms) · the chart (candle sizes, indicators, saved charts) ·
 * the app (update, data source, settings). Events are switched in the Events tab, About sits in the settings.
 */
export default function TopBar({ onOpenSettings }: { onOpenSettings: () => void }) {
  const symbol = useStore((s) => s.symbol)
  const setSymbol = useStore((s) => s.setSymbol)
  const alarmCount = useStore((s) => armedCount(s.alarms, s.symbol))
  const indicatorCount = useStore((s) => indicatorsOn(s.indicators))
  const [menuOpen, setMenuOpen] = useState(false)
  const [alarmsOpen, setAlarmsOpen] = useState(false)
  const hint = useBarHint()
  const bar = useBarFit()
  // A hint of the company button must not outlive it.
  useEffect(() => hint.close(), [symbol, hint.close])
  const alarmDetail = t('Kurs-Alarme für {symbol}', { symbol })
  const indicatorDetail = t('Indikatoren, Setups und Kerzenmuster')

  return (
    <>
    {/* Beside the bar, not in it (both fixed): the hint coming and going, and the alarm list's live price,
        need not make the bar measure itself again. */}
    {hint.tip}
    {alarmsOpen && <AlarmsModal symbol={symbol} onClose={() => setAlarmsOpen(false)} />}
    {/* Too narrow (window, zoom, long texts): first compact, then icons only (useBarFit; `in-data-compact:` /
        `in-data-icons:` here and in Logo, WatchStar, SavedCharts, UpdateBadge); below 1024 px the candle sizes also
        move into the dropdown (`max-lg:`). */}
    <header ref={bar} className="relative flex h-12 shrink-0 items-center gap-2 border-b border-line bg-panel px-3" {...hint.handlers}>
      <Logo />
      {/* Hairline in the icon's gradient under the bar. */}
      <div className="pointer-events-none absolute inset-x-0 -bottom-px h-px bg-brand opacity-40" />

      <div className="flex items-center gap-2 rounded-lg bg-bg px-2.5 py-1.5 ring-1 ring-line transition focus-within:shadow-glow focus-within:ring-accent">
        <Search size={14} className="text-muted" />
        <SymbolSearch
          value={symbol}
          onPick={setSymbol}
          placeholder={t('Symbol oder Name suchen')}
          inputClassName="w-36 in-data-compact:w-24 bg-transparent font-medium uppercase text-white outline-none placeholder:normal-case placeholder:font-normal placeholder:text-muted/60"
        />
        <span className="rounded bg-line px-1.5 text-[10px] uppercase text-muted in-data-compact:hidden">{isCrypto(symbol) ? t('Krypto') : t('Aktie')}</span>
      </div>

      <AddToWatchlist symbol={symbol} />
      {!isCrypto(symbol) && <CompanyInfoButton symbol={symbol} />}
      {/* Alarms of the open symbol (also in the watchlist's right-click menu); the number counts those still waiting. */}
      <button
        onClick={() => setAlarmsOpen(true)}
        data-hint={t('Alarme')}
        data-hint-detail={alarmDetail}
        aria-description={alarmDetail}
        aria-label={alarmCount ? `${t('Alarme')} (${alarmCount})` : t('Alarme')}
        className={`${BTN} ${alarmCount ? ON : IDLE}`}
      >
        <Bell size={15} />
        {alarmCount > 0 && <Count n={alarmCount} />}
      </button>
      <Sep />

      <TimeframePicker />
      <div className="relative">
        <button
          onClick={() => setMenuOpen((o) => !o)}
          aria-expanded={menuOpen}
          aria-label={indicatorCount ? `${t('Indikatoren')} (${indicatorCount})` : t('Indikatoren')}
          data-hint={t('Indikatoren')}
          data-hint-detail={indicatorDetail}
          aria-description={indicatorDetail}
          className={`${BTN} ${indicatorCount ? ON : IDLE}`}
        >
          <Activity size={15} />
          <span className="in-data-icons:hidden">{t('Indikatoren')}</span>
          {indicatorCount > 0 && <Count n={indicatorCount} />}
          <ChevronDown size={12} className="-ml-0.5 opacity-70" />
        </button>
        {menuOpen && <IndicatorMenu onClose={() => setMenuOpen(false)} />}
      </div>
      <SavedCharts />

      <Sep className="ml-auto" />
      <UpdateBadge />
      <FeedBadge onClick={onOpenSettings} />
      <button
        onClick={onOpenSettings}
        className="rounded-lg p-1.5 text-muted hover:bg-line hover:text-white"
        data-hint={t('Einstellungen')}
        aria-label={t('Einstellungen')}
      >
        <Settings size={16} />
      </button>
    </header>
    </>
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
        data-hint={t('Alle Kerzengrößen')}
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
const SOURCE: Record<StockSource, [dot: string, label: string, extra: string | null, hint: string]> = {
  alpaca: ['bg-up', msg('Alpaca'), null, msg('Aktienkurse über Alpaca: Echtzeit von der Börse IEX, alle 5 s. Klicken für die Einstellungen.')],
  yahoo: ['bg-muted', msg('Yahoo'), msg('verzögert'), msg('Aktienkurse alle 15 s über Yahoo Finance (nur für private Zwecke). Klicken für die Einstellungen.')],
  none: ['bg-muted', msg('Nur Krypto'), null, msg('Keine Datenquelle für Aktien gewählt. Klicken für die Einstellungen.')]
}

// dot: null keeps the source's colour; suffix after the source's name.
const FEED: Record<Exclude<FeedStatus['state'], 'off'>, [dot: string | null, suffix: () => string, hint: string]> = {
  checking: ['bg-yellow-400 animate-pulse', () => ` + Finnhub · ${t('prüfe Key …')}`, msg('API-Key wird geprüft.')],
  connecting: ['bg-yellow-400 animate-pulse', () => ` + Finnhub · ${t('verbinde …')}`, msg('Key gültig, Echtzeit-Verbindung wird aufgebaut.')],
  live: [null, () => ' + Finnhub', msg('Key gültig, Echtzeit-Verbindung aktiv.')],
  error: ['bg-down', () => ` · ${t('Finnhub-Fehler')}`, msg('Aktienkurse kommen ersatzweise über die gewählte Datenquelle.')]
}

/** Stock data source and, when a key is set, the Finnhub connection, as one dot (the worst state) and one line; opens the settings on click. */
function FeedBadge({ onClick }: { onClick: () => void }) {
  const feed = useQuotes((s) => s.feed)
  const source = useStore((s) => s.stockSource) ?? 'none'
  // Alpaca rejecting the key, Yahoo refusing every symbol, or offline (stocks.ts stockQuotes).
  const stockError = useQuotes((s) => (source === 'none' ? null : s.stockError))
  const yahooExtra = useStore((s) => s.yahooExtra)
  const [okDot, label, extra, hint] = SOURCE[source]
  const finnhub = feed.state === 'off' ? null : FEED[feed.state]
  const dot = stockError ? 'bg-down' : (finnhub?.[0] ?? okDot)
  const details = [
    t(hint),
    stockError,
    yahooExtra && t('Indizes, Rohstoffe und Börsen außerhalb der USA über Yahoo Finance (nur für private Zwecke).'),
    // Narrow, only the dot shows: the tooltip names Finnhub, whose state may be what colours it.
    finnhub && `Finnhub: ${t(finnhub[2])}`,
    feed.detail,
    feed.state === 'live' &&
      (feed.lastTrade
        ? t('Letzter Trade: {time}', { time: new Date(feed.lastTrade * 1000).toLocaleTimeString(locale()) })
        : t('Noch keine Trades empfangen (Börse evtl. geschlossen).'))
  ]
  return (
    // A pill with a frame, so it reads as a button (it opens the settings).
    <button
      onClick={onClick}
      data-hint={t('Datenquelle: {name}', { name: t(label) })}
      aria-label={t('Datenquelle: {name}', { name: t(label) })}
      data-hint-detail={details.filter(Boolean).join('\n')}
      aria-description={details.filter(Boolean).join('\n')}
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-bg px-2.5 py-0.5 text-xs text-slate-300 ring-1 ring-line hover:text-white hover:ring-accent"
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      {/* The name always stays; narrow, the rest gives way (it is in the hint); a long error text is cut. */}
      <span>
        {t(label)}
        <span className="in-data-compact:hidden">
          {extra && ` · ${t(extra)}`}
          {finnhub?.[1]()}
        </span>
      </span>
      {stockError && <span className="max-w-48 truncate text-down in-data-compact:hidden">({stockError})</span>}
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
        hint
        expanded={inWatchlist ? undefined : open}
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
  'Zeigt bekannte Kerzenmuster (Hammer, Engulfing, Morning Star, Harami, Doji, Three White Soldiers und ihre Gegenstücke) an den letzten 3 fertigen Kerzen. Fahr über das Schild oder tippe es an, um die Erklärung zu sehen. „Im Rückblick richtig“ zählt, wie oft der Kurs bei diesem Wert 5 Kerzen nach dem Muster in die angedeutete Richtung lief (Bewegungen unter einem Viertel einer üblichen Kerzenlänge zählen nicht), „ohne Muster“ dasselbe nach jedem Rückgang oder Anstieg ohne dieses Muster. Erst der Abstand zeigt, ob das Muster etwas bringt: Kräht der Hahn, scheint in 70 % der Fälle die Sonne – im Sommer aber ohnehin an 70 % der Tage. Auch „bisher besser“ kann Zufall sein, etwa jedes 20. Muster zeigt das rein zufällig.'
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
