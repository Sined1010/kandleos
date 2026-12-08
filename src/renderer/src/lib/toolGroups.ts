/**
 * Groups of the PC drawing bar (DrawingToolbar): related tools share one button, which shows the group's last used tool;
 * the rest open in a list. Kept free of React and icons so node --test can check it.
 */
import { msg } from '../../../shared/i18n.ts'
import { isObj } from '../../../shared/types.ts'
import type { Tool } from '../store/useStore.ts'

export type GroupId = 'lines' | 'fib' | 'waves' | 'trade'
export type LastTools = Partial<Record<GroupId, Tool>>

export const GROUPS: { id: GroupId; label: string; tools: Tool[] }[] = [
  { id: 'lines', label: msg('Linien'), tools: ['trend', 'ray', 'hline', 'vline', 'channel'] },
  { id: 'fib', label: msg('Fibonacci'), tools: ['fib', 'fibext', 'fibfan', 'fibtime'] },
  { id: 'waves', label: msg('Wellen'), tools: ['elliott', 'abc', 'triangle', 'wxy', 'wxyxz', 'sine'] },
  { id: 'trade', label: msg('Messen & Handeln'), tools: ['measure', 'long', 'short'] }
]

/** How the bar shows: icons only, names on hover (over the chart), or always with names. */
export type BarMode = 'closed' | 'auto' | 'open'
/** From the two stored flags (toolbarWide, toolbarAuto); names win, should both ever be set. */
export const barMode = (wide: boolean, auto: boolean): BarMode => (wide ? 'open' : auto ? 'auto' : 'closed')

export type Slot = { tool: Tool } | { group: GroupId }
/** The bar from top to bottom; '|' is a divider. */
export const BAR: (Slot | '|')[] = [
  { tool: 'cursor' },
  { group: 'lines' },
  { tool: 'rect' },
  { tool: 'avwap' },
  '|',
  { group: 'fib' },
  { group: 'waves' },
  { group: 'trade' },
  { tool: 'text' }
]

export const groupOf = (tool: Tool): GroupId | undefined => GROUPS.find((g) => g.tools.includes(tool))?.id

/** The tool a group's button picks: its last used one, else its first (also for a tool from another version). */
export function shownTool(group: GroupId, last: LastTools): Tool {
  const tools = GROUPS.find((g) => g.id === group)!.tools
  const t = last[group]
  return t && tools.includes(t) ? t : tools[0]
}

/**
 * The grey line of a tool's hint: its full description without the name the hint already shows in bold,
 * "Trendlinie (2 Klicks)" → "2 Klicks", "Strahl – Trendlinie …" → "Trendlinie …". Both texts already translated.
 */
export function hintDetail(full: string, name: string): string {
  if (full === name) return ''
  if (!full.startsWith(`${name} `)) return full
  const rest = full.slice(name.length).trim()
  if (/^[–-]\s/.test(rest)) return rest.slice(1).trim()
  return rest.match(/^\((.*)\)$/)?.[1] ?? full
}

/** The stored value as read from the file: a cosmetic field, so anything odd just means "none" (merge in useStore). */
export const cleanLast = (v: unknown): LastTools => (isObj(v) ? (v as LastTools) : {})

/** Notes a picked tool as its group's last used one; the same object when nothing changes (no store write). */
export function remember(last: LastTools, tool: Tool): LastTools {
  const g = groupOf(tool)
  return !g || last[g] === tool ? last : { ...last, [g]: tool }
}

/** Whether a point lies in one of the boxes, each grown by `pad` on all sides (a list opened by hovering its arrow). */
export const nearAny = (p: { x: number; y: number }, rects: { left: number; top: number; right: number; bottom: number }[], pad: number): boolean =>
  rects.some((r) => p.x >= r.left - pad && p.x <= r.right + pad && p.y >= r.top - pad && p.y <= r.bottom + pad)
