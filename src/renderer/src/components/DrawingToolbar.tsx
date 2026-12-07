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
  PanelLeftClose,
  PanelLeftOpen,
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
import { useEffect, useRef, useState } from 'react'
import { CLICKS } from '../../../shared/drawings'
import { msg, t } from '../../../shared/i18n'
import { ask } from '../../../mobile/MessageBox'
import { hideNotice, notice } from '../../../mobile/Notice'
import { IS_MOBILE } from '../lib/platform'
import { lockedBack } from '../lib/practice'
import { BAR, GROUPS, groupOf, hintDetail, shownTool, type GroupId, type Slot } from '../lib/toolGroups'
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
/** Short names for the group lists and the bar with names; TOOLS keeps the full hint. */
const NAME: Record<Tool, string> = {
  cursor: msg('Auswahl'),
  trend: msg('Trendlinie'),
  ray: msg('Strahl'),
  hline: msg('Horizontale'),
  vline: msg('Vertikale'),
  channel: msg('Parallelkanal'),
  rect: msg('Rechteck'),
  avwap: msg('Anchored VWAP'),
  fib: msg('Retracement'),
  fibext: msg('Erweiterung'),
  fibfan: msg('Fächer'),
  fibtime: msg('Zeitzonen'),
  elliott: msg('Elliott-Impuls'),
  abc: msg('Elliott-Korrektur'),
  triangle: msg('Elliott-Dreieck'),
  wxy: msg('Elliott-Kombination'),
  wxyxz: msg('Elliott-Dreifachkombination'),
  sine: msg('Sinuswelle'),
  measure: msg('Messen'),
  long: msg('Long-Position'),
  short: msg('Short-Position'),
  text: msg('Text')
}
/** Shorter names where the full one does not fit the bar with names; the list keeps the full name. */
const BAR_NAME: Partial<Record<Tool, string>> = { abc: msg('Elliott ABC'), wxy: msg('W-X-Y'), wxyxz: msg('W-X-Y-X-Z') }
const ICON = Object.fromEntries(TOOLS.map(([id, Icon, label]) => [id, { Icon, label }])) as Record<Tool, { Icon: LucideIcon; label: string }>
const clicks = (id: Exclude<Tool, 'cursor'>): string => (CLICKS[id] === 1 ? t('1 Klick') : t('{n} Klicks', { n: CLICKS[id] }))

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

type Tip = { top: number; left: number; text: string; more?: string }

/**
 * PC drawing bar: single tools and groups (lib/toolGroups.ts) on top, the actions pinned at the bottom, so all of it
 * fits a 600 px window. A group's button picks its last used tool; its corner triangle or a right-click opens the list.
 * With names on (toolbarWide) the same buttons get their labels.
 */
export default function DrawingToolbar() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const last = useStore((s) => s.toolLast)
  const wide = useStore((s) => s.toolbarWide)
  const setWide = useStore((s) => s.setToolbarWide)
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
  const navRef = useRef<HTMLElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  /** The button the list was opened from; focus goes back to it when the list closes. */
  const opener = useRef<HTMLElement | null>(null)
  const [list, setList] = useState<{ group: GroupId; top: number } | null>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  const timer = useRef(0)
  const closeList = (focusBack: boolean) => {
    setList(null)
    if (focusBack) opener.current?.focus()
  }

  useEffect(() => {
    if (!list) return
    // Into the list at its current tool, so it works by keyboard.
    menuRef.current?.querySelector<HTMLElement>('[data-current]')?.focus()
    // Captured and stopped: otherwise the chart's own Esc (cancel the tool, deselect, leave full screen) runs as
    // well, and the arrows would step the replay or move the chart.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return e.stopPropagation(), closeList(true)
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.stopPropagation()
      e.preventDefault()
      const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
      const at = items.indexOf(document.activeElement as HTMLElement)
      items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
    }
    // A list or hint measured at its button would no longer line up with it.
    const onResize = () => (setList(null), setTip(null))
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onResize)
    return () => (window.removeEventListener('keydown', onKey, true), window.removeEventListener('resize', onResize))
  }, [list])
  useEffect(() => () => clearTimeout(timer.current), [])

  const isTrade = (id: Tool) => replayOn && (id === 'long' || id === 'short')
  const hintOf = (id: Tool) => (isTrade(id) ? `${t(ICON[id].label)} · ${t('Im Replay: setzt einen Übungs-Trade')}` : t(ICON[id].label))
  /** The grey line under a tool's name in its hint (also read out, aria-description). */
  const detailOf = (id: Tool) =>
    [hintDetail(t(ICON[id].label), t(NAME[id])), isTrade(id) && t('Im Replay: setzt einen Übungs-Trade')].filter(Boolean).join(' · ')
  /** Own hint after 200 ms instead of the slow system tooltip; positioned fixed, as the bar may scroll. */
  const hint = (text: string, more?: string) => ({
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect()
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setTip({ top: r.top + r.height / 2, left: (navRef.current?.getBoundingClientRect().right ?? r.right) + 8, text, more }), 200)
    },
    onPointerLeave: () => (clearTimeout(timer.current), setTip(null)),
    onPointerDown: () => (clearTimeout(timer.current), setTip(null))
  })
  const openList = (group: GroupId, el: HTMLElement) => {
    clearTimeout(timer.current)
    setTip(null)
    const box = el.closest<HTMLElement>('[data-slot]')!
    opener.current = box.querySelector('button')
    setList({ group, top: box.getBoundingClientRect().top })
  }
  /** Right-click on the backdrop of an open list: straight to the list of the group under the pointer, if any. */
  const reopenAt = (x: number, y: number) => {
    const box = document
      .elementsFromPoint(x, y)
      .map((el) => el.closest<HTMLElement>('[data-slot]'))
      .find((el) => el && navRef.current?.contains(el))
    const group = box?.dataset.slot as GroupId | undefined
    if (box && group) openList(group, box)
    else setList(null)
  }
  const dot = <span aria-hidden className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-indigo-300 ring-1 ring-panel" />

  const slot = (s: Slot, i: number) => {
    const group = 'group' in s ? s.group : undefined
    const id = group ? shownTool(group, last) : (s as { tool: Tool }).tool
    const on = group ? groupOf(tool) === group : tool === id
    const label = group ? GROUPS.find((g) => g.id === group)!.label : undefined
    const { Icon } = ICON[id]
    const trade = group === 'trade' ? replayOn : isTrade(id)
    const more = group ? t('▸ Rechtsklick: weitere Werkzeuge') : undefined
    const look = on ? 'bg-brand text-white shadow-glow' : 'text-muted hover:bg-line hover:text-white'
    const detail = detailOf(id)
    return (
      <div
        key={i}
        data-slot={group ?? ''}
        className="relative shrink-0"
        onContextMenu={group ? (e) => (e.preventDefault(), openList(group, e.currentTarget)) : undefined}
      >
        <button
          onClick={() => setTool(id)}
          aria-label={t(NAME[id])}
          aria-description={detail || undefined}
          aria-pressed={on}
          {...hint(`${t(NAME[id])}${label ? ` · ${t(label)}` : ''}`, [detail, more].filter(Boolean).join('\n') || undefined)}
          className={`relative flex h-8 items-center rounded-lg transition ${wide ? `w-full gap-2.5 pl-2 text-left text-[12.5px] ${group ? 'pr-5' : 'pr-1'}` : 'w-8 justify-center'} ${look}`}
        >
          <Icon size={wide ? 16 : 17} className="shrink-0" />
          {wide && (
            <span className={`flex min-w-0 flex-col leading-tight ${on ? 'text-white' : 'text-slate-300'}`}>
              <span className="truncate">{t(BAR_NAME[id] ?? NAME[id])}</span>
              {label && <span className={`truncate text-[10px] ${on ? 'text-indigo-100' : 'text-muted'}`}>{t(label)}</span>}
            </span>
          )}
          {trade && dot}
        </button>
        {group && (
          <button
            // While the list is open the backdrop covers this button, so a click here only ever opens it.
            onClick={(e) => openList(group, e.currentTarget)}
            aria-label={t('Weitere Werkzeuge: {group}', { group: t(label!) })}
            aria-haspopup="menu"
            aria-expanded={list?.group === group}
            {...hint(t('Weitere Werkzeuge: {group}', { group: t(label!) }))}
            className={
              wide
                ? `absolute inset-y-0 right-0 flex w-5 items-center justify-center text-[10px] ${on ? 'text-white' : 'text-muted hover:text-white'}`
                : 'absolute bottom-0 right-0 flex h-3 w-3 items-end justify-end p-px'
            }
          >
            {wide ? '▸' : <span aria-hidden className={`h-0 w-0 border-b-[5px] border-l-[5px] border-l-transparent ${on ? 'border-b-white' : 'border-b-muted'}`} />}
          </button>
        )}
      </div>
    )
  }

  const act = `flex ${wide ? 'h-8 w-7' : 'h-8 w-8'} shrink-0 items-center justify-center rounded-lg transition`
  const size = wide ? 16 : 17
  const open = list && GROUPS.find((g) => g.id === list.group)!
  return (
    // Fits a 600 px window. With less room (app zoom) only the tools scroll; the actions below stay in view.
    <nav
      ref={navRef}
      className={`flex shrink-0 flex-col gap-0.5 border-r border-line bg-panel py-2 ${wide ? 'w-[168px] items-stretch px-1.5' : 'w-11 items-center'}`}
    >
      <div
        onScroll={() => (setList(null), setTip(null))}
        className={`flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto ${wide ? 'items-stretch' : 'items-center'}`}
      >
        {BAR.map((s, i) => (s === '|' ? <div key={i} className={`my-0.5 h-px shrink-0 bg-line ${wide ? 'mx-1' : 'w-6'}`} /> : slot(s, i)))}
      </div>
      <div className={`my-0.5 h-px shrink-0 bg-line ${wide ? 'mx-1' : 'w-6'}`} />
      <div className={`flex shrink-0 ${wide ? 'justify-between' : 'flex-col gap-0.5'}`}>
        <button
          onClick={() => setMagnet(!magnet)}
          {...hint(t('Magnet'), t('Rastet nah an Hoch, Tief, Eröffnung und Schluss ein · Strg gedrückt: frei setzen'))}
          aria-label={t('Magnet')}
          aria-pressed={magnet}
          className={`${act} ${magnet ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-500' : 'text-muted hover:bg-line hover:text-white'}`}
        >
          <Magnet size={size} />
        </button>
        <button
          onClick={() => stepBack()}
          disabled={!canUndo}
          {...hint(t('Rückgängig (Strg+Z)'))}
          aria-label={t('Rückgängig')}
          className={`${act} text-muted enabled:hover:bg-line enabled:hover:text-white disabled:opacity-30`}
        >
          <Undo2 size={size} />
        </button>
        <button
          onClick={() => stepBack(true)}
          disabled={!canRedo}
          {...hint(t('Wiederholen (Strg+Y)'))}
          aria-label={t('Wiederholen')}
          className={`${act} text-muted enabled:hover:bg-line enabled:hover:text-white disabled:opacity-30`}
        >
          <Redo2 size={size} />
        </button>
        {/* Always in place, greyed out without a selection, so the buttons below never move. */}
        <button
          onClick={() => selectedId && !refusedBack([selectedId]) && deleteWithNote(() => removeDrawing(selectedId), 1)}
          disabled={!selectedId}
          {...hint(t('Ausgewählte Zeichnung löschen (Entf)'))}
          aria-label={t('Ausgewählte Zeichnung löschen')}
          className={`${act} text-down enabled:hover:bg-line disabled:text-muted disabled:opacity-30`}
        >
          <X size={size} />
        </button>
        <button
          onClick={async () => count && !refusedBack((shownDrawings(useStore.getState()) ?? []).map((d) => d.id)) && (await ask(t('Alle {count} Zeichnungen für {symbol} löschen?', { count, symbol }), t('Löschen'), { danger: true })) && deleteWithNote(clearDrawings, count)}
          disabled={!count}
          {...hint(t('Alle Zeichnungen für {symbol} löschen', { symbol }))}
          aria-label={t('Alle Zeichnungen löschen')}
          className={`${act} text-muted enabled:hover:bg-line enabled:hover:text-down disabled:opacity-30`}
        >
          <Trash2 size={size} />
        </button>
        {!wide && (
          <button onClick={() => setWide(true)} {...hint(t('Namen zeigen'))} aria-label={t('Namen zeigen')} className={`${act} text-muted hover:bg-line hover:text-white`}>
            <PanelLeftOpen size={size} />
          </button>
        )}
      </div>
      {wide && (
        <button onClick={() => setWide(false)} className="flex h-8 shrink-0 items-center gap-2.5 rounded-lg pl-2 text-left text-[12.5px] text-slate-300 hover:bg-line hover:text-white">
          <PanelLeftClose size={16} className="shrink-0 text-muted" />
          {t('Namen ausblenden')}
        </button>
      )}
      {open && (
        <>
          {/* Fixed inside the bar (not a portal): it stays in the chart's full-screen element. */}
          <span className="fixed inset-0 z-40" onClick={() => closeList(false)} onContextMenu={(e) => (e.preventDefault(), reopenAt(e.clientX, e.clientY))} />
          {/* role="menu" makes ChartArea leave Esc alone, so Esc here only closes the list. */}
          <div
            role="menu"
            aria-label={t(open.label)}
            // Next to its button, but moved up so its last row stays in the window (small window, app zoom).
            ref={(el) => {
              menuRef.current = el
              if (!el) return
              const r = el.getBoundingClientRect()
              const over = r.bottom - (window.innerHeight - 8)
              if (over > 0) el.style.top = `${Math.max(8, r.top - over)}px`
            }}
            className="fixed z-50 w-72 rounded-lg border border-line bg-panel/95 py-1 shadow-2xl shadow-black/50 backdrop-blur"
            style={{ top: list.top, left: (navRef.current?.getBoundingClientRect().right ?? 44) + 8 }}
          >
            <div aria-hidden className="px-3 pb-0.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted">{t(open.label)}</div>
            {open.tools.map((id) => {
              const { Icon } = ICON[id]
              const current = shownTool(open.id, last) === id
              return (
                <button
                  key={id}
                  role="menuitem"
                  data-current={current || undefined}
                  title={hintOf(id)}
                  onClick={() => (setTool(id), closeList(true))}
                  className={`relative flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm text-white hover:bg-line focus:bg-line focus:outline-none ${current ? 'bg-indigo-500/15' : ''}`}
                >
                  <Icon size={15} className="shrink-0 text-muted" />
                  {t(NAME[id])}
                  <span className="ml-auto pl-3 text-[11px] text-muted">{id === 'cursor' ? '' : clicks(id)}</span>
                  {isTrade(id) && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-indigo-300" />}
                </button>
              )
            })}
          </div>
        </>
      )}
      {tip && !list && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 max-w-80 -translate-y-1/2 whitespace-pre-line rounded-lg border border-line bg-panel/95 px-2.5 py-1.5 text-xs shadow-xl shadow-black/50 backdrop-blur"
          style={{ top: tip.top, left: tip.left }}
        >
          <div className="font-medium text-white">{tip.text}</div>
          {tip.more && <div className="text-muted">{tip.more}</div>}
        </div>
      )}
    </nav>
  )
}
