// Inventur (F-33, F-65): Zaehlvorlage, Buchung, Bericht, Liste und Vergleich.
//
// DER CLIENT WIRD UEBERGEBEN, NIE IMPORTIERT — wie jedes Modul in src/data/
// (Ruling R17). Die einzige Stelle der Anwendung, die inventur_buchen,
// inventur_bericht, inventuren und inventur_vergleich kennt.
import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import type {
  InventurArtikel, InventurAuftrag, InventurBericht, InventurBerichtZeile, InventurBuchung, InventurKopf,
  InventurVergleich, InventurVergleichAbrechnung, InventurVergleichSeite, InventurVergleichZeile, Spanne,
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
      glaeserJeFlasche: z.glaeserJeFlasche,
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

interface SeiteRoh {
  id: string
  gezaehlt_am: string
  person: string
}

interface VergleichZeileRoh {
  artikel_id: string
  bezeichnung: string
  groesse: string | null
  kategorie: string
  gezaehlt_a: boolean
  gezaehlt_b: boolean
  anfang: number
  eingekauft: number
  verkauft: number
  bruch: number
  nachgezaehlt: number
  zwischeninventuren: number
  soll_b: number
  ist_b: number | null
  fehlt_b: number | null
  zeitversatz: number | null
  ungeklaert: number | null
  verbrauch: number | null
  verkauft_cent: number
  eingekauft_cent: number
  ek_cent: number | null
  vk_cent: number | null
  bruch_ek_cent: number | null
  bruch_vk_cent: number | null
  ungeklaert_ek_cent: number | null
  ungeklaert_vk_cent: number | null
  verbrauch_vk_cent: number | null
}

interface AbrechnungRoh {
  id: string
  abendtag: string
  anlass_art: string
  soll_cent: number
  ist_cent: number
  differenz_cent: number
  in_summe: boolean
  markierung: 'bons_vor_anfang' | 'ueber_ende' | null
}

interface VergleichRoh {
  bis: SeiteRoh
  von: SeiteRoh | null
  spanne: Spanne | null
  spanne_verfehlt: boolean
  dauer_minuten: number | null
  zeilen: VergleichZeileRoh[]
  summen: {
    anzahl_nicht_gezaehlt: number
    anzahl_nicht_bewertet: number
    anzahl_zeitversatz: number
    verkauft_cent: number
    eingekauft_cent: number
    verbrauch_vk_cent: number
    abstand_cent: number
    bruch_ek_cent: number
    bruch_vk_cent: number
    ungeklaert_ek_cent: number
    ungeklaert_vk_cent: number
    unvollstaendig: boolean
  }
  kasse: { abrechnungen: AbrechnungRoh[]; summe_differenz_cent: number; anzahl: number } | null
  hinweise: {
    verspaetete_bons_anfang: number
    verspaetete_bons_ende: number
    nachgetragene_einkaeufe_anfang: number
    nachgetragene_einkaeufe_ende: number
    unabgerechnete_bons: number
  } | null
}

function seiteAusRoh(s: SeiteRoh): InventurVergleichSeite {
  return { id: s.id, gezaehltAm: s.gezaehlt_am, person: s.person }
}

function vergleichZeileAusRoh(z: VergleichZeileRoh): InventurVergleichZeile {
  return {
    artikelId: z.artikel_id,
    bezeichnung: z.bezeichnung,
    groesse: z.groesse,
    kategorieName: z.kategorie,
    gezaehltA: z.gezaehlt_a,
    gezaehltB: z.gezaehlt_b,
    anfang: z.anfang,
    eingekauft: z.eingekauft,
    verkauft: z.verkauft,
    bruch: z.bruch,
    nachgezaehlt: z.nachgezaehlt,
    zwischeninventuren: z.zwischeninventuren,
    sollB: z.soll_b,
    istB: z.ist_b,
    fehltB: z.fehlt_b,
    zeitversatz: z.zeitversatz,
    ungeklaert: z.ungeklaert,
    verbrauch: z.verbrauch,
    verkauftCent: z.verkauft_cent,
    eingekauftCent: z.eingekauft_cent,
    ekCent: z.ek_cent,
    vkCent: z.vk_cent,
    bruchEkCent: z.bruch_ek_cent,
    bruchVkCent: z.bruch_vk_cent,
    ungeklaertEkCent: z.ungeklaert_ek_cent,
    ungeklaertVkCent: z.ungeklaert_vk_cent,
    verbrauchVkCent: z.verbrauch_vk_cent,
  }
}

function abrechnungAusRoh(a: AbrechnungRoh): InventurVergleichAbrechnung {
  return {
    id: a.id,
    abendtag: a.abendtag,
    anlassArt: a.anlass_art,
    sollCent: a.soll_cent,
    istCent: a.ist_cent,
    differenzCent: a.differenz_cent,
    inSumme: a.in_summe,
    markierung: a.markierung,
  }
}

type VergleichArgs = Database['public']['Functions']['inventur_vergleich']['Args']

/**
 * Vergleicht zwei Inventuren ueber inventur_vergleich: „bis“ mit „von“ oder
 * mit der Inventur, die eine Spanne vor „bis“ am naechsten liegt. Welche das
 * ist, entscheidet die Datenbank (CLAUDE.md, „Geld und Zeit“); hier wird
 * nichts gerechnet.
 *
 * NUR DIE GEGEBENEN SCHLUESSEL GEHEN HINAUS. Der Typ verlangt genau eines von
 * `von` und `spanne`, aber eine von Hand geschriebene Adresse kann beide oder
 * eine unbekannte Spanne tragen; dann reicht die Seite sie unveraendert durch,
 * und die Datenbank antwortet mit ihrem Satz (SK137). Ein p_von: null neben
 * p_spanne waere dagegen gleichbedeutend mit dem Fehlen und ist es hier auch.
 *
 * null, wenn es eine der Inventuren nicht gibt (wie ladeInventurBericht).
 */
export async function ladeInventurVergleich(
  client: Kassenclient,
  auswahl: { bis: string } & ({ von: string } | { spanne: Spanne }),
): Promise<InventurVergleich | null> {
  const args: VergleichArgs = { p_bis: auswahl.bis }
  if ('von' in auswahl) args.p_von = auswahl.von
  if ('spanne' in auswahl) args.p_spanne = auswahl.spanne

  const { data, error, status } = await client.rpc('inventur_vergleich', args)
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  if (data === null || data === undefined) return null

  const roh = data as unknown as VergleichRoh
  return {
    bis: seiteAusRoh(roh.bis),
    von: roh.von === null ? null : seiteAusRoh(roh.von),
    spanne: roh.spanne,
    spanneVerfehlt: roh.spanne_verfehlt,
    dauerMinuten: roh.dauer_minuten,
    zeilen: roh.zeilen.map(vergleichZeileAusRoh),
    summen: {
      anzahlNichtGezaehlt: roh.summen.anzahl_nicht_gezaehlt,
      anzahlNichtBewertet: roh.summen.anzahl_nicht_bewertet,
      anzahlZeitversatz: roh.summen.anzahl_zeitversatz,
      verkauftCent: roh.summen.verkauft_cent,
      eingekauftCent: roh.summen.eingekauft_cent,
      verbrauchVkCent: roh.summen.verbrauch_vk_cent,
      abstandCent: roh.summen.abstand_cent,
      bruchEkCent: roh.summen.bruch_ek_cent,
      bruchVkCent: roh.summen.bruch_vk_cent,
      ungeklaertEkCent: roh.summen.ungeklaert_ek_cent,
      ungeklaertVkCent: roh.summen.ungeklaert_vk_cent,
      unvollstaendig: roh.summen.unvollstaendig,
    },
    kasse:
      roh.kasse === null
        ? null
        : {
            abrechnungen: roh.kasse.abrechnungen.map(abrechnungAusRoh),
            summeDifferenzCent: roh.kasse.summe_differenz_cent,
            anzahl: roh.kasse.anzahl,
          },
    hinweise:
      roh.hinweise === null
        ? null
        : {
            verspaeteteBonsAnfang: roh.hinweise.verspaetete_bons_anfang,
            verspaeteteBonsEnde: roh.hinweise.verspaetete_bons_ende,
            nachgetrageneEinkaeufeAnfang: roh.hinweise.nachgetragene_einkaeufe_anfang,
            nachgetrageneEinkaeufeEnde: roh.hinweise.nachgetragene_einkaeufe_ende,
            unabgerechneteBons: roh.hinweise.unabgerechnete_bons,
          },
  }
}
