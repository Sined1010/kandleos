import { cryptoQuoteAsset, isCrypto, stockRoute, type StockSource } from '../../../shared/types.ts'
import type { Lang } from '../../../shared/i18n.ts'

export const ACCOUNT_CURRENCIES = ['EUR', 'USD', 'CHF', 'GBP'] as const
export type AccountCurrency = (typeof ACCOUNT_CURRENCIES)[number]
export interface FxRate {
  rate: number
  source: 'Binance' | 'Yahoo'
  at: number // ms
}

/** null means "by language", derived on read. */
export const accountCurrency = (stored: AccountCurrency | null, lang: Lang): AccountCurrency =>
  stored ?? (lang === 'de' ? 'EUR' : 'USD')

export type PriceCurrency = { code: string; factor: number; stable?: string }

const MINOR: Record<string, string> = { GBp: 'GBP', ZAc: 'ZAR', ILA: 'ILS' }

export function priceCurrency(symbol: string, metaCurrency: string): PriceCurrency | 'unknown' | 'notTradable' {
  if (/\^|=F|=X/.test(symbol)) return 'notTradable'
  if (isCrypto(symbol)) {
    const q = cryptoQuoteAsset(symbol)
    return ['USDT', 'USDC', 'FDUSD'].includes(q) ? { code: 'USD', factor: 1, stable: q } : { code: q, factor: 1 }
  }
  if (!metaCurrency) return 'unknown'
  const main = MINOR[metaCurrency]
  return main ? { code: main, factor: 100 } : { code: metaCurrency, factor: 1 }
}

export const pairKey = (acc: string, code: string): string => `${acc}${code}`

export type FxSource = { kind: 'binance'; invert: boolean } | { kind: 'yahoo'; symbol: string } | null

export function fxSource(
  acc: AccountCurrency,
  code: string,
  stockSource: StockSource | null,
  yahooExtra: boolean
): FxSource {
  if (acc === code) return null
  if ((acc === 'EUR' && code === 'USD') || (acc === 'USD' && code === 'EUR')) return { kind: 'binance', invert: acc === 'USD' }
  if (['BTC', 'ETH', 'BNB'].includes(code)) return null
  const symbol = `${acc}${code}=X`
  return stockRoute(stockSource, yahooExtra, symbol) === 'yahoo' ? { kind: 'yahoo', symbol } : null
}

export interface PositionPrefs {
  posAccount: number | null
  posCurrency: AccountCurrency | null
  posRiskPct: number
  posFee: number
  posSpread: number // %, half of it worsens each practice fill
  posFractional: boolean
  fxRates: Record<string, FxRate>
  fxManual: Record<string, number>
}

export type PositionSetup =
  | { kind: 'off' }
  | { kind: 'blocked'; reason: 'unknown' | 'notTradable' }
  | { kind: 'noRate'; acc: AccountCurrency; code: string; pair: string }
  | {
      kind: 'ready'
      acc: AccountCurrency
      code: string
      factor: number
      stable?: string
      rate: number
      rateFrom: 'same' | 'manual' | FxRate
      account: number
      riskPct: number
      fee: number
      spread: number
      step: number
    }

export function positionSetup(symbol: string, metaCurrency: string, lang: Lang, p: PositionPrefs): PositionSetup {
  const account = p.posAccount
  if (account == null || !(account > 0)) return { kind: 'off' }
  const pc = priceCurrency(symbol, metaCurrency)
  if (pc === 'unknown' || pc === 'notTradable') return { kind: 'blocked', reason: pc }
  const acc = accountCurrency(p.posCurrency, lang)
  const pair = pairKey(acc, pc.code)
  const stored = p.fxRates[pair]
  const manual = p.fxManual[pair]
  // Stored Binance rates are already turned into the `rate` direction by the fetch.
  const [rate, rateFrom]: [number, 'same' | 'manual' | FxRate] =
    acc === pc.code ? [1, 'same'] : stored ? [stored.rate, stored] : manual ? [manual, 'manual'] : [0, 'same']
  if (!rate) return { kind: 'noRate', acc, code: pc.code, pair }
  return {
    kind: 'ready',
    acc,
    code: pc.code,
    factor: pc.factor,
    ...(pc.stable ? { stable: pc.stable } : {}),
    rate,
    rateFrom,
    account,
    riskPct: p.posRiskPct,
    fee: p.posFee,
    spread: p.posSpread,
    step: isCrypto(symbol) ? 0.000001 : p.posFractional ? 0.001 : 1
  }
}

export type FxNeed = { pair: string; source: Exclude<FxSource, null> }

/** The privacy promise: a rate is fetched only when this returns non-null. A stored rate changes nothing. */
export function fxNeed(
  symbol: string,
  metaCurrency: string,
  lang: Lang,
  p: PositionPrefs,
  stockSource: StockSource | null,
  yahooExtra: boolean,
  hasBox: boolean
): FxNeed | null {
  if (!hasBox || p.posAccount == null || !(p.posAccount > 0)) return null
  const pc = priceCurrency(symbol, metaCurrency)
  if (pc === 'unknown' || pc === 'notTradable') return null
  const acc = accountCurrency(p.posCurrency, lang)
  if (acc === pc.code) return null
  const source = fxSource(acc, pc.code, stockSource, yahooExtra)
  return source ? { pair: pairKey(acc, pc.code), source } : null
}

export const toRate = (price: number, source: Exclude<FxSource, null>): number =>
  source.kind === 'binance' && source.invert ? 1 / price : price

const isObj = (x: unknown): x is Record<string, never> => typeof x === 'object' && x !== null && !Array.isArray(x)

const isPos = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0
const validRate = (x: unknown): boolean => {
  if (!isObj(x)) return false
  const r = x as Record<string, unknown>
  return isPos(r.rate) && typeof r.at === 'number' && Number.isFinite(r.at) && (r.source === 'Binance' || r.source === 'Yahoo')
}

/** Persisted position fields of a broken file fall back to their defaults (a wrong kind would crash positionSetup in render). */
export function cleanPositionPrefs(p: Partial<Record<keyof PositionPrefs, unknown>>): PositionPrefs {
  return {
    posAccount: typeof p.posAccount === 'number' && p.posAccount > 0 ? p.posAccount : null,
    posCurrency: ACCOUNT_CURRENCIES.find((c) => c === p.posCurrency) ?? null,
    posRiskPct: typeof p.posRiskPct === 'number' && p.posRiskPct > 0 && p.posRiskPct <= 100 ? p.posRiskPct : 1,
    posFee: typeof p.posFee === 'number' && p.posFee >= 0 ? p.posFee : 0,
    posSpread: typeof p.posSpread === 'number' && p.posSpread >= 0 && p.posSpread <= 10 ? p.posSpread : 0,
    posFractional: typeof p.posFractional === 'boolean' ? p.posFractional : false,
    fxRates: isObj(p.fxRates) ? Object.fromEntries(Object.entries(p.fxRates).filter(([, v]) => validRate(v))) as Record<string, FxRate> : {},
    fxManual: isObj(p.fxManual) ? Object.fromEntries(Object.entries(p.fxManual).filter(([, v]) => isPos(v))) as Record<string, number> : {}
  }
}
