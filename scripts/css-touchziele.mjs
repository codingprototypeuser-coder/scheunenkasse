#!/usr/bin/env node
/**
 * Prueft am GEBAUTEN CSS, dass die Beruehrungsziele der Kasse ihre 52 px
 * behalten.
 *
 * Wozu, und warum das kein Vitest-Fall ist: Am Tresen tragen die Knoepfe zwei
 * Klassen zugleich — `min-h-touch` (44 px, fest in Knopf.tsx) und das von der
 * Kasse durchgereichte `min-h-touch-kasse` (52 px). Beide sind gleich
 * spezifisch. Welche gewinnt, entscheidet allein die REIHENFOLGE im erzeugten
 * Stylesheet: die spaetere.
 *
 * WIE TAILWIND SORTIERT, gemessen am 08.09.2026 an einem eigens mutierten Build
 * (Kassen-Token auf 2rem gesenkt, Reihenfolge blieb unveraendert):
 * lexikographisch nach KLASSENNAMEN, nicht nach Wert. Im Build stehen
 * `.min-h-0`, `.min-h-24`, `.min-h-full`, `.min-h-touch`, `.min-h-touch-kasse`
 * in dieser Folge — die Werte dazu sind 0, 96 px, 100 %, 44 px, 32 px, also
 * keine Wertordnung. (Eine frueher notierte Wertsortierung war ein Trugschluss:
 * bei den echten Tokens faellt beides zusammen.)
 *
 * Daraus folgen die zwei Haelften dieser Pruefung, und sie decken
 * VERSCHIEDENES ab: Die Reihenfolge schuetzt vor einer UMBENENNUNG auf einen
 * Namen, der vor `touch` einsortiert (`min-h-kasse` etwa) — dann verliert die
 * Kasse jede Erhoehung. Der Wertvergleich schuetzt davor, dass jemand am Token
 * dreht: Die Reihenfolge bliebe dann richtig und die Zusage trotzdem falsch.
 *
 * Vitest kann das nicht abnehmen: jsdom rechnet kein Layout, und alle
 * Testfaelle sagen ausdruecklich, dass sie nur die KLASSE pruefen, nicht die
 * Hoehe. Benennt jemand das Token in etwas um, das vor `touch` einsortiert,
 * fallen saemtliche Kassenknoepfe still auf 44 px zurueck — bei gruener Suite.
 * Genau diese Luecke schliesst dieser Griff, und er braucht dafuer das
 * gebaute CSS, nicht die Quelle.
 *
 * Aufruf:
 *   npm run build && npm run css:touchziele
 *   npm run css:touchziele -- pfad/zu/einer/datei.css
 *
 * Rueckgabewerte: 0 in Ordnung, 1 Befund, 2 Vorbedingung fehlt (nicht gebaut,
 * Datei nicht lesbar). Ein Befund ist NIE ein stiller Durchlauf: Fehlt eine
 * der beiden Regeln, ist die Zusage nicht mehr belegbar und der Griff meldet
 * das, statt gruen zu faerben.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { realpathSync } from 'node:fs'

const VERZEICHNIS = 'dist/assets'

// Die geschweifte Klammer gehoert zur Suche: ohne sie waere `.min-h-touch`
// ein Praefix von `.min-h-touch-kasse` und beide Offsets faenden dieselbe
// Stelle. Mit ihr sind die zwei Regeln eindeutig auseinanderzuhalten.
const REGEL_44 = '.min-h-touch{'
const REGEL_52 = '.min-h-touch-kasse{'
const TOKEN_44 = /--spacing-touch:\s*([0-9.]+)([a-z%]*)/
const TOKEN_52 = /--spacing-touch-kasse:\s*([0-9.]+)([a-z%]*)/

/**
 * Die reine Pruefung. Nimmt den CSS-Text und gibt die Befunde als Saetze
 * zurueck — leer heisst in Ordnung. Getrennt vom Dateisystem, damit die
 * Proben in css-touchziele.test.mjs ohne Build auskommen.
 */
export function pruefe(css) {
  const befunde = []

  const bei44 = css.indexOf(REGEL_44)
  const bei52 = css.indexOf(REGEL_52)

  if (bei44 === -1) {
    befunde.push(`Die Regel ${REGEL_44}…} steht nicht im gebauten CSS — die Reihenfolge ist damit nicht prüfbar.`)
  }
  if (bei52 === -1) {
    befunde.push(`Die Regel ${REGEL_52}…} steht nicht im gebauten CSS — die Kasse bekäme überall nur 44 px.`)
  }
  if (bei44 !== -1 && bei52 !== -1 && bei52 < bei44) {
    befunde.push(
      `Die 52-px-Regel steht VOR der 44-px-Regel (Offset ${bei52} vor ${bei44}). ` +
        'Bei gleicher Spezifität gewinnt die spätere — die Kassenknöpfe fallen damit auf 44 px zurück.',
    )
  }

  const t44 = css.match(TOKEN_44)
  const t52 = css.match(TOKEN_52)

  if (t44 === null) befunde.push('Das Token --spacing-touch fehlt im gebauten CSS.')
  if (t52 === null) befunde.push('Das Token --spacing-touch-kasse fehlt im gebauten CSS.')

  if (t44 !== null && t52 !== null) {
    const [, wert44, einheit44] = t44
    const [, wert52, einheit52] = t52
    if (einheit44 !== einheit52) {
      // Nicht vergleichen, sondern melden: rem gegen px umzurechnen hiesse,
      // die Wurzelschriftgroesse zu raten.
      befunde.push(
        `Die zwei Token tragen verschiedene Einheiten (${wert44}${einheit44} und ${wert52}${einheit52}) — ` +
          'so lässt sich nicht mehr belegen, dass die Kasse das grössere Ziel hat.',
      )
    } else if (Number(wert52) <= Number(wert44)) {
      befunde.push(
        `--spacing-touch-kasse (${wert52}${einheit52}) ist nicht grösser als --spacing-touch (${wert44}${einheit44}). ` +
          'Die Reihenfolge im CSS nützt dann nichts.',
      )
    }
  }

  return befunde
}

/** Sucht das gebaute Stylesheet. Mehrere sind ein Befund, keiner auch. */
export function findeStylesheet(verzeichnis = VERZEICHNIS) {
  if (!existsSync(verzeichnis)) {
    throw new Error(`${verzeichnis} fehlt — bitte zuerst \`npm run build\` fahren.`)
  }
  const treffer = readdirSync(verzeichnis).filter((n) => n.endsWith('.css'))
  if (treffer.length === 0) {
    throw new Error(`In ${verzeichnis} liegt kein .css — bitte zuerst \`npm run build\` fahren.`)
  }
  if (treffer.length > 1) {
    throw new Error(`In ${verzeichnis} liegen mehrere Stylesheets (${treffer.join(', ')}) — welches gilt?`)
  }
  return join(verzeichnis, treffer[0])
}

// Kommandozeilenteil, Wache wie in db-abgleich.mjs: `import.meta.filename` ist
// der aufgeloeste Realpfad, `process.argv[1]` nicht zwingend. Ohne die Wache
// liefe die Pruefung schon beim Import in der Testdatei.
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
    console.error(`Berührungsziele der Kasse — ${befunde.length} Befund(e) in ${pfad}:`)
    for (const satz of befunde) console.error(`  • ${satz}`)
    process.exit(1)
  }

  // stdout statt console.log wie in db-abbild.mjs — die Regel no-console
  // laesst nur warn und error zu, und die Erfolgsmeldung ist keins von beidem.
  process.stdout.write(
    `Berührungsziele der Kasse in Ordnung (${pfad}): die 52-px-Regel steht hinter der 44-px-Regel.\n`,
  )
}
