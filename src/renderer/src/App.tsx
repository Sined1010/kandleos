import { useEffect, useState } from 'react'
import MessageBox from '../../mobile/MessageBox'
import Notice from '../../mobile/Notice'
import AboutModal from './components/AboutModal'
import { HintLayer } from './components/BarHint'
import ChartArea from './components/ChartArea'
import ChartBoundary from './components/ChartBoundary'
import ChartTabs from './components/ChartTabs'
import DrawingToolbar from './components/DrawingToolbar'
import JournalModal from './components/JournalModal'
import { FULLSCREEN_ID } from './components/FullscreenButton'
import SettingsModal from './components/SettingsModal'
import TopBar from './components/TopBar'
import { checkForUpdate } from './components/UpdateBadge'
import Watchlist from './components/Watchlist'
import WelcomeModal from './components/WelcomeModal'
import { settleDue } from './services/archive'
import { useQuoteFeed } from './services/quoteFeed'
import { answerPhone, startStamping } from './services/sync'
import { startPcAlarmWatch } from './services/alarmWatch'
import { replayOf, setPracticeHooks, useStore } from './store/useStore'
import { setSeenStore } from './services/events'
import { bookPractice, loadPractice, usePractice } from './services/practice'

// The store books practice trades through the service (no import cycle); the file is read once.
setPracticeHooks({ book: bookPractice, lines: () => usePractice.getState().lines, loaded: () => usePractice.getState().loaded })
void loadPractice()

const closeJournal = () => useStore.getState().setJournalOpen(false)

// Before the first chart loads its events: the list notes seen events in the persisted store.
setSeenStore({ get: (s) => useStore.getState().eventsSeen[s], mark: (s, ids) => {
    // In replay the list holds events after the replay time: they must not count as seen.
    if (!replayOf(useStore.getState())) useStore.getState().markEventsSeen(s, ids)
  }
})

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Field to focus when the settings open from elsewhere (event 'kandleos:settings' with its element id).
  const [settingsFocus, setSettingsFocus] = useState<string | undefined>()
  const [aboutOpen, setAboutOpen] = useState(false)
  const disclaimerAccepted = useStore((s) => s.disclaimerAccepted)
  const language = useStore((s) => s.language)
  const stockSource = useStore((s) => s.stockSource)
  const activeTab = useStore((s) => s.activeTab)
  const updateCheck = useStore((s) => s.updateCheck)
  const journalOpen = useStore((s) => s.journalOpen)
  const replayBar = useStore((s) => s.replayPick || !!replayOf(s))
  useQuoteFeed()
  useEffect(() => {
    if (updateCheck) void checkForUpdate()
  }, [updateCheck])
  // Settle finished forecasts of every symbol once, after the first chart had time to load.
  useEffect(() => {
    const timer = setTimeout(() => void settleDue(), 10_000)
    return () => clearTimeout(timer)
  }, [])
  // Phone link: note local changes for sync, and answer a paired phone's sync requests (main/link.ts forwards them).
  useEffect(() => startStamping(), [])
  useEffect(() => {
    const open = (e: Event) => {
      setSettingsFocus((e as CustomEvent<string>).detail)
      setSettingsOpen(true)
    }
    window.addEventListener('kandleos:settings', open)
    return () => window.removeEventListener('kandleos:settings', open)
  }, [])
  useEffect(() => startPcAlarmWatch(), [])
  useEffect(
    () => window.api.link.onRequest((op, args, device) => (op === 'sync' ? answerPhone(device, args) : Promise.reject(new Error('unknown-op')))),
    []
  )

  return (
    // Keyed by language: a switch redraws the whole window, so every text, number and chart label follows it.
    <div key={language} className="flex h-full select-none flex-col bg-bg text-sm text-slate-300">
      {/* One hint for the whole window (the drawing toolbar keeps its own): elements carry `data-hint` instead of `title`. */}
      <HintLayer>
        <TopBar onOpenSettings={() => (setSettingsFocus(undefined), setSettingsOpen(true))} />
        <div className="flex min-h-0 flex-1">
          {/* The chart with its tabs and drawing tools; this is what the fullscreen mode shows. */}
          <div id={FULLSCREEN_ID} className="flex min-w-0 flex-1 bg-bg">
            <DrawingToolbar />
            <div className="flex min-w-0 flex-1 flex-col">
              <ChartTabs />
              <main className="relative min-h-0 flex-1">
                {/* Keyed by tab: switching tabs starts the chart afresh, so no forecast or panel of one tab
                    carries over to another. */}
                <ChartBoundary key={activeTab}>
                  <ChartArea />
                </ChartBoundary>
                {/* In the chart's box, so it centres on the chart and shows in fullscreen. */}
                <Notice raised={replayBar} />
              </main>
            </div>
            {/* Questions in KandleOS style; in here so they also show in fullscreen. */}
            <MessageBox />
          </div>
          <Watchlist />
        </div>
        {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} focus={settingsFocus} onOpenAbout={() => setAboutOpen(true)} />}
        {/* First start, and once for users from before the stock source choice. */}
        {(!disclaimerAccepted || !stockSource) && <WelcomeModal onOpenAbout={() => setAboutOpen(true)} />}
        {aboutOpen && <AboutModal onClose={() => setAboutOpen(false)} />}
        {journalOpen && <JournalModal onClose={closeJournal} />}
      </HintLayer>
    </div>
  )
}
