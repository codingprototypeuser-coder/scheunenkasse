/**
 * Die Bildschirmsaetze der Kasse, einmal fuer Seite, Dialog und Sperrhinweis
 * (Ruling R139). Wortlaut: Entwurf, Abschnitt „Fehler und Leerzustaende“.
 * Saetze mit Geldbetrag stehen NICHT hier — sie sind JSX mit <Betrag>.
 */
export const LADEN_SATZ = 'Die Kasse wird geladen …'
export const LADEFEHLER_TITEL = 'Die Kasse konnte nicht geladen werden'
export const NACHLADEN_SATZ = 'Die Kasse wird neu geladen …'
export const KEINE_KACHEL_TITEL = 'Keine Getränke im Angebot'
export const KEINE_KACHEL_SATZ = 'Es gibt keine aktiven Getränke in einer aktiven Gruppe.'
export const KEIN_PREIS_SATZ = 'Kein Preis hinterlegt'
export const LEERER_BON_SATZ = 'Noch keine Position. Getränk antippen.'
/** „Bon: 5 Getränke“ in der festen Leiste; gezaehlt werden Getraenke, nicht Zeilen (3.94). */
export function bonAnzahlSatz(anzahl: number): string {
  if (anzahl === 0) return 'Bon: leer'
  return anzahl === 1 ? 'Bon: 1 Getränk' : `Bon: ${String(anzahl)} Getränke`
}
export const BUCHT_SATZ = 'Der Bon wird gebucht …'
export const NACHTRAEGLICH_SATZ =
  'Der Verkaufszeitpunkt liegt in einem abgeschlossenen Zeitraum; der Bon ist als nachträglich gekennzeichnet.'
export const SPERRGRUND_PREISE_SATZ = 'Die Preise werden neu geladen …'
export const SPERRGRUND_ARTIKEL_SATZ = 'Die Getränke werden neu geladen …'
export const OHNE_ANTWORT_TITEL = 'Keine Antwort vom Server'
export const OHNE_ANTWORT_SATZ =
  'Der Bon wurde abgeschickt, es kam aber keine Antwort. Bitte erneut senden, es wird nichts doppelt gebucht.'
/** Der Sperrsatz, solange der Bon Positionen traegt und nicht unterwegs ist (3.19). */
export const OFFENER_BON_SATZ = 'Der offene Bon ist noch nicht kassiert und geht dabei verloren.'
export const FREMDE_KENNUNG_SATZ = 'Die Antwort des Servers gehört zu einem anderen Bon.'
export const VERWERFEN_TITEL = 'Bon verwerfen?'
export const VERWERFEN_GEBUCHT_SATZ =
  'Der Bon ist möglicherweise schon gebucht. Verwerfen heißt: nicht noch einmal erfassen.'
export const PREISE_GEAENDERT_TITEL = 'Preise haben sich geändert'
export const PREISE_GEAENDERT_SATZ =
  'Die Preise haben sich geändert, während der Bon offen war. Bitte den Bon prüfen und erneut kassieren.'
export const UHRZEIT_SATZ = 'Bleibt die Meldung, bitte die Uhrzeit des Geräts prüfen.'
export const ARTIKEL_WEG_TITEL = 'Getränk nicht mehr vorhanden'
export const ABGELEHNT_TITEL = 'Buchung abgelehnt'

/** „Pils 0,33 l“ hat keinen Preis mehr und wurde entfernt. */
export function ohnePreisEntferntSatz(name: string): string {
  return `„${name}“ hat keinen Preis mehr und wurde entfernt.`
}

/** „Pils 0,33 l“ gibt es nicht mehr und wurde aus dem Bon entfernt. */
export function artikelWegEntferntSatz(name: string): string {
  return `„${name}“ gibt es nicht mehr und wurde aus dem Bon entfernt.`
}

/** Keine Getraenke zu xyz. */
export function keineTrefferSatz(suche: string): string {
  return `Keine Getränke zu „${suche}“.`
}

/** Bon mit 3 Positionen verwerfen? */
export function verwerfenRueckfrageSatz(anzahl: number): string {
  return anzahl === 1 ? 'Bon mit 1 Position verwerfen?' : `Bon mit ${String(anzahl)} Positionen verwerfen?`
}
