import { ChevronDown, ChevronUp, Settings, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { locale, t } from '../../../shared/i18n'
import { pairKey, type PositionSetup } from '../lib/fx'
import { parsePlainDecimal } from '../lib/format'
import { IS_MOBILE } from '../lib/platform'
import type { SizeResult } from '../lib/positionBox'
import { THEME } from '../lib/theme'
import { useStore } from '../store/useStore'
import PositionSettings from './PositionSettings'

export const RISKS = [0.5, 1, 2]

// Intl accepts any three letters as a currency; a wrong one still falls back to number + code.
// small: amounts below 1 (a price in BTC) keep 4 significant digits instead of rounding to 0.
export function money(v: number, code: string, whole = false, small = false): string {
  const digits = small && v !== 0 && Math.abs(v) < 1 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 2 }
  try {
    return new Intl.NumberFormat(locale(), { style: 'currency', currency: code, ...digits, ...(whole && { minimumFractionDigits: 0 }) }).format(v)
  } catch {
    return `${v.toLocaleString(locale(), digits)} ${code}`
  }
}

export const symbolOf = (code: string): string => {
  try {
    return new Intl.NumberFormat(locale(), { style: 'currency', currency: code }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? code
  } catch {
    return code
  }
}

const omit = <T,>(o: Record<string, T>, k: string): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([key]) => key !== k))

const num = (v: number, digits = 2): string => v.toLocaleString(locale(), { maximumFractionDigits: digits })

// Rates: 4 decimals, but small ones (ETH in BTC) keep 4 significant digits.
const rateText = (v: number): string => v.toLocaleString(locale(), Math.abs(v) < 1 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 4 })

function clock(ms: number): string {
  const d = new Date(ms)
  const now = new Date()
  const today = d.toDateString() === now.toDateString()
  const date = d.getFullYear() === now.getFullYear() ? { day: '2-digit', month: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' }
  return d.toLocaleString(locale(), today ? { hour: '2-digit', minute: '2-digit' } : { ...date, hour: '2-digit', minute: '2-digit' } as Intl.DateTimeFormatOptions)
}

// Phone: the touch sizes of the bar below the card.
const SMALL = IS_MOBILE ? 'min-w-9 py-1.5 text-sm' : 'py-0.5'

/** Manual rate for a pair without an automatic source; stored on Enter or blur (not per key: "1" would already count). */
function RateInput({ acc, code, pair, placeholder = '?', onDone }: { acc: string; code: string; pair: string; placeholder?: string; onDone?: () => void }) {
  const [text, setText] = useState('')
  const parsed = parsePlainDecimal(text)
  const bad = text.trim() !== '' && !(parsed !== null && parsed > 0)
  // `pair` is fixed per instance (the parent keys it): the unmount save cannot hit another pair.
  // The manual value replaces the old automatic one in the same write.
  const save = (): boolean => {
    if (parsed === null || !(parsed > 0)) return false
    useStore.setState((s) => ({ fxManual: { ...s.fxManual, [pair]: parsed }, fxRates: omit(s.fxRates, pair) }))
    return true
  }
  const commit = (): void => {
    // After Escape a following blur (also when the input is removed) must not save the typed text.
    if (cancelled.current) return
    if (save()) onDone?.()
    else if (text.trim() === '') onDone?.()
  }
  // The phone may unmount the card before blur: a valid pending value is kept then too.
  const pending = useRef(save)
  pending.current = save
  const cancelled = useRef(false)
  useEffect(() => () => void (cancelled.current || pending.current()), [])
  return (
    <label className="flex items-center gap-1.5">
      <span>1 {acc} =</span>
      <input
        value={text}
        inputMode="decimal"
        placeholder={placeholder}
        aria-label={t('Umrechnungskurs')}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          else if (e.key === 'Escape') {
            e.stopPropagation()
            cancelled.current = true
            if (onDone) onDone()
            else {
              // No rate yet: Escape clears the field (blur runs synchronously and skips the save), the input stays usable.
              e.currentTarget.blur()
              cancelled.current = false
              setText('')
            }
          }
        }}
        aria-invalid={bad}
        className={`w-24 rounded bg-bg px-1.5 ${SMALL} tabular-nums text-slate-100 outline-none ring-1 ${bad ? 'ring-down' : 'ring-line focus:ring-accent'}`}
      />
      <span>{code}</span>
    </label>
  )
}

function Value({ label, big, color, sub }: { label: string; big: string; color?: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-muted">{label}</span>
      <span className="text-base font-bold tabular-nums" style={{ color }}>
        {big}
      </span>
      {sub && <span className="text-muted tabular-nums">{sub}</span>}
    </div>
  )
}

/**
 * Position size for the selected long/short box: the units, stake, and what the stop and the target cost or bring.
 * `settings`: shows the account, risk and fee fields in its place (opened by the box's gear or the "off" note).
 */
export default function PositionCard({ type, setup, size, loading = false, settings = false, onSettings }: { type: 'long' | 'short'; setup: PositionSetup; size: SizeResult | null; loading?: boolean; settings?: boolean; onSettings: (open: boolean) => void }) {
  const account = useStore((s) => s.posAccount)
  const riskPct = useStore((s) => s.posRiskPct)
  const fee = useStore((s) => s.posFee)
  const compact = useStore((s) => s.posCompact)
  const [editing, setEditing] = useState(false)
  const curPair = 'acc' in setup ? pairKey(setup.acc, setup.code) : ''
  useEffect(() => setEditing(false), [curPair])
  const panel = `max-w-full rounded-lg bg-panel/90 text-xs text-slate-200 shadow-glow ring-1 ring-accent/40 backdrop-blur ${IS_MOBILE ? 'px-3 py-2.5' : 'px-3.5 py-3'}`
  const frame = `${panel} ${IS_MOBILE ? 'w-[calc(100vw-16px)]' : 'w-[560px]'}`
  const gear = (
    <button onClick={() => onSettings(true)} aria-label={t('Positionsgröße')} data-hint={t('Positionsgröße')} className={`flex items-center justify-center rounded ${IS_MOBILE ? 'h-9 w-9' : 'h-6 w-6'} text-muted hover:bg-line hover:text-white`}>
      <Settings size={IS_MOBILE ? 18 : 14} />
    </button>
  )
  // Notes are only as wide as their text; the gear stays reachable (e.g. to clear the capital).
  const note = (text: string) => (
    <div className={`${panel} flex w-max items-center gap-2 text-muted`}>
      {text}
      {gear}
    </div>
  )

  if (settings)
    return (
      <div className={`${panel} ${IS_MOBILE ? 'max-h-[50vh] w-[calc(100vw-16px)] overflow-y-auto' : 'w-80'}`}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[13px] font-bold">{t('Positionsgröße')}</span>
          <button onClick={() => onSettings(false)} aria-label={t('Schließen')} data-hint={t('Schließen')} className={`flex items-center justify-center rounded px-1 ${IS_MOBILE ? 'h-9 min-w-9' : 'py-0.5'} text-muted hover:bg-line hover:text-white`}>
            <X size={IS_MOBILE ? 18 : 14} />
          </button>
        </div>
        <PositionSettings />
      </div>
    )
  if (setup.kind === 'off')
    return (
      <button onClick={() => onSettings(true)} className={`${panel} flex w-max items-center gap-2 text-left text-muted hover:text-white`}>
        {t('Positionsgröße: Gesamtkapital eintragen')}
        <Settings size={IS_MOBILE ? 18 : 14} aria-hidden />
      </button>
    )
  if (setup.kind === 'blocked') {
    if (setup.reason === 'notTradable') return note(t('Kein direkt kaufbarer Wert'))
    // The currency is '' while the candles load: no hint yet.
    return loading ? null : note(t('Währung des Werts unbekannt'))
  }

  const risks = RISKS.includes(riskPct) ? RISKS : [...RISKS, riskPct].sort((a, b) => a - b)
  const sideName = type === 'long' ? 'Long' : 'Short'
  const acc = setup.acc
  const rateLine =
    setup.kind === 'ready' && setup.rateFrom !== 'same'
      ? `${t('Wechselkurs')} 1 ${symbolOf(acc)} = ${rateText(setup.rate)} ${symbolOf(setup.code)} (${setup.rateFrom === 'manual' ? t('von Hand') : `${setup.rateFrom.source}, ${clock(setup.rateFrom.at)}`})`
      : ''

  const pair = curPair
  // A manual rate, or an automatic one from before today (fetch failed): can be replaced.
  const canChange = setup.kind === 'ready' && (setup.rateFrom === 'manual' || (setup.rateFrom !== 'same' && new Date(setup.rateFrom.at).toDateString() !== new Date().toDateString()))
  // The old rate stays in use until a new valid one is entered.
  const rateRow = (
    <>
      {rateLine}
      {canChange && editing && (
        <span className="ml-2 inline-flex">
          <RateInput key={pair} acc={acc} code={setup.code} pair={pair} placeholder={rateText(setup.kind === 'ready' ? setup.rate : 0)} onDone={() => setEditing(false)} />
        </span>
      )}
      {canChange && !editing && (
        <button onClick={() => setEditing(true)} className={`ml-2 rounded border border-line px-1.5 ${SMALL} text-slate-300 hover:bg-line hover:text-white`}>
          {t('Kurs ändern')}
        </button>
      )}
    </>
  )

  // Folded: only the header row, as wide as it needs.
  return (
    <div className={`${compact ? `${panel} w-max` : frame} flex flex-col gap-2`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-bold">{t('Position · {side}', { side: sideName })}</span>
        <span className="text-muted">{t('Kapital {amount}', { amount: money(account ?? 0, acc, true) })}</span>
        <span className="ml-auto text-muted">{t('Risiko')}</span>
        {risks.map((r) => (
          <button
            key={r}
            aria-pressed={r === riskPct}
            onClick={() => useStore.setState({ posRiskPct: r })}
            className={`rounded border px-2 ${SMALL} tabular-nums ${r === riskPct ? 'border-brand bg-brand text-white' : 'border-line text-slate-300 hover:bg-line hover:text-white'}`}
          >
            {num(r)} %
          </button>
        ))}
        {gear}
        <button
          onClick={() => useStore.setState({ posCompact: !compact })}
          aria-label={compact ? t('Aufklappen') : t('Zuklappen')}
          data-hint={compact ? t('Aufklappen') : t('Zuklappen')}
          aria-expanded={!compact}
          className={`-ml-1 flex items-center justify-center rounded ${IS_MOBILE ? 'h-9 w-9' : 'h-6 w-6'} text-muted hover:bg-line hover:text-white`}
        >
          {compact ? <ChevronUp size={IS_MOBILE ? 18 : 14} /> : <ChevronDown size={IS_MOBILE ? 18 : 14} />}
        </button>
      </div>
      {compact ? null : setup.kind === 'noRate' ? (
        <div className="flex flex-wrap items-center gap-2 text-muted">
          <RateInput key={setup.pair} acc={acc} code={setup.code} pair={setup.pair} />
        </div>
      ) : !size || 'reason' in size ? (
        <div className="text-muted">
          {size?.reason === 'account' ? t('Kapital reicht nicht für 1 Stück') : t('Risiko reicht nicht für 1 Stück')}
          {rateLine && <div>{rateRow}</div>}
        </div>
      ) : (
        <>
          <div className={`grid gap-3 ${IS_MOBILE ? 'grid-cols-2' : 'grid-cols-4'}`}>
            <Value label={t('Stückzahl')} big={num(size.qty, 6)} />
            <Value label={t('Einsatz')} big={money(size.stake, acc)} sub={setup.code !== acc ? money(size.stakeQuote, setup.code, false, true) : undefined} />
            <Value label={t('Am Stop')} big={`−${money(size.atStop, acc)}`} color={THEME.down} sub={t('{pct} % vom Kapital', { pct: num(size.atStopPct) })} />
            <Value
              label={t('Am Ziel')}
              big={`${size.atTarget >= 0 ? '+' : '−'}${money(Math.abs(size.atTarget), acc)}`}
              color={size.atTarget >= 0 ? THEME.up : THEME.down}
              sub={t('{pct} % vom Kapital', { pct: num(Math.abs(size.atTargetPct)) })}
            />
          </div>
          <div className="text-muted">
            {[
              setup.step >= 1 ? t('ganze Stück, abgerundet') : t('Bruchstücke'),
              size.capped && t('begrenzt durch Gesamtkapital'),
              fee > 0 && t('inkl. {fee} Gebühr', { fee: money(2 * fee, acc) })
            ]
              .filter(Boolean)
              .map((x, i) => (
                <span key={i} className="whitespace-nowrap">
                  {i > 0 && ' · '}
                  {x}
                </span>
              ))}
            {rateLine && ' · '}
            {rateRow}
            {setup.stable && <span className="whitespace-nowrap"> · {t('{stable} ≈ USD', { stable: setup.stable })}</span>}
          </div>
        </>
      )}
    </div>
  )
}
