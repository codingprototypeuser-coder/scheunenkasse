/**
 * Jeder Bildschirmsatz der Abschluss-Detailansicht, an einer Stelle
 * (dieselbe Bauform wie src/bons/saetze.ts und src/kasse/saetze.ts).
 *
 * SAETZE MIT GELDBETRAG STEHEN NICHT HIER — sie sind JSX mit <Betrag>.
 * `formatCent` lebt allein in src/lib/money.ts, und am Bildschirm kommt ein
 * Betrag ausschliesslich ueber <Betrag cent={} />.
 */

import { monatName } from '../lib/datetime'
import type { Bargeldzeile, Entnahmezweck, Korrekturfeld } from './typen'

export const DETAIL_OEFFNEN = 'Ansehen'
export const DETAIL_TITEL = 'Abrechnung'
export const DETAIL_SCHLIESSEN = 'Schließen'
export const DETAIL_LADEN = 'Die Abrechnung wird geladen …'
export const DETAIL_LADEFEHLER_TITEL = 'Die Abrechnung konnte nicht vollständig geladen werden'
export const DETAIL_ERNEUT = 'Erneut versuchen'

export const MERKMAL_KORRIGIERT = 'korrigiert'

export const ZAEHLUNG_TITEL = 'Zählprotokoll'
export const ZAEHLUNG_LEER = 'Zu dieser Abrechnung ist kein Zählprotokoll gespeichert.'

export const BARGELD_TITEL = 'Bargeld in diesem Zeitraum'
export const BARGELD_LEER = 'In diesem Zeitraum wurde noch kein Geld ein- oder ausgetragen.'
export const TRESOR_MARKE = 'übergeben am'

/**
 * Eine negative Uebergabe (F-51): Als Wechselgeld sollte mehr in der Kasse
 * bleiben, als gezaehlt wurde. Der Betrag steht daneben weiter mit Vorzeichen;
 * der Satz sagt, was er bedeutet, und nur das, was die App weiss. Ob jemand
 * das Fehlende aus dem Tresor nachgelegt oder sich verzaehlt hat, weiss sie
 * nicht (sie fuehrt keinen Tresorbestand), deshalb kein „Es kam Geld aus dem
 * Tresor". Sie weiss auch nicht, ob etwas in den Tresor ging: Wurden nur die
 * Einnahmen gezaehlt, lag das Geld wohl dort (Belege KORR A4). Deshalb spricht
 * der Satz von den eingetragenen Zahlen (Entscheidung des Projektinhabers vom
 * 25.11.2026, Spezifikation 3.12).
 */
export const UEBERGABE_NEGATIV_SATZ = 'Nach den eingetragenen Zahlen bleibt nichts für den Tresor. So viel fehlt am Wechselgeld.'

/**
 * Die Zwecke einer Kassen-Entnahme in der Reihenfolge der Auswahl. Der Wert
 * ist der Enum der Datenbank, der Text steht am Bildschirm.
 */
export const ENTNAHMEZWECKE: readonly { wert: Entnahmezweck; text: string }[] = [
  { wert: 'feier', text: 'Feier' },
  { wert: 'baumaterial', text: 'Baumaterial' },
  { wert: 'einkauf', text: 'Einkauf' },
  { wert: 'sonstiges', text: 'Sonstiges' },
]

export function zweckText(zweck: Entnahmezweck): string {
  const treffer = ENTNAHMEZWECKE.find((z) => z.wert === zweck)
  // Der Typ schliesst einen unbekannten Wert aus; die Rueckfalllinie schuetzt
  // nur vor einem neuen Enum-Wert, den dieser Stand noch nicht kennt.
  return treffer === undefined ? zweck : treffer.text
}

/**
 * Die Beschriftung einer Zeile der Bargeldliste.
 *
 * Eine Tresoruebergabe IST entnommenes Geld, aber „Geld entnommen" waere hier
 * die schwaechere Auskunft: Wo das Geld hinging, steht bei ihr fest, und genau
 * das unterscheidet sie von jeder anderen.
 */
export function bargeldbeschriftung(zeile: Bargeldzeile): string {
  if (zeile.uebergebenAm !== null) return 'An den Tresor'
  if (zeile.typ === 'einlage') return 'Geld eingelegt'
  if (zeile.typ === 'entnahme') {
    // Alte Entnahmen tragen keinen Zweck: ohne Mittelpunkt, wie bisher.
    return zeile.zweck === null ? 'Geld entnommen' : `Geld entnommen \u00b7 ${zweckText(zeile.zweck)}`
  }
  return 'Trinkgeld'
}

/**
 * Der Anzahlsatz im Kopf der Abrechnungsseite. Bei genau einem steht die
 * Einzahl: "1 Geldeintraege" las die Handabnahme vom 25.11.2026 am Bildschirm.
 */
export function anzahlImZeitraum(bons: number, geldeintraege: number): string {
  const b = bons === 1 ? '1 Bon' : `${String(bons)} Bons`
  const g = geldeintraege === 1 ? '1 Geldeintrag' : `${String(geldeintraege)} Geldeinträge`
  return `${b} und ${g} in diesem Zeitraum`
}

export const GEGENZEICHNUNG_TITEL = 'Zweite Person'
export const GEGENZEICHNUNG_FEHLT = 'Diese Abrechnung ist noch von keiner zweiten Person bestätigt.'
/**
 * Die zwei Wege zu einer zweiten Person an einer Abrechnung. Beim Abrechnen
 * gewaehlt heisst sie „mitgezaehlt", nachtraeglich im Detail heisst sie
 * „bestaetigt" (Spezifikation 3.0, entschieden 23.11.2026).
 */
export const ZWEITE_PERSON_MITGEZAEHLT = 'Mitgezählt'
export const ZWEITE_PERSON_BESTAETIGT = 'Bestätigt'

export const GEGENZEICHNEN = 'Abrechnung bestätigen'
export const GEGENZEICHNEN_FRAGE_TITEL = 'Diese Abrechnung bestätigen?'
export const GEGENZEICHNEN_JA = 'Ja, bestätigen'
export const GEGENZEICHNEN_NEIN = 'Abbrechen'
export const GEGENZEICHNEN_FEHLER_TITEL = 'Die Abrechnung wurde nicht bestätigt'
/**
 * Die beiden Ausgaenge eines geglueckten Schreibvorgangs, nebeneinander.
 *
 * _FERTIG ist die Ansage des REGELFALLS und keine Zugabe: Am Bildschirm
 * wechselt darunter der Satz von „noch von keiner zweiten Person bestätigt" zu
 * „Bestätigt am …", aber dieser Wechsel steht in keiner Live-Region —
 * wer die Seite hoert, erfuehre vom Gelingen gar nichts. Stilles Gelingen ist
 * so wenig zugelassen wie stilles Scheitern. _SCHON ist die idempotente
 * Antwort derselben Funktion (N-04) und sagt ausdruecklich etwas anderes:
 * nicht „jetzt", sondern „schon vorher".
 */
export const GEGENZEICHNEN_SCHON = 'Diese Abrechnung war bereits von Ihnen bestätigt.'
export const GEGENZEICHNEN_FERTIG = 'Die Abrechnung ist jetzt bestätigt.'
export const GEGENZEICHNEN_EIGENER =
  'Die eigene Abrechnung bestätigt niemand selbst. Das übernimmt ein anderer Verwalter oder Admin.'

/**
 * Die Pflichtbestaetigung (Spezifikation 3.22). BESTAETIGUNG_WARTET ist
 * Marke in der Liste und Ueberschrift des Abschnitts zugleich.
 */
export const BESTAETIGUNG_WARTET = 'Wartet auf Bestätigung'
export const BESTAETIGUNG_WARTET_SATZ =
  'Wartet auf Bestätigung durch einen anderen Verwalter oder Admin.'
export const WARTET_LEER = 'Keine Abrechnung wartet auf Bestätigung.'
export const WARTET_ERKLAERUNG =
  'Die Monatsabrechnung eines Monats lässt sich erst erzeugen, wenn alle seine Abrechnungen bestätigt sind.'
export const MONAT_WARTET_UNGEPRUEFT =
  'Ob in diesem Monat Abrechnungen auf Bestätigung warten, ließ sich gerade nicht prüfen. „Neu erzeugen“ prüft es noch einmal.'

export function wartendeAnzahlSatz(anzahl: number): string {
  return anzahl === 1
    ? '1 Abrechnung wartet auf Bestätigung.'
    : `${String(anzahl)} Abrechnungen warten auf Bestätigung.`
}

/**
 * Wie SK130 aus monatsabschluss_buchen, nur mit dem Monat auf Deutsch statt
 * „In diesem Monat“ (Projektinhaber 27.11.2026): Postgres kennt nur englische
 * Monatsnamen, die Oberflaeche zeigt deutsche. `monat` ist '2026-11'.
 */
export function monatWartetSatz(monat: string, anzahl: number): string {
  const kopf =
    anzahl === 1
      ? `Im ${monatName(monat)} wartet noch 1 Abrechnung auf Bestätigung.`
      : `Im ${monatName(monat)} warten noch ${String(anzahl)} Abrechnungen auf Bestätigung.`
  return `${kopf} Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.`
}

export const KORREKTUR_TITEL = 'Korrekturen'
export const KORREKTUR_LEER = 'Zu dieser Abrechnung gibt es keine Korrektur.'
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
  'Der korrigierte Betrag „In den Tresor“ passt nicht mehr zu „Gezählt“ minus „Bleibt als Wechselgeld in der Kasse“. ' +
  'Das ist erlaubt, wird aber nicht stillschweigend geglättet.'

/**
 * Ein korrigiertes Ist widerspricht dem Zaehlprotokoll — und das ist der
 * Normalfall einer Korrektur, nicht ihr Fehler: Der Admin korrigiert ja
 * gerade, WEIL das Protokoll nicht stimmte.
 */
export const IST_WIDERSPRICHT_PROTOKOLL =
  'Das Zählprotokoll zeigt weiter, was gezählt wurde. Der korrigierte Betrag „Gezählt“ weicht davon ab.'

const FELDNAME: Record<Korrekturfeld, string> = {
  soll_cent: 'Erwartet',
  ist_cent: 'Gezählt',
  uebergabe_cent: 'In den Tresor',
}

/** Der Anzeigename eines Korrekturfeldes. */
export function feldname(feld: Korrekturfeld): string {
  return FELDNAME[feld]
}

/** Die Auswahl im Korrekturformular, in der Reihenfolge des Abschlusses. */
export const KORREKTUR_FELDER: Korrekturfeld[] = ['soll_cent', 'ist_cent', 'uebergabe_cent']
