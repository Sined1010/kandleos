import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { type SnapLabel, withSnapping } from '../renderer/src/lib/chartSnap'
import { KandleNative } from './native'

/**
 * The chart as a picture for Android's share menu: Android reads the screen inside `root` (drawings, legend and
 * pills included), with the footer `label` in the bar below the chart. The file stays in the app's cache.
 */
export async function shareChart(root: HTMLElement, title: string, label: SnapLabel): Promise<void> {
  if (Capacitor.getPlatform() === 'web') return shareCanvases(root, title)
  // The ⋮ menu closes as its item is picked: let it leave the screen first.
  await new Promise((r) => setTimeout(r, 150))
  const { uri } = await withSnapping(label, async () => {
    // Android's screen lags the page by a frame or two: without this PixelCopy read the old screen about every
    // second time (footer missing), with 100 ms 10 of 10 were right on the Pixel; 300 ms leaves room for slower phones.
    await new Promise((r) => setTimeout(r, 300))
    const r = root.getBoundingClientRect()
    return KandleNative.snapshot({ x: r.x, y: r.y, width: r.width, height: r.height, dpr: window.devicePixelRatio || 1 })
  })
  await Share.share({ title, files: [uri] })
}

/** Browser preview only (no native screen picture): the chart canvases drawn at their places, without drawings. */
async function shareCanvases(root: HTMLElement, title: string): Promise<void> {
  const box = root.getBoundingClientRect()
  const dpr = window.devicePixelRatio || 1
  const out = document.createElement('canvas')
  out.width = Math.round(box.width * dpr)
  out.height = Math.round(box.height * dpr)
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#0a0c16'
  ctx.fillRect(0, 0, out.width, out.height)
  for (const c of root.querySelectorAll('canvas')) {
    const r = c.getBoundingClientRect()
    if (!r.width || !r.height) continue
    ctx.drawImage(c, (r.left - box.left) * dpr, (r.top - box.top) * dpr, r.width * dpr, r.height * dpr)
  }
  const data = out.toDataURL('image/png').split(',')[1]
  const { uri } = await Filesystem.writeFile({ path: 'kandleos-chart.png', data, directory: Directory.Cache })
  await Share.share({ title, files: [uri] })
}
