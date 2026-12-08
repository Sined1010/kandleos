import { BookOpen, ChevronDown, Play, Rewind, Square, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import { replayOf, useStore } from '../store/useStore'
import { Menu } from './Menu'

/**
 * Chip in the chart legend (PC): starts the start-point pick or ends the replay; ▾ opens the menu (start/end, Journal).
 * While replay runs or a start is being picked it carries the gradient and is the replay's label at the same time.
 * The legend lets clicks through to the chart, so everything here takes them back (pointer-events-auto).
 */
export default function ReplayChip() {
  const replayOn = useStore((s) => !!replayOf(s))
  const replayPick = useStore((s) => s.replayPick)
  const [menu, setMenu] = useState(false)
  const menuBtn = useRef<HTMLButtonElement>(null)
  const active = replayOn || replayPick
  const startOrEnd = () => (replayOn ? useStore.getState().endReplay() : useStore.getState().setReplayPick(!replayPick))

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
        data-hint=""
        data-hint-detail={t('Replay: an einen Zeitpunkt in der Vergangenheit springen und Kerze für Kerze weiterlaufen lassen')}
        aria-description={t('Replay: an einen Zeitpunkt in der Vergangenheit springen und Kerze für Kerze weiterlaufen lassen')}
        className={`inline-flex items-center gap-1 rounded-l-md py-0.5 pl-1.5 pr-1 ${active ? '' : 'hover:text-white'}`}
      >
        <Rewind size={12} />
        {t('Replay')}
      </button>
      <button
        ref={menuBtn}
        onClick={() => setMenu((o) => !o)}
        aria-expanded={menu}
        aria-haspopup="menu"
        aria-label={t('Replay-Menü')}
        data-hint={t('Replay-Menü')}
        className={`inline-flex items-center rounded-r-md pl-0.5 pr-1 ${active ? 'border-l border-white/25' : 'border-l border-indigo-500/35 hover:text-white'}`}
      >
        <ChevronDown size={12} />
      </button>
      {menu && (
        // Above the chart's forecast button (z-30). Inside the chart wrapper in React: Menu keeps its pointerdown from
        // reaching the wrapper, which would deselect a drawing.
        <Menu
          label={t('Replay-Menü')}
          className="pointer-events-auto absolute left-0 top-full z-50 mt-1 font-normal"
          backdrop={{ className: 'pointer-events-auto fixed inset-0 z-40' }}
          opener={menuBtn.current}
          rows={[
            { heading: t('Replay') },
            {
              label: replayOn ? t('Replay beenden') : replayPick ? t('Wahl abbrechen') : t('Replay starten'),
              icon: replayOn ? Square : replayPick ? X : Play,
              run: startOrEnd
            },
            {
              label: t('Journal'),
              icon: BookOpen,
              run: () => {
                // The journal is drawn outside the chart's full-screen area (App), as in openPractice/openEvents.
                if (document.fullscreenElement) void document.exitFullscreen()
                useStore.getState().setJournalOpen(true)
              }
            }
          ]}
          onClose={() => setMenu(false)}
        />
      )}
    </span>
  )
}
