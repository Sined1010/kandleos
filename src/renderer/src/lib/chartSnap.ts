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

/**
 * The footer's text: the value's name (shown big; the bare symbol says little to whoever gets the picture) and
 * "ANT · 1D · <now>"; in replay "… · Replay, as of <last shown candle>" (its time only below a day).
 */
export type SnapLabel = { name: string; detail: string }

export function snapFooter(symbol: string, tf: Timeframe, now: Date, replayBar?: number, name?: string): SnapLabel {
  const named = !!name && name !== symbol
  const head = named ? `${symbol} · ${tfLabel(tf)}` : tfLabel(tf)
  const label = named ? name : symbol
  if (replayBar === undefined) return { name: label, detail: `${head} · ${now.toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}` }
  const intraday = TF_SECONDS[tf] < 86400
  const when = new Date(replayBar * 1000).toLocaleString(locale(), { dateStyle: 'medium', ...(intraday && { timeStyle: 'short' }) })
  return { name: label, detail: `${head} · ${t('Replay, Stand {date}', { date: when })}` }
}

/** The footer's AI line: a shared picture must not pass an AI forecast or AI price lines off as plain chart (EU AI Act Art. 50); short, the phone's footer is narrow. */
export const snapAiNote = (forecast: boolean, levels: boolean): string =>
  [forecast && t('KI-Prognose'), levels && t('KI-Analyse')].filter(Boolean).join(' · ')

// The chart on screen (ChartArea sets it), for callers without one at hand: the phone's share menu.
let snapChart: IChartApi | null = null
export const setSnapChart = (chart: IChartApi | null): void => void (snapChart = chart)

// lightweight-charts' CrosshairMode.Hidden; a value import would load the chart library in main-side tests.
const HIDDEN = 2

/**
 * Runs `run` while the page shows the picture state: <html class="snapping">, the footer text in its fields
 * ([data-snap="name"|"detail"]), the crosshair hidden; two frames first so the change is on screen. Always restored.
 */
export async function withSnapping<T>(label: SnapLabel, run: () => Promise<T>, chart: IChartApi | null = snapChart): Promise<T> {
  // The value, not the object: options() is the chart's live object and changes with applyOptions.
  const mode = chart?.options().crosshair.mode
  for (const el of document.querySelectorAll<HTMLElement>('[data-snap]')) el.textContent = label[el.dataset.snap as keyof SnapLabel] ?? ''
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
