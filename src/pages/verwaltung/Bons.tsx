import { useEffect, useRef, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'

import { hatMindestensRolle } from '../../auth/rollen'
import { useSession } from '../../auth/useSession'
import { Bonliste } from '../../bons/Bonliste'
import { Stornodialog } from '../../bons/Stornodialog'
import {
  ABGEBROCHEN_SATZ,
  ABGEBROCHEN_TITEL,
  ALLE_ZEIGEN,
  ERFOLG_TITEL,
  LADEFEHLER_TITEL,
  LADEN_SATZ,
  NACHLADEFEHLER_TITEL,
  NEU_LADEN,
  SUCHEN,
  SUCHFELD_BESCHRIFTUNG,
  SUCHFELD_PRUEFSATZ,
  UEBERHOLT_TITEL,
  WEITERE_LADEN,
  erfolgSatz,
} from '../../bons/saetze'
import type {
  Bonseite,
  Bonzeile,
  Seitenmeldung,
  Stornoantwort,
  Stornoversuch,
  Stornovorgang,
} from '../../bons/typen'
import { Ganzzahlfeld } from '../../components/Ganzzahlfeld'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeBonseite, storniereBon, sucheBonNachNummer } from '../../data/bon'
import { geraetezeitJetzt } from '../../lib/datetime'
import { zuAppError } from '../../lib/errors'
import { leseGanzzahl } from '../../lib/ganzzahl'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import { neueKennung } from '../../lib/kennung'
import { Seitenzweck } from '../../hilfe/Seitenzweck'

/**
 * Die Bonliste mit Storno (Etappe 6, F-14).
 *
 * Der Client kommt als Prop — Komponenten kennen die Datenbank nicht
 * (CLAUDE.md, Schichtung); die Abfragen stehen in src/data/bon.ts.
 *
 * Diese Seite ist KEINE Sicherheitsgrenze. Wer stornieren darf, entscheidet
 * der Guard von public.bon_stornieren; RequireRolle blendet die Seite nur aus.
 */

/**
 * Was die Liste gerade zeigt. Der Leseweg steht in einem eigenen Zustand und
 * NICHT in der Abhaengigkeitsliste von useAsync (Ruling R186) — umgeschaltet
 * wird ueber `neuLaden()`.
 */
type Leseweg = { art: 'liste' } | { art: 'suche'; nummer: number }

/**
 * Auf Modulebene und nicht im Rumpf: Die Zuordnung haengt an keinem Zustand.
 * Sie deckt alle drei Arten ab — `nachladefehler` setzt `haengeAn`,
 * `ueberholt` setzt `verarbeiteFehler`, `abgebrochen` setzt `schliesse`.
 */
const SEITENMELDUNG_TITEL: Record<Seitenmeldung['art'], string> = {
  ueberholt: UEBERHOLT_TITEL,
  abgebrochen: ABGEBROCHEN_TITEL,
  nachladefehler: NACHLADEFEHLER_TITEL,
}

/**
 * EXPORTIERT (Ruling R218): Ein AbortSignal traegt seine Zeitgrenze nicht als
 * lesbare Eigenschaft; zugesichert wird sie ueber die Konstante. Form und
 * Grund wie src/pages/Kasse.tsx:70.
 *
 * DIE ZEITGRENZE IST PFLICHT: Ein Browser bricht einen haengenden fetch nicht
 * von selbst ab. Ohne sie stuende der Versuch fuer immer in `laeuft`, ohne
 * „Storno erneut senden" und mit Neuladen als einzigem Ausweg.
 */
export const ZEITGRENZE_MS = 15_000

export function Bons({ client }: { client: Kassenclient }): ReactElement {
  const { profil } = useSession()
  // Auf DIESER Seite immer wahr — die Route liegt hinter RequireRolle. Der
  // Wert wird trotzdem hergeleitet und nicht fest auf true gesetzt: Die
  // Rollenwache ist Bequemlichkeit, die Grenze zieht der Guard der Datenbank,
  // und eine Komponente, die `true` fest verdrahtet bekommt, behauptet eine
  // Berechtigung, statt sie zu lesen.
  const darfStornieren = hatMindestensRolle(profil?.rolle, 'verwalter')

  const [leseweg, setLeseweg] = useState<Leseweg>({ art: 'liste' })
  // Angehaengte Seiten stehen NEBEN useAsync (Ruling R187): useAsync fuehrt
  // genau ein `daten` und ersetzt es bei jedem Durchlauf.
  const [angehaengt, setAngehaengt] = useState<Bonseite[]>([])
  const [haengtAn, setHaengtAn] = useState(false)
  // Woher der laufende Versuch kam (Ruling R154, Vorbild Kasse.tsx:126). Der
  // Dialog haelt seinen Wiederholungsknopf, solange er der geklickte ist —
  // sonst haengt er den eben getippten Knopf aus, und der Fokus faellt. Anders
  // als in der Kasse genuegt ein Wahrheitswert: Es gibt genau EINE Stelle, an
  // der wiederholt wird.
  const [wiederholtImDialog, setWiederholtImDialog] = useState(false)

  // DIESE VIER DEKLARATIONEN STEHEN HIER UND NICHT IN AUFGABE 8 ODER 9, obwohl
  // erst die sie brauchen: Der Code dieser Aufgabe RUFT setSeitenmeldung
  // (haengeAn) und HAENGT meldungRef an die Statusregion, und die Abnahme
  // dieser Aufgabe verlangt `npm run typecheck` ohne Ausgabe. Ein Bezeichner,
  // der zwei Aufgaben spaeter entsteht, waere hier "Cannot find name".
  const [seitenmeldung, setSeitenmeldung] = useState<Seitenmeldung | null>(null)
  const [suchtext, setSuchtext] = useState('')
  const [suchfehler, setSuchfehler] = useState<string | null>(null)
  // Der Fokusanker der Statusregion. Aufgabe 8 zieht den Fokus darauf; die
  // Referenz gehoert aber zur REGION und nicht zu dem, was sie gerade traegt.
  const meldungRef = useRef<HTMLDivElement>(null)

  // DER STORNO: der Vorgang (welcher Bon, unter welcher Kennung) und der
  // Versuch (wie weit er ist). Zwei Zustaende und nicht einer — der Vorgang
  // ueberlebt jeden Zustandswechsel des Versuchs und faellt erst mit dem
  // Dialog.
  const [vorgang, setVorgang] = useState<Stornovorgang | null>(null)
  const [versuch, setVersuch] = useState<Stornoversuch>({ status: 'ruht' })

  // Referenzen fuer die Antworthandler, die in einem Mikrotask NACH dem
  // Rendern laufen und sonst Versuch und Vorgang vom Klickzeitpunkt saehen.
  // Dasselbe Muster und derselbe Grund wie in src/pages/Kasse.tsx:137-207.
  const versuchRef = useRef(versuch)
  const vorgangRef = useRef(vorgang)
  /*
   * DIE ZUWEISUNG STEHT IM RENDERRUMPF und nicht in einem Effekt. In Etappe 5
   * ist das gemessen worden (Kasse.tsx:164-198): React plant passive Effekte
   * ueber den Scheduler ein, das `.then` eines schon aufgeloesten Promise
   * laeuft aber im naechsten MIKROTASK. Der Antworthandler saehe die Referenz
   * dann noch mit dem Stand vom Klickzeitpunkt, seine Wache verwuerfe die
   * Antwort, und die Buchung ginge still verloren.
   *
   * oxlint react(refs) warnt zu Recht vor Referenzen, die WAEHREND DES
   * RENDERNS GELESEN werden — dann kann die Anzeige einen alten Wert zeigen.
   * Hier wird nur geschrieben; gelesen wird ausschliesslich in den
   * Mikrotask-Handlern.
   */
  /* oxlint-disable react/refs */
  versuchRef.current = versuch
  vorgangRef.current = vorgang
  /* oxlint-enable react/refs */

  // Abhaengigkeitsliste [client], NICHT [client, leseweg] (Ruling R186): Beim
  // Umschalten soll die bisherige Liste unter aria-busy stehen bleiben, statt
  // in den Ladezustand zu fallen.
  const zustand = useAsync(
    () =>
      leseweg.art === 'liste' ? ladeBonseite(client, 0) : sucheBonNachNummer(client, leseweg.nummer),
    [client],
  )

  // Jeder Durchlauf von useAsync verwirft die angehaengten Seiten — der
  // Zustand eines Bons kann sich auf jeder Seite geaendert haben, und eine
  // halb aktuelle Liste waere schlimmer als eine kurze.
  // `durchlaeufe` zaehlt BEENDETE Durchlaeufe, auch GESCHEITERTE
  // (src/lib/useAsync.ts, Absatz zu `durchlaeufe`). Die angehaengten Seiten fallen deshalb auch
  // nach einem fehlgeschlagenen Nachladen weg — richtig so: Sie gehoeren zu
  // einem Stand, den niemand mehr bestaetigen kann.
  const durchlaeufe = zustand.durchlaeufe
  // DER STAND VON `durchlaeufe` FUER DIE FORTSETZUNG VON `haengeAn` (Befund W1).
  // Geschrieben beim Rendern, GELESEN allein im Mikrotask der Ankunft — nie
  // waehrend des Renderns. Das ist dieselbe Form und dieselbe Begruendung wie
  // `ladenRef` in src/lib/useAsync.ts (der Kommentar an dessen Zuweisung): react(refs) warnt vor Referenzen, die
  // beim Rendern GELESEN werden, weil die Anzeige dann einen alten Wert zeigen
  // koennte. Und es muss eine Referenz sein und nicht der Wert aus dem
  // Abschluss: Die Fortsetzung will den Stand von JETZT wissen, nicht den vom
  // Klick.
  const durchlaeufeRef = useRef(durchlaeufe)
  /* oxlint-disable react/refs */
  durchlaeufeRef.current = durchlaeufe
  /* oxlint-enable react/refs */

  const [gesehen, setGesehen] = useState(durchlaeufe)
  if (durchlaeufe !== gesehen) {
    // Anpassung beim Rendern statt Effekt: react(set-state-in-effect).
    setGesehen(durchlaeufe)
    setAngehaengt([])
    // HIER STEHT KEIN setSeitenmeldung(null) — siehe Ruling R216 unter
    // `wechsle`. Die Meldung faellt bei einer HANDLUNG, nicht bei einer
    // Ankunft.
  }

  const seiten = zustand.daten === null ? [] : [zustand.daten, ...angehaengt]
  const zeilen = seiten.flatMap((s) => s.zeilen)
  const gegenbons = new Map(seiten.flatMap((s) => [...s.gegenbons]))
  // .at(-1) und NICHT seiten[seiten.length - 1]: tsconfig.app.json:28 setzt
  // noUncheckedIndexedAccess, ein Indexzugriff ist damit `Bonseite | undefined`,
  // und der Uebersetzer engt das ueber `seiten.length > 0` nicht ein. Die
  // laengere Fassung scheitert mit TS2532 an der eigenen Abnahme.
  const weitereMoeglich = seiten.at(-1)?.weitereMoeglich ?? false

  function wechsle(neu: Leseweg) {
    setLeseweg(neu)
    setAngehaengt([])
    // Ruling R216: Ein neuer Leseweg IST die Antwort auf die Meldung.
    setSeitenmeldung(null)
    zustand.neuLaden()
  }

  function sucheStarten() {
    // Ein LEERES Feld ist keine Suche, sondern der Weg zurueck zur Vollliste.
    // Ohne diesen Zweig ginge `leseGanzzahl('')` als null hindurch und die
    // Seite suchte nach nichts.
    if (suchtext.trim() === '') {
      setSuchfehler(null)
      wechsle({ art: 'liste' })
      return
    }
    const nummer = leseGanzzahl(suchtext)
    if (nummer === null) {
      // Derselbe Satz wie beim Verlassen des Feldes; der Leseweg bleibt, wo er
      // ist — eine unlesbare Eingabe darf die stehende Liste nicht wegnehmen.
      setSuchfehler(SUCHFELD_PRUEFSATZ)
      return
    }
    wechsle({ art: 'suche', nummer })
  }

  /**
   * DIE WACHE GEGEN DIE EIGENE VERSPAETETE ANKUNFT (Befund W1 der Fix-Runde 1).
   *
   * Die Anpassung beim Durchlaufwechsel raeumt nur, was BEIM Wechsel schon
   * dasteht. Kommt die zweite Seite ERST DANACH an — am Tresen der
   * wahrscheinlichere Weg, weil eine Zeile nach Nummer schneller da ist als
   * fuenfzig Zeilen samt Gegenbon-Nachfrage —, dann steht `durchlaeufe` bereits
   * auf dem neuen Wert, die Anpassung feuert nicht mehr, und eine Seite der
   * Vollliste haenge am Suchtreffer. Sichtbar waere das nicht nur als falsche
   * Zeilen: `weitereMoeglich` kommt aus `seiten.at(-1)`, also erschiene
   * „Weitere laden" unter aktiver Suche und forderte Seite 2 an.
   *
   * VERWORFEN IST GEFAHRLOS — dieselbe Haltung wie bei der Storno-Wache: Wer
   * eine ueberholte Seite fallen laesst, verliert nichts, was ein zweiter Tipp
   * auf „Weitere laden" nicht zurueckholt. Der Fehlerzweig traegt dieselbe
   * Wache aus demselben Grund: Ein Nachladefehler des ALTEN Lesewegs landete
   * sonst in der Meldung, die `wechsle` gerade geleert hat.
   */
  function haengeAn() {
    if (haengtAn || zustand.daten === null) return
    setHaengtAn(true)
    const beimStart = durchlaeufe
    void ladeBonseite(client, seiten.length).then(
      (seite) => {
        // VOR der Wache: Der Knopf muss sich in jedem Fall wieder freimelden,
        // auch wenn seine Antwort niemanden mehr interessiert.
        setHaengtAn(false)
        if (durchlaeufeRef.current !== beimStart) return
        setAngehaengt((bisher) => [...bisher, seite])
      },
      (fehler: unknown) => {
        setHaengtAn(false)
        if (durchlaeufeRef.current !== beimStart) return
        // Der Nachladeweg laeuft ausserhalb von useAsync und uebersetzt
        // seinen Fehler selbst; ohne diesen Satz verschwaende er spurlos
        // (Ruling R189).
        setSeitenmeldung({ art: 'nachladefehler', satz: zuAppError(fehler).message })
      },
    )
  }

  /**
   * Der Storno beginnt. DIE KENNUNG ENTSTEHT HIER, beim Oeffnen — nicht beim
   * Bestaetigen. Sie ueberlebt jeden Zustandswechsel des Versuchs und faellt
   * mit dem Dialog; nur so schickt „Storno erneut senden" dieselbe.
   *
   * Die Wache `laeuft` bekommt keinen eigenen Fall: Sie ist Verteidigung in
   * der Tiefe. Der Zeilenknopf liegt waehrend des Laufs hinter dem modalen
   * Dialog — aber der Close-Watcher des Dialogs (Dialog.tsx:134-160) kann
   * gegen das Veto schliessen, und die Zeile waere danach wieder erreichbar.
   */
  function oeffne(bon: Bonzeile) {
    if (versuch.status === 'laeuft') return
    setVorgang({ bon, gegenbonId: neueKennung() })
    setVersuch({ status: 'ruht' })
    setSeitenmeldung(null)
  }

  function schicke(bargeldZurueck: boolean, aktuellerVorgang: Stornovorgang) {
    setVersuch({ status: 'laeuft', bargeldZurueck })
    // Jeder Versuch zieht ein FRISCHES Signal; ein abgelaufenes
    // wiederzuverwenden hiesse, jede Wiederholung sofort abzubrechen.
    const signal = AbortSignal.timeout(ZEITGRENZE_MS)
    const kennung = aktuellerVorgang.gegenbonId
    void storniereBon(
      client,
      {
        gegenbonId: kennung,
        bonId: aktuellerVorgang.bon.id,
        bargeldZurueck,
        storniertAm: geraetezeitJetzt(),
      },
      signal,
    ).then(
      (antwort) => {
        verarbeiteAntwort(kennung, aktuellerVorgang.bon, antwort)
      },
      (fehler: unknown) => {
        verarbeiteFehler(kennung, bargeldZurueck, fehler)
      },
    )
  }

  /**
   * DIE WACHE (Ruling R148 f): Eine Antwort wirkt nur, wenn noch derselbe
   * Versuch laeuft UND die Kennung die des aktuellen Vorgangs ist. Verglichen
   * wird gegen die REFERENZEN und nicht gegen die Abschlusswerte — ein
   * Abschluss saehe den Stand vom Absenden.
   *
   * Verworfen ist hier NICHT gefahrlos wie bei „Weitere laden" — ein gebuchter
   * Gegenbon ist gebucht. Es ist trotzdem richtig: Er meldet sich beim
   * naechsten Versuch als SK018 mit deutschem Satz und steht in der
   * nachgeladenen Liste ohnehin an seiner Zeile. Das Auffangnetz, das ihn
   * ausdruecklich benennt, ist die `seitenmeldung` der Art 'ueberholt' — die
   * baut Aufgabe 9.
   *
   * `bereitsGebucht` verzweigt NICHT: Fuer den Verwalter ist "war schon
   * gebucht" kein eigener Fall, und genau dafuer gibt es die Idempotenz.
   */
  function verarbeiteAntwort(kennung: string, bon: Bonzeile, antwort: Stornoantwort) {
    if (versuchRef.current.status !== 'laeuft') return
    if (vorgangRef.current?.gegenbonId !== kennung) return

    setVersuch({
      status: 'erfolg',
      originalNummer: bon.nummer,
      gegenbonNummer: antwort.nummer,
    })
    setVorgang(null)
    zustand.neuLaden()
    // HIER STEHT KEIN .focus() — siehe Ruling R217 und den Effekt darunter.
  }

  /**
   * DIE VIER WEGE, AUF DENEN EIN STORNO NICHT GLATT DURCHGEHT.
   *
   * DIESELBE WACHE WIE OBEN, und sie steht hier nicht aus Symmetrie: Ohne sie
   * zeigt die Seite eine Ablehnung fuer einen Storno, den niemand geschickt
   * hat. Der Weg dahin ist kurz — Dialog erzwungen schliessen, eine andere
   * Zeile oeffnen, und die alte Ablehnung trifft ein.
   */
  function verarbeiteFehler(kennung: string, bargeldZurueck: boolean, fehler: unknown) {
    if (versuchRef.current.status !== 'laeuft') return
    if (vorgangRef.current?.gegenbonId !== kennung) return

    const app = zuAppError(fehler)

    // DIE KLASSE ENTSCHEIDET VOR DEM CODE: Ein Netzfehler ist kein SK-Fehler
    // und wird ueber die Klasse erkannt, nie ueber einen Wortlaut (Ruling
    // R164). AppError.klasse ist 'netz' | 'auth' | 'dauerhaft'
    // (src/lib/errors.ts:32).
    if (app.klasse === 'netz' || app.code === 'SK017') {
      // bargeldZurueck kommt als Parameter und nicht aus versuchRef: Ein Ref
      // laesst sich nicht auf eine Variante verengen, und der Wert steht im
      // Abschluss von `schicke` ohnehin fest.
      setVersuch({ status: 'ohneAntwort', bargeldZurueck, satz: app.message })
      return
    }

    if (app.code === 'SK018' || app.code === 'SK019') {
      setVorgang(null)
      setVersuch({ status: 'ruht' })
      setSeitenmeldung({ art: 'ueberholt', satz: app.message })
      // DIE MELDUNG UEBERLEBT DIESES NACHLADEN (Ruling R216). Sie faellt erst
      // bei der naechsten Handlung — ein Loeschen an der Ankunft naehme sie
      // dem Verwalter nach einem Anstrich wieder weg.
      zustand.neuLaden()
      return
    }

    // SK001, SK002, SK014, SK030 UND ALLES UEBRIGE. Der Ersatzsatz steht in
    // errors.ts; geschwiegen wird nie. Ohne diese Zeile bliebe der Versuch bei
    // einem unbenannten Code in `laeuft` stehen — genau das stille Scheitern,
    // das CLAUDE.md verbietet. Ein `auth`-Fehler faellt bewusst hierher: Die
    // Sitzung ist das Problem, nicht die Liste.
    setVersuch({ status: 'abgelehnt', satz: app.message })
  }

  /**
   * JEDES SCHLIESSEN LAESST DEN VORGANG FALLEN. „Zurueck" und der
   * Close-Watcher sind nicht unterscheidbar (Dialog.tsx:134-160), und sie
   * muessen es auch nicht sein.
   *
   * War dabei etwas unterwegs, haelt eine `seitenmeldung` es fest. Sie sagt
   * NICHT „nochmal senden", sondern „nachsehen": Nach einem erzwungenen
   * Schliessen ist die richtige Frage, ob er angekommen ist — und die
   * beantwortet die Liste selbst.
   */
  function schliesse() {
    const laufend =
      versuchRef.current.status === 'laeuft' || versuchRef.current.status === 'ohneAntwort'
    setVorgang(null)
    setVersuch({ status: 'ruht' })
    if (laufend) setSeitenmeldung({ art: 'abgebrochen', satz: ABGEBROCHEN_SATZ })
  }

  function beiBestaetigen(bargeldZurueck: boolean) {
    // Die Null-Pruefung traegt der Wrapper: `vorgang` ist Stornovorgang|null,
    // `schicke` verlangt ihn nicht-null. Danach ist er verengt. Die Wache
    // `laeuft` faengt den zweiten Tipp ein zweites Mal ab — der Ja-Knopf des
    // Dialogs tut es schon selbst (Stornodialog.tsx:126-129).
    if (vorgang === null || versuch.status === 'laeuft') return
    // Dieser Lauf kommt von Ja/Nein und nicht vom Wiederholungsknopf. Gesetzt
    // wird an den Startstellen und sonst nirgends: Jeder Lauf beginnt in einer
    // der beiden, und mit dem Vorgang faellt ohnehin der ganze Dialog.
    setWiederholtImDialog(false)
    schicke(bargeldZurueck, vorgang)
  }

  // WOHER `bargeldZurueck` BEIM ZWEITEN VERSUCH KOMMT: aus dem Versuch selbst.
  // Nur `ohneAntwort` traegt ihn (src/bons/typen.ts), und genau aus diesem
  // Zustand heraus zeigt der Dialog den Knopf „Storno erneut senden". Die
  // frueh zurueckkehrende Wache verengt `versuch` auf diese Variante — anders
  // waere das Feld gar nicht lesbar.
  function beiErneutSenden() {
    if (vorgang === null || versuch.status !== 'ohneAntwort') return
    setWiederholtImDialog(true)
    // DIESELBE KENNUNG: `vorgang.gegenbonId` steht seit `oeffne` fest und wird
    // hier NICHT neu gezogen. Daran haengt die Doppelbuchungssperre der
    // Datenbank.
    schicke(versuch.bargeldZurueck, vorgang)
  }

  // RULING R217: NACHDEM der Dialog seine Fokusrueckgabe erledigt hat.
  // Synchron im Antworthandler waere zu frueh — der laeuft im Mikrotask, also
  // VOR dem Commit, den seine Setter ausloesen; die Aufraeumung von
  // Dialog.tsx:177 ueberschriebe ihn danach mit dem ausloesenden Knopf, und
  // den nimmt die eintreffende Nachladung aus dem Baum, weil die Zeile jetzt
  // storniert ist. Der Fokus fiele auf <body>. Als Effekt gewinnt er, weil
  // React in der passiven Phase ALLE Cleanups vor ALLEN Create-Funktionen
  // ausfuehrt (vgl. Kasse.tsx:292-303).
  //
  // An `versuch` und nicht an `versuch.status`: Dasselbe Objekt bleibt ueber
  // die Nachladung hinweg dasselbe, der Effekt laeuft also genau einmal.
  useEffect(() => {
    if (versuch.status === 'erfolg') meldungRef.current?.focus()
  }, [versuch])

  // Die Statusregion traegt, was gut ausging.
  const statusInhalt: ReactNode =
    versuch.status === 'erfolg' ? (
      <Hinweis art="info" dringend={false} titel={ERFOLG_TITEL}>
        <p>{erfolgSatz(versuch.originalNummer, versuch.gegenbonNummer)}</p>
      </Hinweis>
    ) : null

  // Die Alertregion traegt, was schiefging: erst der Ladefehler des Lesewegs,
  // dann die Seitenmeldung. Die Kaesten DARIN tragen dringend={false} — sie
  // stehen innerhalb einer role="alert", und ein zweites role="alert" daneben
  // waere dieselbe Ansage zweimal (Ruling R148 c).
  let alertInhalt: ReactNode = null
  if (zustand.phase === 'fehler') {
    alertInhalt = (
      <Hinweis art="fehler" dringend={false} titel={LADEFEHLER_TITEL}>
        <p>{zustand.fehler.message}</p>
        <Knopf
          symbol="erneut"
          onClick={() => {
            zustand.neuLaden()
          }}
        >
          {NEU_LADEN}
        </Knopf>
      </Hinweis>
    )
  } else if (seitenmeldung !== null) {
    alertInhalt = (
      <Hinweis
        art="fehler"
        dringend={false}
        titel={SEITENMELDUNG_TITEL[seitenmeldung.art]}
        // DER KNOPF ZUR HANDLUNG, um die der Satz bittet (Endabnahme F10).
        // `abgebrochen` sagt „Bitte die Liste neu laden" — und auf diesem Weg
        // ist NICHTS nachgeladen worden: Der Storno kann gebucht sein oder
        // nicht, die einzige Auskunft ist die Liste, und ohne Knopf fuehrt
        // dorthin nur „Suchen" mit leerem Feld oder das Neuladen des Browsers.
        // `nachladefehler` steht ebenso ausserhalb von useAsync.
        //
        // `ueberholt` BEKOMMT KEINEN: verarbeiteFehler ruft dort selbst
        // neuLaden() (Ruling R216). Ein Knopf waere hier kein unschaedliches
        // Mehr, sondern ein zweiter Knopf fuer eine Ladung, die schon laeuft.
        aktionen={
          seitenmeldung.art === 'ueberholt' ? undefined : (
            <Knopf
              symbol="erneut"
              onClick={() => {
                // RULING R216, hier in seinem eigenen Sinn: Die Meldung faellt
                // bei einer HANDLUNG, und der Klick auf genau den Knopf, um
                // den ihr Satz bittet, IST diese Handlung. Ohne die Zeile
                // stuende die Aufforderung weiter da, nachdem der Verwalter
                // ihr gefolgt ist. Vor `neuLaden()` und nicht danach: Beide
                // sind Setter im selben Ereignis und laufen in einem Commit;
                // die Reihenfolge im Quelltext liest sich als Absicht — erst
                // die Meldung fallen lassen, dann laden. Die eintreffende
                // Ladung setzt sie nicht wieder (Bons.tsx:180-182).
                setSeitenmeldung(null)
                zustand.neuLaden()
              }}
            >
              {NEU_LADEN}
            </Knopf>
          )
        }
      >
        <p>{seitenmeldung.satz}</p>
      </Hinweis>
    )
  }

  // Der Wert, den die Liste fuer ihre beiden Leerzustaende braucht: „Noch
  // keine Bons" bei null, „Kein Treffer" bei einer Nummer (Bonliste.tsx:48-61).
  const suche = leseweg.art === 'suche' ? leseweg.nummer : null

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Bons</h2>
        <Seitenzweck kennung="bons" />
      </div>

      {/* Bricht um, sobald dem Feld keine 8rem bleiben: Bei 320 px und 200 %
          Schrift war es sonst 63 px breit (Spez 3.107). */}
      <div className="flex flex-wrap items-end gap-2">
        {/* Die Beschriftung steht SICHTBAR — anders als im Suchfeld der Kasse.
            Dort traegt der Platzhalter „Artikel suchen" die Bedeutung; hier
            waere „Bonnummer" ohne Wort daneben ein Feld, in das man auch einen
            Namen tippen koennte. Das ist die Vorgabe der Verwaltungsmasken. */}
        <div className="min-w-0 flex-1 basis-32">
          <Ganzzahlfeld
            beschriftung={SUCHFELD_BESCHRIFTUNG}
            wert={suchtext}
            fehler={suchfehler}
            onWert={setSuchtext}
            onFehler={setSuchfehler}
            pruefe={(t) => (t.trim() === '' || leseGanzzahl(t) !== null ? null : SUCHFELD_PRUEFSATZ)}
          />
        </div>
        <Knopf betonung="haupt" onClick={sucheStarten}>
          {SUCHEN}
        </Knopf>
        {leseweg.art === 'suche' && (
          <Knopf
            onClick={() => {
              setSuchtext('')
              setSuchfehler(null)
              wechsle({ art: 'liste' })
            }}
          >
            {ALLE_ZEIGEN}
          </Knopf>
        )}
      </div>

      {/* DIE BEIDEN REGIONEN STEHEN MIT DER LISTE IN EINER HUELLE OHNE `gap`
          (Befund W2 der Fix-Runde 1) — genau wie ihr Vorbild in
          Kasse.tsx:899-912, dessen Kommentar den Grund mit gemessener Zahl
          nennt. Ein `gap` zaehlt die dauerhaft leeren Regionen als Kinder mit,
          und `empty:mb-0` hilft dagegen nicht: Es nimmt den Rand der REGION,
          der `gap` gehoert dem ELTERNTEIL und bleibt. Als direkte Kinder des
          `gap-6` legten die zwei leeren Regionen zweimal 1,5 rem zwischen die
          Suchreihe und die Tabelle — rund 48 px, in denen nichts steht.
          Innerhalb der Huelle traegt jede Region ihren eigenen Abstand nach
          unten und gibt ihn leer wieder her. */}
      <div className="flex flex-col">
        <div role="status" aria-atomic="true" aria-label="Bonmeldung" tabIndex={-1}
             ref={meldungRef} className="mb-3 empty:mb-0">
          {statusInhalt}
        </div>
        <div role="alert" aria-atomic="true" aria-label="Bonfehler" className="mb-3 empty:mb-0">
          {alertInhalt}
        </div>

        {zustand.phase === 'laedt' && <Warten text={LADEN_SATZ} />}

        {/* Zwei getrennte Wachen und kein Ternaer — die Hausform steht in
            Kategorien.tsx:401,427,444. Im Zweig 'fehler' erscheint die Liste
            GAR NICHT: Ihr Leerzustand sagt „Noch keine Bons", und das waere
            eine Behauptung ueber die Daten, wo nur das Laden gescheitert ist.
            Der Ladefehler steht derweil in der alert-Region. */}
        {zustand.phase === 'bereit' && (
          <Bonliste
            zeilen={zeilen}
            gegenbons={gegenbons}
            suche={suche}
            laedtNach={zustand.laedtNach}
            gesperrt={versuch.status === 'laeuft'}
            darfStornieren={darfStornieren}
            beiStorno={oeffne}
          />
        )}
      </div>

      {weitereMoeglich && (
        <Knopf
          // Ruling R187: an `haengtAn`, NICHT an `zustand.laedtNach`. Der
          // Knopf meldet SEINEN Vorgang, nicht den des ersten Lesewegs.
          aria-busy={haengtAn || undefined}
          onClick={haengeAn}
        >
          {WEITERE_LADEN}
        </Knopf>
      )}

      {/* OHNE eigene Bedingung: Der Dialog gibt bei `vorgang === null` selbst
          null zurueck (Stornodialog.tsx:58). Ein {vorgang !== null && …} davor
          waere dieselbe Pruefung ein zweites Mal, an einer Stelle, die von der
          ersten nichts weiss. Als LETZTES Kind des aeusseren div, dort wo
          Kategorien.tsx:509 seinen Dialog hat. */}
      <Stornodialog
        vorgang={vorgang}
        versuch={versuch}
        wiederholtImDialog={wiederholtImDialog}
        beiBestaetigen={beiBestaetigen}
        beiErneutSenden={beiErneutSenden}
        beiSchliessen={schliesse}
      />
    </div>
  )
}
