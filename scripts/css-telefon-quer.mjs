#!/usr/bin/env node
/**
 * Prueft am GEBAUTEN CSS, dass die Variante `hoch` (src/index.css) wirklich
 * Regeln erzeugt und dass diese unter Breite UND Hoehe stehen.
 *
 * Die Luecke: Tailwind laesst eine unbekannte Variante STILL weg. Faellt
 * `@custom-variant hoch` aus index.css (Umbenennung, Aufraeumen, ein
 * schiefes Zusammenfuehren), erzeugt `md:hoch:min-h-0` gar keine Regel — kein
 * Fehler beim Bauen, keine Warnung. Alle jsdom-Faelle bleiben gruen, denn sie
 * pruefen nur die Klasse (jsdom rechnet kein Layout). Am Geraet verhielte
 * sich die Kasse dann ueberall wie unter md: main scrollt, und „Kassieren“
 * wandert am Tablet 93–177 px unter die Kante — genau die Regression, die
 * die zweite T2-Messung vom 10.09.2026 gefunden hat.
 *
 * Geprueft werden die vier Klassen, an denen die Variante haengt, je mit
 * den umschliessenden @media: die zwei Paar-Regeln der Kasse
 * (`md:hoch:min-h-0`, `md:hoch:flex`) und die zwei Shell-Regeln
 * (`md:hoch:h-full`, `md:hoch:overflow-y-auto`, seit dem 18.09.2026), alle
 * unter Breite ab 48rem UND Hoehe ab 30rem — auf jedem Telefon scrollt das
 * Dokument, der feste Rahmen gilt nur ab Tablet-Breite und -Hoehe. Die
 * Schwellen stehen damit doppelt — in index.css und hier —, und das ist
 * Absicht: Wer die eine dreht, muss die andere mitziehen und liest dabei
 * die Begruendung.
 *
 * Aufruf:
 *   npm run build && npm run css:telefon-quer
 *   npm run css:telefon-quer -- pfad/zu/einer/datei.css
 *
 * Rueckgabewerte: 0 in Ordnung, 1 Befund, 2 Vorbedingung fehlt (nicht gebaut,
 * Datei nicht lesbar). Ein Befund ist NIE ein stiller Durchlauf.
 */

import { readFileSync, realpathSync } from 'node:fs'
import { findeStylesheet } from './css-touchziele.mjs'

// Die geschweifte Klammer gehoert zur Suche, wie in css-touchziele.mjs: ohne
// sie waere `.md\:hoch\:flex` ein Praefix von `.md\:hoch\:flex-col`.
const REGELN = [
  '.md\\:hoch\\:min-h-0{',
  '.md\\:hoch\\:flex{',
  '.md\\:hoch\\:h-full{',
  '.md\\:hoch\\:overflow-y-auto{',
]
// Das Gegenstueck: die Variante `telefon` traegt die feste Leiste der Kasse
// (Spezifikation 3.94) und muss bei zu wenig Breite ODER zu wenig Hoehe
// greifen. Fehlte sie, stuende „Kassieren“ am Telefon wieder unter dem Bon.
const REGEL_TELEFON = '.telefon\\:fixed{'
// Lightning CSS schreibt die Breite als `not all and (width>=48rem)`; beide
// Formen sagen dasselbe, denn das Komma trennt zwei ganze Abfragen.
const TELEFON = /^@media (?:\(width\s*<\s*48rem\)|not all and \(width\s*>=\s*48rem\))\s*,\s*\(height\s*<\s*30rem\)$/
const BREITE = /^@media \(width\s*>=\s*48rem\)$/
const HOEHE = /^@media \(height\s*>=\s*30rem\)$/

/**
 * Sammelt die @media-Koepfe aller Bloecke, die die Stelle `index`
 * umschliessen — rueckwaerts ueber die Klammern, ohne CSS zu parsen. Das
 * gebaute Stylesheet ist minifiziert und traegt keine Kommentare; Klammern
 * in Zeichenketten kommen darin nicht vor. Ein `{` bei Tiefe 0 oeffnet einen
 * umschliessenden Block; sein Kopf steht zwischen der vorigen Klammer oder
 * dem vorigen Strichpunkt und ihm.
 */
export function umschliessendeMedien(css, index) {
  const koepfe = []
  let tiefe = 0
  for (let i = index - 1; i >= 0; i--) {
    const zeichen = css[i]
    if (zeichen === '}') {
      tiefe++
    } else if (zeichen === '{') {
      if (tiefe > 0) {
        tiefe--
        continue
      }
      const davor = Math.max(
        css.lastIndexOf('}', i - 1),
        css.lastIndexOf('{', i - 1),
        css.lastIndexOf(';', i - 1),
      )
      const kopf = css.slice(davor + 1, i).trim()
      if (kopf.startsWith('@media')) koepfe.push(kopf)
    }
  }
  return koepfe
}

/**
 * Die reine Pruefung. Nimmt den CSS-Text und gibt die Befunde als Saetze
 * zurueck — leer heisst in Ordnung. Getrennt vom Dateisystem, damit die
 * Proben in css-telefon-quer.test.mjs ohne Build auskommen.
 */
export function pruefe(css) {
  const befunde = []
  for (const regel of REGELN) {
    const klasse = regel.slice(1, -1).replaceAll('\\', '')
    const bei = css.indexOf(regel)
    if (bei === -1) {
      befunde.push(
        `Die Regel ${regel}…} steht nicht im gebauten CSS — die Variante \`hoch\` ist nicht definiert ` +
          `oder die Klasse ${klasse} steht nicht mehr im Code. Tailwind lässt eine unbekannte Variante still weg.`,
      )
      continue
    }
    const medien = umschliessendeMedien(css, bei)
    const gefunden = medien.length === 0 ? 'keine Media Query' : medien.join(' in ')
    if (!medien.some((kopf) => BREITE.test(kopf))) {
      befunde.push(`${klasse} steht nicht unter der Breite ab 48rem (gefunden: ${gefunden}).`)
    }
    if (!medien.some((kopf) => HOEHE.test(kopf))) {
      befunde.push(`${klasse} steht nicht unter der Höhe ab 30rem (gefunden: ${gefunden}).`)
    }
  }
  return befunde
}

/** Dieselbe Pruefung fuer das Gegenstueck: eine Regel, beide Schwellen mit ODER. */
export function pruefeTelefon(css) {
  const bei = css.indexOf(REGEL_TELEFON)
  if (bei === -1) {
    return [
      `Die Regel ${REGEL_TELEFON}…} steht nicht im gebauten CSS — die Variante \`telefon\` ist nicht definiert ` +
        'oder die feste Leiste der Kasse trägt sie nicht mehr. Tailwind lässt eine unbekannte Variante still weg.',
    ]
  }
  const medien = umschliessendeMedien(css, bei)
  if (medien.length === 1 && TELEFON.test(medien[0])) return []
  const gefunden = medien.length === 0 ? 'keine Media Query' : medien.join(' in ')
  return [`telefon:fixed steht nicht unter der Breite unter 48rem oder der Höhe unter 30rem (gefunden: ${gefunden}).`]
}

// Kommandozeilenteil, Wache wie in css-touchziele.mjs: `import.meta.filename`
// ist der aufgeloeste Realpfad, `process.argv[1]` nicht zwingend. Ohne die
// Wache liefe die Pruefung schon beim Import in der Testdatei.
function ermittleHauptmodul() {
  if (process.argv[1] === undefined) return false
  try {
    return import.meta.filename === realpathSync(process.argv[1])
  } catch {
    return false
  }
}

if (ermittleHauptmodul()) {
  let pfad
  try {
    pfad = process.argv[2] ?? findeStylesheet()
  } catch (f) {
    console.error(f.message)
    process.exit(2)
  }

  let css
  try {
    css = readFileSync(pfad, 'utf8')
  } catch (f) {
    console.error(`${pfad} ist nicht lesbar: ${f.message}`)
    process.exit(2)
  }

  const befunde = [...pruefe(css), ...pruefeTelefon(css)]
  if (befunde.length > 0) {
    console.error(`Variante „hoch“ von Kasse und Shell — ${befunde.length} Befund(e) in ${pfad}:`)
    for (const satz of befunde) console.error(`  • ${satz}`)
    process.exit(1)
  }

  // stdout statt console.log wie in css-touchziele.mjs — die Regel no-console
  // laesst nur warn und error zu, und die Erfolgsmeldung ist keins von beidem.
  process.stdout.write(
    `Variante „hoch“ von Kasse und Shell in Ordnung (${pfad}): alle vier Regeln stehen unter Breite ab 48rem und Höhe ab 30rem.\n`,
  )
}
