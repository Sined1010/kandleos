import { Check, Download, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ANALYSTS, LMSTUDIO_URL, modelsFor, OLLAMA_URL, PROVIDERS, providerById, SERVER_URL_RE } from '../../../shared/agents'
import { t } from '../../../shared/i18n'
import { ipcError } from '../lib/format'
import { useStore } from '../store/useStore'
import { ask } from '../../../mobile/MessageBox'
import { backdropClose } from '../lib/backdrop'

type Status = Awaited<ReturnType<typeof window.api.agents.status>>
type Setup = Parameters<Parameters<typeof window.api.agents.onSetup>[0]>[0]

const field = 'w-full rounded-lg bg-bg px-2 py-1.5 text-sm outline-none ring-1 ring-line focus:ring-accent'
const heading = 'mb-1.5 mt-5 text-[10px] font-semibold uppercase tracking-wider text-muted'

/** A key field: shows whether a key is stored (never the key itself) and saves or removes it. */
function KeyField({ name, label, hint, stored, onSaved }: {
  name: string
  label: string
  hint?: React.ReactNode
  stored: boolean
  onSaved: (keys: Record<string, boolean>) => void
}) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const save = async (v: string) => {
    try {
      onSaved(await window.api.agents.setKey(name, v.trim()))
      setValue('')
      setError('')
    } catch (e) {
      setError(ipcError(e))
    }
  }
  return (
    <div className="mb-2">
      <label className="mb-1 flex items-center gap-2 text-xs text-muted" htmlFor={`key-${name}`}>
        {label}
        {stored && (
          <span className="inline-flex items-center gap-0.5 text-up">
            <Check size={12} /> {t('gespeichert')}
          </span>
        )}
      </label>
      <div className="flex gap-2">
        <input
          id={`key-${name}`}
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={stored ? t('•••••••• (neu eingeben zum Ersetzen)') : t('API-Key einfügen')}
          spellCheck={false}
          autoComplete="off"
          className={field}
        />
        <button
          type="button"
          disabled={!value.trim()}
          onClick={() => save(value)}
          className="rounded-lg bg-brand px-3 text-xs font-medium text-white shadow-glow hover:brightness-110 disabled:opacity-40 disabled:shadow-none"
        >
          {t('Speichern')}
        </button>
        {stored && (
          <button
            type="button"
            onClick={() => save('')}
            data-hint={t('Key entfernen')}
            aria-label={t('{label} entfernen', { label })}
            className="rounded-lg px-2 text-muted ring-1 ring-line hover:text-down"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-down">{error}</p>}
      {hint && <p className="mt-1 text-[11px] leading-snug text-muted">{hint}</p>}
    </div>
  )
}

/** Setup for the TradingAgents analysis: Python environment, AI provider with key and models, FRED key, analysts. */
export default function AgentsSetup({ onClose }: { onClose: () => void }) {
  const config = useStore((s) => s.agentsConfig)
  const setConfig = useStore((s) => s.setAgentsConfig)
  const [status, setStatus] = useState<Status | null>(null)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [setupError, setSetupError] = useState('')
  const [keys, setKeys] = useState<Record<string, boolean>>({})
  const provider = providerById(config.provider)
  const lm = config.provider === 'lmstudio'
  const localUrl = lm ? config.lmstudioUrl : config.ollamaUrl
  const example = lm ? LMSTUDIO_URL : OLLAMA_URL
  // An emptied field runs with the server's default address (shared/agents.ts serverUrlFor), so the check asks there.
  const askUrl = localUrl || example
  const badUrl = !SERVER_URL_RE.test(askUrl)
  // The local server's answer, kept with what was asked: after switching provider or address the old list never shows.
  const [answer, setAnswer] = useState<{ asked: string; models: string[] | null } | null>(null)
  const asked = `${config.provider}|${askUrl}`
  // Models the local server (Ollama or LM Studio) offers; undefined while asking, null without an answer.
  const local = answer?.asked === asked ? answer.models : undefined
  const models = modelsFor(config.provider, config.models[config.provider])

  // Once per opening: the caller passes a new onClose on every chart render (several a second on a busy chart),
  // and each keys() call decrypts the key file in main.
  useEffect(() => {
    window.api.agents.status().then(setStatus)
    window.api.agents.keys().then(setKeys)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Which models the local server offers, to offer them by name.
  useEffect(() => {
    const p = config.provider
    if ((p !== 'ollama' && p !== 'lmstudio') || badUrl) return
    const timer = setTimeout(() => window.api.agents.localModels(p, askUrl).then((models) => setAnswer({ asked, models })), 400)
    return () => clearTimeout(timer)
  }, [config.provider, askUrl, badUrl, asked])

  const install = async () => {
    setSetupError('')
    const stop = window.api.agents.onSetup(setSetup)
    try {
      setStatus(await window.api.agents.install())
    } catch (e) {
      setSetupError(ipcError(e))
    } finally {
      stop()
      setSetup(null)
    }
  }
  const remove = async () => {
    if (!(await ask(t('Python-Umgebung der umfassenden Analyse entfernen? Gespeicherte Keys und Analysen bleiben erhalten.'), t('Entfernen'), { danger: true })))
      return
    setSetupError('')
    try {
      setStatus(await window.api.agents.remove())
    } catch (e) {
      // Refused (an analysis runs) or stopped halfway (a file held): say so, and show what is left.
      setSetupError(ipcError(e))
      window.api.agents.status().then(setStatus)
    }
  }
  const setModel = (tier: 'deep' | 'quick', value: string) =>
    setConfig({ models: { ...config.models, [config.provider]: { ...models, [tier]: value.trim() } } })
  const suggestions = (tier: 'deep' | 'quick') => [...new Set([...(local ?? []), ...provider[tier]])]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" {...backdropClose(onClose)}>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="agents-title"
        className="max-h-[90vh] w-[560px] overflow-y-auto rounded-xl border border-line bg-panel/95 p-5 text-sm shadow-2xl backdrop-blur"
      >
        <div className="mb-1 flex items-center justify-between">
          <h2 id="agents-title" className="text-base font-semibold text-white">
            {t('Umfassende Analyse mit TradingAgents einrichten')}
          </h2>
          <button type="button" onClick={onClose} className="text-muted hover:text-white" aria-label={t('Schließen')}>
            <X size={18} />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-muted">
          {t('Ein Team aus KI-Agenten (TradingAgents, Open Source) analysiert Technik, Stimmung, Nachrichten und Fundamentaldaten, diskutiert Chancen und Risiken und gibt eine Einschätzung mit Kursziel. Keine Anlageberatung.')}
        </p>

        <p className={heading}>{t('1 · Programm')}</p>
        {!status ? (
          <p className="text-xs text-muted">{t('Prüfe …')}</p>
        ) : !status.supported ? (
          <p className="text-xs text-down">{t('Die umfassende Analyse gibt es nur für Windows und Linux (x64).')}</p>
        ) : status.installed ? (
          <div className="flex items-center justify-between rounded-lg bg-bg px-3 py-2 ring-1 ring-line">
            <span className="flex items-center gap-1.5 text-xs text-slate-200">
              <Check size={14} className="text-up" /> {t('TradingAgents {version} ist eingerichtet', { version: status.version ?? '' })}
            </span>
            <button type="button" onClick={remove} className="text-xs text-muted hover:text-down">
              {t('Entfernen')}
            </button>
          </div>
        ) : setup ? (
          <div className="rounded-lg bg-bg px-3 py-2 ring-1 ring-line">
            <p className="text-xs text-slate-200">
              {setup.step === 'uv'
                ? t('Lade Installationsprogramm (uv) …')
                : setup.step === 'python'
                  ? t('Lade Python …')
                  : t('Installiere TradingAgents …')}
            </p>
            <div className="mt-1.5 h-1 overflow-hidden rounded bg-line">
              <div
                className={`h-full bg-brand ${setup.share === undefined ? 'w-1/3 animate-pulse' : ''}`}
                style={setup.share !== undefined ? { width: `${Math.round(setup.share * 100)}%` } : undefined}
              />
            </div>
            <p className="mt-1 truncate text-[11px] text-muted" data-hint={setup.message}>
              {setup.message}
            </p>
          </div>
        ) : (
          <div className="rounded-lg bg-bg px-3 py-2 ring-1 ring-line">
            <p className="text-xs text-muted">
              {t('Einmalig wird eine eigene Python-Umgebung mit TradingAgents im Datenordner von KandleOS angelegt (rund 350 MB, je nach Verbindung ein paar Minuten). Am System wird nichts installiert.')}
            </p>
            <button
              type="button"
              onClick={install}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white shadow-glow hover:brightness-110"
            >
              <Download size={14} /> {t('Jetzt einrichten')}
            </button>
          </div>
        )}
        {/* Below every state: removing fails while installed too (an analysis runs). */}
        {setupError && <p className="whitespace-pre-wrap text-xs text-down">{setupError}</p>}

        <p className={heading}>{t('2 · KI-Anbieter')}</p>
        <div className="grid grid-cols-3 gap-1.5">
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setConfig({ provider: p.id })}
              aria-pressed={config.provider === p.id}
              className={`relative rounded-lg px-2 py-1.5 text-xs ${
                config.provider === p.id ? 'bg-brand text-white shadow-glow' : 'bg-bg text-slate-300 ring-1 ring-line hover:text-white'
              }`}
            >
              {t(p.label)}
              {p.keyEnv && keys[p.id] && <Check size={11} className="absolute right-1 top-1 opacity-80" aria-label={t('Key gespeichert')} />}
            </button>
          ))}
        </div>

        <div className="mt-3">
          {provider.keyEnv ? (
            <KeyField
              name={provider.id}
              label={t('API-Key für {provider}', { provider: t(provider.label) })}
              stored={!!keys[provider.id]}
              onSaved={setKeys}
              hint={
                <>
                  {t('Wird verschlüsselt gespeichert und nur an das lokale Analyseprogramm übergeben. Key erstellen:')}{' '}
                  <a href={provider.keyUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                    {provider.keyUrl?.replace(/^https:\/\//, '').split('/')[0]}
                  </a>
                  . {t('Jede Analyse kostet beim Anbieter Guthaben (viele Modellaufrufe).')}
                </>
              }
            />
          ) : (
            <div className="mb-2">
              <label className="mb-1 block text-xs text-muted" htmlFor="local-url">
                {lm ? t('LM Studio-Adresse') : t('Ollama-Adresse')}
              </label>
              <input
                id="local-url"
                value={localUrl}
                onChange={(e) => setConfig(lm ? { lmstudioUrl: e.target.value.trim() } : { ollamaUrl: e.target.value.trim() })}
                spellCheck={false}
                className={field}
              />
              <p className="mt-1 text-[11px] leading-snug text-muted">
                {badUrl
                  ? t('Adresse ungültig, Beispiel: {url}', { url: example })
                  : lm
                  ? local === undefined
                    ? t('Prüfe LM Studio …')
                    : local === null
                      ? t('LM Studio antwortet nicht. In LM Studio den lokalen Server starten (Bereich „Developer“) und ein Modell laden.')
                      : local.length
                        ? t('LM Studio läuft, {n} Modell(e) verfügbar. Kostenlos und offline, aber deutlich langsamer und schwächer als Cloud-Modelle.', { n: local.length })
                        : t('LM Studio läuft, aber es ist noch kein Modell geladen.')
                  : local === undefined
                    ? t('Prüfe Ollama …')
                    : local === null
                      ? t('Ollama antwortet nicht. Installieren von ollama.com, starten und ein Modell herunterladen (z. B. „ollama pull qwen3“).')
                      : local.length
                        ? t('Ollama läuft, {n} Modell(e) verfügbar. Kostenlos und offline, aber deutlich langsamer und schwächer als Cloud-Modelle.', { n: local.length })
                        : t('Ollama läuft, aber es ist noch kein Modell installiert („ollama pull qwen3“).')}
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            {(['deep', 'quick'] as const).map((tier) => (
              <div key={tier}>
                <label className="mb-1 block text-xs text-muted" htmlFor={`model-${tier}`}>
                  {tier === 'deep' ? t('Modell für Entscheidungen') : t('Modell für Datensammlung')}
                </label>
                <input
                  id={`model-${tier}`}
                  list={`models-${tier}`}
                  value={models[tier]}
                  onChange={(e) => setModel(tier, e.target.value)}
                  spellCheck={false}
                  className={field}
                />
                <datalist id={`models-${tier}`}>
                  {suggestions(tier).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
            ))}
          </div>
        </div>

        <p className={heading}>{t('3 · Zusätzliche Daten')}</p>
        <KeyField
          name="fred"
          label={t('FRED API-Key (optional, kostenlos)')}
          stored={!!keys.fred}
          onSaved={setKeys}
          hint={
            <>
              {t('Makrodaten der US-Notenbank (Zinsen, Inflation, Arbeitsmarkt). Ohne Key fehlen sie nur. Key:')}{' '}
              <a href="https://fred.stlouisfed.org/docs/api/api_key.html" target="_blank" rel="noreferrer" className="text-accent hover:underline">
                fred.stlouisfed.org
              </a>
            </>
          }
        />

        <p className={heading}>{t('4 · Analyse')}</p>
        <div className="grid grid-cols-2 gap-1">
          {ANALYSTS.map(([id, label]) => (
            <label key={id} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-xs hover:bg-bg">
              <input
                type="checkbox"
                checked={config.analysts.includes(id)}
                disabled={config.analysts.length === 1 && config.analysts.includes(id)}
                onChange={(e) =>
                  setConfig({ analysts: e.target.checked ? [...config.analysts, id] : config.analysts.filter((a) => a !== id) })
                }
                className="accent-accent"
              />
              <span className="text-slate-200">{t(label)}</span>
            </label>
          ))}
        </div>
        <label className="mt-2 flex items-center gap-2 text-xs text-muted">
          {t('Debattenrunden')}
          <select
            value={config.debateRounds}
            onChange={(e) => setConfig({ debateRounds: Number(e.target.value) })}
            className="rounded-md bg-bg px-1.5 py-0.5 text-slate-200 outline-none ring-1 ring-line"
          >
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <span className="text-[11px]">{t('mehr Runden = gründlicher, aber länger und teurer')}</span>
        </label>

        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className="rounded-lg bg-brand px-4 py-1.5 text-sm font-medium text-white shadow-glow hover:brightness-110">
            {t('Fertig')}
          </button>
        </div>
      </div>
    </div>
  )
}
