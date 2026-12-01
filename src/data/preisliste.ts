import type { Database, TablesInsert } from '../lib/database.types'
import type { Kassenclient } from '../lib/supabase'
import { AppError, zuAppError } from '../lib/errors'
import { alsBerlinerZeitpunkt } from '../lib/datetime'
import type { AktivePreisliste } from '../kasse/typen'
import type { Festpreisaenderung, FestpreisStand } from '../preisliste/festpreise'
import type { Wiederholungsregel } from '../preisliste/typen'

/**
 * Der Zugriff auf public.preisliste, public.preisliste_position und
 * public.preisliste_uebersteuerung (Etappe 10, F-15, F-40 bis F-45).
 *
 * Der Client wird UEBERGEBEN und nicht importiert, aus demselben Grund wie
 * in jedem anderen data/-Modul (siehe src/data/lieferant.ts).
 *
 * DIE SCHREIBWEGE, JE TABELLE:
 *
 * public.preisliste: direkt auf die Tabelle, nicht ueber eine RPC, wie bei
 * lieferant/kategorie. Die Migration 20260912010000_sonderlisten_pflege.sql
 * vergibt
 *
 *   grant insert (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
 *         update (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
 *         delete
 *     on table public.preisliste to authenticated;
 *
 * OHNE id UND OHNE ist_standard. speicherePreisliste ist deshalb bewusst
 * KEIN upsert: vorhandene id -> update(...).eq('id', id), keine id ->
 * insert(...) ohne id — dieselbe Form wie speichereLieferant.
 *
 * Beenden und Ausblenden laufen dagegen ueber die RPCs festpreise_beenden und
 * festpreise_ausblenden, weil sie zugleich das Protokoll schreiben.
 *
 * public.preisliste_position: KEIN Schreibrecht fuer den Client mehr (seit
 * 20261201150000_festpreise_rueckfall.sql, Spez 3.54; ein Direktinsert
 * endet mit 42501). Festpreise schreibt allein die RPC festpreise_speichern
 * (speichereFestpreise unten), die Normalen Preise allein artikel_speichern
 * (src/data/artikel.ts). Beide haengen nur an (F-44); ein zurueckgenommener
 * Festpreis ist eine angehaengte Zeile mit preis_cent NULL.
 *
 * public.preisliste_uebersteuerung: NUR insert (append-only, F-43).
 */

export const STANDARDLISTE_FEHLT_SATZ =
  'Es ist keine Liste „Normale Preise“ hinterlegt. Bitte an die Kassenleitung wenden.'

interface AktivePreislisteZeile {
  id: string
  bezeichnung: string
  ist_standard: boolean
  gilt_bis: string | null
}

/**
 * Die gerade aktive Preisliste (F-15), ueber public.aktuelle_preisliste().
 * Ersetzt die fruehere ladeStandardpreisliste, die immer nur die
 * Standardliste sah.
 *
 * Ruling R141 (kein .single()/.maybeSingle()): eine leere Antwort ist hier
 * ein deutscher Satz, keine PGRST116-Ausnahme.
 */
export async function ladeAktivePreisliste(client: Kassenclient): Promise<AktivePreisliste> {
  const { data, error, status } = await client.rpc('aktuelle_preisliste')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const zeile = ((data ?? []) as unknown as AktivePreislisteZeile[])[0]
  if (zeile === undefined) throw new AppError(STANDARDLISTE_FEHLT_SATZ, { klasse: 'dauerhaft' })

  return { id: zeile.id, bezeichnung: zeile.bezeichnung, istStandard: zeile.ist_standard, giltBis: zeile.gilt_bis }
}

/** Eine Sonderliste, wie die Pflegemaske sie zeigt. */
export interface Sonderliste {
  id: string
  bezeichnung: string
  gueltigVon: string | null
  gueltigBis: string | null
  wiederholungsregel: Wiederholungsregel | null
  aktiv: boolean
}

interface SonderlisteZeile {
  id: string
  bezeichnung: string
  gueltig_von: string | null
  gueltig_bis: string | null
  wiederholungsregel: { wochentage: number[]; start: string; dauer_minuten: number } | null
  aktiv: boolean
}

function zuSonderliste(zeile: SonderlisteZeile): Sonderliste {
  return {
    id: zeile.id,
    bezeichnung: zeile.bezeichnung,
    gueltigVon: zeile.gueltig_von,
    gueltigBis: zeile.gueltig_bis,
    wiederholungsregel: zeile.wiederholungsregel === null ? null : {
      wochentage: zeile.wiederholungsregel.wochentage,
      start: zeile.wiederholungsregel.start,
      dauerMinuten: zeile.wiederholungsregel.dauer_minuten,
    },
    aktiv: zeile.aktiv,
  }
}

const SONDERLISTE_SPALTEN = 'id,bezeichnung,gueltig_von,gueltig_bis,wiederholungsregel,aktiv'

/** Alle Preislisten ausser der Standardliste, fuer die Pflegemaske-Uebersicht. */
export async function ladeSonderlisten(client: Kassenclient): Promise<Sonderliste[]> {
  const { data, error, status } = await client
    .from('preisliste')
    .select(SONDERLISTE_SPALTEN)
    .eq('ist_standard', false)
    .order('bezeichnung')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => zuSonderliste(zeile as unknown as SonderlisteZeile))
}

/**
 * Nimmt einen bereits klassifizierten AppError und ersetzt nur den
 * angezeigten Satz — siehe src/data/lieferant.ts.
 */
function fehlerMitSatz(basis: AppError, satz: string): AppError {
  return new AppError(satz, { klasse: basis.klasse, code: basis.code, status: basis.status, ursache: basis.ursache })
}

/**
 * Sonderliste anlegen (ohne id) oder aendern (mit id im Filter) — dieselbe
 * Form wie speichereLieferant. NIE fuer die Standardliste gedacht: die
 * Pflegemaske bietet dafuer keinen Weg (Entscheidung 5 des Entwurfs).
 *
 * FELDWEISE GEMAPPT, KEIN `...rest`-SPREAD: anders als bei Lieferant (wo
 * Domaenen- und Spaltenname identisch sind) heissen zwei Felder hier anders
 * (gueltigVon/gueltigBis vs. gueltig_von/gueltig_bis) — ein Rest-Spread
 * schickte die camelCase-Schluessel unveraendert in insert()/update() und
 * PostgREST liesse sie als unbekannte Spalten stumm fallen.
 */
export async function speicherePreisliste(
  client: Kassenclient,
  s: Omit<Sonderliste, 'id'> & { id?: string },
): Promise<Sonderliste> {
  const werte = {
    bezeichnung: s.bezeichnung,
    // alsBerlinerZeitpunkt NUR fuer einen tatsaechlich gesetzten Wert — leer
    // bzw. null bleibt unveraendert "kein Zeitfenster" (siehe Kommentar am
    // Aufruf in Preislisten.tsx).
    gueltig_von: s.gueltigVon === null || s.gueltigVon === '' ? s.gueltigVon : alsBerlinerZeitpunkt(s.gueltigVon),
    gueltig_bis: s.gueltigBis === null || s.gueltigBis === '' ? s.gueltigBis : alsBerlinerZeitpunkt(s.gueltigBis),
    wiederholungsregel: s.wiederholungsregel === null ? null : {
      wochentage: s.wiederholungsregel.wochentage,
      start: s.wiederholungsregel.start,
      dauer_minuten: s.wiederholungsregel.dauerMinuten,
    },
  }

  // aktiv nur beim Anlegen: Ausblenden laeuft ausschliesslich ueber
  // festpreise_ausblenden (schreibt auch die Beendung), Einblenden ueber
  // blendeFestpreiseEin. Ein Bearbeiten darf den Stand nie nebenbei kippen.
  const { data, error, status } =
    s.id === undefined
      ? await client.from('preisliste').insert({ ...werte, aktiv: true }).select(SONDERLISTE_SPALTEN).single()
      : await client.from('preisliste').update(werte).eq('id', s.id).select(SONDERLISTE_SPALTEN).single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (s.id !== undefined && error.code === 'PGRST116') {
      throw fehlerMitSatz(basis, 'Diese Festpreisliste gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden.')
    }
    if (error.code === '23505') throw fehlerMitSatz(basis, 'Diese Bezeichnung gibt es schon, auch unter den ausgeblendeten Listen.')
    if (error.code === '23514') {
      throw fehlerMitSatz(basis, 'Das Zeitfenster oder die Wiederholungsregel ist unvollständig oder fehlerhaft.')
    }
    throw basis
  }

  return zuSonderliste(data as unknown as SonderlisteZeile)
}

/**
 * Die Zeile von public.festpreise_stand.
 *
 * BEIDE PREISSPALTEN SIND NULLBAR, auch wenn der erzeugte Typ `number`
 * behauptet: Der Typgenerator leitet die Nullbarkeit von Spalten einer
 * `returns table` nicht ab (derselbe Mangel wie bei einkaufspreise(), siehe
 * src/data/artikel.ts). normalpreis_cent ist null, wenn die Liste „Normale
 * Preise“ fuer das Getraenk keinen Stand hat, festpreis_cent ist null, wenn
 * es keinen Festpreis gibt oder der juengste Eintrag ein Rueckfall-Eintrag
 * ist. Diese Schnittstelle sagt es deshalb selbst, statt dem erzeugten Typ zu
 * glauben; ein `?? 0` an dieser Stelle machte aus „unbekannt“ „kostenlos“.
 */
interface FestpreisStandZeile {
  artikel_id: string
  normalpreis_cent: number | null
  festpreis_cent: number | null
}

/**
 * Der Stand der Preisseite: je Getraenk der normale Preis und der Festpreis
 * dieser Liste. Den Stand rechnet die Datenbank (erst die juengste Zeile,
 * dann NULL deuten), nie der Browser. Die Saetze SK001, SK002, SK119 und
 * SK142 kommen unveraendert durch.
 */
export async function ladeFestpreisStand(client: Kassenclient, preislisteId: string): Promise<FestpreisStand[]> {
  const { data, error, status } = await client.rpc('festpreise_stand', { p_preisliste_id: preislisteId })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as FestpreisStandZeile[]).map((z) => ({
    artikelId: z.artikel_id,
    normalpreisCent: z.normalpreis_cent,
    festpreisCent: z.festpreis_cent,
  }))
}

type FestpreiseSpeichernArgs = Database['public']['Functions']['festpreise_speichern']['Args']

/**
 * Eine Zeile von p_preise. Ein `type` und kein `interface`: Nur ein
 * Typalias passt ohne Cast auf `Json` (ein Interface hat keine implizite
 * Indexsignatur).
 */
type FestpreisAuftragZeile = { artikel_id: string; preis_cent: number | null; bisher_cent: number | null }

const ANTWORT_UNVOLLSTAENDIG_SATZ =
  'Die Festpreise wurden gespeichert, aber die Antwort des Servers war unvollständig. Bitte die Seite neu laden.'

/**
 * Der Code des Fehlers oben. Ohne ihn waere der Fehler fuer die Preisseite
 * ein beliebiger `dauerhaft` ohne SK-Code, und sie zeigte ihn unter „Die
 * Festpreise wurden nicht gespeichert“, obwohl sie gespeichert sind. Ein
 * eigener Code statt eines Vergleichs am Satz, Praezedenz FREMDE_KENNUNG
 * (src/pages/Kasse.tsx).
 */
export const ANTWORT_UNVOLLSTAENDIG_CODE = 'ANTWORT_UNVOLLSTAENDIG'

/**
 * Festpreise setzen und zuruecknehmen, alles oder nichts, ueber
 * public.festpreise_speichern (Spez 3.54).
 *
 * ALLE DREI SCHLUESSEL JE ZEILE, IMMER, MIT null STATT undefined:
 * JSON.stringify liesse einen Schluessel mit undefined einfach weg, und die
 * Datenbank lehnte den ganzen Auftrag mit SK141 ab. Deshalb wird jede Zeile
 * Feld fuer Feld gebaut und nicht per Spread aus der Domaenenform.
 *
 * `satisfies FestpreiseSpeichernArgs` prueft Schluesselmenge UND Typen der
 * Argumente gegen den erzeugten Typ; anders als bei artikel_speichern ist
 * hier kein Cast noetig, weil p_preise als Json keine Nullbarkeit verschweigt.
 *
 * Fehler gehen ohne eigene Uebersetzung durch zuAppError: SK141 bis SK144,
 * SK071 und SK119 formuliert die Datenbank selbst.
 *
 * Die Antwort ist ohne Fehler bereits ein gespeicherter Auftrag. Fehlen ihr
 * die Zaehler, wird das nicht als „0 geaendert“ geschluckt, sondern laut
 * gemeldet, mit einem Satz, der nicht behauptet, es sei nichts gespeichert.
 */
export async function speichereFestpreise(
  client: Kassenclient,
  preislisteId: string,
  aenderungen: readonly Festpreisaenderung[],
): Promise<{ gesetzt: number; zurueckgenommen: number }> {
  const preise: FestpreisAuftragZeile[] = aenderungen.map((a) => ({
    artikel_id: a.artikelId,
    preis_cent: a.preisCent,
    bisher_cent: a.bisherCent,
  }))
  const args = { p_preisliste_id: preislisteId, p_preise: preise } satisfies FestpreiseSpeichernArgs

  const { data, error, status } = await client.rpc('festpreise_speichern', args)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const antwort = (data ?? {}) as { gesetzt?: unknown; zurueckgenommen?: unknown }
  const { gesetzt, zurueckgenommen } = antwort
  if (!Number.isInteger(gesetzt) || !Number.isInteger(zurueckgenommen)) {
    throw new AppError(ANTWORT_UNVOLLSTAENDIG_SATZ, { klasse: 'dauerhaft', code: ANTWORT_UNVOLLSTAENDIG_CODE })
  }
  return { gesetzt: gesetzt as number, zurueckgenommen: zurueckgenommen as number }
}

/** Ein Eintrag aus dem "Aktivierungs-Verlauf" (F-43, das Protokoll). */
export interface Uebersteuerung {
  id: string
  preislisteId: string
  /** Der Name der Liste beim Einschalten; setzt die Datenbank (B-1). */
  bezeichnung: string
  giltAb: string
  giltBis: string
  erstelltAm: string
}

interface UebersteuerungZeile {
  id: string
  preisliste_id: string
  bezeichnung: string
  gilt_ab: string
  gilt_bis: string
  erstellt_am: string
}

const UEBERSTEUERUNG_SPALTEN = 'id,preisliste_id,bezeichnung,gilt_ab,gilt_bis,erstellt_am'

function zuUebersteuerung(z: UebersteuerungZeile): Uebersteuerung {
  return {
    id: z.id, preislisteId: z.preisliste_id, bezeichnung: z.bezeichnung,
    giltAb: z.gilt_ab, giltBis: z.gilt_bis, erstelltAm: z.erstellt_am,
  }
}

/** Der "Aktivierungs-Verlauf", neueste zuerst — das Protokoll aus F-43. */
export async function ladeUebersteuerungen(client: Kassenclient): Promise<Uebersteuerung[]> {
  const { data, error, status } = await client
    .from('preisliste_uebersteuerung')
    .select(UEBERSTEUERUNG_SPALTEN)
    .order('gilt_ab', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as UebersteuerungZeile[]).map(zuUebersteuerung)
}

/**
 * „Jetzt aktivieren bis …" (F-43, Entscheidung 3). `nutzerId` kommt vom
 * AUFRUFER (die Seite liest es ueber useSession/SitzungKontext, wie
 * Bons.tsx es fuer `darfStornieren` bereits tut) und nicht aus dieser
 * Funktion — sie kennt keine Sitzung, nur den Client (Schichtung,
 * CLAUDE.md). Die RLS-Policy `preisliste_uebersteuerung_anlegen` (Task 2)
 * verlangt `nutzer_id = private.aktuelles_profil_id()`; ein falscher oder
 * fremder Wert faellt als 42501 durch, bevor irgendeine Zeile entsteht —
 * ein Konflikt, der am Tresen ohnehin nie sichtbar wird, weil die
 * aufrufende Seite immer die eigene, gerade geladene Sitzung uebergibt.
 * `gilt_ab` bleibt bei ihrer Spaltenvorgabe now().
 */
export async function setzeUebersteuerung(
  client: Kassenclient,
  eingabe: { preislisteId: string; nutzerId: string; giltBis: string },
): Promise<Uebersteuerung> {
  // OHNE bezeichnung: Die setzt der Trigger private.preisliste_name_festhalten,
  // und der Client hat auf die Spalte kein Schreibrecht (42501). Der erzeugte
  // Typ kennt den Trigger nicht und verlangt sie deshalb; das `as` unten ist
  // die einzige Stelle, die das ueberbrueckt.
  const zeile: Omit<TablesInsert<'preisliste_uebersteuerung'>, 'bezeichnung'> = {
    preisliste_id: eingabe.preislisteId,
    nutzer_id: eingabe.nutzerId,
    // alsBerlinerZeitpunkt nur fuer einen tatsaechlich gesetzten Wert — der
    // Aktivieren-Dialog laesst den Aktivieren-Knopf ohnehin nur bei
    // giltBis !== '' zu (Preislisten.tsx), diese Zeile schuetzt trotzdem
    // gegen einen leeren Aufruf von anderswo.
    gilt_bis: eingabe.giltBis === '' ? eingabe.giltBis : alsBerlinerZeitpunkt(eingabe.giltBis),
  }
  const { data, error, status } = await client
    .from('preisliste_uebersteuerung')
    .insert(zeile as TablesInsert<'preisliste_uebersteuerung'>)
    .select(UEBERSTEUERUNG_SPALTEN)
    .single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23514') throw fehlerMitSatz(basis, 'Das Ende muss nach dem Beginn liegen.')
    if (error.code === '23503') throw fehlerMitSatz(basis, 'Diese Preisliste gibt es nicht mehr.')
    throw basis
  }

  return zuUebersteuerung(data as unknown as UebersteuerungZeile)
}

const FESTPREISLISTE_FEHLT_SATZ = 'Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.'
const LISTE_NICHT_LEER_SATZ = 'Diese Liste ist nicht leer. Sie lässt sich nur noch ausblenden.'

/**
 * Festpreise jetzt beenden (nur vorwaerts, wird protokolliert). Die Saetze
 * SK118 bis SK120 kommen aus der Datenbank und werden unveraendert gezeigt.
 */
export async function beendeFestpreise(client: Kassenclient, preislisteId: string): Promise<void> {
  const { error, status } = await client.rpc('festpreise_beenden', { p_preisliste_id: preislisteId })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
}

/** Festpreisliste ausblenden (setzt aktiv = false und beendet laufende Festpreise). */
export async function blendeFestpreiseAus(client: Kassenclient, preislisteId: string): Promise<void> {
  const { error, status } = await client.rpc('festpreise_ausblenden', { p_preisliste_id: preislisteId })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
}

/** Einblenden ist ein schlichtes Update; die Zeile muss es noch geben. */
export async function blendeFestpreiseEin(client: Kassenclient, preislisteId: string): Promise<void> {
  const { error, status } = await client
    .from('preisliste')
    .update({ aktiv: true })
    .eq('id', preislisteId)
    .select('id')
    .single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === 'PGRST116') throw fehlerMitSatz(basis, FESTPREISLISTE_FEHLT_SATZ)
    throw basis
  }
}

/**
 * Leere Festpreisliste loeschen. 23503: inzwischen hat jemand einen Preis
 * eingetragen (Fremdschluessel restrict). Leeres Ergebnis: die Zeile war
 * schon weg, die RLS laesst einen Delete ohne Treffer still durch.
 */
export async function loescheFestpreise(client: Kassenclient, preislisteId: string): Promise<void> {
  const { data, error, status } = await client.from('preisliste').delete().eq('id', preislisteId).select('id')

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23503') throw fehlerMitSatz(basis, LISTE_NICHT_LEER_SATZ)
    throw basis
  }
  if ((data ?? []).length === 0) throw new AppError(FESTPREISLISTE_FEHLT_SATZ, { klasse: 'dauerhaft' })
}

/** Die ids der Festpreislisten, die sich loeschen lassen. */
export async function ladeLoeschbarkeit(client: Kassenclient): Promise<Set<string>> {
  const { data, error, status } = await client.rpc('festpreise_loeschbar')
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const zeilen = (data ?? []) as unknown as { preisliste_id: string; loeschbar: boolean }[]
  return new Set(zeilen.filter((z) => z.loeschbar).map((z) => z.preisliste_id))
}

/** Ein Protokolleintrag: Festpreise wurden vorzeitig beendet. */
export interface Beendung {
  id: string
  preislisteId: string
  /** Der Name der Liste beim Beenden; setzt die Datenbank (B-1). */
  bezeichnung: string
  von: string
  bis: string
  beendetVon: string
}

export async function ladeBeendungen(client: Kassenclient): Promise<Beendung[]> {
  const { data, error, status } = await client.rpc('festpreise_beendungen')
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const zeilen = (data ?? []) as unknown as {
    id: string; preisliste_id: string; von: string; bis: string; beendet_von: string; bezeichnung: string
  }[]
  return zeilen.map((z) => ({
    id: z.id, preislisteId: z.preisliste_id, bezeichnung: z.bezeichnung,
    von: z.von, bis: z.bis, beendetVon: z.beendet_von,
  }))
}
