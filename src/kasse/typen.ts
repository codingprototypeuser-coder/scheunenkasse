import type { AppError } from '../lib/errors'

/**
 * Die Domaenentypen der Kasse. Sie liegen HIER und nicht in src/data/, weil
 * Bausteine in src/kasse/ und die Seite sie brauchen und src/data/ sie nur
 * erzeugt; data/kasse.ts bezieht sie per `import type` (CLAUDE.md, Schichtung).
 */

/** Ein Artikel, wie die Kasse ihn sieht — jeder lesbare, auch der nicht angebotene. */
export interface Kassenartikel {
  id: string
  bezeichnung: string
  groesse: string | null
  kategorieId: string
  kategorieName: string
  kategorieSortierung: number
  menge: number
  /** F-32: menge < mindestbestand. */
  unterMindestbestand: boolean
  /** F-35: menge < 0. */
  negativ: boolean
  /** artikel.aktiv UND kategorie.aktiv — was am Tresen im Angebot ist. */
  angeboten: boolean
}

export interface Standardpreisliste {
  id: string
  bezeichnung: string
}

/**
 * Die gerade aktive Preisliste (F-15, Etappe 10) — Standardliste ODER eine
 * gerade wirksame Sonderliste, wie public.aktuelle_preisliste() sie
 * aufloest. VORGEZOGEN aus Task 4 (dessen Schritt „Standardpreisliste
 * umbenennen" diese Definition sonst erst liefert): src/data/preisliste.ts
 * braucht den Typ schon hier, additiv neben Standardpreisliste — Task 4
 * ersetzt dort NICHT mehr per Umbenennung, sondern entfernt
 * Standardpreisliste und haengt Kassendaten.preisliste um.
 */
export interface AktivePreisliste {
  id: string
  bezeichnung: string
  istStandard: boolean
}

export interface Kassendaten {
  artikel: Kassenartikel[]
  /** Verkaufspreis je Artikelkennung aus der Standardliste; fehlt: kein Preis. */
  preise: Map<string, number>
  preisliste: Standardpreisliste
}

/** Eine Bonposition mit den beim Antippen EINGEFRORENEN Angaben (F-11). */
export interface Position {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  einzelpreisCent: number
  menge: number
}

export interface Bon {
  /** neueKennung() beim Erzeugen; stabil fuer das ganze Leben des Bons (N-04). */
  id: string
  /** Die Standardliste aus der Datenlast, im Bon eingefroren — Behauptung beim Buchen. */
  preislisteId: string
  positionen: Position[]
}

/** Der Auftrag an kassieren, beim ersten „Buchen“ eingefroren und bei jeder Wiederholung unveraendert. */
export interface Auftrag {
  bonId: string
  positionen: { artikelId: string; menge: number }[]
  /** Geraetezeit als ISO-Zeitstempel, EINMAL gezogen (geraetezeitJetzt). */
  kassiertAm: string
  preislisteId: string
  erwarteteSummeCent: number
}

/** Die Antwort von kassieren in Domaenenform (data/kasse.ts uebersetzt). */
export interface Kassenantwort {
  bonId: string
  nummer: number
  jahr: number
  summeCent: number
  preislisteId: string
  nachtraeglich: boolean
  bereitsGebucht: boolean
}

/**
 * Der Buchungsversuch der Seite. `gegebenCent` steht NEBEN dem Auftrag, nicht
 * darin — der Auftrag geht an den Server, der gegebene Betrag nicht (F-12).
 */
export type Versuch =
  | { status: 'ruhe' }
  | { status: 'laeuft'; auftrag: Auftrag; gegebenCent: number | null }
  | { status: 'ohneAntwort'; auftrag: Auftrag; gegebenCent: number | null; fehler: AppError }
  | { status: 'abgelehnt'; fehler: AppError }
