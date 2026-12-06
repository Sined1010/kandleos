// Chart as a picture (PC: main's capturePage, phone: Android's PixelCopy): the file name, the footer line, and the
// short "snapping" state that hides controls (class snap-hide) and shows the footer (snap-show) while the screen is read.
import type { IChartApi } from 'lightweight-charts'
import { locale, t } from '../../../shared/i18n.ts'
import { TF_SECONDS, tfLabel, type Timeframe } from '../../../shared/types.ts'

const day = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** KandleOS-<symbol>-<candle size>[-Replay]-<YYYY-MM-DD>.png; the date is when the picture was taken. */
export const snapName = (symbol: string, tf: Timeframe, now: Date, replay: boolean): string =>
  `KandleOS-${symbol.replace(/[^A-Za-z0-9._-]/g, '_')}-${tfLabel(tf)}${replay ? '-Replay' : ''}-${day(now)}.png`

/** "KandleOS · BTCUSDT · 1D · <now>"; in replay "… · Replay, as of <last shown candle>" (its time only below a day). */
export function snapFooter(symbol: string, tf: Timeframe, now: Date, replayBar?: number): string {
  const head = `KandleOS · ${symbol} · ${tfLabel(tf)}`
  if (replayBar === undefined) return `${head} · ${now.toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}`
  const intraday = TF_SECONDS[tf] < 86400
  const when = new Date(replayBar * 1000).toLocaleString(locale(), { dateStyle: 'medium', ...(intraday && { timeStyle: 'short' }) })
  return `${head} · ${t('Replay, Stand {date}', { date: when })}`
}

// lightweight-charts' CrosshairMode.Hidden; a value import would load the chart library in main-side tests.
const HIDDEN = 2

/**
 * Runs `run` while the page shows the picture state: <html class="snapping">, the footer text in every
 * [data-snap-label], the crosshair hidden; two frames first so the change is on screen. Always restored.
 */
export async function withSnapping<T>(label: string, run: () => Promise<T>, chart?: IChartApi | null): Promise<T> {
  // The value, not the object: options() is the chart's live object and changes with applyOptions.
  const mode = chart?.options().crosshair.mode
  for (const el of document.querySelectorAll<HTMLElement>('[data-snap-label]')) el.textContent = label
  document.documentElement.classList.add('snapping')
  // Hides the lines; the axis labels are KandleOS's own (PriceTags) and follow this mode.
  chart?.applyOptions({ crosshair: { mode: HIDDEN } })
  try {
    // A window that is not shown draws no frames: then go on after a moment instead of waiting for good.
    for (let i = 0; i < 2; i++) await new Promise((r) => (requestAnimationFrame(r), setTimeout(r, 200)))
    return await run()
  } finally {
    document.documentElement.classList.remove('snapping')
    if (chart && mode !== undefined) chart.applyOptions({ crosshair: { mode } })
  }
}
