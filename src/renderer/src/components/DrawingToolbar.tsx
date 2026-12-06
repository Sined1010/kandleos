import {
  Activity,
  Anchor,
  AudioWaveform,
  ChartNoAxesColumnIncreasing,
  ChartNoAxesGantt,
  Columns2,
  Columns4,
  Fan,
  Magnet,
  Merge,
  Minus,
  MousePointer2,
  MoveUpRight,
  RectangleHorizontal,
  Ruler,
  SeparatorVertical,
  Shuffle,
  Slash,
  Spline,
  Redo2,
  Trash2,
  TrendingDown,
  TrendingUp,
  Triangle,
  Type,
  Undo2,
  X,
  type LucideIcon
} from 'lucide-react'
import { msg, t } from '../../../shared/i18n'
import { ask } from '../../../mobile/MessageBox'
import { hideNotice, notice } from '../../../mobile/Notice'
import { IS_MOBILE } from '../lib/platform'
import { lockedBack } from '../lib/practice'
import { isTop } from '../lib/undo'
import { historyKey, replayOf, shownDrawings, useStore, type Tool } from '../store/useStore'

export const TOOLS: [Tool, LucideIcon, string][] = [
  ['cursor', MousePointer2, msg('Auswahl')],
  ['trend', Slash, msg('Trendlinie (2 Klicks)')],
  ['ray', MoveUpRight, msg('Strahl – Trendlinie bis zum Rand verlängert (2 Klicks)')],
  ['hline', Minus, msg('Horizontale Linie (1 Klick)')],
  ['vline', SeparatorVertical, msg('Vertikale Linie (1 Klick)')],
  ['channel', Columns2, msg('Parallelkanal (3 Klicks: Linie, dann Abstand)')],
  ['rect', RectangleHorizontal, msg('Rechteck / Zone (2 Klicks)')],
  // Computed from the bars, not drawn freely: last of the basic group, next to the divider.
  ['avwap', Anchor, msg('Anchored VWAP (1 Klick auf die Anker-Kerze)')],
  ['fib', ChartNoAxesGantt, msg('Fibonacci Retracement (2 Klicks: Hoch → Tief)')],
  ['fibext', ChartNoAxesColumnIncreasing, msg('Fibonacci-Erweiterung (3 Klicks: Start, Ende der Bewegung, Rücksetzer)')],
  ['fibfan', Fan, msg('Fibonacci-Fächer (2 Klicks: Start → Ende der Bewegung)')],
  ['fibtime', Columns4, msg('Fibonacci-Zeitzonen (2 Klicks: Start und Länge einer Einheit)')],
  ['elliott', Activity, msg('Elliott-Impuls 0-1-2-3-4-5 (6 Klicks)')],
  ['abc', Spline, msg('Elliott-Korrektur 0-A-B-C (4 Klicks)')],
  ['triangle', Triangle, msg('Elliott-Dreieck 0-A-B-C-D-E (6 Klicks)')],
  ['wxy', Merge, msg('Elliott-Kombination 0-W-X-Y (4 Klicks)')],
  ['wxyxz', Shuffle, msg('Elliott-Dreifachkombination 0-W-X-Y-X-Z (6 Klicks)')],
  ['sine', AudioWaveform, msg('Sinuswelle (2 Klicks: Tief → nächstes Hoch oder umgekehrt)')],
  ['measure', Ruler, msg('Messen – Preis, Prozent und Kerzen (2 Klicks)')],
  ['long', TrendingUp, msg('Long-Position (1 Klick auf den Einstieg)')],
  ['short', TrendingDown, msg('Short-Position (1 Klick auf den Einstieg)')],
  ['text', Type, msg('Text (1 Klick, dann tippen · Doppelklick bearbeitet)')]
]
// A thin divider before each group: Fibonacci, Elliott, the rest.
const GROUP_STARTS = new Set<Tool>(['fib', 'elliott', 'sine'])

/** Stepped back in replay, a change to a box with a practice trade is refused with a note (lib/practice.ts lockedBack). */
export function refusedBack(ids: string[]): boolean {
  const r = replayOf(useStore.getState())
  if (!r || !lockedBack(r, ids)) return false
  notice(t('Zum Handeln bis zur letzten Kerze vorgehen'))
  return true
}

/** Undo (or redo) the last drawing step of the visible chart (store undoDrawing/redoDrawing, lib/undo.ts). */
export function stepBack(redo = false): void {
  // A delete note's "Undo" no longer means what it says once the steps moved.
  hideNotice()
  const s = useStore.getState()
  const next = s.history[historyKey(s)]?.[redo ? 'redo' : 'undo'].at(-1)
  if (next && refusedBack(next.changes.map((c) => c.id))) return
  if ((redo ? s.redoDrawing() : s.undoDrawing()) === 'gone') notice(t('Schritt nicht mehr möglich'))
}

/** Runs an explicit delete; if it made a step, a note offers "Undo" for that step only (not whatever is on top later). */
export function deleteWithNote(run: () => void, count: number): void {
  const top = () => {
    const s = useStore.getState()
    return s.history[historyKey(s)]?.undo.at(-1)
  }
  const before = top()
  run()
  const step = top()
  if (!step || step === before) return
  const key = historyKey(useStore.getState())
  const own = () => {
    const s = useStore.getState()
    if (historyKey(s) === key && isTop(s.history[key], step)) stepBack()
  }
  const text = count === 1 ? t('Zeichnung gelöscht') : t('{count} Zeichnungen gelöscht', { count })
  notice(text, { label: t('Rückgängig'), run: own, hint: IS_MOBILE ? undefined : t('Strg+Z') }, 5000)
}

/** Whether there is a step to undo (or redo) in the visible chart. */
export const useCanStep = (redo: boolean): boolean => useStore((s) => !!s.history[historyKey(s)]?.[redo ? 'redo' : 'undo'].length)

export default function DrawingToolbar() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const selectedId = useStore((s) => s.selectedId)
  const count = useStore((s) => shownDrawings(s)?.length ?? 0)
  const symbol = useStore((s) => s.symbol)
  const removeDrawing = useStore((s) => s.removeDrawing)
  const clearDrawings = useStore((s) => s.clearDrawings)
  const magnet = useStore((s) => s.magnet)
  const setMagnet = useStore((s) => s.setMagnet)
  const canUndo = useCanStep(false)
  const canRedo = useCanStep(true)
  // In replay the box tools are how one trades: marked with a dot.
  const replayOn = useStore((s) => !!replayOf(s))

  const btn = 'flex h-8 w-8 items-center justify-center rounded-lg transition'
  return (
    // Scrolls in small windows rather than cutting off the lower tools.
    <nav className="flex w-11 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-line bg-panel py-2">
      {TOOLS.map(([id, Icon, label]) => {
        const trade = replayOn && (id === 'long' || id === 'short')
        const name = trade ? `${t(label)} · ${t('Im Replay: setzt einen Übungs-Trade')}` : t(label)
        return (
          <div key={id} className="contents">
            {GROUP_STARTS.has(id) && <div className="my-0.5 h-px w-6 shrink-0 bg-line" />}
            <button
              onClick={() => setTool(id)}
              title={name}
              aria-label={name}
              aria-pressed={tool === id}
              className={`${btn} relative shrink-0 ${tool === id ? 'bg-brand text-white shadow-glow' : 'text-muted hover:bg-line hover:text-white'}`}
            >
              <Icon size={17} />
              {trade && <span aria-hidden className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-indigo-300 ring-1 ring-panel" />}
            </button>
          </div>
        )
      })}
      <div className="my-1 h-px w-6 bg-line" />
      <button
        onClick={() => setMagnet(!magnet)}
        title={t('Magnet: rastet nah an Hoch, Tief, Eröffnung und Schluss ein · Strg gedrückt: frei setzen')}
        aria-label={t('Magnet')}
        aria-pressed={magnet}
        className={`${btn} shrink-0 ${magnet ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-500' : 'text-muted hover:bg-line hover:text-white'}`}
      >
        <Magnet size={17} />
      </button>
      <button
        onClick={() => stepBack()}
        disabled={!canUndo}
        title={t('Rückgängig (Strg+Z)')}
        aria-label={t('Rückgängig')}
        className={`${btn} shrink-0 text-muted enabled:hover:bg-line enabled:hover:text-white disabled:opacity-30`}
      >
        <Undo2 size={17} />
      </button>
      <button
        onClick={() => stepBack(true)}
        disabled={!canRedo}
        title={t('Wiederholen (Strg+Y)')}
        aria-label={t('Wiederholen')}
        className={`${btn} shrink-0 text-muted enabled:hover:bg-line enabled:hover:text-white disabled:opacity-30`}
      >
        <Redo2 size={17} />
      </button>
      {selectedId && (
        <button
          onClick={() => !refusedBack([selectedId]) && deleteWithNote(() => removeDrawing(selectedId), 1)}
          title={t('Ausgewählte Zeichnung löschen (Entf)')}
          aria-label={t('Ausgewählte Zeichnung löschen')}
          className={`${btn} text-down hover:bg-line`}
        >
          <X size={17} />
        </button>
      )}
      <button
        onClick={async () => count && !refusedBack((shownDrawings(useStore.getState()) ?? []).map((d) => d.id)) && (await ask(t('Alle {count} Zeichnungen für {symbol} löschen?', { count, symbol }), t('Löschen'), { danger: true })) && deleteWithNote(clearDrawings, count)}
        disabled={!count}
        title={t('Alle Zeichnungen für {symbol} löschen', { symbol })}
        aria-label={t('Alle Zeichnungen löschen')}
        className={`${btn} text-muted enabled:hover:bg-line enabled:hover:text-down disabled:opacity-30`}
      >
        <Trash2 size={17} />
      </button>
    </nav>
  )
}
