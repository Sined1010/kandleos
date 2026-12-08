// The phone side of the PC link, without Capacitor (link.ts wires storage and the store): pairing and calls.
// The phone always asks, the PC only answers; every message is sealed with the device key (shared/link.ts).
import type { Http } from '../data/http.ts'
import { fromB64url, nextCtr, openEnvelope, sealEnvelope, type Envelope, type PairingCode, type SourceKeys } from '../shared/link.ts'

export interface Pairing {
  pcId: string
  pcName: string
  /** Last address that answered first. */
  addrs: string[]
  port: number
  deviceId: string
  /** base64url, 32 bytes. */
  key: string
  lastCtr: number
}

export interface LinkDeps {
  http: Http
  load(): Promise<Pairing | null>
  save(p: Pairing): Promise<void>
  /** The PC no longer knows this phone: clear the pairing and what came with it. */
  onRemoved(): Promise<void>
}

const TIMEOUT_MS = 4000
// Connect and read time out on their own, but the read timer restarts with every byte: a host at a saved address that
// trickles its reply would hold the one call queue for ever. Both limits together are the most a reply may take.
const deadline = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise((ok, fail) => {
    const id = setTimeout(() => fail(new Error('timeout')), ms)
    p.then(ok, fail).finally(() => clearTimeout(id))
  })
const url =(addr: string, port: number) => `http://${addr.includes(':') ? `[${addr}]` : addr}:${port}/k`

export function createLinkClient(deps: LinkDeps) {
  /** Sends one sealed message to the first address that answers with a reply to exactly this message. */
  async function send(addrs: string[], port: number, key: Uint8Array<ArrayBuffer>, device: string, ctr: number, body: Record<string, unknown>, timeoutMs = TIMEOUT_MS) {
    const env = await sealEnvelope(key, device, { ctr, ...body }, 'req')
    for (const addr of addrs) {
      let reply: unknown
      try {
        const res = deps
          .http(url(addr, port), { method: 'POST', body: JSON.stringify(env), headers: { 'Content-Type': 'application/json' }, timeoutMs })
          .then((r) => (r.ok ? r.json() : undefined))
        reply = await deadline(res, 2 * timeoutMs)
      } catch {
        continue
      }
      if (reply === undefined) continue
      // Anything not sealed with our key (another PC on an old address, a stranger) is not an answer.
      const opened = await openEnvelope(key, reply as Envelope, ctr - 1, 'res')
      // Only the answer to this very message counts (same counter), never an old one. The PC does not count agents.job
      // (linkHandler.ts UNCOUNTED), so its counter may come again here: the op it answers must match too, if stamped
      // (a 1.0.1 PC stamps none).
      if (opened.ok && opened.body.ctr === ctr && (opened.body.op === undefined || opened.body.op === body.op)) return { addr, body: opened.body }
    }
    return null
  }

  /** `via`: ask only these addresses (learn); the one that answers goes in front like any other. */
  async function callNow(op: string, args?: unknown, timeoutMs?: number, via?: string[]): Promise<unknown> {
    const p = await deps.load()
    if (!p) throw new Error('not-paired')
    const ctr = nextCtr(p.lastCtr)
    // Saved before sending: the app never uses a counter twice, even if it dies mid-request (the background check may
    // reuse one, see send).
    await deps.save({ ...p, lastCtr: ctr })
    const got = await send(via ?? p.addrs, p.port, fromB64url(p.key)!, p.deviceId, ctr, { op, args }, timeoutMs)
    if (!got) throw new Error('offline')
    // Sealed with our own key, so it really is our PC saying it removed this phone.
    if (got.body.error === 'removed') {
      await deps.onRemoved()
      throw new Error('removed')
    }
    if (got.addr !== p.addrs[0]) {
      // Read again: while a long call ran, the phone may have been unpaired or paired with another PC.
      const now = await deps.load()
      if (now?.deviceId === p.deviceId) await deps.save({ ...now, addrs: [got.addr, ...now.addrs.filter((a) => a !== got.addr)].slice(0, 8) })
    }
    if (typeof got.body.error === 'string') throw new Error(got.body.error)
    return got.body.res
  }

  // One call at a time: two at once would read the same counter, and the PC drops the later one as a replay.
  let queue: Promise<unknown> = Promise.resolve()
  const queued = (fn: () => Promise<unknown>) => {
    const run = queue.then(fn)
    queue = run.catch(() => {})
    return run
  }

  return {
    async pair(code: PairingCode, name: string): Promise<{ pairing: Pairing; keys: SourceKeys }> {
      const key = fromB64url(code.key)!
      const got = await send(code.addrs, code.port, key, 'pair', nextCtr(0), { op: 'pair', name })
      const b = got && 'body' in got ? got.body : null
      if (!b || typeof b.deviceId !== 'string' || fromB64url(String(b.deviceKey))?.length !== 32) throw new Error('offline')
      const pairing: Pairing = {
        pcId: String(b.pcId),
        pcName: String(b.pcName),
        addrs: [got!.addr, ...code.addrs.filter((a) => a !== got!.addr)],
        port: code.port,
        deviceId: b.deviceId,
        key: String(b.deviceKey),
        lastCtr: 0
      }
      await deps.save(pairing)
      return { pairing, keys: b.keys as SourceKeys }
    },

    /** `timeoutMs` per address: a forecast takes the PC far longer than a hello. */
    call: (op: string, args?: unknown, timeoutMs?: number): Promise<unknown> => queued(() => callNow(op, args, timeoutMs)),

    /** New addresses of the paired PC (from an unchecked code): kept only if one answers sealed with the device key. */
    learn: (addrs: string[]): Promise<unknown> => queued(() => callNow('hello', undefined, undefined, addrs))
  }
}
