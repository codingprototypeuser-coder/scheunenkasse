/**
 * Typen der Loeschuebersicht (Spez 3.89). Sie bilden die Antwort von
 * public.loeschen_vorschau und public.eintrag_loeschen ab, in camelCase.
 */

export type Loeschart = 'abrechnung' | 'inventur' | 'einkauf'

export interface Loeschsperre {
  grund: string
  satz: string
}

export interface LoeschGetraenk {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  bestandHeute: number
  bestandDanach: number
  unterNull: boolean
  preisHeuteCent: number | null
  preisDanachCent: number | null
  preisBleibt: boolean
}

export interface LoeschAbrechnung {
  zeitraumVon: string
  zeitraumBis: string
  anfangsgeldHeuteCent: number
  anfangsgeldDanachCent: number
  bonsImZeitraum: number
  geldeintraegeImZeitraum: number
  tresorCent: number
  bestaetigt: boolean
  mitgezaehlt: boolean
  korrekturen: number
  mails: number
}

export interface LoeschUebersicht {
  art: Loeschart
  id: string
  bezeichnung: string
  loeschbar: boolean
  sperren: Loeschsperre[]
  monate: string[]
  stand: string
  abrechnung: LoeschAbrechnung | null
  getraenke: LoeschGetraenk[]
  ohneAenderung: number
  bezahltAus: 'kasse' | 'tresor' | null
  betragCent: number | null
}

export interface GeloeschterEintrag {
  id: string
  art: Loeschart
  bezeichnung: string
  begruendung: string
  geloeschtVon: string
  geloeschtAm: string
}

/** Fehlercode, wenn eine geloeschte Kennung erneut gebucht wird. */
export const CODE_KENNUNG_GELOESCHT = 'SK164'
