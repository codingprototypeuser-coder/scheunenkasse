import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import { zuAppError } from '../lib/errors'
import type {
  Abschlussergebnis,
  Abschlusszeile,
  Anlassart,
  Beteiligter,
  Detaildaten,
  Gegenzeichner,
  Gegenzeichnungsergebnis,
  Korrekturergebnis,
  Korrekturfeld,
  Periode,
  Zaehlzeile,
} from '../abschluss/typen'

/**
 * Der Zugriff auf den Kassenabschluss (F-50 bis F-55) — die einzige Stelle der
 * Anwendung, die public.kassenabschluss_periode, public.kassenabschluss_buchen,
 * public.gegenzeichner_auswahl, public.v_kassenabschluss_stand,
 * public.kassenabschluss_gegenzeichnen, public.kassenabschluss_korrigieren und
 * public.abschluss_beteiligte kennt. Dazu kommen zwei Lesewege auf dieselbe
 * Sicht: alle wartenden Abrechnungen (`ladeWartendeAbschluesse`) und eine
 * einzelne frisch (`ladeAbschlusszeile`).
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts).
 * Die Domaenenform kommt per `import type` aus src/abschluss/typen.ts —
 * ein seitlicher Import, den der Uebersetzer restlos entfernt (CLAUDE.md).
 *
 * HIER WIRD NICHT GERECHNET. Soll, Ist, Differenz, Uebergabebetrag und ihre
 * korrigierten Gegenstuecke kommen fertig aus der Datenbank (N-13, N-07).
 * Bildete diese Stelle eine dieser Zahlen selbst, gaebe es zwei Umsetzungen
 * derselben Regel, und die zweite driftete beim ersten Sonderfall. Das gilt
 * auch fuer den Zeitraum: Der Client uebergibt nirgends einen Zeitstempel.
 */

/**
 * Der erzeugte Args-Typ von kassenabschluss_buchen kennt p_gegenzeichner_id und
 * p_anlass_notiz nur als `string`, obwohl die Gegenzeichnung optional ist und
 * NULL fachlich ausgewertet wird (F-52) und eine fehlende Anlassnotiz ebenso
 * NULL ist. Derselbe Mangel wie bei artikel_speichern — der Typgenerator
 * leitet Nullbarkeit aus SQL-Parameterdeklarationen nicht ab.
 *
 * Zwei getrennte Pruefungen, wie in src/data/artikel.ts begruendet:
 * `satisfies Record<keyof …, unknown>` haelt die Schluesselmenge fest, der
 * Cast ueberbrueckt danach nur noch die Nullbarkeit dieser beiden Argumente.
 * Ein `?? undefined` schiede aus: PostgREST sucht die Funktion ueber die
 * Namen der uebergebenen Argumente, ein weggelassenes p_gegenzeichner_id oder
 * p_anlass_notiz traefe gar keine Funktion (42883).
 */
type AbschlussBuchenArgsGeneriert = Database['public']['Functions']['kassenabschluss_buchen']['Args']

/**
 * Die Spalten des Verlaufs, ausgeschrieben. Ein select('*') faellt so auf, und
 * die Zeilen bleiben schmal. Seit F-53 sind das die 18 Spalten der Sicht
 * v_kassenabschluss_stand, nicht mehr die der Tabelle.
 *
 * OHNE EINGEBETTETEN NAMEN, und das ist eine Entscheidung: Der Verlauf zeigt
 * OB gegengezeichnet wurde (F-54), nicht von wem. Ein
 * nutzer_profil(anzeigename) waere hier zweifach unmoeglich — die Einbettung
 * ist wegen der zwei Fremdschluessel auf nutzer_profil mehrdeutig (PGRST201),
 * und nutzer_profil_eigenes_lesen liesse ohnehin nur das eigene Profil durch.
 *
 * WELCHE ZEILEN ANKOMMEN, ENTSCHEIDET DIE POLICY kassenabschluss_lesen: ein
 * Verwalter sieht alle, ein Benutzer die eigenen und die von ihm
 * gegengezeichneten. Die Maske sagt das in ihrer Ueberschrift, statt eine
 * Teilliste als Ganzes auszugeben.
 */
const VERLAUF_SPALTEN =
  'id,nutzer_id,zeitraum_von,zeitraum_bis,abgeschlossen_am,soll_cent,ist_cent,' +
  'differenz_cent,uebergabe_cent,wechselgeld_start_cent,wechselgeld_rest_cent,' +
  'soll_korrigiert_cent,ist_korrigiert_cent,uebergabe_korrigiert_cent,' +
  'differenz_korrigiert_cent,korrigiert,gegenzeichner_id,gegengezeichnet_am,' +
  'anlass_art,anlass_notiz,bestaetigung_pflichtig,bestaetigt_von,bestaetigt_am'

interface PeriodeRoh {
  hat_vorgaenger: boolean
  zeitraum_von?: string
  wechselgeld_start_cent?: number
  anzahl_bons?: number
  anzahl_bargeld?: number
}

interface AbschlussRoh {
  abschluss_id: string
  bereits_gebucht: boolean
  soll_cent: number
  ist_cent: number
  differenz_cent: number
  uebergabe_cent: number
  zeitraum_von: string
  zeitraum_bis: string
}

/** Eine Zeile, wie public.v_kassenabschluss_stand sie liefert. */
interface VerlaufRohzeile {
  id: string
  nutzer_id: string
  zeitraum_von: string
  zeitraum_bis: string
  abgeschlossen_am: string
  soll_cent: number
  ist_cent: number
  differenz_cent: number
  uebergabe_cent: number
  wechselgeld_start_cent: number
  wechselgeld_rest_cent: number
  soll_korrigiert_cent: number
  ist_korrigiert_cent: number
  uebergabe_korrigiert_cent: number
  differenz_korrigiert_cent: number
  korrigiert: boolean
  gegenzeichner_id: string | null
  gegengezeichnet_am: string | null
  anlass_art: Anlassart
  anlass_notiz: string | null
  bestaetigung_pflichtig: boolean
  bestaetigt_von: string | null
  bestaetigt_am: string | null
}

/** Eine Zeile, wie public.kassenabschluss_zaehlung sie liefert. */
interface ZaehlungRohzeile {
  stueckelung_cent: number
  anzahl: number
}

/** Eine Zeile, wie public.kassenabschluss_korrektur sie liefert. */
interface KorrekturRohzeile {
  id: string
  nutzer_id: string
  feld: Korrekturfeld
  wert_cent: number
  begruendung: string
  erstellt_am: string
}

/**
 * Der Kopf der Abschlussmaske: Zeitraumbeginn, Anfangswechselgeld, Anzahlen.
 *
 * OHNE SOLLBESTAND. Wer ihn vor dem Zaehlen sieht, zaehlt auf ihn hin. Die
 * Datenbank nennt ihn nicht, und der Typ Periode hat kein Feld dafuer.
 */
export async function ladePeriode(client: Kassenclient): Promise<Periode> {
  const { data, error, status } = await client.rpc('kassenabschluss_periode')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as PeriodeRoh

  return {
    hatVorgaenger: roh.hat_vorgaenger,
    zeitraumVon: roh.zeitraum_von ?? null,
    wechselgeldStartCent: roh.wechselgeld_start_cent ?? null,
    anzahlBons: roh.anzahl_bons ?? 0,
    anzahlBargeld: roh.anzahl_bargeld ?? 0,
  }
}

/**
 * Die Kasse abschliessen. Idempotent ueber die vom Aufrufer vergebene Kennung
 * (N-04); die Wiederholung liefert die GESPEICHERTEN Zahlen.
 *
 * `zeitraumVon` ist der Periodenbeginn, den der Zaehlende beim Zaehlen GESEHEN
 * hat — eine Behauptung, die die Datenbank prueft und im Zweifel ablehnt
 * (SK051, dieselbe Hausform wie die behauptete Summe beim Kassieren, F-45).
 * Ohne sie schriebe ein zweites Geraet, dessen Maske noch den alten Zeitraum
 * zeigt, einen Abschluss ueber die Minuten seit dem fremden — mit der vollen
 * gezaehlten Summe und derselben Tresoruebergabe ein zweites Mal. Der Wert wird
 * unveraendert durchgereicht und NIE aus einem Date neu gebildet: Er muss
 * mikrosekundengenau derselbe bleiben.
 */
export async function bucheAbschluss(
  client: Kassenclient,
  abschlussId: string,
  zeitraumVon: string,
  zeilen: Zaehlzeile[],
  wechselgeldRestCent: number,
  gegenzeichnerId: string | null,
  anlassArt: Exclude<Anlassart, 'unbekannt'>,
  anlassNotiz: string | null,
): Promise<Abschlussergebnis> {
  const argumente = {
    p_abschluss_id: abschlussId,
    p_zeitraum_von: zeitraumVon,
    // Die Schluessel INNERHALB der Zaehlung sind snake_case: Die RPC liest
    // e ->> 'stueckelung_cent'; ein durchgereichtes stueckelungCent faende sie
    // nicht.
    p_zaehlung: zeilen.map((zeile) => ({
      stueckelung_cent: zeile.stueckelungCent,
      anzahl: zeile.anzahl,
    })),
    p_wechselgeld_rest_cent: wechselgeldRestCent,
    p_gegenzeichner_id: gegenzeichnerId,
    p_anlass_art: anlassArt,
    // Leerraum wird hier zu null, damit ein versehentliches Leerzeichen keinen
    // Abschluss verweigert. Die RPC prueft es trotzdem (SK056) — es gibt
    // keinen vertrauenswuerdigen Client.
    p_anlass_notiz: anlassNotiz === null ? null : (anlassNotiz.trim() || null),
  } satisfies Record<keyof AbschlussBuchenArgsGeneriert, unknown>

  const { data, error, status } = await client.rpc(
    'kassenabschluss_buchen',
    // Nur noch die Nullbarkeit von p_gegenzeichner_id und p_anlass_notiz
    // ueberbrueckt.
    argumente as unknown as AbschlussBuchenArgsGeneriert,
  )

  if (error !== null && error !== undefined) {
    // SK080 bis SK087 formulieren bereits deutsche Saetze fuer den Tresen;
    // zuAppError reicht sie unveraendert durch (Ruling R25). Uebersetzt wird
    // hier nichts (Ruling R23).
    throw zuAppError(error, status)
  }

  const antwort = data as unknown as AbschlussRoh

  return {
    abschlussId: antwort.abschluss_id,
    bereitsGebucht: antwort.bereits_gebucht,
    sollCent: antwort.soll_cent,
    istCent: antwort.ist_cent,
    differenzCent: antwort.differenz_cent,
    uebergabeCent: antwort.uebergabe_cent,
    zeitraumVon: antwort.zeitraum_von,
    zeitraumBis: antwort.zeitraum_bis,
  }
}

/** Die eine Abbildung der Sicht auf `Abschlusszeile`, fuer alle Lesewege. */
function zeileAusRoh(zeile: VerlaufRohzeile): Abschlusszeile {
  return {
    id: zeile.id,
    nutzerId: zeile.nutzer_id,
    zeitraumVon: zeile.zeitraum_von,
    zeitraumBis: zeile.zeitraum_bis,
    abgeschlossenAm: zeile.abgeschlossen_am,
    sollCent: zeile.soll_cent,
    istCent: zeile.ist_cent,
    differenzCent: zeile.differenz_cent,
    uebergabeCent: zeile.uebergabe_cent,
    wechselgeldStartCent: zeile.wechselgeld_start_cent,
    wechselgeldRestCent: zeile.wechselgeld_rest_cent,
    sollKorrigiertCent: zeile.soll_korrigiert_cent,
    istKorrigiertCent: zeile.ist_korrigiert_cent,
    uebergabeKorrigiertCent: zeile.uebergabe_korrigiert_cent,
    differenzKorrigiertCent: zeile.differenz_korrigiert_cent,
    korrigiert: zeile.korrigiert,
    // gegengezeichnet ist KEINE Spalte der Sicht — abgeleitet aus dem
    // Zeitstempel statt aus gegenzeichner_id. Die Tabellenbedingung
    // kassenabschluss_gegenzeichnung_vollstaendig garantiert, dass Kennung und
    // Zeitstempel gemeinsam gesetzt oder gemeinsam leer sind; beide Wege
    // fuehren also zum selben Ergebnis, und der Zeitstempel ist der, den der
    // Dialog ohnehin anzeigt.
    gegengezeichnet: zeile.gegengezeichnet_am !== null,
    gegenzeichnerId: zeile.gegenzeichner_id,
    gegengezeichnetAm: zeile.gegengezeichnet_am,
    bestaetigungPflichtig: zeile.bestaetigung_pflichtig,
    bestaetigtVon: zeile.bestaetigt_von,
    bestaetigtAm: zeile.bestaetigt_am,
    // Mit zweiter Person: Mitzaehlen oder Bestaetigung, gleich welche (3.22).
    mitZweiterPerson: zeile.gegengezeichnet_am !== null || zeile.bestaetigt_am !== null,
    anlassArt: zeile.anlass_art,
    anlassNotiz: zeile.anlass_notiz,
  }
}

/** Der Verlauf der Abschluesse, neueste zuerst (F-54), aus der Sicht. */
export async function ladeAbschluesse(
  client: Kassenclient,
  grenze: number,
): Promise<Abschlusszeile[]> {
  const { data, error, status } = await client
    .from('v_kassenabschluss_stand')
    .select(VERLAUF_SPALTEN)
    .order('zeitraum_bis', { ascending: false })
    .limit(grenze)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as VerlaufRohzeile[]).map(zeileAusRoh)
}

/**
 * Alle Abrechnungen, die auf Bestaetigung warten, aelteste zuerst.
 *
 * OHNE GRENZE: Der Abschnitt muss ALLE wartenden zeigen, sonst bliebe eine
 * Abrechnung jenseits der neuesten 20 unerreichbar und der Monat gesperrt
 * (Entwurf, „Erreichbarkeit“). Nur ab Verwalter sinnvoll; das entscheidet die
 * Seite, die Policy kassenabschluss_lesen laesst ohnehin nur zu, was erlaubt ist.
 */
export async function ladeWartendeAbschluesse(client: Kassenclient): Promise<Abschlusszeile[]> {
  const { data, error, status } = await client
    .from('v_kassenabschluss_stand')
    .select(VERLAUF_SPALTEN)
    .eq('bestaetigung_pflichtig', true)
    .is('bestaetigt_von', null)
    .order('zeitraum_bis', { ascending: true })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as VerlaufRohzeile[]).map(zeileAusRoh)
}

/**
 * Eine einzelne Abrechnung frisch aus der Sicht, `null` wenn es sie nicht
 * (mehr) gibt oder die Policy sie nicht zeigt.
 */
export async function ladeAbschlusszeile(
  client: Kassenclient,
  abschlussId: string,
): Promise<Abschlusszeile | null> {
  const { data, error, status } = await client
    .from('v_kassenabschluss_stand')
    .select(VERLAUF_SPALTEN)
    .eq('id', abschlussId)
    .maybeSingle()

  if (error !== null && error !== undefined) throw zuAppError(error, status)
  if (data === null || data === undefined) return null

  return zeileAusRoh(data as unknown as VerlaufRohzeile)
}

/**
 * Zaehlprotokoll und Korrekturen zu einem Abschluss (F-51, F-53).
 *
 * ZWEI ABFRAGEN UND KEINE EINBETTUNG: Eine Einbettung ueber den Fremdschluessel
 * lieferte fuer nutzer_profil still null (nutzer_profil_eigenes_lesen), und die
 * beiden Tabellen haengen nicht aneinander. Beide Policies folgen der
 * Sichtbarkeit ihres Abschlusses woertlich — wer die Zeile im Verlauf sieht,
 * sieht auch ihr Protokoll und ihre Korrekturen.
 */
export async function ladeAbschlussdetail(
  client: Kassenclient,
  abschlussId: string,
): Promise<Detaildaten> {
  const protokoll = await client
    .from('kassenabschluss_zaehlung')
    .select('stueckelung_cent,anzahl')
    .eq('kassenabschluss_id', abschlussId)
    .order('stueckelung_cent', { ascending: false })

  if (protokoll.error !== null && protokoll.error !== undefined) {
    throw zuAppError(protokoll.error, protokoll.status)
  }

  const korrekturen = await client
    .from('kassenabschluss_korrektur')
    .select('id,nutzer_id,feld,wert_cent,begruendung,erstellt_am')
    .eq('kassenabschluss_id', abschlussId)
    .order('erstellt_am', { ascending: false })

  if (korrekturen.error !== null && korrekturen.error !== undefined) {
    throw zuAppError(korrekturen.error, korrekturen.status)
  }

  return {
    zaehlung: ((protokoll.data ?? []) as unknown as ZaehlungRohzeile[]).map((zeile) => ({
      stueckelungCent: zeile.stueckelung_cent,
      anzahl: zeile.anzahl,
    })),
    korrekturen: ((korrekturen.data ?? []) as unknown as KorrekturRohzeile[]).map((zeile) => ({
      id: zeile.id,
      nutzerId: zeile.nutzer_id,
      feld: zeile.feld,
      wertCent: zeile.wert_cent,
      begruendung: zeile.begruendung,
      erstelltAm: zeile.erstellt_am,
    })),
  }
}

/**
 * Die Namen an einem Abschluss (F-52, F-53).
 *
 * Ueber eine Funktion, weil nutzer_profil_eigenes_lesen jedem nur das eigene
 * Profil zeigt. Sie verlangt mindestens Verwalter; die Seite ruft sie deshalb
 * nur dann. Das ist eine ANZEIGE-Entscheidung — durchgesetzt wird sie im Guard
 * der Datenbank (N-13).
 */
export async function ladeBeteiligte(
  client: Kassenclient,
  abschlussId: string,
): Promise<Beteiligter[]> {
  const { data, error, status } = await client.rpc('abschluss_beteiligte', {
    p_abschluss_id: abschlussId,
  })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []) as unknown as Beteiligter[]
}

/**
 * Einen abgeschlossenen Abschluss nachtraeglich gegenzeichnen (F-52).
 *
 * OHNE PARAMETER FUER DIE PERSON: Wer zeichnet, ist wer ruft. Idempotent —
 * ein zweiter Tipp derselben Person meldet `bereitsGezeichnet` statt zu
 * scheitern (N-04).
 */
export async function gegenzeichneNachtraeglich(
  client: Kassenclient,
  abschlussId: string,
): Promise<Gegenzeichnungsergebnis> {
  const { data, error, status } = await client.rpc('kassenabschluss_gegenzeichnen', {
    p_abschluss_id: abschlussId,
  })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const antwort = data as unknown as {
    abschluss_id: string
    bereits_gezeichnet: boolean
    bestaetigt_am: string
  }

  return {
    abschlussId: antwort.abschluss_id,
    bereitsGezeichnet: antwort.bereits_gezeichnet,
    bestaetigtAm: antwort.bestaetigt_am,
  }
}

/**
 * Eine Admin-Korrektur zu einem Abschluss schreiben (F-53).
 *
 * `feld` geht als snake_case-Zeichenkette hinaus: Die RPC prueft p_feld gegen
 * ('soll_cent','ist_cent','uebergabe_cent'). Die Kennung kommt vom Aufrufer
 * (N-04); die Wiederholung liefert den GESPEICHERTEN Eintrag.
 */
export async function bucheKorrektur(
  client: Kassenclient,
  id: string,
  abschlussId: string,
  feld: Korrekturfeld,
  wertCent: number,
  begruendung: string,
): Promise<Korrekturergebnis> {
  const { data, error, status } = await client.rpc('kassenabschluss_korrigieren', {
    p_id: id,
    p_abschluss_id: abschlussId,
    p_feld: feld,
    p_wert_cent: wertCent,
    p_begruendung: begruendung,
  })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const antwort = data as unknown as {
    korrektur_id: string
    abschluss_id: string
    bereits_gebucht: boolean
    feld: Korrekturfeld
    wert_cent: number
    erstellt_am: string
  }

  return {
    korrekturId: antwort.korrektur_id,
    abschlussId: antwort.abschluss_id,
    bereitsGebucht: antwort.bereits_gebucht,
    feld: antwort.feld,
    wertCent: antwort.wert_cent,
    erstelltAm: antwort.erstellt_am,
  }
}

/**
 * Die waehlbaren gegenzeichnenden Personen (F-52).
 *
 * Ueber eine Funktion, weil nutzer_profil_eigenes_lesen jedem Angemeldeten nur
 * das eigene Profil zeigt — eine Abfrage der Tabelle lieferte genau eine
 * Zeile, und zwar die falsche.
 */
export async function ladeGegenzeichner(client: Kassenclient): Promise<Gegenzeichner[]> {
  const { data, error, status } = await client.rpc('gegenzeichner_auswahl')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []) as unknown as Gegenzeichner[]
}
