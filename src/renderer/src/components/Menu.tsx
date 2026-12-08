import { Check, ChevronRight, type LucideIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { menuKey, startIndex, type MenuNav } from '../lib/menuNav'

/** One entry. Without `run` it is shown disabled (with `reason` underneath). */
export type MenuEntry = {
  label: string
  icon?: LucideIcon
  run?: () => void
  reason?: string
  danger?: boolean
  /** Short info, count or mark at the right edge. */
  right?: ReactNode
  /** One of several (give it on every entry of the list): calm purple when true. */
  chosen?: boolean
  /** On/off with a box; the menu stays open after a click. */
  on?: boolean
  /** Leads to another menu. */
  sub?: boolean
  title?: string
}
export type MenuRow = MenuEntry | '-' | { heading: string }
export type CloseReason = 'pick' | 'esc' | 'tab' | 'outside'

const ITEM = 'flex w-full items-center gap-2.5 whitespace-nowrap px-3 py-1.5 text-left text-sm outline-none disabled:pointer-events-none'
// The grey row is the focused one, and only while the menu is "live" (data-kbd: an arrow key, or the mouse over an
// entry, which moves the focus there). So a menu opened by mouse shows no grey row, and there are never two.
const NORMAL = 'text-white in-data-kbd:focus:bg-line'
const CHOSEN = 'bg-accent/14 text-accent-soft in-data-kbd:focus:bg-accent/22'
const DANGER = 'text-down in-data-kbd:focus:bg-down/10'
const MARGIN = 8

// How the last menu was opened: by the last input before it (pointer or key), not by what has the focus, which a
// Space pressed earlier would leave "keyboard-looking". Captured, so it is set before any handler opens a menu.
let lastInput: 'pointer' | 'key' = 'pointer'
window.addEventListener('pointerdown', () => (lastInput = 'pointer'), true)
window.addEventListener('keydown', (e) => !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && (lastInput = 'key'), true)

/**
 * The app's menu (PC): heading, entries, lines; the chosen entry calm purple (state), danger red. Keys: arrows, Home/End,
 * Esc and Tab close. They are captured and stopped, which keeps them from bubble listeners (drawing overlay, full
 * screen); the chart's own capture listener (ChartArea) runs earlier and stays out only by its role="menu" check.
 * Position and z-index come from the caller; the menu moves itself into the window.
 */
export function Menu(props: {
  label: string
  rows: MenuRow[]
  onClose: (why: CloseReason) => void
  className: string
  style?: CSSProperties
  /** Gets the focus back after a pick, Esc or Tab; without one, whatever had it when the menu opened. */
  opener?: HTMLElement | null
  /** false: the caller closes on outside clicks itself. */
  backdrop?: false | { className: string; onContextMenu?: (e: MouseEvent) => void }
  footer?: ReactNode
  /** Opened by the mouse resting somewhere (no click or key): never starts in keyboard mode, whatever was pressed last. */
  pointer?: boolean
}) {
  const { label, rows, onClose, className, style, opener, backdrop = { className: 'fixed inset-0 z-40' }, footer } = props
  const entries = rows.filter((r): r is MenuEntry => typeof r === 'object' && 'label' in r)
  const disabled = entries.map((e) => !e.run)
  const box = useRef<HTMLDivElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const before = useRef<HTMLElement | null>(null)
  const [nav, setNav] = useState<MenuNav>({ at: -1, kbd: false })

  const close = (why: CloseReason) => {
    // Tab: from the opener, so the focus goes on from there in the page's order.
    if (why !== 'outside') (opener ?? before.current)?.focus()
    onClose(why)
  }

  useLayoutEffect(() => {
    before.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setNav({ at: startIndex(disabled, entries.findIndex((e) => e.chosen)), kbd: !props.pointer && lastInput === 'key' })
    // Into the window: a menu at the mouse or beside a button may reach past an edge (small window, app zoom).
    const el = box.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const dx = Math.max(MARGIN - r.left, Math.min(0, window.innerWidth - MARGIN - r.right))
    const dy = Math.max(MARGIN - r.top, Math.min(0, window.innerHeight - MARGIN - r.bottom))
    if (dx || dy) el.style.translate = `${dx}px ${dy}px`
    // Once per opening; the entries may change while open (a checkbox), the start may not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // An entry has the focus only while the menu is live (keyboard, or the mouse over an entry): opened by mouse, the
  // focus stays on the opener, so a habitual Space (pause the replay) does not fire an entry ("End replay").
  useEffect(() => {
    if (nav.kbd && nav.at >= 0) items.current[nav.at]?.focus()
  }, [nav.at, nav.kbd])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return e.stopPropagation(), close('esc')
      if (e.key === 'Tab') return close('tab')
      const next = menuKey(nav, e.key, disabled)
      if (!next) return
      e.preventDefault()
      e.stopPropagation()
      setNav(next)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  // Off the menu the mouse leaves no grey row and no focused entry behind (Space would fire it unseen); the next
  // arrow brings the focus back to that entry.
  const idle = () => {
    if (!nav.kbd) return
    if (box.current?.contains(document.activeElement)) box.current.focus({ preventScroll: true })
    setNav((v) => ({ ...v, kbd: false }))
  }

  let n = -1
  return (
    <>
      {backdrop && (
        <div
          className={backdrop.className}
          // The chart wrapper deselects a drawing on pointerdown; closing a menu must not.
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => close('outside')}
          onContextMenu={(e) => {
            e.preventDefault()
            if (backdrop.onContextMenu) backdrop.onContextMenu(e)
            else close('outside')
          }}
        />
      )}
      <div
        ref={box}
        role="menu"
        aria-label={label}
        data-kbd={nav.kbd || undefined}
        data-hint-beside
        tabIndex={-1}
        onPointerLeave={idle}
        // Over a heading, a line, the footer or a disabled entry (no pointer events) the same: the grey row and
        // Enter belong to the entry under the mouse, and here there is none.
        onPointerMove={(e) => !(e.target as Element).closest('button') && idle()}
        className={`${className} max-h-[calc(100vh-16px)] outline-none w-max min-w-44 max-w-[300px] overflow-y-auto rounded-lg border border-line bg-panel/95 py-1 shadow-2xl shadow-black/50 backdrop-blur`}
        style={style}
      >
        {rows.map((r, key) => {
          if (r === '-') return <div key={key} role="separator" className="my-1 h-px bg-line" />
          if ('heading' in r)
            return (
              // First row: as much room above as below. Further down more above, so it belongs to the rows below it.
              <div key={key} aria-hidden className="truncate px-3 pb-2 pt-1 not-first:pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
                {r.heading}
              </div>
            )
          const i = ++n
          const off = !r.run
          const look = off ? 'cursor-default text-muted' : r.chosen ? CHOSEN : r.danger ? DANGER : NORMAL
          const iconLook = off ? 'text-muted opacity-60' : r.chosen ? 'text-accent-icon' : r.danger ? 'text-down' : 'text-muted'
          const Icon = r.icon
          return (
            <button
              key={key}
              ref={(el) => {
                items.current[i] = el
              }}
              role={r.on !== undefined ? 'menuitemcheckbox' : r.chosen !== undefined ? 'menuitemradio' : 'menuitem'}
              aria-checked={r.on ?? r.chosen}
              disabled={off}
              // The label is on the row: the hint adds only the longer text, beside the menu, and waits like list rows.
              {...(r.title && { 'data-hint': '', 'data-hint-detail': r.title, 'data-hint-slow': '', 'aria-description': r.title })}
              onFocus={() => setNav((v) => (v.at === i ? v : { ...v, at: i }))}
              onPointerMove={(e) => {
                if (off) return
                // No scrolling: brushing a half-visible last row must not move the list under the mouse.
                if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true })
                setNav((v) => (v.kbd && v.at === i ? v : { at: i, kbd: true }))
              }}
              onClick={() => {
                r.run?.()
                if (r.on === undefined) close('pick')
              }}
              className={`${ITEM} ${look}`}
            >
              {r.on !== undefined && (
                <span
                  className={`flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded border-[1.5px] ${
                    r.on ? `border-accent bg-accent text-white ${off ? 'opacity-50' : ''}` : 'border-[#4b5270]'
                  }`}
                >
                  {r.on && <Check size={11} strokeWidth={3} />}
                </span>
              )}
              {Icon && <Icon size={15} className={`shrink-0 ${iconLook}`} />}
              <span className="min-w-0">
                <span className="block truncate">{r.label}</span>
                {r.reason && <span className="block whitespace-normal text-[11px] leading-[15px] text-muted">{r.reason}</span>}
              </span>
              {(r.right !== undefined || r.sub) && (
                <span className="ml-auto flex items-center gap-1.5 pl-4 text-[11px] text-muted">
                  {r.right}
                  {r.sub && <ChevronRight size={14} />}
                </span>
              )}
            </button>
          )
        })}
        {footer && <div className="mt-1 w-0 min-w-full whitespace-normal border-t border-line px-3 pb-0.5 pt-1.5 text-[11px] leading-[15px] text-muted">{footer}</div>}
      </div>
    </>
  )
}
