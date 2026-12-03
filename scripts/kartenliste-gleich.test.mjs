// Waechter fuer die doppelten Kartenregeln in src/index.css.
//
// `.kartenliste` klappt Tabellen unter 48rem in Karten, `.kartenliste-lg`
// tut dasselbe schon unter 64rem (Nutzerverwaltung, Spezifikation 3.23). Der
// zweite Block wiederholt einen Teil des ersten, weil CSS eine Regel nicht
// unter zwei Medienbedingungen zugleich stellen kann. Der Kommentar dort sagt
// „Wer oben eine dieser Regeln aendert, zieht sie hier mit.“; dieser Test
// haelt das fest: Jede Regel des zweiten Blocks muss im ersten Block mit
// demselben Selektor (ohne `-lg`) und denselben Deklarationen stehen.
//
// Gelesen wird die Quelle, nicht das gebaute CSS: Der Vergleich gilt dem,
// was jemand von Hand pflegt.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const QUELLE = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')

/** Der Inhalt des Blocks `@media <bedingung> {`, per Klammerzaehlung. */
function medienblock(css, bedingung) {
  const kopf = `@media ${bedingung} {`
  const anfang = css.indexOf(kopf)
  if (anfang === -1) throw new Error(`Kein Block ${kopf}`)
  let tiefe = 1
  for (let i = anfang + kopf.length; i < css.length; i++) {
    if (css[i] === '{') tiefe++
    else if (css[i] === '}' && --tiefe === 0) return css.slice(anfang + kopf.length, i)
  }
  throw new Error(`Block ${kopf} ist nicht geschlossen`)
}

/**
 * Die Regeln eines Blocks ohne Verschachtelung: je Einzelselektor die
 * Deklarationen als sortierte Liste `eigenschaft: wert`. Kommentare fallen
 * weg, Leerraum wird vereinheitlicht.
 */
function regeln(block) {
  const ohneKommentare = block.replace(/\/\*[\s\S]*?\*\//g, '')
  const karte = new Map()
  for (const [, kopf, rumpf] of ohneKommentare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const deklarationen = rumpf
      .split(';')
      .map((d) => d.replace(/\s+/g, ' ').trim())
      .filter((d) => d !== '')
      .map((d) => d.replace(/\s*:\s*/, ': '))
      .sort()
    for (const selektor of kopf.split(',')) {
      const name = selektor.replace(/\s+/g, ' ').trim()
      karte.set(name, [...(karte.get(name) ?? []), ...deklarationen].sort())
    }
  }
  return karte
}

test('jede Regel von .kartenliste-lg steht gleich in .kartenliste', () => {
  const unten = regeln(medienblock(QUELLE, '(width < 48rem)'))
  const lg = regeln(medienblock(QUELLE, '(width < 64rem)'))

  assert.ok(lg.size >= 8, `Zu wenige Regeln im 64rem-Block gelesen (${lg.size}); misst der Test noch?`)
  for (const [selektor, deklarationen] of lg) {
    assert.match(selektor, /^\.kartenliste-lg\b/, `Fremde Regel im 64rem-Block: ${selektor}`)
    const gegenstueck = selektor.replaceAll('.kartenliste-lg', '.kartenliste')
    assert.ok(unten.has(gegenstueck), `${selektor} hat im 48rem-Block kein Gegenstück ${gegenstueck}`)
    assert.deepEqual(deklarationen, unten.get(gegenstueck), `${selektor} weicht von ${gegenstueck} ab`)
  }
})

test('der Vergleich sieht eine Abweichung und einen fehlenden Selektor', () => {
  const unten = regeln('.kartenliste tr { padding: 0.5rem; margin: 0 }')
  const lgGleich = regeln('.kartenliste-lg tr { margin:0; padding:  0.5rem; }')
  const lgAnders = regeln('.kartenliste-lg tr { padding: 0.75rem; margin: 0 }')

  assert.deepEqual(lgGleich.get('.kartenliste-lg tr'), unten.get('.kartenliste tr'))
  assert.notDeepEqual(lgAnders.get('.kartenliste-lg tr'), unten.get('.kartenliste tr'))
  assert.equal(regeln('.kartenliste-lg th { color: red }').has('.kartenliste-lg th'), true)
  assert.equal(unten.has('.kartenliste th'), false)
})
