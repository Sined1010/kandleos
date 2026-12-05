import { app } from 'electron'
import { join } from 'node:path'
import { createPracticeFile, type PracticeFile } from './practiceFile'

let instance: PracticeFile | null = null

/** The paper-trading file in the app data folder; created on first use, once the data folder is settled. */
export const practice = (): PracticeFile => (instance ??= createPracticeFile(join(app.getPath('userData'), 'practice')))
