// The one door stock requests go through, so the same code runs in Electron's main process (plain fetch)
// and on Android (native HTTP, src/mobile/capHttp.ts), where a WebView fetch could not send a User-Agent
// or Cookie header and would be stopped by CORS.

import { t } from '../shared/i18n.ts'

export interface HttpInit {
  headers?: Record<string, string>
  /** 'manual': report a redirect (status 3xx) instead of following it. */
  redirect?: 'manual'
  timeoutMs: number
  /** GET by default; the phone link POSTs JSON. */
  method?: 'GET' | 'POST'
  body?: string
}
export interface HttpRes {
  status: number
  ok: boolean
  json(): Promise<any>
  text(): Promise<string>
  /** Cookies the server set, as "name=value" without attributes. */
  setCookies: string[]
}
export type Http = (url: string, init: HttpInit) => Promise<HttpRes>

const NO_NET = /unable to resolve host|no address associated|failed to connect|network is unreachable|connection abort/i

/**
 * A request that got no answer, named as fetch names it (TypeError, a timeout TimeoutError): stocks.ts counts those as
 * the source failing. Android's own wording ("Unable to resolve host …") means nothing to the user; `code` is the Java
 * exception's class, which Capacitor sends along. The message is never empty, or stocks.ts would drop the error.
 */
export function netError(msg: string, code?: string): Error {
  const timeout = code === 'SocketTimeoutException' || /timeout|timed out/i.test(msg)
  const offline = code === 'UnknownHostException' || (!timeout && NO_NET.test(msg))
  const err = new Error(offline ? t('Keine Internetverbindung') : timeout || !msg ? t('Keine Antwort vom Server') : msg)
  // Android reads a 4xx without a body as FileNotFoundException: the server did answer, so no source failure.
  if (code !== 'FileNotFoundException') err.name = timeout ? 'TimeoutError' : 'TypeError'
  return err
}

export const fetchHttp: Http = async (url, init) => {
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    body: init.body,
    headers: init.headers,
    redirect: init.redirect ?? 'follow',
    signal: AbortSignal.timeout(init.timeoutMs)
  })
  return {
    status: res.status,
    ok: res.ok,
    json: () => res.json(),
    text: () => res.text(),
    setCookies: res.headers.getSetCookie().map((c) => c.split(';')[0])
  }
}

const PAUSE_FIRST_MS = 30_000
const PAUSE_MAX_MS = 5 * 60_000
/** Per server and key: a pause after "too many requests" (429), doubling while it keeps refusing. */
const pauses = new Map<string, { until: number; ms: number }>()
const TOO_MANY: HttpRes = { status: 429, ok: false, json: async () => ({}), text: async () => '', setCookies: [] }

let current: Http = fetchHttp
export function setHttp(h: Http): void {
  current = h
  pauses.clear()
}
/**
 * Every source request (PC and phone). A server that answered 429 is not asked again during its pause, 30 s doubling
 * up to 5 min; the callers get the same 429 as from the server. Any other answer ends the pause. The cap is low:
 * chart loading and prices from that server (query1 for Yahoo; search is query2) wait the same pause.
 * shortcut: the message stays "<host> HTTP 429" (also on the chart); a friendlier "Yahoo pausiert kurz" if users ask.
 */
export async function http(url: string, init: HttpInit): Promise<HttpRes> {
  // Finnhub and Alpaca count their limits per key: a new key must be asked (finnhubCheck reads a 429 as "valid").
  const key = new URL(url).host + '|' + (init.headers?.['X-Finnhub-Token'] ?? init.headers?.['APCA-API-KEY-ID'] ?? '')
  const paused = pauses.get(key)
  // A pause further away than its own length: the clock was set back.
  if (paused && Date.now() < paused.until && paused.until - Date.now() <= paused.ms) return TOO_MANY
  const res = await current(url, init)
  // Only the pause seen when asking: a slow answer to a request sent before a 429 must not lift the newer pause.
  if (res.status !== 429) {
    if (pauses.get(key) === paused) pauses.delete(key)
  } else {
    // A pause long over (more than its own length ago) starts again at the first step.
    const last = paused && Date.now() - paused.until <= paused.ms ? paused : undefined
    const ms = last ? Math.min(last.ms * 2, PAUSE_MAX_MS) : PAUSE_FIRST_MS
    pauses.set(key, { until: Date.now() + ms, ms })
  }
  return res
}
