/**
 * The first of `levels` levels (fullest first) whose measured width fits; the last when none does. Measures only as far
 * as needed: showing a level to measure it can cut a running animation, and each measurement costs a layout.
 */
export const fitLevel = (measure: (level: number) => number, width: number, levels = 3): number => {
  for (let level = 0; level < levels - 1; level++) if (measure(level) <= width) return level
  return levels - 1
}
