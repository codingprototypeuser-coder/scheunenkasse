import { useEffect, useId, useRef, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useSession } from '../../auth/useSession'
import { Dialog } from '../../components/Dialog'
import { Handlungssymbol } from '../../components/Handlungssymbol'
import { Hinweis } from '../../components/Hinweis'
import { Datumsfeld } from '../../components/Datumsfeld'
import { Knopf } from '../../components/Knopf'
import { Rueckfrage } from '../../components/Rueckfrage'
import { useOffeneZeilen } from '../../components/useOffeneZeilen'
import { WAHLFLAECHE } from '../../components/wahlflaeche'
import { Zeilenaktionen } from '../../components/Zeilenaktionen'
import { Zeilenschalter } from '../../components/Zeilenschalter'
import { Warten } from '../../components/Warten'
import {
  beendeFestpreise, blendeFestpreiseAus, blendeFestpreiseEin, ladeAktivePreisliste, ladeBeendungen,
  ladeLoeschbarkeit, ladeSonderlisten,
  ladeUebersteuerungen, loescheFestpreise, setzeUebersteuerung, speicherePreisliste,
} from '../../data/preisliste'
import type { Beendung, Sonderliste, Uebersteuerung } from '../../data/preisliste'
import { BeendenRueckfrage, NORMALE_PREISE_SATZ } from '../../preisliste/BeendenRueckfrage'
import { Einschaltformular } from '../../preisliste/Einschaltformular'
import type { Wiederholungsregel } from '../../preisliste/typen'
import { Wiederholungsregelfeld } from '../../preisliste/Wiederholungsregelfeld'
import { regeltext } from '../../preisliste/regeltext'
import { alsEingabewert, formatiereDatum, formatiereUhrzeit, formatiereZeitpunkt } from '../../lib/datetime'
import { unlesbarSatz } from '../../lib/datumswert'
import { zuAppError } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import type { Zustand } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'
import { Seitenzweck } from '../../hilfe/Seitenzweck'

/**
 * Pflege der Preislisten (Etappe 10, F-40 bis F-43): die Standardliste (fest,
 * ueber diese Maske nicht anlegbar), alle Sonderlisten mit einem Dialog zum
 * Anlegen (Zeitfenster, Wiederholungsregel ODER nur manuell, Task 5), ein zweiter Dialog
 * je Zeile fuer "Jetzt aktivieren bis ..." (F-43, Entscheidung 3) und darunter
 * der "Aktivierungs-Verlauf" — das Protokoll aus F-43. Die Spezifikation nennt
 * die Sache "manuelle Uebersteuerung"; am Bildschirm heisst sie seit
 * Aenderung 2.7 "Aktivierung", weil der Knopf daneben "Jetzt aktivieren bis ..."
 * sagt und niemand ein Hauptwort lesen soll, zu dem er die Taetigkeit nie
 * gesehen hat. Die Bezeichner unten tragen den inneren Namen weiter.
 *
 * DERSELBE AUFBAU WIE src/pages/verwaltung/Lieferanten.tsx — Dialog-CRUD ueber
 * useAsync, `oeffnungRef`/`gehoertNochZumFormular` gegen die Rennen um ein
 * geschlossenes Formular, `arbeitet` als Wache auf jedem Aktionsknopf
 * (Rulings R63/R72/R79/R89/R100, dort ausgeschrieben). ZWEI STELLEN WEICHEN
 * AB, weil diese Maske ZWEI unabhaengige Dialoge fuehrt statt einem —
 * ausgeschrieben an den beiden Oeffnungskennungen unten und an `arbeitet`.
 *
 * Diese Maske ist KEINE Sicherheitsgrenze. Wer eine Sonderliste anlegen oder
 * eine Uebersteuerung setzen darf, entscheiden die Policies auf
 * public.preisliste bzw. public.preisliste_uebersteuerung (Task 2);
 * RequireRolle (Task 8) blendet sie nur aus.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17): src/lib/supabase.ts
 * wirft beim Auswerten des Moduls ohne Umgebung, und ein Import zoege den
 * Wurf in jeden Test, der diese Seite rendert. Die Datenbank kennt allein
 * src/data/preisliste.ts.
 */

/** Die feste Kennung der Standardliste (Migration 20260903020000_preislisten.sql:338). */
const STANDARDLISTE_ID = '44444444-4444-4444-8444-000000000001'
const STANDARDLISTE_BEZEICHNUNG = 'Normale Preise'

/**
 * Der Link „Preise“ in Knopfgestalt (Spezifikation 3.54): Er fuehrt auf eine
 * andere Seite und ist deshalb ein Link, steht aber zwischen Knoepfen und sieht
 * aus wie ein `zweit`-Knopf mit Symbol. Die Klassen sind die von Knopf.tsx,
 * ohne die Sperrarten: Ein Link wird nie gesperrt (Praezedenz
 * src/pages/verwaltung/Inventur.tsx, dort ohne Flaeche und Fokusrand).
 */
const PREISE_LINK_KLASSEN =
  'inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel border border-rand bg-flaeche px-4 font-medium text-text ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer'

/** So viele Eintraege von „Eingeschaltet“ stehen ohne Nachfrage da (Spez 3.99). */
const VERLAUF_KURZ = 5

/** Der Weg auf die Preisseite einer Festpreisliste, fuer beide Tabellen. */
function PreiseLink({ s }: { s: Sonderliste }) {
  return (
    <Link to={`/verwaltung/preislisten/${s.id}`} aria-label={`${s.bezeichnung}: Preise`} className={PREISE_LINK_KLASSEN}>
      <Handlungssymbol name="preise" />
      Preise
    </Link>
  )
}

/**
 * Das Formular im Dialog, waehrend getippt wird. Ohne `id` legt es eine NEUE
 * Sonderliste an, mit `id` aendert es die bestehende (Titel "Festpreise
 * bearbeiten"). Beim Bearbeiten wird `art` aus der gespeicherten Liste abgeleitet:
 * Wiederholungsregel, sonst Zeitfenster, sonst nur manuell. Ausgeblendet oder
 * eingeblendet wird nie ueber dieses Formular, sondern ueber eigene Knoepfe.
 */
interface Entwurf {
  id?: string
  bezeichnung: string
  art: 'fenster' | 'regel' | 'manuell'
  gueltigVon: string
  gueltigBis: string
  wiederholungsregel: Wiederholungsregel | null
  /** Spez 3.55: zeigt das Feld etwas, das kein lesbarer Zeitpunkt ist? */
  vonUnlesbar?: boolean
  bisUnlesbar?: boolean
}

function entwurfAus(s: Sonderliste): Entwurf {
  const art = s.wiederholungsregel !== null ? 'regel' : s.gueltigVon !== null && s.gueltigBis !== null ? 'fenster' : 'manuell'
  return {
    id: s.id,
    bezeichnung: s.bezeichnung,
    art,
    gueltigVon: art === 'fenster' ? alsEingabewert(s.gueltigVon) : '',
    gueltigBis: art === 'fenster' ? alsEingabewert(s.gueltigBis) : '',
    wiederholungsregel: art === 'regel' ? s.wiederholungsregel : null,
  }
}

/**
 * Eine offene Rueckfrage vor dem Ausblenden, Loeschen oder Beenden. Eigener
 * Name, weil `Rueckfrage` die gemeinsame Komponente ist (Spezifikation 3.7).
 */
interface OffeneRueckfrage {
  art: 'ausblenden' | 'loeschen' | 'beenden'
  id: string
  bezeichnung: string
  /** Gilt die Liste in diesem Augenblick? Beim Oeffnen festgehalten. */
  giltGerade: boolean
  /** Liess sich nicht pruefen, ob die Liste gilt? Dann sagt die Rueckfrage das, statt zu schweigen. */
  unklar?: boolean
  /** Nur fuer 'beenden': Hat die Liste eine Wiederholungsregel? */
  wiederholt?: boolean
  /** Nur fuer 'beenden': Ende des laufenden Durchgangs; ab dann gilt die Liste wieder nach ihrem Zeitplan. */
  giltBis?: string | null
}

/** Eine Zeile im Verlauf "Eingeschaltet", mit der Zeit, nach der sortiert wird. */
interface Verlaufszeile {
  schluessel: string
  zeit: number
  text: string
}

/**
 * Meldet einen fehlgeschlagenen Ladevorgang, dessen Folge harmlos ist (die
 * Seite zeigt dann eben weniger), mit `console.warn` statt gar nicht
 * (CLAUDE.md, "Fehler"). Das Warnen ist ein Effekt und kein Aufruf im Rendern,
 * damit ein Neuzeichnen nicht jedes Mal erneut warnt.
 */
function useWarneBeiFehler(zustand: Zustand<unknown>, text: string) {
  const fehler = zustand.phase === 'fehler' ? zustand.fehler : null
  useEffect(() => {
    if (fehler !== null) console.warn(text, fehler)
  }, [fehler, text])
}

const NEUER_ENTWURF: Entwurf = {
  bezeichnung: '', art: 'fenster', gueltigVon: '', gueltigBis: '', wiederholungsregel: null,
}

/**
 * Ist der Entwurf so weit ausgefuellt, dass speicherePreisliste ihn annehmen
 * kann? Dieselbe Bedingung sperrt unten den Speichern-Knopf UND den fruehen
 * Rueckweg in speichern() — die Eingabetaste im Feld schickt ebenfalls ab,
 * ohne den Knopf zu treffen.
 *
 * SCHLUSSDURCHSICHT-FIXRUNDE: Vor dieser Funktion pruefte beide Stellen nur
 * `bezeichnung.trim() === ''`. Bei art === 'regel' meldet
 * Wiederholungsregelfeld aber `null`, solange kein Wochentag gewaehlt ist
 * (siehe dessen Kopfkommentar) — der Knopf blieb trotzdem bedienbar, und
 * speicherePreisliste legte eine Sonderliste OHNE Zeitfenster UND ohne Regel
 * an. Dieselbe Luecke bestand bei art === 'fenster' mit nur einem gesetzten
 * Datum: Migration 20260911233255_aktive_preisliste_sonderlisten.sql
 * (preisliste_zeitfenster_beide_oder_keins) weist das serverseitig zwar mit
 * 23514 ab, aber ohne einen vorherigen, klaren Satz am Tresen. Beide Faelle
 * sind genau die Sonderliste, "die niemals greift" — der Migrationskommentar
 * zu preisliste_zeitfenster_beide_oder_keins nennt sie woertlich, und
 * niemandem fiele sie auf, weil sie anstandslos gespeichert wird.
 *
 * art === 'manuell' IST DAVON AUSDRUECKLICH AUSGENOMMEN: Eine Sonderliste
 * ohne Zeitfenster UND ohne Regel ist hier kein uebersehener Bug, sondern die
 * ABSICHTLICHE dritte Art aus F-41 ("... optional einen absoluten
 * Gueltigkeitszeitraum ... oder eine Wiederholungsregel"). Sie greift nie von
 * selbst — das ist der Punkt: Sie wirkt ausschliesslich, solange sie ueber
 * "Jetzt aktivieren bis ..." (Entscheidung 3) uebersteuert wird. Fuer sie
 * bleibt die Bezeichnung-Pruefung oben am Anfang der Funktion die einzige
 * Bedingung.
 */
function entwurfVollstaendig(entwurf: Entwurf): boolean {
  if (entwurf.bezeichnung.trim() === '') return false
  if (entwurf.art === 'fenster') return fensterGrund(entwurf) === null
  if (entwurf.art === 'regel') return entwurf.wiederholungsregel !== null
  return true
}

/**
 * Warum ein Zeitfenster noch nicht gespeichert werden kann, als Satz unter
 * den Feldern; null, wenn es passt (Spezifikation 3.55). Vorher stand bei
 * einem leeren, halb ausgefuellten oder verdrehten Fenster nur ein grauer
 * Knopf da. Der Vergleich als Zeichenkette ist erst nach der Formatpruefung
 * richtig: Beide Werte haben dann die Form JJJJ-MM-TTTHH:MM.
 */
function fensterGrund(entwurf: Entwurf): string | null {
  if (entwurf.vonUnlesbar === true) return unlesbarSatz('Von', 'datetime-local')
  if (entwurf.bisUnlesbar === true) return unlesbarSatz('Bis', 'datetime-local')
  if (entwurf.gueltigVon === '' || entwurf.gueltigBis === '') return 'Bitte „Von“ und „Bis“ eintragen.'
  if (entwurf.gueltigBis <= entwurf.gueltigVon) return '„Bis“ muss nach „Von“ liegen.'
  return null
}

export function Preislisten({ client }: { client: Kassenclient }) {
  // Nur fuer aktiviere() unten — dieselbe Herkunft wie darfStornieren in
  // Bons.tsx: die Seite liest die eigene Profilkennung ueber useSession und
  // nicht aus einem Formularfeld, das ein fremder Wert treffen koennte.
  const { profil } = useSession()
  const navigate = useNavigate()
  const listen = useAsync(() => ladeSonderlisten(client), [client])
  const verlauf = useAsync(() => ladeUebersteuerungen(client), [client])
  // Welche Festpreislisten sich loeschen lassen; solange das nicht geladen
  // ist, gilt keine als loeschbar, und die Zeile bietet "Ausblenden" an (nie
  // einen Knopf, der dann abgelehnt wird).
  const loeschbarLaden = useAsync(() => ladeLoeschbarkeit(client), [client])
  // Die gerade geltende Liste: fuer die Warnung beim Ausblenden; der Stand
  // bleibt als eigener Zustand mit neuLaden() stehen, damit er sich
  // wiederverwenden laesst.
  const aktuelle = useAsync(() => ladeAktivePreisliste(client), [client])
  const beendungen = useAsync(() => ladeBeendungen(client), [client])
  // Nur dieser Ladevorgang hat einen harmlosen Rueckfall: ohne Loeschbarkeit
  // bietet die Zeile "Ausblenden" an, und die Datenbank lehnt jede Aktion
  // ohnehin selbst ab. Fehler bei aktuelle und beendungen sind sichtbar.
  useWarneBeiFehler(loeschbarLaden, 'Loeschbarkeit der Festpreislisten nicht geladen; Zeilen bieten nur "Ausblenden" an.')
  const loeschbar = loeschbarLaden.phase === 'bereit' ? loeschbarLaden.daten : new Set<string>()

  const [zeigeAusgeblendete, setZeigeAusgeblendete] = useState(false)
  const [rueckfrage, setRueckfrage] = useState<OffeneRueckfrage | null>(null)
  const [aktionLaeuft, setAktionLaeuft] = useState(false)
  const [aktionFehler, setAktionFehler] = useState<string | null>(null)

  const { offen, klappe } = useOffeneZeilen()
  const [ganzerVerlauf, setGanzerVerlauf] = useState(false)
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const fensterGrundId = useId()
  const bezeichnungGrundId = useId()
  const [speicherFehler, setSpeicherFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)

  const [aktivierungsZiel, setAktivierungsZiel] =
    useState<{ id: string; bezeichnung: string } | null>(null)
  const [giltBis, setGiltBis] = useState('')
  const [aktivierungsFehler, setAktivierungsFehler] = useState<string | null>(null)
  const [aktiviert, setAktiviert] = useState(false)

  /**
   * Laeuft gerade ein Schreibvorgang? Wie Lieferanten.tsx (Rulings R63/R72):
   * `speichert` fuer den Anlegen-Dialog, `aktiviert` fuer den
   * Aktivieren-Dialog — beide zaehlen gleich mit, weil ein Browser das Veto
   * GEGEN JEDEN der beiden Dialoge uebergehen kann (Close-Watcher,
   * Dialog.tsx) und die Seite waehrenddessen offen daliegt, waehrend der
   * jeweilige Aufruf noch laeuft. Gesperrt wird dafuer NICHTS: Die
   * Aktionsknoepfe tragen `aria-busy`, ihre Handler eine Wache — sonst
   * verloere ein `disabled`-Knopf im selben Zug den Fokus, den ihm der Dialog
   * beim Schliessen gerade erst zurueckgegeben hat (Ruling R14).
   */
  const beschaeftigt = speichert || aktiviert || aktionLaeuft

  /**
   * Laeuft gerade etwas, das ein zweites Formular nicht vertraegt? Ruling
   * R100 wie in Lieferanten.tsx: `listen.laedtNach` zaehlt mit, weil sowohl
   * "Neu" als auch jedes "Jetzt aktivieren bis ..." aus einer Zeile heraus
   * geoeffnet wird, deren Inhalt waehrend eines Nachladevorgangs der von
   * VORHIN ist — fuer eine Sonderlisten-Zeile die Bezeichnung, die im
   * Dialogtitel des Aktivieren-Dialogs erscheint.
   *
   * `verlauf.laedtNach` ZAEHLT HIER BEWUSST NICHT MIT, anders als `listen`:
   * Der Verlauf ist ein reines Protokoll (F-43) ohne eigenen
   * Formular-Knopf, der eine seiner Zeilen in einen Dialog uebernaehme.
   *
   * Der Sachstand im Aktivieren-Dialog (Teil 4) liest seit Aenderung 3.56
   * nicht mehr aus `verlauf.daten`, sondern aus `aktuelle` (`geltendJetzt`
   * unten). Angesagt ist der Ladezustand des Verlaufs als eigener Satz unter
   * der Verlauf-Ueberschrift (Ruling R85).
   */
  const arbeitet = beschaeftigt || listen.laedtNach

  /**
   * ZWEI OEFFNUNGSKENNUNGEN STATT EINER (Ruling R79 fuer beide, aber
   * getrennt gefuehrt) — der Unterschied zu Lieferanten.tsx, das nur EIN
   * Formular kennt. `oeffnungRef` zaehlt jedes Oeffnen von oeffneAnlegen,
   * `zielOeffnungRef` jedes von oeffneAktivierung; jede Einreichung haelt
   * beim Absenden IHREN EIGENEN Stand fest (in speichern() bzw. aktiviere())
   * und vergleicht ihr Ergebnis auch nur gegen ihn.
   *
   * NICHT EIN GEMEINSAMER ZAEHLER: entwurf/speicherFehler und
   * aktivierungsZiel/aktivierungsFehler sind zwei getrennte Zustandspaare,
   * die sich nie gegenseitig ueberschreiben — ein Ergebnis von speichern()
   * ruehrt aktivierungsZiel nie an und umgekehrt. Ein gemeinsamer Zaehler
   * wuerde deshalb MEHR verwerfen als noetig: Kaeme der Erfolg eines
   * Anlegens zurueck, WAEHREND inzwischen (nach dessen eigenem Abschluss —
   * beide Dialoge bleiben ja durch `beschaeftigt` gegenseitig verriegelt,
   * solange der jeweils andere Aufruf laeuft) der Aktivieren-Dialog fuer eine
   * andere Zeile geoeffnet wurde, soll listen.neuLaden() trotzdem laufen: die
   * Liste UNTER dem offenen Aktivieren-Dialog zeigt dann den neuen Stand.
   * Ein gemeinsamer Zaehler verwuerfe das faelschlich als "ueberholt". Die
   * Ueberlegung ist dieselbe wie hinter frageVorLoeschen() in
   * Lieferanten.tsx ("KEINE neue Oeffnungskennung: Die Rueckfrage ist kein
   * Formular"), nur andersherum angewandt: ZWEI Formulare, aber KEINE
   * gemeinsame Kennung, weil beide eigenstaendig sind und sich nie
   * ueberschreiben koennen.
   */
  const oeffnungRef = useRef(0)
  const zielOeffnungRef = useRef(0)

  /**
   * Gehoert das Ergebnis von speichern() noch zu dem Anlegen-Dialog, aus dem
   * es abgeschickt wurde? DAS NETZ HINTER DER WACHE (Ruling R89), wie in
   * Lieferanten.tsx: oeffneAnlegen ist synchron, es gibt also gar kein
   * Fenster zwischen Klick und fertigem Entwurf, und die Wache oben (ueber
   * `arbeitet`) haelt bis ins finally von speichern(), wo `speichert`
   * zurueckfaellt — der Weg ist damit auch hier konstruktiv unerreichbar und
   * traegt keinen eigenen Testfall, aus demselben Grund wie dort.
   */
  function gehoertNochZumFormular(oeffnung: number): boolean {
    return oeffnung === oeffnungRef.current
  }

  /**
   * Dieselbe Wache wie gehoertNochZumFormular, fuer den Aktivieren-Dialog.
   * NICHT WEGZULASSEN wie bei Lieferanten.tsx' loeschen(): Anders als die
   * Rueckfrage dort fasst aktiviere() bei Erfolg `aktivierungsZiel` selbst
   * an (setAktivierungsZiel(null)) — genau das raeumt bei Erfolg frische
   * Eingaben eines inzwischen NEU geoeffneten Aktivieren-Dialogs weg, wenn
   * das Ergebnis ungeprueft durchginge (dieselbe Gefahr wie beim `setEntwurf(null)`
   * in Lieferanten.tsx' speichern(), Ruling R63: "bei Erfolg raeumt
   * setEntwurf(null) die frischen Eingaben weg").
   */
  function gehoertNochZumZiel(oeffnung: number): boolean {
    return oeffnung === zielOeffnungRef.current
  }

  const verlaufGruppenId = useId()

  /**
   * Die Wache aus Ruling R63, wie in Lieferanten.tsx: Der Zustand, den sie
   * abfaengt, ist auf dem Bildschirm angesagt (aria-busy an beiden
   * Aktionsknopfarten, dazu der Satz "Die Liste wird neu geladen ..." unten,
   * Ruling R85).
   */
  function oeffneAnlegen() {
    if (arbeitet) return
    setSpeicherFehler(null)
    oeffnungRef.current += 1
    setEntwurf(NEUER_ENTWURF)
  }

  function oeffneAendern(s: Sonderliste) {
    if (arbeitet) return
    setSpeicherFehler(null)
    oeffnungRef.current += 1
    setEntwurf(entwurfAus(s))
  }

  function frageVorAktion(art: OffeneRueckfrage['art'], s: Sonderliste) {
    if (arbeitet) return
    setAktionFehler(null)
    setRueckfrage({
      art,
      id: s.id,
      bezeichnung: s.bezeichnung,
      giltGerade: aktuelle.phase === 'bereit' && aktuelle.daten.id === s.id,
      unklar: aktuelle.phase !== 'bereit',
    })
  }

  function frageVorBeenden(aktiv: { id: string; bezeichnung: string; giltBis: string | null }) {
    if (arbeitet) return
    setAktionFehler(null)
    setRueckfrage({
      art: 'beenden',
      id: aktiv.id,
      bezeichnung: aktiv.bezeichnung,
      giltGerade: true,
      wiederholt: listen.daten?.find((s) => s.id === aktiv.id)?.wiederholungsregel != null,
      giltBis: aktiv.giltBis,
    })
  }

  function ladeAllesNeu() {
    listen.neuLaden()
    beendungen.neuLaden()
    loeschbarLaden.neuLaden()
    aktuelle.neuLaden()
    verlauf.neuLaden()
  }

  /**
   * Ausblenden, Einblenden oder Loeschen. Die Rueckfrage schliesst auch im
   * Fehlerfall: der Satz steht neben der Liste, die danach neu geladen wird
   * (etwa wenn ein zweites Geraet inzwischen einen Preis eingetragen hat).
   */
  async function fuehreAus(art: 'ausblenden' | 'einblenden' | 'loeschen' | 'beenden', id: string) {
    setAktionFehler(null)
    setAktionLaeuft(true)
    try {
      if (art === 'ausblenden') await blendeFestpreiseAus(client, id)
      else if (art === 'einblenden') await blendeFestpreiseEin(client, id)
      else if (art === 'beenden') await beendeFestpreise(client, id)
      else await loescheFestpreise(client, id)
    } catch (fehler) {
      setAktionFehler(zuAppError(fehler).message)
    } finally {
      setRueckfrage(null)
      setAktionLaeuft(false)
      ladeAllesNeu()
    }
  }

  function oeffneAktivierung(id: string, bezeichnung: string) {
    // Hier traegt die Wache aus Ruling R100 die eigentliche Last:
    // `bezeichnung` ist die Zeile, die der Klick getroffen hat, und waehrend
    // eines Nachladevorgangs ist ihr Inhalt der von vorhin — der Dialogtitel
    // zeigte sonst einen Namen, der gerade schon geaendert wurde.
    if (arbeitet) return
    setAktivierungsFehler(null)
    setGiltBis('')
    zielOeffnungRef.current += 1
    setAktivierungsZiel({ id, bezeichnung })
    // Spez 3.59: Der Hinweis „Gerade gelten Festpreise“ fragt beim Oeffnen
    // neu. Stand die Seite offen, waehrend ein Zeitfenster begann oder
    // endete, zeigte er sonst den Stand vom Laden der Seite.
    aktuelle.neuLaden()
  }

  async function speichern(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return

    const bezeichnung = entwurf.bezeichnung.trim()
    // Dieselbe Bedingung sperrt unten die Schaltflaeche. Hier noch einmal,
    // weil die Eingabetaste im Feld ebenfalls abschickt.
    if (!entwurfVollstaendig(entwurf)) return

    setSpeicherFehler(null)
    setSpeichert(true)
    // Ruling R79: der Stand der Oeffnungskennung BEIM ABSENDEN.
    const oeffnung = oeffnungRef.current
    try {
      const gespeichert = await speicherePreisliste(client, {
        ...(entwurf.id !== undefined && { id: entwurf.id }),
        bezeichnung,
        // Leer heisst "kein Zeitfenster" und damit null — dieselbe Regel wie
        // bei einem optionalen Textfeld (vgl. `kontakt` in Lieferanten.tsx).
        // Bei art === 'regel' gilt kein Zeitfenster, unabhaengig davon, was
        // vorher im anderen Reiter stand. Bei art === 'manuell' fallen alle
        // drei Felder unten schon durch die jeweilige === 'fenster'/'regel'-
        // Pruefung auf null — genau das will F-41 ("optional").
        gueltigVon: entwurf.art === 'fenster' && entwurf.gueltigVon !== '' ? entwurf.gueltigVon : null,
        gueltigBis: entwurf.art === 'fenster' && entwurf.gueltigBis !== '' ? entwurf.gueltigBis : null,
        wiederholungsregel: entwurf.art === 'regel' ? entwurf.wiederholungsregel : null,
        // Beim Aendern sendet die Datenschicht `aktiv` nicht mit; der Wert
        // zaehlt nur beim Anlegen.
        aktiv: true,
      })
      if (!gehoertNochZumFormular(oeffnung)) return
      setEntwurf(null)
      // Eine Wahrheit, nicht zwei: die Liste kommt vom Server zurueck, statt
      // hier von Hand nachgepflegt zu werden.
      // Auch die Loeschbarkeit und die Beendungen: eine neue Liste ist leer
      // und damit loeschbar, ein Aendern kann sie in den Lauf bringen.
      ladeAllesNeu()
      // NACH DEM ANLEGEN gleich auf die Preisseite (Spezifikation 3.54): Eine
      // neue Liste ohne Festpreise wirkt nicht, und der Weg dorthin wurde
      // nicht gefunden. Das Neuladen oben bleibt: Wird die Seite dabei
      // ausgehaengt, verwirft useAsync die Antworten (`abgebrochen`); bleibt
      // sie stehen, zeigt sie die neue Liste. Bearbeiten bleibt hier.
      if (entwurf.id === undefined) {
        void navigate(`/verwaltung/preislisten/${gespeichert.id}`, { state: { angelegt: true } })
      }
    } catch (fehler) {
      if (!gehoertNochZumFormular(oeffnung)) {
        // Kein stilles Scheitern (CLAUDE.md): Das Ergebnis gehoert zu einem
        // Formular, das nicht mehr offen ist (Ruling R79). Der Fehler wird
        // verworfen, weil kein Element mehr da ist, das ihn zeigen koennte —
        // aber nicht verschwiegen. `warn` und nicht `error` (Ruling R101):
        // Das Ergebnis war nicht falsch, es war nur zu spaet.
        console.warn(
          'Speichern einer inzwischen geschlossenen Festpreisliste ist gescheitert; Ergebnis verworfen.',
          fehler,
        )
        return
      }
      // Der Dialog bleibt offen und behaelt die Eingabe — sonst muesste
      // alles noch einmal getippt werden.
      setSpeicherFehler(zuAppError(fehler).message)
    } finally {
      // Ausserhalb des Vergleichs: `speichert` gehoert zum AUFRUF und nicht
      // zum Formular. Bliebe die Marke stehen, waere die Maske dauerhaft als
      // beschaeftigt gemeldet und ihre Wachen sperrten sie fuer immer aus.
      setSpeichert(false)
    }
  }

  async function aktiviere() {
    // profil ist ausserhalb der Ladephase nie null — die Route liegt hinter
    // RequireRolle (Task 8), das erst nach geladenem Profil rendert. Die
    // Wache steht trotzdem da: eine Uebersteuerung ohne eigenes Profil waere
    // ein Fehler, kein Sonderfall zum Stillschweigen (CLAUDE.md, „Fehler").
    // SICHTBAR und nicht nur intern abgefangen: der Aktivieren-Knopf unten
    // traegt `profil === null` in seinem `disabled` — ein Klick, den niemand
    // scheitern sieht, waere stilles Scheitern durch die Hintertuer.
    if (aktivierungsZiel === null || giltBis === '' || profil === null) return

    setAktivierungsFehler(null)
    setAktiviert(true)
    // Ruling R79, fuer den Aktivieren-Dialog: der Stand SEINER Oeffnungskennung
    // beim Absenden — siehe gehoertNochZumZiel oben.
    const oeffnung = zielOeffnungRef.current
    try {
      await setzeUebersteuerung(client, {
        preislisteId: aktivierungsZiel.id,
        nutzerId: profil.id,
        giltBis,
      })
      if (!gehoertNochZumZiel(oeffnung)) return
      setAktivierungsZiel(null)
      // Eine neue Anordnung aendert, was gerade gilt, was benutzt ist und
      // was ausgeblendet werden darf: alles neu, nicht nur der Verlauf.
      ladeAllesNeu()
    } catch (fehler) {
      if (!gehoertNochZumZiel(oeffnung)) {
        console.warn(
          'Aktivieren einer inzwischen geschlossenen Uebersteuerung ist gescheitert; Ergebnis verworfen.',
          fehler,
        )
        return
      }
      setAktivierungsFehler(zuAppError(fehler).message)
    } finally {
      setAktiviert(false)
    }
  }

  /**
   * Der Name einer Liste im Verlauf: der beim Einschalten oder Beenden
   * festgehaltene, nicht der von heute (Handabnahme 25.11.2026, Befund B-1).
   * Die Standardliste heisst am Bildschirm immer „Normale Preise“.
   */
  function nameImVerlauf(preislisteId: string, festgehalten: string): string {
    return preislisteId === STANDARDLISTE_ID ? STANDARDLISTE_BEZEICHNUNG : festgehalten
  }

  function beschreibung(s: Sonderliste): string {
    if (s.wiederholungsregel !== null) return regeltext(s.wiederholungsregel)
    if (s.gueltigVon !== null && s.gueltigBis !== null) {
      return `Zeitfenster: ${formatiereZeitpunkt(s.gueltigVon)} bis ${formatiereZeitpunkt(s.gueltigBis)}`
    }
    // Die Liste „Nur beim Einschalten“: Sie gilt, solange jemand sie einschaltet. Das
    // ist eine Art der Gueltigkeit, kein fehlender Wert.
    return 'Nur beim Einschalten'
  }

  /**
   * Fuer die Infozeile im Einschalten-Dialog (Teil 4): Entscheidung 3
   * begruendet „Einschalten bis …“ unter anderem damit, laufende Festpreise
   * vorzeitig abzuloesen. Ohne den Hinweis saehe niemand, dass ein zu frueh
   * gewaehltes „Gilt bis“ die ALTEN Festpreise danach wieder aufleben liesse.
   *
   * Die Antwort kommt aus `aktuelle_preisliste()` (Aenderung 3.56), nicht aus
   * einer eigenen Auswertung des Verlaufs. Die fruehere Fassung pruefte nur
   * gilt_ab/gilt_bis der Anordnungen und uebersah Beendungen (Befund
   * 01.12.2026: „Gerade eingeschaltet … bis 23:30“ nach „Jetzt beenden“ um
   * 21:04). Die Regel samt Beendungen, Rang und ausgeblendeten Listen steht
   * in private.festpreise_gruende; eine zweite Umsetzung hier wuerde driften.
   * Die DB-Antwort nennt auch Zeitfenster und Wiederholung. Das ist gewollt:
   * Auch die leben nach einem zu frueh gewaehlten Ende wieder auf, und
   * deshalb heisst der Satz wie das Banner der Seite „Gerade gelten
   * Festpreise“ statt „Gerade eingeschaltet“. `null` bei Standardliste,
   * waehrend des Ladens und bei Fehler (das Banner zeigt den Fehler).
   * Ebenso, solange `aktuelle` nachlaedt (Spez 3.59): Der alte Stand ist
   * genau der, dem der Dialog nicht trauen soll.
   */
  const geltendJetzt =
    aktivierungsZiel === null || aktuelle.phase !== 'bereit' || aktuelle.laedtNach || aktuelle.daten.istStandard
      ? null
      : aktuelle.daten

  /**
   * Der Verlauf: eine Anordnung, deren Zeitraum den Beginn einer Beendung
   * derselben Liste einschliesst, wurde durch sie beendet und bekommt "beendet
   * von". Jede Beendung deckt hoechstens eine Anordnung; was keine deckt
   * (Zeitfenster, Wiederholung, Ausblenden), steht als eigene Zeile.
   */
  function verlaufszeilen(anordnungen: Uebersteuerung[], alleBeendungen: Beendung[]): Verlaufszeile[] {
    const verbraucht = new Set<string>()
    const zeilen: Verlaufszeile[] = anordnungen.map((u) => {
      const ab = new Date(u.giltAb).getTime()
      const bis = new Date(u.giltBis).getTime()
      const b = alleBeendungen.find((x) => {
        const von = new Date(x.von).getTime()
        return !verbraucht.has(x.id) && x.preislisteId === u.preislisteId && von >= ab && von <= bis
      })
      let text = `${nameImVerlauf(u.preislisteId, u.bezeichnung)}: ${formatiereZeitpunkt(u.giltAb)} bis ${formatiereZeitpunkt(u.giltBis)}`
      if (b !== undefined) {
        verbraucht.add(b.id)
        text += `, beendet von ${b.beendetVon} um ${formatiereUhrzeit(b.von)}`
      }
      return { schluessel: `u-${u.id}`, zeit: ab, text }
    })
    for (const b of alleBeendungen) {
      if (verbraucht.has(b.id)) continue
      zeilen.push({
        schluessel: `b-${b.id}`,
        zeit: new Date(b.von).getTime(),
        text: `${nameImVerlauf(b.preislisteId, b.bezeichnung)}: beendet von ${b.beendetVon} am ${formatiereDatum(b.von)} um ${formatiereUhrzeit(b.von)}`,
      })
    }
    return zeilen.sort((a, b) => b.zeit - a.zeit)
  }

  const verlaufsliste =
    verlauf.phase === 'bereit'
      ? verlaufszeilen(verlauf.daten, beendungen.phase === 'bereit' ? beendungen.daten : [])
      : []

  const alle = listen.phase === 'bereit' ? listen.daten : []
  const eingeblendete = alle.filter((s) => s.aktiv)
  const ausgeblendete = alle.filter((s) => !s.aktiv)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="text-xl font-semibold tracking-tight">Preislisten</h2>
          <Knopf betonung="haupt" symbol="neu" aria-busy={arbeitet || undefined} onClick={oeffneAnlegen}>
            Neu
          </Knopf>
        </div>
        <Seitenzweck kennung="preislisten" />
      </div>

      {speicherFehler !== null && entwurf === null && (
        // Der Dialog ist weg, der Satz nicht — derselbe Pfad wie in
        // Lieferanten.tsx: ein Browser hat das Veto uebergangen, waehrend das
        // Speichern noch lief.
        <Hinweis art="fehler" titel="Die Festpreise wurden nicht gespeichert">
          <p>{speicherFehler}</p>
        </Hinweis>
      )}
      {aktivierungsFehler !== null && aktivierungsZiel === null && (
        <Hinweis art="fehler" titel="Die Liste wurde nicht eingeschaltet">
          <p>{aktivierungsFehler}</p>
        </Hinweis>
      )}

      {aktionFehler !== null && (
        <Hinweis art="fehler" titel="Die Festpreise wurden nicht geändert">
          <p>{aktionFehler}</p>
        </Hinweis>
      )}

      {aktuelle.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Es ließ sich nicht prüfen, ob gerade Festpreise gelten"
          aktionen={<Knopf symbol="erneut" onClick={aktuelle.neuLaden}>Erneut versuchen</Knopf>}>
          <p>{aktuelle.fehler.message}</p>
        </Hinweis>
      )}

      {aktuelle.phase === 'bereit' && !aktuelle.daten.istStandard && (
        <Hinweis
          titel={`Gerade gelten Festpreise: „${aktuelle.daten.bezeichnung}“ bis ${formatiereZeitpunkt(aktuelle.daten.giltBis)}`}
          aktionen={
            <Knopf betonung="haupt" symbol="beenden" aria-busy={arbeitet || undefined}
              onClick={() => frageVorBeenden(aktuelle.daten)}>
              Jetzt beenden
            </Knopf>
          }
        />
      )}

      {listen.phase === 'laedt' && <Warten text="Die Preislisten werden geladen …" />}

      {listen.laedtNach && (
        <p role="status" className="text-text-schwach">Die Liste wird neu geladen …</p>
      )}

      {listen.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Preislisten konnten nicht geladen werden"
          aktionen={<Knopf symbol="erneut" onClick={listen.neuLaden}>Erneut versuchen</Knopf>}>
          <p>{listen.fehler.message}</p>
        </Hinweis>
      )}

      {listen.phase === 'bereit' && (
        <table aria-busy={listen.laedtNach || undefined} role="table" className="kartenliste kompaktliste w-full border-collapse text-left">
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">Bezeichnung</th>
              <th scope="col" role="columnheader" className="py-2">Gültigkeit</th>
              <th scope="col" role="columnheader" className="py-2">Aktionen</th>
            </tr>
          </thead>
          <tbody>
            <tr role="row" data-offen={offen.has(STANDARDLISTE_ID)} className="border-b border-rand">
              <td role="cell" data-label="Bezeichnung" className="py-2">{STANDARDLISTE_BEZEICHNUNG}</td>
              <td role="cell" data-label="Gültigkeit" className="unter py-2">Gelten, wenn keine Festpreise gelten. Eingeschaltet haben die normalen Preise bis „Gilt&nbsp;bis“ Vorrang vor Festpreisen mit Zeitfenster oder Wiederholung.</td>
              <td role="cell" id={`liste-${STANDARDLISTE_ID}-aktionen`} data-label="Aktionen" className="py-2">
                <Zeilenschalter
                  name={`${STANDARDLISTE_BEZEICHNUNG}: Handlungen`}
                  offen={offen.has(STANDARDLISTE_ID)}
                  steuert={`liste-${STANDARDLISTE_ID}-aktionen`}
                  onClick={() => klappe(STANDARDLISTE_ID)}
                />
                <Zeilenaktionen>
                  <Knopf
                    symbol="einschalten"
                    aria-label={`${STANDARDLISTE_BEZEICHNUNG}: Einschalten bis …`}
                    aria-busy={arbeitet || undefined}
                    onClick={() => oeffneAktivierung(STANDARDLISTE_ID, STANDARDLISTE_BEZEICHNUNG)}
                  >
                    Einschalten bis …
                  </Knopf>
                </Zeilenaktionen>
              </td>
            </tr>
            {eingeblendete.map((s) => (
              <tr role="row" key={s.id} data-offen={offen.has(s.id)} className="border-b border-rand">
                <td role="cell" data-label="Bezeichnung" className="py-2">
                  <Link to={`/verwaltung/preislisten/${s.id}`} className="underline">{s.bezeichnung}</Link>
                </td>
                <td role="cell" data-label="Gültigkeit" className="unter py-2">{beschreibung(s)}</td>
                <td role="cell" id={`liste-${s.id}-aktionen`} data-label="Aktionen" className="py-2">
                  <Zeilenschalter
                    name={`${s.bezeichnung}: Handlungen`}
                    offen={offen.has(s.id)}
                    steuert={`liste-${s.id}-aktionen`}
                    onClick={() => klappe(s.id)}
                  />
                  <Zeilenaktionen>
                  {/* Erstes Kind: der Weg zu den Festpreisen (Spezifikation 3.54). */}
                  <PreiseLink s={s} />
                  <Knopf
                    symbol="einschalten"
                    aria-label={`${s.bezeichnung}: Einschalten bis …`}
                    aria-busy={arbeitet || undefined}
                    onClick={() => oeffneAktivierung(s.id, s.bezeichnung)}
                  >
                    Einschalten bis …
                  </Knopf>
                  {/* „Bearbeiten“ statt „Ändern“, wie ueberall sonst
                      (Spezifikation 3.7, Abschnitt Bezeichnung). */}
                  <Knopf symbol="bearbeiten" aria-label={`${s.bezeichnung} bearbeiten`} aria-busy={arbeitet || undefined}
                    onClick={() => oeffneAendern(s)}>
                    Bearbeiten
                  </Knopf>
                  {loeschbar.has(s.id) ? (
                    <Knopf symbol="loeschen" aria-label={`${s.bezeichnung}: Löschen`} aria-busy={arbeitet || undefined}
                      onClick={() => frageVorAktion('loeschen', s)}>
                      Löschen
                    </Knopf>
                  ) : (
                    <Knopf symbol="ausblenden" aria-label={`${s.bezeichnung}: Ausblenden`} aria-busy={arbeitet || undefined}
                      onClick={() => frageVorAktion('ausblenden', s)}>
                      Ausblenden
                    </Knopf>
                  )}
                </Zeilenaktionen></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {listen.phase === 'bereit' && listen.daten.length === 0 && (
        <Hinweis
          titel="Noch keine Festpreise angelegt"
          aktionen={
            <Knopf betonung="haupt" symbol="neu" aria-busy={arbeitet || undefined} onClick={oeffneAnlegen}>
              Festpreise anlegen
            </Knopf>
          }
        >
          <p>Festpreise werden für Feste und Feiern angelegt.</p>
        </Hinweis>
      )}

      {listen.phase === 'bereit' && eingeblendete.length === 0 && ausgeblendete.length > 0 && (
        <p className="text-text-schwach">Zurzeit sind keine Festpreise eingeblendet.</p>
      )}

      {listen.phase === 'bereit' && ausgeblendete.length > 0 && (
        <div className="flex flex-col gap-2">
          {/* Wechselnder Name und KEIN aria-pressed (Regel fuer
              Umschaltknoepfe, Praezedenz Bestand.tsx). */}
          <div>
            <Knopf className="hyphens-auto" onClick={() => setZeigeAusgeblendete(!zeigeAusgeblendete)}>
              {zeigeAusgeblendete ? 'Ausgeblendete verbergen' : 'Ausgeblendete anzeigen'}
            </Knopf>
          </div>
          {zeigeAusgeblendete && (
            <table role="table" aria-label="Ausgeblendete Festpreise" className="kartenliste kompaktliste w-full border-collapse text-left">
              <thead>
                <tr role="row" className="border-b border-rand">
                  <th scope="col" role="columnheader" className="py-2">Bezeichnung</th>
                  <th scope="col" role="columnheader" className="py-2">Gültigkeit</th>
                  <th scope="col" role="columnheader" className="py-2">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {ausgeblendete.map((s) => (
                  <tr role="row" key={s.id} data-offen={offen.has(s.id)} className="border-b border-rand">
                    <td role="cell" data-label="Bezeichnung" className="py-2">
                      <Link to={`/verwaltung/preislisten/${s.id}`} className="underline">{s.bezeichnung}</Link>
                    </td>
                    <td role="cell" data-label="Gültigkeit" className="unter py-2">{beschreibung(s)}</td>
                    <td role="cell" id={`liste-${s.id}-aktionen`} data-label="Aktionen" className="py-2">
                  <Zeilenschalter
                    name={`${s.bezeichnung}: Handlungen`}
                    offen={offen.has(s.id)}
                    steuert={`liste-${s.id}-aktionen`}
                    onClick={() => klappe(s.id)}
                  />
                  <Zeilenaktionen>
                      {/* Auch hier: Die Preisseite zeigt eine ausgeblendete Liste nur lesend. */}
                      <PreiseLink s={s} />
                      <Knopf symbol="einblenden" aria-label={`${s.bezeichnung}: Einblenden`} aria-busy={arbeitet || undefined}
                        onClick={() => { if (!arbeitet) void fuehreAus('einblenden', s.id) }}>
                        Einblenden
                      </Knopf>
                      {loeschbar.has(s.id) && (
                        <Knopf symbol="loeschen" aria-label={`${s.bezeichnung}: Löschen`} aria-busy={arbeitet || undefined}
                          onClick={() => frageVorAktion('loeschen', s)}>
                          Löschen
                        </Knopf>
                      )}
                    </Zeilenaktionen></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <section aria-labelledby={verlaufGruppenId} className="flex flex-col gap-2">
        <h3 id={verlaufGruppenId} className="text-lg font-medium">Eingeschaltet</h3>

        {verlauf.phase === 'laedt' && <Warten text="Der Verlauf wird geladen …" />}

        {verlauf.laedtNach && (
          <p role="status" className="text-text-schwach">Der Verlauf wird neu geladen …</p>
        )}

        {verlauf.phase === 'fehler' && (
          <Hinweis art="fehler" titel="Der Verlauf konnte nicht geladen werden"
            aktionen={<Knopf symbol="erneut" onClick={verlauf.neuLaden}>Erneut versuchen</Knopf>}>
            <p>{verlauf.fehler.message}</p>
          </Hinweis>
        )}

        {beendungen.phase === 'fehler' && (
          <Hinweis art="fehler" titel="Der Verlauf ist unvollständig"
            aktionen={<Knopf symbol="erneut" onClick={beendungen.neuLaden}>Erneut versuchen</Knopf>}>
            <p>{beendungen.fehler.message}</p>
          </Hinweis>
        )}

        {verlauf.phase === 'bereit' && verlaufsliste.length === 0 && (
          <p className="text-text-schwach">Es wurde noch nichts eingeschaltet.</p>
        )}
        {verlauf.phase === 'bereit' && verlaufsliste.length > 0 && (
          <ul className="flex flex-col gap-1">
            {(ganzerVerlauf ? verlaufsliste : verlaufsliste.slice(0, VERLAUF_KURZ)).map((z) => (
              <li key={z.schluessel} className="text-sm text-text-schwach">
                {z.text}
              </li>
            ))}
          </ul>
        )}
        {verlaufsliste.length > VERLAUF_KURZ && (
          // Wechselnder Name und kein aria-pressed, wie bei „Ausgeblendete“.
          <div>
            <Knopf onClick={() => setGanzerVerlauf(!ganzerVerlauf)}>
              {ganzerVerlauf ? 'Nur die neuesten zeigen' : `Alle ${String(verlaufsliste.length)} zeigen`}
            </Knopf>
          </div>
        )}
      </section>

      <Dialog
        offen={entwurf !== null}
        titel={entwurf?.id === undefined ? 'Festpreise anlegen' : 'Festpreise bearbeiten'}
        // Solange gespeichert wird, legt der Dialog gegen Escape sein Veto
        // ein (Ruling R30) — sonst faende der Fehlersatz aus dem catch kein
        // Element mehr, das ihn zeigt.
        schliessbar={!speichert}
        onSchliessen={() => { setSpeicherFehler(null); setEntwurf(null) }}
      >
        {/* Feste Breite: Der Dialog richtet sich nach seinem Inhalt, und der
            lange Erklaersatz bei „Nur beim Einschalten“ machte ihn beim Umschalten
            fast doppelt so breit wie die Datumsfelder (Handabnahme
            25.11.2026, Befund B-2). Auf dem Telefon begrenzt max-w-full: Der
            Browser deckelt den Dialog selbst (max-width 100% - 6px - 2em),
            und das Formular nimmt dann genau dessen Innenflaeche. */}
        {entwurf !== null && (
          <form
            onSubmit={(e) => void speichern(e)}
            className="flex w-[28rem] max-w-full flex-col gap-4"
          >
            {speicherFehler !== null && (
              <Hinweis art="fehler" titel="Die Festpreise wurden nicht gespeichert"><p>{speicherFehler}</p></Hinweis>
            )}
            <div className="flex flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span>Bezeichnung</span>
                <input
                  className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
                  aria-describedby={entwurf.bezeichnung.trim() === '' ? bezeichnungGrundId : undefined}
                  value={entwurf.bezeichnung}
                  onChange={(e) => setEntwurf({ ...entwurf, bezeichnung: e.target.value })}
                />
              </label>
              {/* Ein Grund fuer den grauen Knopf (Spez 3.104). Kein
                  role="alert", wie bei fensterGrund: Er steht schon beim
                  Oeffnen da. */}
              {entwurf.bezeichnung.trim() === '' && (
                <p id={bezeichnungGrundId} className="text-sm text-text-schwach">
                  Bitte eine Bezeichnung eintragen.
                </p>
              )}
            </div>
            <div role="radiogroup" aria-label="Art der Gültigkeit" className="flex flex-wrap gap-4 *:min-w-0 max-md:gap-2">
              <label className={`${WAHLFLAECHE} max-md:border-rand md:min-h-0 md:gap-1`}>
                <input type="radio" name="art" className="accent-primaer" checked={entwurf.art === 'fenster'}
                  onChange={() => setEntwurf({ ...entwurf, art: 'fenster' })} />
                <span className="min-w-0 hyphens-auto wrap-anywhere">Zeitfenster</span>
              </label>
              <label className={`${WAHLFLAECHE} max-md:border-rand md:min-h-0 md:gap-1`}>
                <input type="radio" name="art" className="accent-primaer" checked={entwurf.art === 'regel'}
                  onChange={() => setEntwurf({ ...entwurf, art: 'regel' })} />
                <span className="min-w-0 hyphens-auto wrap-anywhere">Wiederholt sich</span>
              </label>
              <label className={`${WAHLFLAECHE} max-md:border-rand md:min-h-0 md:gap-1`}>
                <input type="radio" name="art" className="accent-primaer" checked={entwurf.art === 'manuell'}
                  onChange={() => setEntwurf({ ...entwurf, art: 'manuell' })} />
                <span className="min-w-0 hyphens-auto wrap-anywhere">Nur beim Einschalten</span>
              </label>
            </div>
            {entwurf.art === 'fenster' && (
              <>
                <label className="flex flex-col gap-1">
                  <span>Von</span>
                  <Datumsfeld
                    art="datetime-local"
                    aria-describedby={fensterGrund(entwurf) === null ? undefined : fensterGrundId}
                    aria-invalid={entwurf.vonUnlesbar === true}
                    wert={entwurf.gueltigVon}
                    aufAenderung={(wert) => setEntwurf((e) => e && { ...e, gueltigVon: wert })}
                    aufUnlesbar={(u) => setEntwurf((e) => e && { ...e, vonUnlesbar: u })}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>Bis</span>
                  <Datumsfeld
                    art="datetime-local"
                    aria-describedby={fensterGrund(entwurf) === null ? undefined : fensterGrundId}
                    aria-invalid={entwurf.bisUnlesbar === true}
                    wert={entwurf.gueltigBis}
                    aufAenderung={(wert) => setEntwurf((e) => e && { ...e, gueltigBis: wert })}
                    aufUnlesbar={(u) => setEntwurf((e) => e && { ...e, bisUnlesbar: u })}
                  />
                </label>
                {fensterGrund(entwurf) !== null && (
                  // Kein role="alert": Der Satz steht schon beim Oeffnen des
                  // leeren Dialogs da und ist dann ein Grund, kein Fehler.
                  <p id={fensterGrundId} className="text-sm text-text-schwach">
                    {fensterGrund(entwurf)}
                  </p>
                )}
              </>
            )}
            {entwurf.art === 'regel' && (
              <Wiederholungsregelfeld
                regel={entwurf.wiederholungsregel}
                onRegel={(regel) => setEntwurf({ ...entwurf, wiederholungsregel: regel })}
              />
            )}
            {entwurf.art === 'manuell' && (
              // Kein <Hinweis>: kein Fehler, sondern ein Sachstand — dieselbe
              // Ueberlegung wie bei der Infozeile „Gerade gelten Festpreise: …“ im
              // Einschalten-Dialog unten. Der Satz nennt den Knopf, ueber den
              // die Liste gilt; dass sie kein Zeitfenster hat, sagt schon die
              // Wahl darueber.
              <p className="text-sm text-text-schwach">
                Diese Festpreisliste gilt nur, wenn du sie über „Einschalten bis …“ einschaltest.
              </p>
            )}
            {/* Gleich breit in zwei Rasterspalten wie im Bonbereich der Kasse
                (Spezifikation 3.7), „Abbrechen“ links wie in jedem Dialog (3.104). */}
            <div className="grid grid-cols-paar gap-2">
              {/* type="button": ohne das schickt ein Knopf im <form> ab. */}
              <Knopf type="button" symbol="abbrechen" disabled={speichert} onClick={() => { setSpeicherFehler(null); setEntwurf(null) }}>
                Abbrechen
              </Knopf>
              <Knopf type="submit" betonung="haupt" symbol="speichern" disabled={!entwurfVollstaendig(entwurf) || speichert}>
                Speichern
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>

      {/* Die gemeinsame Rueckfrage (Spezifikation 3.7): „Abbrechen“ vorn.
          Loeschen und Beenden sind rot und endgueltig; Ausblenden laesst
          sich mit „Einblenden“ zuruecknehmen und bleibt beim Hauptknopf. Bei
          einem Fehler schliesst sie trotzdem (fuehreAus), der Satz steht
          dann ueber der neu geladenen Liste. Das Beenden hat seit
          Ergaenzung 3.10 eine eigene Bauform, die auch die Kasse benutzt. */}
      <Rueckfrage
        offen={rueckfrage !== null && rueckfrage.art !== 'beenden'}
        titel={
          rueckfrage === null
            ? ''
            : rueckfrage.art === 'ausblenden'
              ? `„${rueckfrage.bezeichnung}“ ausblenden?`
              : `„${rueckfrage.bezeichnung}“ löschen?`
        }
        folge={
          rueckfrage !== null && (
            <>
              {rueckfrage.art === 'ausblenden' && rueckfrage.giltGerade && (
                <p>Diese Festpreise gelten gerade. {NORMALE_PREISE_SATZ}</p>
              )}
              {rueckfrage.art === 'ausblenden' && rueckfrage.unklar === true && (
                <p>Ob diese Festpreise gerade gelten, ließ sich nicht prüfen.</p>
              )}
              {rueckfrage.art === 'ausblenden' && <p>Mit „Einblenden“ lässt es sich zurücknehmen.</p>}
              {rueckfrage.art === 'loeschen' && rueckfrage.giltGerade && (
                <p>Diese Festpreise gelten gerade. {NORMALE_PREISE_SATZ}</p>
              )}
              {/* Loeschen geht nur bei einer leeren Liste (F-46); der Satz
                  sagt deshalb nichts von Preisen. Ohne ihn stuende ausser dem
                  Endgueltig-Satz keine Folge da (Pruefbefund 25.11.2026). */}
              {rueckfrage.art === 'loeschen' && <p>Die Liste verschwindet aus den Preislisten.</p>}
            </>
          )
        }
        endgueltig={rueckfrage !== null && rueckfrage.art !== 'ausblenden'}
        gefahr={rueckfrage !== null && rueckfrage.art !== 'ausblenden'}
        bestaetigen={
          rueckfrage?.art === 'ausblenden'
            ? { text: 'Ausblenden', symbol: 'ausblenden' }
            : { text: 'Löschen', symbol: 'loeschen' }
        }
        laeuft={aktionLaeuft}
        onBestaetigen={() => {
          if (rueckfrage !== null) void fuehreAus(rueckfrage.art, rueckfrage.id)
        }}
        onAbbrechen={() => setRueckfrage(null)}
      />

      <BeendenRueckfrage
        ziel={
          rueckfrage?.art === 'beenden'
            ? { bezeichnung: rueckfrage.bezeichnung, wiederholt: rueckfrage.wiederholt === true, giltBis: rueckfrage.giltBis ?? null }
            : null
        }
        laeuft={aktionLaeuft}
        onBestaetigen={() => {
          if (rueckfrage !== null) void fuehreAus(rueckfrage.art, rueckfrage.id)
        }}
        onAbbrechen={() => setRueckfrage(null)}
      />

      <Dialog
        offen={aktivierungsZiel !== null}
        // „…“ (deutsche Anfuehrungszeichen, beide Enden) — CLAUDE.md verlangt
        // das richtige Schlusszeichen ueberall dort, wo jemand am Bildschirm
        // liest; dieselbe Form wie in Lieferanten.tsx:459.
        titel={aktivierungsZiel === null ? '' : `„${aktivierungsZiel.bezeichnung}“ einschalten`}
        schliessbar={!aktiviert}
        onSchliessen={() => { setAktivierungsFehler(null); setAktivierungsZiel(null) }}
      >
        {aktivierungsZiel !== null && (
          <Einschaltformular
            fehler={aktivierungsFehler}
            giltBis={giltBis}
            onGiltBis={setGiltBis}
            laeuft={aktiviert}
            bereit={profil !== null}
            onEinschalten={() => void aktiviere()}
            onAbbrechen={() => { setAktivierungsFehler(null); setAktivierungsZiel(null) }}
          >
            {aktivierungsZiel.id === STANDARDLISTE_ID && (
              // Wozu die normalen Preise einschalten? Die Anordnung steht auf Stufe 1
              // und sticht Zeitfenster und Wiederholung jeder Festpreisliste
              // (private.festpreise_gruende, order by g.stufe). "Jetzt beenden" kann
              // das nicht: Es beendet nur, was gerade gilt.
              <p className="text-sm">
                Bis „Gilt&nbsp;bis“ gelten die normalen Preise, auch wenn eine Festpreisliste mit Zeitfenster oder Wiederholung an der Reihe wäre. Eine danach eingeschaltete Festpreisliste gilt trotzdem.
              </p>
            )}
            {geltendJetzt !== null && (
              // Rein informativ (Teil 4): kein Vorbelegen von giltBis damit —
              // wer ein frueheres Ende tippt, tut es wissentlich, nicht
              // blind. Kein <Hinweis>: Es ist keine Fehlermeldung, sondern
              // ein Sachstand, wie die Zeile im Verlauf darunter.
              <p className="text-sm text-text-schwach">
                Gerade gelten Festpreise: „{geltendJetzt.bezeichnung}“ bis {formatiereZeitpunkt(geltendJetzt.giltBis)}
              </p>
            )}
          </Einschaltformular>
        )}
      </Dialog>
    </div>
  )
}
