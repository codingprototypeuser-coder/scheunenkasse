/**
 * Edge Function `mail-versand` (Spezifikation 3.23). Aufgerufen von pg_net
 * nach dem Buchen und alle 10 Minuten von pg_cron, nie von einer Person.
 *
 * DER GUARD IST DER GETEILTE SCHLUESSEL im Kopf `x-mail-schluessel`
 * (private.mail_versand_anstossen). Die JWT-Pruefung des Gateways ist aus
 * (supabase/config.toml, verify_jwt = false; Messung Task 1), weil kein
 * Nutzer ein JWT mitbringt. Ohne MAIL_SCHLUESSEL ist jede Anfrage falsch.
 *
 * SOFORT 202, DANN IM HINTERGRUND (Doku guides/functions/background-tasks):
 * net.http_post trennt nach 5 s; der Versand laeuft in EdgeRuntime.waitUntil
 * weiter. Neue Runden beginnen nur bis 100 s nach dem Start, unter der
 * Laufzeitgrenze von 150 s. Dass der Lauf darunter BLEIBT, ist damit nicht
 * gesagt: Eine begonnene Runde laeuft zu Ende (smtp.ts, KURZE FRISTEN).
 *
 * DER DIENSTSCHLUESSEL: SUPABASE_SECRET_KEYS ist ein JSON-Objekt mit dem
 * Schluessel `default` (gemessen in dev am 28.11.2026: Objekt, ein
 * Schluessel, Wert ein String mit Praefix sb_secret_; damit und mit
 * SUPABASE_SERVICE_ROLE_KEY antwortet mail_quittieren mit SK135, mit dem
 * Anon-Key mit 42501). Passt die Form nicht, gilt der alte Schluessel,
 * ohne den Grund auszugeben: Eine JSON-Fehlermeldung zitiert die Eingabe.
 *
 * AUSGABEN: keine Umgebungsvariable, kein Fehlertext, keine Adresse; nur
 * die Kennung einer Zeile (versand.ts).
 */

import { createClient } from '@supabase/supabase-js'
import { schluesselStimmt, umgebungAusEnv } from './anfrage.ts'
import { blattAlsPdf } from './pdf.ts'
import { smtpSender } from './smtp.ts'
import { versende } from './versand.ts'
import type { AbgeholteMail } from '../../../src/lib/mailinhalt.ts'

declare const EdgeRuntime: { waitUntil(arbeit: Promise<unknown>): void }

const LAUFZEIT_MS = 100_000

function dienstschluessel(): string | null {
  try {
    const roh: unknown = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '')
    if (typeof roh === 'object' && roh !== null && 'default' in roh && typeof roh.default === 'string' && roh.default !== '') {
      return roh.default
    }
  } catch {
    // Ohne den Grund: siehe Kopf. Der alte Schluessel ist der Rueckfall.
    console.warn('mail-versand: secret keys unreadable, legacy key used')
  }
  const alt = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  return alt === undefined || alt === '' ? null : alt
}

Deno.serve((anfrage) => {
  if (anfrage.method !== 'POST') return new Response(null, { status: 405 })
  if (!schluesselStimmt(anfrage.headers.get('x-mail-schluessel'), Deno.env.get('MAIL_SCHLUESSEL'))) {
    return new Response(null, { status: 401 })
  }

  const url = Deno.env.get('SUPABASE_URL')
  const schluessel = dienstschluessel()
  if (url === undefined || schluessel === null) {
    console.error('mail-versand: service key missing')
    return new Response(null, { status: 500 })
  }

  const db = createClient(url, schluessel, { auth: { persistSession: false } })
  const umgebung = umgebungAusEnv((name) => Deno.env.get(name))
  const smtp = umgebung.smtp

  const lauf = versende({
    abholen: async (anzahl) => {
      const { data, error } = await db.rpc('mail_abholen', { p_anzahl: anzahl })
      if (error || !Array.isArray(data)) throw new Error('mail_abholen')
      // Die Form jeder Zeile prueft mailinhalt(); eine kaputte ist ein Fehlversuch.
      return data as AbgeholteMail[]
    },
    quittieren: async (id, ergebnis, fehler) => {
      const { error } = await db.rpc('mail_quittieren', { p_id: id, p_ergebnis: ergebnis, p_fehler: fehler })
      if (error) throw new Error('mail_quittieren')
    },
    // Ohne Postfach ruft versende() sende nie (POSTFACH_FEHLT).
    sende: smtp === null ? () => Promise.reject(new Error('smtp')) : smtpSender(smtp),
    pdf: blattAlsPdf,
    umgebung,
    frist: Date.now() + LAUFZEIT_MS,
  }).catch(() => {
    console.error('mail-versand: run failed')
  })

  EdgeRuntime.waitUntil(lauf)
  return new Response(null, { status: 202 })
})
