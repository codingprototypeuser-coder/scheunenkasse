// Domaenentypen der Auswertungen und des Monatsabschlusses (F-60 bis F-62,
// F-64, F-68, F-69). src/data/auswertung.ts bezieht diese Typen per
// `import type` — ein seitlicher Import, den der Uebersetzer restlos entfernt.

import type { Anlassart, Entnahmezweck } from '../abschluss/typen'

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
  /**
   * Wozu die Abrechnung gehoerte (Ergaenzung 3.10). ERST AB schema_version 3;
   * ein gespeicherter Bericht der Fassung 1 oder 2 kennt ihn nicht und liefert
   * null, nie einen erfundenen Wert. Die Summen zaehlen jeden Anlass mit.
   */
  anlassArt: Anlassart | null
  anlassNotiz: string | null
}

export interface MonatsberichtBestandsZeile {
  artikelId: string
  artikelBezeichnung: string
  mengeVeraendert: number
}

/**
 * Eine Tresoruebergabe waehrend des Monats (F-57) — Geld, das den Kasten
 * verlassen hat, ohne dass ein Kassenabschluss dazwischenlag.
 *
 * Sie traegt BEIDE Zeitpunkte, weil sie auseinanderfallen duerfen: Gezaehlt wird
 * sie zu dem Monat, in dem sie GESCHAH (uebergebenAm), eingetragen kann sie
 * spaeter worden sein.
 */
export interface MonatsberichtZwischenuebergabe {
  bargeldBewegungId: string
  uebergebenAm: string
  gebuchtAm: string
  betragCent: number
  person: string
  kommentar: string | null
  nachtraeglich: boolean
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
  /**
   * Alles, was in diesem Monat in den Tresor ging: die Summe der beiden
   * Teile darunter. Der Schluessel behaelt seinen Namen und seine Bedeutung
   * ueber den Schemawechsel hinweg (F-64).
   */
  uebergabeSummeCent: number
  /**
   * Der Anteil, der beim Zaehlen aus dem Kasten ging — die Zahl, die F-64 bis
   * Fassung 1 allein kannte.
   *
   * DIE BEIDEN TEILE SIND DISJUNKT, und das ist beweisbar: Der Abschlussanteil
   * ist `istCent − wechselgeldRestCent`, und eine Zwischenuebergabe hat den
   * Kasten vor dem Zaehlen verlassen, steckt also nicht in `istCent`.
   *
   * Fuer einen Bericht der Fassung 1 steht hier die volle Summe: Zu seiner Zeit
   * gab es keine Zwischenuebergabe.
   */
  uebergabeAbschlussCent: number
  /** Der Anteil, der zwischendurch in den Tresor ging. Fassung 1: null. */
  uebergabeZwischenCent: number
  /** Leer bei einem Bericht der Fassung 1. */
  zwischenuebergaben: MonatsberichtZwischenuebergabe[]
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

/** Ein abgerechneter Abend in der Wochenuebersicht (korrigierte Werte, nach Abendtag). */
export interface WochenAbend {
  id: string
  /** Kalendertag 'JJJJ-MM-TT' des Abends, nicht des Abrechnens. */
  abendtag: string
  abgeschlossenAm: string
  anlassArt: Anlassart
  anlassNotiz: string | null
  gezaehltVon: string
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  korrigiert: boolean
}

/** Eine Lieferung der Wochenuebersicht; nie Teil einer Geldsumme. */
export interface WochenEinkauf {
  id: string
  lieferdatum: string
  lieferant: string
  summeCent: number
}

/** Abende, Geld und Einkaeufe eines Zeitraums, bei jedem Aufruf neu gerechnet. */
export interface Wochenuebersicht {
  von: string
  bis: string
  abende: WochenAbend[]
  abendSummen: {
    anzahl: number
    sollCent: number
    istCent: number
    differenzCent: number
    uebergabeCent: number
  }
  geld: {
    einlageCent: number
    entnahmeCent: number
    jeZweck: Record<Entnahmezweck, number>
    ohneZweckCent: number
    trinkgeldCent: number
    zwischenuebergabeCent: number
  }
  einkaeufe: WochenEinkauf[]
  einkaeufeSummeCent: number
  laufendOffen: boolean
}
