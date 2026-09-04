import type { Kassenclient } from '../lib/supabase'
import { AppError, zuAppError } from '../lib/errors'

/**
 * Der Zugriff auf public.kategorie — die einzige Stelle der Anwendung, die
 * diese Tabelle kennt.
 *
 * Der Client wird UEBERGEBEN und nicht importiert, aus demselben Grund wie in
 * src/data/nutzerProfil.ts ausgeschrieben: src/lib/supabase.ts wirft beim
 * Auswerten des Moduls, wenn VITE_SUPABASE_URL oder
 * VITE_SUPABASE_PUBLISHABLE_KEY fehlen. Ein gewoehnliches `import` hier zoege
 * diesen Wurf in jeden Test dieser Datei. `import type` wird beim
 * Uebersetzen restlos entfernt, wertet das Modul also nie aus.
 *
 * ANLEGEN OHNE KENNUNG, AENDERN MIT DER KENNUNG IM FILTER — keine Abkuerzung.
 * Die Migration 20260904010000_stammdaten_schreiben.sql hat kategorie
 * spaltenweise beschreibbar gemacht:
 *
 *   grant insert (bezeichnung, sortierung, aktiv),
 *         update (bezeichnung, sortierung, aktiv)
 *     on table public.kategorie to authenticated;
 *
 * OHNE id in beiden Faellen. Ein spaltenweises Recht verlangt das Recht auf
 * JEDE genannte Spalte; schickt insert() oder update() die Kennung als Wert
 * mit — und sei es nur, weil ein upsert() sie als Konfliktziel braucht —,
 * antwortet Postgres mit 42501, auch fuer eine Verwalterin. Die Kennung
 * vergibt ausschliesslich die Datenbank (default gen_random_uuid()).
 * speichereKategorie ist deshalb bewusst KEIN upsert: vorhandene id bedeutet
 * update(...).eq('id', id) mit der Kennung im FILTER, keine id bedeutet
 * insert(...) ganz ohne jede Erwaehnung von id. Die Destrukturierung
 * `{ id, ...werte }` unten erzwingt das strukturell — `werte` kann die
 * Eigenschaft `id` gar nicht tragen, unabhaengig davon, ob der Aufrufer sie
 * explizit auf undefined gesetzt hat.
 */

/** Die Kategorie, wie die Anwendung sie sieht. */
export interface Kategorie {
  id: string
  bezeichnung: string
  sortierung: number
  aktiv: boolean
}

/** Die Zeile, wie die Datenbank sie liefert. */
interface KategorieZeile {
  id: string
  bezeichnung: string
  sortierung: number
  aktiv: boolean
}

const SPALTEN = 'id, bezeichnung, sortierung, aktiv'

function zuKategorie(zeile: KategorieZeile): Kategorie {
  return {
    id: zeile.id,
    bezeichnung: zeile.bezeichnung,
    sortierung: zeile.sortierung,
    aktiv: zeile.aktiv,
  }
}

/**
 * Nimmt einen bereits klassifizierten AppError (aus zuAppError) und ersetzt
 * nur den angezeigten Satz. klasse, code, status und ursache bleiben
 * erhalten — der technische Text geht dadurch nicht verloren, er wandert nur
 * aus der Anzeige in `ursache`.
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
 * Alle Kategorien, sortiert wie am Tresen gewuenscht: erst die fachliche
 * Reihenfolge (sortierung), dann alphabetisch als Tiebreaker.
 *
 * Policy kategorie_lesen laesst jede Rolle mit gueltigem, aktivem Profil
 * lesen — auch die Rolle benutzer, denn ohne Kategorie gibt es keine
 * Kachelordnung in der Kassenansicht.
 */
export async function ladeKategorien(client: Kassenclient): Promise<Kategorie[]> {
  const { data, error, status } = await client
    .from('kategorie')
    .select(SPALTEN)
    .order('sortierung')
    .order('bezeichnung')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => zuKategorie(zeile as KategorieZeile))
}

/**
 * Kategorie anlegen (ohne id) oder aendern (mit id im Filter, siehe
 * Kopfkommentar). Das `.select().single()` danach durchlaeuft dieselben
 * Policies wie ein eigenstaendiges select — fuer eine Verwalterin geht
 * beides, siehe die Begruendung im Nachtrag des Koordinators.
 *
 * Fehleruebersetzung an dieser Aufrufstelle, nicht aus einer globalen
 * Zuordnung: 23505 und 23514 bedeuten hier etwas anderes als bei anderen
 * Tabellen.
 */
export async function speichereKategorie(
  client: Kassenclient,
  k: Omit<Kategorie, 'id'> & { id?: string },
): Promise<Kategorie> {
  const { id, ...werte } = k

  const { data, error, status } =
    id === undefined
      ? await client.from('kategorie').insert(werte).select(SPALTEN).single()
      : await client.from('kategorie').update(werte).eq('id', id).select(SPALTEN).single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    // NUR AUF DEM AENDERN-PFAD (id !== undefined): Trifft das UPDATE keine
    // Zeile — weil eine zweite Verwalterin sie im selben Moment geloescht hat
    // oder weil die Policy sie wegfiltert —, meldet das angehaengte .single()
    // die leere Menge als PGRST116 (belegt in src/data/nutzerProfil.ts:61-64,
    // wo genau deshalb maybeSingle steht). Ohne diesen Zweig stuende hier der
    // technische Ersatztext, waehrend loescheKategorie fuer denselben
    // Sachverhalt laengst einen deutschen Satz hat — dieselbe Ursache, zwei
    // verschiedene Auskuenfte.
    //
    // Auf dem ANLEGEN-Pfad waere derselbe Satz falsch: Dort kann PGRST116 nur
    // heissen, dass die Zeile geschrieben, aber vom .select() nicht
    // zurueckgelesen wurde.
    //
    // "Bitte den Dialog schliessen und die Liste neu laden" statt nur "die
    // Liste neu laden": Dieser Satz erscheint im Fehlerkasten IM Dialog, und
    // der bietet nach Ruling R29 bewusst keinen Neuladen-Knopf an (er raeumte
    // das Formular samt der beim Oeffnen erzeugten Kennung ab). Der Satz
    // verlangt damit nur, was die Verwalterin an dieser Stelle auch tun kann.
    if (id !== undefined && error.code === 'PGRST116') {
      throw fehlerMitSatz(
        basis,
        'Diese Kategorie gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden.',
      )
    }
    if (error.code === '23505') throw fehlerMitSatz(basis, 'Diesen Namen gibt es schon.')
    if (error.code === '23514') {
      throw fehlerMitSatz(basis, 'Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen.')
    }
    throw basis
  }

  return zuKategorie(data as KategorieZeile)
}

/**
 * Kategorie loeschen. 23503 bedeutet hier konkret: mindestens ein Artikel
 * verweist noch auf sie (artikel.kategorie_id ... on delete restrict) — keine
 * technische Stoerung, sondern eine fachliche Ansage, die am Tresen
 * verstaendlich sein muss.
 *
 * STILLES SCHEITERN AUSGESCHLOSSEN (CLAUDE.md: "Nie stilles Scheitern."):
 * Policy kategorie_loeschen wirft bei Ablehnung NICHT — sie filtert die Zeile
 * weg, das DELETE trifft dann null Zeilen, und PostgREST antwortet mit
 * error: null (Kommentar in 20260904010000_stammdaten_schreiben.sql:73-75).
 * Ohne das angehaengte .select('id') und die Pruefung unten wuerde diese
 * Funktion in genau diesem Fall Erfolg melden, obwohl nichts geloescht
 * wurde. Der haeufigste Ausloeser dafuer ist gar nicht die Rolle, sondern der
 * Alltag im Mehrgeraetebetrieb: eine zweite Verwalterin hat denselben
 * Datensatz im selben Moment bereits geloescht.
 */
export async function loescheKategorie(client: Kassenclient, id: string): Promise<void> {
  const { data, error, status } = await client.from('kategorie').delete().eq('id', id).select('id')

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23503') {
      throw fehlerMitSatz(
        basis,
        'Zu dieser Kategorie gehören noch Artikel. Ordnen Sie sie zuerst um.',
      )
    }
    throw basis
  }

  if (data === null || data.length === 0) {
    throw new AppError('Diese Kategorie gibt es nicht mehr. Bitte die Liste neu laden.', {
      klasse: 'dauerhaft',
      code: null,
      status,
      ursache: 'DELETE traf keine Zeile: id nicht vorhanden, oder von der Policy weggefiltert.',
    })
  }
}
