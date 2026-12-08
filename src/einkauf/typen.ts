// Domaenentypen des Einkaufs (F-20 bis F-24).
//
// Eigener Ordner wie src/kasse/, src/bons/ und src/abschluss/: Die
// Erfassungsmaske traegt Zustandslogik (eine wachsende Positionsliste), und
// die gehoert neben die Typen und nicht in die Seite. src/data/wareneingang.ts
// bezieht sie per `import type` — ein seitlicher Import, den der Uebersetzer
// restlos entfernt.

/** Eine Zeile der Lieferungsliste (F-23). */
export interface Lieferung {
  id: string
  lieferantId: string
  lieferantName: string
  /** Kalendertag als '2026-09-11'. Ein date, kein Zeitstempel. */
  lieferdatum: string
  summeCent: number
  /**
   * Die Zahl der Positionen des Belegs — ABER unter gesetztem Artikelfilter
   * nur die Positionen MIT DIESEM ARTIKEL. Dieselbe Einbettung filtert und
   * zaehlt: `!inner` macht aus ihr einen Join, und `.eq()` auf
   * `wareneingang_position.artikel_id` schliesst die uebrigen Positionszeilen
   * mit aus (siehe src/data/artikel.ts:203-221). Ein Lieferschein mit fuenf
   * Positionen steht dann mit "1" neben seiner VOLLEN Summe. Die Spalte sagt
   * das deshalb hin: unter Artikelfilter heisst ihr Kopf "Positionen mit
   * diesem Artikel", damit niemand Positionszahl und Belegsumme miteinander
   * verrechnet. Getrennt gezaehlt wird bewusst nicht — zwei Aliasse auf
   * dieselbe Beziehung sind im Haus ohne Vorbild und riskieren PGRST201.
   */
  positionen: number
}

/** Eine Position im Beleg eines Einkaufs (Spez 3.31). */
export interface EinkaufBelegPosition {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  anzahlGebinde: number
  /** Flaschen je Einheit ZUM ZEITPUNKT DES EINKAUFS (Schnappschuss, F-21). */
  gebindeGroesse: number
  preisJeGebindeCent: number
  /**
   * Preis je FLASCHE, kaufmaennisch gerundet von der Datenbank (F-21). Bei
   * einem eingeschenkten Getraenk ist das nicht der Einkaufspreis am
   * Getraenk; der gilt je Glas und steht in preisJeStueckCent.
   */
  preisJeFlascheCent: number
  /**
   * Glaeser je Flasche ZUM ZEITPUNKT DES EINKAUFS (Schnappschuss wie
   * gebindeGroesse, Spez 3.78). 1 = als ganze Flasche verkauft.
   */
  glaeserJeFlasche: number
  /**
   * Preis je Stueck im Bestand (je Glas, wenn eingeschenkt), kaufmaennisch
   * gerundet von der Datenbank mit demselben Ausdruck wie die Fortschreibung
   * in wareneingang_buchen (Spez 3.78). Bei glaeserJeFlasche = 1 gleich
   * preisJeFlascheCent.
   */
  preisJeStueckCent: number
  /** Pfand der ganzen Position; null = nicht eingetragen. */
  pfandCent: number | null
  /** Die Nummern vom Kassenzettel; leer = keine. */
  artikelnummern: string[]
}

/**
 * Woher das Geld fuer einen Einkauf kam (Spez 3.79, wareneingang.bezahlt_aus):
 * aus der Kasse oder aus dem Tresor. Fuer einen neuen Einkauf Pflicht
 * (wareneingang_buchen meldet sonst SK159); bei Einkaeufen von vor 3.79 steht
 * NULL ("nicht eingetragen"), deshalb tragen die Lesetypen `| null` dazu.
 * Ein Einkauf legt keine Entnahme an: Die bucht man weiter selbst.
 */
export type Bezahlquelle = 'kasse' | 'tresor'

/** Ein Einkauf mit allem, was gespeichert ist (Spez 3.31, einkauf_beleg). */
export interface EinkaufBeleg {
  id: string
  /** Kalendertag als '2026-09-11'. */
  lieferdatum: string
  /** Zeitpunkt des Speicherns. */
  erfasstAm: string
  geschaeft: string
  person: string
  /** summe_cent: Anzahl mal Preis ueber alle Positionen, ohne Pfand und Leergut. */
  wareCent: number
  /** Summe des eingetragenen Pfands; null, wenn an keiner Position eines steht. */
  pfandCent: number | null
  /** An mindestens einer Position ist kein Pfand eingetragen. */
  pfandUnvollstaendig: boolean
  /** null = nicht eingetragen. */
  leergutCent: number | null
  /** Woher das Geld kam (Spez 3.79); null = nicht eingetragen (Einkauf von vor 3.79). */
  bezahltAus: Bezahlquelle | null
  positionen: EinkaufBelegPosition[]
}

/** Die drei Filter aus F-23. Eine leere Angabe heisst "nicht filtern". */
export interface LieferungsFilter {
  vonDatum?: string
  bisDatum?: string
  lieferantId?: string
  artikelId?: string
}

/**
 * Eine Zeile des Bestellvorschlags (F-24), gespeist aus
 * `v_bestellvorschlag`.
 *
 * Der Typgenerator deklariert alle zehn Spalten der Sicht als nullbar, weil
 * Postgres fuer eine Sicht grundsaetzlich kein `not null` meldet. Fachlich
 * nullbar sind nur `groesse` und `bestellmengeGebinde` (Letzteres ist `null`,
 * wenn die Stammdaten nicht taugen — das ist die Aussage, kein Fehler). Diese
 * Verengung wird EINMAL hier festgeschrieben; Aufgabe 4 faltet beim
 * Uebertragen von der generierten Zeile auf diesen Typ, und danach streut
 * niemand mehr `?? 0` durch die Anzeige.
 */
export interface Bestellzeile {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  bestand: number
  mindestbestand: number
  zielbestand: number
  gebindeGroesse: number
  /** false heisst: Zielbestand nicht gepflegt, bestellmengeGebinde ist null. */
  stammdatenGepflegt: boolean
  /**
   * Einheiten zum Bestellen: Kaesten oder Kartons bei ganzen Flaschen,
   * FLASCHEN bei einem eingeschenkten Getraenk (glaeserJeFlasche > 1; die
   * Sicht teilt durch gebindeGroesse * glaeserJeFlasche, und gebindeGroesse
   * ist dort 1). bestand, mindestbestand und zielbestand bleiben in Stueck,
   * also in Glaesern.
   */
  bestellmengeGebinde: number | null
  /** Glaeser je Flasche (Spez 3.78); 1 = als ganze Flasche verkauft. */
  glaeserJeFlasche: number
}

/** Die Einheit, in der eine Position gezaehlt und bepreist wird. */
export type Einheit =
  | { art: 'kasten' }
  | { art: 'flasche' }
  | { art: 'packung'; groesse: number | null } // null = Feld leer oder keine ganze Zahl

/** Eine Position in der Erfassungsmaske, noch nicht gebucht. */
export interface ErfassungsPosition {
  /** Nur fuer den React-Schluessel; die Datenbank sieht ihn nie. */
  zeilenId: string
  artikelId: string | null
  anzahlGebinde: number | null
  preisJeGebindeCent: number | null
  einheit: Einheit
  /**
   * Das Pfand der ganzen Zeile in Cent (Spez 3.31), nicht je Einheit: Die
   * Uebernahme eines Kassenzettels fasst Zeilen centgenau zusammen, ein Pfand
   * je Einheit verlangte dort eine Division. null heisst „nicht eingetragen“,
   * 0 heisst „kein Pfand“; die Datenbank haelt beides auseinander.
   */
  pfandCent: number | null
}

export interface PositionenZustand {
  positionen: ErfassungsPosition[]
  /** Laeuft hoch und vergibt zeilenId — kein crypto.randomUUID je Zeile. */
  naechsteZeile: number
}

export type PositionenAktion =
  | { art: 'hinzufuegen' }
  | { art: 'entfernen'; zeilenId: string }
  | { art: 'artikelSetzen'; zeilenId: string; artikelId: string | null }
  | { art: 'anzahlSetzen'; zeilenId: string; anzahl: number | null }
  | { art: 'preisSetzen'; zeilenId: string; preisCent: number | null }
  | { art: 'pfandSetzen'; zeilenId: string; pfandCent: number | null }
  | { art: 'einheitSetzen'; zeilenId: string; einheit: Einheit }
  | { art: 'leeren' }
  // Die Uebernahme eines Kassenzettels (kassenzettel/uebernahme.ts) ersetzt
  // die ganze Liste; naechsteZeile ist der Zaehler, den sie danach erwartet.
  | { art: 'ersetzen'; positionen: ErfassungsPosition[]; naechsteZeile: number }
