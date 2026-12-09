/**
 * Phone: how far (px) the bar under a selected drawing moves down while one of its fields has the keyboard. Android
 * shrinks the app above the keyboard, so the chart gets low and the bar (with the drawing tools, time row and axis below
 * it) would reach up under the header; dropped, it sits 8 px above the keyboard instead.
 * `drop`: the current drop; `bottom`: the bar's bottom now (including that drop); `height`: the viewport's height now;
 * `full`: its height without the keyboard. A viewport less than 100 px short of full has no keyboard: no drop.
 */
export function keyboardDrop(drop: number, bottom: number, height: number, full: number): number {
  if (height > full - 100) return 0
  return Math.max(0, drop + height - 8 - bottom)
}
