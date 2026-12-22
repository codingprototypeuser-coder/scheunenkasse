import { useEffect, useId, useRef, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Link } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Aufklappknopf } from '../components/Aufklappknopf'
import { Dialog } from '../components/Dialog'
import { Ganzzahlfeld } from '../components/Ganzzahlfeld'
import { Hinweis } from '../components/Hinweis'
import { holeInsBild } from '../components/insBild'
import { Knopf } from '../components/Knopf'
import { Zeilenaktionen } from '../components/Zeilenaktionen'
import { Neuladensymbol } from '../components/Neuladensymbol'
import { Pfeilsymbol } from '../components/Pfeilsymbol'
import { Verbindungshinweis } from '../components/Verbindungshinweis'
import { Warten } from '../components/Warten'
import { ladeBestand, ladeBruchliste, trageBruchEin } from '../data/bestand'
import { abonniereBestand, ladeBestandsmengen, mitLiveBestand } from '../data/bestandLive'
import type { BestandZeile } from '../data/bestand'
import { ladeBestellvorschlag } from '../data/wareneingang'
import { artikelName } from '../lib/artikelname'
import { Getraenkename } from '../components/Getraenkename'
import { AppError } from '../lib/errors'
import { formatiereZeitpunkt } from '../lib/datetime'
import { leseGanzzahl } from '../lib/ganzzahl'
import { neueKennung } from '../lib/kennung'
import { useAsync } from '../lib/useAsync'
import { useLiveBestand } from '../lib/useLiveBestand'
import { useOnline } from '../lib/useOnline'
import { bestandVerbindungSatz, useVerbindungshinweis } from '../lib/verbindungshinweis'
import type { Kassenclient } from '../lib/supabase'
import { useAktion } from '../lib/useAktion'
import type { Schnellkennung } from '../lib/navigation'
import { Seitenzweck } from '../hilfe/Seitenzweck'
import { GlaeserZaehlhinweis } from '../inventur/Zaehlvorlage'

/**
 * Der Bestand aller Artikel — die EINZIGE Ansicht, die auch eine Tresenkraft
 * (Rolle 'benutzer') erreicht. Abschnitt 3 der Spezifikation stellt "Bestand
 * einsehen" fuer jede Rolle auf ja, und bis Etappe 5 ist es das Einzige, was
 * sie in der Anwendung tun kann. Deshalb haengt die Route in App.tsx
 * ausdruecklich NICHT unter RequireRolle.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17):
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * `import { supabase }` hier zoege diesen Wurf in jeden Test, der die Seite
 * rendert. Die Datenbank kennt allein src/data/bestand.ts.
 *
 * LIVE SEIT ERGAENZUNG 3.10 (N-03). Die Ansicht laedt beim Oeffnen, und
 * danach fuehrt useLiveBestand die Spalte "Bestand" samt Marken nach, sobald
 * ein anderes Geraet kassiert, Bruch eintraegt oder nachzaehlt. Der Knopf
 * "Neu laden" bleibt: Er holt auch Namen, Mindestbestand, den
 * Bestellvorschlag und die Bruchliste, die nicht live sind — und er ist der
 * Weg, wenn das Abo ausgefallen ist.
 *
 * DIE BEIDEN MARKIERUNGEN WERDEN NICHT HIER GERECHNET. `unterMindestbestand`
 * (F-32) und `negativ` (F-35) sind Aussagen ueber den Artikel und kommen als
 * Felder aus src/data/bestand.ts. Diese Datei entscheidet nur, WELCHE der
 * beiden sie zeigt, wenn beide zutreffen — genau die Frage, die der
 * Kopfkommentar dort an Aufgabe 16 weiterreicht.
 *
 * ZWEI QUELLEN, ZWEI LADEZUSTAENDE (Etappe 9, F-24). Der vierte Filter
 * "Bestellvorschlag" liest eine EIGENE Quelle — v_bestellvorschlag ueber
 * ladeBestellvorschlag — mit eigenem useAsync daneben. Ausdruecklich KEIN
 * gemeinsames Promise.all mit dem Bestand: Sonst luede jeder Seitenaufbau eine
 * Sicht mit, die die meisten Besuche nie aufschlagen, und ein Fehler dieser
 * Sicht naehme die ganze Bestandsansicht mit — die einzige, die eine
 * Tresenkraft zu ihrem Lager erreicht.
 * Vorbild sind die vier getrennten Quellen von src/pages/Abschluss.tsx.
 */

/** Der Wortlaut aus F-35, unter der Tabelle. */
const FUSSNOTE =
  'Ein Bestand unter null ist kein Fehler des Systems, sondern ein Hinweis auf einen nicht eingetragenen Einkauf oder eine überfällige Inventur.'

/**
 * Was „unter null“ IST (Ergaenzung 3.14 zu F-35). Der Satz aus F-35 sagt nur,
 * was es nicht ist; die Definition steht deshalb davor, wo immer die Fussnote
 * steht. Wortgleich mit dem Kern des Glossareintrags „Unter null“ in
 * src/hilfe/inhalt.tsx. „oder als Bruch eingetragen“, weil seit Ergaenzung 3.2
 * auch Bruch den Bestand unter null druecken darf, von jeder Rolle.
 */
const UNTER_NULL_DEFINITION = 'Unter null heißt: Es wurde mehr verkauft oder als Bruch eingetragen, als die App im Bestand führt.'

type Filter = 'alle' | 'knapp' | 'negativ' | 'vorschlag'

/**
 * Die Knopfgruppe ueber der Tabelle, in dieser Reihenfolge.
 *
 * ALLE VIER KNOEPFE STEHEN FUER JEDE ROLLE (Ergaenzung 3.13 zu F-24, vom
 * Projektinhaber entschieden). Bis dahin sah die Tresenkraft die
 * Einkaufsliste nicht, weil das Nachbestellen als Sache der Verwaltung
 * galt. In einem kleinen Verein kaufen aber oft dieselben Leute ein, die am
 * Tresen stehen — wer am Abend merkt, dass das Pils knapp wird, soll die
 * Liste gleich vor sich haben und nicht erst einen Verwalter fragen.
 *
 * Eine Rechtefrage war das nie: v_bestellvorschlag darf jeder Angemeldete
 * lesen (supabase/tests/211_v_bestellvorschlag.sql), und sie traegt keine
 * Preise, nur Mengen, die diese Seite eine Spalte weiter ohnehin zeigt. Wer
 * Rechte durchsetzen will, tut das in der Datenbank und nie in der
 * Oberflaeche (CLAUDE.md). Die Liste selbst
 * verweist auf keine Verwaltungsseite: "Auffüllen auf fehlt" nennt nur, was
 * fehlt, und schickt niemanden dorthin, wo RequireRolle ihn abwiese.
 */
const FILTER: { wert: Filter; text: string }[] = [
  { wert: 'alle', text: 'Alle' },
  { wert: 'knapp', text: 'Knapp' },
  { wert: 'negativ', text: 'Unter null' },
  { wert: 'vorschlag', text: 'Einkaufsliste' },
]

/**
 * Was ein Filter durchlaesst.
 *
 * "Unter Mindestbestand" zeigt JEDE Zeile mit `unterMindestbestand`, also auch
 * die negativen — sie sind beides. Ein zusaetzliches `&& !negativ` waere
 * bequem gedacht ("die stehen ja schon unter Negativ") und fachlich falsch:
 * Wer nachbestellt, braucht die Zeile mit -1 zuerst.
 */
function passt(zeile: BestandZeile, filter: Filter): boolean {
  if (filter === 'knapp') return zeile.unterMindestbestand
  if (filter === 'negativ') return zeile.negativ
  // 'vorschlag' fragt hier nie nach: Er zeigt eine EIGENE Tabelle aus einer
  // eigenen Quelle und filtert nicht die geladenen Bestandszeilen. Die
  // Bestellmenge rechnet Postgres in v_bestellvorschlag; im Browser waere sie
  // eine zweite Umsetzung derselben Rundungsregel, die garantiert driftet.
  return true
}

/**
 * Der Platz jedes Getraenks (F-32, Ergaenzung 3.95): unter null, knapp, der
 * Rest, Inaktive am Ende. In den Gruppen bleibt die alphabetische Folge des
 * Servers, `sort` ist stabil. Bewusst HIER und nicht in ladeBestand: Von dort
 * lesen auch „Nachzählen“ und die Inventur, und die zaehlen alphabetisch.
 */
function bestimmeReihenfolge(zeilen: BestandZeile[]): ReadonlyMap<string, number> {
  const rang = (z: BestandZeile) => (!z.aktiv ? 3 : z.negativ ? 0 : z.unterMindestbestand ? 1 : 2)
  return new Map([...zeilen].sort((a, b) => rang(a) - rang(b)).map((z, platz) => [z.artikelId, platz]))
}

/** Wie weit der Balken gefuellt ist: Die Schwelle steht bei 40 %, voll ist er beim Zweieinhalbfachen. */
function balkenbreite(menge: number, mindestbestand: number): string {
  return `${Math.min(100, Math.max(0, (menge / mindestbestand) * 40))}%`
}

/**
 * Der Satz, wenn ein Filter keine Zeile uebrig laesst. Eine Liste ohne Zeilen
 * braucht einen Satz (CLAUDE.md) — und einen ANDEREN als "Noch kein Artikel
 * angelegt": Das eine ist ein Filter, der zu eng steht, das andere eine
 * Anwendung ohne Stammdaten. Nur das zweite verlangt eine Handlung.
 *
 * `alle` ist unerreichbar, solange ueberhaupt ein Artikel geladen wurde — die
 * Knopfgruppe erscheint gar nicht erst bei leerer Liste. Der Schluessel steht
 * trotzdem, damit ein weiterer Filter hier einen Uebersetzungsfehler ausloest
 * statt einer leeren Flaeche am Tresen.
 *
 * GENAU DAS IST EINGETRETEN, als F-24 den vierten Filter dazustellte: `Record`
 * verlangte den Schluessel, und `vorschlag` traegt ihn seither mit dem Satz,
 * den der Bestellvorschlag statt seiner Tabelle zeigt. Er steht damit in
 * derselben Zeile wie die drei anderen und nicht als vierter Sonderfall
 * daneben — der Satz zu einem leeren Filter entsteht an einer Stelle.
 */
const LEERER_FILTER: Record<Filter, string> = {
  alle: 'Kein Getränk vorhanden.',
  knapp: 'Kein Getränk ist knapp.',
  negativ: 'Kein Getränk hat einen Bestand unter null.',
  vorschlag: 'Es ist nichts nachzubestellen.',
}

/**
 * Welche Markierung eine Zeile traegt — oder keine.
 *
 * Ein negativer Bestand ist BEIDES, negativ und unter Mindestbestand. Gezeigt
 * wird dann nur die schaerfere: Zwei Woerter nebeneinander waeren doppelt
 * gesagt und liessen offen, worauf zu reagieren ist.
 *
 * Die Farbe traegt den Unterschied NIE allein (dieselbe Regel wie in
 * Hinweis.tsx): bei Farbsehschwaeche und in greller Sonne am Tresen ist sie
 * unsichtbar. Deshalb steht das Wort daneben, und die Klasse ist ein
 * semantisches Token aus index.css, nie eine konkrete Farbe.
 */
function markierung(zeile: BestandZeile): { wort: string; klasse: string; zahl: string } | null {
  // `zahl` faerbt die grosse Zahl der kompakten Zeile; die Tabelle ab 48rem
  // faerbt wie bisher nur das Wort.
  if (zeile.negativ) return { wort: 'unter null', klasse: 'text-gefahr', zahl: 'max-md:text-gefahr' }
  if (zeile.unterMindestbestand) {
    return { wort: 'knapp', klasse: 'text-mindestbestand', zahl: 'max-md:text-mindestbestand' }
  }
  return null
}

/**
 * Die Kaufmenge der Einkaufsliste mit ihrer Einheit, wo sie nicht der
 * Spaltenkopf schon nennt (Spez 3.78).
 *
 * Die ZAHL rechnet Postgres (v_bestellvorschlag): bei ganzen Flaschen in
 * Kaesten oder Kartons, bei einem eingeschenkten Getraenk in Flaschen. Diese
 * Funktion rechnet nichts nach, sie sagt nur, welche Einheit gemeint ist.
 * Bei ganzen Flaschen bleibt die nackte Zahl unter dem Kopf
 * „Kaufen (Kästen oder Kartons)“; bei eingeschenkten steht das Wort dabei,
 * damit niemand unter diesem Kopf zwei Kaesten liest, wo zwei Flaschen
 * gemeint sind. Unter 48rem gibt es keinen Kopf; dort traegt die Zelle die
 * Einheit selbst (`data-einheit`, Spez 3.99).
 */
function einkaufseinheit(menge: number, glaeserJeFlasche: number): string | number {
  if (glaeserJeFlasche <= 1) return menge
  return menge === 1 ? '1 Flasche' : `${menge} Flaschen`
}

const BRUCH_STUECK_SATZ = 'Bitte eine ganze Zahl eingeben, zum Beispiel 2.'
const BRUCH_STUECK_POSITIV_SATZ = 'Die Stückzahl muss größer als null sein.'
const GRUND_MINDESTLAENGE = 3
const GRUND_HOECHSTLAENGE = 500

/** Das Minuszeichen (U+2212) und nicht der Bindestrich: so liest sich "−29" am Tresen als Zahl. */
function mitMinus(zahl: number): string {
  return zahl < 0 ? `\u2212${-zahl}` : String(zahl)
}

/**
 * Der Dialog "Bruch eintragen" (Spezifikation 3.2). Er wird nur eingehaengt,
 * solange er offen ist: Jedes Oeffnen ist ein neuer Vorgang mit leeren Feldern
 * und EINER neuen Kennung. Die Kennung entsteht beim Mounten und bleibt fuer
 * jeden Neuversuch in diesem Dialog gleich — nach einem Netzfehler bucht der
 * zweite Klick dadurch hoechstens einmal (Review Focus 2). Nach einem Fehler
 * bleiben die Eingaben stehen.
 *
 * "Danach" ist nur eine Anzeige aus dem Bestand, den die Seite beim Oeffnen
 * kannte. Zwischen Oeffnen und Buchen kann die Kasse verkauft haben; deshalb
 * uebernimmt die Seite die Zahl nie, sondern laedt nach dem Buchen neu
 * (Review Focus 1). Ein Bestand unter null ist erlaubt (Review Focus 3).
 */
function BruchDialog({
  client,
  zeile,
  onFertig,
  onAbbrechen,
}: {
  client: Kassenclient
  zeile: BestandZeile
  onFertig: (meldung: string) => void
  /** `neuLaden` ist wahr, wenn es einen Fehlversuch gab: Er kann trotzdem gebucht haben. */
  onAbbrechen: (neuLaden: boolean) => void
}) {
  const [kennung] = useState(() => neueKennung())
  const grundHinweisId = useId()
  const [stueckText, setStueckText] = useState('')
  const [stueckFehler, setStueckFehler] = useState<string | null>(null)
  const [grund, setGrund] = useState('')
  const [bucht, setBucht] = useState(false)
  const [fehler, setFehler] = useState<{ titel: string; satz: string } | null>(null)
  // Nach einem Fehlversuch kann die Buchung trotzdem angekommen sein (Antwort
  // verloren). Wer dann abbricht, bekommt frische Daten statt einer Zahl von
  // vor dem Versuch; ein erneutes Oeffnen waere sonst eine zweite Buchung.
  const [versuchFehlgeschlagen, setVersuchFehlgeschlagen] = useState(false)

  const name = artikelName(zeile.bezeichnung, zeile.groesse)
  const stueck = leseGanzzahl(stueckText.trim())
  const grundGetrimmt = grund.trim()
  const darfBuchen =
    stueck !== null && stueck > 0 && grundGetrimmt.length >= GRUND_MINDESTLAENGE

  async function buchen(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (bucht || stueck === null || stueck <= 0) return
    setBucht(true)
    setFehler(null)
    try {
      const antwort = await trageBruchEin(client, kennung, zeile.artikelId, stueck, grundGetrimmt)
      onFertig(
        antwort.bereitsGebucht
          ? 'Dieser Bruch war schon eingetragen.'
          : `${stueck} Stück ${name} als Bruch eingetragen.`,
      )
    } catch (e) {
      // Der Satz der Datenschicht, unveraendert; die Eingaben bleiben. Nur beim
      // Netzfehler ist offen, ob die Buchung ankam, und nur dann steht der
      // neutrale Satz (die Kennung macht den Neuversuch zur Wiederholung).
      if (e instanceof AppError && e.klasse === 'netz') {
        setFehler({
          titel: 'Unklar, ob der Bruch eingetragen wurde',
          satz: 'Bitte noch einmal „Bruch eintragen“ tippen. Doppelt gebucht wird dabei nicht.',
        })
      } else {
        setFehler({
          titel: 'Der Bruch wurde nicht eingetragen',
          satz: e instanceof Error ? e.message : 'Der Bruch konnte nicht eingetragen werden.',
        })
      }
      setVersuchFehlgeschlagen(true)
      setBucht(false)
    }
  }

  function schliessen() {
    onAbbrechen(versuchFehlgeschlagen)
  }

  return (
    <Dialog offen titel={`Bruch eintragen: ${name}`} schliessbar={!bucht} onSchliessen={schliessen}>
      <form className="flex w-full max-w-sm flex-col gap-4" noValidate onSubmit={(e) => void buchen(e)}>
        {fehler !== null && (
          <Hinweis art="fehler" titel={fehler.titel}>
            <p>{fehler.satz}</p>
          </Hinweis>
        )}

        <p>Gerade da: {mitMinus(zeile.menge)} Stück</p>

        <Ganzzahlfeld
          beschriftung="Wie viele Stück?"
          wert={stueckText}
          fehler={stueckFehler}
          disabled={bucht}
          onWert={setStueckText}
          onFehler={setStueckFehler}
          // Spez 3.78: Bei einem eingeschenkten Getraenk ist ein Stueck ein
          // Glas. Der Satz haengt per aria-describedby am Feld (Ganzzahlfeld).
          erklaerung={
            zeile.glaeserJeFlasche > 1 ? <GlaeserZaehlhinweis glaeserJeFlasche={zeile.glaeserJeFlasche} /> : undefined
          }
          pruefe={(t) => {
            if (t.trim() === '') return null
            const n = leseGanzzahl(t.trim())
            if (n === null) return BRUCH_STUECK_SATZ
            return n > 0 ? null : BRUCH_STUECK_POSITIV_SATZ
          }}
          className="w-full"
        />

        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span>Was ist passiert?</span>
            <input
              type="text"
              autoComplete="off"
              maxLength={GRUND_HOECHSTLAENGE}
              disabled={bucht}
              aria-describedby={grundHinweisId}
              className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
              value={grund}
              onChange={(e) => setGrund(e.target.value)}
            />
          </label>
          <p id={grundHinweisId} className="text-sm text-text-schwach">
            Mindestens drei Zeichen.
          </p>
        </div>

        {stueck !== null && stueck > 0 && <p aria-live="polite">Danach: {mitMinus(zeile.menge - stueck)} Stück</p>}

        <p className="text-sm text-text-schwach">Ein eingetragener Bruch lässt sich nicht löschen.</p>

        {/* Zwei gleiche Rasterspalten (Spezifikation 3.7), „Abbrechen“ links
            wie in jedem Dialog (3.104). */}
        <div className="grid grid-cols-paar gap-2">
          <Knopf type="button" symbol="abbrechen" disabled={bucht} onClick={schliessen}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" betonung="haupt" symbol="bruch" disabled={!darfBuchen || bucht}>
            Bruch eintragen
          </Knopf>
        </div>
      </form>
    </Dialog>
  )
}

/** Die Werte von `?aktion=`, die diese Seite kennt (src/lib/navigation.ts). */
const AKTIONEN = ['bruch'] as const satisfies readonly Schnellkennung[]

export function Bestand({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeBestand(client), [client])
  const [filter, setFilter] = useState<Filter>('alle')

  // Die dritte Quelle: der eingetragene Bruch. Eigenes useAsync aus demselben
  // Grund wie der Bestellvorschlag: Ein Fehler dieser Liste nimmt die
  // Bestandsansicht nicht mit.
  const bruchliste = useAsync(() => ladeBruchliste(client), [client])
  const [bruchZiel, setBruchZiel] = useState<BestandZeile | null>(null)
  const [bruchMeldung, setBruchMeldung] = useState<string | null>(null)
  // Die Bestaetigung steht ueber der Liste; vom Knopf aus lag sie am Telefon
  // 434 px ueber dem Bild (gemessen am 22.12.2026, Spez 3.107).
  const bruchMeldungRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (bruchMeldung !== null) holeInsBild(bruchMeldungRef.current)
  }, [bruchMeldung])

  // Schnellzugriff „Bruch eintragen“: Die Seite oeffnet keinen Dialog (welches
  // Getraenk, weiss nur der Mensch), sie zeigt einen Hinweis. Der Wunsch wird
  // beim Rendern festgehalten, damit er die Adresse ueberlebt, und `erledigt()`
  // raeumt sie danach im Effekt auf. Der Hinweis gilt, bis ein Bruch-Dialog
  // aufgeht. Die Seite bleibt beim Wechsel /bestand -> /bestand?aktion=bruch
  // eingehaengt, daher reagiert der Vergleich mit `gesehen` auf jede neue Aktion.
  //
  // Der Filter springt dabei auf „Alle“: Unter „Einkaufsliste“ steht die
  // Bestandstabelle gar nicht da, unter „Knapp“ und „Unter null“ fehlt das
  // Getraenk meist. Der Hinweis zeigte sonst auf einen Knopf, den es nicht
  // gibt.
  const { aktion, erledigt } = useAktion(AKTIONEN)
  const [gesehen, setGesehen] = useState<(typeof AKTIONEN)[number] | null>(null)
  const [bruchHinweis, setBruchHinweis] = useState(false)
  if (aktion !== gesehen) {
    setGesehen(aktion)
    if (aktion !== null) {
      setBruchHinweis(true)
      setFilter('alle')
    }
  }

  useEffect(() => {
    // Die Wache `aktion === null` ist Pflicht: `erledigt` wechselt mit jeder
    // Adresse seine Identitaet, ohne sie liefe der Effekt endlos.
    if (aktion === null) return
    erledigt()
  }, [aktion, erledigt])

  function beiBruchAbbruch(neuLaden: boolean) {
    setBruchZiel(null)
    if (neuLaden) {
      zustand.neuLaden()
      bruchliste.neuLaden()
    }
  }

  function beiBruchFertig(meldung: string) {
    setBruchMeldung(meldung)
    setBruchZiel(null)
    // Neu laden statt "Danach" zu uebernehmen (Review Focus 1).
    zustand.neuLaden()
    bruchliste.neuLaden()
  }

  /**
   * DIE ZWEITE QUELLE WIRD ERST BEIM ERSTEN UMSCHALTEN ANGESTOSSEN. Bis dahin
   * liefert der Lader ein leeres Ergebnis, ohne die Datenbank zu fragen — wer
   * nur den Bestand ansieht, holt die Sicht also nie, gleich in welcher Rolle.
   *
   * `vorschlagGefragt` bleibt wahr, sobald es einmal wahr war: Zurueck auf
   * "Alle" und wieder her soll keinen zweiten Abruf ausloesen, und die
   * Abhaengigkeit wechselt deshalb genau einmal je Sitzung.
   */
  const [vorschlagGefragt, setVorschlagGefragt] = useState(false)
  const vorschlag = useAsync(
    () => (vorschlagGefragt ? ladeBestellvorschlag(client) : Promise.resolve([])),
    [client, vorschlagGefragt],
  )

  // Die Rollenfrage stellt hatMindestensRolle aus src/auth/rollen.ts, nicht
  // ein eigenes `rolle === 'verwalter' || ...`: Das waere eine zweite Fassung
  // der Ordnung, die von der ersten wegdriften kann (Ruling R19). Fehlt das
  // Profil, liefert sie false — kein Profil ist keine ausreichende Rolle.
  const { profil } = useSession()
  const darfVerwalten = hatMindestensRolle(profil?.rolle, 'verwalter')

  /**
   * DIE REIHENFOLGE STEHT, SOLANGE MAN HINSIEHT (F-32, Ergaenzung 3.95). Neu
   * bestimmt wird sie, wenn vorher keine Liste da war (Oeffnen, nach einem
   * Ladefehler) und bei „Neu laden“, nie durch einen Live-Wert und nie durch
   * das Nachladen nach einem Bruch. Sonst rutschte die Zeile unter dem Finger
   * weg. Beide Ladungen kommen aus demselben neuLaden(), deshalb traegt
   * `sortieren` den Wunsch, und die naechste angekommene Ladung loest ihn ein.
   *
   * SORTIERT WIRD NACH `zustand.daten` UND NICHT NACH `alle`: useLiveBestand
   * raeumt aeltere Live-Werte erst in einem Effekt nach diesem Rendern. Nach
   * den angezeigten Zahlen fror der Platz sonst nach einem veralteten Wert ein.
   */
  const [reihenfolge, setReihenfolge] = useState<ReadonlyMap<string, number> | null>(null)
  const [sortieren, setSortieren] = useState(false)
  if (zustand.phase !== 'bereit') {
    if (reihenfolge !== null) setReihenfolge(null)
  } else if (reihenfolge === null || (sortieren && !zustand.laedtNach)) {
    setReihenfolge(bestimmeReihenfolge(zustand.daten))
    // Kam der Tipp schon waehrend der ersten Ladung, steht seine eigene
    // Antwort noch aus; erst sie loest den Wunsch ein.
    if (!zustand.laedtNach) setSortieren(false)
  }

  // Welche Zeilen am Telefon aufgeklappt sind. In der Seite und nicht in der
  // Zeile, damit ein Filterwechsel sie nicht zuklappt. Mehrere zugleich:
  // Klappte die eine die andere zu, spraenge die Liste.
  const [offen, setOffen] = useState<ReadonlySet<string>>(new Set())
  function klappe(artikelId: string, auf: boolean) {
    setOffen((vorher) => {
      const neu = new Set(vorher)
      if (auf) neu.add(artikelId)
      else neu.delete(artikelId)
      return neu
    })
  }

  // N-03: Das Overlay aus Absolutwerten ueber die geladenen Zeilen. Der
  // Bestellvorschlag bleibt beim geladenen Stand (er rechnet in Postgres).
  const { mengen: liveMengen, abo } = useLiveBestand(
    (handler) => abonniereBestand(client, handler),
    () => ladeBestandsmengen(client),
    [client],
    zustand.daten,
    zustand.laedtNach || zustand.phase === 'laedt',
  )
  // N-05: der ruhige Hinweis, wenn die Zahlen nicht mitlaufen.
  const stoerung = useVerbindungshinweis(abo, useOnline())
  const alle =
    zustand.phase === 'bereit' ? mitLiveBestand(zustand.daten, (z) => z.artikelId, liveMengen) : []
  // Ein Getraenk ohne Platz kam erst mit dem Nachladen nach einem Bruch dazu
  // und steht bis zum naechsten Sortieren am Ende.
  const platz = (zeile: BestandZeile) => reihenfolge?.get(zeile.artikelId) ?? Number.MAX_SAFE_INTEGER
  const gezeigt = alle
    .filter((zeile) => passt(zeile, filter))
    .sort((a, b) => platz(a) - platz(b))
  const vorschlagZeilen = vorschlag.phase === 'bereit' ? vorschlag.daten : []

  /**
   * DER LEERSATZ DES VIERTEN FILTERS HAENGT AN ZWEI BEDINGUNGEN UND NICHT AN
   * EINER — ausgeschrieben und nicht stillschweigend von useAsync geerbt, wovor
   * useAsync.ts:38-48 woertlich warnt.
   *
   * Dies ist das erste useAsync des Hauses mit einer ECHTEN Abhaengigkeit.
   * Wechselt sie, bleibt die Phase auf 'bereit' stehen und allein `laedtNach`
   * wird wahr (useAsync.ts:226) — der Startdurchlauf mit dem leeren Ergebnis
   * hat ja bereits aufgeloest, und 'laedt' tritt nach dem Umschalten nie mehr
   * ein. Haenge der Satz allein an der Phase, laese, wer umschaltet, waehrend des
   * GANZEN Abrufs "Es ist nichts nachzubestellen.", bei langsamer Verbindung
   * sekundenlang. Das ist dieselbe Verwechslung von Warten mit "nichts da",
   * die der Fehlerkasten unten fuer die erste Quelle ausdruecklich verbietet.
   *
   * Deshalb VIER getrennte Lagen statt einer Fallunterscheidung nach Phase:
   * gewartet wird, solange noch keine Tabelle dasteht; angesagt wird, wenn
   * eine dasteht und ersetzt wird (Ruling R85); gemeldet wird bei 'fehler';
   * und der Leersatz steht nur nach einem ANGEKOMMENEN Abruf ohne Zeile. Die
   * Grenze zwischen den ersten beiden zieht `vorschlagZeilen.length` und
   * nicht die Phase — der Absatz am Wartezustand unten schreibt aus, warum.
   */
  const leerSatzSteht =
    filter === 'vorschlag'
      ? vorschlag.phase === 'bereit' && !vorschlag.laedtNach && vorschlagZeilen.length === 0
      : gezeigt.length === 0

  /** Der Klick auf einen Filterknopf — und beim vierten der erste Abruf. */
  function beiFilterWahl(wert: Filter) {
    setFilter(wert)
    if (wert === 'vorschlag') setVorschlagGefragt(true)
  }

  // Die Fussnote haengt an den GEZEIGTEN Zeilen, nicht an allen geladenen: Sie
  // erklaert eine Markierung, die man gerade sieht. Staende sie immer, erklaerte
  // sie meistens nichts und waere nach dem dritten Mal ueberlesen.
  //
  // BEOBACHTBAR IST DER UNTERSCHIED HEUTE NICHT, und das ist nachgesehen und
  // nicht angenommen: Eine negative Zeile ist immer auch unter Mindestbestand,
  // weil `mindestbestand` nie negativ werden kann —
  // 20260903010000_stammdaten.sql:126 traegt
  // `check (mindestbestand >= 0 and zielbestand >= 0)`. Damit laesst jeder der
  // drei Filter jede negative Zeile durch, und beide Lesarten fallen zusammen.
  // Die Bindung an `gezeigt` ist trotzdem die richtige: Sie bleibt richtig,
  // wenn ein vierter Filter dazukommt, der negative Zeilen ausblendet.
  //
  // DER VIERTE FILTER IST GEKOMMEN UND BLENDET NICHT AUS, SONDERN TAUSCHT DIE
  // TABELLE: Unter 'vorschlag' steht die Bestandstabelle gar nicht am
  // Bildschirm, und `gezeigt` sagt dann nichts mehr darueber, was jemand
  // sieht — es filtert ja nichts weg (siehe `passt`). Ohne die erste Bedingung
  // stuende die Fussnote zu einer Markierung unter einer Tabelle, die diese
  // Markierung nicht traegt.
  //
  // UNTER „Unter null“ STEHT SIE IMMER (Ergaenzung 3.14 zu F-35, K2 der
  // Nutzerrueckmeldung): Wer diesen Filter waehlt, will meist das Wort
  // verstehen, und ist gerade kein Getraenk unter null, stuende sonst nur der
  // Leersatz da. Unter „Alle“ und „Knapp“ bleibt die Regel oben: nur, wenn man
  // die Markierung gerade sieht.
  const zeigtNegative =
    filter === 'negativ' || (filter !== 'vorschlag' && gezeigt.some((zeile) => zeile.negativ))

  /**
   * Ruling R85. Ein zweiter Klick, waehrend schon nachgeladen wird, bleibt
   * folgenlos.
   *
   * SEIT RULING R127 (R128 zieht diesen Satz nach) IST DAS DER GURT UND NICHT
   * MEHR DIE SPERRE. Dass kein zweiter GLEICHZEITIGER Durchlauf hinausgeht,
   * sichert `useAsync.neuLaden` selbst zu — und zwar fuer JEDE Phase, waehrend
   * diese Wache nur `laedtNach` sieht, das allein in 'bereit' wahr ist.
   * useAsync verwirft den Aufruf dabei nicht, sondern merkt ihn vor und holt
   * ihn nach der Ankunft nach. Die Wache hier greift frueher. Die ANSAGE am
   * Bildschirm haengt dagegen an keiner von beiden: `aria-busy` am Knopf
   * steht direkt an `zustand.laedtNach` (siehe unten am Knopf). Wache und
   * Ansage lesen also denselben Wert — die Wache traegt die Marke nicht,
   * sie fiele ohne sie auch nicht weg.
   *
   * Die Wache steht HIER und nicht als `disabled` am Knopf (Ruling R46):
   * Sperrt der Browser den gerade geklickten Knopf, nimmt er ihm im selben Zug
   * den Fokus (Focus-Fixup) — und wer mit der Tastatur arbeitet, staende nach
   * jedem Neuladen wieder am Seitenanfang. Genau der Befund, wegen dessen
   * useAsync die Liste ueberhaupt stehen laesst (N9). Sichtbar ist der Zustand
   * trotzdem: ueber aria-busy am Knopf und den Satz darunter.
   */
  function beiNeuLaden() {
    // VOR der Wache: Laeuft gerade das Nachladen nach einem Bruch, sortiert
    // dessen Antwort mit. Sonst bliebe der Tipp ohne Folge.
    setSortieren(true)
    if (zustand.laedtNach) return
    zustand.neuLaden()
    // BEIDE QUELLEN, nicht nur die erste: Wer "Neu laden" drueckt, erwartet
    // einen frischen Bildschirm und nicht eine frische Haelfte — ein
    // Bestellvorschlag von vor zwanzig Minuten neben einem Bestand von jetzt
    // waere eine Zahl, die man abschreibt und die nicht mehr stimmt. Ohne
    // eigene Wache: Ein Durchlauf, der noch laeuft, bekommt keinen zweiten
    // hinterher, das sichert useAsync.neuLaden selbst zu (Ruling R127). Ist
    // der Filter noch nie umgeschaltet worden, laeuft dieser Durchlauf gegen
    // das leere Ergebnis und fragt die Datenbank nicht.
    vorschlag.neuLaden()
  }

  // Zeigt die Filterzeile schon (bereit, mindestens eine Zeile), steht der
  // Knopf dort rechtsbuendig neben "Bestellvorschlag" (Nutzerentscheidung
  // vom 19.09.2026) statt in der Kopfzeile — sonst bliebe er, wo er stand:
  // In der Phase 'fehler' gar nicht (dort steht "Erneut versuchen" im
  // Fehlerkasten, zwei Knoepfe fuer dieselbe Handlung nebeneinander laden
  // zum Raten ein), waehrend des ersten Ladens und im Leerzustand in der
  // Kopfzeile, weil dort keine Filterzeile steht, die ihn tragen koennte.
  const mitFilterzeile = zustand.phase === 'bereit' && alle.length > 0
  const neuLadenKnopf = zustand.phase !== 'fehler' && (
    // Symbolknopf wie „Kasse neu laden" (Kasse.tsx) — der Name bleibt
    // unveraendert im aria-label stehen, nur sichtbar wird er zum Zeichen
    // (Nutzerentscheidung vom 19.09.2026). `ml-auto` wirkt nur in der
    // Filterzeile (kein `justify-between` dort); in der Kopfzeile ist der
    // Knopf durch `justify-between` ohnehin schon am rechten Rand.
    <Knopf
      aria-label="Neu laden"
      // `|| undefined` statt schlicht laedtNach: Sonst stuende hier
      // dauerhaft aria-busy="false" — gueltig, aber Laerm im Baum der
      // Barrierefreiheit. Dieselbe Schreibweise wie an den
      // Bearbeiten-Knoepfen der Artikelmaske.
      aria-busy={zustand.laedtNach || undefined}
      onClick={beiNeuLaden}
      className="ml-auto shrink-0"
    >
      <Neuladensymbol />
    </Knopf>
  )

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold tracking-tight">Bestand</h2>
          {!mitFilterzeile && neuLadenKnopf}
        </div>
        <Seitenzweck kennung="bestand" />
      </div>

      {bruchMeldung !== null && (
        <div ref={bruchMeldungRef} className="scroll-mt-4">
          <Hinweis titel="Bruch eingetragen" hoeflich>
            <p>{bruchMeldung}</p>
          </Hinweis>
        </div>
      )}

      {bruchHinweis && (
        <Hinweis art="info" titel="Bruch eintragen">
          {/* Am Telefon steht der Knopf erst nach dem Aufklappen da. */}
          <p className="md:hidden">Auf das Getränk tippen, dann auf „Bruch eintragen“.</p>
          <p className="hidden md:block">Beim Getränk „Bruch eintragen“ tippen.</p>
        </Hinweis>
      )}

      {bruchZiel !== null && (
        <BruchDialog
          client={client}
          // Die LIVE-Zeile, nicht der Schnappschuss vom Oeffnen: „Gerade da“
          // soll stimmen, auch wenn am Tresen inzwischen verkauft wurde.
          zeile={alle.find((z) => z.artikelId === bruchZiel.artikelId) ?? bruchZiel}
          onFertig={beiBruchFertig}
          onAbbrechen={beiBruchAbbruch}
        />
      )}

      {zustand.phase === 'laedt' && <Warten text="Der Bestand wird geladen …" />}

      {/* RULING R85 — DIE RUECKMELDUNG BEIM NACHLADEN, ausgeschrieben hier,
          weil die vier Verwalterseiten denselben Satz mit anderem Wortlaut
          tragen und dorthin verweisen.

          Seit Ruling R61 baut ein Nachladevorgang die Liste nicht mehr ab.
          Ohne diesen Satz quittierte "Neu laden" den Klick also mit NICHTS:
          Bei langsamer Verbindung bliebe der Bildschirm sekundenlang
          unveraendert, der Knopf saehe kaputt aus, und der naechste Griff
          waere der zweite Klick. Eine Handlung ohne sichtbare Folge ist aus
          Nutzersicht stilles Scheitern.

          role="status" und NICHT "alert" (Ruling R37/R40): Angesagt wird der
          Satz erst in der naechsten Pause des Screenreaders. Es ist ja nichts
          schiefgegangen — ein alert unterbraeche nach jedem Neuladen und
          entwertete damit die Meldungen, auf die es ankommt. Er entsteht
          zusammen mit seinem Text, wie die Erfolgsmeldung der Zaehlmaske. */}
      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Der Bestand wird neu geladen …
        </p>
      )}

      {/* Der Verbindungshinweis (N-05) bei der Statuszeile darueber. Die
          Region steht immer da (R148 c), ein Satz nur, wenn Zahlen dastehen;
          `empty:-mt-6` nimmt das `gap-6` der Seite zurueck, solange sie leer
          ist. */}
      <Verbindungshinweis
        satz={bestandVerbindungSatz(stoerung, zustand.phase === 'bereit')}
        leerAusgleich="empty:-mt-6"
      />

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Der Bestand konnte nicht geladen werden"
          // Ein Fehlerkasten, dessen Satz etwas verlangt, bietet die Handlung
          // daneben an (Review 14).
          aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          {/* Der Satz des Datenmoduls unveraendert, kein eigener Wortlaut und
              kein zweites Einwickeln (Ruling R25). Und ausdruecklich KEINE
              leere Tabelle daneben: Eine Stoerung darf nicht aussehen wie
              "noch nichts angelegt". */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && alle.length === 0 && (
        <Hinweis
          // Ohne Punkt: Ein Titel traegt im Haus keinen (Ruling R26,
          // RequireAuth, NichtGefunden, RequireRolle — alle ohne). Der
          // vollstaendige Satz steht darunter.
          titel="Noch kein Getränk angelegt"
          aktionen={
            // Nur ab Verwalter. Eine Tresenkraft kaeme dort an RequireRolle
            // nicht vorbei — ein Verweis waere eine Einladung ins Leere.
            darfVerwalten ? (
              <Link
                to="/verwaltung/artikel"
                className="flex min-h-touch items-center rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
              >
                Zu den Getränken
              </Link>
            ) : undefined
          }
        >
          <p>
            {darfVerwalten
              ? 'Sobald das erste Getränk angelegt ist, steht hier sein Bestand.'
              : 'Sobald die Verwaltung Getränke angelegt hat, steht hier ihr Bestand.'}
          </p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && alle.length > 0 && (
        <>
          {/* aria-pressed statt einer blossen Farbe: Ein Screenreader liest
              sonst viermal denselben Knopf ohne Zustand vor. Das Wort
              wechselt dabei NICHT — wechselnder Name XOR aria-pressed, nie
              beides, sonst widersprechen sich Name und Zustand. Die Zahl
              dahinter (3.95) zaehlt die Zeilen und sagt nichts ueber ihn.
              Die Einkaufsliste traegt keine: Ihre Quelle ist erst nach dem
              Antippen geladen. */}
          {/* Der Neu-laden-Knopf steht MIT in der Gruppe (nicht rein
              semantisch getrennt): Nur so teilt er sich die Zeile mit
              "Bestellvorschlag" statt in eine eigene Zeile darunter zu
              rutschen — ein separater Nachbar-Container waere selbst ein
              Flex-Item und braeche als Ganzes um, sobald seine breiteste
              eigene Zeile keinen Platz mehr fuer den Knopf daneben liesse.
              Das eigene aria-label "Neu laden" haelt den Knopf trotzdem
              unterscheidbar von den Filtern darin. */}
          <div role="group" aria-label="Bestand filtern" className="flex flex-wrap items-center gap-2">
            {FILTER.map((eintrag) => (
              <Knopf
                key={eintrag.wert}
                betonung={filter === eintrag.wert ? 'haupt' : 'zweit'}
                aria-pressed={filter === eintrag.wert}
                onClick={() => beiFilterWahl(eintrag.wert)}
              >
                {eintrag.wert === 'vorschlag' ? (
                  eintrag.text
                ) : (
                  <span>
                    {eintrag.text}{' '}
                    <span className="font-normal">{alle.filter((zeile) => passt(zeile, eintrag.wert)).length}</span>
                  </span>
                )}
              </Knopf>
            ))}
            {neuLadenKnopf}
          </div>

          {leerSatzSteht && <p className="text-text-schwach">{LEERER_FILTER[filter]}</p>}

          {filter === 'vorschlag' && (
            <>
              {/* DIE ZWEI WARTELAGEN GETRENNT — und die Grenze zwischen ihnen
                  ist NICHT die Phase, sondern ob schon eine Tabelle dasteht.

                  Die Hausregel (Ruling R61/R85, ausgeschrieben unten am
                  Nachladesatz des Bestands) handelt von etwas, das STEHT und
                  ersetzt wird. Bei der ersten Quelle faellt das mit der Phase
                  zusammen: 'laedt' heisst dort "nichts steht". Hier nicht —
                  beim ersten Umschalten bleibt die Phase auf 'bereit' und nur
                  `laedtNach` wird wahr (useAsync.ts:226, siehe der Absatz an
                  `leerSatzSteht`). An die Phase gehaengt, laese man
                  beim ALLERERSTEN Abruf "wird neu geladen" — ueber
                  etwas, das nie geladen war. Deshalb `vorschlagZeilen.length`:
                  Sie sagt genau, ob etwas dasteht.

                  Lueckenlos und ohne Ueberschneidung: `laedtNach` ohne Zeile
                  → <Warten> traegt die leere Flaeche; `laedtNach` mit Zeilen
                  → der hoefliche Satz, waehrend die Tabelle unter aria-busy
                  stehen bleibt; ohne `laedtNach` und ohne Zeile → der
                  Leersatz. Der 'laedt'-Arm bleibt lebendig: Er ist der Weg
                  nach "Erneut versuchen" aus einem Fehler heraus.

                  Die Live-Region ist der Kern: Ohne sie hoert, wer
                  "Neu laden" bei stehender Vorschlagstabelle drueckt, nur
                  die Ansage zur BESTANDStabelle — zu einer Tabelle, die er
                  gerade gar nicht ansieht. role="status" und nicht "alert"
                  (Ruling R37/R40): Es ist ja nichts schiefgegangen. */}
              {(vorschlag.phase === 'laedt' ||
                (vorschlag.laedtNach && vorschlagZeilen.length === 0)) && (
                <Warten text="Die Einkaufsliste wird geladen …" />
              )}

              {vorschlag.laedtNach && vorschlagZeilen.length > 0 && (
                <p role="status" className="text-text-schwach">
                  Die Einkaufsliste wird neu geladen …
                </p>
              )}

              {vorschlag.phase === 'fehler' && (
                <Hinweis
                  art="fehler"
                  // Ohne Punkt (Ruling R26), wie der Kasten der ersten Quelle.
                  titel="Die Einkaufsliste konnte nicht geladen werden"
                  // Die Handlung steht neben dem Satz, der sie verlangt
                  // (Review 14). Sie erneuert NUR die Sicht; "Neu laden" in der
                  // Kopfzeile bleibt daneben stehen, weil es beide Quellen
                  // anstoesst und der Bestand ja gerade nicht gestoert ist.
                  aktionen={<Knopf symbol="erneut" onClick={vorschlag.neuLaden}>Erneut versuchen</Knopf>}
                >
                  {/* Der Satz des Datenmoduls unveraendert, kein eigener
                      Wortlaut und kein zweites Einwickeln (Ruling R25). Und
                      ausdruecklich KEIN Leersatz daneben: Eine Stoerung darf
                      nicht aussehen wie "es ist nichts nachzubestellen". */}
                  <p>{vorschlag.fehler.message}</p>
                </Hinweis>
              )}

              {vorschlagZeilen.length > 0 && (
                <table
                  // Ruling R85, wie an der Bestandstabelle: Beim Nachladen
                  // steht die Tabelle weiter da und ist als beschaeftigt
                  // gemeldet. `|| undefined`, siehe der Knopf oben.
                  aria-busy={vorschlag.laedtNach || undefined}
                  role="table"
                  className="kartenliste kompaktliste w-full border-collapse text-left"
                >
                  <thead>
                    <tr role="row" className="border-b border-rand">
                      <th scope="col" role="columnheader" className="py-2">
                        Getränk
                      </th>
                      <th scope="col" role="columnheader" className="zahl py-2">
                        Bestand
                      </th>
                      {/* Weiches Trennzeichen wie am gleichnamigen Kopf der
                          Bestandstabelle, und aus demselben gemessenen Grund. */}
                      <th scope="col" role="columnheader" className="zahl py-2">
                        {'Nachbe\u00ADstellen ab (Stück)'}
                      </th>
                      <th scope="col" role="columnheader" className="zahl py-2">
                        Auffüllen auf (Stück)
                      </th>
                      {/* Die Gebindegroesse steht MIT in der Tabelle, obwohl
                          F-24 nur die Bestellmenge verlangt: "4" allein ist am
                          Telefon keine Bestellung — vier Kisten zu 24 ist eine.
                          Sie erklaert ausserdem die Rundung, die Postgres
                          gerechnet hat. */}
                      <th scope="col" role="columnheader" className="zahl py-2">
                        Flaschen je Kasten oder Karton
                      </th>
                      <th scope="col" role="columnheader" className="zahl py-2">
                        Kaufen (Kästen oder Kartons)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {vorschlagZeilen.map((zeile) => (
                      <tr role="row" key={zeile.artikelId} className="border-b border-rand">
                        {/* Je Zelle ein data-label: Unter 48rem blendet
                            src/index.css die Tabellenkoepfe aus und zieht die
                            Beschriftung der Karte aus diesem Attribut. Eine
                            Spalte ohne data-label steht am Telefon ohne ihren
                            Namen da. */}
                        <td role="cell" data-label="Getränk" className="py-2">
                          <Getraenkename bezeichnung={zeile.bezeichnung} groesse={zeile.groesse} />
                        </td>
                        <td role="cell" data-label="Bestand" className="zahl unter benannt py-2">
                          {zeile.bestand} Stück
                        </td>
                        <td role="cell" data-label="Nachbestellen ab (Stück)" className="zahl unter benannt py-2">
                          {zeile.mindestbestand}
                        </td>
                        <td role="cell" data-label="Auffüllen auf (Stück)" className="zahl unter benannt py-2">
                          {zeile.zielbestand}
                        </td>
                        {/* Spez 3.78: Bei einem eingeschenkten Getraenk
                            wechseln die Kartenbeschriftungen der beiden
                            letzten Zellen mit dem Inhalt. Unter 48rem ist der
                            Spaltenkopf ausgeblendet, und dort stuende sonst
                            „Flaschen je Kasten oder Karton“ vor „16 Gläser je
                            Flasche“ und „Kaufen (Kästen oder Kartons)“ vor
                            „2 Flaschen“. Am breiten Bildschirm bleiben die
                            Koepfe fuer alle Zeilen gleich. Beschriftung und
                            Inhalt haengen an derselben Bedingung
                            (glaeserJeFlasche > 1), damit sie nicht
                            auseinanderlaufen. */}
                        <td
                          role="cell"
                          data-label={zeile.glaeserJeFlasche > 1 ? 'Gläser je Flasche' : 'Flaschen je Kasten oder Karton'}
                          // „16 Gläser je Flasche“ nennt seine Beschriftung selbst.
                          className={`zahl unter py-2 ${zeile.glaeserJeFlasche > 1 ? '' : 'benannt'}`}
                        >
                          {/* Ein eingeschenktes Getraenk hat keinen Kasten
                              (gebindeGroesse ist dort 1, Bedingung
                              artikel_eingeschenkt_ohne_kasten). Die Zelle sagt
                              stattdessen, wie viele Glaeser eine Flasche gibt;
                              das erklaert die Rundung auf Flaschen daneben.
                              Ein einziger Textlauf, siehe einkaufseinheit. */}
                          {zeile.glaeserJeFlasche > 1 ? `${zeile.glaeserJeFlasche} Gläser je Flasche` : zeile.gebindeGroesse}
                        </td>
                        <td
                          role="cell"
                          data-label={zeile.glaeserJeFlasche > 1 ? 'Kaufen (Flaschen)' : 'Kaufen (Kästen oder Kartons)'}
                          // Am Telefon oben rechts und gross genug fuer den Laden
                          // (Spez 3.99): „Kaufen: 4“, darunter klein die Einheit.
                          data-kurz={zeile.bestellmengeGebinde === null ? undefined : 'Kaufen'}
                          data-einheit={
                            zeile.bestellmengeGebinde === null || zeile.glaeserJeFlasche > 1
                              ? undefined
                              : zeile.bestellmengeGebinde === 1 ? 'Kasten oder Karton' : 'Kästen oder Kartons'
                          }
                          className="zahl wert py-2"
                        >
                          {/* `null` HEISST "NICHT BERECHENBAR" UND WIRD BEIM
                              NAMEN GENANNT. Eine 0 waere die bequeme Fuellung
                              und eine andere Aussage: Sie hiesse "nichts
                              bestellen", waehrend hier der Zielbestand fehlt
                              (`stammdatenGepflegt === false`, die Verengung
                              steht in src/einkauf/typen.ts). Geprueft wird am
                              Wert und nicht am Flag, damit der Uebersetzer die
                              Zahl im anderen Zweig als Zahl kennt — sonst
                              stuende dort still eine leere Zelle.
                              Kein Farbtoken: Es ist eine Auskunft ueber die
                              Stammdaten, keine Markierung am Tresen. */}
                          {zeile.bestellmengeGebinde === null ? (
                            <span className="text-sm text-text-schwach">Auffüllen auf fehlt</span>
                          ) : (
                            einkaufseinheit(zeile.bestellmengeGebinde, zeile.glaeserJeFlasche)
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}

          {/* Zugeklappt verraet am Telefon nur der Pfeil, dass sich die Zeile
              oeffnet, und nichts den Bruch. `-mb-4` rueckt den Satz an die
              Liste, zu der er gehoert. */}
          {filter !== 'vorschlag' && gezeigt.length > 0 && !bruchHinweis && (
            <p className="-mb-4 text-sm text-text-schwach md:hidden">Getränk antippen, um Bruch einzutragen.</p>
          )}

          {filter !== 'vorschlag' && gezeigt.length > 0 && (
            <table
              // Ruling R85: Waehrend nachgeladen wird, ist die Tabelle als
              // beschaeftigt gemeldet — sie steht ja weiter da, und ohne diese
              // Marke saehe eine Hilfstechnik nicht, dass ihr Inhalt gerade
              // ersetzt wird. `|| undefined`, siehe der Knopf oben.
              aria-busy={zustand.laedtNach || undefined}
              role="table"
              // `bestandsliste` macht unter 48rem aus der Karte die kompakte
              // Zeile (index.css, N-01 Ergaenzung 3.95).
              className="kartenliste bestandsliste w-full border-collapse text-left"
            >
              <thead>
                <tr role="row" className="border-b border-rand">
                  <th scope="col" role="columnheader" className="py-2">
                    Getränk
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    Gruppe
                  </th>
                  <th scope="col" role="columnheader" className="zahl py-2">
                    Bestand
                  </th>
                  {/* WEICHES TRENNZEICHEN (U+00AD) im laengsten Kopf: Es ist
                      unsichtbar, solange Platz ist, und erlaubt dem Browser am
                      Handy genau EINEN Umbruch — „Mindest-“ / „bestand“.
                      Gemessen: ohne es braucht die Tabelle 372 px bei 358 px
                      verfuegbarer Breite, mit ihm 356 px. `hyphens: auto` waere
                      die Alternative gewesen, trennt das Wort aber an jeder
                      moeglichen Stelle und macht vier Zeilen daraus. Der
                      Wortlaut bleibt unveraendert; ein Test zieht das Zeichen
                      vor dem Vergleich ab. */}
                  <th scope="col" role="columnheader" className="zahl py-2">
                    {'Nachbe\u00ADstellen ab (Stück)'}
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    Bruch
                  </th>
                </tr>
              </thead>
              <tbody>
                {gezeigt.map((zeile) => {
                  const marke = markierung(zeile)
                  const istOffen = offen.has(zeile.artikelId)
                  const kennung = `bestand-${zeile.artikelId}`
                  return (
                    <tr
                      role="row"
                      key={zeile.artikelId}
                      data-offen={istOffen}
                      className="border-b border-rand"
                    >
                      <td role="cell" data-label="Getränk" className="py-2">
                        <Getraenkename bezeichnung={zeile.bezeichnung} groesse={zeile.groesse} />
                        {/* Ruling R49: Ein stillgelegter Artikel steht sonst
                            unterschiedslos zwischen den anderen — man sieht
                            seinen Bestand, meldet ihn zur Nachbestellung und
                            wundert sich, warum er an der Kasse fehlt. KEIN
                            Filter: Ruling R2 bleibt, weil gerade die Restware
                            eines stillgelegten Artikels auffindbar sein muss.
                            Ein Wort und keine Farbe, aus demselben Grund wie
                            bei `marke` — und ohne eigenes Farbtoken, weil es
                            nichts zu tun gibt: Es ist eine Auskunft, keine
                            Aufforderung. */}
                        {!zeile.aktiv && (
                          <>
                            {' '}
                            <span className="text-sm text-text-schwach">inaktiv</span>
                          </>
                        )}
                        {/* Beigabe fuer das Telefon: Zahl, Schwelle und Wort
                            stehen daneben. Ohne Schwelle kein Balken, denn
                            leer saehe er aus wie „nichts mehr da“. */}
                        {zeile.mindestbestand > 0 && (
                          <span aria-hidden="true" className="balken md:hidden">
                            <span
                              className={`balken-stand ${marke === null ? 'bg-text-schwach' : 'bg-mindestbestand'}`}
                              style={{ width: balkenbreite(zeile.menge, zeile.mindestbestand) }}
                            />
                          </span>
                        )}
                        {/* Der eine Knopf der Zeile, unsichtbar ueber ihrem
                            Kopf (index.css, .aufklappen). In der ersten Zelle
                            und nicht in einer sechsten, die am Rechner leer
                            stuende. */}
                        <Aufklappknopf
                          offen={istOffen}
                          steuert={`${kennung}-gruppe ${kennung}-aktionen`}
                          symbol={<Pfeilsymbol offen={istOffen} />}
                          aria-label={`${artikelName(zeile.bezeichnung, zeile.groesse)}: Gruppe und Bruch`}
                          aria-describedby={`${kennung}-menge`}
                          className="aufklappen text-text-schwach md:hidden"
                          onClick={() => klappe(zeile.artikelId, !istOffen)}
                        />
                      </td>
                      <td role="cell" id={`${kennung}-gruppe`} data-label="Gruppe" className="py-2">
                        {zeile.kategorieName}
                      </td>
                      <td role="cell" id={`${kennung}-menge`} data-label="Bestand" className="zahl py-2 md:whitespace-nowrap">
                        <span className={`menge ${marke?.zahl ?? ''}`}>{mitMinus(zeile.menge)}</span> Stück
                        {marke !== null && (
                          <>
                            {' '}
                            {/* Eigene Zeile, sonst stehen die Zahlen nicht untereinander. */}
                            <span className={`marke block text-sm ${marke.klasse}`}>{marke.wort}</span>
                          </>
                        )}
                      </td>
                      <td role="cell" data-label="Nachbestellen ab (Stück)" className="zahl py-2">{zeile.mindestbestand}</td>
                      {/* data-label „Aktionen“ und nicht „Bruch“ (Spezifikation
                          3.7): Am Telefon stand sonst „Bruch“ als Beschriftung
                          vor dem Knopf „Bruch eintragen“, dasselbe Wort zweimal.
                          Der Wert bindet in index.css die volle Kartenbreite
                          und blendet die Beschriftung aus; der Spaltenkopf am
                          Rechner bleibt „Bruch“. */}
                      <td role="cell" id={`${kennung}-aktionen`} data-label="Aktionen" className="py-2">
                        {/* Fuer jede Rolle und auch bei inaktiven Getraenken:
                            Restware kann zerbrechen. Der Name nennt das
                            Getraenk, damit der Knopf in einer Liste von
                            gleichlautenden Knoepfen unterscheidbar bleibt; das
                            sichtbare Wort steht im Namen (Label-in-Name). */}
                        <Zeilenaktionen>
                          <Knopf
                            aria-label={`${artikelName(zeile.bezeichnung, zeile.groesse)}: Bruch eintragen`}
                            symbol="bruch"
                            onClick={() => {
                              setBruchMeldung(null)
                              setBruchHinweis(false)
                              setBruchZiel(zeile)
                              // Dreht jemand das Telefon bei offenem Dialog,
                              // muss der Knopf danach noch zu sehen sein: Der
                              // Dialog gibt ihm den Fokus zurueck.
                              klappe(zeile.artikelId, true)
                            }}
                          >
                            Bruch eintragen
                          </Knopf>
                        </Zeilenaktionen>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {zeigtNegative && (
            <p className="text-sm text-text-schwach">
              <span>{UNTER_NULL_DEFINITION}</span> <span>{FUSSNOTE}</span>
            </p>
          )}

          {filter !== 'vorschlag' && (
            <section aria-labelledby="bruchliste-titel" className="flex flex-col gap-3">
              <h3 id="bruchliste-titel" className="text-lg font-semibold">
                Eingetragener Bruch
              </h3>

              {bruchliste.phase === 'laedt' && <Warten text="Der eingetragene Bruch wird geladen …" />}

              {bruchliste.phase === 'fehler' && (
                <Hinweis
                  art="fehler"
                  titel="Der eingetragene Bruch ließ sich nicht laden."
                  aktionen={<Knopf symbol="erneut" onClick={bruchliste.neuLaden}>Erneut versuchen</Knopf>}
                >
                  <p>{bruchliste.fehler.message}</p>
                </Hinweis>
              )}

              {bruchliste.phase === 'bereit' && bruchliste.daten.length === 0 && (
                <p className="text-text-schwach">Noch kein Bruch eingetragen.</p>
              )}

              {bruchliste.phase === 'bereit' && bruchliste.daten.length > 0 && (
                <ul aria-busy={bruchliste.laedtNach || undefined} className="flex flex-col">
                  {bruchliste.daten.map((eintrag) => (
                    <li
                      key={eintrag.id}
                      className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-rand py-2"
                    >
                      <span className="text-text-schwach">{formatiereZeitpunkt(eintrag.eingetragenAm)}</span>
                      <span>{eintrag.artikelName}</span>
                      <span>{eintrag.stueck} Stück</span>
                      <span className="[overflow-wrap:anywhere]">{`\u201E${eintrag.grund}\u201C`}</span>
                      <span className="text-text-schwach">{eintrag.eingetragenVon}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}
