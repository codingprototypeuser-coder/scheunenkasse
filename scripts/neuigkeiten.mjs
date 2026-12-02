#!/usr/bin/env node
/**
 * Verschiebt beim Release die Saetze aus "unveroeffentlicht" in
 * src/hilfe/neuigkeiten.ts unter die neue Versionsnummer (Spezifikation 3.64).
 *
 *   node scripts/neuigkeiten.mjs veroeffentlichen 1.2.0
 *
 * Aufgerufen von @semantic-release/exec im Schritt prepare (.releaserc.json),
 * vor @semantic-release/git, das die Datei in den Release-Commit nimmt.
 *
 * Drei Zusagen, die scripts/neuigkeiten.test.mjs misst:
 *   - Ohne Saetze bleibt die Datei BYTEGLEICH. Eine Wartungsversion bekommt
 *     keinen leeren Abschnitt, und der Release-Commit beruehrt die Datei nicht.
 *   - Dieselbe Nummer ein zweites Mal (Runbook 1.3: Release-Commit ohne Tag,
 *     der naechste Lauf vergibt die Nummer erneut) legt keinen zweiten
 *     Abschnitt an; die neuen Saetze kommen in den vorhandenen.
 *   - Lesen und Schreiben sind verlustfrei: Schreiben, was gelesen wurde,
 *     ergibt dieselben Bytes. Der Teil ab MARKE ist strenges JSON, alles davor
 *     (Kommentare, Typen) bleibt unangetastet.
 *
 * Das Datum ist der Kalendertag in Berlin, nicht in UTC: Ein Release um 0:30
 * Uhr Sommerzeit gehoert zum neuen Tag (CLAUDE.md, Geld und Zeit).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const DATEI = fileURLToPath(new URL('../src/hilfe/neuigkeiten.ts', import.meta.url))
export const MARKE = 'export const NEUIGKEITEN: Neuigkeiten = '

/** Zerlegt die Datei in Kopf (bis einschliesslich MARKE) und Daten. */
export function lies(text) {
  const stelle = text.indexOf(MARKE)
  if (stelle === -1 || text.indexOf(MARKE, stelle + 1) !== -1) {
    throw new Error(`neuigkeiten.ts: die Zeile "${MARKE.trim()}" muss genau einmal vorkommen`)
  }
  const kopf = text.slice(0, stelle + MARKE.length)
  let daten
  try {
    daten = JSON.parse(text.slice(stelle + MARKE.length))
  } catch (fehler) {
    throw new Error(`neuigkeiten.ts: der Teil nach "${MARKE.trim()}" ist kein strenges JSON (${fehler.message})`)
  }
  return { kopf, daten }
}

export function schreibe(kopf, daten) {
  return `${kopf}${JSON.stringify(daten, null, 2)}\n`
}

/** Der Kalendertag in Berlin, 'JJJJ-MM-TT'. */
export function tagInBerlin(jetzt = new Date()) {
  // sv-SE schreibt ISO-Reihenfolge; die Zeitzone entscheidet den Tag.
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(jetzt)
}

/** Reine Funktion: neue Daten, die alten bleiben unberuehrt. */
export function veroeffentliche(daten, version, datum) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`keine Versionsnummer: ${version}`)
  const neu = daten.unveroeffentlicht
  if (neu.length === 0) return daten
  const vorhanden = daten.versionen.find((eintrag) => eintrag.version === version)
  const versionen = vorhanden
    ? daten.versionen.map((eintrag) =>
        eintrag === vorhanden ? { ...eintrag, punkte: [...eintrag.punkte, ...neu] } : eintrag,
      )
    : [{ version, datum, punkte: [...neu] }, ...daten.versionen]
  return { ...daten, unveroeffentlicht: [], versionen }
}

function hauptprogramm(argumente) {
  const [befehl, version] = argumente
  if (befehl !== 'veroeffentlichen' || !version) {
    console.error('Aufruf: node scripts/neuigkeiten.mjs veroeffentlichen <Version>')
    process.exit(2)
  }
  const text = readFileSync(DATEI, 'utf8')
  const { kopf, daten } = lies(text)
  const nachher = veroeffentliche(daten, version, tagInBerlin())
  if (nachher === daten) {
    console.warn(`Neuigkeiten: keine Saetze fuer ${version}, Datei bleibt unveraendert.`)
    return
  }
  writeFileSync(DATEI, schreibe(kopf, nachher))
  console.warn(`Neuigkeiten: ${daten.unveroeffentlicht.length} Satz/Saetze unter ${version} veroeffentlicht.`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  hauptprogramm(process.argv.slice(2))
}
