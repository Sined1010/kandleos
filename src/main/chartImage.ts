// Checks for 'chart:capture' / 'chart:image' (index.ts): the window sends only a rectangle and a file name, never a path.

type Rect = { x: number; y: number; width: number; height: number }
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * The window's rectangle (CSS pixels) as capturePage wants it: times the page zoom (Ctrl+±), rounded, cut to the
 * window's content size `bounds`; null when nothing of it is left.
 */
export function checkRect(r: unknown, zoom: number, bounds: { width: number; height: number }): Rect | null {
  if (typeof r !== 'object' || r === null || !(zoom > 0)) return null
  const { x, y, width, height } = r as Record<string, unknown>
  if (!num(x) || !num(y) || !num(width) || !num(height)) return null
  const left = Math.max(0, Math.round(x * zoom))
  const top = Math.max(0, Math.round(y * zoom))
  const right = Math.min(bounds.width, Math.round((x + width) * zoom))
  const bottom = Math.min(bounds.height, Math.round((y + height) * zoom))
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : null
}

/** A plain file name ending in .png (the save dialog's suggestion), or null. */
export const checkName = (n: unknown): string | null =>
  typeof n === 'string' && /^[\w-][\w.-]{0,119}\.png$/.test(n) ? n : null

// The picture between 'chart:capture' and 'chart:image', per window (webContents id): taken first, so the window leaves
// its picture state before the save dialog opens.
const held = new Map<number, unknown>()
export const holdPicture = (id: number, picture: unknown): void => void held.set(id, picture)
export function takePicture<T>(id: number): T | undefined {
  const picture = held.get(id) as T | undefined
  held.delete(id)
  return picture
}
