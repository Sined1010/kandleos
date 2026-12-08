import type { IChartApi } from 'lightweight-charts'
import { Camera, Copy, Download } from 'lucide-react'
import { useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { Timeframe } from '../../../shared/types'
import { notice } from '../../../mobile/Notice'
import { snapFooter, snapName, withSnapping } from '../lib/chartSnap'
import { ipcError } from '../lib/format'
import { useStore } from '../store/useStore'
import { Menu } from './Menu'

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
  const btn = useRef<HTMLButtonElement>(null)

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

  return (
    <span className="snap-hide relative ml-1 inline-flex">
      <button
        ref={btn}
        onClick={() => setMenu((o) => !o)}
        aria-expanded={menu}
        aria-haspopup="menu"
        data-hint={t('Chart als Bild')}
        aria-label={t('Chart als Bild')}
        className="rounded-md px-1.5 py-0.5 text-muted hover:bg-line hover:text-white"
      >
        <Camera size={13} />
      </button>
      {menu && (
        // Opens upwards over the chart: below the bar there is nothing.
        <Menu
          label={t('Chart als Bild')}
          className="absolute bottom-full right-0 z-50 mb-1"
          opener={btn.current}
          rows={[
            { heading: t('Chart als Bild') },
            { label: t('Bild kopieren'), icon: Copy, run: () => void take('copy') },
            { label: t('Bild speichern …'), icon: Download, run: () => void take('save') }
          ]}
          onClose={() => setMenu(false)}
        />
      )}
    </span>
  )
}
