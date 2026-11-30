/**
 * Secrets der Edge Function `kassenzettel-lesen` je Projekt lesen und setzen
 * (Spezifikation 3.41, Kassenzettel mit KI lesen).
 *
 * WARUM ES DIESES SKRIPT GIBT: Die Funktion braucht ANTHROPIC_API_KEY; ohne
 * ihn antwortet sie mit `nicht_eingerichtet`, und die App liest lokal.
 * KI_MODELL ist optional (Vorgabe claude-sonnet-5-5, Sparoption
 * claude-haiku-5-5). Ein Secret ist eine Projekteinstellung und reist weder
 * mit `db push` noch mit dem Merge.
 *
 * DER SCHLUESSEL STEHT NIE IN ARGV UND NIE IN DER AUSGABE. Er kommt aus der
 * lokalen Datei ae_localdocs/anthropic-key (von Git ignoriert; der Inhaber
 * legt sie selbst an, etwa mit `pbpaste > ae_localdocs/anthropic-key`),
 * relativ zum Arbeitsverzeichnis wie in db-query.mjs. Kein
 * `supabase secrets set NAME=WERT`: Der Wert stuende in argv, wo ihn jedes
 * `ps` mitliest. Gesetzt wird per fetch an die Management-API (api() aus
 * mail-konfig.mjs, Fehlertexte geheimer Aufrufe zurueckgehalten).
 *
 * GEGENLESEN OHNE WERT (wie mail-konfig.mjs, dort gemessen am 28.11.2026):
 * GET .../secrets liefert je Secret die SHA-256 des Klartexts in Hex.
 * Verglichen wird nur diese mit der Pruefsumme der lokalen Datei; KI_MODELL
 * wird an den Pruefsummen der bekannten Modelle erkannt.
 *
 * KEINE SCHEMA-WACHE wie in mail-konfig.mjs: Dieser Schluessel liegt nie in
 * pg_net oder Vault, nur im Secret der Funktion.
 *
 * Aufruf:
 *   node scripts/ki-konfig.mjs dev                                   # nur lesen
 *   node scripts/ki-konfig.mjs prod --setzen                         # Schluessel setzen, gegenlesen
 *   node scripts/ki-konfig.mjs dev --setzen --modell=claude-haiku-5-5
 *
 * Zurueck zur Vorgabe: --setzen --modell=claude-sonnet-5-5.
 *
 * Rueckgabewerte: 0 vollstaendig, 1 unvollstaendig, 2 unbekanntes Projekt,
 * unbrauchbare Schluesseldatei oder unbrauchbares Modell, 3 Fehler der
 * Management-API.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PROJEKTE, api } from './mail-konfig.mjs'

export const SCHLUESSEL_DATEI = 'ae_localdocs/anthropic-key'

export const MODELL_VORGABE = 'claude-sonnet-5-5'
/**
 * Dieselbe Liste wie KI_MODELLE in src/lib/kassenzettelki.ts (ein Test haelt
 * beide gleich): Nur diese nimmt --modell an, nur diese erkennt das
 * Gegenlesen, und die Funktion verwirft jedes andere.
 */
export const BEKANNTE_MODELLE = Object.freeze(['claude-sonnet-5-5', 'claude-haiku-5-5'])

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

/**
 * null oder der Satz, was am Schluessel nicht stimmt; nie mit dem Wert.
 * Die Funktion trimmt ebenso (umgebung.ts) und nimmt keinen Leerraum in der
 * Mitte.
 */
export function pruefeSchluessel(s) {
  if (typeof s !== 'string' || s === '') return `${SCHLUESSEL_DATEI} ist leer.`
  if (/\s/.test(s)) return `Der Schlüssel in ${SCHLUESSEL_DATEI} enthält Leerraum in der Mitte. Nichts gesetzt.`
  // Nur der Praefix: Das Zeichenmuster danach ist nicht gemessen, und ein
  // zu strenges Muster liesse das erste --setzen an einem echten Schluessel
  // scheitern.
  if (!s.startsWith('sk-ant-') || s.length <= 'sk-ant-'.length) {
    return `Der Inhalt von ${SCHLUESSEL_DATEI} sieht nicht wie ein Anthropic-Schlüssel aus (sk-ant-…). Nichts gesetzt.`
  }
  return null
}

/**
 * Liest die Schluesseldatei: { schluessel, warnung } oder { fehler }.
 * `datei` ist fuer die Tests einspeisbar. Die Warnung nennt nur die Rechte.
 */
export function leseSchluessel(datei = SCHLUESSEL_DATEI) {
  if (!existsSync(datei)) return { fehler: `${datei} fehlt. Der Inhaber legt sie selbst an.` }
  const schluessel = readFileSync(datei, 'utf8').trim()
  const fehler = pruefeSchluessel(schluessel)
  if (fehler !== null) return { fehler }
  const modus = statSync(datei).mode & 0o777
  const warnung = (modus & 0o077) === 0
    ? null
    : `${datei} ist für andere lesbar (Modus ${modus.toString(8)}). Bitte chmod 600.`
  return { schluessel, warnung, fehler: null }
}

/** --modell=NAME aus argv: { modell } (null = nicht angegeben) oder { fehler }. */
export function modellAusArgs(argv) {
  if (argv.includes('--modell')) {
    return { fehler: '--modell braucht die Form --modell=NAME, etwa --modell=claude-haiku-5-5. Nichts gesetzt.' }
  }
  const treffer = argv.filter((a) => a.startsWith('--modell='))
  if (treffer.length === 0) return { modell: null, fehler: null }
  if (treffer.length > 1) return { fehler: '--modell ist mehrfach angegeben.' }
  const modell = treffer[0].slice('--modell='.length).trim()
  if (!BEKANNTE_MODELLE.includes(modell)) {
    return { fehler: `„${modell}“ ist kein bekanntes Modell. Erlaubt: ${BEKANNTE_MODELLE.join(', ')}. Nichts gesetzt.` }
  }
  return { modell, fehler: null }
}

/** Die zu setzenden Secrets. Werte sind Text. */
export function secretsFuer(schluessel, modell) {
  const liste = [{ name: 'ANTHROPIC_API_KEY', value: schluessel }]
  if (modell !== null) liste.push({ name: 'KI_MODELL', value: modell })
  return liste
}

/** Nennt, was gesetzt wird: nur die Namen, beim Modell auch den Namen des Modells (kein Geheimnis). */
export function zeige(liste) {
  console.warn('\nWird gesetzt:')
  for (const s of liste) console.warn(s.name === 'KI_MODELL' ? `  KI_MODELL = ${s.value}` : `  ${s.name}`)
}

/**
 * Vergleicht nur Pruefsummen. `secrets` ist die Antwort von GET .../secrets
 * ({name, value} mit value = SHA-256 in Hex). `erwartet.schluesselDigest` ist
 * die Pruefsumme der lokalen Datei oder null (Datei fehlt: dann nur
 * „gesetzt“/„fehlt“). Vollstaendig heisst: ANTHROPIC_API_KEY gesetzt (und
 * gleich der Datei, wenn es eine gibt) und KI_MODELL entweder ungesetzt oder
 * ein bekanntes Modell (und gleich `erwartet.modell`, wenn eines verlangt war).
 */
export function bewerte(secrets, erwartet) {
  const sd = (name) => secrets.find((s) => s?.name === name)?.value ?? null
  const schluessel = sd('ANTHROPIC_API_KEY')
  const schluesselZustand = schluessel === null
    ? 'fehlt'
    : erwartet.schluesselDigest === null || schluessel === erwartet.schluesselDigest
      ? 'gesetzt'
      : 'weicht ab'

  const modellDigest = sd('KI_MODELL')
  const erkannt = modellDigest === null ? null : (BEKANNTE_MODELLE.find((m) => sha256(m) === modellDigest) ?? null)
  let modellZustand
  if (modellDigest === null) modellZustand = erwartet.modell === null ? `fehlt (Vorgabe ${MODELL_VORGABE})` : 'fehlt'
  else if (erkannt === null) modellZustand = 'unbekannt'
  else modellZustand = erkannt
  const modellOk = erwartet.modell === null
    ? modellDigest === null || erkannt !== null
    : modellDigest === sha256(erwartet.modell)

  return {
    zeilen: [
      { name: 'ANTHROPIC_API_KEY', zustand: schluesselZustand },
      { name: 'KI_MODELL', zustand: modellZustand },
    ],
    vollstaendig: schluesselZustand === 'gesetzt' && modellOk,
  }
}

/**
 * Der Lauf. `optionen.datei` ersetzt die Schluesseldatei (Tests); das Netz
 * geht ueber api() und damit ueber globalThis.fetch.
 */
export async function hauptlauf(argv, optionen = {}) {
  const datei = optionen.datei ?? SCHLUESSEL_DATEI
  const projekt = argv[0]
  const setzen = argv.includes('--setzen')

  if (!Object.hasOwn(PROJEKTE, projekt ?? '')) {
    console.error(`Unbekanntes Projekt „${projekt ?? ''}“. Erlaubt: ${Object.keys(PROJEKTE).join(', ')}.`)
    return 2
  }
  const ref = PROJEKTE[projekt]
  const m = modellAusArgs(argv)
  if (m.fehler !== null) {
    console.error(m.fehler)
    return 2
  }
  if (m.modell !== null && !setzen) {
    console.error('--modell wirkt nur zusammen mit --setzen.')
    return 2
  }

  // Ohne --setzen ist die Datei optional: Fehlt sie, wird nur gezeigt, ob
  // ein Schluessel gesetzt ist, nicht, ob es dieser ist.
  let schluessel = null
  if (setzen || existsSync(datei)) {
    const gelesen = leseSchluessel(datei)
    if (gelesen.fehler !== null) {
      console.error(gelesen.fehler)
      return 2
    }
    if (gelesen.warnung !== null) console.warn(gelesen.warnung)
    schluessel = gelesen.schluessel
  }

  console.warn(`\n=== ${projekt} (${ref}) ===`)
  try {
    if (setzen) {
      const liste = secretsFuer(schluessel, m.modell)
      zeige(liste)
      await api(ref, 'POST', '/secrets', liste, { geheim: true })
    }

    // Gegenlesen am Zustand des Projekts, nicht an der Quittung des Aufrufs.
    const secrets = await api(ref, 'GET', '/secrets')
    if (!Array.isArray(secrets)) throw new Error('GET /secrets lieferte keine Liste. Der Stand ist nicht prüfbar.')
    const b = bewerte(secrets, { schluesselDigest: schluessel === null ? null : sha256(schluessel), modell: m.modell })

    console.warn('\nStand:')
    for (const z of b.zeilen) console.warn(`  ${z.name.padEnd(18)} ${z.zustand}`)
    if (schluessel === null) console.warn(`\nOhne ${datei} ist nur prüfbar, ob ein Schlüssel gesetzt ist, nicht welcher.`)
    if (!b.vollstaendig) {
      console.error(setzen
        ? '\nGesetzt, aber das Gegenlesen stimmt nicht. Nicht weitermachen.'
        : '\nNicht vollständig. Mit --setzen nachziehen.')
      return 1
    }
    console.warn('\nDie Funktion hat ihren Schlüssel.')
    return 0
  } catch (fehler) {
    // Keine Meldung hier traegt einen Wert: api() haelt Fehlertexte geheimer
    // Aufrufe zurueck, und GET /secrets liefert nur Pruefsummen.
    console.error(`\n${fehler instanceof Error ? fehler.message : String(fehler)}`)
    return 3
  }
}

function istHauptmodul() {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch (fehler) {
    console.warn(`Hauptmodul nicht bestimmbar, das Skript läuft nicht: ${fehler.message}`)
    return false
  }
}

if (istHauptmodul()) process.exit(await hauptlauf(process.argv.slice(2)))
