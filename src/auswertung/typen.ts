// Domaenentypen der Auswertungen und des Monatsabschlusses (F-60 bis F-62,
// F-64, F-68, F-69). src/data/auswertung.ts bezieht diese Typen per
// `import type` — ein seitlicher Import, den der Uebersetzer restlos entfernt.

import type { Anlassart, Entnahmezweck } from '../abschluss/typen'
import type { Bezahlquelle } from '../einkauf/typen'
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

/**
 * Ein Einkauf der Wochenuebersicht, nach seinem Einkaufstag. Er fliesst in
 * keine Geldsumme der Kasse (geld): bezahltAus sagt nur, woher das Geld kam.
 * Die Entnahme dafuer bucht man selbst, und gebucht steht sie unter
 * geld.jeZweck.einkauf. Alle Betraege rechnet die Datenbank
 * (private.einkauf_zeilen, Spez 3.79); null heisst "nicht eingetragen" bzw.
 * "nicht ausrechenbar", nie 0.
 */
export interface WochenEinkauf {
  id: string
  lieferdatum: string
  lieferant: string
  /** Der Warenwert (wareneingang.summe_cent), ohne Pfand und Leergut. */
  summeCent: number
  /** Summe des Pfands der Positionen; null, wenn an keiner Position eines steht. */
  pfandCent: number | null
  /** An mindestens einer Position ist kein Pfand eingetragen. */
  pfandUnvollstaendig: boolean
  /** Leergut zurueck; null = nicht eingetragen. */
  leergutCent: number | null
  /**
   * Ware + Pfand - Leergut, nur wenn Pfand (an jeder Position) und Leergut
   * eingetragen sind, sonst null. Darf negativ sein (mehr Leergut zurueck
   * als Ware und Pfand).
   */
  bezahltCent: number | null
  /** Woher das Geld kam; null = nicht eingetragen (Einkauf von vor 3.79). */
  bezahltAus: Bezahlquelle | null
}

/**
 * Die Summen ueber die Einkaeufe des Zeitraums (private.einkauf_summen,
 * Spez 3.79). Eine Summe, in die ein unbekannter Wert gehoerte, ist null statt
 * einer stillen Teilsumme; die Zaehler sagen, bei wie vielen Einkaeufen etwas
 * fehlt. Ohne Einkauf in einer Gruppe (leerer Zeitraum, kein Einkauf aus der
 * Kasse) ist die Summe 0, nicht null.
 *
 * ACHTUNG: pfandUnvollstaendig ist hier eine ZAHL (Einkaeufe mit Luecke im
 * Pfand), am einzelnen WochenEinkauf dagegen ein Wahrheitswert.
 */
export interface WochenEinkaufSummen {
  /** Zahl der Einkaeufe im Zeitraum. */
  anzahl: number
  /** Summe der Warenwerte; gleich einkaeufeSummeCent. */
  wareCent: number
  /** null, sobald bei einem Einkauf das Pfand unvollstaendig ist. */
  pfandCent: number | null
  /** Zahl der Einkaeufe mit unvollstaendigem Pfand. */
  pfandUnvollstaendig: number
  /** null, sobald bei einem Einkauf das Leergut fehlt. */
  leergutCent: number | null
  /** Zahl der Einkaeufe ohne eingetragenes Leergut. */
  leergutFehlt: number
  /** null, sobald bei einem Einkauf bezahltCent null ist. */
  bezahltCent: number | null
  /** Zahl der Einkaeufe ohne ausrechenbares bezahltCent. */
  bezahltUnbekannt: number
  /** Bezahlt aus der Kasse; null, sobald ein Kasse-Einkauf kein bezahltCent hat. */
  bezahltKasseCent: number | null
  /** Bezahlt aus dem Tresor; null, sobald ein Tresor-Einkauf kein bezahltCent hat. */
  bezahltTresorCent: number | null
  /** Zahl der Einkaeufe ohne bezahltAus (von vor 3.79); sie stehen in keinem der beiden Toepfe. */
  ohneBezahltAus: number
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
  /** Summe der Warenwerte (wie bis 3.78); dieselbe Zahl wie einkaeufeSummen.wareCent. */
  einkaeufeSummeCent: number
  /** Seit Spez 3.79: Warenwert, Pfand, Leergut, Bezahlt und die Aufteilung Kasse/Tresor. */
  einkaeufeSummen: WochenEinkaufSummen
  laufendOffen: boolean
}
