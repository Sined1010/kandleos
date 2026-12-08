import { t } from '../../../shared/i18n.ts'

/** The badge's number: two digits would crowd the bell. */
export const badgeText = (n: number): string => (n > 9 ? '9+' : String(n))

/** The bell's name with its numbers in words (screen readers, PC hint); the bell itself shows only the triggered ones. */
export function alarmLabel(armed: number, fired: number): string {
  const parts = [armed > 0 && t('{n} gestellt', { n: armed }), fired > 0 && t('{n} ausgelöst', { n: fired })].filter(Boolean)
  return parts.length ? t('Alarme – {parts}', { parts: parts.join(' · ') }) : t('Alarme')
}
