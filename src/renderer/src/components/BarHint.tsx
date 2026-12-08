import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { tipBeside, tipLeft, tipTop, tipUnder } from '../lib/tipPlace'

interface Tip {
  /** The element's box; `pane` is the box of its `data-hint-beside` container, if any. */
  at: { top: number; bottom: number; left: number }
  pane?: { left: number; right: number }
  name: string
  detail?: string
}

const hinted = (target: EventTarget) => (target instanceof Element ? target.closest<HTMLElement>('[data-hint]') : null)

// One HintLayer per window, so one close to reach from outside.
let closeHint = () => {}
/** Takes down a standing hint, e.g. when its element is about to go (symbol switch). */
export const hideHint = () => closeHint()

/**
 * The PC app's hints, one for the whole window: after 200 ms the name in bold with the detail below, under the element
 * (above it when there is no room below) and kept inside the window. Elements carry `data-hint` (and `data-hint-detail`)
 * instead of `title`; an empty `data-hint` shows the detail alone. Inside a `data-hint-beside` container (watchlist list,
 * menus) hints open beside it, level with the element, left of it or else right, so the list stays readable. Elements
 * with `data-hint-slow` wait 800 ms, so moving through a list does not flash a hint per row. Keyboard focus shows a hint
 * too, a click (mouse, Enter, Space) hides it; a button whose menu or panel is open (`aria-haspopup` with `aria-expanded`)
 * shows none. Elements with neither name nor detail (an empty status line) show none.
 */
export function HintLayer({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<Tip | null>(null)
  const timer = useRef<number>(undefined)
  // The element the pointer or focus is on; a click keeps it, so moving on the same element does not bring the hint back.
  const current = useRef<HTMLElement | null>(null)
  const box = useRef<HTMLDivElement>(null)

  const close = useCallback(() => {
    clearTimeout(timer.current)
    current.current = null
    setTip(null)
  }, [])
  const open = (el: HTMLElement) => {
    if (el === current.current) return
    clearTimeout(timer.current)
    setTip(null)
    current.current = el
    if ((el.getAttribute('aria-expanded') === 'true' && el.hasAttribute('aria-haspopup')) || (!el.dataset.hint && !el.dataset.hintDetail)) return
    timer.current = window.setTimeout(() => {
      // The element may be gone by now (symbol switch, update badge).
      if (!el.isConnected) return
      const r = el.getBoundingClientRect()
      const p = el.closest('[data-hint-beside]')?.getBoundingClientRect()
      setTip({
        at: { top: r.top, bottom: r.bottom, left: r.left },
        pane: p && { left: p.left, right: p.right },
        name: el.dataset.hint ?? '',
        detail: el.dataset.hintDetail || undefined
      })
    }, el.hasAttribute('data-hint-slow') ? 800 : 200)
  }

  // A hint measured at its element would no longer line up with it.
  useEffect(() => {
    closeHint = close
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('resize', close)
    // Alt+Tab: a hint must not open, or stay, while the window is in the background.
    window.addEventListener('blur', close)
    document.addEventListener('fullscreenchange', close)
    window.addEventListener('scroll', close, true)
    // Capture: a listener that stops Esc (replay, menus) must not leave the hint standing.
    window.addEventListener('keydown', onKey, true)
    return () => {
      closeHint = () => {}
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
      document.removeEventListener('fullscreenchange', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', onKey, true)
      clearTimeout(timer.current)
    }
  }, [close])
  // Before paint, measured at the top left corner, where the window does not squeeze the hint.
  useLayoutEffect(() => {
    const el = box.current
    if (!tip || !el) return
    el.style.left = '0px'
    el.style.top = '0px'
    const w = el.offsetWidth
    const h = el.offsetHeight
    if (tip.pane) {
      el.style.left = `${tipBeside(tip.pane.left, tip.pane.right, w, window.innerWidth)}px`
      el.style.top = `${tipTop(tip.at.top, h, window.innerHeight)}px`
    } else {
      el.style.left = `${tipLeft(tip.at.left, w, window.innerWidth)}px`
      el.style.top = `${tipUnder(tip.at.top, tip.at.bottom, h, window.innerHeight)}px`
    }
  }, [tip])

  const handlers = {
    onPointerOver: (e: PointerEvent<HTMLElement>) => {
      const el = hinted(e.target)
      // Not while a button is held (panning the chart across the legend, dragging a row).
      if (el && !e.buttons) open(el)
      else close()
    },
    onPointerLeave: close,
    // Capture: a control that stops its click (tab close, replay bar) must still take its hint down.
    onPointerDownCapture: () => (clearTimeout(timer.current), setTip(null)),
    // Also Enter and Space on a focused button: the menu it opens must not sit under the hint.
    onClickCapture: () => (clearTimeout(timer.current), setTip(null)),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      const el = hinted(e.target)
      // Not in a text or date field: those match :focus-visible on any focus, also a click or a field focused for typing.
      if (el?.matches(':focus-visible') && !el.matches('input, textarea')) open(el)
    },
    // Only the hinted element's own blur: a menu moves the focus to the row under the pointer, and that must not
    // take the row's hint down.
    onBlur: (e: FocusEvent<HTMLElement>) => hinted(e.target) === current.current && close(),
    // A dragged row takes the pointer along; its hint would stay behind.
    onDragStart: close
  }
  return (
    // `contents`: the layer adds no box of its own; React events still bubble through it.
    <div className="contents" {...handlers}>
      {children}
      {/* In the body: a `fixed` hint inside a blurred or transformed window would be placed relative to that window.
          In fullscreen only the chart's box shows, so there. */}
      {tip &&
        createPortal(
          <div
            ref={box}
            role="tooltip"
            className="pointer-events-none fixed z-[70] max-w-80 whitespace-normal break-words rounded-lg border border-line bg-panel/95 px-2.5 py-1.5 text-xs shadow-xl shadow-black/50 backdrop-blur"
          >
            {tip.name && <div className="font-medium text-white">{tip.name}</div>}
            {tip.detail && <div className={`whitespace-pre-line ${tip.name ? 'text-muted' : 'text-slate-200'}`}>{tip.detail}</div>}
          </div>,
          document.fullscreenElement ?? document.body
        )}
    </div>
  )
}
