/** A question a watched socket asks when it has been quiet; the server's answer carries the same `id`. */
export interface Watch {
  /** ms without any message before asking, and again before giving up */
  silence: number
  probe: { id: number; [key: string]: unknown }
}

/**
 * Binance sends only on trades, so a quiet pair can be silent for minutes (measured: over 2 min at 2000 trades a
 * day, nothing at all on a halted pair). It always answers LIST_SUBSCRIPTIONS though, on /ws and /stream alike.
 */
export const BINANCE_WATCH: Watch = { silence: 30_000, probe: { method: 'LIST_SUBSCRIPTIONS', id: 7 } }

/**
 * WebSocket that reconnects after drops (Binance closes streams every 24h). Failing again and again it waits longer
 * each time, 3 s doubling up to 60 s: Binance bans an IP that opens too many connections. The wait starts over once
 * the server sends something, not on opening: a server that accepts and then says nothing must not be asked every
 * minute. `onOpen`'s `again` is true after a drop, when bars may be missing.
 * With `watch` a quiet connection is asked whether it still lives, and one that does not answer (or never opens)
 * counts as dropped: after sleep or a network change it can hang without ever closing. The answer is not passed on.
 * Only for servers that answer such a question (Binance); Finnhub stays unwatched. Returns a close function.
 */
export function socket(
  url: string,
  onMessage: (msg: any) => void,
  onOpen?: (ws: WebSocket, again: boolean) => void,
  onDrop?: () => void,
  watch?: Watch
): () => void {
  let ws: WebSocket
  let closed = false
  let timer: ReturnType<typeof setTimeout>
  let quiet: ReturnType<typeof setTimeout>
  let wait = 3000
  let opened = false
  const drop = (dead: WebSocket) => {
    // Only the current socket counts: a hung one closed by the watchdog may still report its close much later.
    if (closed || dead !== ws) return
    clearTimeout(quiet)
    dead.onopen = dead.onmessage = dead.onclose = null
    dead.close()
    onDrop?.()
    timer = setTimeout(connect, wait)
    wait = Math.min(wait * 2, 60_000)
  }
  // Quiet for `silence`: ask once (if open), then quiet again: dead.
  const listen = (w: WebSocket, asked = false) => {
    if (!watch) return
    clearTimeout(quiet)
    quiet = setTimeout(() => {
      if (asked || w.readyState !== WebSocket.OPEN) return drop(w)
      w.send(JSON.stringify(watch.probe))
      listen(w, true)
    }, watch.silence)
  }
  const connect = () => {
    const w = (ws = new WebSocket(url))
    // Also a connection that never opens.
    listen(w)
    w.onopen = () => {
      listen(w)
      onOpen?.(w, opened)
      opened = true
    }
    w.onmessage = (e) => {
      wait = 3000
      listen(w)
      const msg = JSON.parse(e.data)
      if (watch && msg?.id === watch.probe.id && 'result' in msg) return
      onMessage(msg)
    }
    w.onclose = () => drop(w)
  }
  connect()
  return () => {
    closed = true
    clearTimeout(timer)
    clearTimeout(quiet)
    ws.close()
  }
}
