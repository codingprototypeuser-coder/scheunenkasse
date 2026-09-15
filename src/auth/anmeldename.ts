/**
 * Der Anmeldename (R4, Etappe 13).
 *
 * Supabase Auth meldet per Passwort nur mit E-Mail-Adresse oder Telefonnummer
 * an. Ein Nutzername ("Andy", "Bernd123") wird deshalb im Client zu einer
 * KUNSTADRESSE <name>@KONTO_DOMAIN — ohne Nachschlag vor der Anmeldung. Ein
 * Nachschlag "Name → Adresse" muesste fuer anon aufrufbar sein und liesse
 * jeden Unangemeldeten Namen durchprobieren.
 *
 * Enthaelt die Eingabe ein @, ist sie eine Adresse und geht unveraendert
 * durch: Die beiden Admin-Konten in prod tragen echte Adressen.
 *
 * DIE DOMAIN STEHT AN ZWEI STELLEN: hier und in private.nutzer_zeile
 * (supabase/migrations/*_rpc_nutzerverwaltung.sql), die daraus den
 * Anmeldenamen fuer die Nutzerliste zurueckrechnet. Wer sie hier aendert,
 * aendert sie dort in derselben Etappe — und braucht dann neue Konten im
 * Dashboard, denn die Adresse ist Teil des Anmeldekontos.
 */
export const KONTO_DOMAIN = 'konto.scheunenkasse.invalid'

const NAMENSFORM = /^[a-z0-9.-]{3,32}$/i

const SATZ = 'Der Anmeldename besteht aus 3 bis 32 Buchstaben, Ziffern, Punkten oder Bindestrichen.'

/**
 * Der Satz fuer eine unzulaessige Eingabe, sonst null. Eine Eingabe mit @
 * wird nicht geprueft — ob die Adresse ein Konto hat, sagt der Server.
 */
export function pruefeAnmeldename(eingabe: string): string | null {
  const wert = eingabe.trim()
  if (wert.includes('@')) return null
  return NAMENSFORM.test(wert) ? null : SATZ
}

/** Die Adresse, mit der `anmelden` aufgerufen wird. */
export function zuAnmeldeadresse(eingabe: string): string {
  const wert = eingabe.trim()
  if (wert.includes('@')) return wert
  return `${wert.toLowerCase()}@${KONTO_DOMAIN}`
}

/**
 * Der Anmeldename, wie er am Bildschirm steht: fuer eine Kunstadresse der
 * Lokalteil, fuer eine echte Adresse die Adresse selbst. Das Gegenstueck zu
 * `zuAnmeldeadresse` — dieselbe Rueckrechnung wie in private.nutzer_zeile.
 * Gemessen in der Handabnahme vom 15.09.2026: Die Sperrseite zeigte
 * "zzz-test-anmeldename@konto.scheunenkasse.invalid", eine Adresse, die
 * niemand je getippt hat.
 */
export function zuAnzeigeAnmeldename(adresse: string): string {
  const endung = `@${KONTO_DOMAIN}`
  return adresse.endsWith(endung) ? adresse.slice(0, -endung.length) : adresse
}
