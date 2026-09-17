import type { Kassenclient } from '../lib/supabase'
import { zuAppError } from '../lib/errors'
import type { Rolle } from './nutzerProfil'
import type { NutzerEntwurf, NutzerZeile, Ruecksetzcode } from '../nutzer/typen'

/**
 * Die Nutzerverwaltung (F-03, Etappe 13) — vier RPCs, je eine Handlung (R1).
 * Alle vier tragen den Admin-Guard in der Datenbank; dieses Modul uebersetzt
 * nur die Zeilenform und die Fehler. Die Domaenentypen kommen per
 * `import type` aus src/nutzer/typen.ts (CLAUDE.md, Schichtung).
 *
 * Die RPC-Namen sind nach `npm run types` in database.types.ts typisiert;
 * ein Tippfehler faellt beim Uebersetzen auf.
 */

interface NutzerZeileRoh {
  id: string
  anzeigename: string
  anmeldename: string | null
  email: string | null
  rolle: Rolle
  aktiv: boolean
  konto_vorhanden: boolean
  letzte_anmeldung: string | null
  ist_ich: boolean
}

function zuZeile(roh: NutzerZeileRoh): NutzerZeile {
  return {
    id: roh.id,
    anzeigename: roh.anzeigename,
    anmeldename: roh.anmeldename,
    email: roh.email,
    rolle: roh.rolle,
    aktiv: roh.aktiv,
    kontoVorhanden: roh.konto_vorhanden,
    letzteAnmeldung: roh.letzte_anmeldung,
    istIch: roh.ist_ich,
  }
}

/** Alle Profile, sortiert vom Server (aktiv, mit Konto, Name). Nur fuer Admins — sonst SK002. */
export async function ladeNutzer(client: Kassenclient): Promise<NutzerZeile[]> {
  const { data, error, status } = await client.rpc('nutzer_liste')
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return ((data ?? []) as unknown as NutzerZeileRoh[]).map(zuZeile)
}

export async function setzeRolle(client: Kassenclient, id: string, rolle: Rolle): Promise<NutzerZeile> {
  const { data, error, status } = await client.rpc('nutzer_rolle_setzen', { p_profil_id: id, p_rolle: rolle })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}

export async function setzeAktiv(client: Kassenclient, id: string, aktiv: boolean): Promise<NutzerZeile> {
  const { data, error, status } = await client.rpc('nutzer_aktiv_setzen', { p_profil_id: id, p_aktiv: aktiv })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}

export async function setzeKontakt(
  client: Kassenclient,
  id: string,
  anzeigename: string,
  email: string | null,
): Promise<NutzerZeile> {
  // Die erzeugten Typen melden p_email als string; zur Laufzeit nimmt die
  // Funktion null. Einmaliger Cast, hier begruendet.
  const { data, error, status } = await client.rpc(
    'nutzer_kontakt_setzen',
    {
      p_profil_id: id,
      p_anzeigename: anzeigename,
      p_email: email,
    } as never,
  )
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}

/**
 * Legt ein Anmeldekonto an (Etappe 15, F-02) und gibt die fertige Listenzeile
 * zurueck.
 *
 * DAS KONTO ENTSTEHT OHNE PASSWORT. Der Aufrufer holt den Startcode danach
 * ueber denselben Weg wie eine Ruecksetzung — src/auth/passwort.ts und
 * ladeRuecksetzcode. Das ist Absicht und keine Unvollstaendigkeit: Ein
 * Passwort zu setzen braeuchte einen Dienstschluessel, ein Code nicht.
 *
 * Nur fuer Admins — sonst SK002; SK115 fuer einen vergebenen Anmeldenamen,
 * SK116 fuer eine unzulaessige Namensform.
 */
export async function legeNutzerAn(client: Kassenclient, entwurf: NutzerEntwurf): Promise<NutzerZeile> {
  // Wie bei setzeKontakt: Die erzeugten Typen melden p_email als string; zur
  // Laufzeit nimmt die Funktion null. Einmaliger Cast, hier begruendet.
  const { data, error, status } = await client.rpc(
    'nutzer_anlegen',
    {
      p_anmeldename: entwurf.anmeldename,
      p_anzeigename: entwurf.anzeigename,
      p_rolle: entwurf.rolle,
      p_email: entwurf.email,
    } as never,
  )
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}

interface RuecksetzcodeRoh {
  code: string | null
  angefordert_am: string | null
  gueltig_bis: string | null
  zuvor_gelesen_von: string | null
  zuvor_gelesen_am: string | null
}

/**
 * Der Einmalcode eines Kontos, sofern einer gueltig ist (Etappe 14).
 *
 * SCHREIBT MIT (R5): Jeder Aufruf stempelt gelesen_von/gelesen_am und meldet
 * den VORHERIGEN Leser zurueck. Diese Funktion ist damit nicht nur lesend —
 * der Name sagt das nicht, der Kommentar muss es tun.
 *
 * Nur fuer Admins — sonst SK002; SK114 fuer ein deaktiviertes Konto. Angefordert
 * wird die Ruecksetzung nicht hier, sondern ueber src/auth/passwort.ts: Das ist
 * ein Auth-Endpunkt, keine RPC. Die Grenze, auf die es ankommt, ist diese hier —
 * den Code LESEN darf nur ein Admin.
 */
export async function ladeRuecksetzcode(client: Kassenclient, id: string): Promise<Ruecksetzcode> {
  const { data, error, status } = await client.rpc('nutzer_ruecksetzcode', { p_profil_id: id })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  const roh = data as unknown as RuecksetzcodeRoh
  return {
    code: roh.code,
    angefordertAm: roh.angefordert_am,
    gueltigBis: roh.gueltig_bis,
    zuvorGelesenVon: roh.zuvor_gelesen_von,
    zuvorGelesenAm: roh.zuvor_gelesen_am,
  }
}
