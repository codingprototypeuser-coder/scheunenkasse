/**
 * Die zwei Auth-Einstellungen der Passwort-Ruecksetzung lesen und setzen
 * (Etappe 14, Runbook 1.1).
 *
 * WARUM ES DIESES SKRIPT GIBT UND NICHT ZWEI ZEILEN IM RUNBOOK: Es sind ZWEI
 * Schritte, und wer nur den ersten macht, baut ein Projekt, das den ersten
 * Probelauf besteht und bei der dritten Ruecksetzung eines Abends versagt.
 *
 *   1. hook_send_email_uri / hook_send_email_enabled — ohne den Hook faengt
 *      niemand den Einmalcode ab, und der Admin sieht "Kein Ruecksetzcode
 *      angekommen".
 *   2. rate_limit_email_sent — die Vorgabe ist 2 JE STUNDE und greift auch
 *      auf dem Hook-Pfad, obwohl gar keine Mail hinausgeht (am 15.09.2026
 *      gemessen). Drei vergessene Passwoerter an einem Abend sind damit
 *      unbedienbar.
 *
 * Keine Migration: Diese Werte reisen nicht mit `db push` mit, genau wie der
 * erste Admin (Runbook 1.4). `supabase config push` bleibt verboten — es
 * setzte die Zielverweise der Mails auf localhost.
 *
 * Der Token kommt aus db-query.mjs (Umgebung oder ae_localdocs/superbase-token)
 * und wird NIE ausgegeben.
 *
 * Aufruf:
 *   node scripts/auth-konfig.mjs dev            # nur lesen
 *   node scripts/auth-konfig.mjs prod --setzen  # lesen, setzen, gegenlesen
 */
import { token } from './db-query.mjs'

const PROJEKTE = {
  dev: 'swgzdjwxedstqaednphx',
  prod: 'cvyvclvxoiozyskdlgxg',
}

const HOOK_URI = 'pg-functions://postgres/private/auth_mail_abfangen'
/**
 * Seit Spezifikation 3.66 (Ruecksetzung per Mail) 100 statt 30. Das Limit
 * zaehlt jede Anforderung ueber /recover, auch fuer fremde Namen, und gilt
 * fuer das ganze Projekt. Mit 30 liesse sich jede Ruecksetzung einer Stunde
 * sperren, auch die eines Admins, von jemandem, der nur Namen durchprobiert.
 * Den eigentlichen Versand bremst die Datenbank selbst: hoechstens drei
 * Ruecksetzmails je Konto und Stunde (private.ruecksetz_mail_pruefen).
 */
const STUNDENLIMIT = 100

/** Nur diese Felder werden gezeigt. Die Antwort enthaelt auch Geheimnisse. */
const FELDER = [
  'hook_send_email_enabled',
  'hook_send_email_uri',
  'rate_limit_email_sent',
  'smtp_max_frequency',
  'mailer_otp_length',
  'mailer_otp_exp',
]

const name = process.argv[2]
const setzen = process.argv.includes('--setzen')
const ref = PROJEKTE[name]

if (ref === undefined) {
  console.error(`Unbekanntes Projekt "${name ?? ''}". Erlaubt: ${Object.keys(PROJEKTE).join(', ')}.`)
  process.exit(2)
}

async function konfig(methode, rumpf) {
  const antwort = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
    method: methode,
    headers: {
      Authorization: `Bearer ${token()}`,
      ...(rumpf === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(rumpf === undefined ? {} : { body: JSON.stringify(rumpf) }),
  })
  if (!antwort.ok) {
    // Der Text der Management-API, nicht ein selbstgebauter Satz: Er nennt das
    // abgelehnte Feld beim Namen.
    throw new Error(`${methode} ${antwort.status} ${antwort.statusText}: ${await antwort.text()}`)
  }
  return antwort.json()
}

function zeige(titel, daten) {
  console.warn(`\n=== ${name} (${ref}) — ${titel} ===`)
  for (const f of FELDER) console.warn(`  ${f} = ${JSON.stringify(daten[f])}`)
}

/** Beide Schritte sind erfuellt — sonst ist die Ruecksetzung halb geschaltet. */
function istVollstaendig(d) {
  return d.hook_send_email_enabled === true
    && d.hook_send_email_uri === HOOK_URI
    && typeof d.rate_limit_email_sent === 'number'
    && d.rate_limit_email_sent >= STUNDENLIMIT
}

try {
  const vorher = await konfig('GET')
  zeige('vorher', vorher)

  if (!setzen) {
    console.warn(
      istVollstaendig(vorher)
        ? '\nBeide Schritte sind geschaltet.'
        : `\nNICHT vollstaendig. Mit --setzen nachziehen.`,
    )
    process.exit(istVollstaendig(vorher) ? 0 : 1)
  }

  await konfig('PATCH', {
    hook_send_email_enabled: true,
    hook_send_email_uri: HOOK_URI,
    rate_limit_email_sent: STUNDENLIMIT,
  })

  // Gegenlesen statt der PATCH-Antwort vertrauen: Der Pruefpunkt ist der
  // Zustand des Projekts, nicht die Quittung des Aufrufs.
  const nachher = await konfig('GET')
  zeige('nachher', nachher)

  if (!istVollstaendig(nachher)) {
    console.error('\nGesetzt, aber das Gegenlesen stimmt nicht. Nicht weitermachen.')
    process.exit(1)
  }
  console.warn('\nBeide Schritte stehen.')
} catch (fehler) {
  console.error(`\n${fehler instanceof Error ? fehler.message : String(fehler)}`)
  process.exit(3)
}
