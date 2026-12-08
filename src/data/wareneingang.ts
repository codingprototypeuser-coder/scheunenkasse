// Einkauf: Schreibweg, Lieferungsliste und Bestellvorschlag (F-20 bis F-24).
//
// DER CLIENT WIRD UEBERGEBEN, NIE IMPORTIERT. src/lib/supabase.ts wirft beim
// Auswerten des Moduls ohne Umgebungsvariablen; ein gewoehnliches import zoege
// den Wurf in jeden Vitest-Lauf.
//
// SCHREIBRECHTE GIBT ES NICHT. wareneingang und wareneingang_position tragen
// fuer authenticated kein insert (20260903040000_einkauf.sql:165-174);
// geschrieben wird ausschliesslich ueber public.wareneingang_buchen.
//
// LEERE DATUMSANGABEN WERDEN ZU null. Ein <input type="date"> liefert bei
// leerem Feld die leere Zeichenkette, und PostgREST castet das Argument gegen
// den deklarierten Parametertyp, BEVOR der Funktionsrumpf laeuft — heraus kaeme
// ein englisches 22007 statt der deutschen SK045-Ablehnung.
import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import type { Bestellzeile, Bezahlquelle, EinkaufBeleg, Lieferung, LieferungsFilter } from '../einkauf/typen'
import { zuAppError } from '../lib/errors'

const LIEFERUNG_SPALTEN =
  'id,lieferant_id,lieferdatum,summe_cent,lieferant(name),wareneingang_position(id)'

const VORSCHLAG_SPALTEN =
  'artikel_id,bezeichnung,groesse,bestand,mindestbestand,zielbestand,' +
  'gebinde_groesse,stammdaten_gepflegt,bestellmenge_gebinde,glaeser_je_flasche'

/**
 * Die beiden Rohzeilen von Hand, wie in src/data/kassenabschluss.ts:220-224 —
 * aus zwei unabhaengigen Gruenden:
 *
 *   1. Keine der beiden Spaltenketten ist ein Literal. LIEFERUNG_SPALTEN wird
 *      unten per .replace() zur Laufzeit umgebaut, VORSCHLAG_SPALTEN per + aus
 *      zwei Stuecken. Aus einem select(string) leitet supabase-js keinen
 *      Zeilentyp mit diesen Feldern ab — das gaebe TS2339.
 *   2. Spalten einer SICHT sind im Generator durchweg `| null`
 *      (src/lib/database.types.ts, der Views-Block; alle zehn Spalten von
 *      v_bestellvorschlag stehen dort nullbar, seit Spez 3.78 auch
 *      glaeser_je_flasche), die Zieltypen dagegen nicht — das gaebe TS2322.
 *
 * `as unknown as` ist dafuer die Hauspraezedenz: bargeld, artikel, bestand,
 * kasse, bon und kassenabschluss machen es genauso.
 */
interface LieferungRohzeile {
  id: string
  lieferant_id: string
  lieferdatum: string
  summe_cent: number
  lieferant: { name: string } | null
  wareneingang_position: { id: string }[] | null
}

interface VorschlagRohzeile {
  artikel_id: string
  bezeichnung: string
  groesse: string | null
  bestand: number
  mindestbestand: number
  zielbestand: number
  gebinde_groesse: number
  stammdaten_gepflegt: boolean
  bestellmenge_gebinde: number | null
  glaeser_je_flasche: number
}

/** Leere Zeichenkette heisst "nicht angegeben", nicht "leerer Tag". */
function datumOderNull(wert: string | undefined): string | null {
  return wert !== undefined && wert !== '' ? wert : null
}

type BuchenArgs = Database['public']['Functions']['wareneingang_buchen']['Args']

/**
 * Die Form der jsonb-Antwort. Der Generator kennt nur `Json`, deshalb von
 * Hand gefuehrt — alle vier Schluessel stehen in
 * 20260911040000_rpc_wareneingang_buchen.sql in beiden Rueckgabezweigen.
 */
interface BuchenAntwortRoh {
  wareneingang_id: string
  bereits_gebucht: boolean
  summe_cent: number
  positionen: number
}

/**
 * Vertrag aus 20261125140000_lieferung_packung.sql: `gebindeGroesse` ist die
 * Flaschenzahl je Einheit; null heisst Kastengroesse des Getraenks.
 *
 * Seit 20261129100000_einkauf_pfand_beleg.sql (Spez 3.31): `pfandCent` ist
 * das Pfand der ganzen Position, `leergutCent` das zurueckgegebene Leergut
 * des Einkaufs; null heisst bei beiden „nicht eingetragen“. `artikelnummern`
 * sind die Nummern vom Kassenzettel, leer heisst „keine“.
 *
 * Seit 20261208100100_bezahlt_aus.sql (Spez 3.79): `bezahltAus` sagt, ob der
 * Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. Pflicht und nie
 * null oder '': Ohne gueltigen Wert lehnt wareneingang_buchen einen neuen
 * Beleg mit SK159 ab. Einen schon gebuchten Beleg meldet sie davor als
 * bereits_gebucht zurueck.
 */
export interface BuchenAuftrag {
  wareneingangId: string
  lieferantId: string
  lieferdatum: string
  leergutCent: number | null
  bezahltAus: Bezahlquelle
  positionen: {
    artikelId: string
    anzahlGebinde: number
    preisJeGebindeCent: number
    gebindeGroesse: number | null
    pfandCent: number | null
    artikelnummern: readonly string[]
  }[]
}

export async function bucheWareneingang(client: Kassenclient, auftrag: BuchenAuftrag) {
  // satisfies haelt die Schluesselmenge fest, der Cast ueberbrueckt nur die
  // Nullbarkeit. Ein `?? undefined` schiede aus: PostgREST sucht die Funktion
  // ueber die Argumentnamen, ein weggelassener Parameter traefe gar keine.
  const args = {
    p_wareneingang_id: auftrag.wareneingangId,
    p_lieferant_id: auftrag.lieferantId,
    p_lieferdatum: datumOderNull(auftrag.lieferdatum),
    p_positionen: auftrag.positionen.map((p) => ({
      artikel_id: p.artikelId,
      anzahl_gebinde: p.anzahlGebinde,
      preis_je_gebinde_cent: p.preisJeGebindeCent,
      // JSON-null lehnt die Datenbank mit SK042 ab; ein fehlender Schluessel
      // heisst Kastengroesse des Getraenks. Darum nur setzen, wenn es eine gibt.
      ...(p.gebindeGroesse === null ? {} : { gebinde_groesse: p.gebindeGroesse }),
      // Ebenso: JSON-null beim Pfand lehnt die Datenbank ab, ein fehlender
      // Schluessel heisst „nicht eingetragen“. Eine leere Nummernliste wuerde
      // dort ohnehin zu NULL; sie geht gar nicht erst hinaus.
      ...(p.pfandCent === null ? {} : { pfand_cent: p.pfandCent }),
      ...(p.artikelnummern.length === 0 ? {} : { artikelnummern: [...p.artikelnummern] }),
    })),
    // null ist hier erlaubt und heisst „nicht eingetragen“; der Generator
    // fuehrt den Parameter nur als optionale Zahl, weil er eine Vorgabe hat.
    p_leergut_cent: auftrag.leergutCent,
    // 'kasse' oder 'tresor' (Spez 3.79); der Typ laesst weder null noch '' zu.
    p_bezahlt_aus: auftrag.bezahltAus,
  } satisfies Record<keyof BuchenArgs, unknown>

  const { data, error, status } = await client.rpc(
    'wareneingang_buchen', args as unknown as BuchenArgs)

  // SK-Codes werden NIE uebersetzt — ihre Saetze sind fuer den Tresen
  // geschrieben und werden unveraendert gezeigt.
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as BuchenAntwortRoh
  return {
    wareneingangId: roh.wareneingang_id,
    bereitsGebucht: roh.bereits_gebucht,
    summeCent: roh.summe_cent,
    positionen: roh.positionen,
  }
}

export async function ladeLieferungen(
  client: Kassenclient, filter: LieferungsFilter,
): Promise<Lieferung[]> {
  // Der Artikelfilter laeuft ueber die Einbettung mit !inner, wie der
  // Preislistenfilter in src/data/artikel.ts:232-234. Ohne !inner kaeme jede
  // Lieferung zurueck, nur mit leerem Positions-Array.
  const spalten = filter.artikelId !== undefined && filter.artikelId !== ''
    ? LIEFERUNG_SPALTEN.replace('wareneingang_position(id)', 'wareneingang_position!inner(id,artikel_id)')
    : LIEFERUNG_SPALTEN

  let abfrage = client.from('wareneingang').select(spalten)

  const von = datumOderNull(filter.vonDatum)
  if (von !== null) abfrage = abfrage.gte('lieferdatum', von)

  const bis = datumOderNull(filter.bisDatum)
  if (bis !== null) abfrage = abfrage.lte('lieferdatum', bis)

  if (filter.lieferantId !== undefined && filter.lieferantId !== '') {
    abfrage = abfrage.eq('lieferant_id', filter.lieferantId)
  }
  if (filter.artikelId !== undefined && filter.artikelId !== '') {
    abfrage = abfrage.eq('wareneingang_position.artikel_id', filter.artikelId)
  }

  // Zweitschluessel fuer eine totale Ordnung: zwei Lieferungen desselben Tages
  // kaemen sonst in wechselnder Reihenfolge.
  const { data, error, status } = await abfrage
    .order('lieferdatum', { ascending: false })
    .order('id', { ascending: true })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as LieferungRohzeile[]).map((z) => ({
    id: z.id,
    lieferantId: z.lieferant_id,
    // Ein fehlender Name ist kein Absturz und keine leere Zelle: der
    // Fremdschluessel haengt auf on delete restrict, es KANN ihn nicht geben —
    // ausser die Einbettung wurde weggefiltert.
    lieferantName: z.lieferant?.name ?? 'Unbekanntes Geschäft',
    lieferdatum: z.lieferdatum,
    summeCent: z.summe_cent,
    positionen: z.wareneingang_position?.length ?? 0,
  }))
}

/** Die Rohform der jsonb-Antwort von einkauf_beleg, von Hand gefuehrt wie BuchenAntwortRoh. */
interface EinkaufBelegRoh {
  id: string
  lieferdatum: string
  erfasst_am: string
  geschaeft: string
  person: string
  ware_cent: number
  pfand_cent: number | null
  pfand_unvollstaendig: boolean
  leergut_cent: number | null
  // Seit Spez 3.79; null bei Einkaeufen von vor 3.79.
  bezahlt_aus: Bezahlquelle | null
  positionen: {
    artikel_id: string
    bezeichnung: string
    groesse: string | null
    anzahl_gebinde: number
    gebinde_groesse: number
    preis_je_gebinde_cent: number
    preis_je_flasche_cent: number
    glaeser_je_flasche: number
    preis_je_stueck_cent: number
    pfand_cent: number | null
    artikelnummern: string[] | null
  }[]
}

/**
 * Ein Einkauf mit allem, was gespeichert ist (Spez 3.31); null, wenn es ihn
 * nicht gibt (wie ladeInventurBericht). Ueber die RPC und nicht ueber eine
 * Einbettung: Der Name der Person, die erfasst hat, ist fuer andere Profile
 * sonst still null.
 *
 * Eine Kennung, die keine uuid ist, geht gar nicht erst hinaus: PostgREST
 * castete sie gegen den Parametertyp und antwortete mit einem englischen
 * 22P02. Fuer die Seite ist sie dasselbe wie eine unbekannte Kennung.
 */
export async function ladeEinkaufBeleg(client: Kassenclient, id: string): Promise<EinkaufBeleg | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const { data, error, status } = await client.rpc('einkauf_beleg', { p_wareneingang_id: id })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  if (data === null || data === undefined) return null

  const roh = data as unknown as EinkaufBelegRoh
  return {
    id: roh.id,
    lieferdatum: roh.lieferdatum,
    erfasstAm: roh.erfasst_am,
    geschaeft: roh.geschaeft,
    person: roh.person,
    wareCent: roh.ware_cent,
    pfandCent: roh.pfand_cent,
    pfandUnvollstaendig: roh.pfand_unvollstaendig,
    leergutCent: roh.leergut_cent,
    // null bleibt null ("nicht eingetragen"), nie ein Ersatzwert.
    bezahltAus: roh.bezahlt_aus,
    positionen: roh.positionen.map((p) => ({
      artikelId: p.artikel_id,
      bezeichnung: p.bezeichnung,
      groesse: p.groesse,
      anzahlGebinde: p.anzahl_gebinde,
      gebindeGroesse: p.gebinde_groesse,
      preisJeGebindeCent: p.preis_je_gebinde_cent,
      preisJeFlascheCent: p.preis_je_flasche_cent,
      // Beide von der Datenbank gerechnet (Spez 3.78), nicht hier: Der Preis
      // je Stueck ist derselbe Ausdruck wie die Fortschreibung in
      // wareneingang_buchen, eine zweite Rechnung im Browser liefe auseinander.
      glaeserJeFlasche: p.glaeser_je_flasche,
      preisJeStueckCent: p.preis_je_stueck_cent,
      pfandCent: p.pfand_cent,
      artikelnummern: p.artikelnummern ?? [],
    })),
  }
}

export async function ladeBestellvorschlag(client: Kassenclient): Promise<Bestellzeile[]> {
  const { data, error, status } = await client
    .from('v_bestellvorschlag')
    .select(VORSCHLAG_SPALTEN)
    .order('bezeichnung', { ascending: true })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as VorschlagRohzeile[]).map((z) => ({
    artikelId: z.artikel_id,
    bezeichnung: z.bezeichnung,
    groesse: z.groesse,
    bestand: z.bestand,
    mindestbestand: z.mindestbestand,
    zielbestand: z.zielbestand,
    gebindeGroesse: z.gebinde_groesse,
    stammdatenGepflegt: z.stammdaten_gepflegt,
    // null heisst "nicht berechenbar" und darf nicht zu 0 werden — 0 hiesse
    // "nichts bestellen". Bei einem eingeschenkten Getraenk zaehlt die Sicht
    // hier Flaschen (Spez 3.78).
    bestellmengeGebinde: z.bestellmenge_gebinde,
    glaeserJeFlasche: z.glaeser_je_flasche,
  }))
}
