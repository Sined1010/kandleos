// The alarm rules that also run in Java (AlarmCheck.java), checked against the cases both sides read:
// src/shared/alarm-cases.txt. The Java twin is android/app/src/test/java/.../AlarmCasesTest.java.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hit, type Alarm } from './alarms.ts'
import { entrySeen, pairWinner, scanBox } from './boxAlarm.ts'
import { setLang } from './i18n.ts'
import { linePrice, type Knot } from './lineAlarm.ts'
import { notificationId } from '../mobile/alarmPlan.ts'
import { formatPrice } from '../renderer/src/lib/format.ts'

const none = (v: string) => v === '-'
const num = (v: string) => (none(v) ? undefined : Number(v))
const bars = (v: string) => (none(v) ? [] : v.split(',').map((b) => b.split('/').map(Number)).map(([time, high, low]) => ({ time, high, low })))
const knots = (v: string): Knot[] => (none(v) ? [] : v.split(',').map((k) => k.split(':').map(Number) as Knot))
const out = (v: number | string | null | undefined) => (v === null || v === undefined ? '-' : String(v))
const alarm = (op: string, price: number, from: number, extra: Partial<Alarm> = {}): Alarm => ({
  id: 'a',
  symbol: 'X',
  op: op as Alarm['op'],
  price,
  createdAt: from,
  checkedUntil: from,
  ...extra
})

/** The number of inputs each rule's cases have (as in AlarmCasesTest.java). */
const ARITY: Record<string, number> = { hit: 5, linePrice: 2, hitLine: 4, boxScan: 8, pairWinner: 2, entrySeen: 2, formatPrice: 2, notificationId: 1 }

const rules: Record<string, (a: string[]) => string> = {
  hit: ([op, price, from, state, b]) => out(hit(alarm(op, +price, +from, state === 'triggered' ? { triggeredAt: 1 } : {}), bars(b))?.time),
  linePrice: ([k, t]) => out(linePrice(knots(k), +t)),
  hitLine: ([op, from, k, b]) => out(hit(alarm(op, 0, +from, { line: { key: 'k', drawing: 'd', part: 'p' } }), bars(b), knots(k))?.time),
  boxScan: ([op, from, price, entry, wait, near, entryAt, b]) => {
    const box = { entry: +entry, wait: wait === 'wait', ...(!none(entryAt) && { entryAt: +entryAt }), ...(near === 'near' && { near: true as const }) }
    const r = scanBox(alarm(op, +price, +from, { box }), bars(b))
    return `${out(r.hit?.time)} ${out(r.entryAt)}`
  },
  pairWinner: ([target, stop]) => out(pairWinner(none(target) ? null : { time: +target }, none(stop) ? null : { time: +stop })),
  entrySeen: ([entries, at]) => out(entrySeen(entries.split(',').map(num), +at)),
  formatPrice: ([p, locale]) => {
    setLang(locale === 'de-DE' ? 'de' : 'en')
    try {
      return formatPrice(+p)
    } finally {
      setLang('en')
    }
  },
  notificationId: ([id]) => out(notificationId(id))
}

test('the alarm rules give what the shared cases say (Java checks the same file)', () => {
  const lines = readFileSync(new URL('./alarm-cases.txt', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
  const used = new Set<string>()
  for (const line of lines) {
    const parts = line.split(' => ')
    assert.equal(parts.length, 2, `malformed case: ${line}`)
    const [name, ...args] = parts[0].trim().split(/\s+/)
    const rule = rules[name]
    assert.ok(rule, `no rule for "${name}": ${line}`)
    assert.equal(args.length, ARITY[name], `wrong number of inputs: ${line}`)
    assert.equal(rule(args), parts[1].trim(), line)
    used.add(name)
  }
  assert.deepEqual([...used].sort(), Object.keys(rules).sort(), 'a rule without a case')
  assert.deepEqual(Object.keys(ARITY).sort(), Object.keys(rules).sort(), 'ARITY and rules differ')
})
