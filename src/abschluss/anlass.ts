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
  betrieb: 'Betrieb',
  probelauf: 'Probelauf',
  schulung: 'Schulung',
  unbekannt: 'nicht festgehalten',
}
