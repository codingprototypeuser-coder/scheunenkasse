#!/usr/bin/env node
/**
 * Prueft die Importkette der Edge Function `mail-versand`.
 *
 * WARUM: Die Funktion teilt Betrag, Zeit und Mailtexte mit der App, indem sie
 * Module aus src/lib/ direkt importiert (Messung Task 1, Ergebnis A). Der
 * Deploy buendelt das nur, wenn JEDER relative Import der Kette auf `.ts`
 * endet; ohne Endung scheitert er erst beim Deploy ("Module not found"),
 * und weder Vitest noch tsc sehen es vorher. Und was die Funktion aus src/
 * zieht, laeuft in Deno: React, Supabase-Client oder ein Datenmodul aus
 * src/data/ haetten dort nichts zu suchen, wuerden aber still mitgezogen.
 *
 * GEMESSEN WIRD ab supabase/functions/mail-versand/index.ts jeder relative
 * Spezifizierer (import, import type, export ... from, import(), Typimport),
 * gelesen mit dem TypeScript-Parser wie in text-woerter.mjs. Die Testdateien
 * (*_test.ts) zaehlen nicht; index.ts erreicht sie nie.
 *
 * BEFUND, wenn
 *   - ein relativer Spezifizierer nicht auf `.ts` endet,
 *   - eine erreichte Datei fehlt,
 *   - eine erreichte Datei ausserhalb von supabase/functions/ nicht in
 *     GETEILT steht,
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

/** Die geteilten Module (Global Constraints, Schichtung). */
export const GETEILT = Object.freeze([
  'src/lib/money.ts',
  'src/lib/datetime.ts',
  'src/lib/anlass.ts',
  'src/lib/artikelname.ts',
  'src/lib/bargeldtext.ts',
  'src/lib/monatsbericht.ts',
  'src/lib/mailinhalt.ts',
  // Nur pdf_test.ts importiert es (Ruling F9); als geteilt gefuehrt, damit es
  // unter denselben Regeln bleibt.
  'src/lib/mailinhalt.fixtures.ts',
])

export const START = 'supabase/functions/mail-versand/index.ts'
const FUNKTIONEN = 'supabase/functions/'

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

/**
 * Folgt der Kette ab START unter `wurzel` und liefert die Befunde als Saetze.
 * Leer heisst: Die Kette ist deploybar und zieht nur geteilte Module.
 */
export function pruefeImporte(wurzel) {
  const befunde = []
  const gesehen = new Set()
  const offen = [path.join(wurzel, START)]

  while (offen.length > 0) {
    const datei = offen.shift()
    const name = relativ(wurzel, datei)
    if (gesehen.has(name)) continue
    gesehen.add(name)

    if (!fs.existsSync(datei)) {
      befunde.push(`${name} gibt es nicht.`)
      continue
    }
    const inFunktionen = name.startsWith(FUNKTIONEN)
    if (!inFunktionen && !GETEILT.includes(name)) {
      befunde.push(`${name} liegt außerhalb von supabase/functions/ und ist kein geteiltes Modul.`)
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
  process.stdout.write('Die Funktion mail-versand importiert nur geteilte Module, alle mit .ts.\n')
}
