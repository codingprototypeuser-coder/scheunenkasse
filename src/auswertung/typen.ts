// Domaenentypen der Auswertungen und des Monatsabschlusses (F-60 bis F-62,
// F-64, F-68, F-69). src/data/auswertung.ts bezieht diese Typen per
// `import type` — ein seitlicher Import, den der Uebersetzer restlos entfernt.

/** Eine Zeile je Artikel UND Preisliste — F-60. */
export interface AuswertungArtikelZeile {
  artikelId: string
  artikelBezeichnung: string
  artikelGroesse: string | null
  preislisteId: string
  preislisteBezeichnung: string
  /** true, wenn die Preisliste dieser Zeile die Standardliste ist (unveraenderter Wert aus preisliste.ist_standard, fuer die Kopfzeilen-Bildung). */
  preislisteIstStandard: boolean
  menge: number
  umsatzCent: number
  /** null heisst: kein einziger Einstandspreis der Gruppe war bekannt. */
  rohertragCent: number | null
  rohertragUnvollstaendig: boolean
}

/** Dieselben Zahlen, ueber alle Preislisten eines Artikels verdichtet — F-61/F-62. */
export interface AuswertungArtikelGesamt {
  artikelId: string
  artikelBezeichnung: string
  artikelGroesse: string | null
  menge: number
  umsatzCent: number
  rohertragCent: number | null
  rohertragUnvollstaendig: boolean
}

/** F-68. */
export interface Gegenzeichnungsanteil {
  anzahlGesamt: number
  anzahlGegengezeichnet: number
}

/** F-69, inklusive des nachtraeglich-Flags (F-19, Entscheidung 19). */
export interface VerspaeteterBon {
  bonId: string
  nummer: number
  jahr: number
  kassiertAm: string
  empfangenAm: string
  verzugMinuten: number
  nachtraeglich: boolean
  nutzerId: string
  anzeigename: string
}

export interface MonatsberichtWareneingangZeile {
  wareneingangId: string
  lieferantBezeichnung: string
  lieferdatum: string
  summeCent: number
}

export interface MonatsberichtKassenabschlussZeile {
  kassenabschlussId: string
  /**
   * timestamptz-Zeichenketten, deren OFFSET von der Sitzungszone des
   * Schreibers abhaengt (z.B. "+00:00" aus einer UTC-Sitzung) — nie als Text
   * schneiden oder vergleichen, immer ueber formatiereZeitpunkt (parst den
   * Zeitpunkt, nicht den Text).
   */
  zeitraumVon: string
  zeitraumBis: string
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  korrigiert: boolean
  gegengezeichnet: boolean
}

export interface MonatsberichtBestandsZeile {
  artikelId: string
  artikelBezeichnung: string
  mengeVeraendert: number
}

/** Spiegelbild des jsonb-Schemas aus dem Entwurf, Teil 1. */
export interface MonatsberichtDaten {
  schemaVersion: number
  monat: string
  /**
   * timestamptz-Zeichenketten, deren OFFSET von der Sitzungszone des
   * Schreibers abhaengt — siehe Kommentar an
   * MonatsberichtKassenabschlussZeile.zeitraumVon. Nie schneiden, nie als
   * Text vergleichen.
   */
  zeitraumVon: string
  zeitraumBis: string
  umsatzGesamtCent: number
  rohertragGesamtCent: number | null
  rohertragGesamtUnvollstaendig: boolean
  umsatzArtikel: AuswertungArtikelZeile[]
  ranglisteArtikel: AuswertungArtikelGesamt[]
  wareneingaenge: MonatsberichtWareneingangZeile[]
  kassenabschluesse: MonatsberichtKassenabschlussZeile[]
  uebergabeSummeCent: number
  bestandsveraenderung: MonatsberichtBestandsZeile[]
  hinweise: string[]
}

export interface Monatsabschluss {
  id: string
  monat: string
  version: number
  nutzerId: string
  berichtDaten: MonatsberichtDaten
  begruendung: string | null
  erstelltAm: string
}

export interface MonatsabschlussAuftrag {
  /**
   * Vom Aufrufer vergeben (neueKennung()) und ueber Wiederholungen stabil
   * gehalten — erzeugeMonatsabschluss mintet selbst NIE eine Kennung, sonst
   * entstuende bei einer Wiederholung eine zweite, unerwuenschte Fassung.
   */
  id: string
  monat: string
  begruendung?: string
}
