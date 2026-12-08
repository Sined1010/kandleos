import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUpDown,
  ArrowUpNarrowWide,
  Bell,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Folder as FolderIcon,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Ellipsis,
  Info,
  LayoutGrid,
  ListOrdered,
  Pencil,
  Pin,
  PinOff,
  Plus,
  SquareArrowOutUpRight,
  SquarePlus,
  Trash2,
  type LucideIcon
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { t } from '../../../shared/i18n'
import { isCrypto, type Quote } from '../../../shared/types'
import { formatChange, formatPrice } from '../lib/format'
import { insertTarget, type WatchSort } from '../lib/watchlist'
import { Menu, type MenuEntry, type MenuRow } from './Menu'
import { MAX_TABS, replayOf, useQuotes, useStore, type Folder } from '../store/useStore'
import AlarmsModal from './AlarmsModal'
import { IDLE, ON } from './barLook'
import { useUnseen } from './EventsButton'
import EventsPanel from './EventsPanel'
import PracticePanel from './PracticePanel'
import { openEvents } from '../services/events'
import { useEventsUi } from '../store/eventsUi'
import { InfoPanel } from './CompanyInfo'
import { ExtIcon, extTitle, MarketDot } from './MarketBadge'
import { AlarmMark, AvgText, ChangePill, folderOf, FolderAvg, round2, sortOptions, usePinned, useReplayedSymbol, useSortedSymbols } from './WatchParts'
import { avgChange } from '../lib/watchlist'
import { folderHint, rowHint, type Hint } from '../lib/watchHints'
import SymbolSearch from './SymbolSearch'
import { removeFromWatchlist } from './WatchStar'
import { ask } from '../../../mobile/MessageBox'

type Drag = RefObject<{ symbol: string; from: string } | null>
/** Marks drags that started on a watchlist symbol. */
const DRAG_TYPE = 'application/x-kandleos-symbol'
/**
 * A right-clicked watchlist row: which symbol in which folder, where the mouse was, the row's left edge and how
 * to start renaming it (the row edits its own name).
 */
type RowAt = { symbol: string; folderId: string; x: number; y: number; left: number; rename?: () => void; pinned?: true }

const deleteFolder = async (f: Folder) => {
  if (f.symbols.length && !(await ask(t('Ordner „{name}“ mit {count} Symbolen löschen?', { name: f.name, count: f.symbols.length }), t('Löschen'), { danger: true }))) return
  useStore.getState().removeFolder(f.id)
}

const removeSymbol = async (folderId: string, symbol: string) => {
  const { names, removeFromFolder } = useStore.getState()
  if (await ask(t('„{name}“ aus der Watchlist löschen?', { name: names[symbol] ?? symbol }), t('Löschen'), { danger: true })) removeFromFolder(folderId, symbol)
}

/** Folder menu shared by the list heading, the open folder's bar and the folder tile; only the first entry differs. */
const folderMenu = (f: Folder, first: MenuEntry, rename: () => void, add: () => void, dblClick: boolean): MenuRow[] => [
  { heading: f.name },
  first,
  // Only where a double-click on the name renames (the list heading).
  { label: t('Umbenennen'), icon: Pencil, run: rename, ...(dblClick ? { right: t('Doppelklick') } : {}) },
  { label: t('Symbol hinzufügen'), icon: Plus, run: add },
  '-',
  { label: t('Ordner löschen'), icon: Trash2, run: () => deleteFolder(f), danger: true }
]

/** A menu at the mouse position (right-click), moved into the window by Menu itself. */
const atMouse = (x: number, y: number) => ({ className: 'fixed z-50', style: { left: x, top: y } })

function FolderNameInput({ folder: f, onDone, className }: { folder: Folder; onDone: () => void; className: string }) {
  const rename = useStore((s) => s.renameFolder)
  return (
    <input
      autoFocus
      defaultValue={f.name}
      maxLength={40}
      aria-label={t('Ordnername')}
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        rename(f.id, e.target.value.trim() || f.name)
        onDone()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.value = f.name
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
      }}
      className={`min-w-0 rounded bg-bg px-1 text-xs text-white outline-none ring-1 ring-accent ${className}`}
    />
  )
}

/** Fills in readable names for symbols that have none yet (new symbols, or after a reset); shared with the phone.
 *  Also for the charts in the tabs: a value opened from the search is often in no folder. */
export function useSymbolNames(): void {
  const folders = useStore((s) => s.folders)
  const tabs = useStore((s) => s.tabs)
  const names = useStore((s) => s.names)
  const setName = useStore((s) => s.setName)
  // Symbols looked up this session without a name since, so a symbol Yahoo does not know is not asked for again.
  // One with a name leaves the set: cleared later (reset in the list, on the phone or the PC), it is looked up again.
  const looked = useRef(new Set<string>())
  useEffect(() => {
    for (const s of new Set([...folders.flatMap((f) => f.symbols), ...tabs.map((t) => t.symbol)])) {
      if (names[s]) {
        looked.current.delete(s)
        continue
      }
      if (looked.current.has(s)) continue
      looked.current.add(s)
      window.api
        .symbolName(s)
        // A name typed by the user while the lookup ran wins.
        .then((n) => n && !useStore.getState().names[s] && setName(s, n))
        .catch(() => {})
    }
  }, [folders, tabs, names, setName])
}

export default function Watchlist() {
  const folders = useStore((s) => s.folders)
  const addFolder = useStore((s) => s.addFolder)
  const view = useStore((s) => s.watchlistView)
  // In replay the Practice tab takes the Events tab's place (Events are not available there); outside it the watchlist.
  const picked = useEventsUi((s) => s.side)
  const inReplay = useStore((s) => !!replayOf(s))
  const side = inReplay ? (picked === 'events' ? 'watchlist' : picked) : picked === 'practice' ? 'watchlist' : picked
  const sideTabs: [typeof picked, string][] = [['watchlist', 'Watchlist'], inReplay ? ['practice', t('Übung')] : ['events', t('Events')]]
  const unseenCount = useUnseen(useStore((s) => s.symbol)).length
  const setView = useStore((s) => s.setWatchlistView)
  const sort = useStore((s) => s.watchlistSort)
  const sortLabel = sortOptions().find((o) => o.value === sort)?.label
  // The menu's own short texts; the long ones (sortOptions) stay for the button's hint and the phone.
  const sortEntry = (value: WatchSort, label: string, icon: LucideIcon): MenuEntry => ({
    label,
    icon,
    chosen: sort === value,
    run: () => useStore.getState().setWatchlistSort(value)
  })
  const sortBtn = useRef<HTMLButtonElement>(null)
  const newFolder = () => {
    // A new folder shows up among the tiles, so leave an open folder.
    setOpenId(null)
    setEditing(addFolder(t('Neuer Ordner')))
  }
  // Sort menu below its button.
  const [sortMenu, setSortMenu] = useState<{ x: number; y: number } | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  // Folder whose symbol search is open.
  const [addingId, setAddingId] = useState<string | null>(null)
  // Folder opened in the folder view; null shows the folder tiles.
  const [openId, setOpenId] = useState<string | null>(null)
  const open = view === 'list' ? undefined : folders.find((f) => f.id === openId)
  // A deleted folder cannot stay open.
  useEffect(() => {
    if (openId && !folders.some((f) => f.id === openId)) setOpenId(null)
  }, [folders, openId])
  // Folder just left, so its tile gets the focus back; keyboard focus would otherwise fall to the page.
  const lastOpen = useRef<string | null>(null)
  const closeFolder = () => {
    // Not while dragging back to the tiles: the drop target is the user's to pick.
    lastOpen.current = drag.current ? null : openId
    setOpenId(null)
  }
  const asideRef = useRef<HTMLElement>(null)
  // Whether the last click or focus was in the watchlist: Backspace elsewhere belongs to the chart (deletes a drawing).
  const inside = useRef(false)
  useEffect(() => {
    const track = (e: Event) => (inside.current = !!asideRef.current?.contains(e.target as Node))
    window.addEventListener('pointerdown', track, true)
    window.addEventListener('focusin', track, true)
    return () => {
      window.removeEventListener('pointerdown', track, true)
      window.removeEventListener('focusin', track, true)
    }
  }, [])
  useEffect(() => {
    // The Events tab hides the folders: Backspace must not close one unseen.
    if (!open || side !== 'watchlist') return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      // Backspace while typing edits the text, it does not navigate.
      if (e.key !== 'Backspace' || !inside.current || el.closest('input, textarea, [contenteditable="true"]')) return
      // Caught before the chart's listener, which would delete a drawing still selected there.
      e.stopPropagation()
      closeFolder()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, side])
  const drag = useRef<{ symbol: string; from: string } | null>(null)
  const setName = useStore((s) => s.setName)
  useSymbolNames()
  const resetName = (s: string) => setName(s, '')

  const anyOpen = folders.some((f) => !f.collapsed)
  const [menu, setMenu] = useState<RowAt | null>(null)
  const [info, setInfo] = useState<RowAt | null>(null)
  const [alarmFor, setAlarmFor] = useState<string | null>(null)
  // Second menu of "Move to …": the other folders.
  const [moveMenu, setMoveMenu] = useState<RowAt | null>(null)
  const moveSymbol = useStore((s) => s.moveSymbol)
  useEffect(() => {
    // A row dragged back to the folder tiles unmounts and never gets its dragend, so the ref can outlive its drag.
    // Any drag that is not one of ours (a file, text from elsewhere) forgets it before it reaches a drop target.
    const forget = (e: DragEvent) => !e.dataTransfer?.types.includes(DRAG_TYPE) && (drag.current = null)
    window.addEventListener('dragenter', forget, true)
    return () => window.removeEventListener('dragenter', forget, true)
  }, [])
  useEffect(() => {
    if (!menu && !info) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenu(null)
      setInfo(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menu, info])
  // Info panel: as high as room for ~600 px allows; whatever is left below it is its height limit (it scrolls past that).
  const infoTop = info ? Math.max(8, Math.min(info.y, window.innerHeight - 600)) : 0

  return (
    <aside ref={asideRef} className="flex w-64 shrink-0 flex-col border-l border-line bg-panel">
      {/* One row, as tall as the chart tabs beside it: tabs in normal case and the folder view as one switch leave room
          for buttons as big as the top bar's, even with a two-digit Events number. min-h, so an overflow still wraps. */}
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-y-1 border-b border-line px-2">
        <span className="flex items-center gap-0.5">
          {sideTabs.map(([tab, label]) => (
            <button
              key={tab}
              onClick={() => (tab === 'events' ? openEvents() : useEventsUi.setState({ side: tab }))}
              aria-pressed={side === tab}
              className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold ${side === tab ? 'bg-line text-white' : 'text-muted hover:text-white'}`}
            >
              {label}
              {tab === 'events' && unseenCount > 0 && (
                <span className="animate-pulse rounded bg-amber-500 px-1 text-[10px] font-bold text-black">{unseenCount}</span>
              )}
            </button>
          ))}
        </span>
        <span className={`ml-auto flex items-center gap-0.5 ${side !== 'watchlist' ? 'hidden' : ''}`}>
          <button
            onClick={() => setView(view === 'list' ? 'folders' : 'list')}
            aria-pressed={view === 'folders'}
            data-hint={t('Ordneransicht')}
            data-hint-detail={t('Ordner als Kacheln statt als Liste')}
            aria-description={t('Ordner als Kacheln statt als Liste')}
            aria-label={t('Ordneransicht')}
            className={`rounded-lg p-1 ${view === 'folders' ? ON : IDLE}`}
          >
            <LayoutGrid size={15} />
          </button>
          <button
            ref={sortBtn}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              setSortMenu({ x: r.left, y: r.bottom + 4 })
            }}
            aria-haspopup="menu"
            aria-expanded={!!sortMenu}
            data-hint={t('Sortieren')}
            data-hint-detail={sortLabel}
            aria-description={sortLabel}
            aria-label={t('Sortieren')}
            className={`rounded-lg p-1 ${sort !== 'own' ? ON : IDLE}`}
          >
            <ArrowUpDown size={15} />
          </button>
          {folders.length > 0 && (
            // Closes all while any is open, otherwise opens all. Only for the list; in the folder view it keeps its
            // place, so the folder view switch does not move away from under the mouse.
            <button
              onClick={() => useStore.getState().setAllCollapsed(anyOpen)}
              data-hint={anyOpen ? t('Alle Ordner zuklappen') : t('Alle Ordner aufklappen')}
              aria-label={anyOpen ? t('Alle Ordner zuklappen') : t('Alle Ordner aufklappen')}
              className={`rounded-lg p-1 ${IDLE} ${view !== 'list' ? 'invisible' : ''}`}
            >
              {anyOpen ? <ChevronsDownUp size={15} /> : <ChevronsUpDown size={15} />}
            </button>
          )}
          <button
            onClick={newFolder}
            // Icon only: the label pushed the buttons onto a second line in the 256 px panel.
            data-hint={t('Neuer Ordner')}
            aria-label={t('Neuer Ordner')}
            className={`rounded-lg p-1 ${IDLE}`}
          >
            <FolderPlus size={15} />
          </button>
        </span>
      </div>

      {side === 'events' && (
        <div className="flex-1 overflow-y-auto pb-6">
          <EventsPanel />
        </div>
      )}
      {side === 'practice' && <PracticePanel />}
      <div className={`flex-1 overflow-y-auto pb-6 ${side !== 'watchlist' ? 'hidden' : ''}`}
        // Hints of rows and folders open left of the watchlist, so they cover no other row.
        data-hint-beside
      >
        {(view === 'list' || !open) && <PinnedSection tiles={view !== 'list'} onMenu={setMenu} menuAt={menu ?? moveMenu} />}
        {(view === 'list' ? folders : open ? [open] : []).map((f) => (
          <FolderSection
            key={f.id}
            folder={f}
            editing={editing === f.id}
            onEdit={() => setEditing(f.id)}
            onEditDone={() => setEditing(null)}
            adding={addingId === f.id}
            onAdding={(on) => setAddingId(on ? f.id : null)}
            onBack={open && closeFolder}
            onNameReset={resetName}
            onMenu={setMenu}
            menuAt={menu ?? moveMenu}
            drag={drag}
          />
        ))}
        {view !== 'list' && !open && (
          <FolderGrid
            folders={folders}
            editing={editing}
            onOpen={setOpenId}
            onEdit={setEditing}
            onEditDone={() => setEditing(null)}
            onAdd={(id) => {
              setOpenId(id)
              setAddingId(id)
            }}
            focus={lastOpen}
            drag={drag}
          />
        )}
        {!folders.length && (
          <p className="p-4 text-xs text-muted">
            {t('Noch keine Ordner.')}{' '}
            <button onClick={newFolder} className="text-accent hover:underline focus-visible:underline">
              {t('Neuer Ordner')}
            </button>
          </p>
        )}
      </div>
      {menu && (
        <RowMenu
          at={menu}
          canMove={folders.length > 1}
          onInfo={() => setInfo(menu)}
          onAlarm={() => setAlarmFor(menu.symbol)}
          onMove={() => setMoveMenu(menu)}
          onClose={() => setMenu(null)}
        />
      )}
      {moveMenu && (
        <Menu
          {...atMouse(moveMenu.x, moveMenu.y)}
          label={t('Verschieben nach')}
          rows={[
            { heading: t('Verschieben nach') },
            ...folders
              .filter((f) => f.id !== moveMenu.folderId)
              .map((f) => ({ label: f.name, icon: FolderIcon, run: () => moveSymbol(moveMenu.symbol, moveMenu.folderId, f.id, null) }))
          ]}
          onClose={() => setMoveMenu(null)}
        />
      )}
      {sortMenu && (
        <Menu
          {...atMouse(sortMenu.x, sortMenu.y)}
          label={t('Sortieren')}
          // Back to the button that opened the menu, as a menu button should; the keyboard would otherwise start over.
          opener={sortBtn.current}
          rows={[
            { heading: t('Sortieren') },
            sortEntry('own', t('Eigene Reihenfolge'), ListOrdered),
            sortEntry('name', t('Name A–Z'), ArrowDownAZ),
            { heading: t('Tagesänderung') },
            sortEntry('up', t('Stärkste zuerst'), ArrowDownWideNarrow),
            sortEntry('down', t('Schwächste zuerst'), ArrowUpNarrowWide)
          ]}
          onClose={() => setSortMenu(null)}
        />
      )}
      {alarmFor && <AlarmsModal symbol={alarmFor} onClose={() => setAlarmFor(null)} />}
      {info && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setInfo(null)} />
          {/* Opens left of the watchlist (it sits at the window's right edge) so the list stays readable. 600: room for the
              panel (~535 px for Apple, more with a WKN or a long source line). */}
          <div className="fixed z-50" style={{ left: Math.max(8, info.left - 392), top: infoTop }}>
            {/* 4 px below the wrapper (mt-1), 8 px margin at the window's bottom. */}
            <InfoPanel symbol={info.symbol} maxHeight={window.innerHeight - infoTop - 12} />
          </div>
        </>
      )}
    </aside>
  )
}

/** Right-click menu of a watchlist row. Unavailable entries stay visible with the reason underneath. */
function RowMenu(props: { at: RowAt; canMove: boolean; onInfo: () => void; onAlarm: () => void; onMove: () => void; onClose: () => void }) {
  const { at, canMove, onInfo, onAlarm, onMove, onClose } = props
  const setSymbol = useStore((s) => s.setSymbol)
  const addTab = useStore((s) => s.addTab)
  const tabsFull = useStore((s) => s.tabs.length >= MAX_TABS)
  const pinned = useStore((st) => st.pinned.includes(at.symbol))
  const name = useStore((st) => st.names[at.symbol])
  const s = at.symbol
  const rows: MenuRow[] = [
    { heading: name ?? s },
    { label: t('Öffnen'), icon: SquareArrowOutUpRight, run: () => setSymbol(s) },
    tabsFull
      ? { label: t('In neuem Tab öffnen'), icon: SquarePlus, reason: t('Höchstens {max} Charts gleichzeitig', { max: MAX_TABS }) }
      : {
          label: t('In neuem Tab öffnen'),
          icon: SquarePlus,
          // The new tab starts as a copy of the current chart, then shows this symbol.
          run: () => {
            addTab()
            setSymbol(s)
          }
        },
    '-',
    pinned
      ? { label: t('Nicht mehr anheften'), icon: PinOff, run: () => useStore.getState().togglePin(s) }
      : { label: t('Oben anheften'), icon: Pin, run: () => useStore.getState().togglePin(s) },
    { label: t('Kurs-Alarm …'), icon: Bell, run: onAlarm },
    isCrypto(s)
      ? { label: t('Infos zum Wert'), icon: Info, reason: t('Infos gibt es nur für Aktien.') }
      : { label: t('Infos zum Wert'), icon: Info, run: onInfo },
    '-',
    ...(at.rename ? [{ label: t('Umbenennen'), icon: Pencil, run: at.rename, right: t('Doppelklick') }] : []),
    canMove
      ? { label: t('Verschieben nach'), icon: FolderInput, sub: true, run: onMove }
      : { label: t('Verschieben nach'), icon: FolderInput, reason: t('Kein anderer Ordner') },
    '-',
    {
      label: t('Aus Watchlist löschen'),
      icon: Trash2,
      run: () => (at.pinned ? removeFromWatchlist(s) : removeSymbol(at.folderId, s)),
      danger: true
    }
  ]
  return <Menu {...atMouse(at.x, at.y)} label={t('Aktionen für {symbol}', { symbol: name ?? s })} rows={rows} onClose={onClose} />
}

interface SectionProps {
  folder: Folder
  editing: boolean
  onEdit: () => void
  onEditDone: () => void
  adding: boolean
  onAdding: (on: boolean) => void
  /** Set when the folder is open in the folder view: the heading becomes a bar with a back button. */
  onBack?: () => void
  onNameReset: (symbol: string) => void
  onMenu: (row: RowAt) => void
  /** The open row menu, so its row keeps the hover look while the mouse is in the menu. */
  menuAt: RowAt | null
  drag: Drag
}

function FolderSection(props: SectionProps) {
  const { folder: f, editing, onEdit, onEditDone, adding, onAdding, onBack, onNameReset, onMenu, menuAt, drag } = props
  const active = useStore((s) => s.symbol)
  const setSymbol = useStore((s) => s.setSymbol)
  const toggle = useStore((s) => s.toggleFolder)
  const addToFolder = useStore((s) => s.addToFolder)
  const moveSymbol = useStore((s) => s.moveSymbol)
  // Display order (the sort is display only; dragging within the folder needs the own order).
  const order = useSortedSymbols(f.symbols)
  const sorting = useStore((s) => s.watchlistSort) !== 'own'
  // Only this folder's quotes, in display order: a tick of any other symbol must not re-render it.
  const folderQuotes = useQuotes(useShallow((s) => order.map((sym) => s.quotes[sym])))
  const replayed = useReplayedSymbol()
  const avg = round2(avgChange(folderQuotes.map((q, i) => (order[i] === replayed ? undefined : q?.changePct))))
  const names = useStore((s) => s.names)
  const setName = useStore((s) => s.setName)
  const [renaming, setRenaming] = useState<string | null>(null)
  // Right-click menu of the folder heading, at the mouse position.
  const [headMenu, setHeadMenu] = useState<{ x: number; y: number } | null>(null)
  // An open folder always shows its symbols; its collapsed state belongs to the list view.
  const shown = !!onBack || !f.collapsed
  const tiles = !!onBack
  const startAdding = () => {
    onAdding(true)
    if (!shown) toggle(f.id)
  }
  const [dropTarget, setDropTarget] = useState(false)
  // Where a dragged symbol would land: in front of this symbol, null = at the end, undefined = nowhere.
  const [insertBefore, setInsertBefore] = useState<string | null | undefined>(undefined)
  // Tiles: the tile whose right edge carries the marker, since the slot after a right-column tile starts the next row.
  const [markRight, setMarkRight] = useState<string | undefined>(undefined)
  // Holding a dragged symbol on the back button returns to the folder tiles, where it can be dropped on another folder.
  const spring = useRef<number | undefined>(undefined)
  const [springing, setSpringing] = useState(false)
  const stopSpring = () => {
    clearTimeout(spring.current)
    spring.current = undefined
    setSpringing(false)
  }
  useEffect(() => () => clearTimeout(spring.current), [])
  const endDrag = () => {
    setDropTarget(false)
    setInsertBefore(undefined)
    setMarkRight(undefined)
    stopSpring()
  }
  // Dropping a symbol right where it already is changes nothing, so no marker for it.
  const dragged = drag.current
  const own = dragged?.from === f.id ? f.symbols.indexOf(dragged.symbol) : -1
  const noop = own >= 0 && (insertBefore === dragged!.symbol || insertBefore === (f.symbols[own + 1] ?? null))
  const markerAt = noop ? undefined : insertBefore

  return (
    <section
      onDragOver={(e) => {
        // While sorted there is no order to drop into: the own folder is no target (it would only move to the end).
        if (!drag.current || (sorting && drag.current.from === f.id)) return
        e.preventDefault()
        setDropTarget(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && endDrag()}
      onDrop={(e) => {
        e.preventDefault()
        if (drag.current && !(sorting && drag.current.from === f.id))
          moveSymbol(drag.current.symbol, drag.current.from, f.id, sorting ? null : (insertBefore ?? null))
        drag.current = null
        endDrag()
      }}
      // Another folder lights up as a whole; within the own folder only the insertion line shows.
      // Dashed, so a drop target does not look like the chosen row or tile (solid purple).
      className={dropTarget && dragged?.from !== f.id ? 'bg-accent/10 outline-1 -outline-offset-1 outline-dashed outline-accent' : ''}
    >
      {headMenu && (
        <Menu
          {...atMouse(headMenu.x, headMenu.y)}
          label={t('Aktionen für {symbol}', { symbol: f.name })}
          rows={folderMenu(
            f,
            onBack
              ? { label: t('Zurück zu den Ordnern'), icon: ArrowLeft, run: onBack }
              : f.collapsed
                ? { label: t('Aufklappen'), icon: ChevronsUpDown, run: () => toggle(f.id) }
                : { label: t('Zuklappen'), icon: ChevronsDownUp, run: () => toggle(f.id) },
            onEdit,
            startAdding,
            !onBack
          )}
          onClose={() => setHeadMenu(null)}
        />
      )}
      <div
        className={`group/head flex items-center gap-1 pl-2 ${onBack ? 'pr-4' : 'pr-3'} ${onBack ? 'mb-1 border-b border-line py-1.5' : 'pb-1 pt-3'} ${headMenu ? 'bg-line' : 'hover:bg-line'}`}
        onContextMenu={(e) => {
          e.preventDefault()
          if (!editing) setHeadMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        {onBack ? (
          <button
            // Opening a folder by keyboard would otherwise leave the focus on the page.
            autoFocus
            onClick={onBack}
            onDragEnter={() => {
              // The icon inside fires its own dragenter; one timer is enough.
              if (!drag.current || spring.current) return
              setSpringing(true)
              spring.current = window.setTimeout(onBack, 600)
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && stopSpring()}
            data-hint={t('Zurück zu den Ordnern')}
            aria-label={t('Zurück zu den Ordnern')}
            className={`rounded border px-1 py-0.5 ${
              // border-line would vanish on the grey header (hover, open menu).
              springing ? 'border-accent bg-accent/20 text-white' : 'border-muted/30 text-muted hover:bg-line hover:text-white'
            }`}
          >
            <ArrowLeft size={14} />
          </button>
        ) : (
          <button
            onClick={() => toggle(f.id)}
            aria-label={f.collapsed ? t('{name} aufklappen', { name: f.name }) : t('{name} zuklappen', { name: f.name })}
            aria-expanded={!f.collapsed}
            className="text-muted hover:text-white"
          >
            {f.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
        {editing ? (
          <FolderNameInput folder={f} onDone={onEditDone} className="flex-1" />
        ) : onBack ? (
          // Only the name is cut short: the count stays visible beside it.
          <span className="flex min-w-0 flex-1 items-center gap-1 text-xs text-muted" {...hintAttrs(folderHint(f.name, 'bar'))}>
            <span className="min-w-0 truncate">
              {t('Ordner')} › <span className="font-semibold text-white">{f.name}</span>
            </span>
            <span className="shrink-0">{f.symbols.length}</span>
          </span>
        ) : (
          // Double-click renames; its two clicks toggle twice, so the folder stays as it was.
          <span
            onClick={() => toggle(f.id)}
            onDoubleClick={onEdit}
            {...hintAttrs(folderHint(f.name, 'list'))}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted"
          >
            <span className="min-w-0 truncate">{f.name}</span>
            <span className="shrink-0 font-normal">{f.symbols.length}</span>
          </span>
        )}
        {/* Ø and "⋯" share one spot like a row's change and "⋯" (RowEnd), so Ø lines up with the rows' pills. */}
        <span className="group/end grid shrink-0 items-center">
          <AvgText
            avg={avg}
            className={`col-start-1 row-start-1 justify-self-end pl-1 text-[11px] ${
              editing ? '' : headMenu ? 'opacity-0' : 'group-hover/head:opacity-0 group-has-[button:focus-visible]/end:opacity-0'
            }`}
          />
          {!editing && (
            // Opacity, not hidden: the keyboard still reaches it. Stays while its menu is open. relative: the faded Ø
            // (opacity < 1) is painted above unpositioned siblings and would catch the click.
            <button
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                setHeadMenu({ x: r.left, y: r.bottom + 4 })
              }}
              aria-label={t('Aktionen für {symbol}', { symbol: f.name })}
              aria-haspopup="menu"
              aria-expanded={!!headMenu}
              className={`relative col-start-1 row-start-1 justify-self-end rounded px-1 text-muted hover:text-white focus-visible:text-white ${
                headMenu ? '' : 'opacity-0 focus-visible:opacity-100 group-hover/head:opacity-100'
              }`}
            >
              <Ellipsis size={15} />
            </button>
          )}
        </span>
      </div>

      {adding && (
        <div className="px-3 pb-1">
          <SymbolSearch
            compact
            autoFocus
            onPick={(s) => addToFolder(f.id, s)}
            onClose={() => onAdding(false)}
            placeholder={t('Name oder Symbol')}
            inputClassName="w-full rounded bg-bg px-2 py-1 text-xs uppercase outline-none ring-1 ring-accent placeholder:normal-case placeholder:text-muted/60"
          />
        </div>
      )}

      {shown && !f.symbols.length && !adding && (
        <div className="px-7 pb-2 pt-0.5 text-xs text-muted">
          <button
            onClick={startAdding}
            className="-ml-1 inline-flex items-center gap-1 rounded-md bg-accent/10 px-1.5 py-0.5 text-accent-soft hover:bg-accent/20"
          >
            <Plus size={13} />
            {t('Symbol hinzufügen')}
          </button>
          <div className="mt-1">{t('oder ein Symbol hierher ziehen')}</div>
        </div>
      )}

      {shown && (
        // An open folder in the folder view shows its symbols as tiles, two per row.
        <div className={tiles ? 'grid grid-cols-2 gap-1.5 px-2 pb-2' : ''}>
          {order.map((s, i) => {
            const q = folderQuotes[i]
            const last = i === order.length - 1
            const name =
              renaming === s ? (
                <input
                  autoFocus
                  defaultValue={names[s] ?? s}
                  maxLength={40}
                  aria-label={t('Anzeigename für {symbol}', { symbol: s })}
                  onClick={(e) => e.stopPropagation()}
                  onFocus={(e) => e.target.select()}
                  onBlur={(e) => {
                    const v = e.target.value.trim()
                    // Empty (or the bare ticker) means "back to the automatic name".
                    if (!v || v === s) onNameReset(s)
                    else setName(s, v)
                    setRenaming(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') e.currentTarget.value = names[s] ?? s
                    if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
                  }}
                  className="min-w-0 rounded bg-bg px-1 text-xs text-white outline-none ring-1 ring-accent"
                />
              ) : (
                <span
                  className="min-w-0"
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    setRenaming(s)
                  }}
                >
                  <span className="flex items-center gap-1.5">
                    <MarketDot symbol={s} timeZone={q?.timezone} />
                    <span className="truncate font-medium text-white">{names[s] ?? s}</span>
                    <AlarmMark symbol={s} />
                  </span>
                  {names[s] && <span className="block truncate text-[10px] text-muted">{s}</span>}
                </span>
              )
            const price = <RowPrice symbol={s} q={q} tiles={tiles} />
            const change = <RowChange symbol={s} q={q} tiles={tiles} />
            const open = menuAt?.symbol === s && menuAt.folderId === f.id && !menuAt.pinned
            const end = (
              <RowEnd tiles={tiles} open={open}>
                {change}
                <RowDots
                  label={t('Aktionen für {symbol}', { symbol: names[s] ?? s })}
                  open={open}
                  onOpen={(btn, row) =>
                    onMenu({ symbol: s, folderId: f.id, x: btn.left, y: btn.bottom + 4, left: row.left, rename: () => setRenaming(s) })
                  }
                />
              </RowEnd>
            )
            return (
              <div
                key={s}
                draggable={renaming !== s}
                // No hint while its name is being edited: the input's focus would bring it up and keep it there.
                {...(renaming !== s && hintAttrs(rowHint(names[s], s, sorting ? 'sorted' : 'own')))}
                onContextMenu={(e) => {
                  e.preventDefault()
                  onMenu({
                    symbol: s,
                    folderId: f.id,
                    x: e.clientX,
                    y: e.clientY,
                    left: e.currentTarget.getBoundingClientRect().left,
                    rename: () => setRenaming(s)
                  })
                }}
                onDragStart={(e) => {
                  drag.current = { symbol: s, from: f.id }
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', s)
                  e.dataTransfer.setData(DRAG_TYPE, s)
                }}
                onDragEnd={() => {
                  drag.current = null
                  endDrag()
                }}
                onDragOver={(e) => {
                  // Sorted: no insertion marker, a drop from elsewhere goes to the end (section onDrop).
                  if (!drag.current || sorting) return
                  // Rows: upper half in front of this row, lower half in front of the next. Tiles: left and right half.
                  const r = e.currentTarget.getBoundingClientRect()
                  const after = tiles ? e.clientX >= r.left + r.width / 2 : e.clientY >= r.top + r.height / 2
                  const target = insertTarget(f.symbols, i, after)
                  if (target !== insertBefore) setInsertBefore(target)
                  const right = tiles && after ? s : undefined
                  if (right !== markRight) setMarkRight(right)
                }}
                onClick={() => setSymbol(s)}
                className={rowLook(tiles, s === active, open)}
              >
                {(tiles
                  ? markerAt !== undefined && (markRight ? markRight === s : markerAt === s)
                  : markerAt === s || (last && markerAt === null)) && (
                  <span
                    className={`pointer-events-none absolute rounded-full bg-brand shadow-glow ${
                      tiles
                        ? `inset-y-1 w-0.5 ${markRight === s ? '-right-1' : '-left-1'}`
                        : `inset-x-2 h-0.5 ${markerAt === s ? '-top-px' : '-bottom-px'}`
                    }`}
                  />
                )}
                {name}
                {tiles ? (
                  // Wraps the pill below the price instead of cutting the price in a narrow tile.
                  <span className="flex flex-wrap items-start justify-between gap-x-1 gap-y-0.5">
                    {price}
                    {end}
                  </span>
                ) : (
                  <>
                    {price}
                    {end}
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

/** The active tab replays `symbol`: its live quote would be that chart's future. Other symbols stay live. */
const useReplayed = (symbol: string) => useStore((st) => st.symbol === symbol && !!replayOf(st))

function RowPrice({ symbol, q, tiles }: { symbol: string; q?: Quote; tiles: boolean }) {
  if (useReplayed(symbol)) return <span className={`text-muted ${tiles ? 'text-xs' : 'text-right'}`}>{t('Replay')}</span>
  return (
    <span className={`tabular-nums ${tiles ? 'text-xs' : 'text-right'}`}>
      {q ? formatPrice(q.price) : '—'}
      {q?.ext && (
        <span className={`flex items-center gap-1 text-[10px] text-muted ${tiles ? '' : 'justify-end'}`} data-hint={extTitle(q.ext)}>
          <ExtIcon phase={q.ext.phase} />
          {formatPrice(q.ext.price)}
        </span>
      )}
    </span>
  )
}

function RowChange({ symbol, q: live, tiles }: { symbol: string; q?: Quote; tiles: boolean }) {
  const q = useReplayed(symbol) ? undefined : live
  return (
    <span className="block text-right tabular-nums">
      <ChangePill change={q?.changePct} className={tiles ? 'inline-block px-1.5 py-px text-[11px]' : 'block py-0.5 text-[11px]'} />
      {q?.ext && (
        <span className={`block text-[10px] ${q.ext.changePct >= 0 ? 'text-up/80' : 'text-down-soft'}`}>{formatChange(q.ext.changePct)}</span>
      )}
    </span>
  )
}

/** Hint marks for the list's hints (BarHint, beside the watchlist); rows and folder names wait longer. */
const hintAttrs = (h: Hint) => ({ 'data-hint': h.name, 'data-hint-detail': h.detail, 'data-hint-slow': '' })

/** A row or tile: grey under the mouse and while its menu is open, calm purple when it is the chart's symbol. */
const rowLook = (tiles: boolean, active: boolean, open: boolean) =>
  `group/row relative cursor-pointer ${
    tiles
      ? `flex min-w-0 flex-col gap-1 rounded-md p-2 ${active ? 'bg-accent/14 ring-1 ring-accent' : open ? 'bg-line' : 'bg-bg/60 hover:bg-line'}`
      : `grid grid-cols-[1fr_auto_auto] items-center gap-2 py-1.5 pl-7 pr-3 ${
          active ? 'bg-accent/14 shadow-[inset_2px_0_0_var(--color-accent)]' : open ? 'bg-line' : 'hover:bg-line'
        }`
  }`

/**
 * The change and the row's "⋯" share one cell: the change shows, hovering or focusing the row (or its open menu) swaps in
 * "⋯". Opacity, not hidden, so the keyboard still reaches the button; only visible focus counts, as a menu picked by
 * mouse hands the focus back to the button. Children: the change, then the button.
 */
function RowEnd({ tiles, open, children }: { tiles: boolean; open: boolean; children: [ReactNode, ReactNode] }) {
  return (
    <span className={`grid items-center ${tiles ? 'ml-auto shrink-0' : 'w-16'}`}>
      <span className={`col-start-1 row-start-1 ${open ? 'opacity-0' : 'group-hover/row:opacity-0 group-has-[button:focus-visible]/row:opacity-0'}`}>{children[0]}</span>
      {/* relative: the faded change (opacity < 1) is painted above unpositioned siblings and would catch the click. */}
      <span
        className={`relative col-start-1 row-start-1 justify-self-end ${open ? '' : 'opacity-0 group-hover/row:opacity-100 group-has-[button:focus-visible]/row:opacity-100'}`}
      >
        {children[1]}
      </span>
    </span>
  )
}

/** "⋯" of a row: opens the same menu as a right-click, below the button. */
function RowDots({ label, open, onOpen }: { label: string; open: boolean; onOpen: (btn: DOMRect, row: DOMRect) => void }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        const row = e.currentTarget.closest('.group\\/row') ?? e.currentTarget
        onOpen(e.currentTarget.getBoundingClientRect(), row.getBoundingClientRect())
      }}
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      className="rounded px-1 text-muted hover:text-white focus-visible:text-white"
    >
      <Ellipsis size={15} />
    </button>
  )
}

/**
 * Pinned symbols above all folders, looking like folder rows (tiles in the folder view). A click opens, the pin
 * button or the right-click menu unpins. Neither draggable nor a drop target: moving belongs to the folders.
 */
function PinnedSection({ tiles, onMenu, menuAt }: { tiles: boolean; onMenu: (row: RowAt) => void; menuAt: RowAt | null }) {
  const order = useSortedSymbols(usePinned())
  if (!order.length) return null
  return (
    <section className="border-b border-line bg-accent/[0.06] pb-1">
      <div className="flex items-center gap-1.5 px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
        <Pin size={12} className="text-accent" />
        <span>
          {t('Angeheftet')} <span className="font-normal">{order.length}</span>
        </span>
      </div>
      <div className={tiles ? 'grid grid-cols-2 gap-1.5 px-2 pb-2' : ''}>
        {order.map((s) => (
          <PinnedRow key={s} symbol={s} tiles={tiles} onMenu={onMenu} open={menuAt?.symbol === s && !!menuAt.pinned} />
        ))}
      </div>
    </section>
  )
}

function PinnedRow(props: { symbol: string; tiles: boolean; onMenu: (row: RowAt) => void; open: boolean }) {
  const { symbol: s, tiles, onMenu, open } = props
  const q = useQuotes((st) => st.quotes[s])
  const name = useStore((st) => st.names[s])
  const active = useStore((st) => st.symbol === s)
  return (
    <div
      {...hintAttrs(rowHint(name, s, 'pinned'))}
      onClick={() => useStore.getState().setSymbol(s)}
      onContextMenu={(e) => {
        e.preventDefault()
        onMenu({ symbol: s, folderId: folderOf(s), x: e.clientX, y: e.clientY, left: e.currentTarget.getBoundingClientRect().left, pinned: true })
      }}
      className={rowLook(tiles, active, open)}
    >
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          <MarketDot symbol={s} timeZone={q?.timezone} />
          <span className="truncate font-medium text-white">{name ?? s}</span>
          <AlarmMark symbol={s} />
        </span>
        {name && <span className="block truncate text-[10px] text-muted">{s}</span>}
      </span>
      {tiles ? (
        <span className="flex flex-wrap items-start justify-between gap-x-1 gap-y-0.5">
          <RowPrice symbol={s} q={q} tiles />
          <RowEnd tiles={tiles} open={open}>
        <RowChange symbol={s} q={q} tiles={tiles} />
        <RowDots
          label={t('Aktionen für {symbol}', { symbol: name ?? s })}
          open={open}
          onOpen={(btn, row) => onMenu({ symbol: s, folderId: folderOf(s), x: btn.left, y: btn.bottom + 4, left: row.left, pinned: true })}
        />
      </RowEnd>
        </span>
      ) : (
        <>
          <RowPrice symbol={s} q={q} tiles={false} />
          <RowEnd tiles={tiles} open={open}>
        <RowChange symbol={s} q={q} tiles={tiles} />
        <RowDots
          label={t('Aktionen für {symbol}', { symbol: name ?? s })}
          open={open}
          onOpen={(btn, row) => onMenu({ symbol: s, folderId: folderOf(s), x: btn.left, y: btn.bottom + 4, left: row.left, pinned: true })}
        />
      </RowEnd>
        </>
      )}
    </div>
  )
}

interface GridProps {
  folders: Folder[]
  editing: string | null
  onOpen: (id: string) => void
  onEdit: (id: string) => void
  onEditDone: () => void
  onAdd: (id: string) => void
  /** Folder to focus once on mount (the one just left); cleared after use. */
  focus: RefObject<string | null>
  drag: Drag
}

/** Folder view: one tile per folder; a click opens it, a dragged symbol dropped on a tile moves to its end. */
function FolderGrid({ folders, editing, onOpen, onEdit, onEditDone, onAdd, focus, drag }: GridProps) {
  const moveSymbol = useStore((s) => s.moveSymbol)
  const [over, setOver] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ folder: Folder; x: number; y: number } | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const id = focus.current
    focus.current = null
    if (id) grid.current?.querySelector<HTMLElement>(`[data-folder="${CSS.escape(id)}"]`)?.focus()
  }, [focus])
  return (
    <div ref={grid} className="grid grid-cols-3 gap-1 p-2">
      {menu && (
        <Menu
          {...atMouse(menu.x, menu.y)}
          label={t('Aktionen für {symbol}', { symbol: menu.folder.name })}
          rows={folderMenu(
            menu.folder,
            { label: t('Öffnen'), icon: FolderOpen, run: () => onOpen(menu.folder.id) },
            () => onEdit(menu.folder.id),
            () => onAdd(menu.folder.id),
            false
          )}
          onClose={() => setMenu(null)}
        />
      )}
      {folders.map((f) => (
        <div
          key={f.id}
          data-folder={f.id}
          role="button"
          tabIndex={0}
          aria-label={t('{name} öffnen', { name: f.name })}
          {...(editing !== f.id && hintAttrs(folderHint(f.name, 'tile')))}
          onClick={() => editing !== f.id && onOpen(f.id)}
          onKeyDown={(e) => {
            if ((e.key !== 'Enter' && e.key !== ' ') || e.target !== e.currentTarget) return
            // Space would scroll the list.
            e.preventDefault()
            onOpen(f.id)
          }}
          onContextMenu={(e) => {
            e.preventDefault()
            if (editing !== f.id) setMenu({ folder: f, x: e.clientX, y: e.clientY })
          }}
          onDragOver={(e) => {
            // A symbol dropped on its own folder would only jump to the end, so that is no target.
            if (!drag.current || drag.current.from === f.id) return
            e.preventDefault()
            setOver(f.id)
          }}
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
          onDrop={(e) => {
            e.preventDefault()
            if (drag.current) moveSymbol(drag.current.symbol, drag.current.from, f.id, null)
            drag.current = null
            setOver(null)
          }}
          className={`group/tile relative flex cursor-pointer flex-col items-center gap-1 rounded-md px-1 pb-1.5 pt-2.5 focus-visible:ring-1 focus-visible:ring-accent ${
            // outline-none would switch the drop target's dashed outline off, so only the other states carry it.
            over === f.id
              ? 'bg-accent/10 outline-1 -outline-offset-1 outline-dashed outline-accent'
              : `outline-none ${menu?.folder.id === f.id ? 'bg-line' : 'hover:bg-line'}`
          }`}
        >
          <span className="relative block h-9 w-12">
            <span className="absolute left-0 top-0 h-2 w-5 rounded-t-sm bg-brand-from/80" />
            <span className="absolute inset-x-0 bottom-0 top-1 rounded-md rounded-tl-none bg-brand shadow-glow" />
            <span className="absolute bottom-1 right-1 rounded bg-bg/60 px-1 text-[10px] tabular-nums text-white">{f.symbols.length}</span>
          </span>
          {editing === f.id ? (
            <FolderNameInput folder={f} onDone={onEditDone} className="w-full text-center" />
          ) : (
            <span className="w-full truncate text-center text-[11px] text-white">
              {f.name}
            </span>
          )}
          <FolderAvg symbols={f.symbols} className="-mt-0.5 text-[10px]" />
          {editing !== f.id && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                const r = e.currentTarget.getBoundingClientRect()
                setMenu({ folder: f, x: r.left, y: r.bottom + 4 })
              }}
              aria-label={t('Aktionen für {symbol}', { symbol: f.name })}
              aria-haspopup="menu"
              aria-expanded={menu?.folder.id === f.id}
              className={`absolute right-0.5 top-0.5 rounded px-0.5 text-muted hover:text-white focus-visible:text-white ${
                menu?.folder.id === f.id ? '' : 'opacity-0 group-hover/tile:opacity-100 group-focus-visible/tile:opacity-100 group-has-[:focus-visible]/tile:opacity-100'
              }`}
            >
              <Ellipsis size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
