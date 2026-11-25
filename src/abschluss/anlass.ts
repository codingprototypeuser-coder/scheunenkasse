import type { Anlassart } from './typen'

/**
 * Die Anlassarten in der Sprache des Tresens.
 *
 * Liegt in src/abschluss/ und nicht in src/pages/, weil beide Seiten sie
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
