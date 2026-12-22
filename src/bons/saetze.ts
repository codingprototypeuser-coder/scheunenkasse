/**
 * Jeder Bildschirmsatz der Bonliste, an einer Stelle (Ruling R139).
 *
 * SAETZE MIT GELDBETRAG STEHEN NICHT HIER — sie sind JSX mit <Betrag>.
 * `formatCent` lebt allein in src/lib/money.ts, und am Bildschirm kommt ein
 * Betrag ausschliesslich ueber <Betrag cent={} />, das JSX zurueckgibt und
 * keine Zeichenkette. Deshalb steht der Ja-Knopf des Storno-Dialogs hier in
 * zwei Stuecken.
 */

export const LADEN_SATZ = 'Bons werden geladen …'

export const LEER_TITEL = 'Noch keine Bons'
export const LEER_SATZ = 'Sobald an der Kasse gebucht wird, erscheinen die Bons hier.'

export const KEIN_TREFFER_TITEL = 'Kein Treffer'
export function keinTrefferSatz(nummer: number): string {
  return `Zu der Bonnummer ${nummer} gibt es keinen Bon. Bitte die Nummer prüfen.`
}

export const LADEFEHLER_TITEL = 'Die Bons konnten nicht geladen werden'
export const NEU_LADEN = 'Liste neu laden'

export const SUCHFELD_BESCHRIFTUNG = 'Bonnummer'
export const SUCHFELD_PRUEFSATZ = 'Bitte eine Bonnummer eingeben.'
export const SUCHEN = 'Suchen'
export const ALLE_ZEIGEN = 'Alle zeigen'
export const WEITERE_LADEN = 'Weitere laden'

/** Nur unter 48rem, wo der Knopf erst nach einem Tipp dasteht (Spez 3.99). */
export const ANTIPPEN_SATZ = 'Bon antippen, um ihn zurückzunehmen.'

export const STORNIEREN = 'Bon zurücknehmen'
export const DIALOG_TITEL = 'Bon zurücknehmen?'
export const BARGELD_FRAGE = 'Ist das Geld zurückgegeben worden?'
// Zwei Stuecke, weil der Betrag dazwischen als <Betrag> steht.
export const JA_VORNE = 'Ja, '
export const JA_HINTEN = ' zurückgegeben'
export const NEIN = 'Nein, es lag nie Geld dafür in der Kasse'
export const ZURUECK = 'Zurück'

export const OHNE_ANTWORT_TITEL = 'Keine Antwort vom Server'
export const OHNE_ANTWORT_SATZ =
  'Die Rücknahme wurde vielleicht schon gebucht. Ein zweiter Versuch erzeugt keinen zweiten Rücknahme-Bon.'
export const ERNEUT_SENDEN = 'Rücknahme erneut senden'

export const ABGEBROCHEN_TITEL = 'Rücknahme unterbrochen'
export const ABGEBROCHEN_SATZ =
  'Die Rücknahme wurde vielleicht schon gebucht. Bitte die Liste neu laden, die Zeile zeigt, ob sie angekommen ist.'

export const NACHLADEFEHLER_TITEL = 'Weitere Bons konnten nicht geladen werden'
export const UEBERHOLT_TITEL = 'Die Rücknahme kam zu spät'
export const ABGELEHNT_TITEL = 'Rücknahme abgelehnt'

export const ERFOLG_TITEL = 'Bon zurückgenommen'
export function erfolgSatz(originalNummer: number, gegenbonNummer: number): string {
  return `Bon ${originalNummer} zurückgenommen. Der Rücknahme-Bon hat die Nummer ${gegenbonNummer}.`
}

export const MERKMAL_GEGENBON = 'Rücknahme-Bon'
export function merkmalStorniert(gegenbonNummer: number, bargeldZurueck: boolean): string {
  return `Zurückgenommen mit Bon ${gegenbonNummer} · ${bargeldZurueck ? 'Geld zurückgegeben' : 'Fehlbuchung'}`
}
