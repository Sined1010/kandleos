import { create } from 'zustand'
import { t } from '../shared/i18n'
import { IS_MOBILE } from '../renderer/src/lib/platform'

type Action = { label: string; run: () => void; hint?: string }
/** A result as a white head line and, below it, its numbers in grey. */
export type TextPart = { head: string; detail?: string }
/** A short confirmation that fades by itself ("Added to …"), unlike MessageBox, which waits for OK. */
const useNote = create<{ text: string | TextPart[] | null; action?: Action; leaving: boolean; floor: number }>(() => ({ text: null, leaving: false, floor: 0 }))
let timer: ReturnType<typeof setTimeout> | undefined
// Matches the note-out animation in index.css.
const OUT_MS = 180

/** Shows `text` (or result parts); with `action` a button (e.g. "Undo") the note can be acted on until it fades. */
export function notice(text: string | TextPart[], action?: Action, ms = 2500): void {
  clearTimeout(timer)
  useNote.setState({ text, action, leaving: false })
  timer = setTimeout(hideNotice, ms)
}

/** Lets the note slide away now (also when drawing goes on). */
export function hideNotice(): void {
  clearTimeout(timer)
  if (!useNote.getState().text) return
  useNote.setState({ leaving: true })
  timer = setTimeout(() => useNote.setState({ text: null, action: undefined, leaving: false }), OUT_MS)
}

/**
 * PC: ref callback for the bar at the chart's bottom centre (a drawing's style bar, a box's card): the note stays
 * above it, however tall it grows, instead of covering it.
 */
export function noticeAbove(el: HTMLElement | null): (() => void) | undefined {
  const host = el?.closest('main')
  if (!el || !host) return
  const measure = () => useNote.setState({ floor: host.getBoundingClientRect().bottom - el.getBoundingClientRect().top })
  const ro = new ResizeObserver(measure)
  ro.observe(el)
  ro.observe(host)
  return () => {
    ro.disconnect()
    useNote.setState({ floor: 0 })
  }
}

/** Result parts under each other (notice, pill tooltips): head in the text colour, the numbers muted. */
export function PartLines({ parts }: { parts: TextPart[] }) {
  return (
    <span className="flex flex-col gap-1">
      {parts.map((p, i) => (
        <span key={i}>
          <span className="block">{p.head}</span>
          {p.detail && <span className="block text-muted">{p.detail}</span>}
        </span>
      ))}
    </span>
  )
}

/**
 * Rendered once by MobileApp (above the watchlist sheet) and by the PC's App inside the chart's box, so it centres on the
 * chart, low above the time axis; `raised` lifts it above the replay bar.
 */
export default function Notice({ raised = false }: { raised?: boolean }) {
  const { text, action, leaving, floor } = useNote()
  return (
    <div
      role="status"
      className={`snap-hide pointer-events-none ${IS_MOBILE ? 'fixed' : 'absolute'} inset-x-0 z-[65] flex justify-center px-4`}
      // Phone: above the 6rem bars (watchlist sheet, drawing bar), which grow by the navigation inset.
      style={{ bottom: IS_MOBILE ? 'calc(7rem + var(--sab, 0px))' : `max(${raised ? '8rem' : '6rem'}, ${floor + 8}px)` }}
    >
      {text && (
        <div
          className={`${leaving ? 'note-out' : 'note-in'} flex items-center gap-3 rounded-xl border border-line bg-panel/95 px-4 py-2.5 text-white shadow-2xl shadow-black/50 backdrop-blur ${IS_MOBILE ? 'text-base' : 'text-sm'}`}
        >
          {typeof text === 'string' ? <span className="whitespace-pre-line">{text}</span> : <PartLines parts={text} />}
          {action && (
            <>
              <button
                onClick={() => (hideNotice(), action.run())}
                className="pointer-events-auto -my-1 rounded-lg px-2 py-1 font-semibold text-indigo-300 hover:bg-line hover:text-indigo-200"
              >
                {action.label}
              </button>
              {action.hint && <span className="text-xs text-muted">{action.hint}</span>}
              <button onClick={hideNotice} aria-label={t('Schließen')} className="pointer-events-auto -my-1 -mr-1 rounded-lg px-1.5 py-1 text-muted hover:bg-line hover:text-white">
                ✕
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
