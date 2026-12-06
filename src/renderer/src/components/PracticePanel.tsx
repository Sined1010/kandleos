import { useMemo } from 'react'
import { barZone } from '../../../shared/calendar'
import { locale, msg, t } from '../../../shared/i18n'
import { ledger, type ExitReason } from '../../../shared/practice'
import { TF_SECONDS, type Timeframe } from '../../../shared/types'
import { ask } from '../../../mobile/MessageBox'
import { accountCurrency } from '../lib/fx'
import { accountChange, deleted, hasLeft, running, tradeView } from '../lib/practice'
import { usePractice } from '../services/practice'
import { useStore } from '../store/useStore'
import { money } from './PositionCard'
import { resultColor, signedMoney, signedPct, signedR, STATE_LABEL } from './PracticeCard'

const NONE = { time: 0, close: 0 }
/** Exit reasons booked at the front's time (the end of the latest bar). */
export const AT_FRONT: ExitReason[] = ['manual', 'replayEnd', 'delete']

// Day bars and larger: the date only, read in the zone the chart reads it in (barZone; the device's zone when no tab
// knows the symbol's). An exit at the front carries the end of the last shown bar (shared/practice.ts ExitRec): shown
// with the date of the second before it, so the end of a Friday bar says Friday.
export const when = (time: number, tf: Timeframe, atFront: boolean, tabZone: string | undefined): string => {
  if (TF_SECONDS[tf] < 86400) return new Date(time * 1000).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })
  const timeZone = barZone([time], tabZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
  return new Date((atFront ? time - 1 : time) * 1000).toLocaleString(locale(), { dateStyle: 'short', timeZone })
}

/** The Practice tab beside the watchlist (replay only): balance, the trades newest booking first, and the reset. */
export default function PracticePanel(): React.JSX.Element {
  const lines = usePractice((s) => s.lines)
  const loaded = usePractice((s) => s.loaded)
  const replay = useStore((s) => s.replay)
  const posAccount = useStore((s) => s.posAccount)
  const posCurrency = useStore((s) => s.posCurrency)
  const language = useStore((s) => s.language)
  const acc = accountCurrency(posCurrency, language)
  const l = useMemo(() => ledger(lines), [lines])
  const { balance, pct } = accountChange(l, posAccount)
  const cur = l.currency ?? acc
  const start = l.currency === null ? balance : l.start
  // Closed trades only (nothing left of the position), as the journal counts them.
  const done = l.trades.filter((x) => !hasLeft(x))
  const hitRate = done.length ? Math.round((done.filter((x) => x.result > 0).length / done.length) * 100) : null
  const avgR = done.length ? done.reduce((s, x) => s + x.r, 0) / done.length : null
  // Trades of every replay tab, with that tab's front: one open elsewhere is neither missed nor "abgebrochen".
  // A deleted box's trade (booked at the next bar) neither counts as open nor blocks the reset, which books it first.
  const lives = Object.values(replay).flatMap((r) => r.trades.map((tr) => ({ tr, front: r.front, gone: deleted(r, tr) })))
  const open = lives.filter((x) => x.tr.state === 'open' && !x.gone).length
  const blocked = !loaded
    ? msg('Übungskonto nicht geladen')
    : lives.some((x) => running(x.tr) && !x.gone)
      ? msg('Erst offene Trades und Orders schließen')
      : !(posAccount && posAccount > 0)
        ? msg('Für Übungs-Trades Kontogröße im Positionsrechner eintragen')
        : null
  const reset = async () => {
    if (blocked || !posAccount) return
    if (await ask(t('Übungskonto auf {amount} zurücksetzen? Die Liste beginnt neu.', { amount: money(posAccount, acc) }), t('Zurücksetzen'), { danger: true }))
      useStore.getState().resetPractice(posAccount, acc)
  }
  return (
    <div className="flex flex-1 flex-col overflow-hidden text-xs">
      <div className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-0.5 border-b border-line px-2.5 py-2 tabular-nums">
        <span>{t('Übungskonto')}</span>
        <span className="text-right font-bold text-white">{money(balance, cur)}</span>
        <span className="text-muted">{t('seit Start')}</span>
        <span className="text-right" style={{ color: resultColor(balance - start, signedMoney(balance - start, cur)) }}>
          {signedMoney(balance - start, cur)} ({signedPct(pct)})
        </span>
        <span className="text-muted">{t('Offene Trades')}</span>
        <span className="text-right">{open}</span>
        <span className="text-muted">{t('Trefferquote')}</span>
        <span className="text-right">{hitRate === null ? '–' : `${hitRate} %`}</span>
        <span className="text-muted">{t('Schnitt je Trade')}</span>
        <span className="text-right">{avgR === null ? '–' : signedR(avgR)}</span>
      </div>
      <div className="flex-1 overflow-y-auto">
        {!l.trades.length && <div className="px-2.5 py-3 text-muted">{t('Noch keine Übungs-Trades')}</div>}
        {l.trades.map((b) => {
          const live = lives.find((x) => x.tr.id === b.open.id)
          const v = tradeView(b, live?.tr, live?.front ?? NONE)
          const n = b.exits.length
          const last = b.exits.at(-1)
          const zone = Object.values(replay).find((r) => r.symbol === b.open.symbol)?.timeZone
          const note = [
            when(last?.time ?? b.open.time, b.open.tf, !!last && AT_FRONT.includes(last.reason), zone),
            // Sold or bought back by hand (all or part), as the card's buttons say.
            b.exits.some((e) => e.reason === 'manual') && (b.open.type === 'long' ? t('verkauft') : t('zurückgekauft')),
            n > 1 && t('{n} Ausstiege', { n }),
            (v.state === 'open' || v.state === 'aborted') && t(STATE_LABEL[v.state])
          ].filter(Boolean)
          return (
            <div key={b.open.id} className="grid grid-cols-[1fr_auto] gap-x-2 border-b border-line/60 px-2.5 py-1.5 tabular-nums">
              <span className="truncate text-slate-200">
                {b.open.symbol} {b.open.type === 'long' ? 'Long' : 'Short'}
              </span>
              <span className="text-right" style={{ color: resultColor(v.result, signedMoney(v.result, b.open.currency)) }}>
                {signedMoney(v.result, b.open.currency)}
              </span>
              <span className="truncate text-muted">{note.join(' · ')}</span>
              <span className="text-right text-muted">{signedR(v.r)}</span>
            </div>
          )
        })}
      </div>
      <div className="flex flex-col items-start gap-1 border-t border-line px-2.5 py-2">
        <button
          onClick={() => useStore.getState().setJournalOpen(true)}
          className="rounded border border-line px-2 py-0.5 text-slate-300 hover:bg-line hover:text-white"
        >
          {t('Journal öffnen')}
        </button>
        <button
          onClick={reset}
          disabled={!!blocked}
          className="rounded border border-line px-2 py-0.5 text-slate-300 enabled:hover:bg-line enabled:hover:text-white disabled:opacity-40"
        >
          {t('Übungskonto zurücksetzen')}
        </button>
        {blocked && <span className="text-muted">{t(blocked)}</span>}
      </div>
    </div>
  )
}
