// Domaenentypen der Nutzerverwaltung (F-03, Etappe 13). src/data/nutzerVerwaltung.ts
// bezieht diese Typen per `import type` — ein seitlicher Import, den der
// Uebersetzer restlos entfernt (CLAUDE.md, Schichtung).

import type { Database } from '../lib/database.types'

/**
 * Dieselbe Ableitung wie in src/data/nutzerProfil.ts — aus dem Schema, nicht
 * abgeschrieben. Hier noch einmal statt importiert, weil src/nutzer/ nichts
 * aus data/ bezieht (Schichtung); beide Aliasse zeigen auf dasselbe Enum.
 */
export type Rolle = Database['public']['Enums']['rolle']

/** Eine Zeile der Nutzerliste, wie nutzer_liste sie liefert und die Schreib-RPCs sie zurueckgeben. */
export interface NutzerZeile {
  id: string
  anzeigename: string
  /** Lokalteil der Kunstadresse, sonst die volle Adresse; null ohne Anmeldekonto (R4, N-09). */
  anmeldename: string | null
  /** Kontaktadresse aus dem Profil (R5), nicht die Anmeldeadresse. */
  email: string | null
  rolle: Rolle
  aktiv: boolean
  kontoVorhanden: boolean
  /** ISO-Zeitstempel der letzten Anmeldung; null heisst: nie (Runbook 1.4). */
  letzteAnmeldung: string | null
  /** Die Zeile des Aufrufers — ohne Handlungen (R2). */
  istIch: boolean
  /**
   * Schalter „E-Mails empfangen“ (Spezifikation 3.23). false auch dann, wenn
   * die Datenbank den Schluessel noch nicht liefert (vor der Migration).
   */
  mailsEmpfangen: boolean
  /** Die juengste Mail an diese Person; null, wenn es noch keine gab. */
  mailLetzte: MailStand | null
  /**
   * Die Kontaktadresse ist bestaetigt (Spezifikation 3.66): per Link oder
   * per eingeloestem Code aus einer Mail. false auch dann, wenn die
   * Datenbank den Schluessel noch nicht liefert, wie bei mailsEmpfangen.
   */
  emailBestaetigt: boolean
  /** Das Konto hat ein Passwort, die Person hat sich also schon einmal angemeldet. false, wenn der Schluessel fehlt. */
  hatPasswort: boolean
}

/**
 * Stand einer Mail im Postausgang, wie private.mail_zustand ihn nennt.
 * `am` ist der letzte Zeitpunkt, an dem sich an der Zeile etwas getan hat;
 * `fehler` der Satz aus letzter_fehler.
 */
export interface MailStand {
  zustand: 'wartet' | 'wiederholt' | 'gescheitert' | 'versendet' | 'verworfen'
  am: string | null
  fehler: string | null
}

/**
 * Was public.mail_stoerungen meldet (Spezifikation 3.23): `gescheitert`
 * Mails der letzten 7 Tage nach fuenf Versuchen; `versandSteht`, wenn eine
 * Mail seit ueber 30 Minuten faellig ist und so lange niemand abgeholt hat
 * (20261127120200_mail_versand_lauf.sql).
 */
export interface MailStoerungen {
  gescheitert: number
  versandSteht: boolean
}

/**
 * Die vier Felder des Anlegen-Formulars (Etappe 15, F-02).
 *
 * `anmeldename` ist die Eingabe, NICHT die fertige Adresse: Ohne @ macht die
 * Datenbank daraus die Kunstadresse, mit @ gilt sie als E-Mail-Adresse — die
 * Rechnung steht in public.nutzer_anlegen und in src/auth/anmeldename.ts,
 * nicht ein drittes Mal hier.
 */
export interface NutzerEntwurf {
  anmeldename: string
  anzeigename: string
  rolle: Rolle
  /** Kontaktadresse des Profils; null heisst "keine". Nicht die Anmeldeadresse. */
  email: string | null
}

/**
 * Liste und Titel der Rollen liegen seit dem 18.09.2026 in src/lib/rollenliste.ts,
 * weil die Hilfeseite sie fuer ihre Rollenmarken braucht und src/hilfe/ nicht
 * nach src/nutzer/ greifen darf (Schichtung). Hier weitergereicht, damit die
 * Nutzerverwaltung ihre Importe behaelt.
 */
export { ROLLEN, ROLLEN_TITEL } from '../lib/rollenliste'

/**
 * Der abgefangene Einmalcode eines Kontos (Etappe 14, F-03).
 *
 * `code === null` ist kein Fehler, sondern der Normalfall vor der ersten
 * Anforderung — und ebenso, nachdem ein Code abgelaufen ist. Die Oberflaeche
 * erkennt daran, dass sie eine Ruecksetzung anfordern muss.
 */
export interface Ruecksetzcode {
  code: string | null
  /** ISO-Zeitstempel; null, wenn kein Code vorliegt. */
  angefordertAm: string | null
  /** ISO-Zeitstempel des Gueltigkeitsendes; null, wenn kein Code vorliegt. */
  gueltigBis: string | null
  /**
   * Anzeigename eines ANDEREN Admins, der diesen Code vor dem laufenden Aufruf
   * schon einmal gelesen hat (R5) — null beim ersten Mal.
   *
   * Den EIGENEN vorherigen Blick filtert bereits der Server heraus: Die Frage
   * ist, ob der Code noch ein Geheimnis zwischen zweien ist, und wer ihn selbst
   * angesehen hat, hat sie nicht verneint. Die Oberflaeche muss deshalb nicht
   * vergleichen — sie zeigt die Warnung, sobald hier etwas steht.
   */
  zuvorGelesenVon: string | null
  /** ISO-Zeitstempel zu `zuvorGelesenVon`. */
  zuvorGelesenAm: string | null
}
