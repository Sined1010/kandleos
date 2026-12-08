import { X } from 'lucide-react'
import { useState } from 'react'
import { locale, msg, t } from '../../../shared/i18n'
import { parsePlainDecimal } from '../lib/format'
import { openRest, partQty, tradeView, unitsOf, type BoxPractice, type Front, type PracticeTrade } from '../lib/practice'
import { THEME } from '../lib/theme'
import { money, RISKS, symbolOf } from './PositionCard'

/** What a practice box and its card say about its trade (show with t()). */
export const STATE_LABEL = {
  waiting: msg('wartet'),
  open: msg('offen'),
  closed: msg('gebucht'),
  cancelled: msg('verfallen'),
  aborted: msg('abgebrochen')
} as const

// A value that rounds to zero ("0,0", "0,00 €") gets no sign, and no colour.
const nonZero = (shown: string) => /[1-9]/.test(shown)
const signed = (v: number, shown: string) => `${nonZero(shown) ? (v >= 0 ? '+' : '−') : ''}${shown}`
const one = (v: number) => Math.abs(v).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const signedMoney = (v: number, code: string): string => signed(v, money(Math.abs(v), code))
export const signedPct = (v: number): string => signed(v, `${one(v)} %`)
export const signedR = (v: number): string => signed(v, `${one(v)} R`)
export const resultColor = (v: number, shown?: string): string | undefined =>
  shown !== undefined && !nonZero(shown) ? undefined : v > 0 ? THEME.up : v < 0 ? THEME.down : undefined

type Unit = 'qty' | 'pct' | 'money'
// The part field's last unit, for this session only (not stored).
let lastUnit: Unit = 'qty'
// Plain digits, no grouping: the field's text parses back to the same number.
const plain = (v: number) => new Intl.NumberFormat(locale(), { useGrouping: false, maximumFractionDigits: 6 }).format(v)
const chip = 'rounded border px-2 py-0.5 tabular-nums disabled:opacity-40'
const idle = 'border-line text-slate-300 enabled:hover:bg-line enabled:hover:text-white'

/**
 * Sell all or part of an open trade at the front's close (a short buys back). The % buttons fill the field in its unit;
 * the amount is turned into units when confirmed, at the close then.
 */
function SellControls({ trade, front, currency, back, onSell }: { trade: PracticeTrade; front: Front; currency: string; back: boolean; onSell: (qty?: number) => void }) {
  const [unit, setUnit] = useState(lastUnit)
  const [text, setText] = useState('')
  const [zero, setZero] = useState(false)
  const fill = trade.fill!
  const long = trade.type === 'long'
  const qtyOf = (v: number, u: Unit) => partQty(openRest(trade), v, u, front.close, fill.factor, fill.rate, trade.sizing.step)
  const pick = (pct: number) => {
    const q = qtyOf(pct, 'pct')
    // Money rounded up to the cent, so it turns back into the same units.
    setText(plain(unit === 'pct' ? pct : unit === 'qty' ? q : Math.ceil(((q * front.close) / fill.factor / fill.rate) * 100) / 100))
    setZero(false)
  }
  const sell = () => {
    const v = parsePlainDecimal(text)
    const q = v === null ? 0 : qtyOf(v, unit)
    setZero(!(q > 0))
    if (!(q > 0)) return
    setText('')
    onSell(q)
    // Space/←/→ go back to the replay (its keys skip a focused field).
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  const units: [Unit, string][] = [['qty', t('Stück')], ['pct', '%'], ['money', symbolOf(currency)]]
  return (
    <div className="flex flex-col gap-1.5 pt-1">
      <button disabled={back} onClick={() => onSell()} className="w-max rounded bg-brand px-2.5 py-1 font-semibold text-white enabled:hover:brightness-110 disabled:opacity-40">
        {long ? t('Alles verkaufen') : t('Alles zurückkaufen')}
      </button>
      <div className="mt-1 border-t border-line pt-1.5 text-muted">{long ? t('Teil verkaufen') : t('Teil zurückkaufen')}</div>
      <div className="flex items-center gap-1.5">
        {[25, 50, 75].map((pct) => (
          <button key={pct} disabled={back} onClick={() => pick(pct)} className={`${chip} ${idle}`}>
            {pct} %
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          inputMode="decimal"
          disabled={back}
          value={text}
          aria-label={t('Menge')}
          onChange={(e) => {
            setText(e.target.value)
            setZero(false)
          }}
          onKeyDown={(e) => e.key === 'Enter' && sell()}
          className="w-20 rounded bg-bg px-1.5 py-0.5 text-right tabular-nums text-slate-100 outline-none ring-1 ring-line focus:ring-accent disabled:opacity-40"
        />
        <div role="group" aria-label={t('Einheit')} className="flex">
          {units.map(([u, label]) => (
            <button
              key={u}
              disabled={back}
              aria-pressed={u === unit}
              onClick={() => {
                lastUnit = u
                setUnit(u)
                setText('')
                setZero(false)
              }}
              className={`border px-2 py-0.5 first:rounded-l last:rounded-r disabled:opacity-40 ${u === unit ? 'border-brand bg-brand text-white' : idle}`}
            >
              {label}
            </button>
          ))}
        </div>
        <button disabled={back || text.trim() === ''} onClick={sell} className={`${chip} ${idle}`}>
          {long ? t('Verkaufen') : t('Zurückkaufen')}
        </button>
      </div>
      {zero && <div className="text-amber-500">{t('Ergibt 0 Stück – nichts ausgeführt')}</div>}
    </div>
  )
}

const panel = 'max-w-full rounded-lg bg-panel/90 px-3.5 py-3 text-xs text-slate-200 shadow-glow ring-1 ring-accent/40 backdrop-blur'

/**
 * The selected box in replay: its practice trade (state, units, entry, price now, result so far, its end), or why a box
 * drawn there is no order. Nothing for a plain box with no reason.
 */
export default function PracticeCard(p: {
  type: 'long' | 'short'
  practice: BoxPractice | null
  front: Front
  /** Account currency of the practice account (or the calculator's before the first booking). */
  currency: string
  /** orderBlock's reason (German key) for a box without a trade. */
  reason: string | null
  back: boolean
  until?: number
  fmt: (price: number) => string
  dateLabel: (time: number) => string
  onEnd: () => void
  onNoEnd: () => void
  /** Sells (buys back) `qty` of the open trade at the front's close; undefined = all. */
  onSell: (qty?: number) => void
  /** A waiting order: what it would buy now (lib/practice orderPreview) and its risk per trade in %. */
  preview?: { qty: number; risk: number; riskPct: number }
  onRisk: (riskPct: number) => void
}): React.JSX.Element | null {
  if (!p.practice) return p.reason ? <div className={`${panel} w-max text-muted`}>{t(p.reason)}</div> : null
  const { live, booked } = p.practice
  const view = tradeView(booked, live, p.front)
  const fill = live?.fill ?? booked?.open
  const cur = fill?.currency ?? p.currency
  const rest = unitsOf(p.practice)
  const units = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: 6 })
  const running = live?.state === 'waiting' || live?.state === 'open'
  const dot = view.state === 'open' ? THEME.up : view.state === 'waiting' ? '#f59e0b' : '#64748b'
  const end = 'rounded border border-dashed border-violet-400 px-1.5 py-0.5 text-violet-200 enabled:hover:border-solid enabled:hover:bg-violet-500/25 disabled:opacity-40'
  return (
    <div className={`${panel} flex w-max min-w-64 flex-col gap-1`}>
      <div className="flex items-center gap-3">
        <span className="font-semibold">
          <span style={{ color: dot }}>●</span> <span className="capitalize">{t(STATE_LABEL[view.state])}</span> · {p.type === 'long' ? 'Long' : 'Short'}
        </span>
        {rest !== undefined && (
          <span className="ml-auto tabular-nums">
            {t('{n} Stück', { n: live?.state === 'open' && live.sold > 0 && fill ? `${units(rest)} / ${units(fill.qty)}` : units(rest) })}
          </span>
        )}
      </div>
      <div className="tabular-nums">
        {t('Einstieg')} {p.fmt(fill?.price ?? live?.entry ?? 0)} · {t('jetzt {price}', { price: p.fmt(p.front.close) })}
      </div>
      {live?.state === 'waiting' && p.preview && (
        <div className="flex items-center gap-1.5 tabular-nums">
          {p.preview.qty > 0 ? (
            <span>{t('ca. {n} Stück · Risiko {risk}', { n: units(p.preview.qty), risk: money(p.preview.risk, cur) })}</span>
          ) : (
            <span className="text-amber-500">{t('Jetzt ergäbe das 0 Stück – die Order würde verfallen')}</span>
          )}
          <span role="group" aria-label={t('Risiko je Trade in %')} className="ml-auto flex gap-1">
            {(RISKS.includes(p.preview.riskPct) ? RISKS : [...RISKS, p.preview.riskPct].sort((a, b) => a - b)).map((r) => (
              <button
                key={r}
                disabled={p.back}
                aria-pressed={r === p.preview!.riskPct}
                onClick={() => p.onRisk(r)}
                className={`${chip} ${r === p.preview!.riskPct ? 'border-brand bg-brand text-white' : idle}`}
              >
                {r.toLocaleString(locale())} %
              </button>
            ))}
          </span>
        </div>
      )}
      {fill && (
        <div className="tabular-nums">
          {view.state === 'open' ? t('Ergebnis bisher') : t('Ergebnis')}{' '}
          <span style={{ color: resultColor(view.result) }}>
            {signedMoney(view.result, cur)} ({signedR(view.r)})
          </span>
        </div>
      )}
      {live?.zero && <div className="text-amber-500">{t('Stückzahl wäre 0 – Order verfällt')}</div>}
      {live?.state === 'open' && live.fill && <SellControls key={live.id} trade={live} front={p.front} currency={cur} back={p.back} onSell={p.onSell} />}
      {running && (
        <div className="flex items-center gap-1.5 pt-1">
          {p.until !== undefined ? (
            <span className="flex items-center gap-1 rounded border border-dashed border-violet-400 px-1.5 py-0.5 tabular-nums text-violet-200">
              {t('bis {date}', { date: p.dateLabel(p.until) })}
              <button disabled={p.back} aria-label={t('Ende entfernen')} data-hint={t('Ende entfernen')} onClick={p.onNoEnd} className="text-muted enabled:hover:text-white disabled:opacity-40">
                <X size={12} />
              </button>
            </span>
          ) : (
            <button disabled={p.back} onClick={p.onEnd} data-hint={t('Ende setzen')} aria-label={`${t('ohne Ende')} · ${t('Ende setzen')}`} className={end}>
              {t('ohne Ende')}
            </button>
          )}
          {p.back && <span className="text-amber-500">{t('Zum Handeln bis zur letzten Kerze vorgehen')}</span>}
        </div>
      )}
    </div>
  )
}
