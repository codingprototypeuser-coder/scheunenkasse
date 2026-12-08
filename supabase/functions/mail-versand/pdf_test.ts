import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { mailinhalt } from '../../../src/lib/mailinhalt.ts'
import type { AbgeholteMail, Blatt } from '../../../src/lib/mailinhalt.ts'
import * as fixtures from '../../../src/lib/mailinhalt.fixtures.ts'
import {
  APP_URL, DATEN_MONAT_FASSUNGEN, DATEN_MONAT_V5, DATEN_MONAT_V5_ABWEICHUNG, DATEN_MONAT_V5_FAELLE, MAIL_ABRECHNUNG, MAIL_MONAT,
} from '../../../src/lib/mailinhalt.fixtures.ts'
import { formatCent } from '../../../src/lib/money.ts'
import { EINKAUF_TRESOR_TITEL, MONAT_KOPF_EINKAEUFE_V5 } from '../../../src/lib/monatsbericht.ts'
import { anordnen, blattAlsPdf, fuerWinAnsi } from './pdf.ts'
import type { Zeile } from './pdf.ts'

const A4_BREITE = 595.28
const A4_HOEHE = 841.89
const RAND = 50

function blattVon(mail: AbgeholteMail): Blatt {
  const anhang = mailinhalt(mail, APP_URL).anhang
  assert.ok(anhang !== null)
  return anhang.blatt
}

/** Zeilen in Leserichtung: Seite, dann von oben nach unten, dann von links. */
function leserichtung(zeilen: Zeile[]): Zeile[] {
  return [...zeilen].sort((a, b) => a.seite - b.seite || b.y - a.y || a.x - b.x)
}

Deno.test('fuerWinAnsi ersetzt, was Helvetica nicht kodiert', () => {
  assert.equal(fuerWinAnsi('Łukasz 🍺 „ä€“'), '?ukasz ? „ä€“')
  assert.equal(fuerWinAnsi('1,50 € … · ß Ä Ö Ü'), '1,50 € … · ß Ä Ö Ü')
  assert.equal(fuerWinAnsi(''), '')
})

Deno.test('blattAlsPdf bricht 120 Tabellenzeilen auf mehrere Seiten um', async () => {
  const blatt: Blatt = {
    titel: 'Probe',
    unterzeilen: [],
    abschnitte: [{
      ueberschrift: 'Tabelle',
      teile: [{
        art: 'tabelle',
        kopf: ['Zeit', 'Was', 'Betrag'],
        zeilen: Array.from({ length: 120 }, (_, i) => [`Zeile ${String(i)}`, 'Entnahme', '1,00 €']),
      }],
    }],
  }
  const doc = await PDFDocument.load(await blattAlsPdf(blatt))
  assert.ok(doc.getPageCount() > 1, `Seiten: ${String(doc.getPageCount())}`)

  // Der Kopf steht auf jeder Seite der Tabelle wieder oben.
  const zeilen = anordnen(blatt)
  const seiten = new Set(zeilen.map((z) => z.seite))
  assert.equal(seiten.size, doc.getPageCount())
  for (const s of seiten) {
    if (s === 0) continue
    const oben = leserichtung(zeilen.filter((z) => z.seite === s)).slice(0, 3)
    assert.deepEqual(oben.map((z) => [z.text, z.fett]), [['Zeit', true], ['Was', true], ['Betrag', true]])
  }
  // Keine Zeile geht verloren.
  for (let i = 0; i < 120; i++) assert.ok(zeilen.some((z) => z.text === `Zeile ${String(i)}`), `Zeile ${String(i)}`)
})

Deno.test('ein Blatt mit jedem Zeichen aus allen Fixtures laedt ohne Ausnahme', async () => {
  const blaetter = [
    blattVon(MAIL_ABRECHNUNG),
    blattVon(MAIL_MONAT),
    ...[...DATEN_MONAT_FASSUNGEN, ...DATEN_MONAT_V5_FAELLE].map((daten) => blattVon({ ...MAIL_MONAT, daten })),
  ]
  const zeichen = [...new Set([...JSON.stringify(fixtures) + JSON.stringify(blaetter)])].join('')
  assert.ok(zeichen.includes('Ł') && zeichen.includes('🍺'))
  const blatt: Blatt = {
    titel: zeichen,
    unterzeilen: [zeichen],
    abschnitte: [{
      ueberschrift: zeichen,
      teile: [
        { art: 'paar', name: zeichen, wert: zeichen },
        { art: 'satz', text: zeichen },
        { art: 'tabelle', kopf: [zeichen, zeichen], zeilen: [[zeichen, zeichen]] },
      ],
    }],
  }
  for (const b of [blatt, ...blaetter]) {
    const doc = await PDFDocument.load(await blattAlsPdf(b))
    assert.ok(doc.getPageCount() >= 1)
  }
})

Deno.test('die Abrechnung setzt Zahlen vor Angaben vor dem Bargeld', () => {
  // „Die Zahlen oben zeigen den korrigierten Stand“ verlangt diese Reihenfolge.
  const blatt = blattVon({ ...MAIL_ABRECHNUNG, daten: { ...MAIL_ABRECHNUNG.daten, abrechnung: { ...MAIL_ABRECHNUNG.daten.abrechnung, korrigiert: true } } })
  const texte = leserichtung(anordnen(blatt)).map((z) => z.text)
  const zahlen = texte.indexOf('Zahlen')
  const angaben = texte.indexOf('Angaben')
  const bargeld = texte.indexOf(blatt.abschnitte[2]!.ueberschrift)
  const korrektur = texte.findIndex((t) => t.startsWith('Die Abrechnung wurde korrigiert.'))
  assert.ok(zahlen >= 0 && angaben >= 0 && bargeld >= 0 && korrektur >= 0, JSON.stringify(texte))
  assert.ok(texte.indexOf(blatt.titel) < zahlen)
  assert.ok(zahlen < texte.indexOf('Erwartet'))
  assert.ok(texte.indexOf('In den Tresor') < angaben)
  assert.ok(angaben < korrektur && korrektur < bargeld)
})

Deno.test('Fassung 5: sieben Einkaufsspalten im Rand, kein Wort aus Kopf oder Zelle zerlegt', () => {
  for (const daten of DATEN_MONAT_V5_FAELLE) {
    const zeilen = anordnen(blattVon({ ...MAIL_MONAT, daten }))
    for (const z of zeilen) {
      assert.ok(z.x >= RAND - 0.01, `links: ${z.text}`)
      assert.ok(z.x + z.breite <= A4_BREITE - RAND + 0.01, `rechts: ${z.text}`)
    }
  }
  const tabelle = blattVon({ ...MAIL_MONAT, daten: DATEN_MONAT_V5 }).abschnitte
    .find((a) => a.ueberschrift === 'Einkäufe')?.teile.find((t) => t.art === 'tabelle')
  assert.ok(tabelle?.art === 'tabelle')
  // Die Tabelle allein: Im ganzen Blatt tragen die Summenpaare dieselben
  // Woerter (fett „Summe Pfand“, normal „unvollständig“) und verdeckten eine
  // zerlegte Zelle.
  const zeilen = anordnen({ titel: '', unterzeilen: [], abschnitte: [{ ueberschrift: 'Einkäufe', teile: [tabelle] }] })
  const fett = zeilen.filter((z) => z.fett && z.text !== 'Einkäufe').map((z) => z.text)
  const normal = zeilen.filter((z) => !z.fett).map((z) => z.text)
  // Gleich breite Spalten (NUTZBREITE / 7): Ein Kopfwort darf umbrechen, aber
  // nie mitten im Wort zerlegt werden.
  for (const wort of MONAT_KOPF_EINKAEUFE_V5.flatMap((k) => k.split(' '))) {
    assert.ok(fett.some((t) => t.split(' ').includes(wort)), `Kopfwort zerlegt: ${wort} in ${JSON.stringify(fett)}`)
  }
  // Ebenso jedes Wort einer Zelle: „nicht eingetragen“, „…, unvollständig“
  // und die Betraege, die das geschuetzte Leerzeichen zu einem Wort macht
  // (auch negativ). Umbrechen duerfen sie nur am Leerzeichen.
  const woerter = tabelle.zeilen.flat().flatMap((zelle) => zelle.split(' '))
  assert.ok(woerter.includes(formatCent(-2100)) && woerter.includes('unvollständig') && woerter.includes('eingetragen'))
  for (const wort of woerter) {
    assert.ok(normal.some((t) => t.split(' ').includes(wort)), `Zellwort zerlegt: ${wort}`)
  }
})

Deno.test('Fassung 5: die Tresorzeile steht direkt unter „Insgesamt in den Tresor“, nicht fett, darunter der Hinweis', () => {
  const faelle = [
    [DATEN_MONAT_V5, 'unbekannt', 'Bei 1 Einkauf fehlt, woher das Geld kam.'],
    [DATEN_MONAT_V5_ABWEICHUNG, formatCent(-2100), null],
  ] as const
  for (const [daten, wert, hinweis] of faelle) {
    const zeilen = leserichtung(anordnen(blattVon({ ...MAIL_MONAT, daten })))
    const i = zeilen.findIndex((z) => z.text === 'Insgesamt in den Tresor')
    assert.ok(i >= 0, JSON.stringify(zeilen.map((z) => z.text)))
    // Name und Betrag des Paars, dann die eigene Zeile.
    assert.equal(zeilen[i + 1]?.text, formatCent(11850))
    assert.equal(zeilen[i + 2]?.text, `${EINKAUF_TRESOR_TITEL}: ${wert}`)
    assert.equal(zeilen[i + 2]?.fett, false)
    assert.equal(zeilen[i + 2]?.x, RAND)
    // Der Hinweis auf eine Teilsumme als eigene, nicht fette Zeile; ohne ihn
    // folgt der naechste Abschnitt.
    if (hinweis === null) {
      assert.equal(zeilen[i + 3]?.text, 'Abrechnungen')
    } else {
      assert.equal(zeilen[i + 3]?.text, hinweis)
      assert.equal(zeilen[i + 3]?.fett, false)
      assert.equal(zeilen[i + 3]?.x, RAND)
    }
  }
})

Deno.test('Fassung 5: die Summen unter der Tabelle heissen „Summe …“, kein Wort zerlegt, jedes Paar in seiner Spalte', () => {
  // Die Masse der Paare aus pdf.ts (NAMENSPALTE, ZELLABSTAND).
  const NAMENSPALTE = 190
  const ZELLABSTAND = 6
  let gesehen = 0
  for (const daten of DATEN_MONAT_V5_FAELLE) {
    const blatt = blattVon({ ...MAIL_MONAT, daten })
    const paare = blatt.abschnitte.find((a) => a.ueberschrift === 'Einkäufe')?.teile
      .flatMap((t) => (t.art === 'paar' ? [t] : [])) ?? []
    const zeilen = anordnen(blatt)
    for (const p of paare) {
      gesehen++
      assert.ok(p.name.startsWith('Summe '), p.name)
      // Name und Wert je in genau einer Zeile: nicht umbrochen, also kein Wort zerlegt.
      const namen = zeilen.filter((z) => z.fett && z.text === p.name)
      assert.equal(namen.length, 1, `${p.name} in ${JSON.stringify(zeilen.map((z) => z.text))}`)
      const name = namen[0]!
      assert.equal(name.x, RAND)
      assert.ok(name.x + name.breite <= RAND + NAMENSPALTE - ZELLABSTAND + 0.01, `Name zu breit: ${p.name}`)
      const werte = zeilen.filter((z) => !z.fett && z.seite === name.seite && z.y === name.y)
      assert.deepEqual(werte.map((z) => [z.text, z.x]), [[p.wert, RAND + NAMENSPALTE]])
      assert.ok(werte[0]!.x + werte[0]!.breite <= A4_BREITE - RAND + 0.01, `Wert zu breit: ${p.wert}`)
    }
  }
  // Zwei Faelle mit Einkauf, je vier Summen.
  assert.equal(gesehen, 8)
})

Deno.test('Namen ausserhalb von WinAnsi werden zu Fragezeichen, nicht zum Abbruch', () => {
  const texte = anordnen(blattVon(MAIL_ABRECHNUNG)).map((z) => z.text)
  assert.ok(texte.includes('?ukasz ?'), JSON.stringify(texte))
  assert.ok(!texte.join('').includes('Ł'))
})

Deno.test('Umbrueche, Tabulatoren, kurze, lange Zeilen und leere Zellen', () => {
  const lang = 'X'.repeat(400)
  const blatt: Blatt = {
    titel: 'Probe',
    unterzeilen: ['Zeile eins\nZeile zwei'],
    abschnitte: [{
      ueberschrift: 'A',
      teile: [
        { art: 'satz', text: `Ein\tSatz\r\nmit Umbruch ${lang}` },
        { art: 'paar', name: 'Name', wert: '' },
        { art: 'tabelle', kopf: ['Eins', 'Zwei', 'Drei'], zeilen: [['nur eine'], ['a', '', 'c', 'zu viel'], [lang, 'b', 'c']] },
      ],
    }],
  }
  const zeilen = anordnen(blatt)
  const texte = zeilen.map((z) => z.text)
  assert.ok(!texte.join('').includes('?'), JSON.stringify(texte))
  assert.ok(texte.includes('Zeile eins') && texte.includes('Zeile zwei'))
  assert.ok(texte.includes('Ein Satz'))
  assert.ok(texte.includes('nur eine'))
  assert.ok(texte.some((t) => t.includes('zu viel')))
  // Nichts ragt ueber den Rand, auch das ueberlange Wort nicht; es wird zerlegt.
  for (const z of zeilen) {
    assert.ok(z.x >= RAND - 0.01, `links: ${z.text}`)
    assert.ok(z.x + z.breite <= A4_BREITE - RAND + 0.01, `rechts: ${z.text}`)
    assert.ok(z.y >= RAND - 0.01 && z.y <= A4_HOEHE - RAND, `y: ${z.text}`)
  }
  const teile = texte.filter((t) => /^X+$/.test(t))
  assert.equal(teile.join('').length, 800)
})
