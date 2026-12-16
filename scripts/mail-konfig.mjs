/**
 * Vault-Eintraege und Secrets der Edge Function `mail-versand` je Projekt
 * lesen und setzen (Spezifikation 3.23, Mails aus der App).
 *
 * WARUM ES DIESES SKRIPT GIBT: Der Versand braucht ZWEI Seiten, die
 * denselben geteilten Schluessel tragen. Vault (mail_versand_schluessel,
 * mail_versand_url) liest private.mail_versand_anstossen beim Anstoss; die
 * Funktion vergleicht den Kopf mit ihrem Secret MAIL_SCHLUESSEL. Weicht
 * eines vom anderen ab, antwortet jede Anfrage mit 401, und keine Zeile
 * verlaesst den Postausgang. Dazu MAIL_UMGEBUNG: Steht dort nicht genau
 * `prod`, verwirft die Funktion in prod jede Mail als „In dev nicht
 * freigegeben“. Beides prueft das Skript an den Pruefsummen, nicht am Wert.
 *
 * Keine Migration: Ein Secret der Funktion ist eine Projekteinstellung und
 * reist mit `db push` nicht mit, und der Schluessel hat in einer Datei des
 * Repositorys nichts verloren. Die Migration bringt nur
 * private.mail_vault_einrichten; der Schluessel ENTSTEHT dort in der
 * Datenbank und steht nie in einem SQL-Text.
 *
 * Kein `supabase secrets set NAME=WERT`: Der Wert stuende in argv, wo ihn
 * jedes `ps` mitliest. Gesetzt wird per fetch an die Management-API.
 *
 * DIE SCHEMA-WACHE (Ruling F15b): Der Schluessel liegt kurz in der
 * Warteschlange von pg_net. Das ist nur hinnehmbar, solange PostgREST die
 * Schemas `net` und `cron` nicht freigibt. Beide Aufrufarten lesen deshalb
 * zuerst die PostgREST-Einstellungen und brechen mit Rueckgabewert 4 ab,
 * sobald eines davon in db_schema steht.
 *
 * GEGENLESEN OHNE WERT (gemessen am 28.11.2026 in dev): GET .../secrets
 * liefert je Secret `value` als SHA-256 des Klartexts in Hex, nicht den
 * Klartext. Vault liefert dieselbe Pruefsumme ueber extensions.digest in
 * der Datenbank. Verglichen werden nur diese, ausgegeben wird je Name
 * „gesetzt“, „fehlt“ oder „weicht ab“.
 *
 * Lokale Eingaben, beide optional, in ae_localdocs/ (von Git ignoriert),
 * gelesen relativ zur Wurzel des Repositorys, nicht zum Arbeitsverzeichnis:
 *   mail-postfach.json         {host, port, benutzer, passwort, absender}
 *   mail-positivliste-dev.txt  eine Adresse je Zeile, nur dev
 *
 * Der Token kommt aus db-query.mjs (Umgebung oder ae_localdocs/superbase-token)
 * und wird NIE ausgegeben.
 *
 * Aufruf:
 *   node scripts/mail-konfig.mjs dev            # nur lesen
 *   node scripts/mail-konfig.mjs prod --setzen  # Wache, setzen, gegenlesen
 *
 * Rueckgabewerte: 0 vollstaendig, 1 unvollstaendig, 2 unbekanntes Projekt
 * oder unbrauchbare Postfach-Datei oder unlesbare Positivliste, 3 Fehler
 * der Management-API,
 * 4 PostgREST gibt `net` oder `cron` frei, oder `db_schema` fehlt oder ist leer.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { token } from './db-query.mjs'

export const PROJEKTE = {
  dev: 'swgzdjwxedstqaednphx',
  prod: 'cvyvclvxoiozyskdlgxg',
}

/**
 * Die Adresse fuer den Link in der Mail. prod: die Live-Site auf dem eigenen
 * Server (Coolify, seit 16.12.2026; https://kasse.opulo.de antwortet 200, ihr
 * App-Chunk traegt die prod-Projektkennung). Die fruehere Netlify-Adresse
 * leitet per 301 hierher um. dev hat keine feste Adresse.
 */
export const APP_URL = {
  dev: null,
  prod: 'https://kasse.opulo.de',
}

/** Die Wurzel des Repositorys; die Dateinamen unten gelten relativ dazu. */
const WURZEL = fileURLToPath(new URL('..', import.meta.url))
const POSTFACH_DATEI = 'ae_localdocs/mail-postfach.json'
const LISTE_DATEI = 'ae_localdocs/mail-positivliste-dev.txt'
const POSTFACH_FELDER = ['host', 'port', 'benutzer', 'passwort', 'absender']
const SMTP_NAMEN = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_BENUTZER', 'SMTP_PASSWORT', 'SMTP_ABSENDER']
const VERBOTENE_SCHEMAS = ['net', 'cron']

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

/** So erzeugt ihn private.mail_vault_einrichten: 32 Zufallsbytes als Hex. */
export function pruefeSchluessel(s) {
  return typeof s === 'string' && /^[0-9a-f]{64}$/.test(s)
    ? null
    : 'Der Schlüssel aus Vault hat nicht die Form 64 Hex-Zeichen. Nichts gesetzt.'
}

/** null oder der Satz, der sagt, was an der Postfach-Datei fehlt. */
export function pruefePostfach(p) {
  if (typeof p !== 'object' || p === null || Array.isArray(p)) {
    return `${POSTFACH_DATEI} enthält kein JSON-Objekt.`
  }
  for (const feld of POSTFACH_FELDER) {
    const wert = p[feld]
    if (wert === undefined || wert === null || String(wert).trim() === '') {
      return `In ${POSTFACH_DATEI} fehlt „${feld}“.`
    }
    if (feld === 'port' ? !['string', 'number'].includes(typeof wert) : typeof wert !== 'string') {
      return `In ${POSTFACH_DATEI} ist „${feld}“ kein Text.`
    }
  }
  const port = String(p.port).trim()
  if (port === '25' || port === '587') {
    return 'Port 25 und 587 sind für Edge Functions gesperrt. Bitte 465 mit SSL eintragen.'
  }
  // Jeder andere Port gilt in anfrage.ts wie ein fehlendes Postfach; das
  // faellt hier auf statt erst an der ersten Mail.
  if (port !== '465') {
    return `Der Port muss 465 sein (SSL). In ${POSTFACH_DATEI} steht „${port}“.`
  }
  return null
}

/** Eine Adresse je Zeile; Leerzeilen und Rand fallen weg, klein geschrieben wie in anfrage.ts. */
export function leseListe(text) {
  return text.split(/\r?\n/).map((z) => z.trim().toLowerCase()).filter((z) => z !== '')
}

/**
 * Die Secrets der Funktion fuer ein Projekt. Wirft, statt einen Wert zu
 * setzen, an dem die Funktion still scheitern wuerde. Werte sind immer Text.
 */
export function secretsFuer(projekt, postfach, positivliste, schluessel, appUrl) {
  if (!Object.hasOwn(PROJEKTE, projekt)) {
    throw new Error(`Unbekanntes Projekt „${projekt}“.`)
  }
  if (typeof schluessel !== 'string' || schluessel === '') {
    throw new Error('Der geteilte Schlüssel fehlt.')
  }
  // Ohne Wert in der Meldung: Ein Zeilenumbruch am Ende waere unsichtbar und
  // machte den Kopf der Anfrage ungleich dem Vault-Wert.
  if (/\s/.test(schluessel)) {
    throw new Error('Der geteilte Schlüssel enthält Leerraum. Nichts gesetzt.')
  }

  const liste = [
    { name: 'MAIL_SCHLUESSEL', value: schluessel },
    { name: 'MAIL_UMGEBUNG', value: projekt },
  ]
  if (projekt === 'dev' && positivliste.length > 0) {
    liste.push({ name: 'MAIL_POSITIVLISTE', value: positivliste.join(',') })
  }
  if (postfach !== null) {
    liste.push(
      { name: 'SMTP_HOST', value: postfach.host.trim() },
      { name: 'SMTP_PORT', value: String(postfach.port).trim() },
      { name: 'SMTP_BENUTZER', value: postfach.benutzer.trim() },
      // Das Passwort wird nicht getrimmt, wie in anfrage.ts.
      { name: 'SMTP_PASSWORT', value: postfach.passwort },
      { name: 'SMTP_ABSENDER', value: postfach.absender.trim() },
    )
  }
  if (appUrl !== null) liste.push({ name: 'MAIL_APP_URL', value: appUrl })
  return liste
}

/** Nennt, was gesetzt wird: nur die Namen. */
export function zeige(liste) {
  console.warn('\nWird gesetzt:')
  for (const s of liste) console.warn(`  ${s.name}`)
}

/** null oder der Satz, warum es nicht weitergeht. db_schema ist eine kommagetrennte Liste. */
export function pruefeSchemas(dbSchema) {
  if (typeof dbSchema !== 'string' || dbSchema.trim() === '') {
    return 'Die PostgREST-Einstellungen nennen keine freigegebenen Schemas. '
      + 'Damit ist nicht prüfbar, ob „net“ oder „cron“ über die API erreichbar sind. Nichts gesetzt.'
  }
  const frei = dbSchema.split(',').map((s) => s.trim().toLowerCase())
  const treffer = VERBOTENE_SCHEMAS.filter((s) => frei.includes(s))
  if (treffer.length === 0) return null
  return `PostgREST gibt ${treffer.map((s) => `„${s}“`).join(' und ')} frei. `
    + 'Dann wäre der geteilte Schlüssel über die API lesbar. '
    + 'Bitte „net“ und „cron“ aus den freigegebenen Schemas nehmen und den Schlüssel erneuern. Nichts gesetzt.'
}

/**
 * Vergleicht nur Pruefsummen. `vault` sind Zeilen {name, digest} aus der
 * Datenbank, `secrets` die Antwort von GET .../secrets ({name, value} mit
 * value = SHA-256 in Hex). Vollstaendig heisst: beide Vault-Eintraege,
 * MAIL_SCHLUESSEL gleich dem Vault-Schluessel, MAIL_UMGEBUNG genau der
 * Projektname. SMTP, App-Adresse und Positivliste sind Auskunft.
 */
export function bewerte(projekt, vault, secrets, erwartet) {
  const vd = (name) => vault.find((z) => z.name === name)?.digest ?? null
  const sd = (name) => secrets.find((s) => s.name === name)?.value ?? null
  const vergleiche = (ist, soll) => (ist === null ? 'fehlt' : soll !== null && ist === soll ? 'gesetzt' : 'weicht ab')
  const vorhanden = (ist) => (ist === null ? 'fehlt' : 'gesetzt')

  const vaultSchluessel = vd('mail_versand_schluessel')
  const pflicht = [
    { name: 'mail_versand_schluessel', ort: 'Vault', zustand: vorhanden(vaultSchluessel) },
    { name: 'mail_versand_url', ort: 'Vault', zustand: vergleiche(vd('mail_versand_url'), sha256(erwartet.vaultUrl)) },
    { name: 'MAIL_SCHLUESSEL', ort: 'Funktion', zustand: vergleiche(sd('MAIL_SCHLUESSEL'), vaultSchluessel) },
    { name: 'MAIL_UMGEBUNG', ort: 'Funktion', zustand: vergleiche(sd('MAIL_UMGEBUNG'), sha256(projekt)) },
  ]
  const auskunft = [
    ...(projekt === 'dev' ? [{ name: 'MAIL_POSITIVLISTE', ort: 'Funktion', zustand: vorhanden(sd('MAIL_POSITIVLISTE')) }] : []),
    ...SMTP_NAMEN.map((name) => ({ name, ort: 'Funktion', zustand: vorhanden(sd(name)) })),
    {
      name: 'MAIL_APP_URL',
      ort: 'Funktion',
      zustand: erwartet.appUrl === null ? vorhanden(sd('MAIL_APP_URL')) : vergleiche(sd('MAIL_APP_URL'), sha256(erwartet.appUrl)),
    },
  ]
  return {
    zeilen: [...pflicht, ...auskunft],
    vollstaendig: pflicht.every((z) => z.zustand === 'gesetzt'),
  }
}

// ---------------------------------------------------------------------------
// Netzteil: nur, wenn die Datei selbst aufgerufen wird.

/**
 * Ein Aufruf der Management-API. Bei `geheim` steht in der Fehlermeldung nur
 * der Status: Eine Fehlerantwort kann den Rumpf der Anfrage zitieren.
 */
export async function api(ref, methode, pfad, rumpf, { geheim = false } = {}) {
  const antwort = await fetch(`https://api.supabase.com/v1/projects/${ref}${pfad}`, {
    method: methode,
    headers: {
      Authorization: `Bearer ${token()}`,
      ...(rumpf === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(rumpf === undefined ? {} : { body: JSON.stringify(rumpf) }),
  })
  if (!antwort.ok) {
    const text = geheim ? '(Antworttext zurückgehalten)' : await antwort.text()
    throw new Error(`${methode} ${pfad} ${antwort.status} ${antwort.statusText}: ${text}`)
  }
  const roh = await antwort.text()
  if (roh === '') return null
  try {
    return JSON.parse(roh)
  } catch {
    // Ohne den Grund: Die Meldung von JSON.parse zitiert die Eingabe, und die
    // kann hier der Schluessel sein.
    throw new Error(`${methode} ${pfad} ${antwort.status}: Antwort ist kein JSON.`)
  }
}

/**
 * SQL ueber die Management-API; die Zeilen der letzten Anweisung. Laeuft als
 * postgres. Ohne read_only mit Absicht (gemessen am 28.11.2026 in dev): Mit
 * `read_only: true` laeuft die Anfrage als supabase_read_only_user, und der
 * bekommt auf vault.decrypted_secrets 42501 fuer _crypto_aead_det_decrypt,
 * auch bei null Zeilen.
 */
function sql(ref, query, { geheim = false } = {}) {
  return api(ref, 'POST', '/database/query', { query }, { geheim })
}

/**
 * Liest Postfach und Positivliste. Jeder Fehler wird zu `fehler` (Exit 2)
 * und nennt nur die Datei: Die Meldungen von JSON.parse und readFileSync
 * zitierten sonst womoeglich den Inhalt. `wurzel` nur fuer Tests.
 */
export function lokaleEingaben(projekt, wurzel = WURZEL) {
  const postfachPfad = join(wurzel, POSTFACH_DATEI)
  const listePfad = join(wurzel, LISTE_DATEI)
  let postfach = null
  if (existsSync(postfachPfad)) {
    let roh
    try {
      roh = JSON.parse(readFileSync(postfachPfad, 'utf8'))
    } catch {
      // Ohne den Grund: Die Meldung von JSON.parse zitiert die Eingabe.
      return { fehler: `${POSTFACH_DATEI} ist kein lesbares JSON.` }
    }
    const fehler = pruefePostfach(roh)
    if (fehler !== null) return { fehler }
    postfach = roh
  }
  let positivliste = []
  if (projekt === 'dev' && existsSync(listePfad)) {
    try {
      positivliste = leseListe(readFileSync(listePfad, 'utf8'))
    } catch {
      return { fehler: `${LISTE_DATEI} lässt sich nicht lesen.` }
    }
  }
  return { postfach, positivliste, fehler: null }
}

async function hauptlauf() {
  const projekt = process.argv[2]
  const setzen = process.argv.includes('--setzen')
  const ref = PROJEKTE[projekt]

  if (!Object.hasOwn(PROJEKTE, projekt ?? '')) {
    console.error(`Unbekanntes Projekt „${projekt ?? ''}“. Erlaubt: ${Object.keys(PROJEKTE).join(', ')}.`)
    return 2
  }
  const eingaben = lokaleEingaben(projekt)
  if (eingaben.fehler !== null) {
    console.error(eingaben.fehler)
    return 2
  }
  const vaultUrl = `https://${ref}.supabase.co/functions/v1/mail-versand`
  const appUrl = APP_URL[projekt]

  console.warn(`\n=== ${projekt} (${ref}) ===`)

  try {
    // Die Antwort enthaelt auch jwt_secret: nur db_schema wird gelesen.
    const postgrest = await api(ref, 'GET', '/postgrest')
    const schemaFehler = pruefeSchemas(postgrest?.db_schema)
    if (schemaFehler !== null) {
      console.error(`\n${schemaFehler}`)
      return 4
    }
    console.warn(`PostgREST gibt frei: ${postgrest.db_schema}`)

    if (setzen) {
      await sql(ref, `select private.mail_vault_einrichten('${vaultUrl}')`)

      const zeilen = await sql(
        ref,
        "select decrypted_secret from vault.decrypted_secrets where name = 'mail_versand_schluessel'",
        { geheim: true },
      )
      const schluessel = Array.isArray(zeilen) && zeilen.length === 1 ? zeilen[0].decrypted_secret : null
      const schluesselFehler = pruefeSchluessel(schluessel)
      if (schluesselFehler !== null) {
        console.error(`\n${schluesselFehler}`)
        return 1
      }

      const liste = secretsFuer(projekt, eingaben.postfach, eingaben.positivliste, schluessel, appUrl)
      zeige(liste)
      await api(ref, 'POST', '/secrets', liste, { geheim: true })

      if (eingaben.postfach === null) {
        console.warn('\nPostfach-Datei fehlt: Die SMTP-Secrets bleiben ungesetzt. '
          + 'Mails scheitern bis dahin mit „Das Postfach ist noch nicht eingerichtet.“')
      }
    }
    if (projekt === 'dev' && eingaben.positivliste.length === 0) {
      console.warn(`\nKeine Positivliste in ${LISTE_DATEI}: MAIL_POSITIVLISTE wird nicht gesetzt. `
        + 'Ohne sie endet in dev jede Mail als „In dev nicht freigegeben“.')
    }

    // Gegenlesen am Zustand des Projekts, nicht an der Quittung des Aufrufs.
    // Die Pruefsumme entsteht in der Datenbank; der Schluessel verlaesst sie hier nicht.
    const vault = await sql(
      ref,
      "select name, pg_catalog.encode(extensions.digest(decrypted_secret, 'sha256'), 'hex') as digest "
        + "from vault.decrypted_secrets where name like 'mail_versand_%' order by name",
    )
    const secrets = await api(ref, 'GET', '/secrets')
    if (!Array.isArray(vault) || !Array.isArray(secrets)) {
      throw new Error('Vault oder GET /secrets lieferte keine Liste. Der Stand ist nicht prüfbar.')
    }
    const b = bewerte(projekt, vault, secrets, { vaultUrl, appUrl })

    console.warn('\nStand:')
    for (const z of b.zeilen) console.warn(`  ${z.ort.padEnd(8)} ${z.name.padEnd(24)} ${z.zustand}`)
    if (!b.vollstaendig) {
      console.error(setzen
        ? '\nGesetzt, aber das Gegenlesen stimmt nicht. Nicht weitermachen.'
        : '\nNicht vollständig. Mit --setzen nachziehen.')
      return 1
    }
    console.warn('\nVault und Funktion tragen denselben Schlüssel, die Umgebung stimmt.')
    return 0
  } catch (fehler) {
    // Auch ohne Netz oder Token: Rueckgabewert 3. Keine Meldung hier traegt
    // einen Wert (api() haelt Fehlertexte geheimer Aufrufe zurueck,
    // secretsFuer nennt nur den Mangel).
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

if (istHauptmodul()) process.exit(await hauptlauf())
