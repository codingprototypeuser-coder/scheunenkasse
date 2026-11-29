#!/usr/bin/env node
/**
 * Prueft, dass jeder Link in src/ eine eigene Gestalt hat: Jedes JSX-Element
 * `<Link>`, `<NavLink>` und `<a>` traegt ein `className` (oder reicht Props per
 * Spread weiter, dann entscheidet der Aufrufer).
 *
 * Wozu: Tailwinds Preflight nimmt dem Anker Unterstreichung und Farbe
 * (`color: inherit; text-decoration: inherit`). Ein Link ohne Klasse sieht
 * deshalb aus wie der Text um ihn herum. Am 29.11.2026 fand ein Verwalter den
 * Inventurbericht nicht: Das Datum in der Inventurliste war der einzige Weg
 * dorthin und auf der Karte nicht als Link zu erkennen. Er druckte die leere
 * Zaehlliste und hielt die App fuer kaputt. Gemessen am selben Tag: fuenf
 * solche Links, in der Inventurliste, nach dem Buchen einer Inventur, in der
 * Liste der Monatsabrechnungen und zweimal in den Preislisten.
 *
 * Was der Griff NICHT misst: ob die Klasse den Link sichtbar macht. Ein
 * `className="font-semibold"` besteht ihn, ebenso `className=""` oder
 * `className={undefined}`. Er erkennt Links am woertlichen Tagnamen; ein
 * Alias (`import { Link as L }`) oder ein Member-Tag (`<RR.Link>`) faellt
 * durch. Beides kam am 29.11.2026 in src/ nicht vor. Er schliesst die Luecke,
 * durch die der Fehler kam (gar keine Gestalt), nicht jede denkbare.
 *
 * Gelesen wird mit dem TypeScript-Parser, nicht per Muster: Ein `=>` in einem
 * onClick beendete sonst das oeffnende Tag zu frueh.
 *
 * Aufruf:
 *   npm run links:sichtbar
 *   npm run links:sichtbar -- pfad/zu/datei.tsx
 *
 * Rueckgabewerte: 0 in Ordnung, 1 Befund, 2 Pfad nicht lesbar.
 */

import fs from 'node:fs'
import path from 'node:path'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const TAGS = new Set(['Link', 'NavLink', 'a'])
const UEBERSPRINGEN = new Set(['node_modules', 'dist'])

/** Ob eine Datei gemessen wird: TSX ohne Tests. */
function wirdGemessen(datei) {
  return datei.endsWith('.tsx') && !/\.test\.tsx$/.test(datei)
}

/**
 * Die reine Pruefung. Nimmt den Quelltext und gibt die Befunde zurueck, je
 * Link ohne Gestalt Tag und Zeile; leer heisst in Ordnung.
 */
export function befundeImQuelltext(inhalt, dateiname) {
  const quelle = ts.createSourceFile(dateiname, inhalt, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const befunde = []

  const besuche = (knoten) => {
    if (ts.isJsxOpeningElement(knoten) || ts.isJsxSelfClosingElement(knoten)) {
      const tag = knoten.tagName.getText(quelle)
      if (TAGS.has(tag)) {
        const hatGestalt = knoten.attributes.properties.some(
          (a) => ts.isJsxSpreadAttribute(a) || (ts.isJsxAttribute(a) && a.name.getText(quelle) === 'className'),
        )
        if (!hatGestalt) {
          const { line } = quelle.getLineAndCharacterOfPosition(knoten.getStart(quelle))
          befunde.push({ tag, zeile: line + 1 })
        }
      }
    }
    ts.forEachChild(knoten, besuche)
  }
  besuche(quelle)
  return befunde
}

function* dateien(start) {
  const stat = fs.statSync(start)
  if (stat.isFile()) {
    yield start
    return
  }
  for (const eintrag of fs.readdirSync(start, { withFileTypes: true })) {
    if (eintrag.isDirectory()) {
      if (!UEBERSPRINGEN.has(eintrag.name)) yield* dateien(path.join(start, eintrag.name))
    } else if (eintrag.isFile()) {
      yield path.join(start, eintrag.name)
    }
  }
}

/** Misst die genannten Pfade (Dateien oder Verzeichnisse) relativ zur Wurzel. */
export function pruefePfade(wurzel, pfade) {
  const befunde = []
  let gemessen = 0
  for (const p of pfade) {
    const start = path.resolve(wurzel, p)
    if (!fs.existsSync(start)) throw new Error(`Pfad nicht gefunden: ${start}`)
    for (const datei of dateien(start)) {
      if (!wirdGemessen(datei)) continue
      gemessen += 1
      for (const b of befundeImQuelltext(fs.readFileSync(datei, 'utf8'), datei)) {
        befunde.push({ datei: path.relative(wurzel, datei), ...b })
      }
    }
  }
  // Ein Lauf ueber null Dateien ist kein Gruen: Dann stimmt der Pfad nicht.
  if (gemessen === 0) throw new Error('Keine .tsx-Datei gefunden, nichts gemessen.')
  return befunde
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const eigene = process.argv.slice(2)
  let befunde
  try {
    befunde = pruefePfade(process.cwd(), eigene.length > 0 ? eigene : ['src'])
  } catch (fehler) {
    console.error(`Link-Prüfung nicht möglich: ${fehler.message}`)
    process.exit(2)
  }

  if (befunde.length > 0) {
    for (const b of befunde) console.error(`${b.datei}:${b.zeile}: <${b.tag}> ohne className, sieht aus wie Text`)
    console.error(`${befunde.length} Links ohne Gestalt`)
    process.exit(1)
  }

  process.stdout.write('Jeder Link hat eine Gestalt.\n')
}
