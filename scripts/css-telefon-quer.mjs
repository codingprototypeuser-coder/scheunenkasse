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
 * Geprueft werden die Klassen, an denen die Variante haengt, je mit den
 * umschliessenden @media: die zwei Paar-Regeln der Kasse (`md:hoch:min-h-0`,
 * `md:hoch:flex`) unter Breite ab 48rem UND Hoehe ab 30rem, und die drei
 * Shell-Regeln (`hoch:h-full`, `hoch:min-h-0`, `hoch:overflow-y-auto`, seit
 * dem 18.09.2026) unter der Hoehe allein — NICHT unter der Breite, sonst
 * verloere das Handy hochkant seinen Rahmen. Die Schwellen stehen damit
 * doppelt — in index.css und hier —, und das ist Absicht: Wer die eine
 * dreht, muss die andere mitziehen und liest dabei die Begruendung.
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
// sie waere `.md\:hoch\:flex` ein Praefix von `.md\:hoch\:flex-col`. Und
// der Punkt am Anfang gehoert ebenso dazu: `.md\:hoch\:min-h-0{` enthaelt
// `hoch\:min-h-0{`, aber nicht `.hoch\:min-h-0{` — nur so trennt die Suche
// die Shell-Regel von der Paar-Regel (Probe h).
const REGELN = ['.md\\:hoch\\:min-h-0{', '.md\\:hoch\\:flex{']
const SHELL_REGELN = ['.hoch\\:h-full{', '.hoch\\:min-h-0{', '.hoch\\:overflow-y-auto{']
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
  const gruppen = [
    { regeln: REGELN, breite: true },
    { regeln: SHELL_REGELN, breite: false },
  ]
  for (const { regeln, breite } of gruppen) {
    for (const regel of regeln) {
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
      const unterBreite = medien.some((kopf) => BREITE.test(kopf))
      if (breite && !unterBreite) {
        befunde.push(`${klasse} steht nicht unter der Breite ab 48rem (gefunden: ${gefunden}).`)
      }
      if (!breite && unterBreite) {
        befunde.push(
          `${klasse} steht auch unter der Breite ab 48rem (gefunden: ${gefunden}) — ` +
            'die Shell-Regel gälte dann nicht am Handy hochkant.',
        )
      }
      if (!medien.some((kopf) => HOEHE.test(kopf))) {
        befunde.push(`${klasse} steht nicht unter der Höhe ab 30rem (gefunden: ${gefunden}).`)
      }
    }
  }
  return befunde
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

  const befunde = pruefe(css)
  if (befunde.length > 0) {
    console.error(`Variante „hoch“ von Kasse und Shell — ${befunde.length} Befund(e) in ${pfad}:`)
    for (const satz of befunde) console.error(`  • ${satz}`)
    process.exit(1)
  }

  // stdout statt console.log wie in css-touchziele.mjs — die Regel no-console
  // laesst nur warn und error zu, und die Erfolgsmeldung ist keins von beidem.
  process.stdout.write(
    `Variante „hoch“ von Kasse und Shell in Ordnung (${pfad}): die Paar-Regeln stehen unter Breite ab 48rem und Höhe ab 30rem, die Shell-Regeln unter der Höhe allein.\n`,
  )
}
