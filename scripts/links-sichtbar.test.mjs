// Testet scripts/links-sichtbar.mjs mit node:test (wie text-woerter.test.mjs).
//
// Die Probe mit dem Pfeil im onClick ist der Grund fuer den Parser: Ein Muster
// bis zum ersten `>` saehe dort das Tag enden, bevor className kommt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { befundeImQuelltext, pruefePfade } from './links-sichtbar.mjs'

test('meldet einen Link ohne className mit Tag und Zeile', () => {
  const q = 'const a = 1\nconst b = <Link to="/x">Bericht</Link>\n'
  assert.deepEqual(befundeImQuelltext(q, 'a.tsx'), [{ tag: 'Link', zeile: 2 }])
})

test('meldet auch NavLink, a und selbstschliessende Elemente', () => {
  const q = '<>\n<NavLink to="/x">X</NavLink>\n<a href="/y">Y</a>\n<Link to="/z" />\n</>\n'
  assert.deepEqual(
    befundeImQuelltext(q, 'a.tsx').map((b) => b.tag),
    ['NavLink', 'a', 'Link'],
  )
})

test('laesst einen Link mit className durch, auch hinter einem Pfeil im onClick', () => {
  const q = '<Link\n  to="/x"\n  onClick={(e) => { tu(e) }}\n  className="underline"\n>X</Link>\n'
  assert.deepEqual(befundeImQuelltext(q, 'a.tsx'), [])
})

test('laesst einen Link mit Spread durch, dann entscheidet der Aufrufer', () => {
  assert.deepEqual(befundeImQuelltext('<Link {...rest}>X</Link>\n', 'a.tsx'), [])
})

test('beachtet andere Elemente nicht, auch nicht LinkButton oder Knopf', () => {
  const q = '<>\n<Knopf to="/x">X</Knopf>\n<LinkButton>Y</LinkButton>\n<p>Link</p>\n</>\n'
  assert.deepEqual(befundeImQuelltext(q, 'a.tsx'), [])
})

test('misst Dateien unter einem Verzeichnis, ohne Tests, und nennt den Pfad', () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'links-'))
  fs.mkdirSync(path.join(wurzel, 'src'))
  fs.writeFileSync(path.join(wurzel, 'src', 'Liste.tsx'), 'export const L = () => <Link to="/x">X</Link>\n')
  fs.writeFileSync(path.join(wurzel, 'src', 'Liste.dom.test.tsx'), 'const t = <Link to="/x">X</Link>\n')
  assert.deepEqual(pruefePfade(wurzel, ['src']), [{ datei: path.join('src', 'Liste.tsx'), tag: 'Link', zeile: 1 }])
})

test('ein Lauf ueber null Dateien ist kein Gruen', () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'links-leer-'))
  fs.mkdirSync(path.join(wurzel, 'src'))
  assert.throws(() => pruefePfade(wurzel, ['src']), /nichts gemessen/)
})

test('der Bestand in src/ ist sauber', () => {
  const wurzel = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
  assert.deepEqual(pruefePfade(wurzel, ['src']), [])
})
