// The store fields written to the file. Anything else (replay, undo history, open dialogs, actions) lives only in memory.

export const PERSISTED = [
  'updateCheck', 'updateLatest', 'updateCheckedAt', 'stockSource', 'yahooExtra', 'language', 'agentsConfig', 'range',
  'extendedHours', 'forecastView', 'forecastRun', 'disclaimerAccepted', 'tabHintSeen', 'eventFilters', 'flowBars', 'flowSupply',
  'eventsOn', 'eventsSeen', 'alarmsSeen', 'replayHoldAi', 'replayHoldPatterns', 'names', 'symbol', 'timeframe', 'tabs',
  'activeTab', 'folders', 'pinned', 'watchlistView', 'watchlistSort', 'indicators', 'drawings', 'charts', 'alarms',
  'instantAlarms', 'magnet', 'toolbarWide', 'toolbarAuto', 'toolLast', 'posCompact', 'posAccount', 'posCurrency', 'posRiskPct',
  'posFee', 'posSpread', 'posFractional', 'fxRates', 'fxManual', 'sync'
] as const

/** Only the saved fields of a read file: a backup carrying memory-only state (a replay, an undo history) cannot plant it. */
export function persistedOnly(p: unknown): Record<string, unknown> {
  const src = (p ?? {}) as Record<string, unknown>
  return Object.fromEntries(PERSISTED.filter((k) => Object.hasOwn(src, k)).map((k) => [k, src[k]]))
}
