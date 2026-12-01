// Domaenentypen der Auswertungen und des Monatsabschlusses (F-60 bis F-62,
// F-64, F-68, F-69). src/data/auswertung.ts bezieht diese Typen per
// `import type` — ein seitlicher Import, den der Uebersetzer restlos entfernt.

import type { Anlassart, Entnahmezweck } from '../abschluss/typen'
import type { MonatsberichtDaten } from '../lib/monatsbericht'

// Diese Typen liegen in src/lib/monatsbericht.ts, weil die Funktion
// `mail-versand` (Spez 3.23) den Bericht ebenfalls liest; hier weitergereicht,
// damit kein Aufrufer sich aendert.
export type {
  AuswertungArtikelZeile, AuswertungArtikelGesamt, MonatsberichtWareneingangZeile,
  MonatsberichtKassenabschlussZeile, MonatsberichtBestandsZeile, MonatsberichtZwischenuebergabe,
  MonatsberichtDaten,
} from '../lib/monatsbericht'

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
    /**
     * Die Pauschalen fuer Feiern der Woche (Spez 3.52), gezaehlt nach ihrer
     * Buchungszeit. Das Datum der Feier ist nur eine Angabe.
     */
    pauschaleCent: number
  }
  einkaeufe: WochenEinkauf[]
  einkaeufeSummeCent: number
  laufendOffen: boolean
}
