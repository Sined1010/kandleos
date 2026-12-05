// Glue between the store and the sync rules in shared/sync.ts, for both sides: stamping local changes, the PC's
// answer to a phone, and the phone applying the PC's answer.
import { reachedElsewhere, type Alarm } from '../../../shared/alarms'
import { t } from '../../../shared/i18n'
import { tell } from '../../../mobile/MessageBox'
import {
  answerSync,
  checkSyncReply,
  checkSyncRequest,
  emptySync,
  receiveSync,
  SYNC_FORMAT,
  stampChanges,
  unitsOf,
  type SyncReply,
  type SyncSlice,
  type SyncState,
  type Units
} from '../../../shared/sync'
import { endReplaysOfGoneTabs, storeStopped, useStore } from '../store/useStore'

const sliceOfStore = (): SyncSlice => {
  const s = useStore.getState()
  return { folders: s.folders, pinned: s.pinned, names: s.names, tabs: s.tabs, drawings: s.drawings, charts: s.charts, indicators: s.indicators, alarms: s.alarms }
}

const same = (a: Units, b: Units) => {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k])
}

/** Slice and bookkeeping in one write, so the stamper never mistakes a sync result for a local edit. */
function apply(next: SyncSlice, sync: SyncState): void {
  const s = useStore.getState()
  const tabs = next.tabs.length ? next.tabs : s.tabs
  // The active tab is per device; if the other side closed it, show the first one.
  const active = tabs.find((tb) => tb.id === s.activeTab) ?? tabs[0]
  useStore.setState({ ...next, tabs, sync, activeTab: active.id, symbol: active.symbol, timeframe: active.timeframe, range: active.range })
  endReplaysOfGoneTabs()
}

/** Stamps what changed since the last look; true when something did. */
function stampNow(): boolean {
  const s = useStore.getState()
  const units = unitsOf(sliceOfStore())
  if (same(units, s.sync.seen)) return false
  useStore.setState({ sync: { ...s.sync, stamps: stampChanges(s.sync.seen, units, s.sync.stamps, Date.now()), seen: units } })
  return true
}

/** Watches the synced parts of the store; `onLocalChange` runs after the user changed something. */
export function startStamping(onLocalChange?: () => void): () => void {
  let timer = 0
  stampNow()
  const unsub = useStore.subscribe((st, prev) => {
    const synced: (keyof SyncSlice)[] = ['folders', 'pinned', 'names', 'tabs', 'drawings', 'charts', 'indicators', 'alarms']
    if (synced.every((k) => st[k] === prev[k])) return
    clearTimeout(timer)
    timer = window.setTimeout(() => stampNow() && onLocalChange?.(), 500)
  })
  return () => {
    clearTimeout(timer)
    unsub()
  }
}

/** PC: a phone's sync request (forwarded by main/link.ts), merged into this store; returns the answer. */
export function answerPhone(device: string, raw: unknown): SyncReply {
  const req = checkSyncRequest(raw)
  if (!req) throw new Error('bad-request')
  // A session that saves nothing runs on defaults: merged in, they would land on the phone as if they were the PC's.
  if (storeStopped()) throw new Error('store-stopped')
  stampNow()
  const out = answerSync(sliceOfStore(), useStore.getState().sync, device, req, Date.now(), {
    fromPhone: t('Tab vom Handy'),
    clash: ' ' + t('(Handy)')
  })
  apply(out.slice, out.sync)
  return out.reply
}

/** PC: a removed phone's base goes too, so pairing it again starts with a first sync. */
export function forgetPartner(id: string): void {
  const { sync } = useStore.getState()
  const { [id]: _b, ...bases } = sync.bases
  useStore.setState({ sync: { ...sync, bases } })
}

/** Phone: after unpairing, nothing of the old PC's sync state is kept. */
export function resetSync(): void {
  useStore.setState({ sync: emptySync() })
}

let running: Promise<Alarm[]> | null = null
let firstNotice = false

// The PC's window gets 10 s to answer (main/index.ts); waiting less showed a slow sync as "PC off".
const SYNC_TIMEOUT_MS = 12_000

/** Phone: one sync with the PC; a second call while one runs waits for it. Returns the alarms the PC reached. */
export function syncWithPc(pcId: string, call: (op: string, args: unknown, timeoutMs?: number) => Promise<unknown>): Promise<Alarm[]> {
  running ??= (async () => {
    try {
      // Same on the phone: a session that saves nothing does not take part.
      if (storeStopped()) throw new Error('store-stopped')
      stampNow()
      const st = useStore.getState().sync
      const sent = unitsOf(sliceOfStore())
      const baseId = st.bases[pcId]?.[0]?.id ?? null
      const s = useStore.getState()
      // Once per app start, not again on every retry while the PC is unreachable.
      if (!baseId && !firstNotice && s.tabs.some((tb) => Object.entries(s.drawings).some(([k, list]) => k.startsWith(tb.id + ':') && list.length))) {
        firstNotice = true
        tell(t('Beim ersten Abgleich übernimmt das Handy die Tabs vom PC. Deine Handy-Tabs mit Zeichnungen werden als Chart-Stände „Tab vom Handy“ gespeichert.'))
      }
      const reply = checkSyncReply(await call('sync', { format: SYNC_FORMAT, units: sent, stamps: st.stamps, phoneNow: Date.now(), baseId }, SYNC_TIMEOUT_MS))
      if (!reply) throw new Error('bad-reply')
      const out = receiveSync(sliceOfStore(), useStore.getState().sync, pcId, sent, reply, Date.now())
      const reached = reachedElsewhere(useStore.getState().alarms, out.slice.alarms)
      apply(out.slice, out.sync)
      return reached
    } finally {
      running = null
    }
  })()
  return running
}
