#!/usr/bin/env node
/**
 * Prueft die Kalenderfelder in src/ (Spezifikation 3.69):
 *
 * 1. Ein `<input>` vom Typ `date`, `datetime-local` oder `month` steht nur in
 *    components/Datumsfeld.tsx. Ueberall sonst laeuft es ueber den Baustein,
 *    der Breite, Ersatzsymbol und Gurt mitbringt.
 * 2. Ein `<input>` vom Typ `time` (bleibt nativ) traegt `w-full` in seinem
 *    `className`.
 *
 * Wozu: Chrome auf Android gibt `month` und `time` ohne eigene Breite feste
 * 160 px, die das Strecken im `flex-col`-Label aufheben. Auf einem Galaxy
 * stand deshalb „November 202“ in der Monatsabrechnung (Issue #152); das Feld
 * war das einzige Kalenderfeld am Baustein vorbei, und das Zeitfeld „Beginn“
 * hatte denselben Fehler. jsdom rechnet keine Breite, also sah kein Test es.
 *
 * Der Typ zaehlt auch, wenn er in einem Ausdruck steht: Das Monatsfeld hiess
 * `type={ohneMonatsauswahl ? 'text' : 'month'}`. Gemeldet wird jede
 * Zeichenkette in diesem Ausdruck, die einen der Typen nennt.
 *
 * Was der Griff NICHT misst: ob `w-full` wirkt (ein spaeteres `w-40` im
 * selben className besteht ihn), einen Typ aus einer Variablen
 * (`type={art}`) und Felder, die per Spread einen Typ bekommen. Ein Spread
 * laesst das Zeitfeld durch, dann entscheidet der Aufrufer. Er schliesst die
 * Luecke, durch die der Fehler kam, nicht jede denkbare.
 *
 * Aufruf:
 *   npm run felder:kalender
 *   npm run felder:kalender -- pfad/zu/datei.tsx
 *
 * Rueckgabewerte: 0 in Ordnung, 1 Befund, 2 Pfad nicht lesbar.
 */

import fs from 'node:fs'
import path from 'node:path'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const BAUSTEIN_TYPEN = new Set(['date', 'datetime-local', 'month'])
const BAUSTEIN = path.join('components', 'Datumsfeld.tsx')
const UEBERSPRINGEN = new Set(['node_modules', 'dist'])

/** Ob eine Datei gemessen wird: TSX ohne Tests. */
function wirdGemessen(datei) {
  return datei.endsWith('.tsx') && !/\.test\.tsx$/.test(datei)
}

/** Alle Zeichenketten im Wert eines JSX-Attributs, auch in Ausdruecken. */
function zeichenketten(wert) {
  if (wert === undefined) return []
  if (ts.isStringLiteral(wert)) return [wert.text]
  const gefunden = []
  const besuche = (k) => {
    if (ts.isStringLiteral(k) || ts.isNoSubstitutionTemplateLiteral(k)) gefunden.push(k.text)
    else if (ts.isTemplateExpression(k)) {
      gefunden.push(k.head.text, ...k.templateSpans.map((s) => s.literal.text))
    }
    ts.forEachChild(k, besuche)
  }
  besuche(wert)
  return gefunden
}

/**
 * Die reine Pruefung. Nimmt den Quelltext und gibt die Befunde zurueck, je
 * Feld Typ, Zeile und Grund; leer heisst in Ordnung.
 */
export function befundeImQuelltext(inhalt, dateiname) {
  const quelle = ts.createSourceFile(dateiname, inhalt, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const istBaustein = dateiname.endsWith(BAUSTEIN)
  const befunde = []

  const besuche = (knoten) => {
    if ((ts.isJsxOpeningElement(knoten) || ts.isJsxSelfClosingElement(knoten)) && knoten.tagName.getText(quelle) === 'input') {
      const attribute = knoten.attributes.properties
      const attribut = (name) => attribute.find((a) => ts.isJsxAttribute(a) && a.name.getText(quelle) === name)
      const typen = zeichenketten(attribut('type')?.initializer)
      const zeile = quelle.getLineAndCharacterOfPosition(knoten.getStart(quelle)).line + 1

      if (!istBaustein) {
        for (const typ of typen.filter((t) => BAUSTEIN_TYPEN.has(t))) {
          befunde.push({ typ, zeile, grund: 'gehört in den Baustein Datumsfeld' })
        }
      }
      if (typen.includes('time')) {
        const mitSpread = attribute.some((a) => ts.isJsxSpreadAttribute(a))
        const klassen = zeichenketten(attribut('className')?.initializer).join(' ')
        if (!mitSpread && !/(^|\s)w-full(\s|$)/.test(klassen)) {
          befunde.push({ typ: 'time', zeile, grund: 'braucht w-full' })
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
    console.error(`Prüfung der Kalenderfelder nicht möglich: ${fehler.message}`)
    process.exit(2)
  }

  if (befunde.length > 0) {
    for (const b of befunde) console.error(`${b.datei}:${b.zeile}: <input type="${b.typ}"> ${b.grund}`)
    console.error(`${befunde.length} Kalenderfelder ohne Breite oder am Baustein vorbei (Spez 3.69)`)
    process.exit(1)
  }

  process.stdout.write('Jedes Kalenderfeld hat seine Breite.\n')
}
