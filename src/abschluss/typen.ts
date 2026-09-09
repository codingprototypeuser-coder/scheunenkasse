/**
 * Die Domaenentypen des Kassenabschlusses (F-50 bis F-55, Etappe 7).
 *
 * Diese Datei kennt weder React noch die Datenbank. src/data/* bezieht sie
 * per `import type` — ein seitlicher Import, den der Uebersetzer restlos
 * entfernt (CLAUDE.md, Schichtung). Dieselbe Bauform wie src/kasse/typen.ts.
 *
 * ALLE BETRAEGE SIND CENT ALS GANZZAHL. Umgerechnet wird ausschliesslich in
 * src/lib/money.ts, angezeigt ausschliesslich ueber <Betrag cent={} />.
 */

/** Eine Zeile des Zaehlprotokolls (F-51). */
export interface Zaehlzeile {
  stueckelungCent: number
  anzahl: number
}

/** Die Art eines Bargeldvorgangs. Die Richtung steckt im Typ (F-17). */
export type Bargeldtyp = 'einlage' | 'entnahme' | 'trinkgeld'

/** Ein Bargeldvorgang, wie ihn die Liste der laufenden Periode zeigt. */
export interface Bargeldzeile {
  id: string
  typ: Bargeldtyp
  betragCent: number
  gebuchtAm: string
  person: string
  kommentar: string | null
}

/**
 * Der Kopf der Abschlussmaske.
 *
 * OHNE sollCent, UND DAS IST DER PUNKT: Wer den Sollbestand vor dem Zaehlen
 * sieht, zaehlt auf ihn hin, und die Differenz am Ende bedeutete nichts mehr.
 * public.kassenabschluss_periode nennt ihn deshalb nicht, und dieser Typ
 * hat kein Feld, in das er rutschen koennte.
 *
 * hatVorgaenger = false heisst: Die Kasse wurde nie eroeffnet (SK080). Das ist
 * kein Fehler, sondern ein eigener Zustand der Seite.
 */
export interface Periode {
  hatVorgaenger: boolean
  zeitraumVon: string | null
  wechselgeldStartCent: number | null
  anzahlBons: number
  anzahlBargeld: number
}

/** Was public.kassenabschluss_buchen zurueckgibt. */
export interface Abschlussergebnis {
  abschlussId: string
  bereitsGebucht: boolean
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  zeitraumVon: string
  zeitraumBis: string
}

/**
 * Eine Zeile des Verlaufs (F-54).
 *
 * `differenzCent` steht als eigenes Feld da und wird in src/data/ EINMAL
 * gebildet, statt in jeder Anzeige neu: soll_cent und ist_cent liegen seit dem
 * Abschluss unveraenderlich fest, ihre Differenz kann also nicht driften — wohl
 * aber koennte sie an zwei Stellen verschieden geschrieben werden.
 */
export interface Abschlusszeile {
  id: string
  zeitraumVon: string
  zeitraumBis: string
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  gegengezeichnet: boolean
}

/** Eine waehlbare gegenzeichnende Person (F-52). */
export interface Gegenzeichner {
  id: string
  anzeigename: string
}
