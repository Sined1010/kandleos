import test from 'node:test'
import assert from 'node:assert/strict'
import { setLang } from '../../../shared/i18n.ts'
import { alarmLabel, badgeText } from './alarmBadge.ts'

test('badgeText caps at 9+', () => {
  assert.equal(badgeText(3), '3')
  assert.equal(badgeText(9), '9')
  assert.equal(badgeText(10), '9+')
})

test('alarmLabel names set and triggered alarms in words', () => {
  setLang('de')
  assert.equal(alarmLabel(0, 0), 'Alarme')
  assert.equal(alarmLabel(1, 2), 'Alarme – 1 gestellt · 2 ausgelöst')
  assert.equal(alarmLabel(0, 2), 'Alarme – 2 ausgelöst')
  assert.equal(alarmLabel(3, 0), 'Alarme – 3 gestellt')
})

test('alarmLabel in English', () => {
  setLang('en')
  try {
    assert.equal(alarmLabel(1, 2), 'Alarms – 1 set · 2 triggered')
  } finally {
    setLang('de')
  }
})
