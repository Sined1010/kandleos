import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, net, session, shell } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  agentsJob,
  agentsStatus,
  cancelAgents,
  installAgents,
  keyStatus,
  listAnalyses,
  localModels,
  removeAgents,
  runAgents,
  setKey
} from './agents'
import icon from '../../resources/icon.png?asset'
import { setLang, t } from '../shared/i18n'
import { FINNHUB_KEY_RE } from '../shared/types'
import { VERSION_RE } from '../shared/version'
import { archive } from './archive'
import { practice } from './practice'
import { isBusy, readOrSetAside, writeFileAtomic } from './atomicFile'
import { checkName, checkRect, holdPicture, takePicture } from './chartImage'
import { applyBackup, exportBackup, pickBackup } from './backup'
import { forecast, loadModel, modelReady } from './forecast'
import { createRemoteOps } from './remoteOps'
import { quietConsole } from './quietConsole'
import { alpacaHasKeys, setAlpacaKeys, useAlpacaKeyStore } from '../data/alpaca'
import { alpacaKeysFromDisk, finnhubKey, saveAlpacaKeysToDisk, saveFinnhubKey } from './keys'
import { addFirewallRule, hasFirewallRule, otherFirewalls } from './firewall'
import { cancelPairing, configureLink, isCurrentPairing, linkStatus, removeDevice, resumeLink, setLinkEnabled, setVpnHost, startPairing } from './link'
import { decodePairing } from '../shared/link'
import { hiddenStart, keepRunning, notify, setAutostart, showWindow, syncTray } from './tray'
import {
  companyInfo,
  finnhubCheck,
  searchSymbols,
  setStockSource,
  stockCandles,
  stockQuotes,
  symbolName,
  warmSearch
} from '../data/stocks'
import { bafinDeals, setCsvLoader } from '../data/events/bafin'
import { symbolEvents } from '../data/events/symbolEvents'

// The installed app takes no remote control: Chromium opens a DevTools port for these switches, and the Electron
// fuses stop only --inspect. Exiting here, before ready, never opens it (tried). The source checkout keeps them for tests.
if (app.isPackaged && ['remote-debugging-port', 'remote-debugging-pipe'].some((s) => app.commandLine.hasSwitch(s))) app.exit(1)

quietConsole()
useAlpacaKeyStore(alpacaKeysFromDisk, saveAlpacaKeysToDisk)

// Pin the data folder: the installed app is named "KandleOS", the source checkout "kandleos", and on Linux
// those would be two different folders. All data (store, key, single-instance lock) lives here.
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', join(app.getPath('appData'), 'kandleos'))

const storeFile = (): string => join(app.getPath('userData'), 'kandleos-store.json')
let writeQueue = Promise.resolve()

ipcMain.on('app:language', (_e, lang) => setLang(lang))
// Also kept for the phone link, which hands the source choice to a paired phone.
let source: { stockSource: string | null; yahooExtra: boolean } = { stockSource: null, yahooExtra: false }
ipcMain.on('app:stock-source', (_e, s, yahooExtra) => {
  setStockSource(s, yahooExtra)
  source = { stockSource: typeof s === 'string' ? s : null, yahooExtra: yahooExtra === true }
})
// Phone access (link.ts). The phone gets the stock keys and source choice, never the LLM keys.
// The window (also when hidden) holds the store, so it answers sync; main only passes it on.
let linkReq = 0
const pendingLink = new Map<number, (r: { ok: boolean; res?: unknown; error?: string }) => void>()
ipcMain.on('link:reply', (_e, id, r) => {
  pendingLink.get(id)?.(r)
  pendingLink.delete(id)
})
// The phone's forecasts and analyses (Abschnitt 3) are answered here in main, where model and TradingAgents run.
const remote = createRemoteOps({
  forecast: (series, groups) => forecast(series, groups, () => {}),
  modelReady,
  loadModel,
  archive: { add: (entry) => archive().add(entry), summary: (key) => archive().summary(key) },
  agents: {
    status: agentsStatus,
    keys: keyStatus,
    // The window keeps the settings in its store file; the phone analyses with the PC's choice.
    config: () => {
      try {
        return JSON.parse(readStore() ?? 'null')?.state?.agentsConfig ?? null
      } catch {
        return null
      }
    },
    start: async (req, device) => {
      const run = runAgents(req, () => {}, device)
      // Set right away when the checks passed; the run then goes on on its own, whatever the connection does.
      const started = agentsJob().running?.started
      // A refusal (no key, already running) comes within a moment and is the answer instead.
      const early = await Promise.race([run.then(() => null, (e: Error) => e), new Promise<null>((ok) => setTimeout(() => ok(null), 100))])
      if (early) throw early
      if (started === undefined) throw new Error('failed')
      return { started }
    },
    job: agentsJob,
    cancel: cancelAgents,
    results: listAnalyses
  },
  bafin: (isin) => bafinDeals(isin)
})
configureLink({
  keys: () => ({ finnhub: finnhubKey(), alpaca: alpacaKeysFromDisk(), ...source }),
  forward: (op, args, device) =>
    new Promise((resolve, reject) => {
      if (op !== 'sync') return remote(op, args, device).then(resolve, reject)
      const win = BrowserWindow.getAllWindows()[0]
      if (!win) return reject(new Error('unknown-op'))
      const id = ++linkReq
      const timer = setTimeout(() => {
        pendingLink.delete(id)
        reject(new Error('timeout'))
      }, 10_000)
      pendingLink.set(id, (r) => {
        clearTimeout(timer)
        if (r?.ok) resolve(r.res)
        else reject(new Error(r?.error ?? 'failed'))
      })
      win.webContents.send('link:request', { id, op, args, device })
    }),
  onError: (message) => {
    // With the window in view, the settings show the error; hidden (in the tray, started at login) only this does.
    if (!BrowserWindow.getAllWindows()[0]?.isVisible()) notify(t('Handy-Kopplung funktioniert nicht'), message)
    syncTray()
  }
})
ipcMain.handle('link:status', () => linkStatus())
ipcMain.handle('link:set-enabled', async (_e, on) => {
  const status = await setLinkEnabled(on)
  syncTray()
  return status
})
ipcMain.handle('link:start-pairing', () => startPairing())
ipcMain.handle('link:copy-pairing', async (_e, code) => {
  if (isCurrentPairing(code)) await clipboard.writeText(code)
})
ipcMain.handle('link:cancel-pairing', async (_e, code) => {
  cancelPairing(code)
  // A copied code holds the pairing secret; once the wizard closes it should not stay on the clipboard (any code).
  try {
    if (decodePairing(await clipboard.readText())) clipboard.clear()
  } catch {
    // No readable clipboard (e.g. some Linux setups): the code is dead already, it was only tidying up.
  }
})
ipcMain.handle('link:remove', (_e, id) => removeDevice(id))
ipcMain.handle('link:set-vpn-host', (_e, host) => setVpnHost(host))
ipcMain.handle('link:firewall', () => hasFirewallRule())
ipcMain.handle('link:add-firewall', () => addFirewallRule())
ipcMain.handle('link:other-firewalls', () => otherFirewalls())
ipcMain.handle('link:set-autostart', async (_e, on) => {
  await setAutostart(on)
  return linkStatus()
})
ipcMain.on('app:notify', (_e, title, body) => notify(title, body))
// Alpaca keys only go in; the window learns whether they are set.
ipcMain.handle('alpaca:has-keys', () => alpacaHasKeys())
ipcMain.handle('alpaca:set-keys', (_e, id, secret) => setAlpacaKeys(id, secret))
// Set when the store could not be read: the window's defaults must not replace it (for the whole session).
let storeLocked = false
// After an import the old page would save its state back over the imported store; ignored until the reload.
let importing = false
ipcMain.on('store:get', (e) => {
  const had = existsSync(storeFile())
  try {
    const text = readOrSetAside(storeFile())
    // Each page load decides anew: a store imported over an unreadable one may be saved again.
    storeLocked = false
    // Set aside unreadable: the window starts empty, the old file stays next to it for the user.
    if (text === null && had) notify(t('Gespeicherte Daten waren beschädigt'), t('Die alte Datei liegt als Kopie im Datenordner; KandleOS startet leer.'))
    e.returnValue = text
  } catch (err) {
    console.error('Store nicht lesbar:', err)
    storeLocked = true
    // Not null: that reads as a first start. The window's load fails on this, saves nothing, keeps out of the sync
    // with the phone and gives the notice (useStore.ts).
    e.returnValue = { locked: isBusy(err) ? 'store-busy' : 'store-locked' }
  }
})
let saveWarned = false
ipcMain.handle('store:set', (_e, data: unknown) => {
  if (typeof data !== 'string' || storeLocked || importing) return false
  // Serialize writes and swap atomically so a crash mid-write never truncates the store.
  const run = writeQueue.then(() => writeFileAtomic(storeFile(), data))
  writeQueue = run.catch((err) => {
    console.error('Speichern fehlgeschlagen:', err)
    // Once until the next save that works: a full disk would otherwise raise a notice on every click.
    if (!saveWarned) notify(t('Speichern fehlgeschlagen'), (err as Error).message)
    saveWarned = true
  })
  // false: the window saves the same state again next time (fileStorage.ts).
  return run.then(
    () => ((saveWarned = false), true),
    () => false
  )
})
// The Finnhub key is stored apart from the store file (stocks.ts); the window needs it for the live stream.
ipcMain.on('key:get', (e) => (e.returnValue = finnhubKey()))
ipcMain.handle('key:set', async (_e, key: unknown) => {
  if (typeof key === 'string' && FINNHUB_KEY_RE.test(key)) await saveFinnhubKey(key)
})
// Backup file (backup.ts): main shows the dialogs and handles the keys; the window gets a summary only.
const readStore = (): string | null => {
  try {
    return readFileSync(storeFile(), 'utf8')
  } catch {
    return null
  }
}
ipcMain.handle('backup:export', async (e, opts) => {
  await writeQueue
  return exportBackup(e.sender, readStore(), opts)
})
ipcMain.handle('backup:pick', (e) => pickBackup(e.sender))
ipcMain.handle('backup:apply', async (e, password) => {
  let wrote = false
  try {
    await applyBackup(password, async (store) => {
      importing = true
      await writeQueue
      await writeFileAtomic(storeFile(), store)
      wrote = true
    })
  } catch (err) {
    // Before the store: nothing changed, the page may save again. After it: the old page must not save over the
    // imported store, so it reloads anyway and the error goes out as a notice.
    if (!wrote) {
      importing = false
      throw err
    }
    notify(t('Speichern fehlgeschlagen'), (err as Error).message)
  }
  // The new page reads the imported store (and keys) on start; a lock its read sets stays.
  e.sender.once('did-finish-load', () => (importing = false))
  e.sender.reload()
})
ipcMain.handle('stocks:candles', (_e, symbol, tf, key, extended, older) => stockCandles(symbol, tf, key, extended, older))
ipcMain.handle('stocks:quotes', (_e, symbols) => stockQuotes(symbols))
ipcMain.handle('symbols:search', (_e, query) => searchSymbols(query))
ipcMain.on('symbols:warm', (_e, wkn) => warmSearch(wkn === true))
ipcMain.handle('finnhub:check', (_e, key) => finnhubCheck(key))
ipcMain.handle('symbols:name', (_e, symbol) => symbolName(symbol))
ipcMain.handle('stocks:info', (_e, symbol, key) => companyInfo(symbol, key))
ipcMain.handle('events:get', (_e, symbol, key) => symbolEvents(symbol, key))
// BaFin's server sends malformed headers that Node's fetch rejects; Chromium's network stack accepts them.
setCsvLoader(async (url) => {
  const res = await net.fetch(url, { headers: { 'User-Agent': 'KandleOS' }, signal: AbortSignal.timeout(12_000) })
  if (!res.ok) throw new Error(`BaFin HTTP ${res.status}`)
  return res.text()
})
ipcMain.handle('forecast:run', (e, series, groups) => {
  let last = -1
  return forecast(series, groups, (share) => {
    // Report whole percents only; the download emits thousands of chunks.
    const pct = Math.floor(share * 100)
    if (pct !== last && !e.sender.isDestroyed()) e.sender.send('forecast:progress', (last = pct))
  })
})
ipcMain.handle('forecast:model-ready', () => modelReady())
// Forecast archive (see archiveFile.ts); every input is checked there.
ipcMain.handle('archive:add', (_e, entry) => archive().add(entry))
ipcMain.handle('archive:due', (_e, symbol) => archive().due(typeof symbol === 'string' ? symbol : undefined))
ipcMain.handle('archive:settle', (_e, id, result) => archive().settle(id, result))
ipcMain.handle('archive:summary', (_e, key) => archive().summary(key))
ipcMain.handle('archive:clear', () => archive().clear())
// Paper-trading bookings (see practiceFile.ts); every line is checked there.
ipcMain.handle('practice:list', () => practice().list())
ipcMain.handle('practice:append', (_e, lines) => {
  if (!Array.isArray(lines)) throw new Error('invalid practice lines')
  return practice().append(lines)
})
// Journal CSV: the window sends the text, main shows the save dialog and writes it (no path from the window).
ipcMain.handle('journal:saveCsv', async (e, text, name) => {
  if (typeof text !== 'string' || text.length > 20e6) throw new Error('invalid csv')
  if (typeof name !== 'string' || !/^[\w.-]+\.csv$/.test(name)) throw new Error('invalid csv name')
  const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender)!, {
    title: t('Journal exportieren'), defaultPath: name, filters: [{ name: 'CSV', extensions: ['csv'] }]
  })
  if (canceled || !filePath) return null
  await writeFileAtomic(filePath, text)
  return filePath
})
// Chart as a picture, in two steps so the window shows its picture state only while main reads the screen, not while
// the save dialog is open: 'chart:capture' takes the picture where the window says the chart is (CSS px), then
// 'chart:image' saves it (dialog starts in Downloads, which OneDrive usually does not back up) or copies it.
ipcMain.handle('chart:capture', async (e, rect) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  const box = win && checkRect(rect, e.sender.getZoomFactor(), win.getContentBounds())
  if (!box) throw new Error('invalid chart image')
  const image = await e.sender.capturePage(box)
  if (image.isEmpty()) throw new Error('empty picture')
  holdPicture(e.sender.id, image)
})
ipcMain.handle('chart:image', async (e, name, mode) => {
  const file = checkName(name)
  const win = BrowserWindow.fromWebContents(e.sender)
  const image = takePicture<Electron.NativeImage>(e.sender.id)
  if (!file || !win || !image || (mode !== 'copy' && mode !== 'save')) throw new Error('invalid chart image')
  if (mode === 'copy') {
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(image.toPNG())]), ...(process.platform === 'win32' && NO_HISTORY) })])
    return 'copied'
  }
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: t('Bild speichern'), defaultPath: join(app.getPath('downloads'), file), filters: [{ name: 'PNG', extensions: ['png'] }]
  })
  if (canceled || !filePath) return null
  await writeFileAtomic(filePath, image.toPNG())
  return filePath
})
// Windows: keep the copied chart out of the clipboard history and the cloud clipboard (written with the picture in one go).
const NO_HISTORY = {
  'electron application/osclipboard;format="ExcludeClipboardContentFromMonitorProcessing"': new Blob([new Uint8Array(4)]),
  'electron application/osclipboard;format="CanIncludeInClipboardHistory"': new Blob([new Uint8Array(4)]),
  'electron application/osclipboard;format="CanUploadToCloudClipboard"': new Blob([new Uint8Array(4)])
}
// Comprehensive analysis with TradingAgents (see agents.ts). Keys only go in, never back out to the window.
ipcMain.handle('agents:status', () => agentsStatus())
ipcMain.handle('agents:install', (e) =>
  installAgents((p) => !e.sender.isDestroyed() && e.sender.send('agents:setup', p))
)
ipcMain.handle('agents:remove', () => removeAgents())
ipcMain.handle('agents:keys', () => keyStatus())
ipcMain.handle('agents:key-set', (_e, name, value) => setKey(name, value))
ipcMain.handle('agents:run', (e, req) => runAgents(req, (ev) => !e.sender.isDestroyed() && e.sender.send('agents:event', ev)))
ipcMain.handle('agents:cancel', () => cancelAgents())
ipcMain.handle('agents:job', () => agentsJob())
ipcMain.handle('agents:results', (_e, symbol) => listAnalyses(symbol))
ipcMain.handle('agents:local-models', (_e, provider, url) => localModels(provider, url))

function createWindow(): void {
  const hidden = hiddenStart()
  const win = new BrowserWindow({
    show: hidden !== 'hide',
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    backgroundColor: '#0b0e14',
    autoHideMenuBar: true,
    title: 'KandleOS',
    // Without it, title bar and taskbar show Electron's icon on a dev start and in some Linux window managers.
    icon,
    // Electron's secure defaults, spelled out so a later change cannot silently weaken them.
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      // Chromium's spell checker fetches its dictionaries from a Google server; a chart app needs none.
      spellcheck: false,
      // DevTools would reach window.api (e.g. keyGet) with Ctrl+Shift+I; only for development.
      devTools: !app.isPackaged
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (DEV_URL) win.loadURL(DEV_URL)
  else win.loadFile(indexFile())
  keepRunning(win)
  if (hidden === 'minimize') win.minimize()
  // Started hidden at login: keep timers running, like a window hidden by closing it.
  if (hidden === 'hide') win.webContents.setBackgroundThrottling(false)
}

// The dev server (electron-vite); a packaged app ignores the variable, so it cannot be pointed at another page.
const DEV_URL = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const indexFile = (): string => join(__dirname, '../renderer/index.html')
// The window may only ever show KandleOS itself: no navigation to other pages, no embedded webviews.
// Only its own index.html, not any file:// page: a local HTML file would get window.api (keys, store).
function isAppUrl(url: string): boolean {
  if (DEV_URL) return url.startsWith(DEV_URL)
  try {
    return url.startsWith('file:') && resolve(fileURLToPath(url)) === resolve(indexFile())
  } catch {
    // An unparsable file URL (e.g. with a host) must block, not slip through a thrown handler.
    return false
  }
}
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-navigate', (e, url) => !isAppUrl(url) && e.preventDefault())
  contents.on('will-attach-webview', (e) => e.preventDefault())
})

// Third-party license texts, shipped next to the app (see scripts/third-party-licenses.mjs).
ipcMain.handle('app:licenses', () =>
  shell.openPath(
    app.isPackaged
      ? join(process.resourcesPath, 'THIRD_PARTY_LICENSES.txt')
      : join(app.getAppPath(), 'resources', 'THIRD_PARTY_LICENSES.txt')
  )
)

// Only when the user turned the update check on or clicked "Check for updates": the newest release number, or null.
ipcMain.handle('app:latest-version', async () => {
  try {
    const res = await fetch('https://api.github.com/repos/Sined1010/kandleos/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'KandleOS' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000)
    })
    const tag = res.ok ? ((await res.json()) as { tag_name?: unknown }).tag_name : null
    const version = typeof tag === 'string' ? tag.replace(/^v/, '') : ''
    return VERSION_RE.test(version) ? version : null
  } catch {
    return null
  }
})

// A second instance would load its own copy of the store and overwrite this one's changes on its next save.
if (!app.requestSingleInstanceLock()) app.quit()
else {
  // Also brings back a window hidden in the notification area.
  app.on('second-instance', showWindow)
  app.whenReady().then(() => {
    // The spell checker's dictionaries belong to the session, not the window: off here too (see webPreferences).
    session.defaultSession.setSpellCheckerEnabled(false)
    // Turning it off alone still let Linux fetch a dictionary from Google at start; with no language there is none to fetch.
    session.defaultSession.setSpellCheckerLanguages([])
    // KandleOS needs no camera, microphone, location, notifications etc.; refuse every such request.
    // The one exception is fullscreen, for the chart's fullscreen mode.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'fullscreen'))
    session.defaultSession.setPermissionCheckHandler(() => false)
    // Started from source the process is electron.exe, whose icon Windows puts on the taskbar button; with an
    // own app id the button takes the window's icon. The installed KandleOS.exe carries its icon itself.
    if (process.platform === 'win32' && !app.isPackaged) app.setAppUserModelId('KandleOS.Source')
    createWindow()
    resumeLink()
    syncTray()
    app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
  })
}
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit())
// A running analysis must not outlive the app (on Linux nothing else ends it, and it keeps calling paid models).
app.on('will-quit', cancelAgents)

// Finish the last store write before exiting, so a change made right before closing is not lost.
let flushed = false
app.on('before-quit', (e) => {
  if (flushed) return
  e.preventDefault()
  flushed = true
  writeQueue.finally(() => app.quit())
})
