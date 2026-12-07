import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent, type RefObject } from 'react'
import { tipLeft, tipLeftOf, tipTop } from '../lib/tipPlace'

interface Tip {
  /** below: under the element (top bars); left: beside the `beside` pane, level with the element. */
  side: 'below' | 'left'
  top: number
  anchor: number
  name: string
  detail?: string
}

const hinted = (target: EventTarget) => (target instanceof Element ? target.closest<HTMLElement>('[data-hint]') : null)

/**
 * Own hints for the top bar, like the left toolbar's: after 200 ms, the name in bold with the detail below, under the
 * button and kept inside the window. Buttons carry `data-hint` (and `data-hint-detail`) instead of `title`; the
 * handlers go on the bar and read them. With `beside`, hints open left of that pane instead (the watchlist: the list
 * stays readable). Elements with `data-hint-slow` wait 800 ms, so moving through a list does not flash a hint per row.
 * Keyboard focus shows a hint too, a click (mouse, Enter, Space) hides it; a button whose menu is open (`aria-expanded`)
 * shows none.
 */
export function useBarHint(opts?: { beside?: RefObject<HTMLElement | null> }) {
  const [tip, setTip] = useState<Tip | null>(null)
  const timer = useRef<number>(undefined)
  // The button the pointer or focus is on; a click keeps it, so moving on the same button does not bring the hint back.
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
    if (el.getAttribute('aria-expanded') === 'true') return
    const beside = opts?.beside?.current
    timer.current = window.setTimeout(() => {
      // The button may be gone by now (symbol switch, update badge).
      if (!el.isConnected) return
      const r = el.getBoundingClientRect()
      const text = { name: el.dataset.hint ?? '', detail: el.dataset.hintDetail || undefined }
      setTip(beside ? { side: 'left', top: r.top, anchor: beside.getBoundingClientRect().left, ...text } : { side: 'below', top: r.bottom + 6, anchor: r.left, ...text })
    }, el.hasAttribute('data-hint-slow') ? 800 : 200)
  }

  // A hint measured at its button would no longer line up with it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    // Capture: a listener that stops Esc (replay, menus) must not leave the hint standing.
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', onKey, true)
      clearTimeout(timer.current)
    }
  }, [close])
  // Before paint: push a hint at the right edge back into the window, measured at the left edge, where the window does
  // not squeeze it.
  useLayoutEffect(() => {
    const el = box.current
    if (!tip || !el) return
    el.style.left = '0px'
    if (tip.side === 'below') el.style.left = `${tipLeft(tip.anchor, el.offsetWidth, window.innerWidth)}px`
    else {
      el.style.left = `${tipLeftOf(tip.anchor, el.offsetWidth)}px`
      el.style.top = `${tipTop(tip.top, el.offsetHeight, window.innerHeight)}px`
    }
  }, [tip])

  const handlers = {
    onPointerOver: (e: PointerEvent<HTMLElement>) => {
      const el = hinted(e.target)
      if (el) open(el)
      else close()
    },
    onPointerLeave: close,
    onPointerDown: () => (clearTimeout(timer.current), setTip(null)),
    // Also Enter and Space on a focused button: the menu it opens must not sit under the hint.
    onClick: () => (clearTimeout(timer.current), setTip(null)),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      const el = hinted(e.target)
      if (el?.matches(':focus-visible')) open(el)
    },
    onBlur: close,
    // A dragged row takes the pointer along; its hint would stay behind.
    onDragStart: close
  }
  const node = tip && (
    <div
      ref={box}
      role="tooltip"
      className="pointer-events-none fixed z-50 max-w-80 whitespace-normal break-words rounded-lg border border-line bg-panel/95 px-2.5 py-1.5 text-xs shadow-xl shadow-black/50 backdrop-blur"
      style={{ top: tip.top, left: tip.anchor }}
    >
      <div className="font-medium text-white">{tip.name}</div>
      {tip.detail && <div className="whitespace-pre-line text-muted">{tip.detail}</div>}
    </div>
  )
  return { handlers, tip: node, close }
}
