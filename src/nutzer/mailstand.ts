// Spalte „Mails“ der Nutzerverwaltung und die Saetze rund um den Postausgang
// (Spezifikation 3.23). Rein und ohne Datenbank: Die Grenze ziehen
// nutzer_mails_setzen (SK107, SK131, SK132) und mail_testmail_senden (SK133,
// SK134). Was hier steht, ist Anzeige, nicht Durchsetzung.

import { formatiereZeitpunkt } from '../lib/datetime'
import type { MailStand, MailStoerungen, NutzerZeile } from './typen'

export const MAILS_SCHALTER = 'E-Mails empfangen'
export const TESTMAIL = 'Testmail senden'
export const TESTMAIL_UNTERWEGS = 'Die Testmail ist unterwegs und kommt in den nächsten Minuten an.'
/**
 * Antwort auf eine Wiederholung, deren erster Versuch die Zeile schon
 * angelegt hatte (on conflict, `bereits_angelegt`). Kein „unterwegs“: Es
 * wurde nichts Neues eingereiht, und die erste Zeile kann laengst versendet
 * oder gescheitert sein; ihren Stand zeigt die Zeile.
 */
export const TESTMAIL_SCHON_ANGELEGT = 'Der erste Versuch hatte die Testmail schon angelegt. Eine zweite entsteht nicht.'
export const MAILS_OHNE_ADRESSE = 'Für Mails fehlt die E-Mail-Adresse.'
export const MAILS_NUR_VERWALTER = 'Mails nur für Verwalter und Admins.'
export const STOERUNG_VERWEIS = 'Den Stand je Person zeigt die Seite „Nutzer“.'
/**
 * Der Kasten auf „Nutzer“. Die Spalte zeigt je Person nur die LETZTE Mail
 * (mail_letzte); eine spaetere, gelungene Testmail verdeckt also eine
 * gescheiterte. Der Satz verspricht deshalb keinen Grund je gezaehlter Mail.
 */
export const STOERUNG_ERNEUT_HINWEIS =
  '„Erneut versuchen“ schickt alle gescheiterten Mails noch einmal. Die Spalte „Mails“ zeigt je Person nur die letzte.'
/**
 * Der Versand steht (versand_steht, 20261127120200_mail_versand_lauf.sql):
 * Eine Mail ist seit ueber 30 Minuten faellig, und so lange hat niemand
 * abgeholt. Kein Fehler einer Adresse, deshalb kein Verweis auf „Nutzer“ und
 * kein „Erneut versuchen“, das hier nichts aendert.
 */
export const VERSAND_STEHT_TITEL = 'Der Mailversand läuft nicht.'
export const VERSAND_STEHT_SATZ =
  'Seit über 30 Minuten wartet eine Mail, ohne dass der Versand sie abholt. Das liegt an der Einrichtung, nicht an den Adressen.'

/**
 * Wie lange die Seite „Abrechnung“ wartet, bevor sie ein gemeldetes
 * versand_steht noch einmal erfragt. Gleich nach „Erneut versuchen“ auf
 * „Nutzer“ sind die Zeilen wieder faellig, waehrend der letzte Lauf noch alt
 * ist: Die Datenbank meldet dann fuer die Sekunden bis zum Abholen „steht“.
 * Ein echter Stillstand dauert mindestens 30 Minuten; 30 Sekunden Warten
 * kosten dort nichts.
 */
export const VERSAND_STEHT_NACHFRAGE_MS = 30_000

/**
 * Die Stoerungen, wobei versand_steht erst gilt, wenn eine zweite Abfrage
 * nach `warten` es bestaetigt; dann zaehlt die zweite Antwort ganz. Ohne
 * versand_steht bleibt es bei einer Abfrage. Ein Fehler der zweiten Abfrage
 * geht an den Aufrufer wie einer der ersten.
 */
export async function bestaetigteStoerungen(
  laden: () => Promise<MailStoerungen>,
  warten: () => Promise<void>,
): Promise<MailStoerungen> {
  const erste = await laden()
  if (!erste.versandSteht) return erste
  await warten()
  return laden()
}

/**
 * Was die Spalte „Mails“ einer Zeile zeigt.
 *
 * DIE REIHENFOLGE IST DIE VORRANGFOLGE: ohne Konto, eigene Zeile,
 * deaktiviert, Benutzer, ohne Adresse, sonst der Schalter. Die eigene Zeile
 * steht vor dem Rest, weil sie den Schalter nie bekommt (SK107, wie bei den
 * anderen Handlungen der Zeile) und trotzdem ihren Stand zeigt.
 */
export type Mailspalte = 'schalter' | 'eigene' | 'ohne_adresse' | 'benutzer' | 'deaktiviert' | 'ohne_konto'

export function mailspalte(z: NutzerZeile): Mailspalte {
  if (!z.kontoVorhanden) return 'ohne_konto'
  if (z.istIch) return 'eigene'
  if (!z.aktiv) return 'deaktiviert'
  if (z.rolle === 'benutzer') return 'benutzer'
  if (z.email === null) return 'ohne_adresse'
  return 'schalter'
}

/**
 * Dieselbe Bedingung wie private.ist_mail_empfaenger: an, aktiv, Verwalter
 * oder Admin, Adresse, Anmeldekonto. Die eigene Zeile zaehlt mit, eine
 * Testmail an sich selbst ist erlaubt. `rolle !== 'benutzer'` statt
 * hatMindestensRolle, weil src/nutzer/ nicht nach src/auth/ greift.
 */
export function istEmpfaenger(z: NutzerZeile): boolean {
  return z.mailsEmpfangen && z.aktiv && z.rolle !== 'benutzer' && z.email !== null && z.kontoVorhanden
}

/** Ein Vorsatz mit dem Grund aus der Datenbank, wo es einen gibt. Der Grund bleibt, wie er dort steht. */
function mitGrund(vorsatz: string, fehler: string | null): string {
  return fehler === null ? `${vorsatz}.` : `${vorsatz}: ${fehler}`
}

/** Der Stand der letzten Mail an eine Person als Satz; null ohne Mail. */
export function mailStandSatz(s: MailStand | null): string | null {
  if (s === null) return null
  switch (s.zustand) {
    case 'versendet':
      return s.am === null ? 'Zuletzt versendet.' : `Zuletzt versendet am ${formatiereZeitpunkt(s.am)}.`
    case 'gescheitert':
      return mitGrund('Letzte Mail nicht zugestellt', s.fehler)
    case 'wiederholt':
      return mitGrund('Letzte Mail noch nicht zugestellt, wird wiederholt', s.fehler)
    case 'wartet':
      return 'Eine Mail wartet auf den Versand.'
    case 'verworfen':
      return mitGrund('Letzte Mail nicht verschickt', s.fehler)
  }
}

export function stoerungSatz(n: number): string {
  return n === 1 ? '1 Mail konnte nicht zugestellt werden.' : `${n} Mails konnten nicht zugestellt werden.`
}

/**
 * Die Antwort auf „Erneut versuchen“. 0 tritt ein, wenn die Zahl im Kasten
 * schon veraltet war (ein anderer Admin war schneller, oder die Zeile ist
 * inzwischen aelter als 7 Tage); „0 Mails werden erneut versucht“ waere dann
 * ein Satz ohne Inhalt.
 */
export function erneutSatz(n: number): string {
  if (n === 0) return 'Es ist keine gescheiterte Mail mehr offen.'
  return n === 1 ? '1 Mail wird erneut versucht.' : `${n} Mails werden erneut versucht.`
}
