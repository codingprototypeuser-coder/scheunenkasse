/**
 * Jeder Bildschirmsatz der Abschluss-Detailansicht, an einer Stelle
 * (dieselbe Bauform wie src/bons/saetze.ts und src/kasse/saetze.ts).
 *
 * SAETZE MIT GELDBETRAG STEHEN NICHT HIER — sie sind JSX mit <Betrag>.
 * `formatCent` lebt allein in src/lib/money.ts, und am Bildschirm kommt ein
 * Betrag ausschliesslich ueber <Betrag cent={} />.
 */

import type { Bargeldzeile, Korrekturfeld } from './typen'

export const DETAIL_OEFFNEN = 'Ansehen'
export const DETAIL_TITEL = 'Kassenabschluss'
export const DETAIL_SCHLIESSEN = 'Schließen'
export const DETAIL_LADEN = 'Der Abschluss wird geladen …'
export const DETAIL_LADEFEHLER_TITEL = 'Der Abschluss konnte nicht vollständig geladen werden'
export const DETAIL_ERNEUT = 'Erneut versuchen'

export const MERKMAL_KORRIGIERT = 'korrigiert'

export const ZAEHLUNG_TITEL = 'Zählprotokoll'
export const ZAEHLUNG_LEER = 'Zu diesem Abschluss ist kein Zählprotokoll gespeichert.'

export const BARGELD_TITEL = 'Bargeld in diesem Zeitraum'
export const BARGELD_LEER = 'In diesem Zeitraum wurde kein Bargeldvorgang gebucht.'
export const TRESOR_MARKE = 'übergeben am'

/**
 * Die Beschriftung einer Zeile der Bargeldliste.
 *
 * Eine Tresoruebergabe IST eine Entnahme, aber „Entnahme" waere hier die
 * schwaechere Auskunft: Wo das Geld hinging, steht bei ihr fest, und genau das
 * unterscheidet sie von jeder anderen.
 */
export function bargeldbeschriftung(zeile: Bargeldzeile): string {
  if (zeile.uebergebenAm !== null) return 'An den Tresor'
  if (zeile.typ === 'einlage') return 'Einlage'
  if (zeile.typ === 'entnahme') return 'Entnahme'
  return 'Trinkgeld'
}

export const GEGENZEICHNUNG_TITEL = 'Gegenzeichnung'
export const GEGENZEICHNUNG_FEHLT = 'Dieser Abschluss ist nicht gegengezeichnet.'
export const GEGENZEICHNEN = 'Gegenzeichnen'
export const GEGENZEICHNEN_FRAGE_TITEL = 'Diesen Abschluss gegenzeichnen?'
export const GEGENZEICHNEN_JA = 'Ja, gegenzeichnen'
export const GEGENZEICHNEN_NEIN = 'Abbrechen'
export const GEGENZEICHNEN_FEHLER_TITEL = 'Der Abschluss wurde nicht gegengezeichnet'
/**
 * Die beiden Ausgaenge eines geglueckten Schreibvorgangs, nebeneinander.
 *
 * _FERTIG ist die Ansage des REGELFALLS und keine Zugabe: Am Bildschirm
 * wechselt darunter der Satz von „ist nicht gegengezeichnet" zu
 * „Gegengezeichnet am …", aber dieser Wechsel steht in keiner Live-Region —
 * wer die Seite hoert, erfuehre vom Gelingen gar nichts. Stilles Gelingen ist
 * so wenig zugelassen wie stilles Scheitern. _SCHON ist die idempotente
 * Antwort derselben Funktion (N-04) und sagt ausdruecklich etwas anderes:
 * nicht „jetzt", sondern „schon vorher".
 */
export const GEGENZEICHNEN_SCHON = 'Dieser Abschluss war bereits von Ihnen gegengezeichnet.'
export const GEGENZEICHNEN_FERTIG = 'Der Abschluss ist jetzt gegengezeichnet.'
export const GEGENZEICHNEN_EIGENER =
  'Den eigenen Abschluss zeichnet niemand gegen — dafür braucht es eine zweite Person.'

export const KORREKTUR_TITEL = 'Korrekturen'
export const KORREKTUR_LEER = 'Zu diesem Abschluss gibt es keine Korrektur.'
export const KORREKTUR_STAND_TITEL = 'Korrigierter Stand'
export const KORREKTUR_EINTRAGEN = 'Korrektur eintragen'
export const KORREKTUR_FELD_BESCHRIFTUNG = 'Betroffenes Feld'
export const KORREKTUR_WERT_BESCHRIFTUNG = 'Neuer Wert'
export const KORREKTUR_MINUS = 'Minusbetrag'
export const KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG = 'Begründung (Pflicht)'
export const KORREKTUR_BEGRUENDUNG_HINWEIS =
  'Mindestens zehn Zeichen. Sie wird auch von der Person gelesen, die gezählt hat.'
export const KORREKTUR_SPEICHERN = 'Korrektur speichern'
export const KORREKTUR_FEHLER_TITEL = 'Die Korrektur wurde nicht gespeichert'
export const KORREKTUR_SCHON = 'Diese Korrektur war bereits gespeichert.'
/** Der Regelfall, angesagt — siehe den Absatz an GEGENZEICHNEN_FERTIG. */
export const KORREKTUR_FERTIG = 'Die Korrektur ist gespeichert.'

/**
 * Der Satz, der eine verletzte Uebergabeformel benennt (F-53).
 *
 * uebergabe_cent = ist_cent - wechselgeld_rest_cent ist eine Bedingung auf der
 * TABELLENZEILE und sieht keine Korrekturzeile. Wer Ist korrigiert, ohne die
 * Uebergabe mitzukorrigieren, laesst beide auseinanderlaufen. Erzwungen wird
 * das nicht — gezeigt schon.
 */
export const UEBERGABE_LAEUFT_AUSEINANDER =
  'Der korrigierte Übergabebetrag passt nicht mehr zu Ist minus Wechselgeldrest. ' +
  'Das ist erlaubt, wird aber nicht stillschweigend geglättet.'

/**
 * Ein korrigiertes Ist widerspricht dem Zaehlprotokoll — und das ist der
 * Normalfall einer Korrektur, nicht ihr Fehler: Der Admin korrigiert ja
 * gerade, WEIL das Protokoll nicht stimmte.
 */
export const IST_WIDERSPRICHT_PROTOKOLL =
  'Das Zählprotokoll zeigt weiter, was gezählt wurde. Der korrigierte Ist-Bestand weicht davon ab.'

const FELDNAME: Record<Korrekturfeld, string> = {
  soll_cent: 'Sollbestand',
  ist_cent: 'Ist-Bestand',
  uebergabe_cent: 'Übergabe',
}

/** Der Anzeigename eines Korrekturfeldes. */
export function feldname(feld: Korrekturfeld): string {
  return FELDNAME[feld]
}

/** Die Auswahl im Korrekturformular, in der Reihenfolge des Abschlusses. */
export const KORREKTUR_FELDER: Korrekturfeld[] = ['soll_cent', 'ist_cent', 'uebergabe_cent']
