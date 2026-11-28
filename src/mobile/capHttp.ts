import { CapacitorHttp } from '@capacitor/core'
import { netError, type Http } from '../data/http'
import { cookiePairs } from './cookies'

/** Stock requests on the phone: native HTTP, so User-Agent/Cookie headers work and CORS does not apply. */
export const capHttp: Http = async (url, init) => {
  // CapacitorHttp serializes objects itself by the content type. Parsed outside the try: a bad body is no network error.
  const data = init.body === undefined ? undefined : JSON.parse(init.body)
  let res
  try {
    res = await CapacitorHttp.request({
      url,
      method: init.method ?? 'GET',
      headers: init.headers,
      data,
      connectTimeout: init.timeoutMs,
      readTimeout: init.timeoutMs,
      disableRedirects: init.redirect === 'manual',
      responseType: 'text'
    })
  } catch (e) {
    const err = e as { message?: string; code?: string }
    throw netError(err.message ?? '', err.code)
  }
  const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '')
  const header = Object.entries(res.headers ?? {}).find(([k]) => k.toLowerCase() === 'set-cookie')?.[1]
  return {
    status: res.status,
    ok: res.status >= 200 && res.status < 300,
    text: async () => text,
    json: async () => JSON.parse(text),
    setCookies: cookiePairs(header)
  }
}
