import type { TablesInsert } from '../lib/database.types'
import type { Kassenclient } from '../lib/supabase'
import { AppError, zuAppError } from '../lib/errors'
import { alsBerlinerZeitpunkt } from '../lib/datetime'
import type { AktivePreisliste } from '../kasse/typen'
import type { Wiederholungsregel } from '../preisliste/typen'

/**
 * Der Zugriff auf public.preisliste, public.preisliste_position und
 * public.preisliste_uebersteuerung (Etappe 10, F-15, F-40 bis F-45).
 *
 * Der Client wird UEBERGEBEN und nicht importiert, aus demselben Grund wie
 * in jedem anderen data/-Modul (siehe src/data/lieferant.ts).
 *
 * SCHREIBEN LAEUFT DIREKT AUF DIE TABELLEN, NICHT UEBER EINE RPC — wie bei
 * lieferant/kategorie: die Migration 20260912010000_sonderlisten_pflege.sql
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
 * preisliste_position und preisliste_uebersteuerung bekommen NUR insert
 * (append-only, F-44 bzw. F-43).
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

/** Ein aktueller Sonderpreis-Stand einer Liste, fuer die Detailseite. */
export interface PreislistePosition {
  artikelId: string
  preisCent: number
  gueltigAb: string
}

interface PreislistePositionZeile {
  artikel_id: string
  preis_cent: number
  gueltig_ab: string
}

/**
 * Der aktuelle Preisstand je Artikel EINER Sonderliste (jeweils der
 * juengste gueltig_ab). Analog zu ladeVerkaufspreise in artikel.ts: der
 * ERSTE Treffer je Artikel gewinnt, weil absteigend sortiert wird.
 */
export async function ladePreislistePositionen(
  client: Kassenclient,
  preislisteId: string,
): Promise<PreislistePosition[]> {
  const { data, error, status } = await client
    .from('preisliste_position')
    .select('artikel_id,preis_cent,gueltig_ab')
    .eq('preisliste_id', preislisteId)
    .order('gueltig_ab', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const ergebnis: PreislistePosition[] = []
  const gesehen = new Set<string>()
  for (const zeile of (data ?? []) as unknown as PreislistePositionZeile[]) {
    if (gesehen.has(zeile.artikel_id)) continue
    gesehen.add(zeile.artikel_id)
    ergebnis.push({ artikelId: zeile.artikel_id, preisCent: zeile.preis_cent, gueltigAb: zeile.gueltig_ab })
  }
  return ergebnis
}

/**
 * Eine Sonderpreis-Position anhaengen (Entscheidung 2: positionsweise, ein
 * Insert je Absenden — kein Beleg wie beim Wareneingang). Traegt auch fuer
 * einen Artikel, der in dieser Liste schon einen Preis hat: F-44 verbietet
 * das Ueberschreiben, nicht das Anhaengen (der neue Stand mit spaeterem
 * gueltig_ab gewinnt danach).
 */
export async function fuegePreislistePositionHinzu(
  client: Kassenclient,
  eingabe: { preislisteId: string; artikelId: string; preisCent: number },
): Promise<PreislistePosition> {
  const { data, error, status } = await client
    .from('preisliste_position')
    .insert({ preisliste_id: eingabe.preislisteId, artikel_id: eingabe.artikelId, preis_cent: eingabe.preisCent })
    .select('artikel_id,preis_cent,gueltig_ab')
    .single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23503') throw fehlerMitSatz(basis, 'Dieses Getränk ist unbekannt oder deaktiviert.')
    if (error.code === '23514') throw fehlerMitSatz(basis, 'Der Preis ist unzulässig. Bitte einen Wert ab 0 eintragen.')
    throw basis
  }

  const zeile = data as unknown as PreislistePositionZeile
  return { artikelId: zeile.artikel_id, preisCent: zeile.preis_cent, gueltigAb: zeile.gueltig_ab }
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
