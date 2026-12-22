import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactElement, RefObject, SubmitEvent } from 'react'

import { Aufklappknopf } from '../components/Aufklappknopf'
import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { istSchlichtesEnter, weiterMitEingabetaste } from '../components/eingabetaste'
import { Geldfeld } from '../components/Geldfeld'
import { GELD_SATZ, leseGeldfeld } from '../components/geldwert'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Pfeilsymbol } from '../components/Pfeilsymbol'
import { Teilenknopf } from '../components/Teilenknopf'
import { Warten } from '../components/Warten'
import { formatiereZeitpunkt } from '../lib/datetime'
import { anlassMitNotiz } from './anlass'
import { Bargeldliste } from './Bargeldliste'
import { bestaetigungsstand } from './bestaetigung'
import { abrechnungTeiltext } from './teiltext'
import {
  BESTAETIGUNG_WARTET_SATZ,
  DETAIL_ERNEUT,
  DETAIL_LADEFEHLER_TITEL,
  DETAIL_LADEN,
  DETAIL_SCHLIESSEN,
  DETAIL_TITEL,
  GEGENZEICHNEN,
  GEGENZEICHNEN_EIGENER,
  GEGENZEICHNEN_FEHLER_TITEL,
  GEGENZEICHNEN_FRAGE_TITEL,
  GEGENZEICHNEN_JA,
  GEGENZEICHNEN_NEIN,
  GEGENZEICHNUNG_FEHLT,
  GEGENZEICHNUNG_TITEL,
  IST_WIDERSPRICHT_PROTOKOLL,
  KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG,
  KORREKTUR_BEGRUENDUNG_HINWEIS,
  KORREKTUR_EINTRAGEN,
  KORREKTUR_FEHLER_TITEL,
  KORREKTUR_FELDER,
  KORREKTUR_FELD_BESCHRIFTUNG,
  KORREKTUR_LEER,
  KORREKTUR_MINUS,
  KORREKTUR_SPEICHERN,
  KORREKTUR_STAND_TITEL,
  KORREKTUR_TITEL,
  KORREKTUR_WERT_BESCHRIFTUNG,
  BARGELD_LEER,
  BARGELD_TITEL,
  UEBERGABE_NEGATIV_SATZ,
  UEBERGABE_LAEUFT_AUSEINANDER,
  ZAEHLUNG_LEER,
  ZWEITE_PERSON_BESTAETIGT,
  ZWEITE_PERSON_MITGEZAEHLT,
  ZAEHLUNG_TITEL,
  feldname,
} from './saetze'
import type {
  Abschlusszeile,
  Bargeldzeile,
  Beteiligter,
  Detaildaten,
  Korrekturfeld,
} from './typen'
import { Unterschiedsatz } from './Unterschiedsatz'

/**
 * Eine Zahlenzeile des Dialogs: Beschriftung links, Betrag rechts.
 *
 * Der Betrag kommt ausschliesslich ueber <Betrag cent={} /> auf den Bildschirm
 * (CLAUDE.md); gerechnet wird hier nichts. Die Beschriftung steht als
 * TEXTKNOTEN direkt im Absatz — dadurch findet getByText() den Absatz ueber
 * seine Beschriftung allein und der Test kann den ganzen Text daneben halten.
 */
function Zahlenzeile({
  name,
  cent,
  betont = false,
  warnend = false,
  alsSatz = false,
}: {
  name: string
  cent: number
  betont?: boolean
  /** Faerbt eine Differenz, die nicht null ist. Farbe traegt nie allein. */
  warnend?: boolean
  /**
   * Der Unterschied als Satz statt als Zahl mit Vorzeichen: Der Dialog liegt
   * auf der Abrechnungsseite, und dort gilt die Satzform (Spez. 3.6).
   */
  alsSatz?: boolean
}) {
  const klassen = ['flex justify-between gap-4']
  if (betont) klassen.push('font-semibold')
  if (warnend) klassen.push('text-gefahr')

  return (
    <p className={klassen.join(' ')}>
      {name} {alsSatz ? <span><Unterschiedsatz cent={cent} /></span> : <Betrag cent={cent} />}
    </p>
  )
}

/**
 * Das Korrekturformular — ein eigenes Bauteil, damit sein Zustand am `key`
 * haengt.
 *
 * DAS IST DER GANZE GRUND FUER DIE TRENNUNG: Ein `key` setzt nur den Zustand
 * ZURUECK, DER IM SO GEKENNZEICHNETEN TEILBAUM WOHNT. Blieben Feld, Betrag und
 * Begruendung im Elternteil, aenderte eine neue Korrekturkennung gar nichts —
 * das Formular stuende nach dem Speichern weiter gefuellt da.
 *
 * Der Sendeweg gibt nur fertige Werte nach oben; `letzterVersuch` und der Ruf
 * an die Seite bleiben beim Elternteil.
 */
function Korrekturformular({
  laeuft,
  feldRef,
  beiSenden,
}: {
  laeuft: boolean
  /**
   * Zeigt auf die Feldauswahl — das erste Bedienelement dieses Formulars.
   *
   * ER GEHOERT DEM ELTERNTEIL, weil nur der weiss, ob dieses Formular gerade
   * ERSTMALS entsteht (der Dialog geht auf) oder eine geglueckte Korrektur
   * ersetzt hat. Ein Effekt hier drin koennte beide nicht unterscheiden: Der
   * `key` macht jede Neumontage zur ersten aus Sicht dieses Bauteils.
   */
  feldRef?: RefObject<HTMLSelectElement | null>
  beiSenden: (feld: Korrekturfeld, wertCent: number, begruendung: string) => void
}) {
  const [feld, setFeld] = useState<Korrekturfeld>('soll_cent')
  const [betrag, setBetrag] = useState('')
  const [betragFehler, setBetragFehler] = useState<string | null>(null)
  const [minus, setMinus] = useState(false)
  const [begruendung, setBegruendung] = useState('')
  const begruendungHinweisId = useId()
  const begruendungRef = useRef<HTMLTextAreaElement>(null)

  // Enter im Betrag fuehrt in die Begruendung und schickt NICHT ab: Hinter
  // dem Betrag kommt noch ein Pflichtfeld, und abgeschickt ohne Begruendung
  // liefe die Korrektur nur auf SK053 (Branch-Review zu Spez 3.50). Die
  // allgemeine Regel kann das nicht, sie ueberspringt mehrzeilige Felder;
  // der Betrag ist das einzige Textfeld hier, waere also ihr letztes, und der
  // Browser schickte implizit ab. Abgeschickt wird nur mit dem Knopf; Enter
  // in der Begruendung macht eine neue Zeile.
  function beiTaste(e: KeyboardEvent<HTMLFormElement>) {
    const textfeld = begruendungRef.current
    if (
      istSchlichtesEnter(e) &&
      e.target instanceof HTMLInputElement &&
      textfeld !== null &&
      !textfeld.disabled
    ) {
      e.preventDefault()
      textfeld.focus()
      return
    }
    weiterMitEingabetaste(e)
  }

  function senden(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (laeuft) return

    // Das ist KEIN Nachbau einer Datenbankregel, sondern die Weigerung des
    // Feldes, etwas Unlesbares als Zahl auszugeben: Ohne Betrag gaebe es
    // nichts zu senden, und eine erratene 0 waere eine stille Luege.
    const gelesen = leseGeldfeld(betrag)
    if (!gelesen.ok || gelesen.cent === null) {
      setBetragFehler(GELD_SATZ)
      return
    }

    setBetragFehler(null)
    // Das Vorzeichen entsteht HIER und nicht im Text: Geldfeld setzt
    // inputMode="decimal", und diese Tastatur hat auf iOS kein Minuszeichen.
    // Der Regelfall ist der ungedrueckte Schalter — „Neuer Wert" setzt einen
    // absoluten Betrag, und der ist am Tresen fast immer positiv.
    beiSenden(feld, minus ? -gelesen.cent : gelesen.cent, begruendung.trim())
  }

  return (
    // noValidate: Die Meldungen kommen aus dem Haus und aus der Datenbank,
    // nicht aus der Browserblase. Enter im Betrag fuehrt in die Begruendung
    // (beiTaste, Spez 3.50).
    <form noValidate onSubmit={senden} onKeyDown={beiTaste} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span>{KORREKTUR_FELD_BESCHRIFTUNG}</span>
        {/* KORREKTUR_FELDER ist ueber Record<Korrekturfeld, string> an den Typ
            gebunden — ein Tippfehler im Schluessel waere ein
            Uebersetzungsfehler und kein stilles undefined. */}
        {/* `appearance-none` + eigenes Pfeilsymbol: iOS Safari haelt sich bei
            select sonst an eine eigene, kleinere Hoehe als `min-h-touch`
            (gemessen an Einkauf.tsx, 19.09.2026) und nimmt den nativen Pfeil
            mit appearance-none ohnehin mit. */}
        <div className="relative">
          <select
            ref={feldRef}
            className="min-h-touch w-full appearance-none rounded-kachel border border-feldrand bg-flaeche px-3 pr-9"
            disabled={laeuft}
            value={feld}
            onChange={(e) => setFeld(e.target.value as Korrekturfeld)}
          >
            {KORREKTUR_FELDER.map((wert) => (
              <option key={wert} value={wert}>
                {feldname(wert)}
              </option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
            <Pfeilsymbol offen={false} />
          </span>
        </div>
      </label>

      <div className="flex flex-wrap items-end gap-3">
        <Geldfeld
          beschriftung={KORREKTUR_WERT_BESCHRIFTUNG}
          enterKeyHint="next"
          wert={betrag}
          fehler={betragFehler}
          disabled={laeuft}
          onWert={setBetrag}
          onFehler={setBetragFehler}
        />
        {/* Hausregel: aria-pressed ODER ein wechselnder Name, nie beides —
            sonst liest ein Screenreader den Zustand zweimal und
            widerspruechlich. Praezedenz: src/pages/Bestand.tsx.
            type="button", sonst schickt der Klick das Formular ab. */}
        <Knopf
          type="button"
          betonung={minus ? 'haupt' : 'zweit'}
          aria-pressed={minus}
          aria-busy={laeuft || undefined}
          onClick={() => {
            if (laeuft) return
            setMinus(!minus)
          }}
        >
          {KORREKTUR_MINUS}
        </Knopf>
      </div>

      <label className="flex flex-col gap-1">
        {/* Die Pflicht wird BENANNT und nicht bloss durch das Weglassen von
            „(freiwillig)" angedeutet — wer die Zeile nur hoert, erfuehre sie
            sonst erst aus SK053. */}
        <span>{KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG}</span>
        <textarea
          ref={begruendungRef}
          className="rounded-kachel border border-feldrand bg-flaeche px-3 py-2"
          rows={3}
          aria-required="true"
          aria-describedby={begruendungHinweisId}
          disabled={laeuft}
          value={begruendung}
          onChange={(e) => setBegruendung(e.target.value)}
        />
      </label>
      <p id={begruendungHinweisId} className="text-sm text-text-schwach">
        {KORREKTUR_BEGRUENDUNG_HINWEIS}
      </p>

      <div>
        {/* NICHT ausgegraut, wenn die Begruendung fehlt: Ein Knopf, der nichts
            tut und nicht sagt warum, ist die schlechtere Form derselben
            Auslassung. Er sendet, die Datenbank antwortet, der Satz erscheint
            (N-13). */}
        <Knopf type="submit" betonung="haupt" symbol="speichern" aria-busy={laeuft || undefined}>
          {KORREKTUR_SPEICHERN}
        </Knopf>
      </div>
    </form>
  )
}

/**
 * Der Detaildialog eines abgeschlossenen Kassenabschlusses (Etappe 8, F-52,
 * F-53).
 *
 * DIE REIHENFOLGE IST DER PUNKT: erst die Zahlen, dann der Knopf. F-52 meint
 * mit Gegenzeichnung eine Unterschrift unter Zahlen, die der Unterzeichnende
 * gesehen hat; ein Knopf oberhalb der Zahlen waere das Gegenteil davon. Aus
 * demselben Grund fragt der Knopf noch einmal zurueck und nennt dabei die
 * GEZAEHLTEN Zahlen — gegengezeichnet wird der Zaehlvorgang, nicht der
 * korrigierte Stand, der im Dialog darueber ohnehin daneben steht.
 *
 * ANZEIGE, NICHT DURCHSETZUNG (N-13): `darfGegenzeichnen` und
 * `darfKorrigieren` blenden nur ein und aus. Wer wirklich zeichnen und
 * korrigieren darf, entscheiden die Guards von SK084 und
 * public.kassenabschluss_korrigieren in der Datenbank. Auch die
 * Zehn-Zeichen-Pflicht der Begruendung wird hier NICHT nachgebaut: Sie steht
 * in der Funktion und als Tabellenbedingung, und SK053 formuliert dafuer einen
 * deutschen Satz, den der Client unveraendert anzeigt. Eine zweite Umsetzung
 * im Browser waere die, die driftet.
 *
 * Die Zeile kommt als Prop aus dem Verlauf und wird NICHT noch einmal gelesen —
 * es gibt genau einen Leseweg auf den Abschluss, und das ist die Sicht hinter
 * dem Verlauf. Diese Datei kennt weder src/data/ noch src/pages/ noch
 * src/auth/.
 */
export function Abschlussdetail({
  zeile,
  detail,
  laedt,
  ladefehler,
  beteiligte,
  bargeld,
  darfGegenzeichnen,
  istEigenerAbschluss,
  darfKorrigieren,
  darfLoeschen,
  korrekturKennung,
  laeuft,
  fehler,
  hinweis,
  beiGegenzeichnen,
  beiKorrigieren,
  beiErneutLaden,
  beiLoeschen,
  beiSchliessen,
}: {
  /** Die Zeile aus dem Verlauf. Sie wird NICHT noch einmal gelesen. */
  zeile: Abschlusszeile
  detail: Detaildaten | null
  laedt: boolean
  ladefehler: string | null
  /** Leer, solange die Rolle keine Namen bekommt — das ist kein Fehler. */
  beteiligte: Beteiligter[]
  /**
   * Die Bargeldvorgaenge im Zeitraum dieses Abschlusses (F-57).
   *
   * SIE ERKLAEREN DIE ZAHLEN DARUEBER, und deshalb stehen sie hier: Der
   * Sollbestand rechnet einen Bargeldvorgang zu dem Zeitraum, in dem das Geld
   * den Kasten verliess. Die Liste fenstert genauso; eine spaet gebuchte
   * Tresoruebergabe steht darin, eine nachgetragene nicht.
   *
   * NULL HEISST "NOCH NICHT GELADEN" UND IST NICHT DASSELBE WIE []. Scheitert
   * der Ladevorgang, bleibt der Wert null, und der Abschnitt schweigt. Mit
   * einer leeren Liste als einzigem Ruhezustand stuende neben dem Ladefehler
   * der Satz "In diesem Zeitraum wurde kein Bargeldvorgang gebucht" — eine
   * Behauptung ueber Zeilen, die gar nicht angekommen sind. Dieselbe
   * Unterscheidung, die `detail: Detaildaten | null` schon trifft.
   */
  bargeld: Bargeldzeile[] | null
  /** Anzeige, nicht Durchsetzung: der Guard steht in der Datenbank (N-13). */
  darfGegenzeichnen: boolean
  /**
   * Ob die zaehlende Person der Aufrufer selbst ist.
   *
   * EIN EIGENER PROP UND KEIN ZWEITER SCHALTER: `darfGegenzeichnen` verrechnet
   * „keine Rolle" und „eigener Abschluss" zu EINEM Wert und kann deshalb nicht
   * sagen, WARUM kein Knopf dasteht. Ein weggeblendeter Knopf ohne Begruendung
   * ist dieselbe Auslassung wie eine leere Liste ohne Satz, nur eine Ebene
   * tiefer. Diese Komponente kann die Frage nicht selbst beantworten — sie
   * kennt weder src/auth/ noch src/data/; die Seite vergleicht die
   * PROFILkennung und reicht das Ergebnis herein.
   *
   * AUCH DAS IST ANZEIGE UND KEINE DURCHSETZUNG (N-13): SK084 steht in der
   * Datenbank und antwortet mit einem deutschen Satz, falls es doch jemand
   * versucht.
   */
  istEigenerAbschluss: boolean
  darfKorrigieren: boolean
  /** Anzeige, nicht Durchsetzung: Die Datenbank prueft die Admin-Rolle (Spez 3.89). */
  darfLoeschen: boolean
  /**
   * Der Idempotenz-Anker der naechsten Korrektur (N-04).
   *
   * Die Seite zieht ihn mit `neueKennung()` beim Oeffnen des Formulars, haelt
   * ihn ueber jeden Wiederholungsversuch hinweg fest und erneuert ihn erst
   * nach einem ERFOLGREICHEN Schreiben. Hier ist er der `key` des Formulars:
   * neue Kennung, frisches Formular.
   */
  korrekturKennung: string
  laeuft: boolean
  fehler: string | null
  /**
   * Die idempotente Antwort der Datenbank (N-04): `bereits_gezeichnet` bzw.
   * `bereits_gebucht`. Ausdruecklich KEIN Fehler — sie erscheint als
   * Statuszeile, nicht als Fehlerkasten.
   */
  hinweis: string | null
  beiGegenzeichnen: () => void
  beiKorrigieren: (feld: Korrekturfeld, wertCent: number, begruendung: string) => void
  beiErneutLaden: () => void
  /** Oeffnet den Loeschdialog der Seite (Geschwister dieses Dialogs). */
  beiLoeschen: () => void
  beiSchliessen: () => void
}): ReactElement {
  const [frage, setFrage] = useState(false)

  /**
   * Welcher der beiden Schreibwege zuletzt angestossen wurde — allein dafuer
   * da, den Fehlerkasten richtig zu ueberschreiben. Es gibt nur EIN
   * `fehler`-Prop, aber zwei Vorgaenge, und „Der Abschluss wurde nicht
   * gegengezeichnet" ueber einer Korrekturmeldung waere eine Falschaussage.
   *
   * DIE VORGABE WIRD NIE GERENDERT: `fehler` kann nur eintreffen, nachdem
   * einer der beiden Ausloeser gelaufen ist, und beide setzen diesen Zustand,
   * BEVOR sie rufen. Der Anfangswert existiert allein, damit der Typ
   * vollstaendig ist — er ist eine Typformalie und keine Annahme darueber,
   * welcher Weg wahrscheinlicher ist.
   */
  const [letzterVersuch, setLetzterVersuch] = useState<'gegenzeichnen' | 'korrektur'>(
    'gegenzeichnen',
  )

  const zaehlungId = useId()
  const bargeldId = useId()
  const gegenzeichnungId = useId()
  const korrekturId = useId()
  const standId = useId()
  const formularId = useId()
  const [korrekturOffen, setKorrekturOffen] = useState(false)

  /** Der Anzeigename zu einer Kennung, oder null — ein fehlender Name ist kein Fehler. */
  function nameVon(id: string | null): string | null {
    if (id === null) return null
    return beteiligte.find((person) => person.id === id)?.anzeigename ?? null
  }

  const gegenzeichner = nameVon(zeile.gegenzeichnerId)
  const bestaetiger = nameVon(zeile.bestaetigtVon)

  /**
   * Beim Abrechnen gewaehlt? Die Datenbank stempelt die Wahl beim Abrechnen
   * auf den Abrechnungszeitpunkt selbst (kassenabschluss_buchen:
   * gegengezeichnet_am = abgeschlossen_am). Gleiche Zeit heisst also
   * „mitgezaehlt". Das ist Anzeige und keine Durchsetzung (N-13).
   *
   * EINE ALTE NACHTRAEGLICHE GEGENZEICHNUNG (andere Zeit) ZEIGT DIESE DATEI
   * NICHT MEHR SELBST. Die Migration 20261127100000 hat jede davon nach
   * bestaetigt_* kopiert, und seit 3.22 schreibt kassenabschluss_gegenzeichnen
   * nur noch dorthin. Sie erscheint deshalb genau einmal, als „Bestätigt“
   * ueber `stand` darunter, und nicht zweimal.
   */
  const mitgezaehlt =
    zeile.gegengezeichnetAm !== null &&
    new Date(zeile.gegengezeichnetAm).getTime() === new Date(zeile.abgeschlossenAm).getTime()

  /**
   * Die Pflichtbestaetigung (3.22): bestaetigt, wartet oder ohne Pflicht.
   * Mitzaehlen erfuellt sie nicht; eine mitgezaehlte, pflichtige Abrechnung
   * zeigt beide Zeilen und den Knopf.
   */
  const stand = bestaetigungsstand(zeile)

  // uebergabe = ist − wechselgeldrest ist eine Bedingung auf der TABELLENZEILE
  // und sieht keine Korrekturzeile. Wer Ist korrigiert, ohne die Uebergabe
  // mitzukorrigieren, laesst beide auseinanderlaufen — gezeigt wird das,
  // erzwungen nicht.
  const uebergabeLaeuftAuseinander =
    zeile.istKorrigiertCent - zeile.wechselgeldRestCent !== zeile.uebergabeKorrigiertCent
  const istWiderspricht = zeile.istKorrigiertCent !== zeile.istCent

  function gegenzeichnenBestaetigen() {
    if (laeuft) return
    setLetzterVersuch('gegenzeichnen')
    setFrage(false)
    beiGegenzeichnen()
  }

  /**
   * DER FOKUS NACH DER GEGENZEICHNUNG — ausdruecklich gesetzt statt R14
   * ueberlassen (Handabnahme vom 10.09.2026, am Geraet gemessen).
   *
   * Der Weg, der schiefging: „Ja, gegenzeichnen" schliesst die Rueckfrage,
   * Dialog.tsx gibt den Fokus nach Ruling R14 an das ausloesende Element
   * zurueck — und das ist der Gegenzeichnen-Knopf, der im selben Augenblick
   * wegfaellt, weil die nachgezogene Zeile jetzt `bestaetigtAm` traegt.
   * Gemessen wurde danach `document.activeElement === BODY` und
   * `activeElement.closest('dialog') === null`, waehrend der Detaildialog
   * offen und modal blieb: Wer mit der Tastatur oder einem Vorlesegeraet
   * arbeitet, steht ohne Platz in einem Dialog, aus dem er nicht heraustabbt.
   *
   * WARUM „Schliessen" DAS ZIEL IST. Zwei Bedingungen hatte das Ziel: Es muss
   * nach der Aktualisierung noch dastehen, und es muss ein sinnvoller
   * naechster Schritt sein.
   * - Der Schliessen-Knopf steht UNBEDINGT im Baum — er haengt an keinem
   *   Prop und an keinem Zustand. Die Statuszeile dagegen erscheint nur,
   *   wenn die SEITE ein `hinweis` hereinreicht; diese Komponente kann das
   *   nicht zusichern, und ein Ziel, dessen Vorhandensein am Aufrufer haengt,
   *   waere derselbe Fehler noch einmal. (Ein dauerhafter Container wie in
   *   Bons.tsx:561 waere der Ausweg, kostete hier aber im `gap-4` eine leere
   *   Zeile — genau das, wovor Kasse.tsx:905 warnt.)
   * - Er ist ein echtes Bedienelement mit Rolle, Namen und Fokusring: Ein
   *   Vorlesegeraet sagt „Schliessen, Schaltflaeche", der Platz ist also
   *   eindeutig. Ein `tabindex="-1"`-Absatz gaebe einen Ort ohne Rolle.
   * - Der Satz „Der Abschluss ist jetzt gegengezeichnet." wird ohnehin
   *   angesagt: Er steht in einer role="status"-Live-Region. Der Fokus muss
   *   ihn nicht zusaetzlich einsammeln.
   * - Und inhaltlich ist es der naechste Schritt: Die Unterschrift steht,
   *   der Dialog hat seinen Zweck erfuellt. Wer stattdessen noch korrigieren
   *   will, erreicht das Formular mit einem Umschalt-Tab.
   *
   * ALS EFFEKT UND NICHT IM HANDLER, Ruling R217 (Bons.tsx:428-439):
   * Synchron im Handler waere zu frueh — die Aufraeumung von Dialog.tsx
   * ueberschriebe den Fokus danach mit dem ausloesenden Knopf. Als Effekt
   * gewinnt er, weil React in der passiven Phase ALLE Aufraeumungen vor ALLEN
   * Effekten ausfuehrt; und trifft die Aufraeumung erst spaeter ein, laeuft
   * ihr `.focus()` auf einen bereits entfernten Knoten und bleibt folgenlos.
   *
   * AUF DEN UEBERGANG UND NICHT AUF DEN ZUSTAND: Gefeuert wird nur, wenn der
   * Knopf eben noch DA WAR und jetzt weg ist. Ohne den gemerkten Vorwert
   * zoege der Effekt den Fokus schon beim OEFFNEN einer laengst
   * gegengezeichneten Zeile — und der doppelte Effektlauf des StrictMode
   * taete es ein zweites Mal.
   *
   * NUR AUS EINEM TOTEN FOKUS HERAUS, wie Bezahlen.tsx:113-122: Steht der
   * Fokus auf etwas, das noch annimmt, bleibt er dort. Der Effekt stiehlt
   * nichts. `isConnected` steht neben der body-Pruefung, weil es
   * Versionssache ist, ob jsdom beim Entfernen des fokussierten Knotens
   * wirklich auf `body` zurueckfaellt — gemessen tut es das (der rote Lauf
   * zeigte `<body>`), die zweite Wache kostet nichts und faengt das andere
   * Verhalten mit.
   */
  const schliessenRef = useRef<HTMLButtonElement>(null)
  const knopfStandVorher = useRef(false)
  // An `bestaetigtAm` und nicht an `gegengezeichnet`: Eine mitgezaehlte
  // Abrechnung ist noch nicht bestaetigt, der Knopf steht dort weiter (3.22).
  const knopfSteht = darfGegenzeichnen && zeile.bestaetigtAm === null
  useEffect(() => {
    const vorher = knopfStandVorher.current
    knopfStandVorher.current = knopfSteht
    if (!vorher || knopfSteht) return

    const aktiv = document.activeElement
    const totesZiel = aktiv === null || aktiv === document.body || !aktiv.isConnected
    if (totesZiel) schliessenRef.current?.focus()
  }, [knopfSteht])

  /**
   * DERSELBE FEHLER IM KORREKTURWEG — am Geraet gemessen (Durchsicht zur
   * Handabnahme vom 10.09.2026): `fokusVorher: "Korrektur speichern"`,
   * `fokusNachher: BODY`, `fokusImDialog: NEIN`, `dialogNochOffen: true`.
   *
   * Der Mechanismus ist ein anderer als oben: Hier verschwindet kein Knopf.
   * Die Seite zieht nach einer geglueckten Korrektur eine NEUE
   * `korrekturKennung` (N-04), und die ist der `key` des Korrekturformulars —
   * der ganze Teilbaum wird neu montiert, samt des Absende-Knopfs, auf dem der
   * Fokus gerade stand. Gleiches Symptom, gleicher Personenkreis, und
   * Korrigieren duerfte am Tresen haeufiger vorkommen als Gegenzeichnen.
   *
   * DAS ZIEL IST DIE FELDAUSWAHL, nicht der Absende-Knopf des frischen
   * Formulars. Beide bestehen die erste Bedingung — sie stehen unbedingt im
   * neuen Formular. Die zweite entscheidet: Die Feldauswahl ist der ANFANG
   * des Vorgangs und sagt „das Formular ist wieder bereit"; ein Enter auf ihr
   * oeffnet hoechstens die Liste. Der Absende-Knopf ist das ENDE, und ein
   * Enter dort schickte ein leeres Formular ab — die Datenbank antwortete
   * zwar mit einem Satz (N-13), aber eine Fokussetzung, die zu einem
   * unbeabsichtigten Schreibversuch einlaedt, ist die schlechtere.
   *
   * DER UEBERGANG IST HIER DER KENNUNGSWECHSEL und nicht das Verschwinden
   * eines Knopfs. Erkannt wird er an der Kennung selbst — kein zweiter
   * Zustand: Die Referenz haelt fest, welche Kennung dieser Effekt zuletzt
   * gesehen hat. Ihr Anfangswert `null` ist genau die Unterscheidung, auf die
   * es ankommt: Beim OEFFNEN des Dialogs wechselt die Kennung von nichts auf
   * etwas, und das ist kein abgeschlossener Vorgang, sondern der Anfang. Der
   * StrictMode-Doppellauf faellt in denselben Zweig wie oben, weil der zweite
   * Lauf dieselbe Kennung sieht, die der erste gemerkt hat.
   *
   * NUR AUS EINEM TOTEN FOKUS HERAUS, wie oben und wie Bezahlen.tsx:113-122:
   * Wer waehrend des Schreibens zum Schliessen-Knopf weitergegangen ist, steht
   * auf etwas, das die Neumontage nicht mitnimmt — und bleibt dort.
   *
   * ZUM ZEITPUNKT: `korrigieren` in Abschluss.tsx setzt Hinweis, neue Kennung
   * und `nachtragLaeuft = false` in EINEM synchronen Abschnitt hinter dem
   * `await`; React 19 fasst das zu einem Commit zusammen. Die Feldauswahl ist
   * hier also nicht mehr `disabled`, und `.focus()` greift.
   */
  const feldRef = useRef<HTMLSelectElement>(null)
  const kennungVorher = useRef<string | null>(null)
  useEffect(() => {
    const vorher = kennungVorher.current
    kennungVorher.current = korrekturKennung
    if (vorher === null || vorher === korrekturKennung) return

    const aktiv = document.activeElement
    const totesZiel = aktiv === null || aktiv === document.body || !aktiv.isConnected
    if (totesZiel) feldRef.current?.focus()
  }, [korrekturKennung])

  return (
    <>
      <Dialog offen titel={DETAIL_TITEL} schliessbar={!laeuft} onSchliessen={beiSchliessen}>
        <div className="flex max-w-lg flex-col gap-4">
          {/* 1. Zeitraum und Abschlusszeitpunkt. */}
          <div className="text-text-schwach">
            <p>
              {formatiereZeitpunkt(zeile.zeitraumVon)} bis {formatiereZeitpunkt(zeile.zeitraumBis)}
            </p>
            <p>Abgerechnet am {formatiereZeitpunkt(zeile.abgeschlossenAm)}</p>
            <p>
              Wofür: {anlassMitNotiz(zeile.anlassArt, zeile.anlassNotiz)}
            </p>
          </div>

          {/* Die idempotente Antwort (N-04): angesagt, aber ohne den
              Screenreader zu unterbrechen — und ausdruecklich KEIN Fehler.
              Dieselbe Hausform wie die Nachlade-Ansage in
              src/pages/Bestand.tsx (role="status", kein "alert"). */}
          {hinweis !== null && (
            <p role="status" className="text-text-schwach">
              {hinweis}
            </p>
          )}

          {/* Der Serversatz UNVERAENDERT (Ruling R25); der Titel sagt, welcher
              der beiden Wege gescheitert ist. Kein Tor davor: Ein `fehler`,
              der wegen eines Zustands unsichtbar bliebe, waere stilles
              Scheitern. */}
          {fehler !== null && (
            <Hinweis
              art="fehler"
              titel={
                letzterVersuch === 'korrektur' ? KORREKTUR_FEHLER_TITEL : GEGENZEICHNEN_FEHLER_TITEL
              }
            >
              <p>{fehler}</p>
            </Hinweis>
          )}

          {/* 2. Die GEZAEHLTEN Zahlen. Sie kommen fertig aus der Sicht — diese
              Datei rechnet nichts nach, auch keine Subtraktion. */}
          <div className="flex flex-col gap-1">
            <Zahlenzeile name="Erwartet" cent={zeile.sollCent} />
            <Zahlenzeile name="Gezählt" cent={zeile.istCent} />
            <Zahlenzeile
              name="Unterschied"
              cent={zeile.differenzCent}
              betont
              warnend={zeile.differenzCent !== 0}
              alsSatz
            />
            <Zahlenzeile name="Bleibt als Wechselgeld in der Kasse" cent={zeile.wechselgeldRestCent} />
            <Zahlenzeile name="In den Tresor" cent={zeile.uebergabeCent} />
            {zeile.uebergabeCent < 0 && (
              <p className="text-sm text-text-schwach">{UEBERGABE_NEGATIV_SATZ}</p>
            )}
          </div>

          {detail === null && laedt && <Warten text={DETAIL_LADEN} />}

          {/* Ruling R64: Der Kasten bekommt die Handlung, die sein Satz
              verlangt — sonst endet ein Ladefehler in einer Sackgasse. */}
          {ladefehler !== null && (
            <Hinweis
              art="fehler"
              titel={DETAIL_LADEFEHLER_TITEL}
              aktionen={<Knopf symbol="erneut" onClick={beiErneutLaden}>{DETAIL_ERNEUT}</Knopf>}
            >
              <p>{ladefehler}</p>
            </Hinweis>
          )}

          {/* 3. Das Zaehlprotokoll nach Stueckelung. */}
          {detail !== null && (
            <section aria-labelledby={zaehlungId} className="flex flex-col gap-2">
              <h3 id={zaehlungId} className="font-semibold">
                {ZAEHLUNG_TITEL}
              </h3>
              {detail.zaehlung.length === 0 ? (
                <p className="text-text-schwach">{ZAEHLUNG_LEER}</p>
              ) : (
                // Ruling R85: Waehrend nachgeladen wird, ist die Liste als
                // beschaeftigt gemeldet — sie steht ja weiter da.
                <ul aria-busy={laedt || undefined} className="flex flex-col">
                  {detail.zaehlung.map((posten) => (
                    <li
                      key={posten.stueckelungCent}
                      className="flex justify-between gap-4 border-b border-rand py-1"
                    >
                      <span>
                        <Betrag cent={posten.stueckelungCent} /> × {posten.anzahl}
                      </span>
                      {/* Die einzige Multiplikation des Dialogs — dieselbe
                          Teilsumme, die die Zaehlmaske schon zeigt. */}
                      <Betrag cent={posten.stueckelungCent * posten.anzahl} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* 3a. Das Bargeld des Zeitraums (F-57).
                 ES STEHT UNTER DEN ZAHLEN UND NICHT DARUEBER, weil es sie
                 erklaert: Die Einlagen und Entnahmen dieses Zeitraums sind
                 genau die Posten, die den Sollbestand vom Anfangswechselgeld
                 weggetragen haben. Eine Tresoruebergabe erscheint hier mit
                 ihrem Uebergabezeitpunkt, auch wenn sie erst nach dem
                 Abschluss gebucht wurde; eine NACHGETRAGENE erscheint nicht,
                 weil ihr Geld schon in einer frueheren Periode fehlte. */}
          {bargeld !== null && (
            <section aria-labelledby={bargeldId} className="flex flex-col gap-2">
              <h3 id={bargeldId} className="font-semibold">
                {BARGELD_TITEL}
              </h3>
              {bargeld.length === 0 ? (
                <p className="text-text-schwach">{BARGELD_LEER}</p>
              ) : (
                <Bargeldliste zeilen={bargeld} />
              )}
            </section>
          )}

          {/* 4. Die Gegenzeichnung — und erst darunter der Knopf. */}
          <section aria-labelledby={gegenzeichnungId} className="flex flex-col gap-2">
            <h3 id={gegenzeichnungId} className="font-semibold">
              {GEGENZEICHNUNG_TITEL}
            </h3>
            {/* In dieser Reihenfolge: erst wer mitgezaehlt hat, dann die
                Bestaetigung oder ihr Fehlen. Vor der Pflicht und ohne
                Mitzaehlen bleibt der alte Satz; eine mitgezaehlte Abrechnung
                vor der Pflicht braucht keinen zweiten. */}
            {mitgezaehlt && (
              <p>
                {ZWEITE_PERSON_MITGEZAEHLT}
                {gegenzeichner !== null && <> von {gegenzeichner}</>} am{' '}
                {formatiereZeitpunkt(zeile.gegengezeichnetAm)}
              </p>
            )}
            {stand === 'bestaetigt' && (
              <p>
                {ZWEITE_PERSON_BESTAETIGT}
                {bestaetiger !== null && <> von {bestaetiger}</>} am{' '}
                {formatiereZeitpunkt(zeile.bestaetigtAm)}
              </p>
            )}
            {stand === 'wartet' && <p className="font-medium">{BESTAETIGUNG_WARTET_SATZ}</p>}
            {stand === 'ohne_pflicht' && !mitgezaehlt && (
              <p className="text-text-schwach">{GEGENZEICHNUNG_FEHLT}</p>
            )}

            {/* DER GRUND FUER DEN FEHLENDEN KNOPF, wo es einen zu nennen gibt.
                Fehlt bloss die Rolle, steht hier nichts: Wer nicht zeichnen
                darf, braucht dazu keine Erklaerung an fremden Zahlen. Ist es
                der EIGENE Abschluss, schon — sonst laese ein Verwalter den
                Wartesatz und faende darunter weder Knopf noch Grund. Er steht
                genau dort, wo darueber ein „fehlt“-Satz steht: Vor der
                Pflicht und mitgezaehlt fehlt nichts, und der Grund laese sich
                dort wie eine offene Aufgabe. */}
            {!darfGegenzeichnen &&
              istEigenerAbschluss &&
              (stand === 'wartet' || (stand === 'ohne_pflicht' && !mitgezaehlt)) && (
                <p className="text-text-schwach">{GEGENZEICHNEN_EIGENER}</p>
              )}

            {/* DIESELBE Bedingung wie `knopfSteht` weiter oben, und deshalb
                DIESELBE Variable: Der Fokuseffekt haengt daran, ob dieser
                Knopf steht. Stuende der Ausdruck hier ein zweites Mal, koennte
                die naechste Hand ihn hier nachziehen (etwa um `&& !laeuft`)
                und der Effekt liefe lautlos an der Wirklichkeit vorbei. */}
            {knopfSteht && (
              <div>
                <Knopf
                  type="button"
                  betonung="haupt"
                  aria-busy={laeuft || undefined}
                  onClick={() => {
                    if (laeuft) return
                    setFrage(true)
                  }}
                >
                  {GEGENZEICHNEN}
                </Knopf>
              </div>
            )}
          </section>

          {/* 5. Die Korrekturen und, bei einer, der korrigierte Stand. */}
          {detail !== null && (
            <section aria-labelledby={korrekturId} className="flex flex-col gap-2">
              <h3 id={korrekturId} className="font-semibold">
                {KORREKTUR_TITEL}
              </h3>
              {detail.korrekturen.length === 0 ? (
                <p className="text-text-schwach">{KORREKTUR_LEER}</p>
              ) : (
                <ul aria-busy={laedt || undefined} className="flex flex-col">
                  {detail.korrekturen.map((korrektur) => {
                    // Ein fehlender Name ist kein Fehler: Ein Benutzer bekommt
                    // die Liste gar nicht (N-09) und sieht dann WAS korrigiert
                    // wurde, aber nicht von wem.
                    const person = nameVon(korrektur.nutzerId)
                    return (
                      <li
                        key={korrektur.id}
                        className="flex flex-col gap-1 border-b border-rand py-2"
                      >
                        <Zahlenzeile name={feldname(korrektur.feld)} cent={korrektur.wertCent} />
                        <p className="text-sm">{korrektur.begruendung}</p>
                        <p className="text-sm text-text-schwach">
                          {formatiereZeitpunkt(korrektur.erstelltAm)}
                          {person !== null && <> · {person}</>}
                        </p>
                      </li>
                    )
                  })}
                </ul>
              )}

              {/* F-53: Der urspruengliche Stand bleibt oben lesbar, der
                  korrigierte steht DANEBEN — als eigener, benannter Bereich,
                  damit am Tresen niemand die beiden Reihen verwechselt. */}
              {zeile.korrigiert && (
                <section
                  aria-labelledby={standId}
                  className="flex flex-col gap-1 rounded-kachel border border-rand p-3"
                >
                  <h4 id={standId} className="font-semibold">
                    {KORREKTUR_STAND_TITEL}
                  </h4>
                  <Zahlenzeile name="Erwartet" cent={zeile.sollKorrigiertCent} />
                  <Zahlenzeile name="Gezählt" cent={zeile.istKorrigiertCent} />
                  <Zahlenzeile
                    name="Unterschied"
                    cent={zeile.differenzKorrigiertCent}
                    betont
                    warnend={zeile.differenzKorrigiertCent !== 0}
                    alsSatz
                  />
                  <Zahlenzeile name="In den Tresor" cent={zeile.uebergabeKorrigiertCent} />
                  {zeile.uebergabeKorrigiertCent < 0 && (
                    <p className="text-sm text-text-schwach">{UEBERGABE_NEGATIV_SATZ}</p>
                  )}

                  {uebergabeLaeuftAuseinander && (
                    <p className="text-sm text-warnung">{UEBERGABE_LAEUFT_AUSEINANDER}</p>
                  )}
                  {istWiderspricht && (
                    <p className="text-sm text-text-schwach">{IST_WIDERSPRICHT_PROTOKOLL}</p>
                  )}
                </section>
              )}
            </section>
          )}

          {/* 6. Das Korrekturformular — ganz unten, weil es der eingreifende
              Teil ist und die Zahlen davor gelesen sein wollen. */}
          {darfKorrigieren && (
            <section aria-labelledby={formularId} className="flex flex-col gap-3">
              {/* Eingeklappt (Spez 3.100): Gelesen wird diese Ansicht oft,
                  korrigiert selten, und am Telefon war das Formular so hoch
                  wie der Rest. Nur versteckt und nicht ausgehaengt, damit
                  Getipptes beim Zuklappen bleibt. */}
              <h3 id={formularId} className="font-semibold">
                <Aufklappknopf
                  offen={korrekturOffen}
                  steuert={`${formularId}-felder`}
                  symbol={<Pfeilsymbol offen={korrekturOffen} />}
                  className="-ml-3 inline-flex"
                  onClick={() => setKorrekturOffen(!korrekturOffen)}
                >
                  {KORREKTUR_EINTRAGEN}
                </Aufklappknopf>
              </h3>
              <div id={`${formularId}-felder`} hidden={!korrekturOffen}>
              {/* DER IDEMPOTENZ-ANKER ALS IDENTITAET (N-04): Solange dieselbe
                  Kennung gilt, ist es derselbe Vorgang — und damit dasselbe
                  Formular. Zieht die Seite nach einem Erfolg eine neue
                  Kennung, entsteht hier ein frisches; kein useEffect, keine
                  Zuruecksetzlogik. Ohne das stuenden Feld, Betrag und
                  Begruendung nach dem Speichern weiter da und luden zu einer
                  zweiten, gleichlautenden Korrektur ein, die N-04 NICHT
                  abfaengt: Fuer die Datenbank ist eine neue Kennung ein neuer,
                  rechtmaessiger Vorgang. */}
              <Korrekturformular
                key={korrekturKennung}
                laeuft={laeuft}
                feldRef={feldRef}
                beiSenden={(gewaehltesFeld, wertCent, satz) => {
                  setLetzterVersuch('korrektur')
                  beiKorrigieren(gewaehltesFeld, wertCent, satz)
                }}
              />
              </div>
            </section>
          )}

          {/* Der Weg hinaus, sichtbar. Escape allein reichte nicht: Am
              Tresengeraet gibt es keine Escape-Taste, und ein Dialog ohne
              Ausgang ist eine Sackgasse. Wie der „Zurück"-Knopf des
              Stornodialogs bleibt er waehrend `laeuft` stehen und wacht
              selbst, statt gesperrt zu werden (Ruling R48/R86). */}
          <div className="flex flex-wrap items-start gap-2">
            <Knopf
              ref={schliessenRef}
              type="button"
              symbol="abbrechen"
              aria-busy={laeuft || undefined}
              onClick={() => {
                if (laeuft) return
                beiSchliessen()
              }}
            >
              {DETAIL_SCHLIESSEN}
            </Knopf>
            {darfLoeschen && (
              <Knopf
                type="button"
                symbol="loeschen"
                betonung="zweit"
                aria-busy={laeuft || undefined}
                onClick={() => {
                  if (laeuft) return
                  beiLoeschen()
                }}
              >
                Löschen
              </Knopf>
            )}
            {/* Geteilt werden die KORRIGIERTEN Werte (die Zahl, die gilt), ohne
                Namen, obwohl diese Ansicht welche zeigt. */}
            <Teilenknopf
              auftrag={{
                titel: 'Abrechnung',
                text: abrechnungTeiltext({
                  zeitraumBis: zeile.zeitraumBis,
                  sollCent: zeile.sollKorrigiertCent,
                  istCent: zeile.istKorrigiertCent,
                  differenzCent: zeile.differenzKorrigiertCent,
                  uebergabeCent: zeile.uebergabeKorrigiertCent,
                  anlassArt: zeile.anlassArt,
                  anlassNotiz: zeile.anlassNotiz,
                  korrigiert: zeile.korrigiert,
                }),
              }}
            />
          </div>
        </div>
      </Dialog>

      {/* Die Rueckfrage als GESCHWISTER und nicht verschachtelt: Ein Dialog im
          Dialog schoebe zwei Fokusfallen ineinander, und der Rueckweg landete
          im schlimmsten Fall ausserhalb beider. Vorbild ist „Kasse wirklich
          abschliessen?" in src/pages/Abschluss.tsx.

          Genannt werden die GEZAEHLTEN Zahlen, und die Beschriftung sagt es
          ausdruecklich: Gegengezeichnet wird der Zaehlvorgang (F-52), nicht
          der korrigierte Stand. */}
      <Dialog
        offen={frage}
        titel={GEGENZEICHNEN_FRAGE_TITEL}
        schliessbar={!laeuft}
        onSchliessen={() => setFrage(false)}
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Zahlenzeile name="Erwartet (beim Abrechnen)" cent={zeile.sollCent} />
            <Zahlenzeile name="Gezählt (beim Abrechnen)" cent={zeile.istCent} />
            <Zahlenzeile
              name="Unterschied (beim Abrechnen)"
              cent={zeile.differenzCent}
              betont
              warnend={zeile.differenzCent !== 0}
              alsSatz
            />
          </div>

          {/* Ein Hauptweg wie „Kasse wirklich abrechnen?“: kein roter Knopf,
              keine <Rueckfrage> (die verlangt ein Symbol am Bestaetigen), nur
              gleich breit in zwei Rasterspalten (Spezifikation 3.7).
              „Abbrechen“ steht ZUERST: showModal() fokussiert das erste
              fokussierbare Element, ein Enter direkt nach dem Oeffnen soll
              nicht gegenzeichnen (Entscheidung Projektinhaber 25.11.2026). */}
          <div className="grid grid-cols-paar gap-2">
            <Knopf
              type="button"
              symbol="abbrechen"
              aria-busy={laeuft || undefined}
              onClick={() => {
                if (laeuft) return
                setFrage(false)
              }}
            >
              {GEGENZEICHNEN_NEIN}
            </Knopf>
            <Knopf
              type="button"
              betonung="haupt"
              aria-busy={laeuft || undefined}
              onClick={gegenzeichnenBestaetigen}
            >
              {GEGENZEICHNEN_JA}
            </Knopf>
          </div>
        </div>
      </Dialog>
    </>
  )
}
