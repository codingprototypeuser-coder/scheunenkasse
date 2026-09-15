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
