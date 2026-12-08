import { BrainCircuit } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { analysisLage, modelsFor, providerById } from '../../../shared/agents'
import { locale, t } from '../../../shared/i18n'
import { usePcStatus } from '../lib/pcStatus'
import { IS_MOBILE } from '../lib/platform'
import { useStore } from '../store/useStore'
import { PC_SETUP, ratingLabel, useRun } from './AgentsPanel'

type Status = Awaited<ReturnType<typeof window.api.agents.status>>
type Saved = Awaited<ReturnType<typeof window.api.agents.results>>
type Job = Awaited<ReturnType<typeof window.api.agents.job>>

/**
 * The forecast menu's "Analyse" tab: where TradingAgents stands for this value, and the way into its panel. Asks once
 * when shown (and when the phone's link changes), never in a loop; an unpaired phone asks nothing.
 */
export default function AnalysisTab({ symbol, onOpenAnalysis, onSetup, onClose }: {
  symbol: string
  onOpenAnalysis(): void
  onSetup(): void
  onClose(): void
}) {
  const config = useStore((s) => s.agentsConfig)
  const pcState = usePcStatus((s) => s.state)
  // A run this window started: also while it still prepares (daily forecast, model download), before the PC knows it.
  const own = useRun((s) => s.running)
  const [status, setStatus] = useState<Status | null>(null)
  const [keys, setKeys] = useState<Record<string, boolean>>({})
  const [saved, setSaved] = useState<Saved>([])
  const [job, setJob] = useState<Job | null>(null)

  useEffect(() => {
    let live = true
    const stop = () => {
      live = false
    }
    const api = window.api.agents
    // Another value's analysis must never stand under this name.
    setSaved([])
    if (IS_MOBILE && pcState === 'none') return stop
    const results = api.results(symbol).catch(() => [] as Saved)
    // A PC that is off still leaves the phone's copy of the saved analyses.
    if (IS_MOBILE && pcState !== 'online') {
      void results.then((s) => live && setSaved(s))
      return stop
    }
    // All at once, so the tab never shows a half-known state (e.g. "no key" or "no analysis yet" too early).
    void Promise.all([
      api.status(),
      api.keys().catch(() => ({}) as Record<string, boolean>),
      api.job().catch(() => null),
      results
    ])
      .then(([s, k, j, r]) => {
        if (!live) return
        setKeys(k)
        setJob(j)
        setSaved(r)
        setStatus(s)
      })
      .catch(() => {})
    return stop
  }, [symbol, pcState])

  const provider = providerById(config.provider)
  const lage = analysisLage({
    mobile: IS_MOBILE,
    pc: pcState,
    installed: status?.installed,
    hasKey: !provider.keyEnv || !!keys[provider.id],
    running: !!own || !!job?.running
  })
  const last = saved[0]
  const lastLine = (
    <p className="text-[11px] leading-snug text-muted">
      {last
        ? t('Letzte Analyse zu {symbol}: {date} · KI-Einschätzung {rating}', {
            symbol,
            date: new Date(last.createdAt).toLocaleDateString(locale()),
            rating: ratingLabel(last.rating)
          })
        : t('Noch keine Analyse zu {symbol}', { symbol })}
    </p>
  )
  const button = (label: string, onClick: () => void, quiet = false) => (
    <button
      onClick={onClick}
      className={`mt-2 w-full rounded-lg px-3 font-semibold ${IS_MOBILE ? 'min-h-11' : 'py-1.5'} ${
        quiet ? 'font-normal text-slate-300 ring-1 ring-line hover:text-white' : 'bg-brand text-white shadow-glow hover:brightness-110'
      }`}
    >
      {label}
    </button>
  )
  const setup = IS_MOBILE ? <p className="mt-2 text-[11px] leading-snug text-muted">{t(PC_SETUP)}</p> : button(t('Einrichten'), onSetup)

  let body: ReactNode
  if (lage === 'pair')
    body = (
      <>
        <p className="text-slate-200">{t('Die Analyse rechnet dein PC. Dafür das Handy einmal mit dem PC koppeln.')}</p>
        {button(t('Koppeln'), () => {
          onClose()
          window.dispatchEvent(new Event('kandleos:pair'))
        })}
      </>
    )
  else if (lage === 'pcOff')
    body = (
      <>
        <p className="text-slate-200">{t('PC nicht erreichbar – ist er an und im selben WLAN oder VPN?')}</p>
        {last && <div className="mt-1 opacity-60">{lastLine}</div>}
        {button(t('Analyse öffnen'), onOpenAnalysis)}
      </>
    )
  else if (lage === 'checking') body = <p className="text-muted">{t('Prüfe …')}</p>
  else if (lage === 'notInstalled')
    body = (
      <>
        <p className="text-slate-200">{t('Noch nicht eingerichtet.')}</p>
        {setup}
      </>
    )
  else if (lage === 'noKey')
    body = (
      <>
        <p className="text-slate-200">{t('Für {provider} ist noch kein API-Key hinterlegt.', { provider: t(provider.label) })}</p>
        {setup}
      </>
    )
  else if (lage === 'running') {
    const ms = own ? Date.now() - own.started : job?.running ? job.now - job.running.started : 0
    const min = Math.max(1, Math.round(ms / 60000))
    body = (
      <>
        <p className="text-slate-200">{t('Analyse läuft seit {n} Min.', { n: min })}</p>
        {button(t('Ansehen'), onOpenAnalysis)}
      </>
    )
  } else
    body = (
      <>
        <p className="text-slate-200">{t('Eingerichtet · {provider}', { provider: t(provider.label) })}</p>
        <p className="mb-1 text-[11px] leading-snug text-muted">
          {t('{model} · {n} Analysten · {r} Debattenrunde(n)', {
            model: modelsFor(config.provider, config.models[config.provider]).deep,
            n: config.analysts.length,
            r: config.debateRounds
          })}
        </p>
        {lastLine}
        {button(t('Analyse öffnen'), onOpenAnalysis)}
        {!IS_MOBILE && button(t('Einrichtung ändern'), onSetup, true)}
      </>
    )

  return (
    <div>
      <div className="flex items-start gap-2 px-1 pb-1">
        <BrainCircuit size={14} className="mt-0.5 shrink-0 text-indigo-300" />
        <span>
          <span className="font-semibold text-slate-200">{t('Umfassende Analyse mit TradingAgents')}</span>
          <span className="block text-[11px] leading-snug text-muted">
            {t('Mehrere KI-Agenten werten Nachrichten, Unternehmenszahlen und Stimmung aus und wägen ab. Dauert einige Minuten.')}
          </span>
        </span>
      </div>
      <p className="px-1 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted">{t('Stand')}</p>
      <div className="rounded-lg bg-bg p-2 ring-1 ring-line">{body}</div>
    </div>
  )
}
