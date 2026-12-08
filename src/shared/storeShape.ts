// The stored state's outline, checked before the app takes it in (a backup on import, the store file at start).
// Only what the app would trip over right away: a field that is there must have the right kind. Missing fields are
// fine, merge fills them in; the content of single entries (alarms, drawings) is checked where it is used.
import { isObj } from './types.ts'

/** The store version this app writes (useStore.ts persist); a newer one belongs to a newer app. */
export const STORE_VERSION = 8

const str = (v: unknown): boolean => typeof v === 'string'
const strs = (v: unknown): boolean => Array.isArray(v) && v.every(str)
const objs = (v: unknown): v is Record<string, unknown>[] => Array.isArray(v) && v.every(isObj)
const maybe = (ok: (v: unknown) => boolean) => (v: unknown): boolean => v === undefined || ok(v)

// Kinds only, never allowed values: a rule too strict would refuse the user's own file at start. Each one guards
// something read outside the per-tab error boundary (top bar, tabs, watchlist, start-up effects; audit run-2, 08.12.).
const RULES: Record<string, (v: unknown) => boolean> = {
  symbol: str,
  timeframe: str,
  activeTab: str,
  language: str,
  watchlist: strs,
  folders: (v) => objs(v) && v.every((f) => strs(f.symbols) && maybe(str)(f.id) && maybe(str)(f.name)),
  tabs: (v) => objs(v) && v.every((t) => str(t.symbol) && maybe(str)(t.id) && maybe(str)(t.timeframe)),
  drawings: (v) => isObj(v) && Object.values(v).every(objs),
  charts: (v) => objs(v) && v.every((c) => maybe(str)(c.name) && maybe(objs)(c.drawings)),
  names: (v) => isObj(v) && Object.values(v).every(str), // shown as text in the tabs: an object there throws
  forecastView: isObj,
  forecastRun: isObj,
  agentsConfig: isObj,
  eventFilters: isObj,
  sync: (v) => isObj(v) && ['stamps', 'seen', 'bases'].every((k) => maybe(isObj)(v[k])),
  // The one list of allowed values: TopBar looks the source up and throws on an unknown one. A new source needs a
  // new STORE_VERSION, or an older app would refuse the file.
  stockSource: (v) => v === null || v === 'alpaca' || v === 'yahoo' || v === 'none',
  updateLatest: (v) => v === null || str(v),
  eventsSeen: (v) => isObj(v) && Object.values(v).every(strs)
}

export function storeShapeOk(state: unknown, version: unknown): boolean {
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0 || version > STORE_VERSION) return false
  return isObj(state) && Object.entries(RULES).every(([k, ok]) => state[k] === undefined || ok(state[k]))
}
