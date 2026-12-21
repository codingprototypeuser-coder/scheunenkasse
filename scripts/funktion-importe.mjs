#!/usr/bin/env node
/**
 * Prueft die Importketten der Edge Functions `mail-versand` und
 * `kassenzettel-lesen`.
 *
 * WARUM: Die Funktionen teilen Code mit der App, indem sie Module aus
 * src/lib/ direkt importieren (Messung Task 1, Ergebnis A). Der Deploy
 * buendelt das nur, wenn JEDER relative Import der Kette auf `.ts` endet;
 * ohne Endung scheitert er erst beim Deploy ("Module not found"), und weder
 * Vitest noch tsc sehen es vorher. Und was eine Funktion aus src/ zieht,
 * laeuft in Deno: React, Supabase-Client oder ein Datenmodul aus src/data/
 * haetten dort nichts zu suchen, wuerden aber still mitgezogen.
 *
 * JE FUNKTION EINE EIGENE LISTE (seit Spezifikation 3.41): Jede Funktion
 * darf nur ihre eigenen geteilten Module ziehen und nichts aus dem Ordner
 * einer anderen Funktion. Sonst buendelte kassenzettel-lesen still die
 * Mailtexte oder mail-versand den Auftrag an das Modell, und die
 * Redeploy-Regel aus CLAUDE.md (Merge aendert ein geteiltes Modul, also
 * Funktion vorher neu deployen) traefe die andere nicht.
 *
 * GEMESSEN WIRD ab supabase/functions/<name>/index.ts jeder relative
 * Spezifizierer (import, import type, export ... from, import(), Typimport),
 * gelesen mit dem TypeScript-Parser wie in text-woerter.mjs. Die Testdateien
 * (*_test.ts) und ihre Testdaten zaehlen nicht; index.ts erreicht sie nie.
 *
 * BEFUND, wenn
 *   - ein relativer Spezifizierer nicht auf `.ts` endet,
 *   - eine erreichte Datei fehlt,
 *   - eine erreichte Datei im Ordner einer anderen Funktion liegt,
 *   - eine erreichte Datei ausserhalb von supabase/functions/ nicht in der
 *     Liste der Funktion steht,
 *   - eine erreichte Datei unter src/ einen nicht relativen Spezifizierer
 *     importiert (`react`, `@supabase/...`).
 *
 * Als Skript: Exit 1 bei Befund, 2, wenn die Pruefung nicht moeglich ist.
 */
import fs from 'node:fs'
import path from 'node:path'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

/** Die geteilten Module von mail-versand (Global Constraints, Schichtung). */
export const GETEILT = Object.freeze([
  'src/lib/money.ts',
  'src/lib/datetime.ts',
  'src/lib/anlass.ts',
  'src/lib/artikelname.ts',
  'src/lib/bargeldtext.ts',
  'src/lib/monatsbericht.ts',
  'src/lib/mailinhalt.ts',
  // Nur Testdateien importieren es (Ruling F9); als geteilt gefuehrt, damit es
  // unter denselben Regeln bleibt.
  'src/lib/mailinhalt.fixtures.ts',
])

/** Je Funktion die Module ausserhalb von supabase/functions/, die sie ziehen darf. */
export const FUNKTIONEN = Object.freeze({
  'mail-versand': GETEILT,
  // Der Vertrag (Spezifikation 3.41); er importiert selbst nichts.
  'kassenzettel-lesen': Object.freeze(['src/lib/kassenzettelki.ts']),
})

const FUNKTIONEN_ORDNER = 'supabase/functions/'

/** Der Einstieg einer Funktion. */
export const startVon = (funktion) => `${FUNKTIONEN_ORDNER}${funktion}/index.ts`

/** Der Einstieg von mail-versand; so hiess die Konstante, bevor es zwei Funktionen gab. */
export const START = startVon('mail-versand')

/** Jeder Modulspezifizierer der Quelle, in Reihenfolge des Auftretens. */
export function spezifizierer(inhalt, dateiname) {
  const quelle = ts.createSourceFile(dateiname, inhalt, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const gefunden = []
  const besuche = (knoten) => {
    if ((ts.isImportDeclaration(knoten) || ts.isExportDeclaration(knoten)) &&
        knoten.moduleSpecifier !== undefined && ts.isStringLiteral(knoten.moduleSpecifier)) {
      gefunden.push(knoten.moduleSpecifier.text)
    } else if (ts.isCallExpression(knoten) && knoten.expression.kind === ts.SyntaxKind.ImportKeyword &&
               knoten.arguments.length > 0 && ts.isStringLiteralLike(knoten.arguments[0])) {
      gefunden.push(knoten.arguments[0].text)
    } else if (ts.isImportTypeNode(knoten) && ts.isLiteralTypeNode(knoten.argument) &&
               ts.isStringLiteral(knoten.argument.literal)) {
      gefunden.push(knoten.argument.literal.text)
    }
    ts.forEachChild(knoten, besuche)
  }
  besuche(quelle)
  return gefunden
}

const istRelativ = (s) => s.startsWith('./') || s.startsWith('../')
const relativ = (wurzel, datei) => path.relative(wurzel, datei).split(path.sep).join('/')

/** Die Befunde einer Funktion; `geteilt` ist ihre Liste aus FUNKTIONEN. */
function pruefeFunktion(wurzel, funktion, geteilt) {
  const befunde = []
  const gesehen = new Set()
  const eigenerOrdner = `${FUNKTIONEN_ORDNER}${funktion}/`
  const offen = [path.join(wurzel, startVon(funktion))]

  while (offen.length > 0) {
    const datei = offen.shift()
    const name = relativ(wurzel, datei)
    if (gesehen.has(name)) continue
    gesehen.add(name)

    if (!fs.existsSync(datei)) {
      befunde.push(`${name} gibt es nicht.`)
      continue
    }
    if (name.startsWith(FUNKTIONEN_ORDNER)) {
      if (!name.startsWith(eigenerOrdner)) {
        befunde.push(`${name} liegt im Ordner einer anderen Funktion; ${funktion} zieht nur aus ${eigenerOrdner}.`)
      }
    } else if (!geteilt.includes(name)) {
      befunde.push(`${name} liegt außerhalb von supabase/functions/ und ist kein geteiltes Modul von ${funktion}.`)
    }

    for (const s of spezifizierer(fs.readFileSync(datei, 'utf8'), datei)) {
      if (!istRelativ(s)) {
        if (name.startsWith('src/')) {
          befunde.push(`${name} importiert „${s}“; ein geteiltes Modul importiert nur andere geteilte Module.`)
        }
        continue
      }
      if (!s.endsWith('.ts')) {
        befunde.push(`${name} importiert „${s}“ ohne Endung .ts; der Deploy findet das Modul so nicht.`)
        continue
      }
      offen.push(path.resolve(path.dirname(datei), s))
    }
  }
  return befunde
}

/**
 * Folgt den Ketten der genannten Funktionen (Vorgabe: alle aus FUNKTIONEN)
 * unter `wurzel` und liefert die Befunde als Saetze. Leer heisst: Jede Kette
 * ist deploybar und zieht nur ihre eigenen geteilten Module.
 */
export function pruefeImporte(wurzel, funktionen = Object.keys(FUNKTIONEN)) {
  const befunde = []
  for (const funktion of funktionen) {
    if (!Object.hasOwn(FUNKTIONEN, funktion)) {
      befunde.push(`Unbekannte Funktion „${funktion}“.`)
      continue
    }
    befunde.push(...pruefeFunktion(wurzel, funktion, FUNKTIONEN[funktion]))
  }
  return befunde
}

function istHauptmodul() {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch (fehler) {
    console.warn(`Hauptmodul nicht bestimmbar, Prüfung läuft nicht: ${fehler.message}`)
    return false
  }
}

if (istHauptmodul()) {
  let befunde
  try {
    befunde = pruefeImporte(process.cwd())
  } catch (fehler) {
    console.error(`Import-Prüfung nicht möglich: ${fehler.message}`)
    process.exit(2)
  }
  if (befunde.length > 0) {
    for (const b of befunde) console.error(b)
    process.exit(1)
  }
  process.stdout.write(`Die Funktionen ${Object.keys(FUNKTIONEN).join(' und ')} importieren nur ihre geteilten Module, alle mit .ts.\n`)
}
