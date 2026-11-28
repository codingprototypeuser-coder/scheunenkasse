// Testet scripts/text-woerter.mjs mit node:test (wie text-umlaute.test.mjs).
//
// DIE WICHTIGEN PROBEN SIND DIE NEGATIVEN: Kommentare, Bezeichner und
// Zeichenketten ohne Grossbuchstaben (Tabellen-, Spalten-, Routennamen) tragen
// die alten Woerter zu Recht. Gemessen wird nur, was jemand am Bildschirm liest.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { befundeImQuelltext, pruefe } from './text-woerter.mjs'

const hier = path.dirname(fileURLToPath(import.meta.url))
const griff = path.join(hier, 'text-woerter.mjs')
const fix = (name) => path.join(hier, 'fixtures', 'woerter', name)

test('meldet ein altes Wort im JSX-Text', () => {
  const b = befundeImQuelltext('const a = <p>Kasse abschließen</p>\n', 'a.tsx')
  assert.equal(b.length, 1)
  assert.equal(b[0].wort, 'abschließ')
  assert.equal(b[0].zeile, 1)
})

test('meldet ein altes Wort in einer Zeichenkette und einer Vorlage', () => {
  const b = befundeImQuelltext("const a = 'Der Artikel fehlt.'\nconst b = `${n} Artikel`\n", 'a.ts')
  assert.equal(b.length, 2)
  assert.deepEqual(b.map((x) => x.zeile), [1, 2])
})

test('ignoriert Kommentare und Bezeichner', () => {
  const q = '// Abschluss\nconst ArtikelZeile = 1\ntype Artikel = {}\n'
  assert.deepEqual(befundeImQuelltext(q, 'a.ts'), [])
})

test('ignoriert Zeichenketten ohne Grossbuchstaben', () => {
  const q = "supabase.from('kassenabschluss')\nconst s = 'id, artikel_id'\n"
  assert.deepEqual(befundeImQuelltext(q, 'a.ts'), [])
})

test('erlaubt Kasten nur als Getränkekasten', () => {
  assert.deepEqual(befundeImQuelltext("const a = 'Flaschen je Kasten oder Karton'\nconst b = 'Anzahl Kästen oder Kartons'\n", 'a.ts'), [])
  assert.deepEqual(befundeImQuelltext("const a = 'Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77.'\n", 'a.ts'), [])
  const b = befundeImQuelltext("const a = 'Wechselgeld im Kasten'\n", 'a.ts')
  assert.equal(b.length, 1)
  assert.equal(b[0].wort, 'Kasten')
})

test('nimmt Früher-Verweise aus', () => {
  assert.deepEqual(befundeImQuelltext("const a = 'Früher: Mindestbestand.'\n", 'a.ts'), [])
  const b = befundeImQuelltext("const a = 'Früher: Mindestbestand. Der Mindestbestand fehlt'\n", 'a.ts')
  assert.equal(b.length, 1)
})

test('überspringt Testdateien und database.types.ts', () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'woerter-'))
  try {
    fs.mkdirSync(path.join(wurzel, 'src'))
    for (const n of ['a.test.ts', 'a.dom.test.tsx', 'database.types.ts']) {
      fs.writeFileSync(path.join(wurzel, 'src', n), "export const a = 'Der Artikel fehlt'\n")
    }
    assert.deepEqual(pruefe(wurzel), [])
    fs.writeFileSync(path.join(wurzel, 'src', 'echt.ts'), "export const a = 'Der Artikel fehlt'\n")
    const b = pruefe(wurzel)
    assert.equal(b.length, 1)
    assert.equal(b[0].datei, path.join('src', 'echt.ts'))
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Fixture alt.tsx hat Befunde, neu.tsx keine', () => {
  const lauf = (datei) => {
    try {
      execFileSync('node', [griff, datei], { encoding: 'utf8', stdio: 'pipe' })
      return { code: 0 }
    } catch (e) {
      return { code: e.status, err: e.stderr + e.stdout }
    }
  }
  const alt = lauf(fix('alt.tsx'))
  assert.equal(alt.code, 1)
  assert.match(alt.err, /3 Befunde in 1 Dateien/)
  assert.equal(lauf(fix('neu.tsx')).code, 0)
  assert.equal(lauf(fix('gibt-es-nicht.tsx')).code, 2)
})

test('meldet die Mehrzahl mit Umlaut', () => {
  const b = befundeImQuelltext("const a = 'Aus den Wareneingängen'\nconst b = 'Alle Bargeldvorgänge'\n", 'a.ts')
  assert.deepEqual(b.map((x) => x.wort), ['Wareneingäng', 'Bargeldvorgäng'])
})

test('meldet „Nur manuell“, erlaubt „Nur beim Einschalten“', () => {
  const b = befundeImQuelltext("const a = <span>Nur manuell</span>\nconst b = 'Eine Liste nur manuell einschalten'\n", 'a.tsx')
  assert.deepEqual(b.map((x) => x.wort), ['Nur manuell', 'nur manuell'])
  assert.deepEqual(befundeImQuelltext("const a = <span>Nur beim Einschalten</span>\nconst art = 'manuell'\n", 'a.tsx'), [])
})

test('meldet „Nur manuell“ auch ueber einen Zeilenumbruch im JSX-Text', () => {
  const b = befundeImQuelltext('const a = <p>\n  Eine Liste Nur\n  manuell gilt\n</p>\n', 'a.tsx')
  assert.deepEqual(b.map((x) => [x.zeile, x.wort]), [[2, 'Nur\n  manuell']])
})

test('nennt bei JSX-Text mit fuehrendem Umbruch die Zeile des Wortes', () => {
  const b = befundeImQuelltext('const a = <p>\n  Ein Artikel\n</p>\n', 'a.tsx')
  assert.deepEqual(b.map((x) => x.zeile), [2])
})

test('meldet Lieferant und seine Verwandten, erlaubt Lieferung', () => {
  const b = befundeImQuelltext(
    "const a = 'Bitte einen Lieferanten wählen.'\nconst b = <th>Lieferdatum</th>\nconst c = 'Liefertag'\nconst d = 'laut Lieferschein'\nconst e = 'eine Lieferzeile'\n",
    'a.tsx',
  )
  assert.deepEqual(b.map((x) => [x.zeile, x.wort]), [
    [1, 'Lieferant'],
    [2, 'Lieferdatum'],
    [3, 'Liefertag'],
    [4, 'Lieferschein'],
    [5, 'Lieferzeile'],
  ])
  assert.deepEqual(
    befundeImQuelltext(
      "const a = 'Eine Lieferung kam nachträglich dazu.'\nconst lieferantId = 'l1'\nconst s = 'lieferant(name)'\nconst f = 'Früher: Lieferant.'\n",
      'a.ts',
    ),
    [],
  )
})
