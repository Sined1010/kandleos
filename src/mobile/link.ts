// Phone ↔ PC link on the phone: pairing in the Keystore-backed storage, a hello every few minutes while the app is in
// front, and the stock keys the PC hands over (the PC is their source while paired). Protocol in linkClient.ts.
import { App as CapApp } from '@capacitor/app'
import { usePcStatus } from '../renderer/src/lib/pcStatus'
import { saveAlpacaKeys } from '../data/alpaca'
import type { PairingCode, SourceKeys } from '../shared/link'
import { staleSide } from '../shared/sync'
import type { StockSource } from '../shared/types'
import { resetSync, startStamping, syncWithPc } from '../renderer/src/services/sync'
import { useStore } from '../renderer/src/store/useStore'
import { notifyAlarm } from './alarmWatch'
import { capHttp } from './capHttp'
import { createLinkClient, type Pairing } from './linkClient'
import { KandleNative } from './native'

type Stored = Pairing & { keysVersion?: string }
const SECURE = 'link'
const HELLO_MS = 3 * 60 * 1000

async function load(): Promise<Stored | null> {
  try {
    return JSON.parse((await KandleNative.secureGet({ name: SECURE })).value ?? 'null')
  } catch {
    return null
  }
}
const save = (p: Stored) => KandleNative.secureSet({ name: SECURE, value: JSON.stringify(p) })

export { usePcStatus }

const client = createLinkClient({ http: capHttp, load, save, onRemoved: () => unpair() })
export const call = client.call

const NO_KEYS: SourceKeys = { finnhub: '', alpaca: null, stockSource: null, yahooExtra: false }
// Raised first thing, synchronously, by unpair() and a new pairing: a hello still under way sees it without a storage
// read (one that fails reads as "no pairing" and must not clear the keys of a paired phone).
let pairingGen = 0

async function applyKeys(k: SourceKeys): Promise<void> {
  const s = useStore.getState()
  s.setFinnhubKey(k.finnhub)
  await saveAlpacaKeys(k.alpaca)
  const source = (['alpaca', 'yahoo', 'none'] as StockSource[]).find((v) => v === k.stockSource)
  // No source (unpaired, or none chosen on the PC yet): the start window asks again.
  if (source) s.setStockSource(source, k.yahooExtra === true)
  else useStore.setState({ stockSource: null, yahooExtra: false })
}

/** "Pixel 8" from the WebView's user agent, so the PC's device list shows something recognizable. */
const deviceName = () => /Android [\d.]+; ([^;)]+)/.exec(navigator.userAgent)?.[1]?.replace(/\s*Build\/.*$/, '').trim() || 'Android'

/** Asks the PC whether it is there; fetches the stock keys again when they changed on the PC. */
export async function hello(): Promise<void> {
  const gen = pairingGen
  const p = await load()
  if (!p) return usePcStatus.setState({ state: 'none' })
  let reached = false
  try {
    const res = (await call('hello')) as { keysVersion: string }
    if (res.keysVersion !== p.keysVersion) {
      const keys = (await call('keys')) as SourceKeys
      // Unpaired or paired anew while the keys were on their way: they belong to a pairing that is gone.
      if (gen !== pairingGen) return
      await applyKeys(keys)
      // Unpaired during applyKeys: what it set after unpair() goes again.
      if (gen !== pairingGen) return void (await applyKeys(NO_KEYS).catch(() => {}))
      // Read again for the newest counter; checked after the read, so no unpair began before this save is issued.
      const now = await load()
      if (gen !== pairingGen) return
      if (now?.deviceId === p.deviceId) await save({ ...now, keysVersion: res.keysVersion })
    }
    reached = true
    usePcStatus.setState({ state: 'online', pcName: p.pcName, lastSeen: Date.now() })
    // An alarm the PC reached first rings here too: the user may be away from the PC.
    // A box reached elsewhere keeps its hint when the entry was never seen.
    for (const a of await syncWithPc(p.pcId, call)) void notifyAlarm(a, a.box && a.box.entryAt === undefined ? 'no-entry' : undefined)
    usePcStatus.setState({ syncFailed: false })
  } catch (e) {
    const msg = (e as Error).message
    if (/removed|not-paired/.test(msg)) usePcStatus.setState({ state: 'none' })
    // Answered hello, then the sync failed (window busy, bad reply): the PC is there, the sync is what went wrong.
    // A format refusal says which app is older (staleSide), so the user knows which one to update.
    else if (reached && msg !== 'offline') usePcStatus.setState({ syncFailed: staleSide(msg) ?? true })
    else usePcStatus.setState({ state: 'offline', pcName: p.pcName })
  }
}

/** Scanned or pasted code: a new pairing, or for the PC already paired just its new addresses. */
export async function pairWith(code: PairingCode): Promise<void> {
  const p = await load()
  // The known PC's new addresses go in front of the old ones, never instead: a link with this PC's id and wrong
  // addresses (anyone can send one) must not cut the phone off. Only answers sealed with the device key count anyway.
  // The address that answered last always stays; the port is fixed (LINK_PORT), a link cannot change it.
  if (p?.pcId === code.pc) await save({ ...p, addrs: [...new Set([...code.addrs.slice(0, 7), ...p.addrs])].slice(0, 8) })
  else {
    pairingGen++
    const { keys } = await client.pair(code, deviceName())
    await applyKeys(keys)
  }
  await hello()
}

/** Ends the pairing on this phone: the stock keys came from the PC, so they go too; the start window asks again. */
export async function unpair(): Promise<void> {
  pairingGen++
  await KandleNative.secureRemove({ name: SECURE })
  await applyKeys(NO_KEYS)
  resetSync()
  usePcStatus.setState({ state: 'none', pcName: '', lastSeen: null, syncFailed: false })
}

/** Hello (and sync) at start, every few minutes while in front, when the app comes back, and 5 s after a change. */
export function startLink(): () => void {
  void hello()
  let soon = 0
  const stopStamping = startStamping(() => {
    clearTimeout(soon)
    soon = window.setTimeout(() => usePcStatus.getState().state !== 'none' && void hello(), 5000)
  })
  const id = setInterval(() => document.visibilityState === 'visible' && void hello(), HELLO_MS)
  const resume = CapApp.addListener('resume', () => void hello())
  return () => {
    stopStamping()
    clearTimeout(soon)
    clearInterval(id)
    void resume.then((h) => h.remove())
  }
}
