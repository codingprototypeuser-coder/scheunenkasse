import type { Kassenclient } from '../lib/supabase'
import { zuAppError } from '../lib/errors'
import type { Rolle } from './nutzerProfil'
import type { MailStand, MailStoerungen, NutzerEntwurf, NutzerZeile, Ruecksetzcode } from '../nutzer/typen'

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
  /**
   * Optional, weil eine Datenbank vor 20261127120000_mails_aus_der_app.sql
   * beide Schluessel nicht liefert. Die neue Oberflaeche kann vor der
   * Migration ausgeliefert sein (oder eine alte Datenbank treffen); dann
   * gilt aus und keine Mail, statt undefined in die Zeile zu tragen.
   */
  mails_empfangen?: boolean
  mail_letzte?: MailStand | null
  /** Optional aus demselben Grund, vor 20261202 (Spezifikation 3.66). */
  email_bestaetigt?: boolean
  hat_passwort?: boolean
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
    mailsEmpfangen: roh.mails_empfangen === true,
    mailLetzte: roh.mail_letzte ?? null,
    emailBestaetigt: roh.email_bestaetigt === true,
    hatPasswort: roh.hat_passwort === true,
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

/**
 * Schickt einem neuen Konto den Startcode per Mail (Spezifikation 3.66),
 * statt dass ein Admin ihn vorliest. Antwort: die Zeile.
 *
 * Nur fuer Admins (SK002); SK131 ohne Adresse, SK149 fuer ein Konto mit
 * Passwort, SK150 fuer eine Rolle ueber Benutzer, SK114 fuer ein
 * deaktiviertes Konto, SK157 fuer ein Profil ohne Anmeldekonto (3.67). Die
 * Regeln stehen in der Datenbank, nicht hier.
 */
export async function schickeStartcode(client: Kassenclient, id: string): Promise<NutzerZeile> {
  const { data, error, status } = await client.rpc('nutzer_startcode_schicken', { p_profil_id: id })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}

/**
 * Schickt eine Mail mit Bestaetigungslink an die Kontaktadresse
 * (Spezifikation 3.66). Antwort: die Zeile.
 *
 * Nur fuer Admins (SK002); SK131 ohne Adresse, SK151 binnen einer Minute
 * erneut, SK152 fuer ein Konto ohne Passwort, SK156 fuer ein deaktiviertes
 * Konto (3.67, vorher SK114).
 */
export async function sendeBestaetigung(client: Kassenclient, id: string): Promise<NutzerZeile> {
  const { data, error, status } = await client.rpc('adresse_bestaetigung_senden', { p_profil_id: id })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}

/**
 * Schalter „E-Mails empfangen“ (Spezifikation 3.23). Nur fuer Admins (SK002),
 * nicht am eigenen Konto (SK107); Einschalten verlangt Adresse (SK131), Rolle
 * Verwalter oder Admin und ein aktives Konto (SK132). Antwort: die Zeile.
 */
export async function setzeMails(client: Kassenclient, id: string, an: boolean): Promise<NutzerZeile> {
  const { data, error, status } = await client.rpc('nutzer_mails_setzen', { p_profil_id: id, p_an: an })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}

/**
 * Legt eine Testmail in den Postausgang. `kennung` vergibt der Aufrufer
 * (neueKennung()) und haelt sie ueber eine Wiederholung stabil: Dieselbe
 * Kennung trifft in der Datenbank auf on conflict und ergibt
 * `bereitsAngelegt`, statt an der Minutenregel (SK134) zu scheitern. Nur an
 * Empfaenger (SK133), auch an die eigene Zeile.
 */
export async function sendeTestmail(
  client: Kassenclient,
  id: string,
  kennung: string,
): Promise<{ bereitsAngelegt: boolean }> {
  const { data, error, status } = await client.rpc('mail_testmail_senden', { p_profil_id: id, p_kennung: kennung })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  const roh = data as unknown as { bereits_angelegt: boolean }
  return { bereitsAngelegt: roh.bereits_angelegt }
}

/** Macht die gescheiterten Mails der letzten 7 Tage wieder faellig. Ergebnis: ihre Zahl. Nur fuer Admins. */
export async function versucheMailsErneut(client: Kassenclient): Promise<number> {
  const { data, error, status } = await client.rpc('mails_erneut_versuchen')
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return data as number
}

/** Was mail_stoerungen liefert: die Zahl und, seit 20261127120200, das Signal. */
type MailStoerungenRoh = number | { gescheitert: number; versand_steht: boolean }

/**
 * Gescheiterte Mails der letzten 7 Tage und ob der Versand steht. Nur fuer
 * Admins (SK002). Eine Datenbank vor 20261127120200_mail_versand_lauf.sql
 * liefert nur die Zahl; dann gilt der Versand als laufend, wie es diese
 * Fassung nicht messen konnte.
 */
export async function ladeMailStoerungen(client: Kassenclient): Promise<MailStoerungen> {
  const { data, error, status } = await client.rpc('mail_stoerungen')
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  const roh = data as unknown as MailStoerungenRoh
  if (typeof roh === 'number') return { gescheitert: roh, versandSteht: false }
  return { gescheitert: roh.gescheitert, versandSteht: roh.versand_steht }
}
