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

// Bargeldtyp, Entnahmezweck und Anlassart liegen in src/lib/, weil die Funktion
// `mail-versand` (Spez 3.23) sie mitbenutzt; hier nur weitergereicht.
import type { Anlassart } from '../lib/anlass'
import type { Bargeldtyp, Entnahmezweck } from '../lib/bargeldtext'
export type { Anlassart } from '../lib/anlass'
export type { Bargeldtyp, Entnahmezweck } from '../lib/bargeldtext'

/** Eine Zeile des Zaehlprotokolls (F-51). */
export interface Zaehlzeile {
  stueckelungCent: number
  anzahl: number
}

/**
 * Ein Bargeldvorgang, wie ihn die Liste der laufenden Periode zeigt.
 *
 * uebergebenAm IST das Kennzeichen "ging in den Tresor" (F-57). Eine zweite
 * Marke `anTresor` waere dieselbe Aussage doppelt; die Datenbank fuehrt sie
 * aus demselben Grund nicht. nachtraeglich sagt, dass der Zeitpunkt vor dem
 * Beginn der laufenden Periode lag — die Buchung erklaert dann, sie verrechnet
 * nicht.
 */
export interface Bargeldzeile {
  id: string
  typ: Bargeldtyp
  betragCent: number
  gebuchtAm: string
  uebergebenAm: string | null
  nachtraeglich: boolean
  person: string
  kommentar: string | null
  /** Nur bei Kassen-Entnahmen seit der Einfuehrung gesetzt, sonst null. */
  zweck: Entnahmezweck | null
  /**
   * Das Datum der Feier, nur bei Pauschalen gesetzt (Spez 3.52), sonst null.
   * Reine Angabe: Es zaehlt nirgends mit. Soll, Liste und Berichte rechnen
   * die Pauschale nach gebuchtAm.
   */
  feierAm: string | null
}

/**
 * Der Auftrag an public.bargeld_buchen.
 *
 * ALS OBJEKT UND NICHT ALS SECHS STELLUNGSPARAMETER: Zwei benachbarte
 * nullbare Felder (kommentar, uebergebenAm) und zwei Wahrheitswerte in Folge
 * sind genau die Stelle, an der eine vertauschte Reihenfolge stumm durchgeht.
 *
 * uebergebenAm = null heisst "jetzt": Den Zeitpunkt nimmt dann der Server
 * unter der Sperre. Ein Geraetezeitstempel fuer den Normalfall waere ein Hebel
 * auf den Sollbestand.
 */
export interface Bargeldauftrag {
  kennung: string
  typ: Bargeldtyp
  betragCent: number
  kommentar: string | null
  anTresor: boolean
  uebergebenAm: string | null
  /** Pflicht bei Kassen-Entnahmen, bei allem anderen null (SK126/SK127). */
  zweck: Entnahmezweck | null
  /**
   * Nur bei Pauschalen (Spez 3.52), bei allem anderen null (sonst SK089).
   * null heisst auch bei der Pauschale "jetzt": Der Server nimmt dann die
   * Buchungszeit, wie beim unveraenderten Tresorzeitpunkt.
   */
  feierAm: string | null
}

/** Was public.bargeld_buchen zurueckgibt. */
export interface Bargeldergebnis {
  bereitsGebucht: boolean
  uebergebenAm: string | null
  nachtraeglich: boolean | null
  /** Das gespeicherte Datum der Feier; null ausser bei einer frisch gebuchten Pauschale. */
  feierAm: string | null
  warnung: Bargeldwarnung | null
}

/**
 * Die eine Warnung, die ein Bargeldvorgang tragen kann: Der Zeitpunkt der
 * Uebergabe faellt in einen Monat, fuer den schon ein Bericht vorliegt. Der
 * Bericht ist unveraenderlich und enthaelt diese Uebergabe dauerhaft nicht.
 */
export type Bargeldwarnung = 'monat_bereits_abgeschlossen'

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
 * Eine Zeile des Verlaufs (F-54) — gelesen aus public.v_kassenabschluss_stand.
 *
 * `differenzCent` KOMMT AUS DER DATENBANK und wird hier nicht mehr gebildet.
 * Bis Etappe 7 stand die Subtraktion in src/data/, mit der Begruendung, soll
 * und ist laegen unveraenderlich fest und koennten nicht driften. Genau diese
 * Praemisse hebt die Admin-Korrektur auf (F-53): Sobald es einen korrigierten
 * Stand gibt, gaebe es die Rechnung zweimal — einmal hier auf den Rohwerten,
 * einmal in der Sicht auf den korrigierten.
 *
 * Die Felder mit `korrigiert` im Namen tragen OHNE Korrektur den
 * Ursprungswert. `korrigiert` sagt, ob ueberhaupt eine vorliegt.
 */
export interface Abschlusszeile {
  id: string
  nutzerId: string
  zeitraumVon: string
  zeitraumBis: string
  abgeschlossenAm: string
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  wechselgeldStartCent: number
  wechselgeldRestCent: number
  sollKorrigiertCent: number
  istKorrigiertCent: number
  uebergabeKorrigiertCent: number
  differenzKorrigiertCent: number
  korrigiert: boolean
  gegengezeichnet: boolean
  gegenzeichnerId: string | null
  gegengezeichnetAm: string | null
  /** Die Abrechnung muss von einem anderen Verwalter oder Admin bestaetigt werden. */
  bestaetigungPflichtig: boolean
  bestaetigtVon: string | null
  bestaetigtAm: string | null
  /** gegengezeichnetAm !== null || bestaetigtAm !== null: „mit zweiter Person“. */
  mitZweiterPerson: boolean
  anlassArt: Anlassart
  anlassNotiz: string | null
}

/** Eine waehlbare gegenzeichnende Person (F-52). */
export interface Gegenzeichner {
  id: string
  anzeigename: string
}

/** Das Feld, das eine Admin-Korrektur betrifft (F-53). Kein Freitext. */
export type Korrekturfeld = 'soll_cent' | 'ist_cent' | 'uebergabe_cent'

/** Ein Korrektureintrag, wie die Detailansicht ihn zeigt (F-53). */
export interface Korrektur {
  id: string
  nutzerId: string
  feld: Korrekturfeld
  wertCent: number
  begruendung: string
  erstelltAm: string
}

/**
 * Was die Detailansicht zusaetzlich zur Verlaufszeile braucht.
 *
 * Die Zeile selbst kommt als Prop aus der Liste und wird NICHT noch einmal
 * gelesen — es gibt genau einen Leseweg auf den Abschluss, und das ist die
 * Sicht hinter dem Verlauf.
 *
 * HEISST `Detaildaten` UND NICHT `Abschlussdetail`: So heisst die Komponente,
 * und die importiert diesen Typ. Zwei gleiche Namen in einer Datei sind kein
 * Geschmacksfehler, sondern ein Uebersetzungsfehler.
 */
export interface Detaildaten {
  zaehlung: Zaehlzeile[]
  korrekturen: Korrektur[]
}

/**
 * Eine Person an einem Abschluss (F-52, F-53) — gelesen aus
 * public.abschluss_beteiligte.
 *
 * BLEIBT EIN EIGENER TYP NEBEN `Gegenzeichner`, obwohl beide dieselbe Form
 * haben. `Gegenzeichner` beantwortet "wer darf jetzt unterschreiben" und ist
 * auf aktive Konten gefiltert; `Beteiligter` beantwortet "wer hat etwas
 * getan" und darf genau das NICHT sein — sonst verschwaende der Name einer
 * Person, deren Konto inzwischen gesperrt wurde (N-09). Die beiden Typen
 * zusammenzulegen waere der Griff, der diesen Filter zurueckholt.
 */
export interface Beteiligter {
  id: string
  anzeigename: string
}

/**
 * Was public.kassenabschluss_gegenzeichnen zurueckgibt.
 *
 * `bereitsGezeichnet` behaelt seinen Namen, auch wenn die Nachbarfelder
 * `gegengezeichnet` und `gegengezeichnetAm` heissen: Er spiegelt den
 * jsonb-Schluessel `bereits_gezeichnet` der Datenbankfunktion und die
 * Hausform `bereits_gebucht` aus `bargeld_buchen`.
 */
export interface Gegenzeichnungsergebnis {
  abschlussId: string
  bereitsGezeichnet: boolean
  bestaetigtAm: string
}

/** Was public.kassenabschluss_korrigieren zurueckgibt. */
export interface Korrekturergebnis {
  korrekturId: string
  abschlussId: string
  bereitsGebucht: boolean
  feld: Korrekturfeld
  wertCent: number
  erstelltAm: string
}
