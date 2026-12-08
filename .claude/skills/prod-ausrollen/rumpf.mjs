#!/usr/bin/env node
/**
 * Prueft, welcher Stand einer Edge Function deployt ist (Skill prod-ausrollen;
 * Runbook, Monatsabrechnung mit Pfand, Schritt 1, "Stand pruefen").
 *
 *   node .claude/skills/prod-ausrollen/rumpf.mjs holen <dev|prod> <mail-versand|kassenzettel-lesen> <datei>
 *   node .claude/skills/prod-ausrollen/rumpf.mjs neu <mail-versand|kassenzettel-lesen> <wort> [...] [--ohne <wort>] [...]
 *   node .claude/skills/prod-ausrollen/rumpf.mjs suchen <datei> <wort> [...] [--ohne <wort>] [...]
 *   node .claude/skills/prod-ausrollen/rumpf.mjs vergleichen <datei-a> <datei-b>
 *
 * holen        GET https://api.supabase.com/v1/projects/<ref>/functions/<slug>/body
 *              und die Antwort in <datei> schreiben (in den Scratchpad, nie ins
 *              Repository). Nur lesend. Ohne eigenen Accept-Kopf liefert der
 *              Endpunkt das Buendel als ESZIP (gemessen am 08.12.2026 in dev,
 *              mail-versand Version 18: Kopf "ESZIP2.3", rund 32 MB).
 * neu          die Gegenprobe am Quelltext, VOR dem Holen: Jedes Wort steht im
 *              neuen Stand (HEAD) und nicht im alten (origin/main), jedes Wort
 *              hinter --ohne umgekehrt. Gesucht wird per git grep in den
 *              Modulen, die die Funktion buendelt (FUNKTIONEN aus
 *              scripts/funktion-importe.mjs, ohne Testdaten), und in den
 *              .ts-Dateien ihres Ordners (ohne Tests und testdaten.ts). Erst
 *              damit belegt ein Treffer im Rumpf den neuen Stand: Ein Wort, das
 *              schon der alte Stand trug, faende suchen auch im alten Buendel.
 * suchen       zaehlt jedes Wort per Bytesuche. Mindestens ein Wort ohne
 *              --ohne ist Pflicht: Nur --ohne ergaebe auf jedem fremden Buendel
 *              ok. Jedes Wort muss mindestens einmal vorkommen, jedes Wort
 *              hinter --ohne gar nicht (ein Wort, das nur der alte Stand
 *              kennt). grep -c auf der Binaerdatei gab nichts Verwertbares
 *              (Runbook); die Bytesuche zaehlt verlaesslich.
 * vergleichen  zwei geholte Rumpfdateien Byte fuer Byte, etwa dev gegen prod
 *              nach dem Deploy aus demselben Stand (am 08.12.2026 bytegleich).
 *
 * Ganze Dateien aus dem Checkout stehen NICHT woertlich im ESZIP (gemessen am
 * 08.12.2026: keine der Dateien aus src/lib/ und supabase/functions/
 * mail-versand/ fand sich als Ganzes). Das Buendel traegt uebersetzten Code;
 * Bezeichner und Bildschirmsaetze ueberleben, Kommentare nicht. Deshalb
 * Woerter, nicht Dateien.
 *
 * Bei einer Datei ohne ESZIP-Kopf nennen suchen und vergleichen nur die
 * Groesse, nie Bytes daraus: Ein Vertipper auf eine Datei in ae_localdocs gaebe
 * sonst den Anfang eines Geheimnisses aus. Den Kopf nennt nur holen, und dort
 * ist er die Antwort der API.
 *
 * Der Token kommt aus SUPABASE_ACCESS_TOKEN oder ae_localdocs/superbase-token
 * (scripts/db-query.mjs, relativ zum Arbeitsverzeichnis, also aus der Wurzel
 * des Checkouts aufrufen). Er geht nur in den Kopf der Anfrage, nie in die
 * Ausgabe; Fehler nennen nur den HTTP-Status.
 *
 * Letzte Zeile "ok ..." (0) oder "ABBRUCH ..." (1 Befund); 2 Aufruf oder
 * Datei unbrauchbar; 3 Netz oder API.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { token } from '../../../scripts/db-query.mjs'
import { PROJEKTE, istHauptmodul, zeile } from './gemeinsam.mjs'

/** Die Funktionen, deren Rumpf sich holen laesst (CLAUDE.md, die zwei Ausnahmen). */
export const FUNKTIONEN = Object.freeze(['mail-versand', 'kassenzettel-lesen'])

const ESZIP = Buffer.from('ESZIP', 'latin1')

/** Traegt die Datei den ESZIP-Kopf? */
export function istEszip(daten) {
  return daten.length >= ESZIP.length && daten.subarray(0, ESZIP.length).equals(ESZIP)
}

/** Der Kopf als lesbarer Text, hoechstens 8 Zeichen, nur druckbares ASCII. Nur fuer Antworten der API. */
function kopf(daten) {
  return [...daten.subarray(0, 8)].map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('')
}

const kurzHash = (daten) => createHash('sha256').update(daten).digest('hex').slice(0, 16)

/** Zaehlt die nicht ueberlappenden Vorkommen von wort (UTF-8) in daten. */
export function zaehle(daten, wort) {
  const nadel = Buffer.from(wort, 'utf8')
  let n = 0
  let i = daten.indexOf(nadel)
  while (i !== -1) {
    n++
    i = daten.indexOf(nadel, i + nadel.length)
  }
  return n
}

/** Liest eine Rumpfdatei; null und eine ABBRUCH-Zeile, wenn sie fehlt oder kein ESZIP ist. */
function leseRumpf(datei) {
  if (!existsSync(datei)) {
    zeile(`ABBRUCH Die Datei ${datei} fehlt.`)
    return null
  }
  const daten = readFileSync(datei)
  if (!istEszip(daten)) {
    zeile(`ABBRUCH ${datei} ist kein ESZIP (${daten.length} Bytes; Inhalt wird nicht gezeigt).`)
    return null
  }
  return daten
}

async function holen([projekt, funktion, ziel], abrufen) {
  const ref = PROJEKTE[projekt]
  if (ref === undefined || !FUNKTIONEN.includes(funktion) || !ziel) {
    zeile('Aufruf: … holen <dev|prod> <mail-versand|kassenzettel-lesen> <datei>')
    zeile('ABBRUCH falscher Aufruf: Projekt dev oder prod, eine der beiden Funktionen und eine Zieldatei angeben.')
    return 2
  }
  let schluessel
  try {
    schluessel = token()
  } catch (fehler) {
    zeile(`ABBRUCH ${fehler.message}`)
    return 2
  }
  let antwort
  try {
    antwort = await abrufen(`https://api.supabase.com/v1/projects/${ref}/functions/${funktion}/body`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${schluessel}` },
    })
  } catch (fehler) {
    zeile(`ABBRUCH Netzfehler beim Abruf von ${funktion} in ${projekt} (${fehler?.cause?.code ?? fehler?.name ?? 'unbekannt'}).`)
    return 3
  }
  if (!antwort.ok) {
    zeile(`ABBRUCH Die Management-API antwortet für ${funktion} in ${projekt} mit ${antwort.status}.`)
    return 3
  }
  const daten = Buffer.from(await antwort.arrayBuffer())
  if (!istEszip(daten)) {
    zeile(`ABBRUCH Die Antwort ist kein ESZIP (Kopf „${kopf(daten)}“, ${daten.length} Bytes); nichts geschrieben.`)
    return 1
  }
  writeFileSync(ziel, daten)
  zeile(`ok Rumpf von ${funktion} in ${projekt} (${ref}): ${kopf(daten)}, ${daten.length} Bytes, sha256 ${kurzHash(daten)}, in ${ziel}`)
  return 0
}

/** Teilt die Woerter in die gesuchten und die hinter --ohne; gueltig nur mit mindestens einem gesuchten. */
function woerter(rest) {
  const mit = []
  const ohne = []
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--ohne') ohne.push(rest[++i])
    else mit.push(rest[i])
  }
  return { mit, ohne, gueltig: mit.length > 0 && [...mit, ...ohne].every((w) => typeof w === 'string' && w !== '') }
}

/** Steht wort im Stand (git grep, fest, ohne Muster)? null, wenn git scheitert. */
function stehtIm(stand, wort, pfade) {
  const r = spawnSync('git', ['grep', '-q', '-F', '-e', wort, stand, '--', ...pfade], { encoding: 'utf8' })
  if (r.status === 0) return true
  if (r.status === 1) return false
  return null
}

async function neu(args) {
  const [funktion, ...rest] = args
  const { mit, ohne, gueltig } = woerter(rest)
  if (!FUNKTIONEN.includes(funktion) || !gueltig) {
    zeile('Aufruf: … neu <mail-versand|kassenzettel-lesen> <wort> [...] [--ohne <wort>] [...]')
    zeile('ABBRUCH falscher Aufruf: eine der beiden Funktionen und mindestens ein nicht leeres Wort ohne --ohne angeben.')
    return 2
  }
  const { FUNKTIONEN: MODULE } = await import('../../../scripts/funktion-importe.mjs')
  const ordner = `supabase/functions/${funktion}`
  const pfade = [
    ...MODULE[funktion].filter((p) => !p.endsWith('.fixtures.ts')),
    `${ordner}/*.ts`,
    `:(exclude)${ordner}/*_test.ts`,
    `:(exclude)${ordner}/testdaten.ts`,
  ]
  const befunde = []
  for (const [wort, sollAlt, sollNeu] of [...mit.map((w) => [w, false, true]), ...ohne.map((w) => [w, true, false])]) {
    const alt = stehtIm('origin/main', wort, pfade)
    const jetzt = stehtIm('HEAD', wort, pfade)
    if (alt === null || jetzt === null) {
      zeile('ABBRUCH git grep ist gescheitert; ist origin/main bekannt und dies die Wurzel des Checkouts?')
      return 2
    }
    zeile(`  ${wort}: origin/main ${alt ? 'ja' : 'nein'}, HEAD ${jetzt ? 'ja' : 'nein'}${sollAlt ? ' (--ohne)' : ''}`)
    if (alt !== sollAlt) befunde.push(sollAlt ? `altes Wort nicht in origin/main: ${wort}` : `schon in origin/main: ${wort}`)
    if (jetzt !== sollNeu) befunde.push(sollNeu ? `fehlt in HEAD: ${wort}` : `altes Wort noch in HEAD: ${wort}`)
  }
  if (befunde.length > 0) {
    zeile(`ABBRUCH Diese Wörter belegen den Stand nicht (${befunde.join('; ')}). Andere wählen.`)
    return 1
  }
  zeile(`ok ${mit.length} Wort/Wörter nur in HEAD${ohne.length > 0 ? `, ${ohne.length} nur in origin/main` : ''} (${funktion})`)
  return 0
}

function suchen(args) {
  const [datei, ...rest] = args
  const { mit, ohne, gueltig } = woerter(rest)
  if (!datei || !gueltig) {
    zeile('Aufruf: … suchen <datei> <wort> [...] [--ohne <wort>] [...]')
    zeile('ABBRUCH falscher Aufruf: eine Datei und mindestens ein nicht leeres Wort ohne --ohne angeben.')
    return 2
  }
  const daten = leseRumpf(datei)
  if (daten === null) return 2
  const fehlt = []
  const zuviel = []
  for (const w of mit) {
    const n = zaehle(daten, w)
    zeile(`  ${w}: ${n}`)
    if (n === 0) fehlt.push(w)
  }
  for (const w of ohne) {
    const n = zaehle(daten, w)
    zeile(`  ${w}: ${n} (soll 0)`)
    if (n > 0) zuviel.push(w)
  }
  if (fehlt.length + zuviel.length > 0) {
    const teile = []
    if (fehlt.length > 0) teile.push(`fehlt: ${fehlt.join(', ')}`)
    if (zuviel.length > 0) teile.push(`steht noch drin: ${zuviel.join(', ')}`)
    zeile(`ABBRUCH Der Rumpf trägt nicht den erwarteten Stand (${teile.join('; ')}).`)
    return 1
  }
  zeile(`ok ${mit.length} Wort/Wörter gefunden${ohne.length > 0 ? `, ${ohne.length} wie erwartet nicht` : ''} (${daten.length} Bytes, sha256 ${kurzHash(daten)})`)
  return 0
}

function vergleichen(args) {
  if (args.length !== 2) {
    zeile('Aufruf: … vergleichen <datei-a> <datei-b>')
    zeile('ABBRUCH falscher Aufruf: genau zwei Rumpfdateien angeben.')
    return 2
  }
  const a = leseRumpf(args[0])
  if (a === null) return 2
  const b = leseRumpf(args[1])
  if (b === null) return 2
  if (a.equals(b)) {
    zeile(`ok bytegleich: ${a.length} Bytes, sha256 ${kurzHash(a)}`)
    return 0
  }
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  zeile(`ABBRUCH verschieden: ${a.length} gegen ${b.length} Bytes, erste Abweichung bei Byte ${i}.`)
  return 1
}

/** Kommandozeile; liefert den Rueckgabewert. abrufen ersetzt fetch in den Tests. */
export async function hauptlauf(args, { abrufen = globalThis.fetch } = {}) {
  const [befehl, ...rest] = args
  if (befehl === 'holen') return holen(rest, abrufen)
  if (befehl === 'neu') return neu(rest)
  if (befehl === 'suchen') return suchen(rest)
  if (befehl === 'vergleichen') return vergleichen(rest)
  zeile('Aufruf: node .claude/skills/prod-ausrollen/rumpf.mjs holen|neu|suchen|vergleichen …')
  zeile('ABBRUCH unbekannter Befehl.')
  return 2
}

if (istHauptmodul(import.meta.url)) process.exitCode = await hauptlauf(process.argv.slice(2))
