/**
 * Domaenentypen der Bonliste (Etappe 6, F-14).
 *
 * NUR TYPEN. Kein `export const`, kein Laufzeitwert — src/data/bon.ts holt
 * sich diese Datei per `import type`, und CLAUDE.md erlaubt diesen seitlichen
 * Import genau deshalb, weil der Uebersetzer ihn restlos entfernt. Ein `const`
 * entfernt er nicht; er waere der erste seitliche Laufzeitimport des Projekts.
 * BONS_JE_SEITE steht deshalb in src/data/bon.ts.
 *
 * Die Feldnamen sind die des Clients (Kamelhoecker), nicht die der Datenbank.
 * Die Uebersetzung macht src/data/bon.ts an genau einer Stelle.
 */

export type Bonposition = {
  artikelId: string
  menge: number
  einzelpreisCent: number
  artikelBezeichnung: string
  artikelGroesse: string | null
}

export type Bonzeile = {
  id: string
  nummer: number
  jahr: number
  summeCent: number
  kassiertAm: string
  storniertBonId: string | null
  bargeldZurueck: boolean | null
  nachtraeglich: boolean
  positionen: Bonposition[]
}

export type Gegenbonhinweis = {
  id: string
  nummer: number
  jahr: number
  bargeldZurueck: boolean
}

export type Bonseite = {
  zeilen: Bonzeile[]
  gegenbons: Map<string, Gegenbonhinweis>
  weitereMoeglich: boolean
}

export type Stornoauftrag = {
  gegenbonId: string
  bonId: string
  bargeldZurueck: boolean
  storniertAm: string
}

export type Stornoantwort = {
  gegenbonId: string
  nummer: number
  jahr: number
  summeCent: number
  preislisteId: string
  nachtraeglich: boolean
  storniertBonId: string
  bargeldZurueck: boolean
  bereitsGebucht: boolean
}

export type Stornovorgang = { bon: Bonzeile; gegenbonId: string }

export type Stornoversuch =
  | { status: 'ruht' }
  | { status: 'laeuft'; bargeldZurueck: boolean }
  | { status: 'ohneAntwort'; bargeldZurueck: boolean; satz: string }
  | { status: 'abgelehnt'; satz: string }
  | { status: 'erfolg'; originalNummer: number; gegenbonNummer: number }

export type Seitenmeldung =
  | { art: 'ueberholt'; satz: string }
  | { art: 'abgebrochen'; satz: string }
  | { art: 'nachladefehler'; satz: string }
