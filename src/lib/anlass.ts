/**
 * Anlass einer Abrechnung (Ergaenzung 3.10) und die Saetze, die ihn nennen.
 *
 * Liegt in lib/, weil src/auswertung/ die Regel fuer den Satz braucht, der
 * Tests und Uebungen im Monatsbericht zaehlt, und src/abschluss/ nicht
 * importieren darf, und weil die Funktion `mail-versand` (Spez 3.23) sie
 * ebenfalls braucht. `istTestOderUebung` behaelt deshalb ein schlichtes
 * string: auswertung/ ruft sie mit `string | null`.
 *
 * GETEILTES MODUL: importiert nur andere geteilte Module, und immer mit
 * Endung `.ts` (siehe scripts/funktion-importe.mjs).
 */

/**
 * Wozu ein Abschluss gehoert. `unbekannt` traegt nur der Altbestand — die RPC
 * weist ihn fuer neue Buchungen mit SK056 ab.
 */
export type Anlassart = 'betrieb' | 'probelauf' | 'schulung' | 'unbekannt'

/**
 * Ob eine Abrechnung ein Test oder eine Uebung war (Ergaenzung 3.10).
 *
 * Ein echter Abend, eine Abrechnung ohne Angabe ('unbekannt') und ein alter
 * Bericht ohne Anlass (null) sind es nicht.
 */
export function istTestOderUebung(art: string | null): boolean {
  return art === 'probelauf' || art === 'schulung'
}

/**
 * Die Anlassarten in der Sprache des Tresens.
 *
 * Liegt in src/lib/ und nicht in src/pages/, weil mehrere Seiten sie
 * brauchen: der Verlauf auf der Abschlussseite und der Detaildialog. Ein
 * Import aus pages/ waere der Schichtung nach verboten (src/abschluss/
 * importiert nur components/ und lib/).
 */
export const ANLASS_NAME: Record<Anlassart, string> = {
  betrieb: 'Echter Abend',
  probelauf: 'Test',
  schulung: 'Übung',
  unbekannt: 'nicht festgehalten',
}

/**
 * Der Anlass mit dem Bildschirmtext der Abrechnungsseite, die Notiz mit
 * Doppelpunkt dahinter. Eine leere Notiz zaehlt als keine. Bildschirm, Druck
 * und CSV der Wochenuebersicht benutzen dieselbe Funktion, damit alle dasselbe
 * sagen.
 */
export function anlassMitNotiz(art: Anlassart, notiz: string | null): string {
  const name = ANLASS_NAME[art]
  const sauber = notiz === null ? '' : notiz.trim()
  return sauber === '' ? name : `${name}: ${sauber}`
}

/**
 * Das Anlassmerkmal einer Abrechnung im Monatsbericht (Ergaenzung 3.10), nach
 * derselben Regel wie der Verlauf der Abrechnungsseite (F-54): Jeder Anlass
 * ausser dem echten Abend wird genannt, mit demselben Wortlaut wie ueberall
 * ("Test: Notiz", "nicht festgehalten"). Der echte Abend ist der Normalfall und
 * bekommt keins, auch nicht mit Notiz; ein alter Bericht ohne Anlass (null)
 * ebenso nicht.
 */
export function anlassMerkmal(art: Anlassart | null, notiz: string | null): string {
  return art === null || art === 'betrieb' ? '' : anlassMitNotiz(art, notiz)
}

/**
 * Die Marke einer Abrechnung, die noch auf die zweite Person wartet
 * (Spezifikation 3.22). Liegt hier, weil Abrechnungsseite und Mail denselben
 * Satz sagen.
 */
export const BESTAETIGUNG_WARTET_SATZ =
  'Wartet auf Bestätigung durch einen anderen Verwalter oder Admin.'
