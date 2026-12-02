// Sichert die Release-Konfiguration (Spezifikation 3.62) mit node:test.
// `npm run test:tools` fuehrt `node --test scripts/*.test.mjs` aus.
//
// Jede Probe haelt eine Entscheidung fest, deren Bruch nicht auffaellt, bis
// es zu spaet ist:
//   (a) Die Release-Nachricht traegt kein [skip ci] und kein [skip netlify].
//       Netlify ueberspraenge den Release-Commit, und die Nummer in der App
//       bliebe dauerhaft eine Version zurueck, ohne dass ein Lauf rot wird.
//   (b) Der Release-Commit nimmt package.json, package-lock.json und
//       CHANGELOG.md mit. Fehlt die Lockdatei, stehen zwei Versionen im Repo.
//   (c) Nur main veroeffentlicht, und Tags heissen v<Version>. Das Basistag
//       v1.0.0 vom 02.12.2026 traegt dieses Format.
//   (d) Das Werkzeug ist exakt gepinnt; ein ^ liesse jede Neuinstallation
//       eine andere semantic-release-Fassung ziehen.
//   (e) Der Workflow hat Schreibrecht nur auf contents und laeuft nur auf
//       main, mit der ganzen Geschichte (fetch-depth: 0).
//   (f) package.json traegt eine gueltige Semver-Version.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const lies = (pfad) => readFileSync(new URL(`../${pfad}`, import.meta.url), 'utf8')
const konfig = JSON.parse(lies('.releaserc.json'))
const plugin = (name) => {
  const eintrag = konfig.plugins.find((p) => (Array.isArray(p) ? p[0] : p) === name)
  assert.ok(eintrag, `Plugin ${name} fehlt in .releaserc.json`)
  return Array.isArray(eintrag) ? (eintrag[1] ?? {}) : {}
}

test('(a) die Release-Nachricht laesst Netlify bauen', () => {
  const { message } = plugin('@semantic-release/git')
  assert.equal(typeof message, 'string', 'message muss gesetzt sein, die Vorgabe traegt [skip ci]')
  assert.doesNotMatch(message, /\[\s*(skip|ci)[\s-]*(ci|skip|netlify)\s*\]/i)
  assert.match(message, /^chore\(release\): \$\{nextRelease\.version\}/)
})

test('(b) der Release-Commit nimmt Paket, Lockdatei und Changelog mit', () => {
  const { assets } = plugin('@semantic-release/git')
  assert.deepEqual([...assets].sort(), ['CHANGELOG.md', 'package-lock.json', 'package.json'])
  assert.equal(plugin('@semantic-release/changelog').changelogFile, 'CHANGELOG.md')
  assert.equal(plugin('@semantic-release/npm').npmPublish, false)
})

test('(c) nur main, Tags im Format v<Version>', () => {
  assert.deepEqual(konfig.branches, ['main'])
  assert.equal(konfig.tagFormat, 'v${version}')
})

test('(d) das Werkzeug ist exakt gepinnt', () => {
  const paket = JSON.parse(lies('.github/release/package.json'))
  const deps = Object.entries(paket.devDependencies)
  assert.ok(deps.length > 0)
  for (const [name, fassung] of deps) {
    assert.match(fassung, /^\d+\.\d+\.\d+$/, `${name} ist nicht exakt gepinnt: ${fassung}`)
  }
  // Die Lockdatei muss zum Paket passen, sonst scheitert npm ci in der Action.
  const sperre = JSON.parse(lies('.github/release/package-lock.json'))
  assert.deepEqual(sperre.packages[''].devDependencies, paket.devDependencies)
})

test('(e) der Workflow schreibt nur contents und nur von main', () => {
  const yml = lies('.github/workflows/release.yml')
  assert.match(yml, /on:\n  push:\n    branches: \[main\]\n/)
  assert.match(yml, /fetch-depth: 0/)
  assert.match(yml, /cancel-in-progress: false/)
  const schreibrechte = [...yml.matchAll(/^\s+([a-z-]+): write\s*$/gm)].map((m) => m[1])
  assert.deepEqual(schreibrechte, ['contents'])
})

test('(f) package.json traegt eine Semver-Version ab 1.0.0', () => {
  const { version } = JSON.parse(lies('package.json'))
  assert.match(version, /^[1-9]\d*\.\d+\.\d+$/)
})
