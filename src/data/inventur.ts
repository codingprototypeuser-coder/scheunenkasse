// Inventur (F-33, F-65): Zaehlvorlage, Buchung, Bericht und Liste.
//
// DER CLIENT WIRD UEBERGEBEN, NIE IMPORTIERT — wie jedes Modul in src/data/
// (Ruling R17). Die einzige Stelle der Anwendung, die inventur_buchen,
// inventur_bericht und inventuren kennt.
import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import type {
  InventurArtikel, InventurAuftrag, InventurBericht, InventurBerichtZeile, InventurBuchung, InventurKopf,
} from '../inventur/typen'
import { zuAppError } from '../lib/errors'
import { ladeBestand } from './bestand'

/**
 * Alle AKTIVEN Artikel mit laufendem Bestand — die Vorlage fuer Maske und
 * gedruckte Zaehlliste. Baut auf ladeBestand auf, das `aktiv` bereits
 * mitliefert (Ruling R2 aus Etappe 4): kein zweiter Ladeweg, keine zweite
 * Sortierung.
 *
 * Ein negativer Bestand bleibt negativ (F-35): Genau diese Inventur raeumt
 * ihn auf, und der Server vergleicht beim Buchen gegen den Wert, den die
 * Maske gesehen hat (R2).
 */
export async function ladeZaehlvorlage(client: Kassenclient): Promise<InventurArtikel[]> {
  const bestand = await ladeBestand(client)
  return bestand
    .filter((z) => z.aktiv)
    .map((z) => ({
      artikelId: z.artikelId,
      bezeichnung: z.bezeichnung,
      groesse: z.groesse,
      kategorieName: z.kategorieName,
      sollMenge: z.menge,
    }))
}

type BuchenArgs = Database['public']['Functions']['inventur_buchen']['Args']

interface InventurBuchungRoh {
  bereits_gebucht: boolean
  positionen: number
  bewegungen: number
}

/**
 * Bucht eine Inventur ueber inventur_buchen.
 *
 * KEINE VORPRUEFUNG IM CLIENT: leere Liste, unzulaessige Menge, doppelter
 * oder unbekannter Artikel, veraenderter Bestand — all das prueft die
 * Datenbank und antwortet mit einem deutschen Satz (SK060–SK064), den
 * zuAppError unveraendert durchreicht. SK061 nennt die Artikel namentlich;
 * die Maske zeigt den Satz und vergleicht selbst, welche Soll-Werte sich
 * seit dem Laden geaendert haben (sie parst den Satz nie).
 *
 * Die Schluessel in p_zaehlungen sind snake_case — die RPC liest
 * `e ->> 'artikel_id'`, `e ->> 'ist_menge'`, `e ->> 'soll_erwartet'`.
 * `p_bemerkung` geht als null, nicht als undefined: PostgREST liesse ein
 * fehlendes Feld auf den Default fallen, aber `satisfies` haelt die
 * Schluesselmenge vollstaendig (Hausform aus erzeugeMonatsabschluss).
 */
export async function bucheInventur(client: Kassenclient, auftrag: InventurAuftrag): Promise<InventurBuchung> {
  const args = {
    p_inventur_id: auftrag.id,
    p_zaehlungen: auftrag.zaehlungen.map((z) => ({
      artikel_id: z.artikelId,
      ist_menge: z.istMenge,
      soll_erwartet: z.sollErwartet,
    })),
    p_bemerkung: auftrag.bemerkung ?? null,
  } satisfies Record<keyof BuchenArgs, unknown>

  const { data, error, status } = await client.rpc('inventur_buchen', args as unknown as BuchenArgs)
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as InventurBuchungRoh
  return { bereitsGebucht: roh.bereits_gebucht, positionen: roh.positionen, bewegungen: roh.bewegungen }
}

interface InventurBerichtZeileRoh {
  artikel_id: string
  bezeichnung: string
  groesse: string | null
  kategorie: string
  gezaehlt: boolean
  soll_menge: number | null
  ist_menge: number | null
  differenz: number | null
  einkaufspreis_cent: number | null
  differenz_cent: number | null
}

interface InventurBerichtRoh {
  id: string
  gezaehlt_am: string
  person: string
  bemerkung: string | null
  anzahl_gezaehlt: number
  anzahl_nicht_gezaehlt: number
  anzahl_abweichungen: number
  bewertete_differenz_cent: number
  bewertung_unvollstaendig: boolean
  positionen: InventurBerichtZeileRoh[]
}

function zeileAusRoh(z: InventurBerichtZeileRoh): InventurBerichtZeile {
  return {
    artikelId: z.artikel_id,
    bezeichnung: z.bezeichnung,
    groesse: z.groesse,
    kategorieName: z.kategorie,
    gezaehlt: z.gezaehlt,
    sollMenge: z.soll_menge,
    istMenge: z.ist_menge,
    differenz: z.differenz,
    einkaufspreisCent: z.einkaufspreis_cent,
    differenzCent: z.differenz_cent,
  }
}

/** Der Bericht einer Inventur; null, wenn es sie nicht gibt (wie ladeMonatsabschluss). */
export async function ladeInventurBericht(client: Kassenclient, id: string): Promise<InventurBericht | null> {
  const { data, error, status } = await client.rpc('inventur_bericht', { p_inventur_id: id })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  if (data === null || data === undefined) return null

  const roh = data as unknown as InventurBerichtRoh
  return {
    id: roh.id,
    gezaehltAm: roh.gezaehlt_am,
    person: roh.person,
    bemerkung: roh.bemerkung,
    anzahlGezaehlt: roh.anzahl_gezaehlt,
    anzahlNichtGezaehlt: roh.anzahl_nicht_gezaehlt,
    anzahlAbweichungen: roh.anzahl_abweichungen,
    bewerteteDifferenzCent: roh.bewertete_differenz_cent,
    bewertungUnvollstaendig: roh.bewertung_unvollstaendig,
    positionen: roh.positionen.map(zeileAusRoh),
  }
}

interface InventurKopfRoh {
  id: string
  gezaehlt_am: string
  person: string
  bemerkung: string | null
  anzahl_positionen: number
  anzahl_abweichungen: number
}

/** Alle Inventuren, juengste zuerst — die Funktion sortiert, der Client nicht. */
export async function ladeInventuren(client: Kassenclient): Promise<InventurKopf[]> {
  const { data, error, status } = await client.rpc('inventuren')
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as InventurKopfRoh[]).map((k) => ({
    id: k.id,
    gezaehltAm: k.gezaehlt_am,
    person: k.person,
    bemerkung: k.bemerkung,
    anzahlPositionen: k.anzahl_positionen,
    anzahlAbweichungen: k.anzahl_abweichungen,
  }))
}
