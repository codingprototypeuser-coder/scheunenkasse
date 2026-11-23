import type {
  Bonposition,
  Bonseite,
  Bonzeile,
  Gegenbonhinweis,
  Stornoantwort,
  Stornoauftrag,
} from '../bons/typen'
import { zuAppError } from '../lib/errors'
import type { Kassenclient } from '../lib/supabase'

/**
 * Leseseite und Storno der Bonliste (Etappe 6, F-14).
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts).
 * Die Domaenentypen kommen per `import type` aus src/bons/typen.ts — der
 * einzige erlaubte Import von data/ nach bons/ (CLAUDE.md, Schichtung).
 *
 * BONS_JE_SEITE steht HIER und nicht in typen.ts: Ein `const` ist ein
 * Laufzeitwert, und die Erlaubnis fuer den seitlichen Import beruht darauf,
 * dass der Uebersetzer ihn restlos entfernt.
 */
export const BONS_JE_SEITE = 50

/**
 * einstandspreis_cent fehlt ABSICHTLICH. Die Spalte ist fuer authenticated
 * nicht vergeben (20260903030000_bon.sql:480-489), damit eine Tresenkraft
 * nicht ueber den Bon die Marge jedes Artikels liest. Der erzeugte Typ kennt
 * sie trotzdem — er sagt, was es GIBT, nicht, was man DARF.
 */
const BONZEILE_SPALTEN =
  'id,nummer,jahr,summe_cent,kassiert_am,storniert_bon_id,bargeld_zurueck,nachtraeglich,' +
  'bon_position(artikel_id,menge,einzelpreis_cent,artikel(bezeichnung,groesse))'

const GEGENBON_SPALTEN = 'id,nummer,jahr,bargeld_zurueck,storniert_bon_id'

type BonzeileRoh = {
  id: string
  nummer: number
  jahr: number
  summe_cent: number
  kassiert_am: string
  storniert_bon_id: string | null
  bargeld_zurueck: boolean | null
  nachtraeglich: boolean
  bon_position: {
    artikel_id: string
    menge: number
    einzelpreis_cent: number
    artikel: { bezeichnung: string; groesse: string | null } | null
  }[]
}

type GegenbonRoh = {
  id: string
  nummer: number
  jahr: number
  bargeld_zurueck: boolean | null
  storniert_bon_id: string | null
}

function zuBonposition(roh: BonzeileRoh['bon_position'][number]): Bonposition {
  return {
    artikelId: roh.artikel_id,
    menge: roh.menge,
    einzelpreisCent: roh.einzelpreis_cent,
    // Der Artikel kann fehlen, wenn die Einbettung ihn nicht mitbringt; ein
    // Bericht ohne Artikelnamen waere unbrauchbar, ein Absturz waere schlimmer.
    artikelBezeichnung: roh.artikel?.bezeichnung ?? 'Unbekanntes Getränk',
    artikelGroesse: roh.artikel?.groesse ?? null,
  }
}

function zuBonzeile(roh: BonzeileRoh): Bonzeile {
  return {
    id: roh.id,
    nummer: roh.nummer,
    jahr: roh.jahr,
    summeCent: roh.summe_cent,
    kassiertAm: roh.kassiert_am,
    storniertBonId: roh.storniert_bon_id,
    bargeldZurueck: roh.bargeld_zurueck,
    nachtraeglich: roh.nachtraeglich,
    positionen: roh.bon_position.map(zuBonposition),
  }
}

/**
 * Die zweite Abfrage. Sie ist noetig, weil die Liste zu jedem Bon wissen muss,
 * ob ein Gegenbon auf ihn zeigt — der Verweis steht aber auf dem GEGENBON, es
 * ist also die Rueckrichtung eines SELBSTBEZUEGLICHEN Fremdschluessels. Welche
 * Richtung PostgREST bei gleichlautendem Hinweis waehlt, ist nicht nachgelesen,
 * und Raten waere hier genau der Fehler, den dieses Projekt sonst misst
 * (Ruling R181).
 */
async function ladeGegenbons(
  client: Kassenclient,
  kennungen: string[],
): Promise<Map<string, Gegenbonhinweis>> {
  const karte = new Map<string, Gegenbonhinweis>()
  if (kennungen.length === 0) return karte

  const { data, error, status } = await client
    .from('bon')
    .select(GEGENBON_SPALTEN)
    .in('storniert_bon_id', kennungen)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  for (const zeile of (data ?? []) as unknown as GegenbonRoh[]) {
    // Beide Spalten sind am Gegenbon per Bedingung gesetzt
    // (bon_storno_angaben); die Pruefung haelt den Typ eng, ohne zu behaupten,
    // sie koennte fehlschlagen.
    if (zeile.storniert_bon_id === null || zeile.bargeld_zurueck === null) continue
    karte.set(zeile.storniert_bon_id, {
      id: zeile.id,
      nummer: zeile.nummer,
      jahr: zeile.jahr,
      bargeldZurueck: zeile.bargeld_zurueck,
    })
  }

  return karte
}

async function zuBonseite(client: Kassenclient, roh: BonzeileRoh[], voll: boolean): Promise<Bonseite> {
  const zeilen = roh.map(zuBonzeile)
  const gegenbons = await ladeGegenbons(
    client,
    zeilen.filter((z) => z.storniertBonId === null).map((z) => z.id),
  )
  return { zeilen, gegenbons, weitereMoeglich: voll }
}

/**
 * Eine Seite der Bonliste, neueste zuerst. `seite` ist NULLBASIERT.
 *
 * Sortiert wird kassiert_am absteigend mit id als Zweitschluessel, damit die
 * Ordnung total ist; kassiert_am allein liesse zwei gleichzeitige Bons in
 * beliebiger Folge stehen und das Blaettern Zeilen doppeln.
 *
 * BENANNTE GRENZE: .range() ist Versatz-Blaettern. Waehrend geblaettert wird,
 * buchen andere Geraete weiter, der Kopf rutscht, und die zweite Seite kann
 * eine Zeile wiederholen. Bei einigen hundert Bons je Abend ist das harmlos
 * und beim Neuladen weg.
 */
export async function ladeBonseite(client: Kassenclient, seite: number): Promise<Bonseite> {
  const von = seite * BONS_JE_SEITE
  const { data, error, status } = await client
    .from('bon')
    .select(BONZEILE_SPALTEN)
    .order('kassiert_am', { ascending: false })
    .order('id', { ascending: false })
    .range(von, von + BONS_JE_SEITE - 1)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = (data ?? []) as unknown as BonzeileRoh[]
  return zuBonseite(client, roh, roh.length === BONS_JE_SEITE)
}

/**
 * Suche ueber die Bonnummer, OHNE Jahresangabe: Die Nummer laeuft je Jahr, ein
 * Treffer je Jahr ist moeglich, und die Liste zeigt dann beide mit ihrem Jahr —
 * statt den Verwalter vorher nach einem Jahr zu fragen, das er nicht im Kopf
 * hat.
 */
export async function sucheBonNachNummer(client: Kassenclient, nummer: number): Promise<Bonseite> {
  const { data, error, status } = await client
    .from('bon')
    .select(BONZEILE_SPALTEN)
    .eq('nummer', nummer)
    .order('jahr', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return zuBonseite(client, (data ?? []) as unknown as BonzeileRoh[], false)
}

type StornoAntwortRoh = {
  gegenbon_id: string
  nummer: number
  jahr: number
  summe_cent: number
  preisliste_id: string
  nachtraeglich: boolean
  storniert_bon_id: string
  bargeld_zurueck: boolean
  bereits_gebucht: boolean
}

/**
 * SIGNAL gehoert nicht zum Auftrag — jeder Versuch zieht ein frisches
 * AbortSignal.timeout; ein abgelaufenes wiederzuverwenden hiesse, jede
 * Wiederholung sofort abzubrechen.
 *
 * DER STATUS GEHT MIT (Ruling R142): Der Abbruch kommt von postgrest-js als
 * regulaere Antwort mit status 0 und der Meldung "TimeoutError: …" an. Der
 * Status ist der Traeger, der Wortlaut in errors.ts nur der Gurt.
 */
export async function storniereBon(
  client: Kassenclient,
  auftrag: Stornoauftrag,
  signal: AbortSignal,
): Promise<Stornoantwort> {
  const { data, error, status } = await client
    .rpc('bon_stornieren', {
      p_gegenbon_id: auftrag.gegenbonId,
      p_bon_id: auftrag.bonId,
      p_bargeld_zurueck: auftrag.bargeldZurueck,
      p_storniert_am: auftrag.storniertAm,
    })
    .abortSignal(signal)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const antwort = data as unknown as StornoAntwortRoh
  return {
    gegenbonId: antwort.gegenbon_id,
    nummer: antwort.nummer,
    jahr: antwort.jahr,
    summeCent: antwort.summe_cent,
    preislisteId: antwort.preisliste_id,
    nachtraeglich: antwort.nachtraeglich,
    storniertBonId: antwort.storniert_bon_id,
    bargeldZurueck: antwort.bargeld_zurueck,
    bereitsGebucht: antwort.bereits_gebucht,
  }
}
