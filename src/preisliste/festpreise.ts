import { leseGeldfeld } from '../components/geldwert'

/**
 * Festpreise je Getraenk (Spez 3.54): die Typen der Preisseite und der reine
 * Vergleich zwischen geladenem Stand und den Eingaben.
 *
 * Den STAND rechnet allein die Datenbank (public.festpreise_stand). Diese
 * Datei bestimmt nie, welcher Preis gilt; sie sagt nur, was sich gegenueber
 * dem geladenen Stand geaendert hat.
 */

/** Eine Zeile aus public.festpreise_stand, in Domaenenform. */
export interface FestpreisStand {
  artikelId: string
  /** Der Preis der Liste „Normale Preise“; null heisst: keiner hinterlegt. */
  normalpreisCent: number | null
  /** Der Festpreis dieser Liste; null heisst: es gilt der normale Preis. */
  festpreisCent: number | null
}

/**
 * Eine Zeile des Auftrags an public.festpreise_speichern.
 *
 * preisCent null heisst „Festpreis zuruecknehmen“ (Rueckfall-Eintrag).
 * bisherCent ist der Festpreis, den diese Seite gesehen hat; die Datenbank
 * vergleicht ihn mit ihrem Stand und lehnt bei einer Abweichung ab (SK144).
 */
export interface Festpreisaenderung {
  artikelId: string
  preisCent: number | null
  bisherCent: number | null
}

/**
 * Die Grenzen aus der Formpruefung von public.festpreise_speichern
 * (Migration 20261201150100): '^(0|[1-9][0-9]{0,6})$', also 0 bis 9 999 999.
 * Dieselbe Obergrenze traegt uebernahme.ts fuer Einkaufspreise.
 */
const KLEINSTER_FESTPREIS_CENT = 0
const HOECHSTER_FESTPREIS_CENT = 9_999_999

/**
 * Die Aenderungen gegenueber dem geladenen Stand.
 *
 * VERGLICHEN WERDEN GEPARSTE CENT, NIE DER TEXT: „2“ und „2,00“ gegen 200 sind
 * keine Aenderung. Leer (auch nur Leerzeichen) heisst null, also normaler
 * Preis; „0“ ist ein Preis (kostenlos) und nicht leer. Ein Wert gleich dem
 * normalen Preis ist trotzdem ein Festpreis und wird gesetzt: Er haelt den
 * Preis fest, auch wenn sich der normale spaeter aendert.
 *
 * EIN FEHLENDER SCHLUESSEL IN `eingaben` HEISST UNBERUEHRT, NICHT LEER: Sonst
 * wuerde eine Zeile mit Festpreis zurueckgenommen, ohne dass jemand etwas
 * getippt hat. Schluessel ohne Zeile im Stand werden uebergangen.
 *
 * Die Reihenfolge folgt `stand`, damit Zaehler und Auftrag stabil bleiben.
 * `unlesbar` nennt die artikelIds der Felder, die sich nicht lesen lassen;
 * solange es welche gibt, darf die Seite nicht senden.
 *
 * UNLESBAR HEISST AUCH: AUSSERHALB DESSEN, WAS DIE DATENBANK ANNIMMT.
 * leseGeldfeld laesst ein Minus und alles bis MAX_CENT durch; die
 * Formpruefung von festpreise_speichern nimmt nur 0 bis 9 999 999 ohne
 * Vorzeichen. Ein solcher Wert scheiterte sonst als SK141 („Bitte die Seite
 * neu laden“), Neuladen verwuerfe alle Eingaben, und derselbe Wert scheiterte
 * wieder. Hier faellt er vor dem Senden auf, am Feld. Praezedenz fuer das
 * Minus: Bezahlen.tsx weist `cent < 0` selbst ab.
 */
export function aenderungenAus(
  stand: readonly FestpreisStand[],
  eingaben: Readonly<Record<string, string>>,
): { aenderungen: Festpreisaenderung[]; unlesbar: string[] } {
  const aenderungen: Festpreisaenderung[] = []
  const unlesbar: string[] = []

  for (const zeile of stand) {
    const text = eingaben[zeile.artikelId]
    if (text === undefined) continue

    const gelesen = leseGeldfeld(text)
    if (
      !gelesen.ok ||
      (gelesen.cent !== null &&
        (gelesen.cent < KLEINSTER_FESTPREIS_CENT || gelesen.cent > HOECHSTER_FESTPREIS_CENT))
    ) {
      unlesbar.push(zeile.artikelId)
      continue
    }
    if (gelesen.cent === zeile.festpreisCent) continue

    aenderungen.push({ artikelId: zeile.artikelId, preisCent: gelesen.cent, bisherCent: zeile.festpreisCent })
  }

  return { aenderungen, unlesbar }
}
