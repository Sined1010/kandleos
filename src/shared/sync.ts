// Sync between PC and phone (Android Abschnitt 2), as pure functions. The store is cut into small units with a stable
// key and a JSON value; each device remembers the units it last agreed on with its partner (the base) and when it
// last changed each unit (stamps). Comparing base, mine and theirs per unit shows who changed what; nothing in the
// store's actions has to know about sync.
import { checkAlarm, type Alarm } from './alarms.ts'
import { settlePairs } from './boxAlarm.ts'
import { checkDrawing } from './drawings.ts'
import { isObj, TIMEFRAMES, type Timeframe } from './types.ts'
import type { ChartTab, Drawing, Folder, Indicators } from '../renderer/src/store/useStore.ts'
import type { SavedChart } from '../renderer/src/lib/charts.ts'
import { RANGES } from '../renderer/src/lib/ranges.ts'

export type UnitKey = string
/** Unit key → stable JSON of the unit. */
export type Units = Record<UnitKey, string>
export type Stamps = Record<UnitKey, number>

export interface SyncSlice {
  folders: Folder[]
  pinned: string[]
  names: Record<string, string>
  tabs: ChartTab[]
  drawings: Record<string, Drawing[]>
  charts: SavedChart[]
  indicators: Indicators
  alarms: Alarm[]
}

/** JSON with object keys sorted, so equal content is an equal string. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']'
  if (v && typeof v === 'object')
    return (
      '{' +
      Object.keys(v)
        .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + stable((v as Record<string, unknown>)[k]))
        .join(',') +
      '}'
    )
  return JSON.stringify(v)
}

/**
 * Keys: folder:<id> (name) · entry:<folderId>:<symbol> · order:folders · order:<folderId> · pin:<symbol> · order:pins · name:<symbol> ·
 * tab:<id> · order:tabs · drawing:<tabId>:<symbol>:<id> · chart:<id> · indicators · alarm:<id>.
 * Left out on purpose: whether a folder is collapsed and how far an alarm is checked (both per device).
 */
export function unitsOf(s: SyncSlice): Units {
  const u: Units = {}
  u['order:folders'] = stable(s.folders.map((f) => f.id))
  for (const f of s.folders) {
    u[`folder:${f.id}`] = stable({ name: f.name })
    u[`order:${f.id}`] = stable(f.symbols)
    for (const sym of f.symbols) u[`entry:${f.id}:${sym}`] = '1'
  }
  // One unit per pin, like the folder entries: a pin made on each device survives the merge, the list only orders.
  u['order:pins'] = stable(s.pinned)
  for (const sym of s.pinned) u[`pin:${sym}`] = '1'
  for (const [sym, name] of Object.entries(s.names)) u[`name:${sym}`] = stable(name)
  u['order:tabs'] = stable(s.tabs.map((t) => t.id))
  for (const { id, ...tab } of s.tabs) u[`tab:${id}`] = stable(tab)
  for (const [key, list] of Object.entries(s.drawings)) for (const d of list) u[`drawing:${key}:${d.id}`] = stable(d)
  for (const c of s.charts) u[`chart:${c.id}`] = stable(c)
  u.indicators = stable(s.indicators)
  for (const { checkedUntil: _, ...a } of s.alarms) u[`alarm:${a.id}`] = stable(a)
  return u
}

/** Gives every unit that is new, changed or gone since `prev` the time `now`. */
export function stampChanges(prev: Units, next: Units, stamps: Stamps, now: number): Stamps {
  const out = { ...stamps }
  for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) if (prev[k] !== next[k]) out[k] = now
  return out
}

const parse = <T>(s: string | undefined, fallback: T): T => {
  try {
    return s === undefined ? fallback : JSON.parse(s)
  } catch {
    return fallback
  }
}
/** An id list from the other device; anything but an array counts as empty. */
const list = (s: string | undefined): unknown[] => {
  const v = parse<unknown>(s, [])
  return Array.isArray(v) ? v : []
}

/**
 * Indicator settings from the other device or an older file, laid over `base`: only known fields of the right type,
 * so a version without some indicator cannot remove it here. Numbers stay within the menu's 1–500, and all but the
 * multipliers are whole periods (a period of 14.5 breaks the indicator math).
 */
export function cleanIndicators(base: Indicators, raw: unknown): Indicators {
  if (!isObj(raw)) return base
  const out = structuredClone(base) as unknown as Record<string, Record<string, unknown>>
  for (const [name, cfg] of Object.entries(out)) {
    const r = raw[name]
    if (!isObj(r)) continue
    for (const [field, v] of Object.entries(cfg)) {
      const x = r[field]
      if (typeof v === 'boolean' && typeof x === 'boolean') cfg[field] = x
      else if (typeof v === 'number' && typeof x === 'number' && Number.isFinite(x) && x > 0)
        cfg[field] = Math.min(500, field === 'mult' || field === 'kcMult' ? x : Math.max(1, Math.round(x)))
    }
  }
  return out as unknown as Indicators
}

/** Order lists keep only what exists and append what is missing, so no entry is ever lost or doubled. */
function fixOrder(u: Units, key: string, ids: string[]): void {
  const want = new Set(ids)
  const have = list(u[key]).filter((id): id is string => str(id) && want.has(id)).filter((id, i, all) => all.indexOf(id) === i)
  u[key] = stable([...have, ...ids.filter((id) => !have.includes(id))])
}

/**
 * Three-way merge per unit. Only one side changed → that side. Both changed → the later stamp (theirs moved into my
 * clock with `offset`); a delete never beats a change, so nothing disappears silently. Afterwards a child that
 * survived (symbol, drawing) brings back a deleted parent (folder, tab), and order lists are made whole.
 */
export function mergeUnits(base: Units, mine: Units, theirs: Units, stampsMine: Stamps, stampsTheirs: Stamps, offset: number): Units {
  const out: Units = {}
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)])) {
    const b = base[k], m = mine[k], t = theirs[k]
    let v: string | undefined
    if (m === t || t === b) v = m
    else if (m === b) v = t
    else if (m === undefined) v = t
    else if (t === undefined) v = m
    else {
      v = (stampsTheirs[k] ?? 0) + offset > (stampsMine[k] ?? 0) ? t : m
      if (k.startsWith('alarm:')) v = mergeAlarm(v, m, t)
    }
    if (v !== undefined) out[k] = v
  }
  return normalize(out, [mine, theirs, base])
}

/**
 * An alarm changed on both sides within the same round (same `createdAt`): the times each side saw are kept, the
 * earliest of each (reached, switched off, entry touched), so a box pair can be decided by its earlier hit afterwards
 * (settlePairs in sliceOf). A reached alarm is never switched off. Different rounds: the later arming wins (a moved
 * box or line was armed again; what the other device saw belongs to the old round, like mergeTriggered).
 */
function mergeAlarm(picked: string, m: string, t: string): string {
  const a = parse<Partial<Alarm> | null>(m, null)
  const b = parse<Partial<Alarm> | null>(t, null)
  if (!isObj(a) || !isObj(b)) return picked
  if (a.createdAt !== b.createdAt) return (b.createdAt ?? 0) > (a.createdAt ?? 0) ? t : m
  const min = (x?: number, y?: number) => (x === undefined ? y : y === undefined ? x : Math.min(x, y))
  const first = [a, b].filter((x) => x.triggeredAt !== undefined).sort((x, y) => x.triggeredAt! - y.triggeredAt!)[0]
  const out = { ...parse<Record<string, unknown>>(picked, {}) }
  delete out.triggeredAt
  delete out.triggeredPrice
  delete out.cancelledAt
  if (first) Object.assign(out, { triggeredAt: first.triggeredAt, triggeredPrice: first.triggeredPrice })
  const cancelled = min(a.cancelledAt, b.cancelledAt)
  if (!first && cancelled !== undefined) out.cancelledAt = cancelled
  const entryAt = min(a.box?.entryAt, b.box?.entryAt)
  if (isObj(out.box) && entryAt !== undefined) out.box = { ...out.box, entryAt }
  return stable(out)
}

/**
 * A surviving child brings back its deleted parent (taken from `sources`); order lists are made whole. A line alarm
 * whose drawing is gone (deleted on one side while the other noted a touch, a tab closed by capTabs) goes too: it would
 * show as armed and never be checked.
 */
function normalize(out: Units, sources: Units[]): Units {
  const restore = (key: string) => {
    if (!out[key]) {
      const v = sources.map((u) => u[key]).find((x) => x !== undefined)
      if (v !== undefined) out[key] = v
    }
  }
  for (const k of Object.keys(out)) {
    if (k.startsWith('alarm:')) {
      const line = parse<Partial<Alarm> | null>(out[k], null)?.line
      if (isObj(line) && out[`drawing:${line.key}:${line.drawing}`] === undefined) delete out[k]
    } else if (k.startsWith('entry:')) restore(`folder:${k.split(':')[1]}`)
    else if (k.startsWith('drawing:')) restore(`tab:${k.split(':')[1]}`)
  }
  const folders = Object.keys(out).filter((k) => k.startsWith('folder:')).map((k) => k.slice(7))
  fixOrder(out, 'order:folders', folders)
  const lists = ['order:folders', 'order:tabs', 'order:pins']
  for (const k of Object.keys(out)) if (k.startsWith('order:') && !lists.includes(k) && !folders.includes(k.slice(6))) delete out[k]
  for (const f of folders) {
    const prefix = `entry:${f}:`
    fixOrder(out, `order:${f}`, Object.keys(out).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)))
  }
  fixOrder(out, 'order:tabs', Object.keys(out).filter((k) => k.startsWith('tab:')).map((k) => k.slice(4)))
  // A pin whose symbol is in no folder any more (removed on one side, pinned on the other) goes too: re-adding the
  // symbol later must not bring the pin back.
  const kept = new Set(Object.keys(out).filter((k) => k.startsWith('entry:')).map((k) => k.slice(k.indexOf(':', 6) + 1)))
  for (const k of Object.keys(out)) if (k.startsWith('pin:') && !kept.has(k.slice(4))) delete out[k]
  fixOrder(out, 'order:pins', Object.keys(out).filter((k) => k.startsWith('pin:')).map((k) => k.slice(4)))
  return out
}

/** Names compared without case and outer spaces (folders here, saved charts in lib/charts.ts). */
export const norm = (s: string): string => s.trim().toLocaleLowerCase()
// The start folders carry the language of the install (an older PC has "Krypto", a new phone "Crypto"): one folder.
const SAME_FOLDER: Record<string, string> = { krypto: 'crypto', aktien: 'stocks' }
const folderName = (s: string) => SAME_FOLDER[norm(s)] ?? norm(s)

// The id follows from tab and symbol, so a retried first sync recognizes the chart it already made.
const chartFromTab = (s: SyncSlice, tab: ChartTab, drawings: Drawing[], name: string): SavedChart => ({
  id: `tab-${tab.id}-${tab.symbol}`,
  name,
  symbol: tab.symbol,
  timeframe: tab.timeframe,
  drawings,
  indicators: s.indicators,
  savedAt: Date.now()
})

/** Drawings of a tab, over all symbols it showed (keys "<tabId>:<symbol>"). */
const drawingsOf = (s: SyncSlice, tabId: string) => Object.entries(s.drawings).filter(([k]) => k.startsWith(`${tabId}:`))

/**
 * The very first sync after pairing, when there is no common base yet: folders meet by id or name and symbols by
 * ticker, names/indicators/tabs come from the PC, the phone's tabs with drawings are kept as saved charts,
 * saved charts and alarms of both are kept (a clashing chart name per symbol gets `clash` appended). The phone's line
 * alarms go with its tabs: their drawings live on in saved charts, which carry no alarms (normalize drops them).
 */
export function firstMerge(pc: SyncSlice, phone: SyncSlice, tabLabel: string, clash: string): { slice: SyncSlice; savedTabs: number } {
  const folders = pc.folders.map((f) => ({ ...f, symbols: [...f.symbols] }))
  for (const f of phone.folders) {
    // Same id (synced before, base lost) or same name: one folder, nothing of the phone's is dropped.
    const same =
      folders.find((p) => p.id === f.id) ??
      folders.find((p) => norm(p.name) === norm(f.name)) ??
      folders.find((p) => folderName(p.name) === folderName(f.name))
    if (same) same.symbols.push(...f.symbols.filter((s) => !same.symbols.includes(s)))
    else folders.push({ ...f, symbols: [...f.symbols] })
  }
  const charts = [...pc.charts]
  for (const c of phone.charts) {
    if (charts.some((p) => p.id === c.id)) continue
    const taken = charts.some((p) => p.symbol === c.symbol && norm(p.name) === norm(c.name))
    charts.push(taken ? { ...c, name: c.name + clash } : c)
  }
  let savedTabs = 0
  for (const tab of phone.tabs) {
    for (const [key, list] of drawingsOf(phone, tab.id)) {
      const c = chartFromTab(phone, { ...tab, symbol: key.slice(tab.id.length + 1) }, list, tabLabel)
      if (!list.length || charts.some((p) => p.id === c.id)) continue
      charts.push(c)
      savedTabs++
    }
  }
  return {
    slice: {
      folders,
      pinned: [...pc.pinned, ...phone.pinned.filter((x) => !pc.pinned.includes(x))],
      names: { ...phone.names, ...pc.names },
      tabs: pc.tabs,
      drawings: pc.drawings,
      charts,
      indicators: pc.indicators,
      alarms: [...pc.alarms, ...phone.alarms.filter((a) => !pc.alarms.some((p) => p.id === a.id))]
    },
    savedTabs
  }
}

/** More tabs than allowed after a merge: the extra ones close; one with drawings is kept as a saved chart first. */
export function capTabs(s: SyncSlice, max: number, label: string): SyncSlice {
  if (s.tabs.length <= max) return s
  const drawings = { ...s.drawings }
  const charts = [...s.charts]
  for (const tab of s.tabs.slice(max))
    for (const [key, list] of drawingsOf(s, tab.id)) {
      const c = chartFromTab(s, { ...tab, symbol: key.slice(tab.id.length + 1) }, list, label)
      if (list.length && !charts.some((p) => p.id === c.id)) charts.push(c)
      delete drawings[key]
    }
  return { ...s, tabs: s.tabs.slice(0, max), drawings, charts }
}

const str = (v: unknown): v is string => typeof v === 'string'
/** Keeps `current`'s order for what is still there and appends the rest. */
const inOrder = <T extends { id: string }>(items: T[], current: T[]) =>
  [...items].sort((x, y) => {
    const i = current.findIndex((c) => c.id === x.id), j = current.findIndex((c) => c.id === y.id)
    return (i < 0 ? Infinity : i) - (j < 0 ? Infinity : j)
  })

/**
 * Units back to a slice. `keep` supplies what is per device (folder collapsed, alarm checked-until) and the order of
 * drawings, charts and alarms. Units that do not parse or lack their essential fields are skipped: they come from
 * the other device and must never break this one.
 */
export function sliceOf(u: Units, keep: SyncSlice): SyncSlice {
  const keys = Object.keys(u)
  const folders: Folder[] = list(u['order:folders'])
    .filter(str)
    .flatMap((id) => {
      const f = parse<unknown>(u[`folder:${id}`], null)
      if (!isObj(f) || !str(f.name)) return []
      const symbols = list(u[`order:${id}`]).filter((sym): sym is string => str(sym) && u[`entry:${id}:${sym}`] !== undefined)
      return [{ id, name: f.name, symbols, collapsed: keep.folders.find((k) => k.id === id)?.collapsed ?? false }]
    })
  const pinned = list(u['order:pins']).filter((sym): sym is string => str(sym) && u[`pin:${sym}`] !== undefined)
  const names: Record<string, string> = {}
  for (const k of keys) if (k.startsWith('name:')) {
    const n = parse<unknown>(u[k], null)
    if (str(n)) names[k.slice(5)] = n
  }
  const tabs: ChartTab[] = list(u['order:tabs'])
    .filter(str)
    .flatMap((id) => {
      const t = parse<unknown>(u[`tab:${id}`], null)
      if (!isObj(t) || !str(t.symbol) || !TIMEFRAMES.includes(t.timeframe as Timeframe)) return []
      // A range preset this version does not know (a newer one from the other device) becomes no preset.
      const range = RANGES.find((r) => r.id === t.range)?.id ?? null
      return [{ ...(t as unknown as Omit<ChartTab, 'id'>), range, id }]
    })
  const drawings: Record<string, Drawing[]> = {}
  for (const k of keys) if (k.startsWith('drawing:')) {
    const d = checkDrawing(parse<unknown>(u[k], null))
    if (!d || !k.endsWith(':' + d.id)) continue
    const key = k.slice(8, k.length - d.id.length - 1)
    ;(drawings[key] ??= []).push(d)
  }
  for (const key of Object.keys(drawings)) drawings[key] = inOrder(drawings[key], keep.drawings[key] ?? [])
  const charts = inOrder(
    keys.filter((k) => k.startsWith('chart:')).flatMap((k) => {
      const c = parse<unknown>(u[k], null)
      return isObj(c) && str(c.id) && str(c.name) && str(c.symbol) && TIMEFRAMES.includes(c.timeframe as Timeframe) && Array.isArray(c.drawings) && c.drawings.every(checkDrawing)
        ? [c as unknown as SavedChart]
        : []
    }),
    keep.charts
  )
  const indicators = parse<unknown>(u.indicators, null)
  // Units merge one by one, so a box's target and stop may come from different devices: settlePairs makes them agree.
  const alarms = settlePairs(inOrder(
    keys.filter((k) => k.startsWith('alarm:')).flatMap((k) => {
      const a = checkAlarm(parse<unknown>(u[k], null))
      if (!a) return []
      // The check point stays per device, but never before the (re)arm time: an alarm armed again on the other
      // device must not count the bar that fired it last time.
      const kept = keep.alarms.find((x) => x.id === a.id)?.checkedUntil
      const checkedUntil = kept === undefined ? undefined : Math.max(kept, a.createdAt)
      return [{ ...(a as unknown as Alarm), ...(checkedUntil !== undefined && { checkedUntil }) }]
    }),
    keep.alarms
  ))
  return { folders, pinned, names, tabs, drawings, charts, indicators: cleanIndicators(keep.indicators, indicators), alarms }
}

/**
 * Puts a sync result onto the store as it is now: only what changed between the units sent (`from`) and the result
 * (`to`) is applied, so anything done locally meanwhile stays (and goes along with the next sync).
 */
export function applyUnits(current: SyncSlice, from: Units, to: Units): SyncSlice {
  const u = unitsOf(current)
  for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (from[k] === to[k]) continue
    if (to[k] === undefined) delete u[k]
    else u[k] = to[k]
  }
  return sliceOf(normalize(u, [to, from]), current)
}

/** What each device keeps for sync, in its store. */
export interface SyncState {
  /** When each unit last changed on this device (its own clock). */
  stamps: Stamps
  /** The units the stamps were last taken from. */
  seen: Units
  /**
   * Per partner (PC: device id, phone: PC id): the units both agreed on, newest first, each with an id. The PC keeps
   * the last few, because its answer may never reach the phone; the phone names the one it really has.
   */
  bases: Record<string, Base[]>
}
export interface Base {
  id: string
  units: Units
}
export const emptySync = (): SyncState => ({ stamps: {}, seen: {}, bases: {} })
/** Stamps of units that are gone: never compared again (a delete never beats a change), so they are dropped. */
const stampsOf = (stamps: Stamps, units: Units): Stamps => Object.fromEntries(Object.entries(stamps).filter(([k]) => Object.hasOwn(units, k)))
const KEEP_BASES = 3

/** Chart tabs at most (the store and the sync use the same). */
export const MAX_TABS = 3
const UNIT_KEY =
  /^(indicators|order:folders|order:tabs|(folder|order|name|tab|chart|alarm|pin):[^:\s]{1,200}|entry:[^:\s]{1,200}:[^:\s]{1,40}|drawing:[^:\s]{1,200}:[^:\s]{1,40}:[^:\s]{1,200})$/
const MAX_UNITS = 100_000
const MAX_VALUE = 300_000

/**
 * What the units may hold. A device drops units it cannot check (a drawing tool, candle size or alarm field only a
 * newer version knows), and the merge would then delete them on the other device too. So both sides refuse to sync
 * when their formats differ; builds from before this field count as 1. Raise it whenever the checks behind sliceOf
 * (checkDrawing, TIMEFRAMES, RANGES, alarms, tabs, charts) accept something new. Keep the refusal text
 * 'sync-format:<SYNC_FORMAT>': phones read from it which side is older (staleSide).
 */
// 2: pinned watchlist symbols (pin:<symbol>, order:pins); a format-1 device would drop them and unpin everywhere.
// 3: anchored VWAP drawings (avwap) and the squeeze, ADX and volume-profile indicators.
// 4: line alarms (alarm `line`, `expiredAt`, drawing `alarmUntil`); a format-3 device would check them at a fixed price.
//    Also position boxes (drawing `long`/`short`, alarm `box`, `cancelledAt`), added before format 4 was released.
export const SYNC_FORMAT = 4
const formatOf = (v: Record<string, unknown>): number => (typeof v.format === 'number' && Number.isFinite(v.format) ? v.format : 1)

/**
 * Phone: which side needs an update after the PC refused the sync. Refusals name the PC's format ('sync-format:5');
 * PCs up to 1.0.0 refuse without it ('sync-format', or 'bad-request' from 0.7.0, which does not know pin:<symbol>
 * units), and they are all older. null: not a format refusal.
 * shortcut: a same-version PC refusing an oversized request ('bad-request') also reads as 'pc'; tell it apart if that
 * ever happens outside tests.
 */
export function staleSide(error: string, own = SYNC_FORMAT): 'pc' | 'phone' | null {
  const m = /sync-format(?::(\d+))?|bad-request/.exec(error)
  if (!m) return null
  return m[1] !== undefined && Number(m[1]) > own ? 'phone' : 'pc'
}

export interface SyncRequest {
  /** SYNC_FORMAT of the phone. */
  format: number
  units: Units
  stamps: Stamps
  /** Phone clock when sending (ms); gives the clock offset. */
  phoneNow: number
  /** Id of the base the phone holds; null = never synced with this PC (first pairing or after a reinstall). */
  baseId: string | null
}
export interface SyncReply {
  /** SYNC_FORMAT of the PC. */
  format: number
  units: Units
  /** In the PC's clock. */
  stamps: Stamps
  pcNow: number
  /** Id of the new common base. */
  baseId: string
}

export const unitsOk = (v: unknown): v is Units =>
  isObj(v) && Object.keys(v).length <= MAX_UNITS && Object.entries(v).every(([k, x]) => UNIT_KEY.test(k) && str(x) && x.length <= MAX_VALUE)
const stampsOk = (v: unknown): v is Stamps =>
  isObj(v) && Object.keys(v).length <= MAX_UNITS && Object.values(v).every((x) => typeof x === 'number' && Number.isFinite(x))

/** What arrives from the phone, checked like any IPC input before it touches the store. */
export function checkSyncRequest(v: unknown): SyncRequest | null {
  if (!isObj(v) || !unitsOk(v.units) || !stampsOk(v.stamps) || typeof v.phoneNow !== 'number' || !Number.isFinite(v.phoneNow)) return null
  const baseId = typeof v.baseId === 'string' && v.baseId.length <= 100 ? v.baseId : null
  return { format: formatOf(v), units: v.units, stamps: v.stamps, phoneNow: v.phoneNow, baseId }
}
export function checkSyncReply(v: unknown): SyncReply | null {
  if (!isObj(v) || !unitsOk(v.units) || !stampsOk(v.stamps) || typeof v.pcNow !== 'number' || !Number.isFinite(v.pcNow) || !str(v.baseId)) return null
  return { format: formatOf(v), units: v.units, stamps: v.stamps, pcNow: v.pcNow, baseId: v.baseId }
}

/**
 * PC side of one sync with a phone: merge against the base the phone names, keep at most three tabs, and answer
 * with the result and its stamps in the PC's clock. Both sides then store the result as their common base.
 * Without a known base (first sync, or answers lost more often than bases are kept) firstMerge joins both sides
 * and deletes nothing: a unit missing on one side is never read as "deleted" without a base that shows it.
 */
export function answerSync(
  pc: SyncSlice,
  st: SyncState,
  device: string,
  req: SyncRequest,
  now: number,
  labels: { fromPhone: string; clash: string }
): { slice: SyncSlice; sync: SyncState; reply: SyncReply } {
  if (req.format !== SYNC_FORMAT) throw new Error(`sync-format:${SYNC_FORMAT}`)
  const pcUnits = unitsOf(pc)
  const pcStamps = stampChanges(st.seen, pcUnits, st.stamps, now)
  // phone clock + offset = PC clock (the request is a few ms old; that is far below any edit gap that matters).
  const offset = now - req.phoneNow
  const known = Array.isArray(st.bases[device]) ? st.bases[device] : []
  const base = req.baseId === null ? undefined : known.find((b) => b.id === req.baseId)
  const mergedSlice = base
    ? sliceOf(mergeUnits(base.units, pcUnits, req.units, pcStamps, req.stamps, offset), pc)
    : firstMerge(pc, sliceOf(req.units, pc), labels.fromPhone, labels.clash).slice
  const merged = unitsOf(capTabs(mergedSlice, MAX_TABS, labels.fromPhone))
  const stamps: Stamps = { ...pcStamps }
  for (const [k, s] of Object.entries(req.stamps)) if (s + offset > (stamps[k] ?? -Infinity)) stamps[k] = s + offset
  for (const k of Object.keys(merged)) stamps[k] ??= now
  const slice = applyUnits(pc, pcUnits, merged)
  const seen = unitsOf(slice)
  const baseId = `${now}-${crypto.randomUUID().slice(0, 8)}`
  return {
    slice,
    sync: { stamps: stampsOf(stamps, seen), seen, bases: { ...st.bases, [device]: [{ id: baseId, units: merged }, ...known].slice(0, KEEP_BASES) } },
    reply: { format: SYNC_FORMAT, units: merged, stamps: stampsOf(stamps, merged), pcNow: now, baseId }
  }
}

/**
 * Phone side: apply the PC's answer to the store as it is now. What changed locally while the request was out is
 * kept and stamped, so it goes along with the next sync.
 */
export function receiveSync(phone: SyncSlice, st: SyncState, pcId: string, sent: Units, reply: SyncReply, now: number): { slice: SyncSlice; sync: SyncState } {
  // An older PC does not check the phone's format; its merge already dropped what it cannot read, so nothing is applied.
  if (reply.format !== SYNC_FORMAT) throw new Error(`sync-format:${reply.format}`)
  const current = unitsOf(phone)
  const offset = reply.pcNow - now
  const stamps: Stamps = {}
  for (const [k, s] of Object.entries(reply.stamps)) stamps[k] = s - offset
  for (const k of new Set([...Object.keys(sent), ...Object.keys(current)])) if (sent[k] !== current[k]) stamps[k] = now
  const slice = applyUnits(phone, sent, reply.units)
  const seen = unitsOf(slice)
  return { slice, sync: { stamps: stampsOf(stamps, seen), seen, bases: { ...st.bases, [pcId]: [{ id: reply.baseId, units: reply.units }] } } }
}
