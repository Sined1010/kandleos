import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The Linux updater trusts only this key (08.12. audit): a key changed in SECURITY.md alone would stop every update.
test('install.sh checks the release signature with the key SECURITY.md publishes, before it downloads the archive', () => {
  const sh = readFileSync('linux/install.sh', 'utf8')
  const key = /kandleos-release (ssh-ed25519 [A-Za-z0-9+/=]+)/.exec(sh)?.[1]
  assert.ok(key, 'pinned key in install.sh')
  assert.ok(readFileSync('SECURITY.md', 'utf8').includes(key), 'same key in SECURITY.md')
  const verify = sh.indexOf('ssh-keygen -Y verify')
  assert.ok(verify > 0 && verify < sh.indexOf('"$RELEASE/$NAME"'), 'signature checked before the archive is fetched')
})
