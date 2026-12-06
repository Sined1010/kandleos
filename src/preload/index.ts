import { contextBridge, ipcRenderer } from 'electron'
import type { AgentsEnd, AgentsEvent, AgentsJob, AgentsRequest, AgentsStatus, SavedAnalysis, SetupProgress } from '../main/agents'
import type { BackupSummary } from '../main/backup'
import type { LinkStatus } from '../main/link'
import type { ArchiveEntry, Settlement, SummaryRow } from '../shared/archive'
import type { PracticeLine } from '../shared/practice'
import type { EventsResult } from '../shared/events'
import type { CandleData, CompanyInfo, OlderRequest, Quote, SearchResult, Timeframe } from '../shared/types'

/** Subscribes to a main-process event channel; returns the unsubscribe function. */
function listen<T>(channel: string, cb: (value: T) => void): () => void {
  const handler = (_e: unknown, value: T) => cb(value)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api = {
  storeGet: (): string | null => {
    const v = ipcRenderer.sendSync('store:get')
    // A store main could not read: the store's load fails (useStore.ts onRehydrateStorage).
    if (v && typeof v === 'object') throw new Error(String(v.locked))
    return v
  },
  /** Language for texts the main process produces (error messages, names). */
  setLanguage: (lang: string): void => ipcRenderer.send('app:language', lang),
  /**
   * Where stock prices come from (StockSource); main routes candles, quotes, search and names by it.
   * `yahooExtra`: with Alpaca, what Alpaca does not have comes from Yahoo.
   */
  setStockSource: (source: string, yahooExtra = false): void => ipcRenderer.send('app:stock-source', source, yahooExtra),
  alpacaHasKeys: (): Promise<boolean> => ipcRenderer.invoke('alpaca:has-keys'),
  /** Checks the key pair with Alpaca and stores it encrypted; resolves to an error message or null. Empty removes it. */
  alpacaSetKeys: (id: string, secret: string): Promise<string | null> => ipcRenderer.invoke('alpaca:set-keys', id, secret),
  storeSet: (data: string): Promise<boolean> => ipcRenderer.invoke('store:set', data),
  keyGet: (): string => ipcRenderer.sendSync('key:get'),
  keySet: (key: string): Promise<void> => ipcRenderer.invoke('key:set', key),
  /**
   * `extended`: intraday candles include pre-market and after-hours trading (Yahoo only).
   * `older`: the section just before that time, from the same source; empty candles mean history ends.
   */
  stockCandles: (symbol: string, tf: Timeframe, key: string, extended = false, older?: OlderRequest): Promise<CandleData> =>
    ipcRenderer.invoke('stocks:candles', symbol, tf, key, extended, older),
  stockQuotes: (symbols: string[]): Promise<{ quotes: Record<string, Quote>; error: string | null }> =>
    ipcRenderer.invoke('stocks:quotes', symbols),
  searchSymbols: (query: string): Promise<SearchResult[]> => ipcRenderer.invoke('symbols:search', query),
  /** The search got the focus (or, with `wkn`, a digit): loads the lists it matches against ahead of it. */
  warmSearch: (wkn?: boolean): void => ipcRenderer.send('symbols:warm', wkn === true),
  finnhubCheck: (key: string): Promise<string | null> => ipcRenderer.invoke('finnhub:check', key),
  symbolName: (symbol: string): Promise<string | null> => ipcRenderer.invoke('symbols:name', symbol),
  /** Profile of a stock for the info button: Finnhub with a key, otherwise Yahoo if switched on. */
  companyInfo: (symbol: string, key: string): Promise<CompanyInfo> => ipcRenderer.invoke('stocks:info', symbol, key),
  /** Insider dealings, 8-K filings and news of a symbol (BaFin or Finnhub), kept 15 minutes in main. */
  events: (symbol: string, key: string): Promise<EventsResult> => ipcRenderer.invoke('events:get', symbol, key),
  /** Backup file: main shows the file dialogs; keys go into the file only encrypted with the password. */
  backup: {
    /** Resolves to the saved path, or null if the dialog was cancelled. */
    export: (withKeys: boolean, password: string): Promise<string | null> =>
      ipcRenderer.invoke('backup:export', { withKeys, password }),
    /** Picks and checks a file; null if cancelled. */
    pick: (): Promise<BackupSummary | null> => ipcRenderer.invoke('backup:pick'),
    /** Imports the picked file (keys only with the right password; empty skips them), then the window reloads. */
    apply: (password: string): Promise<void> => ipcRenderer.invoke('backup:apply', password)
  },
  /** Opens the third-party license file; resolves to an error message, or '' on success. */
  openLicenses: (): Promise<string> => ipcRenderer.invoke('app:licenses'),
  /** Newest KandleOS release on GitHub ("0.4.1"), null when GitHub could not be reached. */
  latestVersion: (): Promise<string | null> => ipcRenderer.invoke('app:latest-version'),
  /**
   * Chronos-2 forecast per price series: the 21 quantiles (shared/forecast.ts) for each of the next 64 bars.
   * Series sharing a group id are forecast together; without `groups` each stands alone.
   */
  forecast: (series: number[][], groups?: number[]): Promise<number[][][]> =>
    ipcRenderer.invoke('forecast:run', series, groups),
  /** Archive of shown forecasts, settled later against the real closes (main checks every input). */
  archive: {
    /** Resolves to false when a forecast for that candle (or an overlapping automatic one) is already there. */
    add: (entry: ArchiveEntry): Promise<boolean> => ipcRenderer.invoke('archive:add', entry),
    /** Unsettled forecasts whose last bar has closed, oldest first; all symbols without an argument. */
    due: (symbol?: string): Promise<ArchiveEntry[]> => ipcRenderer.invoke('archive:due', symbol),
    settle: (id: string, result: Settlement | 'unsettleable'): Promise<void> => ipcRenderer.invoke('archive:settle', id, result),
    /** Running totals; with a key (summaryKey) only that row. */
    summary: (key?: string): Promise<Record<string, SummaryRow>> => ipcRenderer.invoke('archive:summary', key),
    clear: (): Promise<void> => ipcRenderer.invoke('archive:clear')
  },
  /** Paper-trading bookings (replay); main checks every line. */
  practice: {
    list: (): Promise<PracticeLine[]> => ipcRenderer.invoke('practice:list'),
    append: (lines: PracticeLine[]): Promise<void> => ipcRenderer.invoke('practice:append', lines)
  },
  /** Journal CSV through a save dialog; resolves to the file path, or null if cancelled. */
  journal: { saveCsv: (text: string, name: string): Promise<string | null> => ipcRenderer.invoke('journal:saveCsv', text, name) },
  /** Takes the chart area (CSS px) as a picture; chartImage then copies it ('copied') or saves it (path, or null if cancelled). */
  chartCapture: (rect: { x: number; y: number; width: number; height: number }): Promise<void> => ipcRenderer.invoke('chart:capture', rect),
  chartImage: (name: string, mode: 'copy' | 'save'): Promise<string | null> => ipcRenderer.invoke('chart:image', name, mode),
  /** Whether the forecast model is downloaded already (about 480 MB otherwise). */
  modelReady: (): Promise<boolean> => ipcRenderer.invoke('forecast:model-ready'),
  /** Model download progress in percent; returns an unsubscribe function. */
  onForecastProgress: (cb: (pct: number) => void): (() => void) => listen('forecast:progress', cb),
  /** System notification (price alarms, phone access hints). */
  notify: (title: string, body: string): void => ipcRenderer.send('app:notify', title, body),
  /** Comprehensive analysis with TradingAgents: setup, keys (stored encrypted, only their presence comes back), runs. */
  agents: {
    status: (): Promise<AgentsStatus> => ipcRenderer.invoke('agents:status'),
    install: (): Promise<AgentsStatus> => ipcRenderer.invoke('agents:install'),
    remove: (): Promise<AgentsStatus> => ipcRenderer.invoke('agents:remove'),
    onSetup: (cb: (p: SetupProgress) => void): (() => void) => listen('agents:setup', cb),
    keys: (): Promise<Record<string, boolean>> => ipcRenderer.invoke('agents:keys'),
    setKey: (name: string, value: string): Promise<Record<string, boolean>> =>
      ipcRenderer.invoke('agents:key-set', name, value),
    run: (req: AgentsRequest): Promise<SavedAnalysis> => ipcRenderer.invoke('agents:run', req),
    onEvent: (cb: (e: AgentsEvent) => void): (() => void) => listen('agents:event', cb),
    cancel: (): Promise<void> => ipcRenderer.invoke('agents:cancel'),
    /** The run going on now (also one a phone started) and how the last one ended. */
    job: (): Promise<{ running: AgentsJob | null; last: AgentsEnd | null; now: number }> => ipcRenderer.invoke('agents:job'),
    results: (symbol: string): Promise<SavedAnalysis[]> => ipcRenderer.invoke('agents:results', symbol),
    localModels: (provider: 'ollama' | 'lmstudio', url: string): Promise<string[] | null> => ipcRenderer.invoke('agents:local-models', provider, url)
  },
  /** Phone access (main/link.ts): switch, pairing QR, paired phones. Device keys never come back to the window. */
  link: {
    status: (): Promise<LinkStatus> => ipcRenderer.invoke('link:status'),
    setEnabled: (on: boolean): Promise<LinkStatus> => ipcRenderer.invoke('link:set-enabled', on),
    startPairing: (): Promise<string> => ipcRenderer.invoke('link:start-pairing'),
    cancelPairing: (code: string): Promise<void> => ipcRenderer.invoke('link:cancel-pairing', code),
    copyPairing: (code: string): Promise<void> => ipcRenderer.invoke('link:copy-pairing', code),
    remove: (id: string): Promise<LinkStatus> => ipcRenderer.invoke('link:remove', id),
    setVpnHost: (host: string): Promise<LinkStatus> => ipcRenderer.invoke('link:set-vpn-host', host),
    setAutostart: (on: boolean): Promise<LinkStatus> => ipcRenderer.invoke('link:set-autostart', on),
    /** Windows: whether KandleOS's own firewall rule exists (null elsewhere); adding asks for admin rights once. */
    firewall: (): Promise<boolean | null> => ipcRenderer.invoke('link:firewall'),
    addFirewall: (): Promise<boolean> => ipcRenderer.invoke('link:add-firewall'),
    /** Security suites running here that may block the phone (Portmaster, Kaspersky …), for the pairing help. */
    otherFirewalls: (): Promise<string[]> => ipcRenderer.invoke('link:other-firewalls'),
    /** Requests from a paired phone that the window answers (sync); returns the unsubscribe function. */
    onRequest: (handler: (op: string, args: unknown, device: string) => unknown): (() => void) =>
      listen<{ id: number; op: string; args: unknown; device: string }>('link:request', async (m) => {
        try {
          ipcRenderer.send('link:reply', m.id, { ok: true, res: await handler(m.op, m.args, m.device) })
        } catch (e) {
          ipcRenderer.send('link:reply', m.id, { ok: false, error: (e as Error).message })
        }
      })
  }
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
