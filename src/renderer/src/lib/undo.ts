// Undo/redo for drawings. A step keeps only the drawings an action changed (before/after) and the line alarms that
// went away with them, so undoing never turns back what changed elsewhere (the phone, an alarm that fired).
import { isArmed, type Alarm } from '../../../shared/alarms.ts'
import { endAhead, lineMoved, lineParts } from '../../../shared/lineAlarm.ts'
import type { Drawing } from '../store/useStore.ts'

export const UNDO_LIMIT = 50
export interface Change {
  id: string
  before: Drawing | null
  after: Drawing | null
}
/** `alarms`: line alarms that went away the last time this step was applied (original action, undo or redo). */
export interface Step {
  changes: Change[]
  alarms: Alarm[]
}
export interface History {
  undo: Step[]
  redo: Step[]
}
export type Dir = 'undo' | 'redo'
export interface Applied {
  list: Drawing[]
  appeared: Drawing[]
  vanished: string[]
  edited: { old: Drawing; now: Drawing }[]
}

// A new text is empty until it is typed and confirmed: until then it counts as not there.
const real = (d: Drawing | undefined): Drawing | null => (!d || (d.type === 'text' && d.text === '') ? null : d)

export function recordStep(before: Drawing[], after: Drawing[], dropped: Alarm[]): Step | null {
  const was = new Map(before.map((d) => [d.id, d]))
  const now = new Map(after.map((d) => [d.id, d]))
  const changes: Change[] = []
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    if (was.get(id) === now.get(id)) continue
    const b = real(was.get(id))
    const a = real(now.get(id))
    if (!sameDrawing(b, a, true)) changes.push({ id, before: b, after: a })
  }
  return changes.length ? { changes, alarms: dropped } : null
}

export function pushStep(h: History | undefined, step: Step): History {
  return { undo: [...(h?.undo ?? []), step].slice(-UNDO_LIMIT), redo: [] }
}

/** Whether `step` is still the next one to undo (a delete note's "Undo" acts only on its own step). */
export const isTop = (h: History | undefined, step: Step): boolean => h?.undo.at(-1) === step

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined)
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined)
  return ka.length === kb.length && ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/** Same content, key order aside; `alarmUntil` counts only `withEnd` (arming moves it without a step). */
export function sameDrawing(a: Drawing | null, b: Drawing | null, withEnd = false): boolean {
  if (!a || !b) return a === b
  if (withEnd) return same(a, b)
  const { alarmUntil: _a, ...x } = a
  const { alarmUntil: _b, ...y } = b
  return same(x, y)
}

/** Whether every drawing of the step is still as the step left it (undo: after, redo: before). */
export function stepFits(list: Drawing[], step: Step, dir: Dir): boolean {
  return step.changes.every((c) => {
    const [from, to] = dir === 'undo' ? [c.after, c.before] : [c.before, c.after]
    const now = real(list.find((d) => d.id === c.id))
    if (!sameDrawing(now, from)) return false
    // An end the step set must still be its own (or dropped by arming, endsAhead), not one changed elsewhere since.
    return !now || from?.alarmUntil === to?.alarmUntil || now.alarmUntil === undefined || now.alarmUntil === from?.alarmUntil
  })
}

export function applyStep(list: Drawing[], step: Step, dir: Dir): Applied {
  const out: Applied = { list: [...list], appeared: [], vanished: [], edited: [] }
  for (const c of step.changes) {
    const [from, to] = dir === 'undo' ? [c.after, c.before] : [c.before, c.after]
    const i = out.list.findIndex((d) => d.id === c.id)
    if (!to) {
      if (i >= 0) out.list.splice(i, 1), out.vanished.push(c.id)
    } else if (i < 0) {
      out.list.push(to), out.appeared.push(to)
    } else {
      const old = out.list[i]
      // An end the step did not set stays as it is now (arming may have moved it since).
      const keepEnd = from?.alarmUntil === to.alarmUntil
      const { alarmUntil: _, ...rest } = to
      const now = (keepEnd ? (old.alarmUntil === undefined ? rest : { ...rest, alarmUntil: old.alarmUntil }) : to) as Drawing
      out.list[i] = now
      out.edited.push({ old, now })
    }
  }
  return out
}

/** Alarm bookkeeping of one undo/redo; `restart` is the store's rule (restartLine / armBox with price and clock), null = off. */
export function settleAlarms(
  alarms: Alarm[],
  key: string,
  step: Step,
  res: Applied,
  restart: (a: Alarm, d: Drawing) => Alarm | null
): { alarms: Alarm[]; dropped: Alarm[] } {
  const mine = (a: Alarm, id: string) => a.line?.key === key && a.line.drawing === id
  const dropped: Alarm[] = []
  let out = alarms.filter((a) => {
    const gone = res.vanished.some((id) => mine(a, id)) || res.edited.some(({ now }) => mine(a, now.id) && !lineParts(now).includes(a.line!.part))
    if (gone) dropped.push(a)
    return !gone
  })
  // A line deleted again keeps the alarms it still holds turned off in the step.
  const held = new Set(dropped.map((a) => a.id))
  dropped.push(...step.alarms.filter((a) => res.vanished.some((id) => mine(a, id)) && !held.has(a.id)))
  // An alarm turned off stays in the step, so the opposite step (with a price then) brings it back.
  const again = (a: Alarm, d: Drawing): Alarm[] => {
    const r = restart(a, d)
    if (!r) dropped.push(a)
    return r ? [r] : []
  }
  const back = [...res.appeared, ...res.edited.map((e) => e.now)]
  for (const d of back) {
    const parts = lineParts(d)
    // One alarm per line part: one armed again meanwhile (arming is no step) wins over a kept one (dropped lists live ones first).
    const taken = (a: Alarm) => out.some((x) => x.id === a.id || (mine(x, d.id) && x.line!.part === a.line!.part))
    for (const a of step.alarms) if (mine(a, d.id) && parts.includes(a.line!.part) && !taken(a)) out = [...out, ...again(a, d)]
  }
  const restored = new Set(step.alarms.map((a) => a.id))
  for (const { old, now } of res.edited) {
    if (lineMoved(old, now)) out = out.flatMap((a) => (mine(a, now.id) && !restored.has(a.id) ? again(a, now) : a))
  }
  return { alarms: out, dropped }
}

type Lists = Record<string, Drawing[]>
export interface UndoState {
  drawings: Lists
  alarms: Alarm[]
  history: Record<string, History>
}
export type StepResult =
  | { kind: 'empty' }
  /** The step no longer fits (changed elsewhere) and was dropped from the history. */
  | { kind: 'gone'; history: Record<string, History> }
  | { kind: 'done'; drawings: Lists; alarms: Alarm[]; history: Record<string, History>; selectedId: string | null }

/**
 * Undo or redo the last step of chart `key`. `restart` is the store's alarm rule (restartLine / armBox with price and
 * clock) and gets the new drawing lists; `now` is the alarm clock (seconds).
 */
export function runStep(s: UndoState, key: string, dir: Dir, now: number, restart: (a: Alarm, d: Drawing, drawings: Lists) => Alarm | null): StepResult {
  const h = s.history[key]
  const stack = (dir === 'undo' ? h?.undo : h?.redo) ?? []
  const step = stack.at(-1)
  if (!h || !step) return { kind: 'empty' }
  const rest = stack.slice(0, -1)
  const list = s.drawings[key] ?? []
  if (!stepFits(list, step, dir)) return { kind: 'gone', history: { ...s.history, [key]: dir === 'undo' ? { ...h, undo: rest } : { ...h, redo: rest } } }
  // A drawing whose armed alarms stay or come back loses an end that has passed (as when arming): else they run out at once.
  const ids = step.changes.map((c) => c.id)
  const armed = new Set([...s.alarms, ...step.alarms].filter((a) => a.line?.key === key && isArmed(a)).map((a) => a.line!.drawing))
  const fresh = (d: Drawing) => (armed.has(d.id) ? endAhead(d, now) : d)
  const raw = applyStep(list, step, dir)
  const res: Applied = {
    list: raw.list.map((d) => (ids.includes(d.id) ? fresh(d) : d)),
    appeared: raw.appeared.map(fresh),
    vanished: raw.vanished,
    edited: raw.edited.map((e) => ({ old: e.old, now: fresh(e.now) }))
  }
  const drawings = { ...s.drawings, [key]: res.list }
  const { alarms, dropped } = settleAlarms(s.alarms, key, step, res, (a, d) => restart(a, d, drawings))
  const moved = { ...step, alarms: dropped }
  const history = { ...s.history, [key]: dir === 'undo' ? { undo: rest, redo: [...h.redo, moved] } : { undo: [...h.undo, moved], redo: rest } }
  return { kind: 'done', drawings, alarms, history, selectedId: ids.filter((id) => res.list.some((d) => d.id === id)).at(-1) ?? null }
}
