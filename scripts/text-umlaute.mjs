#!/usr/bin/env node
/**
 * Prueft, dass kein Umlaut im FLIESSTEXT eines Codekommentars steht.
 *
 * Die Hausregel (CLAUDE.md) trennt zwei Orte: Alles, was jemand am Bildschirm
 * liest, wird richtiges Deutsch — Beschriftungen, Meldungen, die Saetze der
 * `raise exception`. Umlautfrei bleiben Bezeichner, Dateinamen, SQL und
 * Codekommentare; dort ist der Umlaut eine Kodierungsfrage und keine
 * Sprachfrage. Bis zum 18.09.2026 hat diese Haelfte der Regel niemand
 * gemessen, und der Bestand war entsprechend: 50 Zeilen in 15 Dateien.
 *
 * WARUM DAS NICHT MIT grep GEHT, und das ist der ganze Punkt dieses Griffs:
 * Ein Umlaut im Code ist fast immer RICHTIG. Er steht in Bildschirmsaetzen,
 * und die stehen als Zeichenkette mitten zwischen den Kommentaren, oft in
 * derselben Zeile. `grep '[äöü]'` faende sie alle und waere damit nutzlos.
 * Gemessen wird deshalb nicht die Datei, sondern der Kommentar darin — und
 * innerhalb des Kommentars nicht das Zitat.
 *
 * DAS ZITAT IST AUSGENOMMEN (Entscheidung vom 18.09.2026). Ein Kommentar, der
 * einen Bildschirmsatz zitiert — „Zurück"-Knopf, "Die Änderung wurde nicht
 * gespeichert" —, zitiert Fremdtext. Ihn zu transliterieren machte aus dem
 * Zitat eine Faelschung, und an zwei Stellen ist die Schreibweise selbst der
 * Befund ("grösser" als schweizerische Schreibung, 180_rpc_bargeld.sql). Die
 * Zahl dahinter, am 18.09.2026 gemessen: 13 Zitate gegen 37 Fliesstextstellen.
 *
 * DIE GRENZE, EHRLICH BENANNT: Der Leser hier ist ein Zeichenlaeufer, kein
 * Parser. Er kennt Zeichenketten, Vorlagen und beide Kommentarformen, aber
 * keine regulaeren Ausdruecke: Ein Regex-Literal, das ein einzelnes
 * Anfuehrungszeichen enthaelt (/'/), verschoebe ihm den Zustand. Im Bestand
 * des Hauses kommt das nicht vor, und ein echter Parser waere fuer eine
 * Schreibweisenregel zu viel Werkzeug — aber wer diesen Griff einmal ohne
 * erkennbaren Grund rot sieht, sucht zuerst hier.
 *
 * Dollar-Quoting in SQL ($$ … $$) wird ABSICHTLICH nicht als Zeichenkette
 * behandelt: Dazwischen steht der Rumpf einer Funktion, und dessen Kommentare
 * sind Codekommentare wie jeder andere.
 */
import fs from 'node:fs'
import path from 'node:path'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const UMLAUT = /[äöüÄÖÜß]/

/**
 * Verzeichnisse, die nie gemessen werden.
 *
 * `fixtures` steht hier nicht aus Bequemlichkeit: scripts/fixtures/umlaute-*
 * TRAEGT den Umlaut, den dieser Griff findet — das ist ihr Zweck. Beim Lauf
 * ueber das Projekt waere sie ein dauerhafter, falscher Befund. Die Proben
 * reichen ihr Verzeichnis direkt als Argument; dann ist es das Startverzeichnis
 * und wird gemessen.
 */
const UEBERSPRINGEN = new Set(['node_modules', '.git', 'dist', 'coverage', '.netlify', '.remember', 'fixtures'])

/** Endung → Kommentarform. Markdown fehlt hier mit Absicht: Repository-Prosa
 *  wird richtiges Deutsch, das ist dieselbe Regel von der anderen Seite. */
const ARTEN = new Map([
  ['.ts', 'ts'], ['.tsx', 'ts'], ['.mjs', 'ts'], ['.js', 'ts'], ['.jsx', 'ts'],
  ['.css', 'css'],
  ['.sql', 'sql'],
])

/**
 * Zerlegt den Inhalt und liefert je betroffener ZEILE einen Befund.
 *
 * Eine Zeile je Fund statt eines Funds je Kommentar: Die Ausgabe soll auf die
 * Zeile zeigen, die jemand aendern muss, nicht auf den Anfang eines
 * vierzigzeiligen Blocks.
 */
export function befundeImText(inhalt, art) {
  const stuecke = []          // { zeile, text } je Kommentarzeile
  let i = 0
  let zeile = 1
  const n = inhalt.length

  const merke = (text, beiZeile) => {
    if (text.trim() !== '') stuecke.push({ zeile: beiZeile, text })
  }

  while (i < n) {
    const c = inhalt[i]

    if (c === '\n') {
      zeile += 1
      i += 1
      continue
    }

    // Zeichenketten: der Ort, an dem ein Umlaut hingehoert.
    if (c === '"' || c === "'" || (c === '`' && art !== 'sql')) {
      const ende = c
      i += 1
      while (i < n && inhalt[i] !== ende) {
        if (inhalt[i] === '\\') i += 1
        else if (inhalt[i] === '\n') zeile += 1
        i += 1
      }
      i += 1
      continue
    }

    // -- bis Zeilenende (nur SQL)
    if (art === 'sql' && c === '-' && inhalt[i + 1] === '-') {
      let j = inhalt.indexOf('\n', i)
      if (j < 0) j = n
      merke(inhalt.slice(i, j), zeile)
      i = j
      continue
    }

    // // bis Zeilenende
    if (art !== 'sql' && c === '/' && inhalt[i + 1] === '/') {
      let j = inhalt.indexOf('\n', i)
      if (j < 0) j = n
      merke(inhalt.slice(i, j), zeile)
      i = j
      continue
    }

    // /* … */ — jede Zeile einzeln
    if (c === '/' && inhalt[i + 1] === '*') {
      let j = inhalt.indexOf('*/', i)
      j = j < 0 ? n : j + 2
      const block = inhalt.slice(i, j)
      block.split('\n').forEach((z, versatz) => merke(z, zeile + versatz))
      zeile += (block.match(/\n/g) || []).length
      i = j
      continue
    }

    i += 1
  }

  // ZUSAMMENHAENGENDE KOMMENTARZEILEN SIND EINE EINHEIT. Ein Zitat endet nicht
  // am Zeilenende — Nutzer.tsx:72 traegt "Die Änderung wurde nicht
  // gespeichert" ueber zwei Zeilen, und eine zeilenweise Pruefung meldete
  // beide Haelften als Fliesstext. Gefunden beim ersten Lauf ueber das echte
  // Projekt, an drei von 38 Stellen; ein Waechter, der Falsches meldet, wird
  // abgeschaltet. Eine Leerzeile trennt die Einheiten: Ueber sie hinweg laeuft
  // kein Zitat.
  const befunde = []
  let k = 0
  while (k < stuecke.length) {
    let ende = k + 1
    while (ende < stuecke.length && stuecke[ende].zeile === stuecke[ende - 1].zeile + 1) ende += 1
    const gruppe = stuecke.slice(k, ende)
    const maskiert = ohneZitate(gruppe.map((s) => s.text).join('\n')).split('\n')
    gruppe.forEach((s, versatz) => {
      if (UMLAUT.test(maskiert[versatz])) befunde.push({ zeile: s.zeile, text: s.text.trim() })
    })
    k = ende
  }
  return befunde
}

/**
 * Maskiert Zitate, damit nur der Fliesstext uebrig bleibt. Die Zeilenumbrueche
 * bleiben stehen, weil der Aufrufer danach je Zeile prueft.
 *
 * VIER FORMEN, ZWEI REICHWEITEN. „…" und "…" umschliessen Bildschirmsaetze und
 * duerfen ueber Zeilen laufen; '…' und `…` umschliessen Werte und Code und
 * werden deshalb ZEILENWEISE maskiert. Der Unterschied ist keine Feinheit: Ein
 * einzelnes ' im Fliesstext wuerde sonst bis zum naechsten ' irgendwo weiter
 * unten maskieren und dabei echte Befunde verschlucken — ein Waechter, der
 * still zu wenig findet, ist schlimmer als keiner.
 */
function ohneZitate(text) {
  const leer = (treffer) => treffer.replace(/[^\n]/g, ' ')
  return text
    .split('\n')
    .map((z) => z.replace(/'[^']*'/g, leer).replace(/`[^`]*`/g, leer))
    .join('\n')
    .replace(/„[^“”"]*[“”"]/g, leer)
    .replace(/"[^"]*"/g, leer)
}

/** Laeuft ueber die Verzeichnisse und sammelt die Befunde. */
export function pruefe(wurzel, verzeichnisse) {
  const befunde = []
  let gemessen = 0

  for (const v of verzeichnisse) {
    const start = path.join(wurzel, v)
    if (!fs.existsSync(start)) {
      throw new Error(`Verzeichnis nicht gefunden: ${start}`)
    }
    for (const datei of dateien(start)) {
      const art = ARTEN.get(path.extname(datei))
      if (art === undefined) continue
      gemessen += 1
      for (const b of befundeImText(fs.readFileSync(datei, 'utf8'), art)) {
        befunde.push({ datei: path.relative(wurzel, datei), zeile: b.zeile, text: b.text })
      }
    }
  }

  return { befunde, dateien: gemessen }
}

function* dateien(start) {
  const stat = fs.statSync(start)
  if (stat.isFile()) {
    yield start
    return
  }
  for (const eintrag of fs.readdirSync(start, { withFileTypes: true })) {
    if (eintrag.isDirectory()) {
      if (UEBERSPRINGEN.has(eintrag.name)) continue
      yield* dateien(path.join(start, eintrag.name))
    } else if (eintrag.isFile()) {
      yield path.join(start, eintrag.name)
    }
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  // Ohne Argument die drei Orte des Hauses, mit Argument genau den einen —
  // so messen die Proben eine Fixture, ohne das ganze Projekt zu lesen.
  const eigene = process.argv.slice(2)
  const wurzel = eigene.length > 0 ? path.resolve(eigene[0]) : process.cwd()
  const orte = eigene.length > 0 ? ['.'] : ['src', 'scripts', 'supabase']

  let ergebnis
  try {
    ergebnis = pruefe(wurzel, orte)
  } catch (fehler) {
    console.error(`Umlaut-Prüfung nicht möglich: ${fehler.message}`)
    process.exit(2)
  }

  if (ergebnis.befunde.length > 0) {
    console.error(`Umlaute im Fliesstext von Codekommentaren — ${ergebnis.befunde.length} Fundstelle(n):`)
    for (const b of ergebnis.befunde) console.error(`  • ${b.datei}:${b.zeile}: ${b.text}`)
    console.error('Hausschreibung: ae, oe, ue, ss. Zitierte Bildschirmsätze bleiben, wie sie sind.')
    process.exit(1)
  }

  // stdout statt console.log wie in ts-veraltet.mjs — die Regel no-console
  // laesst nur warn und error zu, und die Erfolgsmeldung ist keins von beidem.
  process.stdout.write(`Kein Umlaut im Fliesstext eines Kommentars (${ergebnis.dateien} Dateien gemessen).\n`)
}
