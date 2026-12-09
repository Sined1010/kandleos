import { Info } from 'lucide-react'
import { useState } from 'react'
import { locale, t } from '../../../shared/i18n'
import { ACCOUNT_CURRENCIES, accountCurrency, type AccountCurrency, type PositionPrefs } from '../lib/fx'
import { parseDecimal } from '../lib/format'
import { IS_MOBILE } from '../lib/platform'
import { useStore } from '../store/useStore'

// Phone: finger-sized fields (44 px high) and larger text; the PC keeps its compact look.
const labelLook = IS_MOBILE ? 'text-sm text-muted' : 'text-xs text-muted'
const box = IS_MOBILE ? 'min-h-11 text-sm' : 'text-xs'

// Plain digits with "," or "." as separator; no grouping, so shown text parses back to the same number.
const show = (n: number | null) => (n == null ? '' : new Intl.NumberFormat(locale(), { useGrouping: false, maximumFractionDigits: 6 }).format(n))

/**
 * Text field that writes to the store only while the text is a valid number; otherwise it keeps the text and the old value.
 * `info`: an (i) beside the label; its text shows on hover (PC) and opens below on a click (also on the phone).
 */
function NumberField({ id, label, field, ok, empty, grouped, info }: { id: string; label: string; field: 'posAccount' | 'posRiskPct' | 'posFee' | 'posSpread'; ok: (n: number) => boolean; empty?: number | null; grouped?: boolean; info?: string }) {
  const [showInfo, setShowInfo] = useState(false)
  const [text, setText] = useState(() => show(useStore.getState()[field]))
  const blank = text.trim() === ''
  const bad = blank ? empty === undefined : (n => n == null || !ok(n))(parseDecimal(text, !!grouped))
  const change = (v: string) => {
    setText(v)
    const n = v.trim() === '' ? empty : parseDecimal(v, !!grouped)
    if (n !== undefined && n !== null && ok(n)) {
      // The account currency must not follow a later language switch: pin it when the account is first entered.
      const s = useStore.getState()
      const pin = field === 'posAccount' && s.posCurrency === null ? { posCurrency: accountCurrency(null, s.language) } : {}
      useStore.setState({ [field]: n, ...pin } as Partial<PositionPrefs>)
    }
    else if (n === null && v.trim() === '') useStore.setState({ [field]: null } as Partial<PositionPrefs>)
  }
  return (
    <>
    <div className="mb-2 flex items-center justify-between gap-2">
      <span className="flex items-center gap-1">
        <label htmlFor={id} className={labelLook}>
          {label}
        </label>
        {info && (
          <button
            type="button"
            onClick={() => setShowInfo(!showInfo)}
            aria-label={`${t('Erklärung')}: ${label}`}
            aria-expanded={showInfo}
            data-hint={label}
            data-hint-detail={info}
            className={`flex items-center justify-center rounded ${IS_MOBILE ? 'h-9 w-9' : 'p-0.5'} ${showInfo ? 'text-white' : 'text-muted hover:text-white'}`}
          >
            <Info size={IS_MOBILE ? 16 : 12} />
          </button>
        )}
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => change(e.target.value)}
        aria-invalid={bad}
        className={`${IS_MOBILE ? 'w-32' : 'w-28'} ${box} rounded-lg bg-bg px-2 py-1 text-right outline-none ring-1 ${bad ? 'ring-down' : 'ring-line focus:ring-accent'}`}
      />
    </div>
    {showInfo && <p className="mb-2 text-xs text-muted">{info}</p>}
    </>
  )
}

export default function PositionSettings() {
  const language = useStore((s) => s.language)
  const stored = useStore((s) => s.posCurrency)
  const fractional = useStore((s) => s.posFractional)
  return (
    <>
      <NumberField id="pos-account" label={t('Gesamtkapital')} field="posAccount" ok={(n) => n > 0} empty={null} grouped info={t('Trag hier das Geld ein, das du zum Handeln zur Verfügung hast. Zusammen mit dem Risiko je Trade bestimmt es die Positionsgröße. Leer lassen = aus.')} />
      <div className="mb-2 flex items-center justify-between gap-2">
        <label htmlFor="pos-currency" className={labelLook}>
          {t('Währung')}
        </label>
        <select
          id="pos-currency"
          value={accountCurrency(stored, language)}
          onChange={(e) => useStore.setState({ posCurrency: e.target.value as AccountCurrency })}
          className={`${box} rounded-lg bg-bg px-2 py-1 outline-none ring-1 ring-line focus:ring-accent`}
        >
          {ACCOUNT_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <NumberField id="pos-risk" label={t('Risiko je Trade in %')} field="posRiskPct" ok={(n) => n > 0 && n <= 100} />
      <NumberField id="pos-fee" label={t('Gebühr je Order')} field="posFee" ok={(n) => n >= 0} empty={0} />
      {/* Only practice trades use it, and replay is PC only. */}
      {!IS_MOBILE && <NumberField id="pos-spread" label={t('Spread (%)')} field="posSpread" ok={(n) => n >= 0 && n <= 10} empty={0} />}
      <label className={`mb-2 flex cursor-pointer gap-2 ${IS_MOBILE ? 'min-h-11 items-center text-sm' : 'items-start text-xs'} text-muted`}>
        <input
          type="checkbox"
          checked={fractional}
          onChange={(e) => useStore.setState({ posFractional: e.target.checked })}
          className={IS_MOBILE ? 'h-5 w-5 accent-accent' : 'mt-0.5 accent-accent'}
        />
        <span>{t('Bruchstücke erlaubt')}</span>
      </label>
      <p className="text-xs text-muted">
        {/* The phone has no backup of its own and is the one side of the sync. */}
        {IS_MOBILE
          ? t('Bleibt auf diesem Gerät. Wird nicht mit dem PC abgeglichen und nicht in Chart-Stände gespeichert.')
          : t('Bleibt auf diesem Gerät (und in „Daten sichern“). Wird nicht mit dem Handy abgeglichen und nicht in Chart-Stände gespeichert.')}
      </p>
    </>
  )
}
