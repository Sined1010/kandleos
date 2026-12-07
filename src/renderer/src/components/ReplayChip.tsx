import { ChevronDown, Rewind } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import { replayOf, useStore } from '../store/useStore'

/**
 * Chip in the chart legend (PC): starts the start-point pick or ends the replay; ▾ opens the menu (start/end, Journal).
 * While replay runs or a start is being picked it carries the gradient and is the replay's label at the same time.
 * The legend lets clicks through to the chart, so everything here takes them back (pointer-events-auto).
 */
export default function ReplayChip() {
  const replayOn = useStore((s) => !!replayOf(s))
  const replayPick = useStore((s) => s.replayPick)
  const [menu, setMenu] = useState(false)
  const active = replayOn || replayPick
  const startOrEnd = () => (replayOn ? useStore.getState().endReplay() : useStore.getState().setReplayPick(!replayPick))
  useEffect(() => {
    if (!menu) return
    // Captured and stopped, so Esc only closes the menu (not deselect, cancel the tool or leave full screen).
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setMenu(false))
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [menu])

  const item = 'flex w-full items-center px-3 py-1 text-left text-sm text-white hover:bg-bg'
  return (
    // One gradient over both parts while active, so they read as one chip.
    // The chart wrapper deselects the drawing on pointerdown; a click on the chip must not.
    <span
      onPointerDown={(e) => e.stopPropagation()}
      className={`pointer-events-auto relative inline-flex items-stretch rounded-md font-medium ${
        // At rest an indigo ring like the other toggle buttons: the chart line's status beside it is plain text.
        active ? 'bg-brand text-white shadow-glow' : 'text-indigo-200 ring-1 ring-inset ring-indigo-500'
      }`}
    >
      <button
        onClick={startOrEnd}
        aria-pressed={active}
        aria-label={t('Replay')}
        title={t('Replay: an einen Zeitpunkt in der Vergangenheit springen und Kerze für Kerze weiterlaufen lassen')}
        className={`inline-flex items-center gap-1 rounded-l-md py-0.5 pl-1.5 pr-1 ${active ? '' : 'hover:text-white'}`}
      >
        <Rewind size={12} />
        {t('Replay')}
      </button>
      <button
        onClick={() => setMenu((o) => !o)}
        aria-expanded={menu}
        aria-haspopup="menu"
        aria-label={t('Replay-Menü')}
        title={t('Replay-Menü')}
        className={`inline-flex items-center rounded-r-md pl-0.5 pr-1 ${active ? 'border-l border-white/25' : 'border-l border-indigo-500/35 hover:text-white'}`}
      >
        <ChevronDown size={12} />
      </button>
      {menu && (
        <>
          {/* Above the chart's forecast button (z-30). */}
          {/* Inside the chart wrapper in React: its pointerdown would reach the wrapper and deselect a drawing. */}
          <span className="pointer-events-auto fixed inset-0 z-40" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenu(false)} />
          {/* role="menu" makes ChartArea leave Esc alone, so Esc here only closes the menu. */}
          <span
            role="menu"
            className="pointer-events-auto absolute left-0 top-full z-50 mt-1 w-44 rounded-lg border border-line bg-panel/95 py-1 font-normal shadow-2xl shadow-black/50 backdrop-blur"
          >
            <button
              role="menuitem"
              onClick={() => {
                setMenu(false)
                startOrEnd()
              }}
              className={item}
            >
              {replayOn ? t('Replay beenden') : replayPick ? t('Wahl abbrechen') : t('Replay starten')}
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setMenu(false)
                // The journal is drawn outside the chart's full-screen area (App), as in openPractice/openEvents.
                if (document.fullscreenElement) void document.exitFullscreen()
                useStore.getState().setJournalOpen(true)
              }}
              className={item}
            >
              {t('Journal')}
            </button>
          </span>
        </>
      )}
    </span>
  )
}
