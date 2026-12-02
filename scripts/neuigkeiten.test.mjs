// Testet scripts/neuigkeiten.mjs mit node:test (`npm run test:tools`).
//
// Der Release-Commit, der src/hilfe/neuigkeiten.ts umschreibt, laeuft durch
// keine CI (ein Push mit GITHUB_TOKEN loest keinen Workflow aus) und geht
// direkt zu Netlify. Was hier nicht faellt, faellt erst live.
//
//   (a) Die echte Datei laesst sich lesen, und Schreiben ergibt dieselben
//       Bytes. Bricht eine Handaenderung das JSON, faellt es im PR.
//   (b) Saetze wandern unter die neue Nummer, die neueste zuerst.
//   (c) Ohne Saetze bleibt alles, wie es ist (dasselbe Objekt, also bytegleich).
//   (d) Dieselbe Nummer zweimal legt keinen zweiten Abschnitt an.
//   (e) Der Tag ist der in Berlin, nicht in UTC.
//   (f) Das Ergebnis eines Release ist wieder eine gueltige Datei, die (a) besteht.
//   (g) Eine Datei ohne Marke oder mit kaputtem JSON nennt den Grund.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DATEI, MARKE, lies, schreibe, tagInBerlin, veroeffentliche } from './neuigkeiten.mjs'

const echt = readFileSync(DATEI, 'utf8')

test('(a) die echte Datei ist verlustfrei lesbar', () => {
  const { kopf, daten } = lies(echt)
  assert.ok(kopf.endsWith(MARKE))
  assert.ok(Array.isArray(daten.unveroeffentlicht))
  assert.ok(Array.isArray(daten.versionen))
  assert.equal(schreibe(kopf, daten), echt)
})

const BEISPIEL = {
  unveroeffentlicht: ['Satz eins.', 'Satz zwei.'],
  versionen: [{ version: '1.1.0', datum: '2026-12-02', punkte: ['Alt.'] }],
}

test('(b) Saetze wandern unter die neue Nummer, die neueste zuerst', () => {
  const nachher = veroeffentliche(BEISPIEL, '1.2.0', '2026-12-03')
  assert.deepEqual(nachher, {
    unveroeffentlicht: [],
    versionen: [
      { version: '1.2.0', datum: '2026-12-03', punkte: ['Satz eins.', 'Satz zwei.'] },
      { version: '1.1.0', datum: '2026-12-02', punkte: ['Alt.'] },
    ],
  })
  assert.deepEqual(BEISPIEL.unveroeffentlicht, ['Satz eins.', 'Satz zwei.'], 'die Eingabe bleibt unberuehrt')
})

test('(c) ohne Saetze bleibt alles, wie es ist', () => {
  const leer = { ...BEISPIEL, unveroeffentlicht: [] }
  assert.equal(veroeffentliche(leer, '1.2.1', '2026-12-03'), leer)
})

test('(d) dieselbe Nummer zweimal legt keinen zweiten Abschnitt an', () => {
  const erst = veroeffentliche(BEISPIEL, '1.2.0', '2026-12-03')
  const nochmal = veroeffentliche({ ...erst, unveroeffentlicht: ['Satz drei.'] }, '1.2.0', '2026-12-04')
  assert.equal(nochmal.versionen.filter((v) => v.version === '1.2.0').length, 1)
  assert.deepEqual(nochmal.versionen[0].punkte, ['Satz eins.', 'Satz zwei.', 'Satz drei.'])
  assert.equal(nochmal.versionen[0].datum, '2026-12-03', 'das erste Datum bleibt')
})

test('(e) der Tag ist der in Berlin', () => {
  // 22:30 UTC am 31.07. ist in Berlin (Sommerzeit) schon der 01.08.
  assert.equal(tagInBerlin(new Date('2026-07-31T22:30:00Z')), '2026-08-01')
  // 23:30 UTC am 31.12. ist in Berlin (Winterzeit) schon der 01.01.
  assert.equal(tagInBerlin(new Date('2026-12-31T23:30:00Z')), '2027-01-01')
  assert.equal(tagInBerlin(new Date('2026-12-02T10:00:00Z')), '2026-12-02')
})

test('(f) das Ergebnis eines Release an der echten Datei ist wieder gueltig', () => {
  const { kopf, daten } = lies(echt)
  const mitSatz = { ...daten, unveroeffentlicht: [...daten.unveroeffentlicht, 'Probe.'] }
  const text = schreibe(kopf, veroeffentliche(mitSatz, '9.9.9', '2026-12-02'))
  const wieder = lies(text)
  assert.equal(schreibe(wieder.kopf, wieder.daten), text)
  assert.equal(wieder.daten.versionen[0].version, '9.9.9')
  assert.deepEqual(wieder.daten.unveroeffentlicht, [])
  assert.ok(text.startsWith(kopf), 'Kommentare und Typen ueber der Marke bleiben')
})

test('(g) Formfehler nennen ihren Grund', () => {
  assert.throws(() => lies('const x = 1\n'), /muss genau einmal vorkommen/)
  assert.throws(() => lies(`${MARKE}{ "a": 1, }\n`), /kein strenges JSON/)
  assert.throws(() => lies(`${MARKE}{}\n${MARKE}{}\n`), /muss genau einmal vorkommen/)
  assert.throws(() => veroeffentliche(BEISPIEL, 'v1.2.0', '2026-12-03'), /keine Versionsnummer/)
})
