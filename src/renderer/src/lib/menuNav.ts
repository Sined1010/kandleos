/**
 * Keyboard steps of a menu (components/Menu.tsx), pure so they can be tested. `at`: the entry with focus (-1 none);
 * `kbd`: the focused entry is shown grey. A menu opened by mouse starts with `kbd` off, so no row looks hovered;
 * its first arrow only shows the focused entry instead of moving on.
 */
export type MenuNav = { at: number; kbd: boolean }

/** Where the focus starts: the chosen entry if it is free, else the first free one, else -1. */
export function startIndex(disabled: boolean[], chosen: number): number {
  if (chosen >= 0 && disabled[chosen] === false) return chosen
  return disabled.indexOf(false)
}

/** The next free entry from `at` in steps of `dir`, wrapping; -1 if there is none. */
const step = (disabled: boolean[], at: number, dir: 1 | -1): number => {
  const n = disabled.length
  // From no focus: just before the first entry going down, just after the last going up.
  if (at < 0) at = dir > 0 ? -1 : n
  for (let i = 1; i <= n; i++) {
    const j = (((at + dir * i) % n) + n) % n
    if (!disabled[j]) return j
  }
  return -1
}

/** The state after a key, or null for a key the menu leaves alone. */
export function menuKey(nav: MenuNav, key: string, disabled: boolean[]): MenuNav | null {
  if (key === 'Home') return { at: disabled.indexOf(false), kbd: true }
  if (key === 'End') return { at: disabled.lastIndexOf(false), kbd: true }
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return null
  if (!nav.kbd && nav.at >= 0) return { at: nav.at, kbd: true }
  return { at: step(disabled, nav.at, key === 'ArrowDown' ? 1 : -1), kbd: true }
}
