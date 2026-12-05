// Export and import of the user's data (Settings → Back up data). The window never picks a path or sees a key:
// main shows the file dialogs, reads the keys itself and only reports a summary back.
import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import { readFile, stat } from 'node:fs/promises'
import { writeFileAtomic } from './atomicFile'
import { allAnalyses, readKeys, saveAnalysis, writeKeys } from './agents'
import { alpacaKeys, saveAlpacaKeys } from '../data/alpaca'
import { archive } from './archive'
import { practice } from './practice'
import { MAX_BACKUP_BYTES, MIN_PASSWORD, openKeys, parseBackup, sealKeys, type Backup, type BackupKeys } from './backupFormat'
import { finnhubKey, saveFinnhubKey } from './keys'
import { t } from '../shared/i18n'

const FILTERS = [{ name: 'KandleOS', extensions: ['json'] }]

function currentKeys(): BackupKeys {
  const keys: BackupKeys = {}
  const finnhub = finnhubKey()
  if (finnhub) keys.finnhub = finnhub
  const alpaca = alpacaKeys()
  if (alpaca) keys.alpaca = alpaca
  const agents = readKeys()
  if (Object.keys(agents).length) keys.agents = agents
  return keys
}

/** Writes a backup file the user picks; resolves to its path, or null if the dialog was cancelled. */
export async function exportBackup(wc: WebContents, store: string | null, opts: unknown): Promise<string | null> {
  const { withKeys, password } = (opts ?? {}) as { withKeys?: unknown; password?: unknown }
  if (withKeys === true && (typeof password !== 'string' || password.length < MIN_PASSWORD))
    throw new Error(t('Das Passwort muss mindestens {n} Zeichen haben.', { n: String(MIN_PASSWORD) }))
  const keys = withKeys === true ? currentKeys() : null
  const backup: Backup = {
    app: 'KandleOS',
    format: 1,
    appVersion: app.getVersion(),
    exportedAt: new Date().toISOString(),
    store: store ? JSON.parse(store) : null,
    analyses: (await allAnalyses()) as Backup['analyses'],
    keys: keys && Object.keys(keys).length ? sealKeys(keys, password as string) : null,
    archive: await archive().exportData(),
    practice: await practice().exportData()
  }
  // The archive's raw lines are capped at 20 MB, but saved analyses share the file's limit: if both together are
  // too much, only the summary goes in, so the file can still be imported.
  let json = JSON.stringify(backup, null, 1)
  if (Buffer.byteLength(json) > MAX_BACKUP_BYTES) {
    backup.archive!.archive = ''
    json = JSON.stringify(backup, null, 1)
  }
  // Import refuses bigger files, so a backup that would never load back is not written at all.
  if (Buffer.byteLength(json) > MAX_BACKUP_BYTES) throw new Error(t('Die Sicherung wäre größer als 50 MB (zu viele gespeicherte Analysen).'))
  const day = backup.exportedAt.slice(0, 10)
  const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(wc)!, {
    title: t('Daten exportieren'),
    defaultPath: `KandleOS-Sicherung-${day}.json`,
    filters: FILTERS
  })
  if (canceled || !filePath) return null
  // Over an older backup: a crash or a full disk midway must leave that one whole, not two broken files.
  await writeFileAtomic(filePath, json)
  return filePath
}

export interface BackupSummary {
  appVersion: string
  exportedAt: string
  symbols: number
  analyses: number
  hasKeys: boolean
}

// The file picked by pickBackup, waiting for the user to confirm (and enter the password) in applyBackup.
let pending: Backup | null = null

/** Lets the user pick a backup, checks it and returns what it contains; null if the dialog was cancelled. */
export async function pickBackup(wc: WebContents): Promise<BackupSummary | null> {
  pending = null
  const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(wc)!, {
    title: t('Daten importieren'),
    filters: FILTERS,
    properties: ['openFile']
  })
  if (canceled || !filePaths[0]) return null
  if ((await stat(filePaths[0])).size > MAX_BACKUP_BYTES) throw new Error(t('Keine gültige KandleOS-Sicherung'))
  const backup = parseBackup(await readFile(filePaths[0], 'utf8'))
  pending = backup
  const folders = backup.store?.state.folders
  const symbols = Array.isArray(folders)
    ? new Set(folders.flatMap((f) => (Array.isArray(f?.symbols) ? f.symbols : []))).size
    : 0
  return {
    appVersion: backup.appVersion,
    exportedAt: backup.exportedAt,
    symbols,
    analyses: backup.analyses.length,
    hasKeys: backup.keys !== null
  }
}

/**
 * Applies the picked backup: the store first (index.ts writes it), then keys (only with the right password; empty
 * skips them), analyses and the archive. Nothing is written if the password is wrong; a store that cannot be written
 * stops it before anything else changed.
 */
export async function applyBackup(password: unknown, writeStore: (text: string) => Promise<void>): Promise<void> {
  const backup = pending
  if (!backup) throw new Error(t('Keine Sicherung ausgewählt'))
  const keys = backup.keys && typeof password === 'string' && password ? openKeys(backup.keys, password) : null
  pending = null
  if (backup.store) await writeStore(JSON.stringify(backup.store))
  if (keys?.finnhub) await saveFinnhubKey(keys.finnhub)
  if (keys?.alpaca) await saveAlpacaKeys(keys.alpaca)
  if (keys?.agents) await writeKeys({ ...readKeys(), ...keys.agents })
  for (const a of backup.analyses) await saveAnalysis(a)
  // A backup with an archive replaces it; one from before the archive leaves the current one alone.
  if (backup.archive) await archive().importData(backup.archive)
  if (backup.practice !== undefined) await practice().importData(backup.practice)
}
