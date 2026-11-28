#!/usr/bin/env node
/**
 * Prueft, dass kein ALTES WORT in einem Bildschirmtext steht.
 *
 * Die Etappe "einfache Woerter" ersetzt technische Woerter der Oberflaeche
 * (Abschluss, Artikel, Differenz, Storno, ...) durch einfache. Dieser Griff
 * haelt das Ergebnis fest und ist das Tor jeder spaeteren Aufgabe der Etappe.
 *
 * WARUM DAS NICHT MIT grep GEHT: Dieselben Woerter stehen zu Recht in
 * Bezeichnern, Tabellen- und Spaltennamen, Routen und Kommentaren
 * (`ArtikelZeile`, `.from('kassenabschluss')`, `// Abschluss`). Ein grep
 * faende sie alle und waere nutzlos. Gemessen wird deshalb mit dem
 * TypeScript-Parser, und zwar nur, was jemand am Bildschirm liest:
 * Zeichenketten, Vorlagen, JSX-Text und Attributwerte.
 *
 * WARUM NUR TEXTE MIT GROSSBUCHSTABEN: Ein Bildschirmsatz beginnt gross oder
 * traegt Nomen. Eine Zeichenkette ganz in Kleinbuchstaben ist ein Schluessel,
 * ein Spaltenname oder eine Route ('id, artikel_id') und kein Satz.
 *
 * WORTE, DIE ABSICHTLICH FEHLEN: "Soll", "Ist" und "Zaehlung" sind zu
 * allgemein; ein Muster darauf meldete Falsches, und ein Waechter, der
 * Falsches meldet, wird abgeschaltet. Sie prueft die Durchsicht. Auch
 * "Lieferung" fehlt: Saetze der Datenbank und gespeicherte Hinweissaetze
 * tragen es weiter; gemeldet werden nur "Lieferung erfassen" und seine
 * Verwandten.
 *
 * AUSNAHMEN: Ein Verweis "Früher: ...bis zum Punkt." darf das alte Wort
 * nennen, damit Nutzer das neue Wort wiederfinden; er wird vor der Pruefung
 * entfernt. "Kasten" ist nur als Getraenkekasten erlaubt ("Kasten oder
 * Karton", und im Zaehlsatz "3 volle Kästen zu 24"). Testdateien und
 * database.types.ts werden nicht gemessen.
 *
 * Teilwoerter zaehlen mit (gross-/kleinschreibungsgenau), damit
 * "Monatsabschluss" faellt.
 */
import fs from 'node:fs'
import path from 'node:path'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

/** Die alten Woerter. Das Feld `wort` ist die Bezeichnung fuer Menschen. */
const alt = (muster) => ({ wort: muster, muster: new RegExp(muster) })

export const VERBOTEN = Object.freeze([
  'Abschluss|abschluss|Abschlüss|abschlüss',
  'abschließ|Abschließ',
  'Bargeldvorgang|Bargeldvorgäng',
  'Sollbestand',
  'Differenz',
  'Wechselgeldrest',
  'Gebinde|gebinde',
  'Einstandspreis',
  'Mindestbestand',
  'Zielbestand',
  'Bestellvorschlag',
  'Sonderliste',
  'Auswertung',
  'Stammdaten',
  'Artikel',
  'Kategorie',
  'Wareneingang|Wareneingäng',
  'Standardpreis|Standardliste',
  'Storn|storn',
  'Gegenbon',
  'Rohertrag',
  'Fassung',
  'Verspätet|verspätet',
  'Gegenzeichn|gegenzeichn|gegengezeichnet',
  'Übergabe|übergabe',
  'Kasseneröffnung',
  'Einlage',
  'Entnahme',
  'Anlass',
  'Periode',
  'Laufender Zeitraum',
  'Negativ',
  'Ist-Menge',
  'Kasten(?! oder Karton)',
  '(?<!volle )Kästen(?! oder Kartons)',
  // Die Gueltigkeit ohne Zeitfenster heisst ueberall „Nur beim Einschalten“
  // (ein Wort je Sache, Entscheidung des Projektinhabers 25.11.2026).
  // \s+ statt Leerzeichen: Umbrochener JSX-Text traegt an der Stelle einen
  // Zeilenumbruch mit Einrueckung.
  'Nur\\s+manuell|nur\\s+manuell',
  // Der Weg zum Eintragen heisst „Einkauf erfassen“, „Einkauf speichern“,
  // „Einkauf gespeichert: …“ (Spezifikation 3.20, Entscheidung des
  // Projektinhabers vom 27.11.2026). Das Wort „Lieferung“ selbst bleibt
  // erlaubt (siehe naechster Eintrag); deshalb nur diese drei Wendungen.
  'Lieferung\\s+erfassen|Lieferung\\s+speichern|Lieferung\\s+gespeichert:',
  // Der Lieferant heisst am Bildschirm „Geschaeft“ (Spezifikation 3.25,
  // Nachtrag 2 N2-4, Entscheidung des Projektinhabers 28.11.2026), und mit
  // ihm Lieferdatum, Liefertag, Lieferschein und Lieferzeile. „Lieferung“
  // bleibt erlaubt, weil Saetze der Datenbank und gespeicherte Hinweissaetze
  // es weiter tragen.
  'Lieferant|Lieferdatum|Liefertag|Lieferschein|Lieferzeile',
].map(alt))

const GROSSBUCHSTABE = /[A-ZÄÖÜ]/
const FRUEHER = /Früher: [^.]*\./g

/** Nur diese Endungen werden gelesen; Tests und generierte Typen nie. */
function wirdGemessen(datei) {
  const name = path.basename(datei)
  if (!/\.(ts|tsx)$/.test(name)) return false
  if (/\.test\.(ts|tsx)$/.test(name) || /\.dom\.test\.(ts|tsx)$/.test(name)) return false
  return name !== 'database.types.ts'
}

/**
 * Liefert je Text und altem Wort hoechstens einen Befund, mit der Zeile, in
 * der das Wort steht.
 */
export function befundeImQuelltext(inhalt, dateiname) {
  const quelle = ts.createSourceFile(dateiname, inhalt, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const befunde = []

  const pruefeText = (text, knoten) => {
    if (!GROSSBUCHSTABE.test(text)) return
    // Gleich lang ersetzen, damit die Versaetze der Fundstellen stimmen.
    const bereinigt = text.replace(FRUEHER, (t) => ' '.repeat(t.length))
    // JsxText: getStart ueberspringt fuehrende Leerzeichen und Umbrueche, die
    // `text` aber enthaelt; der Versatz unten zaehlte sie dann doppelt. pos ist
    // bei JsxText der Beginn von `text`.
    const beginn = ts.isJsxText(knoten) ? knoten.pos : knoten.getStart(quelle)
    for (const { muster } of VERBOTEN) {
      const treffer = muster.exec(bereinigt)
      if (!treffer) continue
      const davor = bereinigt.slice(0, treffer.index)
      const versatz = (davor.match(/\n/g) || []).length
      const zeile = quelle.getLineAndCharacterOfPosition(beginn).line + 1 + versatz
      befunde.push({ zeile, wort: treffer[0], text: text.trim().replace(/\s+/g, ' ') })
    }
  }

  const besuche = (knoten) => {
    // Modulpfade sind Dateinamen, keine Bildschirmtexte.
    if (ts.isImportDeclaration(knoten) || ts.isExportDeclaration(knoten)) return
    if (
      ts.isStringLiteral(knoten) ||
      ts.isNoSubstitutionTemplateLiteral(knoten) ||
      ts.isTemplateHead(knoten) ||
      ts.isTemplateMiddle(knoten) ||
      ts.isTemplateTail(knoten) ||
      ts.isJsxText(knoten)
    ) {
      pruefeText(knoten.text, knoten)
    }
    ts.forEachChild(knoten, besuche)
  }
  besuche(quelle)

  return befunde.sort((a, b) => a.zeile - b.zeile)
}

const UEBERSPRINGEN = new Set(['node_modules', '.git', 'dist', 'coverage', '.netlify'])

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
function pruefePfade(wurzel, pfade) {
  const befunde = []
  for (const p of pfade) {
    const start = path.resolve(wurzel, p)
    if (!fs.existsSync(start)) throw new Error(`Pfad nicht gefunden: ${start}`)
    for (const datei of dateien(start)) {
      if (!wirdGemessen(datei)) continue
      for (const b of befundeImQuelltext(fs.readFileSync(datei, 'utf8'), datei)) {
        befunde.push({ datei: path.relative(wurzel, datei), ...b })
      }
    }
  }
  return befunde
}

/** Misst `src/` unter der Wurzel. */
export function pruefe(wurzel) {
  return pruefePfade(wurzel, ['src'])
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const eigene = process.argv.slice(2)
  let befunde
  try {
    befunde = pruefePfade(process.cwd(), eigene.length > 0 ? eigene : ['src'])
  } catch (fehler) {
    console.error(`Wörter-Prüfung nicht möglich: ${fehler.message}`)
    process.exit(2)
  }

  if (befunde.length > 0) {
    for (const b of befunde) console.error(`${b.datei}:${b.zeile}: „${b.wort}“ in »${b.text}«`)
    const dateiZahl = new Set(befunde.map((b) => b.datei)).size
    console.error(`${befunde.length} Befunde in ${dateiZahl} Dateien`)
    process.exit(1)
  }

  process.stdout.write('Keine alten Wörter in Bildschirmtexten.\n')
}
