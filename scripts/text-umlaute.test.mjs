// Testet scripts/text-umlaute.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt
// `node --test scripts/*.test.mjs` aus.
//
// Der Griff selbst ist eine Zusicherung ueber das ganze Projekt; diese Proben
// sichern den Griff. Ohne sie waere er ein Werkzeug, das nur gruen kann — und
// ein Pruefer, der nie rot wird, belegt nichts (Ruling R160).
//
// DIE WICHTIGEN PROBEN SIND DIE NEGATIVEN. Ein Waechter, der schlicht jeden
// Umlaut meldet, waere trivial und falsch: Bildschirmsaetze MUESSEN Umlaute
// tragen, und sie stehen als Zeichenkette mitten im Code. Gemessen wird
// deshalb nicht "enthaelt die Datei einen Umlaut", sondern "steht er im
// Fliesstext eines Kommentars". Die Proben (b), (c) und (g) sind die
// eigentliche Aussage dieses Griffs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { befundeImText, pruefe } from './text-umlaute.mjs'

const hier = path.dirname(fileURLToPath(import.meta.url))
const griff = path.join(hier, 'text-umlaute.mjs')

// (a) Der Fall, um den es geht.
test('findet einen Umlaut im Fliesstext eines Zeilenkommentars', () => {
  const b = befundeImText('const x = 1 // das waere schön\n', 'ts')
  assert.equal(b.length, 1)
  assert.equal(b[0].zeile, 1)
})

// (b) DIE zentrale Gegenprobe: Ohne sie meldete der Griff jeden Bildschirmsatz
// im Produktivcode — und die tragen Umlaute zu Recht.
test('meldet einen Umlaut in einer Zeichenkette NICHT', () => {
  assert.deepEqual(befundeImText("const s = 'Die Änderung wurde nicht gespeichert'\n", 'ts'), [])
  assert.deepEqual(befundeImText('const s = "Bitte prüfen"\n', 'ts'), [])
})

// (c) Die Ausnahme, die das Haus am 18.09.2026 beschlossen hat: Ein zitierter
// Bildschirmsatz ist Fremdtext, keine Kommentarsprache.
test('meldet einen Umlaut innerhalb eines Zitats im Kommentar NICHT', () => {
  assert.deepEqual(befundeImText('// Vorbild ist der „Zurück"-Knopf daneben\n', 'ts'), [])
  assert.deepEqual(befundeImText('// "grösser" ist schweizerische Schreibung\n', 'ts'), [])
})

// (c1) Ein Zitat endet nicht am Zeilenende. Gefunden beim ersten Lauf ueber
// das echte Projekt: Nutzer.tsx:72 und :351 tragen "Die Änderung wurde nicht
// gespeichert" ueber ZWEI Zeilen, und eine zeilenweise Zitatpruefung meldete
// beide als Fliesstext. Ein Waechter, der Falsches meldet, wird abgeschaltet.
test('erkennt ein Zitat, das ueber zwei Zeilen laeuft', () => {
  assert.deepEqual(befundeImText('/**\n * mit der Ueberschrift "Die Änderung wurde nicht\n * gespeichert" steht daneben\n */\n', 'ts'), [])
  // Auch ueber zwei aufeinanderfolgende Zeilenkommentare hinweg.
  assert.deepEqual(befundeImText('// der Satz „Die Änderung\n// wurde nicht gespeichert" steht dort\n', 'ts'), [])
})

// (c2) Aber das Zitat deckt nur sich selbst — nicht den Rest der Zeile.
test('findet den Umlaut neben einem Zitat trotzdem', () => {
  const b = befundeImText('// Der „Zurueck"-Knopf wird hier geprüft\n', 'ts')
  assert.equal(b.length, 1)
})

// (d) Kommentare stehen nicht nur am Zeilenanfang.
test('findet einen Kommentar hinter Code, mit richtiger Zeilennummer', () => {
  const b = befundeImText('const a = 1\nconst b = 2 // hängt hinten dran\n', 'ts')
  assert.equal(b.length, 1)
  assert.equal(b[0].zeile, 2)
})

// (e) Ein Blockkommentar meldet jede betroffene Zeile einzeln, damit die
// Ausgabe auf die Zeile zeigt, die jemand aendern muss.
test('meldet jede betroffene Zeile eines Blockkommentars einzeln', () => {
  const b = befundeImText('/**\n * erste hätte\n * zweite ohne\n * dritte müsste\n */\n', 'ts')
  assert.deepEqual(b.map((x) => x.zeile), [2, 4])
})

// (f) SQL kennt eigene Kommentare, und auch dort gilt die Zeichenketten-Regel:
// Der Satz einer `raise exception` ist ein Bildschirmsatz.
test('liest SQL-Kommentare und laesst SQL-Zeichenketten in Ruhe', () => {
  assert.equal(befundeImText('-- hier steht schön\n', 'sql').length, 1)
  assert.deepEqual(befundeImText("raise exception 'Bitte prüfen';\n", 'sql'), [])
  // Der Bindestrich-Doppel IN einer Zeichenkette ist kein Kommentaranfang.
  assert.deepEqual(befundeImText("select 'a--b schön';\n", 'sql'), [])
})

// (g) Vorlagen sind Zeichenketten, auch mehrzeilig.
test('meldet einen Umlaut in einem Template-Literal NICHT', () => {
  assert.deepEqual(befundeImText('const s = `Der Betrag ist zu groß`\n', 'ts'), [])
  assert.deepEqual(befundeImText('const s = `\nmehrzeilig mit ä\n`\n', 'ts'), [])
})

// (h) Ein Waechter, der nicht messen kann, ist nicht gruen.
test('pruefe wirft, wenn ein Verzeichnis fehlt', () => {
  assert.throws(() => pruefe(hier, ['gibt-es-nicht']))
})

// (i) Der Kommandozeilenteil: Exit 1 bei Funden, und er nennt sie im Wortlaut.
test('der Griff endet auf 1 und nennt die Fundstelle', () => {
  const fix = path.join(hier, 'fixtures', 'umlaute-befund')
  try {
    execFileSync('node', [griff, fix], { encoding: 'utf8' })
    assert.fail('haette mit Exit 1 enden muessen')
  } catch (fehler) {
    assert.equal(fehler.status, 1)
    assert.match(fehler.stderr, /schmutzig\.ts:\d+/)
    // Die saubere Nachbardatei liefert keinen Befund — sonst faende der Griff
    // ueberall etwas und die Aussage waere wertlos.
    assert.doesNotMatch(fehler.stderr, /sauber\.ts/)
  }
})

// (j) Und er wird gruen, wo nichts ist.
test('der Griff endet auf 0, wo kein Befund liegt', () => {
  const fix = path.join(hier, 'fixtures', 'umlaute-sauber')
  const ausgabe = execFileSync('node', [griff, fix], { encoding: 'utf8' })
  assert.match(ausgabe, /Kein Umlaut/)
})
