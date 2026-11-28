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

let current: Http = fetchHttp
export function setHttp(h: Http): void {
  current = h
}
export function http(url: string, init: HttpInit): Promise<HttpRes> {
  return current(url, init)
}
