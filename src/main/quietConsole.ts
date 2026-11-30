import type { EventEmitter } from 'node:events'

/**
 * Console output must never crash KandleOS. Started from a terminal that is closed later, every console write fails
 * (EIO for a closed terminal, EPIPE for a closed pipe) and comes back as an 'error' event on the stream. Node's console
 * guards each write only until its own write returns; a second write in between left the event without a listener,
 * and Electron showed it as a crash dialog. There is nowhere left to report it, so it is dropped.
 */
export function quietConsole(streams: EventEmitter[] = [process.stdout, process.stderr]): void {
  for (const s of streams) s.on('error', () => {})
}
