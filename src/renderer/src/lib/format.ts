import { locale } from '../../../shared/i18n.ts'

/** Whole coins without sign, e.g. exchange flows: "23.581". */
export const wholeCoins = (v: number): string => Math.round(Math.abs(v)).toLocaleString(locale())

export const formatPrice = (p: number): string =>
  p.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: p < 1 ? 6 : p < 10 ? 4 : 2 })

/** A number text with a decimal point (toFixed, the chart library) in the UI language: "1,23" in German. No thousands separator. */
export const decimal = (s: string): string => (locale() === 'de-DE' ? s.replace('.', ',') : s)

/** toFixed in the UI language: fixed(1.5, 2) is "1,50" in German, "1.50" in English. */
export const fixed = (v: number, digits: number): string => decimal(v.toFixed(digits))

/** "+1.23%" style change, as in the watchlist. */
export const formatChange = (pct: number): string => `${pct >= 0 ? '+' : ''}${fixed(pct, 2)}%`

/** Error text from the main process without Electron's "Error invoking remote method 'x': Error: " prefix. */
export const ipcError = (e: unknown): string => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Typed positive number; null = invalid. grouped: "10.000" is 10000 (thousands), otherwise such text is invalid. */
export function parseDecimal(text: string, grouped: boolean): number | null {
  const s = text.trim()
  if (/^\d{1,3}([.,' ]\d{3})+$/.test(s)) return grouped ? Number(s.replace(/[.,' ]/g, '')) : null
  return /^(\d+[.,]?\d*|[.,]\d+)$/.test(s) ? Number(s.replace(',', '.')) : null
}

/** Typed rate: plain decimal, no thousands rule ("0,857" and "1.134" are decimals). Null = invalid; the caller checks > 0. */
export function parsePlainDecimal(text: string): number | null {
  const s = text.trim()
  if (!/^(\d+[.,]?\d*|[.,]\d+)$/.test(s)) return null
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
