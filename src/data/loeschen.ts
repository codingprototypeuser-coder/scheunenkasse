import type { Kassenclient } from '../lib/supabase'
import { zuAppError } from '../lib/errors'
import { GRENZE_GELOESCHTE } from '../lib/loeschen'
import type {
  GeloeschterEintrag,
  LoeschAbrechnung,
  LoeschGetraenk,
  Loeschart,
  LoeschUebersicht,
  Loeschsperre,
} from '../lib/loeschen'

/**
 * Der Zugriff auf public.loeschen_vorschau, public.eintrag_loeschen und
 * public.geloeschte_eintraege (Spez 3.89). Der Client wird uebergeben.
 *
 * Die Saetze der Fehler (SK160 bis SK165, SK001, SK002) formuliert die
 * Datenbank; zuAppError reicht sie unveraendert durch.
 */

interface GetraenkRoh {
  artikel_id: string
  bezeichnung: string
  groesse: string | null
  bestand_heute: number
  bestand_danach: number
  unter_null: boolean
  preis_heute_cent: number | null
  preis_danach_cent: number | null
  preis_bleibt: boolean
}

interface AbrechnungRoh {
  zeitraum_von: string
  zeitraum_bis: string
  anfangsgeld_heute_cent: number
  anfangsgeld_danach_cent: number
  bons_im_zeitraum: number
  geldeintraege_im_zeitraum: number
  tresor_cent: number
  bestaetigt: boolean
  mitgezaehlt: boolean
  korrekturen: number
  mails: number
}

interface UebersichtRoh {
  art: Loeschart
  id: string
  bezeichnung: string
  loeschbar: boolean
  sperren: Loeschsperre[]
  monate: string[]
  stand: string
  abrechnung: AbrechnungRoh | null
  getraenke: GetraenkRoh[]
  ohne_aenderung: number
  bezahlt_aus: 'kasse' | 'tresor' | null
  betrag_cent: number | null
}

interface EintragRoh {
  id: string
  art: Loeschart
  bezeichnung: string
  begruendung: string
  geloescht_von: string
  geloescht_am: string
}

function getraenkUmsetzen(g: GetraenkRoh): LoeschGetraenk {
  return {
    artikelId: g.artikel_id,
    bezeichnung: g.bezeichnung,
    groesse: g.groesse,
    bestandHeute: g.bestand_heute,
    bestandDanach: g.bestand_danach,
    unterNull: g.unter_null,
    preisHeuteCent: g.preis_heute_cent,
    preisDanachCent: g.preis_danach_cent,
    preisBleibt: g.preis_bleibt,
  }
}

function abrechnungUmsetzen(a: AbrechnungRoh): LoeschAbrechnung {
  return {
    zeitraumVon: a.zeitraum_von,
    zeitraumBis: a.zeitraum_bis,
    anfangsgeldHeuteCent: a.anfangsgeld_heute_cent,
    anfangsgeldDanachCent: a.anfangsgeld_danach_cent,
    bonsImZeitraum: a.bons_im_zeitraum,
    geldeintraegeImZeitraum: a.geldeintraege_im_zeitraum,
    tresorCent: a.tresor_cent,
    bestaetigt: a.bestaetigt,
    mitgezaehlt: a.mitgezaehlt,
    korrekturen: a.korrekturen,
    mails: a.mails,
  }
}

function uebersichtUmsetzen(u: UebersichtRoh): LoeschUebersicht {
  return {
    art: u.art,
    id: u.id,
    bezeichnung: u.bezeichnung,
    loeschbar: u.loeschbar,
    sperren: u.sperren,
    monate: u.monate,
    stand: u.stand,
    abrechnung: u.abrechnung === null ? null : abrechnungUmsetzen(u.abrechnung),
    getraenke: u.getraenke.map(getraenkUmsetzen),
    ohneAenderung: u.ohne_aenderung,
    bezahltAus: u.bezahlt_aus,
    betragCent: u.betrag_cent,
  }
}

/** Die Uebersicht dessen, was ein Loeschen bewirken wuerde. */
export async function ladeLoeschVorschau(
  client: Kassenclient,
  art: Loeschart,
  id: string,
): Promise<LoeschUebersicht> {
  const { data, error, status } = await client.rpc('loeschen_vorschau', { p_art: art, p_id: id })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return uebersichtUmsetzen(data as unknown as UebersichtRoh)
}

/** Loescht den Eintrag; `stand` ist der Stand der zuletzt gezeigten Uebersicht. */
export async function loescheEintrag(
  client: Kassenclient,
  art: Loeschart,
  id: string,
  begruendung: string,
  stand: string,
): Promise<LoeschUebersicht> {
  const { data, error, status } = await client.rpc('eintrag_loeschen', {
    p_art: art,
    p_id: id,
    p_begruendung: begruendung,
    p_stand: stand,
  })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return uebersichtUmsetzen(data as unknown as UebersichtRoh)
}

/** Die Protokollliste, neueste zuerst, hoechstens GRENZE_GELOESCHTE Zeilen (nur Admin). */
export async function ladeGeloeschteEintraege(client: Kassenclient): Promise<GeloeschterEintrag[]> {
  const { data, error, status } = await client.rpc('geloeschte_eintraege', { p_grenze: GRENZE_GELOESCHTE })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return (data as unknown as EintragRoh[]).map((e) => ({
    id: e.id,
    art: e.art,
    bezeichnung: e.bezeichnung,
    begruendung: e.begruendung,
    geloeschtVon: e.geloescht_von,
    geloeschtAm: e.geloescht_am,
  }))
}
