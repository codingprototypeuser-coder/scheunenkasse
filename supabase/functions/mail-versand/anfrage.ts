/**
 * Was die Funktion aus Anfrage und Umgebung liest: den geteilten Schluessel
 * und die Secrets. Rein bis auf node:crypto; die Umgebung kommt als Getter
 * herein, damit die Tests keine Rechte auf Deno.env brauchen.
 */

import { createHash, timingSafeEqual } from 'node:crypto'

export interface Umgebung {
  /** MAIL_UMGEBUNG === 'prod' */
  istProd: boolean
  /** MAIL_POSITIVLISTE, kommagetrennt, getrimmt, klein. Gilt nur in dev. */
  positivliste: ReadonlySet<string>
  /** MAIL_APP_URL, fuer den Link in der Mail */
  appUrl: string | null
  /** null, sobald eines der fuenf SMTP_* fehlt oder der Port nicht 465 ist */
  smtp: { host: string; port: number; benutzer: string; passwort: string; absender: string } | null
}

function sha256(text: string): Uint8Array {
  return createHash('sha256').update(text, 'utf8').digest()
}

/**
 * Vergleicht den Kopf `x-mail-schluessel` mit MAIL_SCHLUESSEL in konstanter
 * Zeit. Beide Seiten werden zuerst gehasht: timingSafeEqual verlangt gleiche
 * Laengen, und ein Laengenvergleich vorab verriete die Laenge. Ohne gesetzten
 * Schluessel ist jede Anfrage falsch, auch eine leere.
 */
export function schluesselStimmt(kopf: string | null, erwartet: string | undefined): boolean {
  if (erwartet === undefined || erwartet === '' || kopf === null) return false
  return timingSafeEqual(sha256(kopf), sha256(erwartet))
}

/** Ein leerer oder nur aus Leerzeichen bestehender Wert gilt als nicht gesetzt. */
function gesetzt(env: (name: string) => string | undefined, name: string): string | null {
  const wert = env(name)?.trim()
  return wert === undefined || wert === '' ? null : wert
}

/**
 * Supabase sperrt die SMTP-Ports 25 und 587 (Doku guides/functions/limits);
 * das Haus nimmt nur 465 mit SSL. Jeder andere Port gilt wie ein fehlendes
 * Postfach, damit die Zeile mit einem verstaendlichen Satz scheitert statt an
 * einer Zeitueberschreitung.
 */
const SMTP_PORT = 465

export function umgebungAusEnv(env: (name: string) => string | undefined): Umgebung {
  const host = gesetzt(env, 'SMTP_HOST')
  const port = gesetzt(env, 'SMTP_PORT')
  const benutzer = gesetzt(env, 'SMTP_BENUTZER')
  // Das Passwort wird nicht getrimmt: Leerzeichen koennen dazugehoeren.
  const passwort = gesetzt(env, 'SMTP_PASSWORT') === null ? null : (env('SMTP_PASSWORT') ?? null)
  const absender = gesetzt(env, 'SMTP_ABSENDER')

  const smtp = host !== null && port === String(SMTP_PORT) && benutzer !== null && passwort !== null && absender !== null
    ? { host, port: SMTP_PORT, benutzer, passwort, absender }
    : null

  const liste = (env('MAIL_POSITIVLISTE') ?? '')
    .split(',')
    .map((a) => a.trim().toLowerCase())
    .filter((a) => a !== '')

  return {
    istProd: env('MAIL_UMGEBUNG') === 'prod',
    positivliste: new Set(liste),
    appUrl: gesetzt(env, 'MAIL_APP_URL'),
    smtp,
  }
}
