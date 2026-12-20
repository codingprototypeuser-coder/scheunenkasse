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

/** Fehlercode, wenn der Eintrag inzwischen geloescht ist (ein anderer Admin war schneller). */
export const CODE_EINTRAG_FEHLT = 'SK160'

/**
 * Hoechstzahl der Zeilen auf der Seite „Geloeschte Eintraege“. Das Datenmodul
 * uebergibt sie als p_grenze, die Seite nennt sie, sobald sie erreicht ist.
 */
export const GRENZE_GELOESCHTE = 100

/** Feste Hinweissaetze der Loeschuebersicht, wortgleich aus dem Entwurf (Spez 3.89). */
export const HINWEIS_EINKAUF_GELD =
  'Ein Einkauf bucht kein Geld. Wurde dafür Geld entnommen und eingetragen, bleibt dieser Eintrag stehen.'
export const HINWEIS_EINKAUF_PREIS = 'Verkäufe seit diesem Einkauf behalten ihren Einkaufspreis.'
/** Steht im Dialog, sobald bei einem Getraenk der Einkaufspreis bleibt (Entwurf: Verweis auf „Getraenk bearbeiten“). */
export const HINWEIS_PREIS_BLEIBT =
  'Ein Einkaufspreis, der bleibt, lässt sich unter „Getränke“ beim Getränk ändern.'
export const HINWEIS_UNTER_NULL = 'Der Bestand fällt unter null.'
/** Der Satz hinter dem Betrag: der Dialog setzt `<Betrag />` davor. */
export const HINWEIS_TRESOR_REST =
  ' gingen bei dieser Abrechnung in den Tresor. Die App rechnet sie danach wieder zur Kasse. Liegt das Geld wirklich im Tresor, danach als „In den Tresor“ mit dem damaligen Zeitpunkt nachtragen.'
export const NICHT_LOESCHBAR = 'Dieser Eintrag lässt sich nicht löschen.'

export function hinweisMonat(monatText: string): string {
  return `Die Monatsabrechnung ${monatText} ist gespeichert und zeigt diesen Eintrag weiter. Sie lässt sich danach neu erzeugen.`
}
