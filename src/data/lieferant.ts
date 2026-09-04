import type { Kassenclient } from '../lib/supabase'
import { AppError, zuAppError } from '../lib/errors'

/**
 * Der Zugriff auf public.lieferant — die einzige Stelle der Anwendung, die
 * diese Tabelle kennt.
 *
 * Der Client wird UEBERGEBEN und nicht importiert — dieselbe Begruendung wie
 * in src/data/nutzerProfil.ts und src/data/kategorie.ts: src/lib/supabase.ts
 * wirft beim Auswerten des Moduls ohne Umgebungsvariablen, und ein
 * gewoehnliches `import` zoege den Wurf in jeden Test dieser Datei.
 * `import type` wird beim Uebersetzen restlos entfernt.
 *
 * ANLEGEN OHNE KENNUNG, AENDERN MIT DER KENNUNG IM FILTER — dieselbe Falle
 * wie bei kategorie, siehe deren Kopfkommentar fuer die Begruendung im Detail.
 * Die Migration 20260904010000_stammdaten_schreiben.sql vergibt:
 *
 *   grant insert (name, kontakt, aktiv),
 *         update (name, kontakt, aktiv)
 *     on table public.lieferant to authenticated;
 *
 * ebenfalls ohne id. speichereLieferant ist deshalb bewusst KEIN upsert:
 * vorhandene id -> update(...).eq('id', id), keine id -> insert(...) ohne id.
 *
 * WER LESEN DARF: Policy lieferant_lesen verlangt Rolle >= 'verwalter'. Eine
 * Tresenkraft (Rolle 'benutzer') bekommt beim Laden also eine LEERE LISTE,
 * keinen Fehler: private.aktuelle_rolle() liefert fuer sie ganz regulaer
 * 'benutzer', nicht NULL — NULL kommt nur ohne Profil oder bei gesperrtem
 * Konto vor. Der Vergleich 'benutzer' >= 'verwalter' selbst ist schon false,
 * weil das Enum public.rolle aufsteigend nach Befugnis angelegt ist; RLS
 * filtert die Zeilen deshalb weg, ohne zu werfen. Das ist richtig so; die
 * Pflegemaske liegt ohnehin hinter RequireRolle('verwalter').
 * Wichtig fuer eine spaetere Wiederverwendung: eine leere Liste aus
 * ladeLieferanten heisst NICHT zwingend "noch keiner angelegt" — sie kann
 * ebenso "diese Rolle darf das nicht sehen" bedeuten. Dieses Modul
 * unterscheidet die beiden Faelle nicht und darf es auch nicht: Es kennt die
 * Rolle des Aufrufers gar nicht.
 */

/** Der Lieferant, wie die Anwendung ihn sieht. */
export interface Lieferant {
  id: string
  name: string
  kontakt: string | null
  aktiv: boolean
}

/** Die Zeile, wie die Datenbank sie liefert. */
interface LieferantZeile {
  id: string
  name: string
  kontakt: string | null
  aktiv: boolean
}

const SPALTEN = 'id, name, kontakt, aktiv'

function zuLieferant(zeile: LieferantZeile): Lieferant {
  return {
    id: zeile.id,
    name: zeile.name,
    kontakt: zeile.kontakt,
    aktiv: zeile.aktiv,
  }
}

/**
 * Nimmt einen bereits klassifizierten AppError (aus zuAppError) und ersetzt
 * nur den angezeigten Satz. klasse, code, status und ursache bleiben
 * erhalten, siehe src/data/kategorie.ts.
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
 * Alle Lieferanten, alphabetisch nach Name. Anders als kategorie hat
 * lieferant keine sortierung-Spalte (die Spezifikation nennt fuer
 * Lieferanten keine fachliche Reihenfolge) — name ist deshalb der einzige und
 * naheliegende Sortierschluessel.
 */
export async function ladeLieferanten(client: Kassenclient): Promise<Lieferant[]> {
  const { data, error, status } = await client.from('lieferant').select(SPALTEN).order('name')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => zuLieferant(zeile as LieferantZeile))
}

/**
 * Lieferant anlegen (ohne id) oder aendern (mit id im Filter, siehe
 * Kopfkommentar). Fehleruebersetzung an dieser Aufrufstelle: dieselben
 * Postgres-Codes wie bei kategorie, aber ein anderer Satz fuer 23503 beim
 * Loeschen (siehe loescheLieferant) — 23505 und 23514 fallen beim Speichern
 * fuer beide Tabellen auf denselben Wortlaut, weil die Tabelle im Auftrag das
 * so vorgibt.
 */
export async function speichereLieferant(
  client: Kassenclient,
  l: Omit<Lieferant, 'id'> & { id?: string },
): Promise<Lieferant> {
  const { id, ...werte } = l

  const { data, error, status } =
    id === undefined
      ? await client.from('lieferant').insert(werte).select(SPALTEN).single()
      : await client.from('lieferant').update(werte).eq('id', id).select(SPALTEN).single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    // NUR AUF DEM AENDERN-PFAD (id !== undefined), Begruendung ausgeschrieben
    // in src/data/kategorie.ts: Ein UPDATE ohne getroffene Zeile meldet ueber
    // das angehaengte .single() PGRST116 (src/data/nutzerProfil.ts:61-64),
    // und ohne diesen Zweig bekaeme derselbe Sachverhalt beim Aendern einen
    // technischen Ersatztext und beim Loeschen einen deutschen Satz. Der
    // Zusatz "den Dialog schliessen" steht dort, weil der Fehlerkasten im
    // Dialog nach Ruling R29 keinen Neuladen-Knopf traegt.
    if (id !== undefined && error.code === 'PGRST116') {
      throw fehlerMitSatz(
        basis,
        'Diesen Lieferanten gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden.',
      )
    }
    if (error.code === '23505') throw fehlerMitSatz(basis, 'Diesen Namen gibt es schon.')
    if (error.code === '23514') {
      // Eigener Wortlaut fuer lieferant statt dem Satz aus kategorie.ts:
      // lieferant kennt kein Feld "Bezeichnung" (nur name und kontakt), und
      // 23514 kann hier aus ZWEI Bedingungen kommen
      // (lieferant_name_gefuellt oder lieferant_kontakt_laenge) — keine davon
      // heisst "Bezeichnung". Vom Koordinator nach Review bestaetigt.
      throw fehlerMitSatz(basis, 'Die Eingabe ist unzulässig. Bitte Name und Werte prüfen.')
    }
    throw basis
  }

  return zuLieferant(data as LieferantZeile)
}

/**
 * Lieferant loeschen. 23503 bedeutet hier: mindestens ein Wareneingang
 * verweist noch auf ihn (wareneingang.lieferant_id) — eine fachliche Ansage,
 * keine technische Stoerung.
 *
 * STILLES SCHEITERN AUSGESCHLOSSEN, wie in kategorie.ts begruendet: Policy
 * lieferant_loeschen wirft bei Ablehnung nicht, sondern trifft null Zeilen.
 * Das .select('id') und die Pruefung unten machen daraus einen Fehler statt
 * eines gemeldeten Erfolgs ohne Wirkung.
 */
export async function loescheLieferant(client: Kassenclient, id: string): Promise<void> {
  const { data, error, status } = await client.from('lieferant').delete().eq('id', id).select('id')

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23503') {
      throw fehlerMitSatz(
        basis,
        'Zu diesem Lieferanten gehören noch Wareneingänge. Er kann nicht gelöscht werden.',
      )
    }
    throw basis
  }

  if (data === null || data.length === 0) {
    throw new AppError('Diesen Lieferanten gibt es nicht mehr. Bitte die Liste neu laden.', {
      klasse: 'dauerhaft',
      code: null,
      status,
      ursache: 'DELETE traf keine Zeile: id nicht vorhanden, oder von der Policy weggefiltert.',
    })
  }
}
