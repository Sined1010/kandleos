// The backup file (Settings → Back up data): store, saved analyses and, only with a password, the API keys.
// A backup may come from someone else, so everything read from it is checked here before backup.ts writes it.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import type { SavedAnalysis } from './agents'
import { keyEnvFor } from '../shared/agents.ts'
import { t } from '../shared/i18n.ts'
import { checkAnalyses } from '../shared/savedAnalysis.ts'
import { STORE_VERSION, storeShapeOk } from '../shared/storeShape.ts'
import { unitsOf, unitsOk, type SyncSlice } from '../shared/sync.ts'
import { ALPACA_KEY_RE, FINNHUB_KEY_RE, isObj, MIN_PASSWORD } from '../shared/types.ts'

export const MAX_BACKUP_BYTES = 50 * 1024 * 1024

export interface BackupKeys {
  finnhub?: string
  alpaca?: { id: string; secret: string }
  /** Provider and FRED keys of the comprehensive analysis, by key name (shared/agents.ts). */
  agents?: Record<string, string>
}

/** Keys encrypted with a password: scrypt derives the AES-256-GCM key, the tag detects a wrong password. */
export interface SealedKeys {
  kdf: 'scrypt'
  n: number
  r: number
  p: number
  salt: string
  iv: string
  tag: string
  data: string
}

export interface Backup {
  app: 'KandleOS'
  format: 1
  appVersion: string
  exportedAt: string
  /** The persisted store as zustand writes it ({ state, version }); null if nothing was saved yet. */
  store: { state: Record<string, unknown>; version: number } | null
  analyses: SavedAnalysis[]
  keys: SealedKeys | null
  /**
   * Forecast archive: its lines as one text and the summary. Missing in older files; its content is checked when
   * main imports it (archiveFile.ts), so here only the shape counts.
   */
  archive?: { archive: string; summary: unknown }
  /** Paper-trading lines as one text; missing in older files, checked line by line when main imports it. */
  practice?: string
}

// Fixed cost: an imported file cannot pick parameters that make deriving the key hang.
const N = 2 ** 15
const R = 8
const P = 1
const derive = (password: string, salt: Buffer): Buffer =>
  scryptSync(password.normalize('NFC'), salt, 32, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 })

export { MIN_PASSWORD }

export function sealKeys(keys: BackupKeys, password: string): SealedKeys {
  if (password.length < MIN_PASSWORD) throw new Error(t('Das Passwort muss mindestens {n} Zeichen haben.', { n: String(MIN_PASSWORD) }))
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', derive(password, salt), iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(keys), 'utf8'), cipher.final()])
  const b64 = (b: Buffer) => b.toString('base64')
  return { kdf: 'scrypt', n: N, r: R, p: P, salt: b64(salt), iv: b64(iv), tag: b64(cipher.getAuthTag()), data: b64(data) }
}

/** Decrypts and checks the keys; throws on a wrong password or invalid content. */
export function openKeys(sealed: SealedKeys, password: string): BackupKeys {
  let plain: string
  try {
    const decipher = createDecipheriv('aes-256-gcm', derive(password, Buffer.from(sealed.salt, 'base64')), Buffer.from(sealed.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'))
    plain = Buffer.concat([decipher.update(Buffer.from(sealed.data, 'base64')), decipher.final()]).toString('utf8')
  } catch {
    throw new Error(t('Falsches Passwort'))
  }
  return checkKeys(JSON.parse(plain))
}

const LOCAL_URL = /^https?:\/\/(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|\[::1\])(:\d{1,5})?(\/|$)/i
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const fail = (): never => {
  throw new Error(t('Keine gültige KandleOS-Sicherung'))
}

/** Same rules as entering the keys by hand (index.ts, alpaca.ts, agents.ts). */
export function checkKeys(v: unknown): BackupKeys {
  if (!isObj(v)) return fail()
  const out: BackupKeys = {}
  if (v.finnhub !== undefined) {
    if (typeof v.finnhub !== 'string' || !v.finnhub || !FINNHUB_KEY_RE.test(v.finnhub)) return fail()
    out.finnhub = v.finnhub
  }
  if (v.alpaca !== undefined) {
    const a = v.alpaca
    if (!isObj(a) || typeof a.id !== 'string' || typeof a.secret !== 'string') return fail()
    if (!ALPACA_KEY_RE.test(a.id) || !ALPACA_KEY_RE.test(a.secret)) return fail()
    out.alpaca = { id: a.id, secret: a.secret }
  }
  if (v.agents !== undefined) {
    if (!isObj(v.agents)) return fail()
    out.agents = {}
    for (const [name, value] of Object.entries(v.agents)) {
      if (!keyEnvFor(name) || typeof value !== 'string' || !/^[\x21-\x7e]{1,300}$/.test(value)) return fail()
      out.agents[name] = value
    }
  }
  return out
}

const SEALED_FIELDS = ['salt', 'iv', 'tag', 'data'] as const

/**
 * Watchlist and tabs the phone sync can carry. The phone refuses a whole sync answer over one unit it cannot read,
 * so a folder symbol with a space or a name key with ':' would stop every PC → phone sync (audit run-2, 08.12.).
 * Drawings and alarms count in full (the app keeps each small, at most 64 points); a drawing on a tab that does not
 * exist is hidden and could never be deleted. Charts count only with their ids, so a big chart cannot block restoring
 * a backup (it shows in the chart list and can be deleted there). The steps of migrate (useStore.ts) that make units
 * are followed: a v1 watchlist becomes folders, v3 drawings get a tab.
 */
function syncable(s: Record<string, unknown>, version: number): boolean {
  const list = (k: string): unknown[] => (Array.isArray(s[k]) ? (s[k] as unknown[]) : [])
  const drawings = isObj(s.drawings) ? (version < 4 ? Object.fromEntries(Object.entries(s.drawings).map(([key, l]) => [`t:${key}`, l])) : s.drawings) : {}
  const folders = version < 2 && Array.isArray(s.watchlist) ? [...list('folders'), { id: 'w', symbols: s.watchlist }] : list('folders')
  const charts = list('charts').filter(isObj).map((c) => ({ id: c.id }))
  try {
    const slice = { folders, pinned: list('pinned'), names: isObj(s.names) ? s.names : {}, tabs: list('tabs'), drawings, charts, indicators: {}, alarms: list('alarms').filter(isObj) }
    return unitsOk(unitsOf(slice as unknown as SyncSlice))
  } catch {
    return false
  }
}

/** Parses and checks a backup file. Invalid analyses are dropped; anything else invalid rejects the file. */
export function parseBackup(text: string): Backup {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return fail()
  }
  if (!isObj(v) || v.app !== 'KandleOS' || v.format !== 1) return fail()
  const store = v.store
  if (isObj(store) && typeof store.version === 'number' && store.version > STORE_VERSION)
    throw new Error(t('Die Sicherung stammt von einer neueren KandleOS-Version.'))
  // A store the app would trip over at every start never gets in.
  if (store !== null && !(isObj(store) && storeShapeOk(store.state, store.version) && syncable(store.state as Record<string, unknown>, store.version as number))) return fail()
  if (!Array.isArray(v.analyses) || v.analyses.length > 10_000) return fail()
  const keys = v.keys
  if (keys !== null) {
    if (!isObj(keys) || keys.kdf !== 'scrypt' || keys.n !== N || keys.r !== R || keys.p !== P) return fail()
    if (!SEALED_FIELDS.every((f) => typeof keys[f] === 'string' && /^[A-Za-z0-9+/=]{1,200000}$/.test(keys[f] as string))) return fail()
  }
  // An old store (version < 3) still carried the Finnhub key; its migration would write it into the key file
  // without the password. Keys come only from the sealed part.
  let cleanStore = store as Backup['store']
  if (cleanStore) {
    const { finnhubKey: _, ...state } = cleanStore.state
    // A foreign backup could send the next analysis (also one started from the phone) to its own server: only an
    // Ollama or LM Studio on this computer comes along, any other address is entered again by hand.
    const agents = state.agentsConfig
    if (isObj(agents)) {
      const rest = { ...agents }
      for (const key of ['ollamaUrl', 'lmstudioUrl'])
        if (typeof rest[key] === 'string' && !LOCAL_URL.test(rest[key] as string)) delete rest[key]
      state.agentsConfig = rest
    }
    // The phone refuses every sync answer with a stamp that is not a finite number (1e999 parses as Infinity), and a
    // stamp from the future would win every later clash. A dropped stamp is set anew at the next sync.
    const now = Date.now()
    if (isObj(state.sync) && isObj(state.sync.stamps))
      state.sync = { ...state.sync, stamps: Object.fromEntries(Object.entries(state.sync.stamps).filter(([, x]) => typeof x === 'number' && Number.isFinite(x) && x <= now)) }
    cleanStore = { state, version: cleanStore.version }
  }
  return {
    app: 'KandleOS',
    format: 1,
    appVersion: str(v.appVersion, 40) ? v.appVersion : '',
    exportedAt: str(v.exportedAt, 40) ? v.exportedAt : '',
    store: cleanStore,
    analyses: checkAnalyses(v.analyses),
    keys: keys as SealedKeys | null,
    ...(isObj(v.archive) && typeof v.archive.archive === 'string' && { archive: { archive: v.archive.archive, summary: v.archive.summary } }),
    ...(typeof v.practice === 'string' && { practice: v.practice })
  }
}
