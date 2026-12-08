import {
  Activity,
  Anchor,
  AudioWaveform,
  ChartNoAxesColumnIncreasing,
  ChartNoAxesGantt,
  ChevronRight,
  Columns2,
  Columns4,
  Fan,
  Magnet,
  Merge,
  Minus,
  MousePointer2,
  MoveUpRight,
  PanelLeftClose,
  PanelLeftDashed,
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
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IDLE, ON } from './barLook'
import { Menu } from './Menu'
import { CLICKS } from '../../../shared/drawings'
import { msg, t } from '../../../shared/i18n'
import { ask } from '../../../mobile/MessageBox'
import { hideNotice, notice } from '../../../mobile/Notice'
import { IS_MOBILE } from '../lib/platform'
import { lockedBack } from '../lib/practice'
import { BAR, barMode, GROUPS, groupOf, hintDetail, nearAny, shownTool, type BarMode, type GroupId, type Slot } from '../lib/toolGroups'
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
/** The bar's modes in its menu, with the icon its button shows. */
const MODES: [BarMode, LucideIcon, string][] = [
  ['closed', PanelLeftClose, msg('Immer zu')],
  ['auto', PanelLeftDashed, msg('Automatisch aufklappen')],
  ['open', PanelLeftOpen, msg('Immer offen')]
]
// Bar widths (w-11, w-[168px]); "auto" opens after a short rest on it and closes soon after leaving.
const NARROW = 44
const WIDE = 168
const OPEN_MS = 300
const CLOSE_MS = 150
/** How long "auto" slides open or shut (width, shadow and names together). */
const SLIDE_MS = 200
/** Rest on a group's arrow in "auto" before its list opens; away from arrow and list that long closes it again. */
const PEEK_MS = 150
const UNPEEK_MS = 200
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
 * With names on (toolbarWide) the same buttons get their labels. "Auto" (toolbarAuto) keeps the narrow bar's room and
 * slides open over the chart, names beside the unmoved icons, while the mouse rests on it.
 */
export default function DrawingToolbar() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const last = useStore((s) => s.toolLast)
  const wide = useStore((s) => s.toolbarWide)
  const mode = useStore((s) => barMode(s.toolbarWide, s.toolbarAuto))
  const setMode = useStore((s) => s.setToolbarMode)
  const auto = mode === 'auto'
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
  /** The button the list was opened from; focus goes back to it when the list closes. */
  const opener = useRef<HTMLElement | null>(null)
  /** byHover: opened by resting on its arrow ("auto"); it closes again once the mouse is away from arrow and list. */
  const [list, setList] = useState<{ group: GroupId; top: number; byHover: boolean } | null>(null)
  const peek = useRef(0)
  const unpeek = useRef(0)
  /** The arrow a list was opened from by hovering. */
  const peekArrow = useRef<HTMLElement | null>(null)
  /** The arrow under the mouse when a list closed: it opens nothing by resting until the mouse has left it once. */
  const held = useRef<Element | null>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  const timer = useRef(0)
  /** The mode menu's top, while it is open. */
  const [modeAt, setModeAt] = useState<number | null>(null)
  const modeBtn = useRef<HTMLButtonElement>(null)
  // "auto": the bar lies over the chart, opened (names beside the icons) while the mouse rests on it.
  const [opened, setOpened] = useState(false)
  const expanded = auto && opened
  /** "auto": a row (tool or action) is the icon's 32 px closed and widens with the bar, so its look spans the row. */
  const grow = `transition-[width,background-color,color,box-shadow] duration-200 ease-out motion-reduce:transition-none ${expanded ? 'w-[155px]' : 'w-8'}`
  /** "auto": a name beside its icon, revealed as the bar opens. */
  const fade = `transition-opacity duration-200 ease-out motion-reduce:transition-none ${expanded ? 'opacity-100' : 'opacity-0'}`
  const openRef = useRef(expanded)
  openRef.current = expanded
  const slide = useRef(0)
  /** Last pointer position over the bar or a list of it (their backdrops are inside the nav); null once it left. */
  const pointer = useRef<{ x: number; y: number } | null>(null)
  // A list (or the mode menu) keeps the bar as it is: no opening or closing under it.
  const busy = !!list || modeAt !== null
  // Over the chart (z-[45], above its cards, below the windows) only while open or sliding shut. Closed it stays
  // flat like the other modes, so another menu's backdrop still covers it and a click there only closes that menu.
  const [lifted, setLifted] = useState(false)
  const lower = useRef(0)
  useLayoutEffect(() => {
    clearTimeout(lower.current)
    if (expanded) setLifted(true)
    else lower.current = window.setTimeout(() => setLifted(false), SLIDE_MS + 50)
  }, [expanded])
  /** A menu or window of another part is open: the bar does not open over it. */
  const othersOpen = () => [...document.querySelectorAll('[role=menu], [role=dialog]')].some((el) => !navRef.current?.contains(el))
  // A mode picked in the menu remounts its button (other layout); focus goes back to the new one.
  const modePicked = useRef(false)
  useEffect(() => {
    if (modePicked.current) (modePicked.current = false), modeBtn.current?.focus()
  }, [mode])

  useEffect(() => {
    if (!list && modeAt === null) return
    // A list or hint measured at its button would no longer line up with it. (Keys: Menu.)
    const onResize = () => (setList(null), setModeAt(null), setTip(null))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [list, modeAt])
  useEffect(() => () => (clearTimeout(timer.current), clearTimeout(slide.current), clearTimeout(lower.current), clearTimeout(peek.current), clearTimeout(unpeek.current)), [])
  useEffect(() => {
    if (list) return
    clearTimeout(unpeek.current)
    unpeek.current = 0
    const p = pointer.current
    held.current = (p && document.elementFromPoint(p.x, p.y)?.closest('[aria-haspopup=menu]')) || null
  }, [list])
  const openSoon = () => {
    clearTimeout(slide.current)
    // Another menu or window open: try again while the mouse stays (leaving clears the timer).
    slide.current = window.setTimeout(() => (othersOpen() ? openSoon() : setOpened(true)), OPEN_MS)
  }
  const closeSoon = () => {
    clearTimeout(slide.current)
    slide.current = window.setTimeout(() => (setOpened(false), setTip(null)), CLOSE_MS)
  }
  useEffect(() => {
    // A list just closed: the bar follows the mouse as if it had moved there. pointerleave/-enter cannot tell, the
    // list's backdrop covered the window from inside the bar.
    if (busy || !auto) return
    const p = pointer.current
    const r = navRef.current?.getBoundingClientRect()
    const over = !!p && !!r && p.x >= r.left && p.x < r.left + (expanded ? WIDE : NARROW) && p.y >= r.top && p.y < r.bottom
    if (expanded && !over) closeSoon()
    else if (!expanded && over) openSoon()
  }, [busy]) // eslint-disable-line react-hooks/exhaustive-deps
  /** The bar's right edge at its settled width, not the one sliding right now. */
  const barRight = () => (navRef.current?.getBoundingClientRect().left ?? 0) + (wide || openRef.current ? WIDE : NARROW)
  const slideProps = auto
    ? {
        onPointerEnter: (e: React.PointerEvent) => {
          // Mouse and touchpad only, not while dragging; a touch screen or pen keeps the icons.
          if (busy || e.pointerType !== 'mouse' || e.buttons) return
          clearTimeout(slide.current)
          if (!opened) openSoon()
        },
        onPointerLeave: () => {
          // With a list open this can only be the mouse leaving the window: remembered for when the list closes.
          pointer.current = null
          if (list?.byHover) setList(null)
          if (busy) return
          clearTimeout(slide.current)
          if (opened) closeSoon()
        },
        onPointerMove: (e: React.PointerEvent) => {
          if (e.pointerType !== 'mouse') return
          pointer.current = { x: e.clientX, y: e.clientY }
          // Backdrop and list lie inside the bar, so their moves arrive here too.
          if (list?.byHover) watchPeek(e)
        }
      }
    : {}

  const isTrade = (id: Tool) => replayOn && (id === 'long' || id === 'short')
  const hintOf = (id: Tool) => (isTrade(id) ? `${t(ICON[id].label)} · ${t('Im Replay: setzt einen Übungs-Trade')}` : t(ICON[id].label))
  /** The grey line under a tool's name in its hint (also read out, aria-description). */
  const detailOf = (id: Tool) =>
    [hintDetail(t(ICON[id].label), t(NAME[id])), isTrade(id) && t('Im Replay: setzt einen Übungs-Trade')].filter(Boolean).join(' · ')
  /**
   * Own hint after 200 ms instead of the slow system tooltip; positioned fixed, as the bar may scroll. In "auto" only
   * once the bar is open (it waits that long), so it never shows at the edge the bar is about to leave.
   */
  const hint = (text: string, more?: string) => ({
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect()
      clearTimeout(timer.current)
      const show = () => (!auto || openRef.current) && setTip({ top: r.top + r.height / 2, left: barRight() + 8, text, more })
      timer.current = window.setTimeout(show, auto && !openRef.current ? OPEN_MS + 100 : 200)
    },
    onPointerLeave: () => (clearTimeout(timer.current), setTip(null)),
    onPointerDown: () => (clearTimeout(timer.current), setTip(null))
  })
  const openList = (group: GroupId, el: HTMLElement, byHover = false) => {
    // A pending hover open or close belongs to the list before; this one is opened anew.
    clearTimeout(peek.current)
    clearTimeout(unpeek.current)
    unpeek.current = 0
    clearTimeout(timer.current)
    clearTimeout(slide.current)
    setTip(null)
    const box = el.closest<HTMLElement>('[data-slot]')!
    opener.current = box.querySelector('button')
    peekArrow.current = byHover ? el : null
    setList({ group, top: box.getBoundingClientRect().top, byHover })
  }
  /** A list opened by hovering closes once the mouse stays away from arrow and list. */
  const watchPeek = (e: React.PointerEvent) => {
    const rects = [navRef.current?.querySelector('[role=menu]'), peekArrow.current].flatMap((el) => (el ? [el.getBoundingClientRect()] : []))
    if (nearAny({ x: e.clientX, y: e.clientY }, rects, 8)) return void (clearTimeout(unpeek.current), (unpeek.current = 0))
    if (!unpeek.current) unpeek.current = window.setTimeout(() => ((unpeek.current = 0), setList((l) => (l?.byHover ? null : l))), UNPEEK_MS)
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
    const menu = group ? (e: React.MouseEvent<HTMLElement>) => (e.preventDefault(), openList(group, e.currentTarget)) : undefined
    const buttons = (
      <>
        <button
          onClick={() => setTool(id)}
          aria-label={t(NAME[id])}
          aria-description={detail || undefined}
          aria-pressed={on}
          {...hint(`${t(NAME[id])}${label ? ` · ${t(label)}` : ''}`, [detail, more].filter(Boolean).join('\n') || undefined)}
          className={`relative flex h-8 items-center rounded-lg transition ${wide ? `w-full gap-2.5 pl-2 text-left text-[12.5px] ${group ? 'pr-5' : 'pr-1'}` : 'w-8 justify-center'} ${auto ? '' : look}`}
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
        {group && !(auto && lifted) && (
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
            {wide ? <ChevronRight size={14} /> : <span aria-hidden className={`h-0 w-0 border-b-[5px] border-l-[5px] border-l-transparent ${on ? 'border-b-white' : 'border-b-muted'}`} />}
          </button>
        )}
      </>
    )
    if (!auto)
      return (
        <div key={i} data-slot={group ?? ''} className="relative shrink-0" onContextMenu={menu}>
          {buttons}
        </div>
      )
    // "auto": the icon button as in the narrow bar, the name beside it at its final width, revealed as the bar opens;
    // the row carries the look, so hover and the chosen tool cover the whole row as in the bar with names.
    return (
      <div
        key={i}
        data-slot={group ?? ''}
        // The whole lit row picks the tool (name, gaps), as the one button of the bar with names; its buttons act themselves.
        onClick={(e) => !(e.target as Element).closest('button') && setTool(id)}
        className={`flex shrink-0 items-center gap-2 rounded-lg ${grow} ${look}`}
        onContextMenu={menu}
      >
        <div className="relative shrink-0">{buttons}</div>
        {/* Group rows leave room for the arrow (32 + 8 + 87 + 8 + 20 = 155 px, the bar with names' row). */}
        <span
          aria-hidden
          className={`flex ${group ? 'w-[87px]' : 'w-[115px]'} shrink-0 flex-col text-[12.5px] leading-tight ${fade} ${on ? 'text-white' : 'text-slate-300'}`}
        >
          <span className="truncate">{t(BAR_NAME[id] ?? NAME[id])}</span>
          {label && <span className={`truncate text-[10px] ${on ? 'text-indigo-100' : 'text-muted'}`}>{t(label)}</span>}
        </span>
        {/* Until the bar has slid shut, so the corner triangles never show in the wide bar. */}
        {group && lifted && (
          <button
            // Resting on it opens the list (mouse only, no button held); a click opens it at once.
            onClick={(e) => (clearTimeout(peek.current), openList(group, e.currentTarget))}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'mouse' || e.buttons || held.current === e.currentTarget) return
              const el = e.currentTarget
              clearTimeout(peek.current)
              // Not once the bar closed meanwhile (the arrow is gone then).
              peek.current = window.setTimeout(() => openRef.current && el.isConnected && openList(group, el, true), PEEK_MS)
            }}
            onPointerLeave={(e) => (clearTimeout(peek.current), held.current === e.currentTarget && (held.current = null))}
            onPointerDown={() => clearTimeout(peek.current)}
            aria-label={t('Weitere Werkzeuge: {group}', { group: t(label!) })}
            aria-haspopup="menu"
            aria-expanded={list?.group === group}
            className={`flex h-8 w-5 shrink-0 items-center justify-center rounded-md ${on || list?.group === group ? 'text-white' : 'text-muted hover:text-white'}`}
          >
            <ChevronRight size={14} />
          </button>
        )}
      </div>
    )
  }

  // "auto": an action is a row like the tools', its icon where the narrow bar has it (first child: ON tints it).
  const act = auto ? `flex h-8 shrink-0 items-center gap-2 rounded-lg text-left text-[12.5px] ${grow}` : `flex ${wide ? 'h-8 w-7' : 'h-8 w-8'} shrink-0 items-center justify-center rounded-lg transition`
  const size = wide ? 16 : 17
  const iconAt = auto ? 'mx-[7.5px] shrink-0' : undefined
  const actName = (name: string) => auto && <span aria-hidden className={`w-[115px] shrink-0 truncate text-slate-300 ${fade}`}>{name}</span>
  const open = list && GROUPS.find((g) => g.id === list.group)!
  const ModeIcon = MODES.find(([m]) => m === mode)![1]
  const modeName = t(MODES.find(([m]) => m === mode)![2])
  const modeButton = (
    <button
      ref={modeBtn}
      onClick={(e) => {
        clearTimeout(timer.current)
        clearTimeout(slide.current)
        setTip(null)
        setModeAt(e.currentTarget.getBoundingClientRect().top)
      }}
      {...hint(t('Zeichenwerkzeuge'), modeName)}
      aria-label={t('Zeichenwerkzeuge')}
      aria-description={modeName}
      aria-haspopup="menu"
      aria-expanded={modeAt !== null}
      className={
        wide
          ? 'flex h-8 shrink-0 items-center gap-2.5 rounded-lg pl-2 text-left text-[12.5px] text-slate-300 hover:bg-line hover:text-white'
          : `${act} text-muted hover:bg-line hover:text-white`
      }
    >
      <ModeIcon size={size} className={wide ? 'shrink-0 text-muted' : iconAt} />
      {wide && t('Zeichenwerkzeuge')}
      {actName(t('Zeichenwerkzeuge'))}
    </button>
  )
  // In "auto" the separators keep the narrow bar's place (centred in its 44 px) while the bar is left-aligned.
  // 37 px inside the closed bar − 4 − 9 = 24 px; open it spans the bar as with names.
  const line = `my-0.5 h-px shrink-0 bg-line ${wide ? 'mx-1' : auto ? 'ml-1 mr-[9px]' : 'w-6'}`
  const bar = (
    // Fits a 600 px window. With less room (app zoom) only the tools scroll; the actions below stay in view.
    // "auto": over the chart while open (lifted), widened by `width` only: a transform would move the fixed lists.
    <nav
      ref={navRef}
      {...slideProps}
      className={`flex shrink-0 flex-col gap-0.5 border-r border-line bg-panel py-2 ${
        wide
          ? 'w-[168px] items-stretch px-1.5'
          : auto
            ? `absolute inset-y-0 left-0 items-stretch overflow-hidden pl-1.5 shadow-black/40 transition-[width,box-shadow] duration-200 ease-out motion-reduce:transition-none ${lifted ? 'z-[45]' : ''} ${expanded ? 'w-[168px] shadow-xl' : 'w-11 shadow-none'}`
            : 'w-11 items-center'
      }`}
    >
      <div
        onScroll={() => (setList(null), setTip(null))}
        // "auto" closed: no scrollbar, it would cover the icons' right edge in 44 px (the wheel still scrolls); open it
        // shows at the bar's edge.
        className={`flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto ${wide || auto ? 'items-stretch' : 'items-center'} ${auto ? `overflow-x-hidden ${expanded ? '' : '[scrollbar-width:none]'}` : ''}`}
      >
        {BAR.map((s, i) => (s === '|' ? <div key={i} className={line} /> : slot(s, i)))}
      </div>
      <div className={line} />
      <div className={`flex shrink-0 ${wide ? 'justify-between' : 'flex-col gap-0.5'}`}>
        <button
          onClick={() => setMagnet(!magnet)}
          {...hint(t('Magnet'), t('Rastet nah an Hoch, Tief, Eröffnung und Schluss ein · Strg gedrückt: frei setzen'))}
          aria-label={t('Magnet')}
          aria-pressed={magnet}
          className={`${act} ${magnet ? ON : IDLE}`}
        >
          <Magnet size={size} className={iconAt} />
          {actName(t('Magnet'))}
        </button>
        <button
          onClick={() => stepBack()}
          disabled={!canUndo}
          {...hint(t('Rückgängig (Strg+Z)'))}
          aria-label={t('Rückgängig')}
          className={`${act} text-muted enabled:hover:bg-line enabled:hover:text-white disabled:opacity-30`}
        >
          <Undo2 size={size} className={iconAt} />
          {actName(t('Rückgängig'))}
        </button>
        <button
          onClick={() => stepBack(true)}
          disabled={!canRedo}
          {...hint(t('Wiederholen (Strg+Y)'))}
          aria-label={t('Wiederholen')}
          className={`${act} text-muted enabled:hover:bg-line enabled:hover:text-white disabled:opacity-30`}
        >
          <Redo2 size={size} className={iconAt} />
          {actName(t('Wiederholen'))}
        </button>
        {/* Always in place, greyed out without a selection, so the buttons below never move. */}
        <button
          onClick={() => selectedId && !refusedBack([selectedId]) && deleteWithNote(() => removeDrawing(selectedId), 1)}
          disabled={!selectedId}
          {...hint(t('Ausgewählte Zeichnung löschen (Entf)'))}
          aria-label={t('Ausgewählte Zeichnung löschen')}
          className={`${act} text-down enabled:hover:bg-line disabled:text-muted disabled:opacity-30`}
        >
          <X size={size} className={iconAt} />
          {actName(t('Auswahl löschen'))}
        </button>
        <button
          onClick={async () => count && !refusedBack((shownDrawings(useStore.getState()) ?? []).map((d) => d.id)) && (await ask(t('Alle {count} Zeichnungen für {symbol} löschen?', { count, symbol }), t('Löschen'), { danger: true })) && deleteWithNote(clearDrawings, count)}
          disabled={!count}
          {...hint(t('Alle Zeichnungen für {symbol} löschen', { symbol }))}
          aria-label={t('Alle Zeichnungen löschen')}
          className={`${act} text-muted enabled:hover:bg-line enabled:hover:text-down disabled:opacity-30`}
        >
          <Trash2 size={size} className={iconAt} />
          {actName(t('Alle löschen'))}
        </button>
        {!wide && modeButton}
      </div>
      {wide && modeButton}
      {modeAt !== null && (
        <Menu
          label={t('Zeichenwerkzeuge')}
          className="fixed z-50"
          style={{ top: modeAt, left: barRight() + 8 }}
          opener={modeBtn.current}
          backdrop={{ className: 'fixed inset-0 z-40' }}
          rows={[
            { heading: t('Zeichenwerkzeuge') },
            ...MODES.map(([m, icon, label]) => ({ label: t(label), icon, chosen: mode === m, run: () => {
                if (m === mode) return
                // A new mode starts closed and from no remembered mouse position (it may be from another mode).
                setOpened(false)
                pointer.current = null
                modePicked.current = true
                setMode(m)
              }
            }))
          ]}
          onClose={() => setModeAt(null)}
        />
      )}
      {open && (
        // Fixed inside the bar (not a portal): it stays in the chart's full-screen element. Keyed by group, so a
        // right-click beside it that opens another group's list starts that one afresh.
        <Menu
          key={open.id}
          label={t(open.label)}
          className="fixed z-50"
          style={{ top: list.top, left: barRight() + 8 }}
          opener={opener.current}
          backdrop={{ className: 'fixed inset-0 z-40', onContextMenu: (e) => reopenAt(e.clientX, e.clientY) }}
          pointer={list.byHover}
          rows={[
            { heading: t(open.label) },
            ...open.tools.map((id) => ({
              label: t(NAME[id]),
              icon: ICON[id].Icon,
              title: hintOf(id),
              chosen: shownTool(open.id, last) === id,
              right: (
                <>
                  {id === 'cursor' ? '' : clicks(id)}
                  {isTrade(id) && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-indigo-300" />}
                </>
              ),
              run: () => setTool(id)
            }))
          ]}
          // A click on the arrow of a list it opened by hovering lands on the backdrop: it keeps the list, now as if clicked.
          onClose={(why) => {
            const arrow = peekArrow.current?.getBoundingClientRect()
            const p = pointer.current
            if (why === 'outside' && list.byHover && arrow && p && nearAny(p, [arrow], 0)) setList({ ...list, byHover: false })
            else setList(null)
          }}
        />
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
  // "auto" keeps the narrow bar's room in the row; the bar itself lies over the chart.
  return auto ? <div className="relative w-11 shrink-0">{bar}</div> : bar
}
