import { useState } from 'react'
import { locale, t } from '../../../shared/i18n'
import { ACCOUNT_CURRENCIES, accountCurrency, type AccountCurrency, type PositionPrefs } from '../lib/fx'
import { parseDecimal } from '../lib/format'
import { useStore } from '../store/useStore'

// Plain digits with "," or "." as separator; no grouping, so shown text parses back to the same number.
const show = (n: number | null) => (n == null ? '' : new Intl.NumberFormat(locale(), { useGrouping: false, maximumFractionDigits: 6 }).format(n))

/** Text field that writes to the store only while the text is a valid number; otherwise it keeps the text and the old value. */
function NumberField({ id, label, field, ok, empty, grouped }: { id: string; label: string; field: 'posAccount' | 'posRiskPct' | 'posFee'; ok: (n: number) => boolean; empty?: number | null; grouped?: boolean }) {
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
    <div className="mb-2 flex items-center justify-between gap-2">
      <label htmlFor={id} className="text-xs text-muted">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => change(e.target.value)}
        aria-invalid={bad}
        className={`w-28 rounded-lg bg-bg px-2 py-1 text-right text-xs outline-none ring-1 ${bad ? 'ring-down' : 'ring-line focus:ring-accent'}`}
      />
    </div>
  )
}

export default function PositionSettings() {
  const language = useStore((s) => s.language)
  const stored = useStore((s) => s.posCurrency)
  const fractional = useStore((s) => s.posFractional)
  return (
    <>
      <h3 className="settings-title settings-rule">{t('Positionsrechner')}</h3>
      <NumberField id="pos-account" label={t('Kontogröße')} field="posAccount" ok={(n) => n > 0} empty={null} grouped />
      <p className="mb-2 text-xs text-muted">{t('Leere Kontogröße = Rechner aus; die Box zeigt dann alles wie heute.')}</p>
      <div className="mb-2 flex items-center justify-between gap-2">
        <label htmlFor="pos-currency" className="text-xs text-muted">
          {t('Kontowährung')}
        </label>
        <select
          id="pos-currency"
          value={accountCurrency(stored, language)}
          onChange={(e) => useStore.setState({ posCurrency: e.target.value as AccountCurrency })}
          className="rounded-lg bg-bg px-2 py-1 text-xs outline-none ring-1 ring-line focus:ring-accent"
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
      <label className="mb-2 flex cursor-pointer items-start gap-2 text-xs text-muted">
        <input
          type="checkbox"
          checked={fractional}
          onChange={(e) => useStore.setState({ posFractional: e.target.checked })}
          className="mt-0.5 accent-accent"
        />
        <span>{t('Bruchstücke erlaubt')}</span>
      </label>
      <p className="mb-3 text-xs text-muted">
        {t('Bleibt auf diesem Gerät (und in „Daten sichern“). Wird nicht mit dem Handy abgeglichen und nicht in Chart-Stände gespeichert.')}
      </p>
    </>
  )
}
