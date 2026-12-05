import { useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { fxNeed, toRate, type FxNeed, type PositionPrefs } from '../lib/fx'
import { useStore } from '../store/useStore'
import { binancePrice } from './marketData'

// Last attempt per pair and source (also failed ones): a symbol switch must not refetch at once after an error.
const lastTry = new Map<string, number>()

/** Fetches the account/price currency rate, only while fxNeed() says so (privacy promise), then every 5 min. */
export function useFxFetch(symbol: string, metaCurrency: string, hasBox: boolean): void {
  const lang = useStore((s) => s.language)
  const stockSource = useStore((s) => s.stockSource)
  const yahooExtra = useStore((s) => s.yahooExtra)
  // fxRates/fxManual are left out on purpose: fxNeed ignores them and our own write must not re-run the effect.
  const prefs = useStore(
    useShallow((s) => ({ posAccount: s.posAccount, posCurrency: s.posCurrency, posRiskPct: s.posRiskPct, posFee: s.posFee, posSpread: s.posSpread, posFractional: s.posFractional }))
  )
  const need = fxNeed(symbol, metaCurrency, lang, { ...prefs, fxRates: {}, fxManual: {} } as PositionPrefs, stockSource, yahooExtra, hasBox)
  const pair = need?.pair ?? ''
  const sourceKey = need ? JSON.stringify(need.source) : ''

  useEffect(() => {
    if (!pair) return
    const source = JSON.parse(sourceKey) as FxNeed['source']
    let cancelled = false
    const key = pair + '|' + sourceKey
    const run = async (): Promise<void> => {
      lastTry.set(key, Date.now())
      try {
        const p = source.kind === 'binance' ? await binancePrice('EURUSDT') : (await window.api.stockQuotes([source.symbol])).quotes[source.symbol]?.price
        if (cancelled || p == null || !Number.isFinite(p) || !(p > 0)) return
        const fx = { rate: toRate(p, source), source: source.kind === 'binance' ? ('Binance' as const) : ('Yahoo' as const), at: Date.now() }
        useStore.setState((s) => ({ fxRates: { ...s.fxRates, [pair]: fx } }))
      } catch {
        // keep the old rate, no message
      }
    }
    // A symbol switch re-runs this effect: a fresh stored rate is not fetched again.
    const at = Math.max(useStore.getState().fxRates[pair]?.at ?? 0, lastTry.get(key) ?? 0)
    if (Date.now() - at >= 5 * 60_000) void run()
    const id = setInterval(run, 5 * 60_000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [pair, sourceKey])
}
