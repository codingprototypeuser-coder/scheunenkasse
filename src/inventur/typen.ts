// Domaenentypen der Inventur (F-33, F-65). src/data/inventur.ts bezieht diese
// Typen per `import type` — ein seitlicher Import, den der Uebersetzer restlos
// entfernt (CLAUDE.md, Schichtung).

/** Eine Zeile der Zaehlvorlage: die Maske (mit Soll, R4) und die gedruckte Zaehlliste (ohne Soll, R4). */
export interface InventurArtikel {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  kategorieName: string
  /** Der laufende Bestand beim Laden — die Behauptung, die der Server beim Buchen prueft (R2). */
  sollMenge: number
  /**
   * Glaeser je Flasche (Spez 3.78). 1 = als ganze Flasche verkauft; groesser
   * 1 = eingeschenkt, dann zaehlen sollMenge und die Zaehlung GLAESER.
   */
  glaeserJeFlasche: number
}

/** Eine gezaehlte Zeile, wie sie an inventur_buchen geht. Nur gefuellte Zeilen werden uebertragen (R1). */
export interface InventurZaehlung {
  artikelId: string
  istMenge: number
  sollErwartet: number
}

export interface InventurAuftrag {
  /** Vom Aufrufer vergeben (neueKennung()) und ueber Wiederholungen stabil. */
  id: string
  zaehlungen: InventurZaehlung[]
  bemerkung?: string
}

export interface InventurBuchung {
  bereitsGebucht: boolean
  positionen: number
  bewegungen: number
}

/** Eine Zeile des Inventurberichts. `gezaehlt === false` heisst: alle Mengen null, nicht 0 (F-65). */
export interface InventurBerichtZeile {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  kategorieName: string
  gezaehlt: boolean
  sollMenge: number | null
  istMenge: number | null
  differenz: number | null
  /** null heisst unbekannt — nie 0 (R6). */
  einkaufspreisCent: number | null
  differenzCent: number | null
}

export interface InventurBericht {
  id: string
  gezaehltAm: string
  person: string
  bemerkung: string | null
  anzahlGezaehlt: number
  anzahlNichtGezaehlt: number
  anzahlAbweichungen: number
  /** Summe ueber die Positionen mit bekanntem Preis; daneben das Kennzeichen (R6). */
  bewerteteDifferenzCent: number
  bewertungUnvollstaendig: boolean
  positionen: InventurBerichtZeile[]
}

export interface InventurKopf {
  id: string
  gezaehltAm: string
  person: string
  bemerkung: string | null
  anzahlPositionen: number
  anzahlAbweichungen: number
}

/** Die Spanne der Schnellwahl. Welche Inventur sie trifft, entscheidet die Datenbank. */
export type Spanne = 'woche' | 'monat' | 'jahr'

/** Eine der beiden Inventuren eines Vergleichs. */
export interface InventurVergleichSeite {
  id: string
  gezaehltAm: string
  person: string
}

/**
 * Eine Zeile des Vergleichs (Entwurf 2026-11-29, „Die Rechnung“). Die Mengen
 * von Anfang bis sollB sind immer bekannt (gebucht oder errechnet). Wurde das
 * Getraenk in B nicht gezaehlt, sind istB, fehltB, zeitversatz, ungeklaert und
 * verbrauch null, nie 0 (F-65). Ein Euro-Betrag ist null, wenn er nicht zu
 * bewerten ist (nicht gezaehlt, Zeitversatz) oder der Preis fehlt.
 */
export interface InventurVergleichZeile {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  kategorieName: string
  gezaehltA: boolean
  gezaehltB: boolean
  anfang: number
  eingekauft: number
  verkauft: number
  bruch: number
  nachgezaehlt: number
  zwischeninventuren: number
  sollB: number
  istB: number | null
  fehltB: number | null
  zeitversatz: number | null
  ungeklaert: number | null
  verbrauch: number | null
  verkauftCent: number
  eingekauftCent: number
  ekCent: number | null
  vkCent: number | null
  bruchEkCent: number | null
  bruchVkCent: number | null
  ungeklaertEkCent: number | null
  ungeklaertVkCent: number | null
  verbrauchVkCent: number | null
}

/** Summen ueber die bekannten Betraege; `unvollstaendig` sagt, ob einer am Preis scheiterte. */
export interface InventurVergleichSummen {
  /** Zeilen, die in B nicht gezaehlt wurden. */
  anzahlNichtGezaehlt: number
  /**
   * Zeilen mit Bestand oder Bewegung, die nicht in A und B gezaehlt wurden:
   * Sie fehlen in Verbrauch, Abstand und Ungeklaert in Euro, ohne Zaehlung in B
   * auch im Bruch zum Einkaufspreis (F-65).
   */
  anzahlNichtBewertet: number
  /** Zeilen mit Zeitversatz und Ungeklaert ungleich 0: Sie fehlen nur in Ungeklaert in Euro. */
  anzahlZeitversatz: number
  verkauftCent: number
  eingekauftCent: number
  verbrauchVkCent: number
  /** Verbrauch zum normalen Preis minus verkauft minus Bruch zum normalen Preis, ueber die Zeilen mit bekanntem Verbrauch (Ruling G). */
  abstandCent: number
  bruchEkCent: number
  bruchVkCent: number
  ungeklaertEkCent: number
  ungeklaertVkCent: number
  unvollstaendig: boolean
}

/** Eine Abrechnung im Zeitraum. 'ueber_ende' steht da, zaehlt aber nicht in der Summe. */
export interface InventurVergleichAbrechnung {
  id: string
  /** Kalendertag 'JJJJ-MM-TT', wie in der Wochenuebersicht. */
  abendtag: string
  anlassArt: string
  sollCent: number
  istCent: number
  differenzCent: number
  inSumme: boolean
  markierung: 'bons_vor_anfang' | 'ueber_ende' | null
}

export interface InventurVergleichKasse {
  abrechnungen: InventurVergleichAbrechnung[]
  summeDifferenzCent: number
  /** Abrechnungen in der Summe, ohne die markierte ueber dem Ende. */
  anzahl: number
}

/** Zahlen zu den Raendern, an denen Kasse und Lager auseinanderfallen. */
export interface InventurVergleichHinweise {
  verspaeteteBonsAnfang: number
  verspaeteteBonsEnde: number
  nachgetrageneEinkaeufeAnfang: number
  nachgetrageneEinkaeufeEnde: number
  unabgerechneteBons: number
}

/**
 * Der Vergleich zweier Inventuren. `von === null` heisst: Vor B gibt es keine
 * Inventur. Dann sind dauerMinuten, kasse und hinweise null und die Summen 0;
 * die Seite zeigt einen Satz statt der Nullen.
 */
export interface InventurVergleich {
  bis: InventurVergleichSeite
  von: InventurVergleichSeite | null
  spanne: Spanne | null
  spanneVerfehlt: boolean
  dauerMinuten: number | null
  zeilen: InventurVergleichZeile[]
  summen: InventurVergleichSummen
  kasse: InventurVergleichKasse | null
  hinweise: InventurVergleichHinweise | null
}
