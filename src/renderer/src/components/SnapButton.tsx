import type { IChartApi } from 'lightweight-charts'
import { Camera } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { Timeframe } from '../../../shared/types'
import { notice } from '../../../mobile/Notice'
import { snapFooter, snapName, withSnapping } from '../lib/chartSnap'
import { ipcError } from '../lib/format'
import { useStore } from '../store/useStore'

/**
 * PC: the chart as a picture, copied or saved (main takes it, see 'chart:image'). `area` is the chart with the bar
 * below it, in CSS pixels; replayBar: time of the last shown candle while replay runs.
 */
export default function SnapButton({ symbol, timeframe, replayBar, chart, area }: {
  symbol: string
  timeframe: Timeframe
  replayBar?: number
  chart: IChartApi | null
  area: () => DOMRect | null
}) {
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    if (!menu) return
    // Captured and stopped, so Esc only closes the menu (not deselect, cancel the tool or leave full screen).
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setMenu(false))
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [menu])

  const take = async (mode: 'copy' | 'save') => {
    setMenu(false)
    const r = area()
    if (!r) return
    const now = new Date()
    try {
      const label = snapFooter(symbol, timeframe, now, replayBar, useStore.getState().names[symbol])
      await withSnapping(label, () => window.api.chartCapture({ x: r.x, y: r.y, width: r.width, height: r.height }), chart)
      // Only after the picture state has ended: the save dialog shows the normal chart behind it.
      const done = await window.api.chartImage(snapName(symbol, timeframe, now, replayBar !== undefined), mode)
      if (done) notice(mode === 'copy' ? t('Bild kopiert') : t('Bild gespeichert'))
    } catch (e) {
      notice(t('Bild hat nicht geklappt: {error}', { error: ipcError(e) }))
    }
  }

  const item = 'flex w-full items-center px-3 py-1 text-left text-sm text-white hover:bg-bg'
  return (
    <span className="snap-hide relative ml-1 inline-flex">
      <button
        onClick={() => setMenu((o) => !o)}
        aria-expanded={menu}
        aria-haspopup="menu"
        title={t('Chart als Bild')}
        aria-label={t('Chart als Bild')}
        className="rounded-md px-1.5 py-0.5 text-muted hover:bg-line hover:text-white"
      >
        <Camera size={13} />
      </button>
      {menu && (
        <>
          <span className="fixed inset-0 z-40" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenu(false)} />
          {/* Opens upwards over the chart: below the bar there is nothing. role="menu" keeps Esc from the chart. */}
          <span role="menu" className="absolute bottom-full right-0 z-50 mb-1 w-44 rounded-lg border border-line bg-panel/95 py-1 shadow-2xl shadow-black/50 backdrop-blur">
            <button role="menuitem" onClick={() => void take('copy')} className={item}>
              {t('Bild kopieren')}
            </button>
            <button role="menuitem" onClick={() => void take('save')} className={item}>
              {t('Bild speichern …')}
            </button>
          </span>
        </>
      )}
    </span>
  )
}
