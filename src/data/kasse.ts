import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import { AppError, zuAppError } from '../lib/errors'
import { ladeVerkaufspreise } from './artikel'
import { ladeAktivePreisliste } from './preisliste'
import { bestandsmarken } from './bestandLive'
import type { Auftrag, Kassenantwort, Kassenartikel, Kassendaten } from '../kasse/typen'

/**
 * Die Datenschicht der Kasse: Artikel mit beiden Einbettungen in EINER
 * Anfrage, die drei Leser gebuendelt, und der Buchungsaufruf.
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts).
 * Die Domaenentypen kommen per `import type` aus src/kasse/typen.ts — der
 * einzige erlaubte Import von data/ nach kasse/ (CLAUDE.md, Schichtung).
 *
 * DIESELBE FALLE WIE IN artikel.ts: einkaufspreis_cent traegt kein Leserecht;
 * die Spaltenliste zaehlt einzeln auf. Die Einbettungen brauchen eigene
 * Rechte: kategorie(id,bezeichnung,sortierung,aktiv) steht im spaltenweisen
 * grant (20260903010000_stammdaten.sql:192-193), artikel_bestand(menge)
 * ebenso (20260903070000_bestand.sql:268-269); alle Policies lassen jede Rolle
 * mit aktivem Profil durch — nachgesehen, nicht angenommen.
 *
 * JEDER LESBARE ARTIKEL KOMMT MIT, auch der deaktivierte und der aus einer
 * deaktivierten Kategorie: Der Bon-Abgleich nach „Artikel verschwunden“ darf
 * nur entfernen, was nicht mehr EXISTIERT (kassieren nimmt deaktivierte
 * Artikel an, 7.3). Was am Tresen im Angebot ist, sagt `angeboten`.
 */

/** Ein Artikel, wie ladeKassenartikel ihn mit beiden Einbettungen liest. */
interface KassenartikelZeile {
  id: string
  bezeichnung: string
  groesse: string | null
  kategorie_id: string
  mindestbestand: number
  aktiv: boolean
  kategorie: { id: string; bezeichnung: string; sortierung: number; aktiv: boolean } | null
  artikel_bestand: { menge: number } | null
}

const KASSENARTIKEL_SPALTEN =
  'id,bezeichnung,groesse,kategorie_id,mindestbestand,aktiv,kategorie(id,bezeichnung,sortierung,aktiv),artikel_bestand(menge)'

function zuKassenartikel(zeile: KassenartikelZeile): Kassenartikel {
  // Fehlende Bestandszeile heisst 0, nicht unbekannt — wie in bestand.ts.
  const menge = zeile.artikel_bestand?.menge ?? 0
  return {
    id: zeile.id,
    bezeichnung: zeile.bezeichnung,
    groesse: zeile.groesse,
    kategorieId: zeile.kategorie_id,
    kategorieName: zeile.kategorie?.bezeichnung ?? '',
    kategorieSortierung: zeile.kategorie?.sortierung ?? 0,
    menge,
    mindestbestand: zeile.mindestbestand,
    ...bestandsmarken(menge, zeile.mindestbestand),
    // Eine fehlende Kategorie-Einbettung ist kein Angebot: fail-closed.
    angeboten: zeile.aktiv && (zeile.kategorie?.aktiv ?? false),
  }
}

export async function ladeKassenartikel(client: Kassenclient): Promise<Kassenartikel[]> {
  const { data, error, status } = await client
    .from('artikel')
    .select(KASSENARTIKEL_SPALTEN)
    .order('bezeichnung')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => zuKassenartikel(zeile as unknown as KassenartikelZeile))
}

/**
 * Die drei Leser der Kasse in einem Zug. Ein Fehler in einem ist ein Fehler
 * der Kasse — eine Kasse ohne Preise ist keine (Ruling R141).
 */
export async function ladeKasse(client: Kassenclient): Promise<Kassendaten> {
  const [artikel, preise, preisliste] = await Promise.all([
    ladeKassenartikel(client),
    ladeVerkaufspreise(client),
    ladeAktivePreisliste(client),
  ])
  return { artikel, preise, preisliste }
}

type KassierenArgs = Database['public']['Functions']['kassieren']['Args']

/**
 * Die Antwort von public.kassieren, HIER von Hand gefuehrt (der erzeugte Typ
 * sagt nur Json, wie bei bestand_korrigieren). Alle drei Rueckgabepfade der
 * RPC bauen dieselben sieben Schluessel (20260903100000_rpc_kassieren.sql,
 * Zeilen 141-148, 371-378 und 417-424).
 */
interface KassierenAntwort {
  bon_id: string
  nummer: number
  jahr: number
  summe_cent: number
  preisliste_id: string
  nachtraeglich: boolean
  bereits_gebucht: boolean
}

export const ARTIKEL_GELOESCHT_SATZ =
  'Ein Getränk des Bons wurde inzwischen gelöscht. Die Kasse lädt neu.'

/**
 * Nimmt einen bereits klassifizierten AppError (aus zuAppError) und ersetzt
 * nur den angezeigten Satz. klasse, code, status und ursache bleiben erhalten,
 * siehe src/data/bestand.ts.
 */
function fehlerMitSatz(basis: AppError, satz: string): AppError {
  return new AppError(satz, {
    klasse: basis.klasse,
    code: basis.code,
    status: basis.status,
    ursache: basis.ursache,
  })
}

/**
 * Einen eingefrorenen Auftrag buchen (7.3).
 *
 * DIESE FUNKTION ZIEHT WEDER ZEIT NOCH KENNUNG: beides steht im Auftrag, den
 * die Seite beim ersten „Buchen“ einfriert und bei jeder Wiederholung
 * unveraendert wieder gibt (N-04; der Wiederholungsfall wird nicht erneut
 * geprueft, deshalb nie eine geaenderte Fassung unter alter Kennung). Das
 * SIGNAL gehoert nicht zum Auftrag — jeder Versuch zieht ein frisches
 * AbortSignal.timeout; ein abgelaufenes wiederverwendet hiesse, jede
 * Wiederholung sofort abzubrechen.
 *
 * DER STATUS GEHT MIT (Ruling R142). Der Abbruch von AbortSignal.timeout
 * kommt von postgrest-js als regulaere Antwort mit status 0 und der Meldung
 * „TimeoutError: …“ an; NETZ_WORTLAUT kannte bis Etappe 5 nur AbortError.
 * Ohne Status wuerde der Abbruch als `dauerhaft` eingestuft, der Bon bliebe
 * bearbeitbar — und eine geaenderte Fassung ginge unter derselben Kennung
 * hinaus, unter der der Server vielleicht schon gebucht hat. Der Status ist
 * der Traeger, der Wortlaut in errors.ts nur der Gurt.
 *
 * ZWEI POSTGRES-CODES WERDEN UEBERSETZT: 23503 (der Artikel wurde zwischen
 * Antippen und Positions-Insert geloescht, Ruling R60) und 23502 (der
 * Ein-Positionen-Bon verliert seinen Artikel zwischen Existenzpruefung und
 * Bepreisung — Summe NULL, bon.summe_cent not null). Beide sind derselbe
 * Fall fuer die Kasse: Satz, Nachladen, Abgleich. SK-Codes gehen unveraendert
 * durch (EIGENE_FEHLERKLASSE in errors.ts).
 */
export async function kassiereBon(
  client: Kassenclient,
  auftrag: Auftrag,
  signal: AbortSignal,
): Promise<Kassenantwort> {
  // satisfies statt Cast: beide Behauptungen sind im Typ optional und hier
  // immer gesetzt; die Schluesselmenge bleibt gegen den erzeugten Typ geprueft.
  const args = {
    p_bon_id: auftrag.bonId,
    // Schluessel snake_case, menge als JSON-ZAHL — die RPC liest `e ->> 'menge'`
    // und prueft 1..999 (SK014).
    p_positionen: auftrag.positionen.map((p) => ({ artikel_id: p.artikelId, menge: p.menge })),
    p_kassiert_am: auftrag.kassiertAm,
    p_preisliste_id: auftrag.preislisteId,
    p_erwartete_summe_cent: auftrag.erwarteteSummeCent,
  } satisfies KassierenArgs

  const { data, error, status } = await client.rpc('kassieren', args).abortSignal(signal)

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23503' || error.code === '23502') {
      throw fehlerMitSatz(basis, ARTIKEL_GELOESCHT_SATZ)
    }
    throw basis
  }

  const antwort = data as unknown as KassierenAntwort
  return {
    bonId: antwort.bon_id,
    nummer: antwort.nummer,
    jahr: antwort.jahr,
    summeCent: antwort.summe_cent,
    preislisteId: antwort.preisliste_id,
    nachtraeglich: antwort.nachtraeglich,
    bereitsGebucht: antwort.bereits_gebucht,
  }
}
