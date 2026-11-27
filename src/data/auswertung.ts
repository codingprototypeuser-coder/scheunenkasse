// Auswertungen und Monatsabschluss (F-60 bis F-62, F-64, F-68, F-69).
//
// DER CLIENT WIRD UEBERGEBEN, NIE IMPORTIERT — wie jedes andere Modul in
// src/data/ (Ruling R17).
import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import type {
  AuswertungArtikelZeile, AuswertungArtikelGesamt, Gegenzeichnungsanteil, VerspaeteterBon,
  Monatsabschluss, MonatsberichtDaten, MonatsabschlussAuftrag,
} from '../auswertung/typen'
import type { Anlassart } from '../abschluss/typen'
import { alsBerlinerZeitpunkt } from '../lib/datetime'
import { zuAppError } from '../lib/errors'

export interface AuswertungZeitraum {
  /** Roher datetime-local-Wert, z.B. "2026-09-05T18:00". */
  von: string
  bis: string
}

type ZeitraumArgs = Database['public']['Functions']['auswertung_gegenzeichnung']['Args']

/**
 * Leere Zeichenkette heisst "nicht angegeben", nicht "Mitternacht".
 *
 * Ein leeres <input type="datetime-local"> liefert '', und ohne diese Zeile
 * ginge daraus ' Europe/Berlin' an PostgREST. PostgREST castet das Argument
 * gegen timestamptz, BEVOR der Funktionsrumpf laeuft — heraus kaeme ein
 * englisches 22007 statt des deutschen SK100-Satzes, den die Funktion fuer
 * NULL bereithaelt. Dieselbe Vorsorge wie datumOderNull in
 * src/data/wareneingang.ts: Die Datenschicht verlaesst sich nicht darauf,
 * dass die Seite leere Felder schon abfaengt.
 */
function zeitpunktOderNull(wert: string): string | null {
  return wert === '' ? null : alsBerlinerZeitpunkt(wert)
}

function zeitraumArgs(zeitraum: AuswertungZeitraum): ZeitraumArgs {
  // satisfies haelt die Schluesselmenge fest, der Cast ueberbrueckt nur die
  // Nullbarkeit — im Generator sind beide Parameter nicht-nullbar (Konvention
  // bei returns-table), die Funktion selbst prueft NULL mit SK100. Dieselbe
  // Hauspraezedenz wie bucheWareneingang (src/data/wareneingang.ts).
  const args = {
    p_von: zeitpunktOderNull(zeitraum.von),
    p_bis: zeitpunktOderNull(zeitraum.bis),
  } satisfies Record<keyof ZeitraumArgs, unknown>
  return args as unknown as ZeitraumArgs
}

interface ArtikelJePreislisteRoh {
  artikel_id: string
  artikel_bezeichnung: string
  artikel_groesse: string | null
  preisliste_id: string
  preisliste_bezeichnung: string
  preisliste_ist_standard: boolean
  menge: number
  umsatz_cent: number
  rohertrag_cent: number | null
  rohertrag_unvollstaendig: boolean
}

interface ArtikelJeArtikelRoh {
  artikel_id: string
  artikel_bezeichnung: string
  artikel_groesse: string | null
  menge: number
  umsatz_cent: number
  rohertrag_cent: number | null
  rohertrag_unvollstaendig: boolean
}

function jePreislisteAusRoh(z: ArtikelJePreislisteRoh): AuswertungArtikelZeile {
  return {
    artikelId: z.artikel_id, artikelBezeichnung: z.artikel_bezeichnung, artikelGroesse: z.artikel_groesse,
    preislisteId: z.preisliste_id, preislisteBezeichnung: z.preisliste_bezeichnung,
    preislisteIstStandard: z.preisliste_ist_standard,
    menge: z.menge, umsatzCent: z.umsatz_cent, rohertragCent: z.rohertrag_cent,
    rohertragUnvollstaendig: z.rohertrag_unvollstaendig,
  }
}

function jeArtikelAusRoh(z: ArtikelJeArtikelRoh): AuswertungArtikelGesamt {
  return {
    artikelId: z.artikel_id, artikelBezeichnung: z.artikel_bezeichnung, artikelGroesse: z.artikel_groesse,
    menge: z.menge, umsatzCent: z.umsatz_cent, rohertragCent: z.rohertrag_cent,
    rohertragUnvollstaendig: z.rohertrag_unvollstaendig,
  }
}

export async function ladeAuswertungArtikel(client: Kassenclient, zeitraum: AuswertungZeitraum) {
  const args = zeitraumArgs(zeitraum)

  const [jePreisliste, jeArtikel] = await Promise.all([
    client.rpc('auswertung_artikel_je_preisliste', args),
    client.rpc('auswertung_artikel_je_artikel', args),
  ])

  if (jePreisliste.error !== null && jePreisliste.error !== undefined) {
    throw zuAppError(jePreisliste.error, jePreisliste.status)
  }
  if (jeArtikel.error !== null && jeArtikel.error !== undefined) {
    throw zuAppError(jeArtikel.error, jeArtikel.status)
  }

  return {
    jePreisliste: ((jePreisliste.data ?? []) as unknown as ArtikelJePreislisteRoh[]).map(jePreislisteAusRoh),
    jeArtikel: ((jeArtikel.data ?? []) as unknown as ArtikelJeArtikelRoh[]).map(jeArtikelAusRoh),
  }
}

interface GegenzeichnungRoh {
  anzahl_gesamt: number
  anzahl_gegengezeichnet: number
}

export async function ladeGegenzeichnungsanteil(
  client: Kassenclient, zeitraum: AuswertungZeitraum,
): Promise<Gegenzeichnungsanteil> {
  const { data, error, status } = await client.rpc('auswertung_gegenzeichnung', zeitraumArgs(zeitraum))
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = ((data ?? []) as unknown as GegenzeichnungRoh[])[0]
  return {
    anzahlGesamt: roh?.anzahl_gesamt ?? 0,
    anzahlGegengezeichnet: roh?.anzahl_gegengezeichnet ?? 0,
  }
}

interface VerspaeteterBonRoh {
  bon_id: string
  nummer: number
  jahr: number
  kassiert_am: string
  empfangen_am: string
  /** Postgres interval kommt ueber PostgREST als Text, z.B. "00:45:00". */
  verzug: string
  nachtraeglich: boolean
  nutzer_id: string
  anzeigename: string
}

/**
 * Ein interval-Text von PostgREST in ganze Minuten. Die Funktion
 * auswertung_verspaetete_bons liefert die rohe Differenz
 * empfangen_am - kassiert_am ohne jede Rundung (Migration
 * 20260912220222_auswertung_gegenzeichnung_verspaetung.sql:82), Postgres
 * rendert sie darum je nach Groesse als z.B. "00:45:00", "1 day 00:45:00"
 * oder "2 days" — und fast immer mit einem Sekundenbruchteil, weil
 * kassiert_am vom Geraet kommt (toISOString(), Millisekunden) und
 * empfangen_am von now() (Mikrosekunden): eine exakte Deckung auf die
 * Sekunde waere der Zufall, nicht der Regelfall.
 *
 * Sekunden werden abgeschnitten, nicht gerundet: 30:20 steht als 30 Minuten
 * in der Liste. Die Liste zeigt nur Bons mit MEHR als 30 Minuten Verzug
 * (Filter in der Funktion), eine Zeile "30 Minuten Verzug" darin ist also
 * richtig und nicht widerspruechlich. Diese Zeilen sind der einzige Ort, an
 * dem die Regel steht — die Sekundengruppe der Regex faengt deshalb
 * ausdruecklich nicht ein.
 */
function intervalZuMinuten(wert: string): number {
  const treffer = /^(?:(\d+) days? ?)?(?:(\d+):(\d{2}):(?:\d{2})(?:\.\d+)?)?$/.exec(wert)
  if (treffer === null) {
    // Unbekanntes Format: die Zeile wird trotzdem angezeigt, nur ohne
    // verwertbaren Minutenwert — ein Absturz waere hier die schlechtere Wahl,
    // weil dieselbe Antwort auch die anderen, gueltigen Zeilen traegt.
    console.warn('auswertung_verspaetete_bons: unbekanntes interval-Format', wert)
    return 0
  }
  const [, tage, stunden, minuten] = treffer
  return Number(tage ?? 0) * 1440 + Number(stunden ?? 0) * 60 + Number(minuten ?? 0)
}

export async function ladeVerspaeteteBons(
  client: Kassenclient, zeitraum: AuswertungZeitraum,
): Promise<VerspaeteterBon[]> {
  const { data, error, status } = await client.rpc('auswertung_verspaetete_bons', zeitraumArgs(zeitraum))
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as VerspaeteterBonRoh[]).map((z) => ({
    bonId: z.bon_id,
    nummer: z.nummer,
    jahr: z.jahr,
    kassiertAm: z.kassiert_am,
    empfangenAm: z.empfangen_am,
    verzugMinuten: intervalZuMinuten(z.verzug),
    nachtraeglich: z.nachtraeglich,
    nutzerId: z.nutzer_id,
    anzeigename: z.anzeigename,
  }))
}

interface BerichtDatenRoh {
  schema_version: number
  monat: string
  zeitraum_von: string
  zeitraum_bis: string
  umsatz_gesamt_cent: number
  rohertrag_gesamt_cent: number | null
  rohertrag_gesamt_unvollstaendig: boolean
  umsatz_artikel: ArtikelJePreislisteRoh[]
  rangliste_artikel: ArtikelJeArtikelRoh[]
  wareneingaenge: { wareneingang_id: string; lieferant_bezeichnung: string; lieferdatum: string; summe_cent: number }[]
  kassenabschluesse: {
    kassenabschluss_id: string
    zeitraum_von: string
    zeitraum_bis: string
    soll_cent: number
    ist_cent: number
    differenz_cent: number
    uebergabe_cent: number
    korrigiert: boolean
    gegengezeichnet: boolean
    /** ERST AB schema_version 3 (Ergaenzung 3.10). */
    anlass_art?: string
    anlass_notiz?: string | null
  }[]
  uebergabe_summe_cent: number
  /**
   * ERST AB schema_version 2 (F-57). Eine gespeicherte Fassung 1 kennt diese
   * Schluessel nicht, und der Monatsbericht ist unveraenderlich: Sie bleibt
   * bitgleich, wie sie ist, und muss weiter rendern.
   */
  uebergabe_abschluss_cent?: number
  uebergabe_zwischen_cent?: number
  zwischenuebergaben?: {
    bargeld_bewegung_id: string
    uebergeben_am: string
    gebucht_am: string
    betrag_cent: number
    person: string
    kommentar: string | null
    nachtraeglich: boolean
  }[]
  bestandsveraenderung: { artikel_id: string; artikel_bezeichnung: string; menge_veraendert: number }[]
  hinweise: string[]
}

const ANLASSARTEN: readonly Anlassart[] = ['betrieb', 'probelauf', 'schulung', 'unbekannt']

/**
 * DIE ZWEITE VERSIONSWEICHE (Ergaenzung 3.10). Erst Fassung 3 traegt den
 * Anlass je Abrechnung. Fassung 1 und 2 bleiben ohne, auch wenn ein Schluessel
 * dabeistuende: Ihr Anlass wurde nie festgehalten, und ein Bericht zeigt nie
 * ein Merkmal, das er beim Erzeugen nicht kannte.
 *
 * Ein unbekannter Wert in Fassung 3 kann es nach der Pruefbedingung
 * kassenabschluss_anlass_art_bekannt nicht geben. Kommt er doch, wird er nicht
 * durchgereicht (anlassMitNotiz zeigte sonst „undefined“), sondern als
 * fehlend gelesen, und die Konsole sagt es.
 */
function anlassAusRoh(
  schemaVersion: number,
  art: string | undefined,
  notiz: string | null | undefined,
): { anlassArt: Anlassart | null; anlassNotiz: string | null } {
  if (schemaVersion < 3 || art === undefined) return { anlassArt: null, anlassNotiz: null }
  const bekannt = ANLASSARTEN.find((a) => a === art)
  if (bekannt === undefined) {
    console.warn(`Unbekannter Wert für „Wofür?“ im Monatsbericht: ${art}. Er wird als fehlend gelesen.`)
    return { anlassArt: null, anlassNotiz: null }
  }
  return { anlassArt: bekannt, anlassNotiz: notiz ?? null }
}

/**
 * DIE VERSIONSWEICHE (F-57). Bis Fassung 1 kannte der Bericht genau eine
 * Uebergabesumme, und die stammte ausschliesslich aus den Kassenabschluessen.
 * Fassung 2 zerlegt sie in zwei Teile.
 *
 * FUER EINE ALTE FASSUNG IST uebergabeAbschlussCent = uebergabeSummeCent, und
 * das ist keine Notloesung, sondern die Wahrheit ueber jene Zahl: Zu ihrer
 * Zeit gab es keine Zwischenuebergabe, also bestand die Summe restlos aus dem
 * Abschlussanteil. Die Liste bleibt leer und der Zwischenanteil null.
 *
 * ALTE BERICHTE WERDEN DABEI NICHT RUECKWIRKEND RICHTIG. War eine fruehere
 * Entnahme in Wahrheit eine Uebergabe, bleibt sie es nur im Kommentartext —
 * nicht heilbar und nicht erkennbar. Wer Monate vergleicht, muss das wissen.
 */
function berichtDatenAusRoh(roh: BerichtDatenRoh): MonatsberichtDaten {
  const alt = roh.schema_version < 2

  return {
    schemaVersion: roh.schema_version,
    monat: roh.monat,
    zeitraumVon: roh.zeitraum_von,
    zeitraumBis: roh.zeitraum_bis,
    umsatzGesamtCent: roh.umsatz_gesamt_cent,
    rohertragGesamtCent: roh.rohertrag_gesamt_cent,
    rohertragGesamtUnvollstaendig: roh.rohertrag_gesamt_unvollstaendig,
    umsatzArtikel: roh.umsatz_artikel.map(jePreislisteAusRoh),
    ranglisteArtikel: roh.rangliste_artikel.map(jeArtikelAusRoh),
    wareneingaenge: roh.wareneingaenge.map((w) => ({
      wareneingangId: w.wareneingang_id,
      lieferantBezeichnung: w.lieferant_bezeichnung,
      lieferdatum: w.lieferdatum,
      summeCent: w.summe_cent,
    })),
    kassenabschluesse: roh.kassenabschluesse.map((k) => ({
      kassenabschlussId: k.kassenabschluss_id,
      zeitraumVon: k.zeitraum_von,
      zeitraumBis: k.zeitraum_bis,
      sollCent: k.soll_cent,
      istCent: k.ist_cent,
      differenzCent: k.differenz_cent,
      uebergabeCent: k.uebergabe_cent,
      korrigiert: k.korrigiert,
      gegengezeichnet: k.gegengezeichnet,
      ...anlassAusRoh(roh.schema_version, k.anlass_art, k.anlass_notiz),
    })),
    uebergabeSummeCent: roh.uebergabe_summe_cent,
    uebergabeAbschlussCent: alt
      ? roh.uebergabe_summe_cent
      : (roh.uebergabe_abschluss_cent ?? 0),
    uebergabeZwischenCent: alt ? 0 : (roh.uebergabe_zwischen_cent ?? 0),
    zwischenuebergaben: alt
      ? []
      : (roh.zwischenuebergaben ?? []).map((u) => ({
          bargeldBewegungId: u.bargeld_bewegung_id,
          uebergebenAm: u.uebergeben_am,
          gebuchtAm: u.gebucht_am,
          betragCent: u.betrag_cent,
          person: u.person,
          kommentar: u.kommentar,
          nachtraeglich: u.nachtraeglich,
        })),
    bestandsveraenderung: roh.bestandsveraenderung.map((b) => ({
      artikelId: b.artikel_id,
      artikelBezeichnung: b.artikel_bezeichnung,
      mengeVeraendert: b.menge_veraendert,
    })),
    hinweise: roh.hinweise,
  }
}

interface MonatsabschlussRoh {
  id: string
  monat: string
  version: number
  nutzer_id: string
  bericht_daten: unknown
  begruendung: string | null
  erstellt_am: string
}

function monatsabschlussAusRoh(z: MonatsabschlussRoh): Monatsabschluss {
  return {
    id: z.id,
    monat: z.monat,
    version: z.version,
    nutzerId: z.nutzer_id,
    berichtDaten: berichtDatenAusRoh(z.bericht_daten as BerichtDatenRoh),
    begruendung: z.begruendung,
    erstelltAm: z.erstellt_am,
  }
}

export async function ladeMonatsabschluesse(client: Kassenclient): Promise<Monatsabschluss[]> {
  const { data, error, status } = await client
    .from('monatsabschluss')
    .select('id,monat,version,nutzer_id,bericht_daten,begruendung,erstellt_am')
    .order('monat', { ascending: false })
    .order('version', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as MonatsabschlussRoh[]).map(monatsabschlussAusRoh)
}

export async function ladeMonatsabschluss(client: Kassenclient, id: string): Promise<Monatsabschluss | null> {
  const { data, error, status } = await client
    .from('monatsabschluss')
    .select('id,monat,version,nutzer_id,bericht_daten,begruendung,erstellt_am')
    .eq('id', id)
    .maybeSingle()

  if (error !== null && error !== undefined) throw zuAppError(error, status)
  if (data === null || data === undefined) return null

  return monatsabschlussAusRoh(data as unknown as MonatsabschlussRoh)
}

type BuchenArgs = Database['public']['Functions']['monatsabschluss_buchen']['Args']

/**
 * Erzeugt (oder wiederholt) einen Monatsabschluss ueber monatsabschluss_buchen.
 *
 * MINTET SELBST NIE EINE KENNUNG: auftrag.id ist die vom Aufrufer vergebene
 * Vorgangskennung (neueKennung()) und bleibt ueber Wiederholungen desselben
 * Versuchs unveraendert — genau wie bucheWareneingang es vormacht. Eine neue
 * Kennung hier wuerde bei einer Wiederholung eine zweite, unerwuenschte
 * Fassung anlegen statt die bestehende zu erkennen.
 */
export async function erzeugeMonatsabschluss(
  client: Kassenclient, auftrag: MonatsabschlussAuftrag,
): Promise<{ berichtDaten: MonatsberichtDaten; bereitsGebucht: boolean }> {
  // satisfies haelt die Schluesselmenge fest, der Cast ueberbrueckt nur die
  // Nullbarkeit von p_begruendung (optional in Database[...]['Args'], siehe
  // src/data/wareneingang.ts:91-106 fuer dieselbe Hauspraezedenz).
  const args = {
    p_monatsabschluss_id: auftrag.id,
    p_monat: auftrag.monat,
    p_begruendung: auftrag.begruendung ?? null,
  } satisfies Record<keyof BuchenArgs, unknown>

  const { data, error, status } = await client.rpc(
    'monatsabschluss_buchen', args as unknown as BuchenArgs)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as BerichtDatenRoh & { bereits_gebucht: boolean }
  return {
    berichtDaten: berichtDatenAusRoh(roh),
    bereitsGebucht: roh.bereits_gebucht,
  }
}

/**
 * Wie viele Abrechnungen eines Monats noch auf Bestaetigung warten.
 *
 * Der Client uebergibt '2026-10'; die Zuordnung zum Monat rechnet Postgres
 * (public.abrechnungen_wartend_im_monat), dieselbe wie die Sperre SK130.
 */
export async function zaehleWartendeAbrechnungen(
  client: Kassenclient, monat: string,
): Promise<number> {
  const { data, error, status } = await client.rpc('abrechnungen_wartend_im_monat', {
    p_monat: monat,
  })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return data as unknown as number
}
