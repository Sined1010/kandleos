import test from 'node:test'
import assert from 'node:assert/strict'
import { checkName, checkRect, holdPicture, takePicture } from './chartImage.ts'

const win = { width: 1000, height: 800 }

test('checkRect: CSS pixels times zoom, rounded, inside the window', () => {
  assert.deepEqual(checkRect({ x: 10.4, y: 20.6, width: 300, height: 200 }, 1, win), { x: 10, y: 21, width: 300, height: 200 })
  // Ctrl+zoom 150 %: the page's CSS pixels are larger on the window.
  assert.deepEqual(checkRect({ x: 100, y: 40, width: 600, height: 400 }, 1.5, win), { x: 150, y: 60, width: 850, height: 600 })
  assert.deepEqual(checkRect({ x: -5, y: 0, width: 50, height: 50 }, 1, win), { x: 0, y: 0, width: 45, height: 50 })
})

test('checkRect: nothing usable is null', () => {
  for (const r of [{ x: 0, y: 0, width: 0, height: 10 }, { x: NaN, y: 0, width: 5, height: 5 }, { x: 2000, y: 0, width: 5, height: 5 }, 'x', null, { x: 0, y: 0, width: '5', height: 5 }])
    assert.equal(checkRect(r, 1, win), null)
  assert.equal(checkRect({ x: 0, y: 0, width: 5, height: 5 }, 0, win), null)
})

test('checkName: only plain png names', () => {
  assert.equal(checkName('KandleOS-_GSPC-1D-2026-12-06.png'), 'KandleOS-_GSPC-1D-2026-12-06.png')
  for (const bad of ['../a.png', 'a.exe', 'a b.png', 'C:\\x.png', '.png', 'x'.repeat(121) + '.png', '', 5]) assert.equal(checkName(bad), null)
})

test('a captured picture is held per window and handed out once', () => {
  holdPicture(1, 'a')
  holdPicture(2, 'b')
  assert.equal(takePicture(1), 'a')
  assert.equal(takePicture(1), undefined)
  assert.equal(takePicture(2), 'b')
})
