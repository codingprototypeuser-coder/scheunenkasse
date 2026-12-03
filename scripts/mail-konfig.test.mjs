// Testet die reinen Teile von scripts/mail-konfig.mjs mit node:test
// (`npm run test:tools`). Der Netzteil laeuft nur gegen ein echtes Projekt;
// das Hauptmodul startet beim Import nicht.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  api, bewerte, leseListe, lokaleEingaben, pruefePostfach, pruefeSchemas, pruefeSchluessel, secretsFuer, zeige,
} from './mail-konfig.mjs'

const POSTFACH = { host: 'smtp.example.org', port: 465, benutzer: 'kasse', passwort: 'pw', absender: 'kasse@example.org' }
const namen = (liste) => liste.map((s) => s.name).sort()
const wert = (liste, name) => liste.find((s) => s.name === name)?.value
const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

/** Faengt alles ab, was eine Funktion auf die Konsole schreibt. */
function ausgabeVon(f) {
  const zeilen = []
  const alt = {}
  for (const k of ['log', 'info', 'warn', 'error']) {
    alt[k] = console[k]
    console[k] = (...a) => zeilen.push(a.join(' '))
  }
  try {
    f()
  } finally {
    Object.assign(console, alt)
  }
  return zeilen.join('\n')
}

test('dev ohne Postfach: Schlüssel, Umgebung und Positivliste, kein SMTP, keine App-Adresse', () => {
  const liste = secretsFuer('dev', null, ['a@x.de'], 'k', null)
  assert.deepEqual(namen(liste), ['MAIL_POSITIVLISTE', 'MAIL_SCHLUESSEL', 'MAIL_UMGEBUNG'])
  assert.equal(wert(liste, 'MAIL_UMGEBUNG'), 'dev')
  assert.equal(wert(liste, 'MAIL_SCHLUESSEL'), 'k')
  assert.equal(wert(liste, 'MAIL_POSITIVLISTE'), 'a@x.de')
})

test('dev ohne Liste setzt keine Positivliste', () => {
  assert.deepEqual(namen(secretsFuer('dev', null, [], 'k', null)), ['MAIL_SCHLUESSEL', 'MAIL_UMGEBUNG'])
})

test('dev: mehrere Adressen kommagetrennt, wie anfrage.ts sie liest', () => {
  assert.equal(wert(secretsFuer('dev', null, ['a@x.de', 'b@y.de'], 'k', null), 'MAIL_POSITIVLISTE'), 'a@x.de,b@y.de')
})

test('prod mit Postfach: fünf SMTP_*, App-Adresse, keine Positivliste', () => {
  const liste = secretsFuer('prod', POSTFACH, ['a@x.de'], 'k', 'https://scheunenkasse.netlify.app')
  assert.deepEqual(namen(liste), [
    'MAIL_APP_URL', 'MAIL_SCHLUESSEL', 'MAIL_UMGEBUNG',
    'SMTP_ABSENDER', 'SMTP_BENUTZER', 'SMTP_HOST', 'SMTP_PASSWORT', 'SMTP_PORT',
  ])
  assert.equal(wert(liste, 'MAIL_UMGEBUNG'), 'prod')
  assert.equal(wert(liste, 'SMTP_PORT'), '465')
  assert.equal(wert(liste, 'MAIL_APP_URL'), 'https://scheunenkasse.netlify.app')
})

test('prod mit leerer Liste wie im Plan', () => {
  assert.equal(namen(secretsFuer('prod', POSTFACH, [], 'k', 'https://…')).includes('MAIL_POSITIVLISTE'), false)
})

test('jeder Wert ist Text', () => {
  for (const s of secretsFuer('prod', POSTFACH, [], 'k', 'https://…')) assert.equal(typeof s.value, 'string', s.name)
})

test('das Passwort wird nicht getrimmt', () => {
  assert.equal(wert(secretsFuer('dev', { ...POSTFACH, passwort: ' a b ' }, [], 'k', null), 'SMTP_PASSWORT'), ' a b ')
})

test('unbekanntes Projekt und Schlüssel mit Leerraum werfen', () => {
  assert.throws(() => secretsFuer('staging', null, [], 'k', null), /Unbekanntes Projekt/)
  assert.throws(() => secretsFuer('dev', null, [], 'k\n', null), /Leerraum/)
  assert.throws(() => secretsFuer('dev', null, [], ' k', null), /Leerraum/)
  assert.throws(() => secretsFuer('dev', null, [], '', null), /fehlt/)
})

test('pruefeSchluessel nimmt nur, was die Migration erzeugt: 64 Hex-Zeichen', () => {
  assert.equal(pruefeSchluessel('a'.repeat(64)), null)
  assert.match(pruefeSchluessel(`${'a'.repeat(64)}\n`), /64 Hex-Zeichen/)
  assert.match(pruefeSchluessel('A'.repeat(64)), /64 Hex-Zeichen/)
  assert.match(pruefeSchluessel(null), /64 Hex-Zeichen/)
})

test('Port 587 und 25 sind gesperrt', () => {
  const satz = 'Port 25 und 587 sind für Edge Functions gesperrt. Bitte 465 mit SSL eintragen.'
  assert.equal(pruefePostfach({ ...POSTFACH, port: 587 }), satz)
  assert.equal(pruefePostfach({ ...POSTFACH, port: '25' }), satz)
})

test('ein anderer Port als 465 wird ebenfalls abgelehnt', () => {
  assert.equal(
    pruefePostfach({ ...POSTFACH, port: 2525 }),
    'Der Port muss 465 sein (SSL). In ae_localdocs/mail-postfach.json steht „2525“.',
  )
})

test('ein fehlendes Feld wird beim Namen genannt', () => {
  for (const feld of ['host', 'port', 'benutzer', 'passwort', 'absender']) {
    const p = { ...POSTFACH }
    delete p[feld]
    assert.equal(pruefePostfach(p), `In ae_localdocs/mail-postfach.json fehlt „${feld}“.`)
  }
  assert.equal(pruefePostfach({ ...POSTFACH, host: '  ' }), 'In ae_localdocs/mail-postfach.json fehlt „host“.')
})

test('ein Feld, das kein Text ist, und eine Datei ohne Objekt', () => {
  assert.equal(pruefePostfach({ ...POSTFACH, passwort: 1234 }), 'In ae_localdocs/mail-postfach.json ist „passwort“ kein Text.')
  assert.equal(pruefePostfach([]), 'ae_localdocs/mail-postfach.json enthält kein JSON-Objekt.')
  assert.equal(pruefePostfach(null), 'ae_localdocs/mail-postfach.json enthält kein JSON-Objekt.')
})

test('ein vollständiges Postfach ist in Ordnung, Port als Zahl oder Text', () => {
  assert.equal(pruefePostfach(POSTFACH), null)
  assert.equal(pruefePostfach({ ...POSTFACH, port: '465' }), null)
})

test('leseListe: eine Adresse je Zeile, Leerzeilen und Rand weg', () => {
  assert.deepEqual(leseListe(' a@x.de \r\n\nB@y.de\n'), ['a@x.de', 'b@y.de'])
  assert.deepEqual(leseListe(''), [])
})

test('Schema-Wache: net oder cron in den freigegebenen Schemas ist ein Abbruch', () => {
  assert.equal(pruefeSchemas('public,graphql_public'), null)
  assert.equal(pruefeSchemas('public, graphql_public'), null)
  assert.match(pruefeSchemas('public,graphql_public,net'), /„net“/)
  assert.match(pruefeSchemas('public, cron'), /„cron“/)
  assert.match(pruefeSchemas('net,cron'), /„net“ und „cron“/)
  assert.match(pruefeSchemas(' NET '), /„net“/)
})

test('Schema-Wache: ohne lesbare Angabe kein stilles Durchwinken', () => {
  assert.match(pruefeSchemas(undefined), /nicht prüfbar/)
  assert.match(pruefeSchemas(''), /nicht prüfbar/)
  assert.match(pruefeSchemas(42), /nicht prüfbar/)
})

test('gibt keinen Wert aus', () => {
  const liste = secretsFuer('prod', { ...POSTFACH, passwort: 'GEHEIM-123' }, [], 'GEHEIM-123', 'https://…')
  const text = ausgabeVon(() => zeige(liste))
  assert.equal(text.includes('GEHEIM-123'), false)
  assert.match(text, /MAIL_SCHLUESSEL/)
  assert.match(text, /SMTP_PASSWORT/)
})

// Die Management-API liefert je Secret die SHA-256-Pruefsumme des Werts (Hex),
// Vault die Pruefsumme aus der Datenbank. bewerte() vergleicht nur diese.
const VAULT_URL = 'https://ref.supabase.co/functions/v1/mail-versand'
const vault = (schluessel = 'K', url = VAULT_URL) => [
  { name: 'mail_versand_schluessel', digest: sha(schluessel) },
  { name: 'mail_versand_url', digest: sha(url) },
]
const secrets = (schluessel = 'K', umgebung = 'dev') => [
  { name: 'SUPABASE_URL', value: sha('x') },
  { name: 'MAIL_SCHLUESSEL', value: sha(schluessel) },
  { name: 'MAIL_UMGEBUNG', value: sha(umgebung) },
]
const zustand = (b, name) => b.zeilen.find((z) => z.name === name)?.zustand

test('bewerte: alles stimmt', () => {
  const b = bewerte('dev', vault(), secrets(), { vaultUrl: VAULT_URL, appUrl: null })
  assert.equal(b.vollstaendig, true)
  assert.equal(zustand(b, 'MAIL_SCHLUESSEL'), 'gesetzt')
  assert.equal(zustand(b, 'MAIL_POSITIVLISTE'), 'fehlt')
})

test('bewerte: ein anderer Schlüssel in der Funktion ist „weicht ab“', () => {
  const b = bewerte('dev', vault('K'), secrets('K2'), { vaultUrl: VAULT_URL, appUrl: null })
  assert.equal(zustand(b, 'MAIL_SCHLUESSEL'), 'weicht ab')
  assert.equal(b.vollstaendig, false)
})

test('bewerte: MAIL_UMGEBUNG muss genau der Projektname sein', () => {
  assert.equal(zustand(bewerte('prod', vault(), secrets('K', 'Prod'), { vaultUrl: VAULT_URL, appUrl: null }), 'MAIL_UMGEBUNG'), 'weicht ab')
  assert.equal(zustand(bewerte('prod', vault(), secrets('K', 'prod\n'), { vaultUrl: VAULT_URL, appUrl: null }), 'MAIL_UMGEBUNG'), 'weicht ab')
  assert.equal(bewerte('prod', vault(), secrets('K', 'prod'), { vaultUrl: VAULT_URL, appUrl: null }).vollstaendig, true)
})

test('bewerte: fehlende Vault-Einträge und eine falsche URL', () => {
  assert.equal(bewerte('dev', [], secrets(), { vaultUrl: VAULT_URL, appUrl: null }).vollstaendig, false)
  const b = bewerte('dev', vault('K', 'https://anders'), secrets(), { vaultUrl: VAULT_URL, appUrl: null })
  assert.equal(zustand(b, 'mail_versand_url'), 'weicht ab')
  assert.equal(b.vollstaendig, false)
})

test('bewerte: ohne Vault-Schlüssel gilt MAIL_SCHLUESSEL nicht als gesetzt', () => {
  const b = bewerte('dev', vault().slice(1), secrets(), { vaultUrl: VAULT_URL, appUrl: null })
  assert.equal(zustand(b, 'MAIL_SCHLUESSEL'), 'weicht ab')
})

test('bewerte: SMTP und App-Adresse zählen nicht für den Rückgabewert', () => {
  const b = bewerte('prod', vault(), secrets('K', 'prod'), { vaultUrl: VAULT_URL, appUrl: 'https://a' })
  assert.equal(zustand(b, 'SMTP_HOST'), 'fehlt')
  assert.equal(zustand(b, 'MAIL_APP_URL'), 'fehlt')
  assert.equal(b.vollstaendig, true)
  const mitUrl = bewerte('prod', vault(), [...secrets('K', 'prod'), { name: 'MAIL_APP_URL', value: sha('https://b') }], { vaultUrl: VAULT_URL, appUrl: 'https://a' })
  assert.equal(zustand(mitUrl, 'MAIL_APP_URL'), 'weicht ab')
})

test('bewerte: prod nennt keine Positivliste', () => {
  const b = bewerte('prod', vault(), secrets('K', 'prod'), { vaultUrl: VAULT_URL, appUrl: null })
  assert.equal(zustand(b, 'MAIL_POSITIVLISTE'), undefined)
})

// Fehlerwege der Management-API: Eine Fehlerantwort kann den Rumpf der Anfrage
// zitieren, eine kaputte JSON-Antwort den Schluessel enthalten. fetch ist
// ersetzt; der Token ist ein Platzhalter, es geht nichts ins Netz.
async function apiMit(antwort, geheim) {
  const altFetch = globalThis.fetch
  const altToken = process.env.SUPABASE_ACCESS_TOKEN
  globalThis.fetch = async () => antwort
  process.env.SUPABASE_ACCESS_TOKEN = 'platzhalter'
  try {
    await api('ref', 'POST', '/secrets', [{ name: 'MAIL_SCHLUESSEL', value: 'GEHEIM-123' }], { geheim })
    return null
  } catch (fehler) {
    return fehler.message
  } finally {
    globalThis.fetch = altFetch
    if (altToken === undefined) delete process.env.SUPABASE_ACCESS_TOKEN
    else process.env.SUPABASE_ACCESS_TOKEN = altToken
  }
}

test('api: geheime Fehlerantwort nennt nur den Status', async () => {
  const meldung = await apiMit(new Response('{"message":"bad value GEHEIM-123"}', { status: 400, statusText: 'Bad Request' }), true)
  assert.match(meldung, /400/)
  assert.equal(meldung.includes('GEHEIM-123'), false)
})

test('api: eine Antwort, die kein JSON ist, wird nicht zitiert', async () => {
  const meldung = await apiMit(new Response('GEHEIM-123 kein json', { status: 200 }), true)
  assert.match(meldung, /kein JSON/)
  assert.equal(meldung.includes('GEHEIM-123'), false)
})

test('api: ohne geheim bleibt der Text der API in der Meldung', async () => {
  assert.match(await apiMit(new Response('{"message":"Feld x"}', { status: 400, statusText: 'Bad Request' }), false), /Feld x/)
})

/** Eine Wurzel mit ae_localdocs/ im Temp-Verzeichnis; `bau` legt Dateien an. */
function mitWurzel(bau, f) {
  const wurzel = mkdtempSync(join(tmpdir(), 'mail-konfig-'))
  try {
    mkdirSync(join(wurzel, 'ae_localdocs'))
    bau(join(wurzel, 'ae_localdocs'))
    return f(wurzel)
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
}

test('lokaleEingaben: eine unlesbare Positivliste wird zum Fehler mit Dateinamen, ohne Wurf', () => {
  // Ein Verzeichnis an der Stelle der Datei: readFileSync wirft EISDIR.
  const e = mitWurzel((ae) => mkdirSync(join(ae, 'mail-positivliste-dev.txt')), (w) => lokaleEingaben('dev', w))
  assert.equal(e.fehler, 'ae_localdocs/mail-positivliste-dev.txt lässt sich nicht lesen.')
})

test('lokaleEingaben: liest relativ zur übergebenen Wurzel, nicht zum Arbeitsverzeichnis', () => {
  const e = mitWurzel(
    (ae) => writeFileSync(join(ae, 'mail-positivliste-dev.txt'), 'a@example.org\n\n b@example.org \n'),
    (w) => lokaleEingaben('dev', w),
  )
  assert.deepEqual(e, { postfach: null, positivliste: ['a@example.org', 'b@example.org'], fehler: null })
})

test('lokaleEingaben: prod liest keine Positivliste, auch keine unlesbare', () => {
  const e = mitWurzel((ae) => mkdirSync(join(ae, 'mail-positivliste-dev.txt')), (w) => lokaleEingaben('prod', w))
  assert.deepEqual(e, { postfach: null, positivliste: [], fehler: null })
})

test('lokaleEingaben: ein kaputtes Postfach nennt die Datei, nicht den Inhalt', () => {
  const e = mitWurzel((ae) => writeFileSync(join(ae, 'mail-postfach.json'), '{"passwort": "geheim'), (w) => lokaleEingaben('dev', w))
  assert.equal(e.fehler, 'ae_localdocs/mail-postfach.json ist kein lesbares JSON.')
  assert.doesNotMatch(e.fehler, /geheim/)
})
