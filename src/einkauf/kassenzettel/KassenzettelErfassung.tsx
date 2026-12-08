import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { bereiteFuerKi, bereiteVor } from '../../lib/bildvorbereitung'
import type { Vorbereitet } from '../../lib/bildvorbereitung'
import { zuAppError } from '../../lib/errors'
import type { KiErgebnis } from '../../lib/kassenzettelki'
import { FEHLER_SATZ, starteLeser, TexterkennungsFehler } from '../../lib/texterkennung'
import type { Fehlerart, Fortschritt, Leser } from '../../lib/texterkennung'
import { formatiereTagMitWochentag, istKalendertag } from '../../lib/datetime'
import { useAsync } from '../../lib/useAsync'
import { istEingeschenkt, sichtbareEinheit } from '../einheit'
import { GetraenkNeuDialog } from './GetraenkNeuDialog'
import { GetraenkWahl } from './GetraenkWahl'
import { KassenzettelPruefen } from './KassenzettelPruefen'
import { Leseanimation } from './Leseanimation'
import { Leseueberdeckung } from './Leseueberdeckung'
import { kiZettelAlsGelesen } from './kiergebnis'
import { namensvorschlagFuer } from './lieferant'
import { LieferantNeuDialog } from './LieferantNeuDialog'
import { pruefeZettel, waehleLauf } from './proben'
import { leergutCent, merkAuftrag, pruefReducer, startZustand, uebernahmeZeilen } from './pruefen'
import type { PruefAktion } from './pruefen'
import type {
  GelesenerZettel,
  GetraenkNeuEingabe,
  KiStand,
  ZettelEinkauf,
  ZettelGetraenk,
  ZettelKategorie,
  ZettelLieferant,
  ZettelPosten,
  ZuordnungenAntwort,
} from './typen'
import { uebernimm } from './uebernahme'
import type { UebernahmeFormular, ZettelErgebnis } from './uebernahme'
import { leseZettelMitVorlagen } from './wahl'
import { einheitsvorgabe, einzelpreisCent, KASTEN_AB_CENT, vorschlagAusZetteltext } from './zuordnung'

/**
 * Die Werkzeuge des Ablaufs; Tests speisen Attrappen ein. `bereiteFuerKi`
 * ist freiwillig: Ohne steht die echte Funktion, und die Faelle ohne KI
 * brauchen sie nicht.
 */
type Werkzeug = { bereiteVor: typeof bereiteVor; starteLeser: typeof starteLeser; bereiteFuerKi?: typeof bereiteFuerKi }

const VORGABE: Required<Werkzeug> = { bereiteVor, starteLeser, bereiteFuerKi }

/**
 * Der Weg zum Lesen per KI (Spez 3.41), als Rueckruf der Seite: src/einkauf/
 * importiert data/ nie. Die Seite reicht ihn nur herein, wenn
 * kiVerfuegbar true lieferte; fehlt er, liest das Geraet selbst.
 */
export interface KiWeg {
  liesMitKi: (bild: Blob, signal: AbortSignal) => Promise<KiErgebnis>
  /**
   * Der Stand des Tages fuer die Zeile unter der Animation (Spez 3.46). Wirft
   * nie; null heisst: keine Zeile. `mitLaufendem`: Die gleich beginnende
   * Lesung zaehlt schon mit (die Datenbank rechnet sie ein, nicht der
   * Browser). Freiwillig, damit Faelle ohne Zaehlzeile ihn weglassen koennen;
   * die Seite reicht ihn immer herein.
   */
  ladeStand?: (mitLaufendem: boolean) => Promise<KiStand | null>
}

/** Warum nach dem Lesen per KI doch auf dem Geraet gelesen wird. */
type Rueckfall = 'limit' | 'andere'

const RUECKFALL_SATZ: Readonly<Record<Rueckfall, string>> = {
  limit: 'Das Limit für das Lesen per KI ist erreicht. Der Kassenzettel wird auf diesem Gerät gelesen.',
  andere: 'Der KI-Dienst hat nicht geantwortet. Der Kassenzettel wird auf diesem Gerät gelesen.',
}

/**
 * Was die Seite in „Einkauf erfassen“ gerade stehen hat; es bleibt dort.
 * `gerechnetesPfand` ist hier PFLICHT, obwohl uebernimm es freiwillig nimmt
 * (Spez 3.79): Ohne den Rueckruf verloere ein aus dem Getraenk gerechnetes
 * Pfand beim Zusammenfassen mit einer Zettelzeile still seinen Betrag, und
 * „bezahlt“ laege um genau diesen Betrag zu niedrig. Als Pflicht faellt ein
 * Umbau, der das Objekt neu zusammensetzt, schon beim Uebersetzen auf.
 */
interface Formular extends UebernahmeFormular {
  gerechnetesPfand: NonNullable<UebernahmeFormular['gerechnetesPfand']>
  lieferantId: string
  lieferdatum: string
}

/** Die Rueckrufe und Listen der Seite; src/einkauf/ importiert data/ nie. */
interface Seite {
  formular: Formular
  lieferanten: readonly ZettelLieferant[]
  getraenke: readonly ZettelGetraenk[]
  ladeZuordnungen: (lieferantId: string, texte: readonly string[]) => Promise<ZuordnungenAntwort>
  ladeEinkaeufe: (lieferantId: string, lieferdatum: string) => Promise<readonly ZettelEinkauf[]>
  ladeKategorien: () => Promise<readonly ZettelKategorie[]>
  speichereGetraenk: (e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>
  speichereLieferant: (name: string) => Promise<ZettelLieferant>
  onUebernehmen: (e: ZettelErgebnis) => void
  onVerwerfen: () => void
}

type Phase =
  | { schritt: 'ki' }
  | { schritt: 'vorbereiten' }
  | Fortschritt
  | { schritt: 'fehler'; art: Fehlerart }
  | { schritt: 'leer' }
  | { schritt: 'mehrereBons' }
  | { schritt: 'pruefen'; zettel: GelesenerZettel }

/** Die Phasen, in denen der Ablauf noch laeuft; danach aendert ihn nichts mehr. */
function laeuft(phase: Phase): boolean {
  return phase.schritt === 'ki' || phase.schritt === 'vorbereiten' || phase.schritt === 'laden' || phase.schritt === 'lesen'
}

const KEINE_KORREKTUR: ReadonlySet<number> = new Set()

/**
 * Der Ablauf hinter „Scannen“ und „Foto“ (Spez 3.17, 3.71 und 3.73, F-74): Foto
 * vorbereiten, Texterkennung laden, lesen, bei nicht aufgehender Summe ein
 * zweites Mal lesen, dann „Kassenzettel prüfen“. Die Seite ersetzt ihr
 * Formular durch diese Komponente und haelt den Formularzustand selbst;
 * Verwerfen und jeder Fehler lassen ihn also unberuehrt.
 *
 * MIT KI (Spez 3.41, Prop `ki`): Zuerst geht das ganze Foto, verkleinert und
 * ohne Metadaten (bereiteFuerKi), an den KI-Dienst. Ob, entscheidet der
 * Schnappschuss von `ki` beim Einhaengen, damit der Satz unter dem Knopf zur
 * Wahl passt. Scheitert das, auf jedem Weg ausser dem Abbruch, liest das
 * Geraet selbst, mit einer Zeile ueber dem Fortschritt und console.warn mit
 * dem Grund (nie mit dem Bild). Mehrere Bons im Bild enden ohne Rueckfall im
 * Hinweis, ein Foto mit einem Bon zu machen. Gebucht wird nie von selbst:
 * Auch das Ergebnis der KI geht in die Pruefung.
 *
 * OHNE KI WIRD DAS FOTO NUR GELESEN: Es geht an kein Netz und in keinen
 * Speicher, und `finally` gibt das vorbereitete Bild frei, auf jedem Weg.
 *
 * KEIN SPINNER OHNE ENDE: Jeder Weg aus den Werkzeugen endet in einem
 * TexterkennungsFehler mit Satz (texterkennung.ts, Review Focus 1); ein
 * fremder Fehler zeigt den Satz zum Lesen und geht in die Konsole. Nur der
 * Abbruch zeigt nichts, denn er kommt von „Abbrechen“ oder vom Aushaengen.
 *
 * DER ABLAUF LAEUFT EINMAL JE FOTO, im Effekt beim Einhaengen, mit eigenem
 * AbortController. Der Aufraeumteil bricht ab; nach JEDEM await prueft der
 * Ablauf den Abbruch und setzt danach keinen Zustand mehr. Unter StrictMode
 * (src/main.tsx) laeuft der erste Durchlauf deshalb still aus: Er bereitet
 * das Foto vor, sieht den Abbruch und gibt es wieder frei (Ruling 7).
 */
export function KassenzettelErfassung({
  datei,
  werkzeug,
  ki,
  ...seite
}: Seite & { datei: File; werkzeug?: Werkzeug; ki?: KiWeg }) {
  // Foto, Werkzeuge und der Weg per KI einmal beim Einhaengen festgehalten:
  // Die Seite schreibt `werkzeug` und `ki` inline, und eine neue Identitaet je
  // Rendern startete den Ablauf sonst neu. Ein neues Foto bekommt von der
  // Seite einen neuen `key` (Task 18).
  const [start] = useState<Start>(() => ({
    datei,
    wz: {
      bereiteVor: werkzeug?.bereiteVor ?? VORGABE.bereiteVor,
      starteLeser: werkzeug?.starteLeser ?? VORGABE.starteLeser,
      bereiteFuerKi: werkzeug?.bereiteFuerKi ?? VORGABE.bereiteFuerKi,
    },
    ki,
  }))
  const [phase, setPhase] = useState<Phase>(() => ({ schritt: ki === undefined ? 'vorbereiten' : 'ki' }))
  // Die Zeile ueber dem Fortschritt nach einem Rueckfall; ausserhalb der
  // Phase, weil jeder Fortschritt der Texterkennung die Phase ersetzt.
  const [rueckfall, setRueckfall] = useState<Rueckfall | null>(null)
  // Die Zeile unter der Animation beim Lesen per KI (Spez 3.46); null: keine.
  const [stand, setStand] = useState<KiStand | null>(null)
  // Fuer „Abbrechen“; geschrieben im Effekt, gelesen nur im Klick.
  const ablaufRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const ablauf = new AbortController()
    ablaufRef.current = ablauf
    // Ein spaeter Fortschritt ersetzt nie ein Ergebnis: Ist die Phase einmal
    // Fehler, leer oder Pruefung, bleibt sie es.
    const setze = (naechste: Phase) => setPhase((vorher) => (laeuft(vorher) ? naechste : vorher))
    const melde = (grund: Rueckfall) => {
      if (!ablauf.signal.aborted) setRueckfall(grund)
    }
    const zeigeStand = (neu: KiStand | null) => {
      if (!ablauf.signal.aborted) setStand(neu)
    }
    void lies(start, ablauf.signal, setze, melde, zeigeStand)
    return () => ablauf.abort()
  }, [start])

  const { onVerwerfen } = seite

  function abbrechen() {
    ablaufRef.current?.abort()
    onVerwerfen()
  }

  const zurueck = (
    <Knopf type="button" symbol="zurueck" onClick={onVerwerfen}>
      Zurück zum Einkauf
    </Knopf>
  )

  switch (phase.schritt) {
    case 'pruefen':
      return <Pruefung zettel={phase.zettel} {...seite} />

    case 'fehler':
      return (
        <Hinweis art="fehler" titel="Der Kassenzettel wurde nicht gelesen" aktionen={zurueck}>
          <p>{FEHLER_SATZ[phase.art]}</p>
          <p>Der Einkauf lässt sich weiter von Hand erfassen.</p>
        </Hinweis>
      )

    case 'mehrereBons':
      // Kein Rueckfall: Das Geraet laese genauso beide Bons durcheinander.
      return (
        <Hinweis art="warnung" hoeflich titel="Mehrere Kassenzettel" aktionen={zurueck}>
          <p>Auf dem Foto sind mehrere Kassenzettel. Bitte nur einen fotografieren.</p>
        </Hinweis>
      )

    case 'leer':
      // Mit Ausgang (Ruling 5): Ein Leerzustand ohne Weg zurueck liesse nur
      // die Navigation, und die ist waehrend des Lesens gesperrt (Task 18).
      return (
        <Hinweis art="warnung" hoeflich titel="Keine Zeilen gefunden" aktionen={zurueck}>
          <p>
            Auf dem Foto wurden keine Zeilen mit Beträgen gefunden. Bitte den Kassenzettel flach, hell und formatfüllend neu
            fotografieren.
          </p>
        </Hinweis>
      )

    default:
      // Die ganze Flaeche, solange gelesen wird (Spez 3.46), ueber alle vier
      // Phasen dasselbe Element: Ein Phasenwechsel oeffnet nichts neu.
      return (
        <Leseueberdeckung onAbbrechen={abbrechen}>
          {rueckfall !== null && <p role="status">{RUECKFALL_SATZ[rueckfall]}</p>}
          {/* Nur in diesem Zweig, also nur solange gelesen wird (Spez 3.42). */}
          <Leseanimation />
          {/* aria-busy wie in <Warten>, ohne Live-Region: Der Fortschritt
              aendert sich in kleinen Schritten, und jede Ansage unterbraeche. */}
          <div aria-busy="true" className="flex flex-col gap-1 text-text-schwach">
            <Fortschrittssatz phase={phase} />
          </div>
          {stand !== null && <Tagesstand stand={stand} />}
          <Knopf type="button" symbol="abbrechen" onClick={abbrechen}>
            Abbrechen
          </Knopf>
        </Leseueberdeckung>
      )
  }
}

/**
 * Wie viele Lesungen per KI heute schon waren und wie viele noch gehen
 * (Spez 3.46). „Lesungen“, nicht „gelesene Kassenzettel“: Es zaehlt jeder
 * Aufruf, auch ein gescheiterter (Zaehlregel von kassenzettel_ki_beginnen),
 * und nach einem Rueckfall stuende „gelesen“ neben „hat nicht geantwortet“.
 * Alle Zahlen und der Tag kommen aus der Datenbank; der laufende Kassenzettel
 * zaehlt mit, solange er noch frei ist. Nur beim Lesen per KI: Auf dem
 * Geraet gibt es kein Limit.
 */
function Tagesstand({ stand }: { stand: KiStand }) {
  const lesungen = stand.gelesen === 1 ? '1 Lesung' : `${String(stand.gelesen)} Lesungen`
  return (
    <p className="text-sm text-text-schwach">
      {`Heute, ${formatiereTagMitWochentag(stand.tag)}: ${lesungen} per KI, `}
      {stand.verbleibend === 0 ? 'keine mehr möglich.' : `noch ${String(stand.verbleibend)} möglich.`}
    </p>
  )
}

function Fortschrittssatz({ phase }: { phase: Phase }) {
  switch (phase.schritt) {
    case 'ki':
      // Ohne Prozent: Der Dienst meldet keinen Fortschritt.
      return <p>Der Kassenzettel wird gelesen …</p>
    case 'laden':
      return (
        <>
          <p>Die Texterkennung wird geladen. Beim ersten Mal sind das etwa 3 MB.</p>
          <p>{`${String(phase.prozent)} %`}</p>
        </>
      )
    case 'lesen':
      return (
        <p>
          {phase.lauf === 1
            ? `Der Kassenzettel wird gelesen … ${String(phase.prozent)} %`
            : `Die Summe geht nicht auf. Der Kassenzettel wird ein zweites Mal gelesen … ${String(phase.prozent)} %`}
        </p>
      )
    default:
      return <p>Das Foto wird vorbereitet …</p>
  }
}

/** Was der Ablauf beim Einhaengen festhaelt. */
interface Start {
  datei: File
  wz: Required<Werkzeug>
  ki: KiWeg | undefined
}

/** Erst per KI, wenn der Weg offen ist; danach, oder ohne ihn, auf dem Geraet. */
async function lies(
  start: Start,
  signal: AbortSignal,
  setze: (phase: Phase) => void,
  melde: (grund: Rueckfall) => void,
  zeigeStand: (stand: KiStand | null) => void,
): Promise<void> {
  if (start.ki !== undefined) {
    const aufDemGeraet = await leseMitKi(start.datei, start.wz, start.ki, signal, setze, melde, zeigeStand)
    if (!aufDemGeraet || signal.aborted) return
    setze({ schritt: 'vorbereiten' })
  }
  await leseKassenzettel(start.datei, start.wz, signal, setze)
}

/**
 * Das Lesen per KI. true heisst: auf dem Geraet weiterlesen (Rueckfall);
 * false: fertig, mit Ergebnis, Hinweis oder Abbruch.
 *
 * NACH JEDEM await DER ABBRUCH, VOR ALLEM ZWISCHEN BILD UND AUFRUF: Unter
 * StrictMode laeuft der erste Durchlauf still aus. Riefe er den Dienst
 * trotzdem, zaehlte jede Lesung doppelt gegen das Limit.
 *
 * Scheitert schon die Vorbereitung des Bildes, wurde der Dienst nie gefragt:
 * Rueckfall ohne Zeile (sie saehe aus, als haette er nicht geantwortet), der
 * Grund in der Konsole. Das Geraet bereitet das Foto selbst noch einmal vor
 * und zeigt, wenn es auch dort scheitert, den Satz zum Foto.
 */
async function leseMitKi(
  datei: File,
  wz: Required<Werkzeug>,
  ki: KiWeg,
  signal: AbortSignal,
  setze: (phase: Phase) => void,
  melde: (grund: Rueckfall) => void,
  zeigeStand: (stand: KiStand | null) => void,
): Promise<boolean> {
  setze({ schritt: 'ki' })
  // Der Stand des Tages (Spez 3.46) laeuft neben der Bildvorbereitung und ist
  // da, BEVOR der Dienst gefragt wird: Erst dort reserviert
  // kassenzettel_ki_beginnen. Gefragt wird mit dem Laufenden (Entscheidung
  // des Projektinhabers: der Kassenzettel, der gerade gelesen wird, zaehlt
  // mit); die Datenbank zaehlt ihn ein, wenn noch eine Lesung frei ist. So
  // stimmt die Zahl immer, statt je nach Laufzeit mal mit und mal ohne der
  // Reservierung. ladeStand wirft nie.
  //
  // MIT FRIST: Die Zeile ist Anzeige, keine Vorbedingung. Haengt die Abfrage
  // (Funkloch ohne Verbindungsabbruch), ginge der Dienst sonst nie hinaus,
  // und auch seine eigene Frist samt Rueckfall auf das Geraet griffe nie.
  // Nach STAND_FRIST_MS geht es ohne Zeile weiter (Gegenpruefung 3.46).
  const standVorher = mitFrist(ki.ladeStand?.(true) ?? Promise.resolve(null), STAND_FRIST_MS)
  let bild: Blob
  try {
    bild = await wz.bereiteFuerKi(datei)
  } catch (fehler) {
    if (signal.aborted) return false
    console.warn('Das Foto ließ sich für das Lesen per KI nicht vorbereiten; es wird auf dem Gerät gelesen.', fehler)
    // Der Dienst wurde nie gefragt, die mitgezaehlte Lesung findet also nicht
    // statt: Der Stand wird ohne sie neu geholt, ohne auf ihn zu warten; das
    // Geraet liest sofort weiter unter der Ueberdeckung.
    frischeStand(ki, zeigeStand)
    return true
  }
  if (signal.aborted) return false
  const stand = await standVorher
  if (signal.aborted) return false
  zeigeStand(stand)

  try {
    const ergebnis = await ki.liesMitKi(bild, signal)
    if (signal.aborted) return false
    if ('fehler' in ergebnis) {
      console.warn('Das Lesen per KI ist gescheitert; es wird auf dem Gerät gelesen.', ergebnis.fehler)
      melde(ergebnis.fehler === 'limit' ? 'limit' : 'andere')
      frischeStand(ki, zeigeStand)
      return true
    }
    if (ergebnis.zettel.bonsImBild > 1) {
      setze({ schritt: 'mehrereBons' })
      return false
    }
    const zettel = kiZettelAlsGelesen(ergebnis.zettel)
    if (zettel.posten.length === 0) {
      console.warn('Das Lesen per KI ergab keine Posten; es wird auf dem Gerät gelesen.', 'ohne_posten')
      melde('andere')
      frischeStand(ki, zeigeStand)
      return true
    }
    setze({ schritt: 'pruefen', zettel })
    return false
  } catch (fehler) {
    // liesMitKi wirft nur beim Abbruch; ein anderer Wurf ist ein Fehler wie jeder.
    if (signal.aborted) return false
    console.warn('Das Lesen per KI ist gescheitert; es wird auf dem Gerät gelesen.', fehler)
    melde('andere')
    frischeStand(ki, zeigeStand)
    return true
  }
}

/**
 * Wie lange das Lesen per KI hoechstens auf den Stand des Tages wartet
 * (Spez 3.46). Eine Abfrage der Datenbank braucht im Normalfall unter einer
 * Sekunde; danach geht der Kassenzettel ohne Zeile an den Dienst.
 */
export const STAND_FRIST_MS = 5_000

/** `versprechen`, oder null, wenn es nach `ms` noch nicht da ist. Wirft nur, wenn `versprechen` wirft. */
function mitFrist<T>(versprechen: Promise<T>, ms: number): Promise<T | null> {
  let zeitgeber: ReturnType<typeof setTimeout> | undefined
  const frist = new Promise<null>((aufloesen) => {
    zeitgeber = setTimeout(() => {
      console.warn('Der Stand des Tages für das Lesen per KI kam nicht rechtzeitig; die Zeile fehlt.')
      aufloesen(null)
    }, ms)
  })
  return Promise.race([versprechen, frist]).finally(() => clearTimeout(zeitgeber))
}

/**
 * Der Stand OHNE den Laufenden, neu geholt, ohne auf ihn zu warten; das
 * Geraet liest schon. Zwei Anlaesse: Nach einem Rueckfall steht die
 * Reservierung des gescheiterten Aufrufs schon als Zeile da (Zaehlregel von
 * kassenzettel_ki_beginnen), und nach einem gescheiterten Bild findet die
 * mitgezaehlte Lesung gar nicht statt. Auch wenn beginnen ablehnt, etwa weil
 * ein zweites Geraet die letzte Lesung genommen hat, stimmt die Zahl danach
 * wieder. zeigeStand setzt nach dem Abbruch nichts mehr.
 */
function frischeStand(ki: KiWeg, zeigeStand: (stand: KiStand | null) => void): void {
  if (ki.ladeStand === undefined) return
  void ki.ladeStand(false).then(zeigeStand)
}

/**
 * Erst das Foto, dann die Texterkennung: Ein unlesbares Foto kostet keinen
 * Download von 3 MB. Ein zweiter Lauf nur, wenn die Summenprobe des ersten
 * nicht aufgeht; welcher gilt, entscheidet geltenderLauf. Jeder Lauf liest
 * mit leseZettelMitVorlagen: Erkennt der Text ein Geschaeft mit Vorlage, waehlt
 * waehleErgebnis (wahl.ts) zwischen Vorlage und allgemeiner Lesefunktion.
 *
 * Nach einem Fehler in `lies` ist der Leser tot (texterkennung.ts,
 * Entscheidung 11): Scheitert der ERSTE Lauf, folgt kein zweiter, sondern der
 * Fehler. Scheitert der ZWEITE (bild(2) oder lies(…, 2), auch ein fremder
 * Fehler), gilt der erste, wie er gelesen ist (Ruling 19): Er steht bereit,
 * und die Pruefung zeigt seine Abweichung von der Summe ohnehin. Das ist kein
 * stiller Rueckfall, die Ursache geht mit console.warn in die Konsole. Ein
 * Abbruch faellt nie auf den ersten Lauf zurueck.
 */
async function leseKassenzettel(
  datei: File,
  wz: Required<Werkzeug>,
  signal: AbortSignal,
  setze: (phase: Phase) => void,
): Promise<void> {
  let vorbereitet: Vorbereitet | null = null
  let leser: Leser | null = null
  try {
    vorbereitet = await wz.bereiteVor(datei)
    if (signal.aborted) return
    setze({ schritt: 'laden', prozent: 0 })
    leser = await wz.starteLeser({
      signal,
      fortschritt: (f) => {
        if (!signal.aborted) setze(f)
      },
    })
    if (signal.aborted) return

    setze({ schritt: 'lesen', lauf: 1, prozent: 0 })
    const bild1 = await vorbereitet.bild(1)
    if (signal.aborted) return
    const text1 = await leser.lies(bild1, 1)
    if (signal.aborted) return
    const erster = leseZettelMitVorlagen(text1)

    let zettel = erster
    if (!pruefeZettel(erster, KEINE_KORREKTUR).stimmt) {
      // VOR bild(2) (Ruling 8): Das groessere Bild rechnet selbst eine Weile.
      setze({ schritt: 'lesen', lauf: 2, prozent: 0 })
      let text2: string | null = null
      try {
        const bild2 = await vorbereitet.bild(2)
        if (signal.aborted) return
        text2 = await leser.lies(bild2, 2)
      } catch (fehler) {
        if (signal.aborted) return
        console.warn('Der zweite Lauf ist gescheitert; es gilt der erste.', fehler)
      }
      if (signal.aborted) return
      if (text2 !== null) zettel = geltenderLauf(erster, leseZettelMitVorlagen(text2))
    }

    setze(zettel.posten.length === 0 ? { schritt: 'leer' } : { schritt: 'pruefen', zettel })
  } catch (fehler) {
    // Der Abbruch zeigt nichts und ruft auch onVerwerfen nicht: Das tut nur
    // der Klick, und beim Aushaengen ist niemand mehr da (Ruling 7).
    if (signal.aborted) return
    if (fehler instanceof TexterkennungsFehler) {
      setze({ schritt: 'fehler', art: fehler.art })
    } else {
      console.warn('Der Kassenzettel ließ sich nicht lesen.', fehler)
      setze({ schritt: 'fehler', art: 'lesen' })
    }
  } finally {
    // beende ist idempotent und lehnt nie ab (texterkennung.ts); die Wache
    // bleibt, damit ein Fehler dort nicht still verschwindet.
    if (leser !== null) {
      void leser.beende().catch((fehler: unknown) => {
        console.warn('Die Texterkennung ließ sich nicht beenden.', fehler)
      })
    }
    vorbereitet?.freigeben()
  }
}

/**
 * Welcher Lauf gilt. Hat der erste keinen Posten, der zweite aber welche,
 * gilt der zweite, auch wenn seine Probe nicht stimmt (Ruling 20): Sonst
 * stuende „Keine Zeilen gefunden“ da, obwohl Zeilen gelesen sind. Sonst
 * waehleLauf (proben.ts).
 */
function geltenderLauf(erster: GelesenerZettel, zweiter: GelesenerZettel): GelesenerZettel {
  if (erster.posten.length === 0 && zweiter.posten.length > 0) return zweiter
  return waehleLauf(erster, zweiter)
}

/** Die Liste der Seite plus das hier Angelegte; die Seite gewinnt bei gleicher Kennung. */
function vereinige<T extends { id: string }>(seite: readonly T[], neu: readonly T[]): readonly T[] {
  const fehlend = neu.filter((eintrag) => !seite.some((s) => s.id === eintrag.id))
  return fehlend.length === 0 ? seite : [...seite, ...fehlend]
}

function getraenkVon(getraenke: readonly ZettelGetraenk[], artikelId: string): ZettelGetraenk {
  const getraenk = getraenke.find((g) => g.id === artikelId)
  // Die Wahl bietet nur Getraenke aus dieser Liste an; sonst Programmierfehler.
  if (getraenk === undefined) throw new Error(`getraenk fehlt: ${artikelId}`)
  return getraenk
}

/**
 * „Kassenzettel prüfen“ mit Zustand, Zuordnungen und Dialogen. Eingehaengt
 * erst mit dem gelesenen Zettel, damit startZustand ihn und das Formular von
 * diesem Augenblick sieht.
 */
function Pruefung({
  zettel,
  formular,
  lieferanten,
  getraenke,
  ladeZuordnungen,
  ladeEinkaeufe,
  ladeKategorien,
  speichereGetraenk,
  speichereLieferant,
  onUebernehmen,
  onVerwerfen,
}: Seite & { zettel: GelesenerZettel }) {
  const [zustand, verteile] = useReducer(pruefReducer, null, () =>
    startZustand(zettel, { lieferantId: formular.lieferantId, lieferdatum: formular.lieferdatum }, lieferanten))

  // Hier Angelegtes zaehlt sofort (Ruling 14, 18), auch wenn die Liste der
  // Seite erst einen Stapel spaeter nachkommt: uebernimm und
  // KassenzettelPruefen werfen sonst beim Rendern „kastengroesse fehlt“ bzw.
  // „getraenk fehlt“, und die Seite stuende hinter der Fehlergrenze.
  const [neueGetraenke, setNeueGetraenke] = useState<readonly ZettelGetraenk[]>([])
  const [neueLieferanten, setNeueLieferanten] = useState<readonly ZettelLieferant[]>([])
  const alleGetraenke = useMemo(() => vereinige(getraenke, neueGetraenke), [getraenke, neueGetraenke])
  const alleLieferanten = useMemo(() => vereinige(lieferanten, neueLieferanten), [lieferanten, neueLieferanten])
  const kastengroessen = useMemo(() => new Map(alleGetraenke.map((g) => [g.id, g.gebindeGroesse])), [alleGetraenke])

  // Der Ladefehler der Zuordnungen mit dem Lieferanten, fuer den er kam. Er
  // gilt je Lieferant und faellt beim Wechsel weg (Ruling 13, verteileAktion).
  const [ladeFehler, setLadeFehler] = useState<{ lieferantId: string; satz: string } | null>(null)
  const [wahlFuer, setWahlFuer] = useState<number | null>(null)
  // Bleibt nach dem ersten Oeffnen gesetzt (offen: false), damit die
  // Gruppenabfrage darin stehen bleibt.
  const [anlegen, setAnlegen] = useState<{ nr: number; offen: boolean } | null>(null)
  const [lieferantNeu, setLieferantNeu] = useState(false)

  // Die Texte fuer ladeZuordnungen: die Warenposten in Zettelreihenfolge,
  // genau die Reihenfolge von zustand.zeilen (startZustand filtert ebenso).
  // Der Server liefert die Schluessel nach Platz zurueck (Ruling 12).
  const warentexte = useMemo(() => zettel.posten.filter((p) => p.art === 'ware').map((p) => p.text), [zettel])

  // Rueckruf und Getraenke der Seite fuer den Effekt darunter, ueber eine
  // Referenz wie in Dialog.tsx: Die Seite schreibt ladeZuordnungen inline,
  // und als Abhaengigkeit liefe das Laden nach jedem Rendern neu; ein neu
  // angelegtes Getraenk loeste eine zweite Abfrage aus.
  const rueckrufe = useRef({ ladeZuordnungen, ladeEinkaeufe, getraenke: alleGetraenke })
  useEffect(() => {
    rueckrufe.current = { ladeZuordnungen, ladeEinkaeufe, getraenke: alleGetraenke }
  })

  // Die Zuordnungen NACH dem Lesen und dem Lieferantenvorschlag, je Lieferant.
  // Eine Antwort gilt nur fuer den Lieferanten ihres Aufrufs: `aktuell`
  // verwirft sie nach einem Wechsel oder dem Aushaengen, und der Reducer
  // verwirft eine fremde noch einmal (Review Focus 5).
  const { lieferantId } = zustand
  useEffect(() => {
    if (lieferantId === '') return
    let aktuell = true
    const lade = rueckrufe.current.ladeZuordnungen
    // Ueber new Promise: Auch ein synchroner Wurf wird zum Ladefehler mit Satz.
    void new Promise<ZuordnungenAntwort>((loese) => {
      loese(lade(lieferantId, warentexte))
    }).then(
      (antwort) => {
        if (!aktuell) return
        verteile({ art: 'zuordnungenAnwenden', lieferantId, antwort, getraenke: rueckrufe.current.getraenke })
      },
      (fehler: unknown) => {
        if (!aktuell) return
        setLadeFehler({ lieferantId, satz: zuAppError(fehler).message })
      },
    )
    return () => {
      aktuell = false
    }
  }, [lieferantId, warentexte])

  // Die Summen der Einkaeufe dieses Lieferanten an diesem Tag, fuer die weiche
  // Warnung vor doppelter Erfassung (E-P7). Je Paar (Lieferant, Datum) und nur
  // mit gewaehltem Lieferanten und gueltigem Kalendertag: ladeLieferungen
  // liesse ein leeres Datum als Filter weg und lieferte alle Einkaeufe.
  const { lieferdatum } = zustand
  const [einkaeufe, setEinkaeufe] = useState<{ lieferantId: string; lieferdatum: string; summen: number[] } | null>(null)
  useEffect(() => {
    if (lieferantId === '' || !istKalendertag(lieferdatum)) return
    let aktuell = true
    const lade = rueckrufe.current.ladeEinkaeufe
    void new Promise<readonly ZettelEinkauf[]>((loese) => {
      loese(lade(lieferantId, lieferdatum))
    }).then(
      (antwort) => {
        if (aktuell) setEinkaeufe({ lieferantId, lieferdatum, summen: antwort.map((e) => e.summeCent) })
      },
      (fehler: unknown) => {
        if (!aktuell) return
        console.warn('Die Einkäufe dieses Tages ließen sich nicht laden; der Hinweis auf eine doppelte Erfassung entfällt.', fehler)
      },
    )
    return () => {
      aktuell = false
    }
  }, [lieferantId, lieferdatum])

  // Steht ein Ladefehler, gehoert er zum aktuellen Lieferanten: Eine spaete
  // Ablehnung eines vorigen verwirft `aktuell`, und der Wechsel raeumt ihn ab.
  const ladeHinweis = ladeFehler === null ? null : ladeFehler.satz
  // Ruling 15: ein Lieferant, dessen Zuordnungen weder da noch gescheitert sind.
  const zuordnungenLaden = lieferantId !== '' && zustand.zuordnungen?.lieferantId !== lieferantId && ladeHinweis === null

  /**
   * Jede Aktion der Pruefung. Beim Wechsel zu einem ANDEREN Lieferanten faellt
   * dessen Ladefehler weg, damit er bei der Rueckkehr nicht wieder dasteht,
   * waehrend neu geladen wird. Nur bei einem anderen: Der gleiche Lieferant
   * aendert nichts und laedt nicht neu, ohne Fehler stuende „Offene
   * weglassen“ sonst fuer immer gesperrt.
   */
  function verteileAktion(aktion: PruefAktion) {
    if (aktion.art === 'lieferantWaehlen') {
      const ziel = aktion.lieferantId
      setLadeFehler((vorher) => (vorher !== null && vorher.lieferantId !== ziel ? null : vorher))
    }
    verteile(aktion)
  }

  const uebernahme = useMemo(
    () => uebernimm(formular, uebernahmeZeilen(zustand, zettel), kastengroessen),
    [formular, zustand, zettel, kastengroessen],
  )
  const doppelt =
    einkaeufe !== null &&
    einkaeufe.lieferantId === lieferantId &&
    einkaeufe.lieferdatum === lieferdatum &&
    uebernahme.uebernommenCent > 0 &&
    einkaeufe.summen.includes(uebernahme.uebernommenCent)
      ? { lieferdatum, summeCent: uebernahme.uebernommenCent }
      : null
  const merk = merkAuftrag(zustand, zettel, alleGetraenke, ladeHinweis !== null)

  function postenVon(nr: number): ZettelPosten {
    const posten = zettel.posten.find((p) => p.nr === nr)
    // Die Knoepfe stehen nur an Posten dieses Zettels; sonst Programmierfehler.
    if (posten === undefined) throw new Error(`posten fehlt: ${String(nr)}`)
    return posten
  }

  /** Ein Getraenk fuer die Zeile, auf allen Wegen mit der Einheit aus der Zeile (Ruling 1). */
  function waehle(nr: number, getraenk: ZettelGetraenk) {
    verteile({
      art: 'getraenkWaehlen',
      nr,
      artikelId: getraenk.id,
      einheitVorgabe: einheitsvorgabe(postenVon(nr), getraenk),
      eingeschenkt: istEingeschenkt(getraenk.glaeserJeFlasche),
    })
  }

  /**
   * Fragt „Getränk neu anlegen“ nach Flaschen je Kasten (Ruling 10)? Mit
   * einer Einheit von Hand gilt deren sichtbare Einheit. Sonst wie
   * einheitsvorgabe ohne Kastengroesse: ein Packungshinweis oder ein
   * Einzelpreis ab 5 €. Sonst muesste man schon beim Milchmischgetraenk fuer
   * 0,49 € eine Kastengroesse eintragen.
   */
  function alsKasten(nr: number): boolean {
    const wahl = zustand.zeilen.find((w) => w.nr === nr)
    if (wahl !== undefined && wahl.einheitVonHand) {
      const kastengroesse = wahl.artikelId === null ? null : (kastengroessen.get(wahl.artikelId) ?? null)
      return sichtbareEinheit(wahl.einheit, kastengroesse) === 'kasten'
    }
    const posten = postenVon(nr)
    return posten.packungsvorschlag !== null || einzelpreisCent(posten) >= KASTEN_AB_CENT
  }

  return (
    <>
      <KassenzettelPruefen
        zettel={zettel}
        zustand={zustand}
        verteile={verteileAktion}
        lieferanten={alleLieferanten}
        getraenke={alleGetraenke}
        uebernahme={uebernahme}
        ladeHinweis={ladeHinweis}
        merkHinweise={merk.hinweise}
        zuordnungenLaden={zuordnungenLaden}
        doppelt={doppelt}
        onLieferantNeu={() => setLieferantNeu(true)}
        onGetraenkWaehlen={setWahlFuer}
        onUebernehmen={() =>
          onUebernehmen({
            uebernahme,
            lieferantId: zustand.lieferantId,
            lieferdatum: zustand.lieferdatum,
            merken: merk.auftrag,
            leergutCent: leergutCent(zettel),
          })}
        // KassenzettelPruefen fragt selbst zurueck (Task-16-Ruling 18).
        onVerwerfen={onVerwerfen}
      />

      {wahlFuer !== null && (
        <GetraenkWahl
          offen
          zetteltext={postenVon(wahlFuer).text}
          getraenke={alleGetraenke}
          onWaehlen={(artikelId) => {
            waehle(wahlFuer, getraenkVon(alleGetraenke, artikelId))
            setWahlFuer(null)
          }}
          onNeu={() => {
            setWahlFuer(null)
            setAnlegen({ nr: wahlFuer, offen: true })
          }}
          onAbbrechen={() => setWahlFuer(null)}
        />
      )}

      {anlegen !== null && (
        <GetraenkAnlegen
          offen={anlegen.offen}
          vorschlag={vorschlagAusZetteltext(postenVon(anlegen.nr).text)}
          alsKasten={alsKasten(anlegen.nr)}
          getraenke={alleGetraenke}
          ladeKategorien={ladeKategorien}
          onSpeichern={speichereGetraenk}
          // Geschlossen wird nur hier und in onAbbrechen, nie waehrend des
          // Speicherns (Ruling 17): Der Dialog sperrt dann selbst „Abbrechen“.
          onAngelegt={(g) => {
            setNeueGetraenke((vorher) => [...vorher, g])
            waehle(anlegen.nr, g)
            setAnlegen({ nr: anlegen.nr, offen: false })
          }}
          onNehmen={(artikelId) => {
            waehle(anlegen.nr, getraenkVon(alleGetraenke, artikelId))
            setAnlegen({ nr: anlegen.nr, offen: false })
          }}
          onAbbrechen={() => setAnlegen({ nr: anlegen.nr, offen: false })}
        />
      )}

      <LieferantNeuDialog
        offen={lieferantNeu}
        namensvorschlag={namensvorschlagFuer(zettel)}
        onSpeichern={speichereLieferant}
        onAngelegt={(l) => {
          setNeueLieferanten((vorher) => [...vorher, l])
          verteileAktion({ art: 'lieferantWaehlen', lieferantId: l.id })
          setLieferantNeu(false)
        }}
        onAbbrechen={() => setLieferantNeu(false)}
      />
    </>
  )
}

/**
 * „Getränk neu anlegen“ samt Gruppen. Entsteht erst mit dem ersten Oeffnen
 * und bleibt danach stehen: So kostet ein Zettel ohne neues Getraenk keine
 * Abfrage, und jedes weitere Oeffnen keine zweite.
 */
function GetraenkAnlegen({
  ladeKategorien,
  ...dialog
}: Omit<Parameters<typeof GetraenkNeuDialog>[0], 'kategorien' | 'kategorienFehler'> & {
  ladeKategorien: () => Promise<readonly ZettelKategorie[]>
}) {
  const gruppen = useAsync(ladeKategorien, [])
  const { offen } = dialog
  const { neuLaden } = gruppen

  // Stehen die Gruppen beim Oeffnen im Fehler, laedt das Oeffnen sie neu
  // (Ruling 21); sonst liesse sich fuer diesen Zettel kein Getraenk mehr
  // anlegen. Nur beim Oeffnen: Ein Fehler bei offenem Dialog bleibt stehen,
  // statt in einer Schleife neu zu laden. Den Stand liest der Effekt ueber
  // eine Referenz wie in Dialog.tsx; als Abhaengigkeit liefe er bei jedem
  // Fehler erneut.
  const imFehler = useRef(false)
  useEffect(() => {
    imFehler.current = gruppen.phase === 'fehler'
  })
  useEffect(() => {
    if (offen && imFehler.current) neuLaden()
  }, [offen, neuLaden])

  return (
    <GetraenkNeuDialog
      {...dialog}
      kategorien={gruppen.phase === 'bereit' ? gruppen.daten : null}
      kategorienFehler={gruppen.phase === 'fehler' ? gruppen.fehler.message : null}
    />
  )
}
