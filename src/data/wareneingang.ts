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
import type { Bestellzeile, Lieferung, LieferungsFilter } from '../einkauf/typen'
import { zuAppError } from '../lib/errors'

const LIEFERUNG_SPALTEN =
  'id,lieferant_id,lieferdatum,summe_cent,lieferant(name),wareneingang_position(id)'

const VORSCHLAG_SPALTEN =
  'artikel_id,bezeichnung,groesse,bestand,mindestbestand,zielbestand,' +
  'gebinde_groesse,stammdaten_gepflegt,bestellmenge_gebinde'

/**
 * Die beiden Rohzeilen von Hand, wie in src/data/kassenabschluss.ts:220-224 —
 * aus zwei unabhaengigen Gruenden:
 *
 *   1. Keine der beiden Spaltenketten ist ein Literal. LIEFERUNG_SPALTEN wird
 *      unten per .replace() zur Laufzeit umgebaut, VORSCHLAG_SPALTEN per + aus
 *      zwei Stuecken. Aus einem select(string) leitet supabase-js keinen
 *      Zeilentyp mit diesen Feldern ab — das gaebe TS2339.
 *   2. Spalten einer SICHT sind im Generator durchweg `| null`
 *      (src/lib/database.types.ts:1056-1081 — der Views-Block; alle neun
 *      Spalten von v_bestellvorschlag stehen dort ab 1068 nullbar), die
 *      Zieltypen dagegen nicht — das gaebe TS2322.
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
 */
export interface BuchenAuftrag {
  wareneingangId: string
  lieferantId: string
  lieferdatum: string
  positionen: {
    artikelId: string
    anzahlGebinde: number
    preisJeGebindeCent: number
    gebindeGroesse: number | null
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
    })),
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
    lieferantName: z.lieferant?.name ?? 'Unbekannter Lieferant',
    lieferdatum: z.lieferdatum,
    summeCent: z.summe_cent,
    positionen: z.wareneingang_position?.length ?? 0,
  }))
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
    // "nichts bestellen".
    bestellmengeGebinde: z.bestellmenge_gebinde,
  }))
}
