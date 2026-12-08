import { app } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, readFileSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  agentsTicker,
  ANALYSTS,
  bridgeLlm,
  doneFromBridge,
  hideSecrets,
  keyEnvFor,
  MODEL_RE,
  modelNames,
  modelsPath,
  PROVIDERS,
  serverRoot,
  SERVER_URL_RE,
  stageOf,
  structuredFromBridge,
  type ProviderId,
  type Structured
} from '../shared/agents'
import { chronosBlock, chronosOrSkip, type ChronosSkip, type ChronosSnapshot } from '../shared/chronosLink'
import { getLang, t } from '../shared/i18n'
import { SYMBOL_RE } from '../shared/types'
import { writeFileAtomic } from './atomicFile'
import { read as readSecret, save as saveSecret } from './keys'

// TradingAgents runs in its own Python, set up on first use inside the app's data folder: uv (a single
// binary, pinned with checksums) downloads a managed Python and installs TradingAgents at a pinned commit.
// Nothing is installed system-wide and the user needs no Python of their own.
const UV_VERSION = '0.12.24'
const UV_BUILDS: Partial<Record<NodeJS.Platform, { file: string; sha256: string; exe: string }>> = {
  win32: {
    file: 'uv-x86_64-pc-windows-msvc.zip',
    sha256: '7c38608c8a18ee137d748a1773053b07ec8f3a30fab49aebaa6f4e4efeceb019',
    exe: 'uv.exe'
  },
  linux: {
    file: 'uv-x86_64-unknown-linux-gnu.tar.gz',
    sha256: 'b4dfaef47d491a7296981f8374a4595f55dbf84e8937c8ecd2983574d8bb3da6',
    exe: 'uv'
  }
}
const TRADINGAGENTS = { version: '0.7.1', commit: 'c4544913a14ed3df5f1ed7b9e8483270ce20682a' }
const PYTHON_VERSION = '3.13'
// Longest stdout line kept from the bridge; its "done" line with all reports stays well below this.
const MAX_LINE = 32 * 1024 * 1024

const base = (): string => join(app.getPath('userData'), 'agents')
const build = () => (process.arch === 'x64' ? UV_BUILDS[process.platform] : undefined)
const uvExe = (): string => join(base(), 'uv', build()?.exe ?? 'uv')
const venvPython = (): string =>
  process.platform === 'win32' ? join(base(), 'venv', 'Scripts', 'python.exe') : join(base(), 'venv', 'bin', 'python')
const markerFile = (): string => join(base(), 'installed.json')
const resource = (file: string): string =>
  app.isPackaged ? join(process.resourcesPath, 'agents', file) : join(app.getAppPath(), 'resources', 'agents', file)
const runner = (): string => resource('kandleos_agents.py')
// TradingAgents and all its dependencies with their hashes: what gets installed is exactly what was locked.
const lockFile = (): string => resource('requirements.lock')
// TradingAgents is a source archive; the setuptools that builds it is pinned the same way.
const buildConstraints = (): string => resource('build-constraints.txt')
let lockHashCache: string | undefined
/** Part of the install marker, so an updated lock or build-constraint file sets the environment up again. */
const lockHash = (): string =>
  (lockHashCache ??= createHash('sha256').update(readFileSync(lockFile())).update(readFileSync(buildConstraints())).digest('hex'))

// uv keeps its cache and the Python it downloads next to the environment, so removing the folder removes all.
const uvEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  UV_CACHE_DIR: join(base(), 'cache'),
  UV_PYTHON_INSTALL_DIR: join(base(), 'python'),
  UV_PYTHON_PREFERENCE: 'only-managed',
  UV_NO_CONFIG: '1'
})

export interface AgentsStatus {
  supported: boolean
  installed: boolean
  version?: string
}

export function agentsStatus(): AgentsStatus {
  if (!build()) return { supported: false, installed: false }
  try {
    const marker = JSON.parse(readFileSync(markerFile(), 'utf8'))
    const installed = marker.commit === TRADINGAGENTS.commit && marker.lock === lockHash() && existsSync(venvPython())
    return { supported: true, installed, version: installed ? TRADINGAGENTS.version : undefined }
  } catch {
    return { supported: true, installed: false }
  }
}

export interface SetupProgress {
  step: 'uv' | 'python' | 'packages' | 'done'
  message: string
  /** Share of the uv download, 0-1. */
  share?: number
}

/** Runs a command; each output line goes to `onLine`. Rejects with the last lines on a non-zero exit. */
function run(cmd: string, args: string[], env: NodeJS.ProcessEnv, onLine?: (line: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, windowsHide: true })
    const tail: string[] = []
    const read = (chunk: Buffer) =>
      chunk
        .toString('utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .forEach((line) => {
          tail.push(line)
          if (tail.length > 20) tail.shift()
          onLine?.(line)
        })
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(tail.slice(-6).join('\n') || `Exit ${code}`))))
  })
}

async function downloadUv(onProgress: (p: SetupProgress) => void): Promise<void> {
  const b = build()!
  const url = `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/${b.file}`
  const archive = join(base(), b.file)
  await mkdir(join(base(), 'uv'), { recursive: true })
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(t('uv-Download fehlgeschlagen (HTTP {status})', { status: res.status }))
  const total = Number(res.headers.get('content-length')) || 0
  const hash = createHash('sha256')
  let done = 0
  const meter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      hash.update(chunk)
      done += chunk.length
      if (total) onProgress({ step: 'uv', message: t('Lade uv …'), share: done / total })
      cb(null, chunk)
    }
  })
  await pipeline(Readable.fromWeb(res.body as never), meter, createWriteStream(archive))
  // A tampered or truncated program must never be run.
  if (hash.digest('hex') !== b.sha256) {
    await rm(archive, { force: true })
    throw new Error(t('uv-Download beschädigt (Prüfsumme falsch)'))
  }
  // Windows 10+ ships bsdtar, which also unpacks zip archives.
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
  const args = process.platform === 'win32' ? ['-xf', archive, '-C', join(base(), 'uv')] : ['-xzf', archive, '-C', join(base(), 'uv'), '--strip-components=1']
  await run(tar, args, process.env)
  await rm(archive, { force: true })
  if (!existsSync(uvExe())) throw new Error(t('uv nach dem Entpacken nicht gefunden'))
}

let installing: Promise<AgentsStatus> | null = null

/** Sets up Python and TradingAgents (a few hundred MB, several minutes on first use). */
export function installAgents(onProgress: (p: SetupProgress) => void): Promise<AgentsStatus> {
  if (!build()) return Promise.reject(new Error(t('Die umfassende Analyse gibt es nur für Windows und Linux (x64).')))
  // A running python.exe cannot be replaced on Windows: the half-rebuilt venv would break every later run.
  if (current || job) return Promise.reject(new Error(t('Es läuft bereits eine Analyse')))
  installing ??= (async () => {
    await rm(markerFile(), { force: true })
    if (!existsSync(uvExe())) await downloadUv(onProgress)
    onProgress({ step: 'python', message: t('Lade Python {version} …', { version: PYTHON_VERSION }) })
    await run(uvExe(), ['venv', join(base(), 'venv'), '--python', PYTHON_VERSION, '--clear'], uvEnv(), (line) =>
      onProgress({ step: 'python', message: line })
    )
    onProgress({ step: 'packages', message: t('Installiere TradingAgents {version} …', { version: TRADINGAGENTS.version }) })
    // A package or build backend that does not match its locked hash, or one missing from the lock, fails the whole install.
    await run(
      uvExe(),
      ['pip', 'install', '--python', venvPython(), '--require-hashes', '--build-constraint', buildConstraints(), '-r', lockFile()],
      uvEnv(),
      (line) => onProgress({ step: 'packages', message: line })
    )
    await writeFile(
      markerFile(),
      JSON.stringify({ commit: TRADINGAGENTS.commit, lock: lockHash(), uv: UV_VERSION, python: PYTHON_VERSION })
    )
    onProgress({ step: 'done', message: t('Fertig') })
    return agentsStatus()
  })().finally(() => (installing = null))
  return installing
}

/** Removes Python, packages and caches; stored keys and saved analyses stay. */
export async function removeAgents(): Promise<AgentsStatus> {
  // A running python.exe cannot be deleted on Windows: the venv would be left half gone but still count as installed.
  if (current || job || installing) throw new Error(t('Es läuft bereits eine Analyse'))
  // The marker first: if a delete fails halfway, the setup is offered again instead of a broken install.
  await rm(markerFile(), { force: true })
  for (const d of ['venv', 'python', 'cache', 'uv', 'work']) await rm(join(base(), d), { recursive: true, force: true })
  return agentsStatus()
}

// API keys: one encrypted file (like the Finnhub key), never handed to the window, only to the Python process.
const KEYS = [join('agents', 'keys.bin'), join('agents', 'keys.json')] as const

export function readKeys(): Record<string, string> {
  try {
    return JSON.parse(readSecret(...KEYS) ?? '{}')
  } catch {
    return {}
  }
}

/** Which keys are stored (names only). */
export function keyStatus(): Record<string, boolean> {
  return Object.fromEntries(Object.entries(readKeys()).map(([k, v]) => [k, !!v]))
}

export async function setKey(name: unknown, value: unknown): Promise<Record<string, boolean>> {
  if (typeof name !== 'string' || !keyEnvFor(name)) throw new Error(t('Unbekannter Schlüssel'))
  if (typeof value !== 'string' || !/^[\x21-\x7e]{0,300}$/.test(value)) throw new Error(t('Ungültiger Schlüssel'))
  const keys = readKeys()
  if (value) keys[name] = value
  else delete keys[name]
  await writeKeys(keys)
  return keyStatus()
}

/** Replaces all stored keys (names checked by the caller). */
export async function writeKeys(keys: Record<string, string>): Promise<void> {
  await mkdir(base(), { recursive: true })
  await saveSecret(...KEYS, Object.keys(keys).length ? JSON.stringify(keys) : '')
}

export interface AgentsRequest {
  symbol: string
  provider: ProviderId
  deepModel: string
  quickModel: string
  analysts: string[]
  debateRounds: number
  ollamaUrl?: string
  lmstudioUrl?: string
  /** The daily Chronos-2 forecast (its block goes to the market analyst), or why there is none. */
  chronos?: ChronosSnapshot | ChronosSkip
}

export interface AgentsEvent {
  event: 'step' | 'tool'
  node: string
  name?: string
  calls?: number
  tokensIn?: number
  tokensOut?: number
}

export interface SavedAnalysis {
  id: string
  symbol: string
  ticker: string
  date: string
  createdAt: number
  durationSec: number
  provider: ProviderId
  deepModel: string
  quickModel: string
  analysts: string[]
  rating: string
  reports: Record<string, string>
  stats: { calls: number; tokensIn: number; tokensOut: number }
  /** What the analysis saw of Chronos-2; missing in analyses from before the link. */
  chronos?: ChronosSnapshot | ChronosSkip
  /** Price target, entry and stop as numbers, when the models gave structured results. */
  structured?: Structured
}

function checkRequest(req: unknown): AgentsRequest {
  const r = req as AgentsRequest
  const ok =
    r &&
    typeof r.symbol === 'string' &&
    SYMBOL_RE.test(r.symbol) &&
    PROVIDERS.some((p) => p.id === r.provider) &&
    typeof r.deepModel === 'string' &&
    MODEL_RE.test(r.deepModel) &&
    typeof r.quickModel === 'string' &&
    MODEL_RE.test(r.quickModel) &&
    Array.isArray(r.analysts) &&
    r.analysts.length > 0 &&
    r.analysts.every((a) => ANALYSTS.some(([id]) => id === a)) &&
    Number.isInteger(r.debateRounds) &&
    r.debateRounds >= 1 &&
    r.debateRounds <= 3 &&
    (r.ollamaUrl === undefined || (typeof r.ollamaUrl === 'string' && SERVER_URL_RE.test(r.ollamaUrl))) &&
    (r.lmstudioUrl === undefined || (typeof r.lmstudioUrl === 'string' && SERVER_URL_RE.test(r.lmstudioUrl)))
  if (!ok) throw new Error(t('Ungültige Anfrage für die Analyse'))
  // An unusable forecast does not refuse the analysis; it runs without Chronos and says so.
  const chronos = r.chronos === undefined ? undefined : chronosOrSkip(r.chronos)
  // The prompt text is written here from the checked numbers, never taken as sent (a window or phone could put
  // anything into the analyst's prompt).
  return { ...r, chronos: chronos && 'block' in chronos ? { ...chronos, block: chronosBlock(chronos) } : chronos }
}

// CON, PRN, AUX, NUL, COM1, LPT1 … are device names on Windows, not folders; CON and PRN are real tickers too.
const resultsDir = (symbol: string): string =>
  join(base(), 'results', symbol.replace(/[^A-Z0-9.=^-]/gi, '_').replace(/^(CON|PRN|AUX|NUL|COM\d|LPT\d)(?=\.|$)/i, '$1_'))
let current: ChildProcess | null = null

/** The run going on now, for a phone that started it or a window that did not (link ops agents.job). */
export interface AgentsJob {
  symbol: string
  started: number
  stage: number
  node: string
  tool: string
  calls: number
  tokensIn: number
  tokensOut: number
  /** 'pc' or the id of the phone that started it. */
  by: string
}
/** How the last run ended: the saved analysis, or the error. */
export interface AgentsEnd {
  started: number
  symbol: string
  by: string
  id?: string
  rating?: string
  error?: string
}
let job: AgentsJob | null = null
// The last few ends, not only the latest: a phone asking late must still find its own run after another one ran.
let ends: AgentsEnd[] = []
const ended = (e: AgentsEnd) => (ends = [e, ...ends].slice(0, 10))
/** `now`: this clock, so a phone can show how long the run has been going whatever its own clock says. */
export const agentsJob = (started?: number): { running: AgentsJob | null; last: AgentsEnd | null; now: number } => ({
  running: job,
  // With `started` the end of that very run, else the latest.
  last: (started === undefined ? ends[0] : ends.find((e) => e.started === started)) ?? null,
  now: Date.now()
})

/** Runs TradingAgents for a symbol as of today; progress goes to `onEvent`, the saved result is returned. */
export async function runAgents(reqArg: unknown, onEvent: (e: AgentsEvent) => void, by = 'pc'): Promise<SavedAnalysis> {
  const req = checkRequest(reqArg)
  if (!agentsStatus().installed) throw new Error(t('Die umfassende Analyse ist noch nicht eingerichtet'))
  if (current || job) throw new Error(t('Es läuft bereits eine Analyse'))
  const started = Date.now()
  job = { symbol: req.symbol, started, stage: 0, node: '', tool: '', calls: 0, tokensIn: 0, tokensOut: 0, by }
  const track = (e: AgentsEvent) => {
    if (job?.started === started)
      job = {
        ...job,
        stage: Math.max(job.stage, stageOf(e.node)),
        node: e.node || job.node,
        tool: e.event === 'tool' ? e.name ?? '' : job.tool,
        calls: e.calls ?? job.calls,
        tokensIn: e.tokensIn ?? job.tokensIn,
        tokensOut: e.tokensOut ?? job.tokensOut
      }
    onEvent(e)
  }
  try {
    const saved = await runChecked(req, track, started)
    ended({ started, symbol: req.symbol, by, id: saved.id, rating: saved.rating })
    return saved
  } catch (e) {
    ended({ started, symbol: req.symbol, by, error: (e as Error).message })
    throw e
  } finally {
    job = null
  }
}

async function runChecked(req: AgentsRequest, onEvent: (e: AgentsEvent) => void, started: number): Promise<SavedAnalysis> {
  const keys = readKeys()
  const keyEnv = keyEnvFor(req.provider)
  if (keyEnv && !keys[req.provider]) {
    const provider = t(PROVIDERS.find((p) => p.id === req.provider)?.label ?? req.provider)
    throw new Error(t('Kein API-Key für {provider} hinterlegt', { provider }))
  }
  const { ticker, assetType } = agentsTicker(req.symbol)
  // The analysis date is today in local time; TradingAgents fetches data up to it.
  const date = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  // TradingAgents keeps a memory in here and feeds old decisions into later runs: local and cloud runs get separate
  // folders, so text from an Ollama/LM Studio run never goes to a built-in cloud provider later (audit run-2, 08.12.).
  // The memory of the shared folder used before stays unread.
  const workDir = join(base(), 'work', keyEnv ? 'cloud' : 'local')
  await mkdir(workDir, { recursive: true })
  const env: NodeJS.ProcessEnv = { ...process.env }
  // LangSmith tracing switched on for the user's own projects would upload every prompt and the market data.
  env.LANGSMITH_TRACING = env.LANGCHAIN_TRACING_V2 = 'false'
  if (keyEnv) env[keyEnv] = keys[req.provider]
  if (keys.fred) env.FRED_API_KEY = keys.fred
  const llm = bridgeLlm(req.provider, req)
  Object.assign(env, llm.env)
  // TradingAgents would send this key from the user's environment to a local (or foreign) OpenAI-compatible server.
  // Empty, not deleted: TradingAgents loads a .env found above its folder, which fills in only unset variables;
  // an empty key makes it send its placeholder.
  env.OPENAI_COMPATIBLE_API_KEY = ''

  const result = await new Promise<{ rating: string; reports: Record<string, string>; stats: SavedAnalysis['stats']; structured?: unknown }>(
    (resolve, reject) => {
      // -I: no PYTHON* variables, user site or script folder on the path, so nothing outside the venv loads;
      // -X utf8 replaces PYTHONUTF8, which -I ignores.
      const child = spawn(venvPython(), ['-I', '-X', 'utf8', runner()], { env, cwd: workDir, windowsHide: true })
      current = child
      const stderr: string[] = []
      let error = ''
      let done: { rating: string; reports: Record<string, string>; stats: SavedAnalysis['stats']; structured?: unknown } | null = null
      let buffer = ''
      // Decoded as one stream: a character split between two chunks would otherwise turn into "�".
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        buffer += chunk
        // A line without end (a library dumping data) must not grow without bound; the bridge's own lines are far smaller.
        if (buffer.length > MAX_LINE && !buffer.includes('\n')) buffer = ''
        let nl: number
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl)
          buffer = buffer.slice(nl + 1)
          try {
            const msg = JSON.parse(line)
            if (msg.event === 'done') done = doneFromBridge(msg)
            else if (msg.event === 'error') error = typeof msg.message === 'string' ? msg.message : ''
            else if (msg.event === 'step' || msg.event === 'tool') onEvent(msg)
          } catch {
            // Not one of ours: a library printing to stdout.
          }
        }
      })
      child.stderr.on('data', (chunk: Buffer) => {
        stderr.push(...chunk.toString('utf8').split(/\r?\n/).filter(Boolean))
        if (stderr.length > 40) stderr.splice(0, stderr.length - 40)
      })
      child.on('error', reject)
      child.on('close', (code, signal) => {
        current = null
        if (done) resolve(done)
        else if (signal || child.killed) reject(new Error(t('Abgebrochen')))
        else reject(new Error(hideSecrets(error || stderr.slice(-8).join('\n'), env) || t('Analyse beendet mit Code {code}', { code: String(code) })))
      })
      child.stdin.end(
        JSON.stringify({
          ticker,
          assetType,
          date,
          provider: llm.provider,
          deepModel: req.deepModel,
          quickModel: req.quickModel,
          analysts: req.analysts,
          debateRounds: req.debateRounds,
          // Only the market analyst reads it (see the bridge); empty when there is no forecast.
          chronosContext: req.chronos && 'block' in req.chronos ? req.chronos.block : '',
          // TradingAgents writes its reports in the interface language.
          language: getLang() === 'de' ? 'German' : 'English',
          workDir: workDir.replace(/\\/g, '/')
        })
      )
    }
  )

  const saved: SavedAnalysis = {
    id: `${date}_${started}`,
    symbol: req.symbol,
    ticker,
    date,
    createdAt: started,
    durationSec: Math.round((Date.now() - started) / 1000),
    provider: req.provider,
    deepModel: req.deepModel,
    quickModel: req.quickModel,
    analysts: req.analysts,
    rating: result.rating,
    reports: result.reports,
    stats: result.stats,
    ...(req.chronos && { chronos: req.chronos }),
    ...(structuredFromBridge(result.structured) && { structured: structuredFromBridge(result.structured) })
  }
  await saveAnalysis(saved)
  return saved
}

/** Writes one analysis to results/<symbol>/<id>.json; the caller has checked symbol and id. */
export async function saveAnalysis(a: SavedAnalysis): Promise<void> {
  await mkdir(resultsDir(a.symbol), { recursive: true })
  // A paid analysis must not end up as half a file when the app quits while writing.
  await writeFileAtomic(join(resultsDir(a.symbol), `${a.id}.json`), JSON.stringify(a))
}

/** Every saved analysis of every symbol, for the backup file. Unreadable files are skipped. */
export async function allAnalyses(): Promise<unknown[]> {
  const root = join(base(), 'results')
  const out: unknown[] = []
  for (const dir of await readdir(root).catch(() => [])) {
    for (const f of await readdir(join(root, dir)).catch(() => [])) {
      if (!f.endsWith('.json')) continue
      try {
        out.push(JSON.parse(await readFile(join(root, dir, f), 'utf8')))
      } catch {
        // A damaged file is left out rather than failing the whole export.
      }
    }
  }
  return out
}

export function cancelAgents(): void {
  current?.kill()
}

export const agentsRunning = (): boolean => current !== null

/** Saved analyses of a symbol, newest first. */
export async function listAnalyses(symbol: unknown): Promise<SavedAnalysis[]> {
  if (typeof symbol !== 'string' || !SYMBOL_RE.test(symbol)) return []
  try {
    const files = (await readdir(resultsDir(symbol))).filter((f) => f.endsWith('.json')).sort().reverse().slice(0, 20)
    // A damaged file (cut off by a crash while saving) is left out instead of hiding all the others.
    const read = (f: string) => readFile(join(resultsDir(symbol), f), 'utf8').then(JSON.parse).catch(() => null)
    return (await Promise.all(files.map(read))).filter(Boolean)
  } catch {
    return []
  }
}

/** Models a local Ollama has pulled or LM Studio offers, or null when it does not answer. */
export async function localModels(provider: unknown, url: unknown): Promise<string[] | null> {
  if (provider !== 'ollama' && provider !== 'lmstudio') return null
  if (typeof url !== 'string' || !SERVER_URL_RE.test(url)) return null
  try {
    const res = await fetch(serverRoot(url) + modelsPath(provider), { signal: AbortSignal.timeout(3000) })
    // Another server at that address answers, but not with a model list.
    if (!res.ok) return null
    return modelNames(provider, await res.json())
  } catch {
    return null
  }
}
