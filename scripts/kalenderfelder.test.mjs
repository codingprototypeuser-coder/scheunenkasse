// Testet scripts/kalenderfelder.mjs mit node:test (wie links-sichtbar.test.mjs).
//
// Die Probe mit dem Bedingungsausdruck ist der Fall aus Issue #152: Das
// Monatsfeld hiess type={ohneMonatsauswahl ? 'text' : 'month'}.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { befundeImQuelltext, pruefePfade } from './kalenderfelder.mjs'

test('meldet date, datetime-local und month ausserhalb des Bausteins', () => {
  const q = '<>\n<input type="date" />\n<input type="datetime-local" className="w-full" />\n<input type="month" />\n</>\n'
  assert.deepEqual(
    befundeImQuelltext(q, 'src/pages/A.tsx').map((b) => [b.typ, b.zeile]),
    [['date', 2], ['datetime-local', 3], ['month', 4]],
  )
})

test('findet den Typ auch in einem Bedingungsausdruck (Issue #152)', () => {
  const q = "<input type={ohne ? 'text' : 'month'} className=\"w-full\" />\n"
  assert.deepEqual(befundeImQuelltext(q, 'src/pages/A.tsx'), [
    { typ: 'month', zeile: 1, grund: 'gehört in den Baustein Datumsfeld' },
  ])
})

test('laesst den Baustein selbst durch', () => {
  const q = '<input type="month" className="w-full" />\n'
  assert.deepEqual(befundeImQuelltext(q, path.join('src', 'components', 'Datumsfeld.tsx')), [])
})

test('meldet ein Zeitfeld ohne w-full und laesst eines mit durch', () => {
  assert.deepEqual(befundeImQuelltext('<input type="time" className="min-h-touch px-3" />\n', 'a.tsx'), [
    { typ: 'time', zeile: 1, grund: 'braucht w-full' },
  ])
  assert.deepEqual(befundeImQuelltext('<input\n  type="time"\n  className="min-h-touch w-full min-w-0"\n/>\n', 'a.tsx'), [])
  assert.deepEqual(befundeImQuelltext('<input type="time" className={`w-full ${k}`} />\n', 'a.tsx'), [])
})

test('zaehlt max-w-full oder w-fullx nicht als w-full', () => {
  assert.equal(befundeImQuelltext('<input type="time" className="max-w-full" />\n', 'a.tsx').length, 1)
})

test('laesst ein Zeitfeld mit Spread durch, dann entscheidet der Aufrufer', () => {
  assert.deepEqual(befundeImQuelltext('<input type="time" {...rest} />\n', 'a.tsx'), [])
})

test('beachtet andere Typen und andere Elemente nicht', () => {
  const q = '<>\n<input type="text" />\n<Datumsfeld art="month" />\n<input type={art} />\n<span title="date" />\n</>\n'
  assert.deepEqual(befundeImQuelltext(q, 'a.tsx'), [])
})

test('misst Dateien unter einem Verzeichnis, ohne Tests, und nennt den Pfad', () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'kalender-'))
  fs.mkdirSync(path.join(wurzel, 'src'))
  fs.writeFileSync(path.join(wurzel, 'src', 'Seite.tsx'), 'export const S = () => <input type="month" />\n')
  fs.writeFileSync(path.join(wurzel, 'src', 'Seite.dom.test.tsx'), 'const t = <input type="month" />\n')
  assert.deepEqual(pruefePfade(wurzel, ['src']), [
    { datei: path.join('src', 'Seite.tsx'), typ: 'month', zeile: 1, grund: 'gehört in den Baustein Datumsfeld' },
  ])
})

test('ein Lauf ueber null Dateien ist kein Gruen', () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'kalender-leer-'))
  fs.mkdirSync(path.join(wurzel, 'src'))
  assert.throws(() => pruefePfade(wurzel, ['src']), /nichts gemessen/)
})

test('der Bestand in src/ ist sauber', () => {
  const wurzel = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
  assert.deepEqual(pruefePfade(wurzel, ['src']), [])
})
