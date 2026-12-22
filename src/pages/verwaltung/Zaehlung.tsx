import { useContext, useEffect, useId, useRef, useState } from 'react'
import { weiterMitEingabetaste } from '../../components/eingabetaste'
import { GeschuetzterLink } from '../../components/GeschuetzterLink'
import { Hinweis } from '../../components/Hinweis'
import { holeInsBild } from '../../components/insBild'
import { Knopf } from '../../components/Knopf'
import { NavigationssperreKontext, SEITEN_RAHMEN } from '../../components/navigationssperreKontext'
import { Warten } from '../../components/Warten'
import { korrigiereBestand, ladeBestand } from '../../data/bestand'
import type { BestandZeile, Bestandszaehlung } from '../../data/bestand'
import { Seitenzweck } from '../../hilfe/Seitenzweck'
import { GlaeserZaehlhinweis, ZAEHL_ERKLAERUNG } from '../../inventur/Zaehlvorlage'
import { Getraenkename } from '../../components/Getraenkename'
import { zuAppError } from '../../lib/errors'
import { leseGanzzahl } from '../../lib/ganzzahl'
import { neueKennung } from '../../lib/kennung'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Die Zaehlmaske (F-31): alle AKTIVEN Artikel untereinander, je Zeile ein
 * Zahlenfeld, VORBEFUELLT mit dem laufenden Bestand. Gebucht wird
 * ausschliesslich, was von seinem Ausgangswert abweicht.
 *
 * Vorbefuellt zu sein hat einen Preis, und der wird auf dem Bildschirm
 * bezahlt: Der Satz ueber der Liste sagt, dass die Zahlen aus dem System
 * kommen und nur zu aendern ist, was anders gezaehlt wurde. Ohne ihn verleitet
 * die vorgegebene Zahl zum Abhaken statt zum Zaehlen. Dazu steht vor dem
 * Buchen, wie viele Zeilen abweichen.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17):
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * `import { supabase }` hier zoege diesen Wurf in jeden Test, der die Seite
 * rendert. Die Datenbank kennt allein src/data/bestand.ts.
 *
 * `aktiv` liefert ladeBestand gleich mit (Ruling R2) — es gibt also keinen
 * zweiten Ladeweg ueber ladeArtikel und keinen Join in dieser Schicht.
 *
 * DIESE MASKE IST KEINE GRENZE. Leere Liste, unzulaessige Menge, doppelter
 * Artikel, zu kurzer Kommentar: All das prueft public.bestand_korrigieren
 * selbst und antwortet mit einem deutschen Satz. Was hier gesperrt wird, ist
 * Bequemlichkeit am Tresen — der Weg zum Server bleibt der Waechter.
 */

/**
 * DIE INVENTURMASKE ERBT DIESE VORBEFUELLUNG NICHT — und tut es seit Etappe
 * 12 auch nicht: src/inventur/Zaehlvorlage.tsx startet leer, mit einem
 * „Stimmt"-Knopf je Zeile (R1). F-65 lebt vom Unterschied zwischen "gezaehlt,
 * stimmt" und "nicht gezaehlt", und mit Vorbefuellung saehe jede Zeile aus
 * wie gezaehlt. Diese Maske hier ist F-31, die Bestandskorrektur; dort ist
 * der Systemwert der richtige Ausgangspunkt.
 */

/** Woertlich aus dem Auftrag, und er steht UEBER der Liste. */
const VORBEFUELLT_SATZ =
  'Die Felder zeigen den Bestand, den das System führt. Nur ändern, was anders gezählt wurde.'

/** Das Pflichtfeld unter der Liste. Der Text ist zugleich die Beschriftung. */
const KOMMENTAR_LABEL = 'Womit hängt das Nachzählen zusammen?'

/**
 * Die drei Gruende, aus denen der Knopf "Zaehlung buchen" gesperrt sein kann.
 * Ein gesperrter Knopf ohne Satz waere stilles Scheitern: Man sieht, dass es
 * nicht geht, und nicht, was zu tun ist.
 */
/**
 * Ruling R39a: Der Satz nennt die UNTERE GRENZE mit. "Eine ganze Zahl" allein
 * waere fuer eine getippte -1 irrefuehrend — die ist ganzzahlig, und die
 * Verwalterin saehe einen gesperrten Knopf zu einer Bedingung, die ihre
 * Eingabe erfuellt. Ein Satz fuer alle drei Faelle (leer, nicht ganzzahlig,
 * negativ), und fuer jeden von ihnen wahr.
 */
const SATZ_FELD = 'Bitte alle Felder mit einer ganzen Zahl ab 0 füllen.'
const SATZ_KEINE_ABWEICHUNG =
  'Gebucht wird nur, was abweicht. Im Moment weicht keine einzige Zeile ab.'
const SATZ_KOMMENTAR = 'Bitte angeben, womit das Nachzählen zusammenhängt (mindestens drei Zeichen).'

/**
 * Woertlich aus dem Auftrag. Antwortet die Datenbank mit
 * `bereits_gebucht: true`, ist die Zaehlung bereits gebucht — ein ERFOLG und
 * keine Stoerung. Ein Fehlerkasten hier schickte die Verwalterin auf die Suche
 * nach einem Fehler, den es nicht gibt, und verleitete zum dritten Versuch.
 */
const BEREITS_GEBUCHT = 'Dieses Nachzählen war bereits gebucht.'

/** Die Saetze der Rueckfrage vor dem Verlassen (Spez 3.104), wie in InventurNeu.tsx. */
const UNGEBUCHT_SATZ = 'Auf dieser Seite stehen Eingaben, die noch nicht gebucht sind. Beim Verlassen sind sie weg.'
const BUCHT_SATZ = 'Das Nachzählen wird gerade gebucht. Beim Verlassen ist nicht zu sehen, ob es angekommen ist.'

/**
 * Was in einem Mengenfeld steht, als Zahl — oder null, wenn dort keine
 * Zaehlung steht (Ruling R20). Ein leeres Feld als 0 zu buchen waere eine
 * erfundene Zaehlung, es still zu ueberspringen ein stiller Ausfall; also
 * sperrt es den Knopf.
 *
 * Number.parseInt allein reicht dafuer nicht: Es liest "2.5" als 2 und macht
 * aus einer halben Kiste stillschweigend eine ganze; "1e2" laese es als 1,
 * obwohl das Zahlenfeld die Eingabe annimmt. Seit Ruling R62 sagt
 * leseGanzzahl (src/lib/ganzzahl.ts) fuer das ganze Haus, was eine ganze Zahl
 * ist; diese Maske legt nur ihre eigene untere Grenze darueber. Vorher stand
 * die Regex hier — eine von drei Lesungen mit drei Antworten auf dieselbe
 * Eingabe (Befund N6).
 *
 * NUR FUER GETIPPTES (Ruling R42). Diese Funktion sieht ausschliesslich
 * Felder, die die Verwalterin angefasst hat. Ein unveraendert uebernommener
 * Systemwert geht NICHT durch sie hindurch, und das ist keine Bequemlichkeit,
 * sondern die Einloesung des Satzes ueber der Liste: Er verspricht, die Felder
 * zeigten den Bestand, den das System fuehrt — dann darf die Maske genau diese
 * Zahl der Verwalterin nicht als Fehler vorhalten.
 *
 * Der Fall, an dem es haengt: Ein NEGATIVER gefuehrter Bestand ist im Haus
 * regulaer (F-35, mit eigenem Filter in src/pages/Bestand.tsx). Liefe die
 * strenge Lesung auch ueber die Vorbefuellung, waere die Maske beim OEFFNEN
 * gesperrt, das unangetastete Feld truege aria-invalid und einen roten Rand,
 * und der Satz beschuldigte jemanden fuer eine Zahl, die er nie getippt hat —
 * ausgerechnet in der Maske, mit der ein negativer Bestand geradegezogen wird.
 *
 * KEINE NEGATIVE MENGE (Ruling R39) — fuer Eingaben. Man kann nicht minus eine
 * Kiste im Regal finden; eine negative Zahl ist keine Zaehlung, sondern ein
 * Vertipper. Sie wird deshalb behandelt wie ein leeres Feld: gesperrt, mit
 * demselben Satz und derselben Markierung am Feld. Sie steht seit Ruling R99
 * NUR noch hier und nicht mehr als `min="0"` am Feld: Ein Textfeld kennt kein
 * min, und die Grenze zweimal zu fuehren hiesse, sie beim ersten Nachziehen
 * auseinanderlaufen zu lassen. Wer eine negativ gefuehrte Zeile anfasst,
 * traegt also eine Zahl ab 0 ein — was genau der Sinn der Uebung ist.
 *
 * Diese Grenze steht HIER und nicht im Leser: leseGanzzahl ist bewusst
 * vorzeichenneutral (Ruling R62), weil die Kategorienmaske eine negative
 * Sortierung braucht. Wer eine untere Grenze hat, prueft sie bei sich — und
 * zwar am Zeichen und nicht am Wert, siehe die Begruendung an der Funktion.
 *
 * OHNE OBERE GRENZE. Die RPC nimmt je Zeile `^[0-9]{1,6}$`
 * (20260904060000_rpc_bestand_korrigieren.sql) und weist eine zu grosse Menge
 * mit einem deutschen Satz ab. Diese Grenze hier zu wiederholen liefe beim
 * ersten Nachziehen der Datenbank auseinander; die untere dagegen ist keine
 * Zahl, die sich aendert, und der Sperrgrund unter der Liste nennt sie.
 */
function gelesen(text: string): number | null {
  // getrimmt, wie bisher: Ein Feld mit lauter Leerzeichen ist ein leeres Feld
  // und kein Tippfehler.
  const roh = text.trim()
  // KEIN MINUSZEICHEN — am ZEICHEN geprueft und nicht am Wert (Ruling R88).
  // `wert < 0` schiene dasselbe zu sagen und tut es nicht: `-0 < 0` ist false,
  // "-0" kaeme also als 0 durch und zaehlte sogar als Abweichung. Die fruehere
  // Lesung `^\d+$` liess kein Minuszeichen zu, und Ruling R39 gilt woertlich —
  // ein Feld, in dem ein Minus steht, ist keine Zaehlung, sondern ein
  // Vertipper. Die Zeichenpruefung deckt zugleich jede negative Zahl ab, denn
  // leseGanzzahl liefert genau dann eine, wenn ein Minus davorsteht.
  if (roh.startsWith('-')) return null
  return leseGanzzahl(roh)
}

/** Eine Zeile der Maske: der geladene Stand, das Feld daneben, sein Wert. */
interface Zaehlzeile {
  zeile: BestandZeile
  text: string
  wert: number | null
}

/**
 * Die Abweichung einer Zeile, oder null.
 *
 * GEGEN DEN AUSGANGSWERT, NICHT GEGEN 0: `zeile.menge` ist der Bestand, mit
 * dem das Feld vorbefuellt wurde. Eine Zeile, die jemand auf denselben Wert
 * "aendert", ist keine Abweichung — und eine Zeile mit Bestand 10, die
 * niemand angefasst hat, erst recht nicht.
 *
 * Eine Stelle fuer beides: Sie entscheidet, was an die Datenschicht geht, und
 * sie entscheidet, welche Zeile den gefuehrten Wert daneben zeigt. Zwei
 * Bedingungen koennten auseinanderlaufen.
 *
 * `sollErwartet` ist derselbe Ausgangswert, als Behauptung an die Datenbank:
 * "diesen Bestand habe ich gezeigt, als gezaehlt wurde". Hat ein Verkauf ihn
 * inzwischen bewegt, lehnt bestand_korrigieren mit SK061 ab, statt den Verkauf
 * wegzurechnen (Nutzerrueckmeldung vom 19.11.2026).
 */
function abweichung(z: Zaehlzeile): Bestandszaehlung | null {
  if (z.wert === null || z.wert === z.zeile.menge) return null
  return { artikelId: z.zeile.artikelId, menge: z.wert, sollErwartet: z.zeile.menge }
}

/** Neben einer Zeile, deren Bestand sich seit dem Zaehlen bewegt hat (SK061). */
const SATZ_NEU_ZAEHLEN = 'Bitte neu zählen'

/**
 * Warum der Knopf "Zaehlung buchen" gesperrt ist — in dieser Reihenfolge, weil
 * ein unlesbares Feld die Zahl der Abweichungen ohnehin unvollstaendig macht.
 */
function sperrgrund(unlesbar: boolean, abweichungen: number, kommentar: string): string | null {
  if (unlesbar) return SATZ_FELD
  // Ruling R21: Die Maske schickt nur abweichende Zeilen; bei null davon waere
  // die uebergebene Liste leer, und die RPC antwortete mit einem Fehlersatz.
  // "Alles stimmt, ich will das festhalten" ist Inventur (F-65, Etappe 12),
  // nicht Korrektur.
  if (abweichungen === 0) return SATZ_KEINE_ABWEICHUNG
  // Ruling R24: Die Bedingung bestandskorrektur_kommentar_gefuellt rechnet mit
  // btrim; drei Leerzeichen sind kein Kommentar. Die obere Grenze haelt
  // maxLength am Feld ein.
  if (kommentar.trim().length < 3) return SATZ_KOMMENTAR
  return null
}

/**
 * "3 von 28 Zeilen weichen ab." — der Wortlaut aus dem Auftrag. Das Verb
 * haengt an der Zahl davor: "1 von 28 Zeilen weicht ab." Deutsch richtet sich
 * nach dem Zaehlwort, nicht nach dem Wort dahinter.
 */
function abweichungssatz(abweichungen: number, gesamt: number): string {
  const verb = abweichungen === 1 ? 'weicht' : 'weichen'
  return `${abweichungen} von ${gesamt} Zeilen ${verb} ab.`
}

/**
 * "3 Zeilen korrigiert." bzw. "1 Zeile korrigiert."
 *
 * DER EIGENE SATZ FUER NULL ZEILEN (Ruling R47) IST MIT DEM VETO ENTFALLEN.
 * Erreichbar war null nur ueber Ruling R38: dieselben Zahlen unter neuer
 * Kennung, nachdem der erste Versuch in Wahrheit gebucht hatte und nur die
 * Antwort verlorenging — die Differenzen waren dann 0. Seit
 * 20261123120000_rpc_bestand_korrigieren_veto.sql endet genau dieser Weg in
 * SK061: Der Bestand steht nicht mehr auf dem gezeigten Wert. Und sonst
 * schickt die Maske nur Zeilen, deren Zahl vom gezeigten Wert abweicht; ohne
 * Veto bucht also jede davon. Ein Zweig, der nie eintritt, ist kein Ort fuer
 * einen Satz (CLAUDE.md, N-15).
 */
function erfolgssatz(gebucht: number): string {
  return gebucht === 1 ? '1 Zeile korrigiert.' : `${gebucht} Zeilen korrigiert.`
}

export function Zaehlung({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeBestand(client), [client])

  /**
   * DIE VORGANGSKENNUNG ENTSTEHT HIER, beim Oeffnen der Maske — nicht beim
   * Buchen. Das ist ihr ganzer Sinn: bestand_korrigieren erkennt einen bereits
   * gebuchten Vorgang an ihr wieder. Entstuende sie erst beim Klick, buchte
   * ein zweiter Versuch nach einem Netzfehler die Korrektur ein ZWEITES Mal,
   * und niemand saehe es, bis der Bestand doppelt korrigiert dasteht.
   *
   * Als Initializer von useState und nicht in einem Effekt: Ein Effekt liefe
   * erst NACH dem ersten Rendern. Der Zustand muesste dann `string | null`
   * sein, und `buchen()` braeuchte einen Zweig gegen null, den kein Test
   * erreicht — ein ungemessener Rueckweg fuer einen Zustand, den es hier gar
   * nicht geben soll.
   *
   * KEIN ARGUMENT DAGEGEN WAERE "der Effekt liefe im Strict-Mode zweimal":
   * React ruft in der Entwicklung auch den Initializer von useState doppelt
   * auf und verwirft ein Ergebnis. Beide Wege ergaeben also eine stabile
   * Kennung je Mounten; der Unterschied liegt allein im Zweig oben.
   */
  const [vorgangId, setVorgangId] = useState(() => neueKennung())

  /**
   * NUR DIE GEAENDERTEN FELDER, als Text wie im <input>. Was nicht drinsteht,
   * zeigt den geladenen Bestand — so ist die Vorbefuellung kein Kopiervorgang
   * beim Laden, den ein zweiter Ladevorgang wieder einholen muesste, sondern
   * faellt nach `neuLaden()` von selbst auf den neuen Stand zurueck.
   */
  const [eingaben, setEingaben] = useState<Record<string, string>>({})
  const [kommentar, setKommentar] = useState('')

  const [bucht, setBucht] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [erfolg, setErfolg] = useState<string | null>(null)

  /**
   * Ruling R38, seit Ruling R43 genauer gefasst: Ob seit dem START des
   * laufenden oder letzten Versuchs schon eine neue Kennung gepraegt wurde.
   * Die Marke faellt in buchen() zurueck, bevor der Aufruf hinausgeht — nicht
   * erst, wenn er scheitert. Sie zaehlt damit je VERSUCH und nicht je Fehler,
   * und eine Aenderung waehrend des Fluges zaehlt zu diesem Versuch.
   * Ohne die Marke bekaeme jeder einzelne Tastendruck eine eigene Kennung.
   */
  const [kennungErneuert, setKennungErneuert] = useState(false)

  /**
   * NACH SK061 (das Veto, Vorbild InventurNeu.tsx): Die Maske merkt sich, welche
   * Bestaende sie beim gescheiterten Versuch als gezeigt behauptet hat, laedt
   * nach und vergleicht. Jede Zeile, deren Bestand sich bewegt hat, verliert
   * ihre Eingabe und wird markiert — alle anderen Eingaben bleiben stehen. Den
   * Satz des Servers parst sie dafuer nie; er nennt die Artikel fuer das Auge.
   *
   * Das Leeren ist die Sperre, nicht Bequemlichkeit: Die alte Zahl wurde gegen
   * einen Bestand gezaehlt, den es nicht mehr gibt. Ob der Verkauf vor oder
   * nach dem Zaehlen im Regal lag, weiss nur ein neues Zaehlen. Ein geleertes
   * Feld zeigt hier — anders als in der Inventur — wieder den gefuehrten
   * Bestand und ist damit KEINE Abweichung; wer die Marke uebergeht, bucht
   * fuer diese Zeile also nichts, statt etwas Falsches.
   */
  const [sollVorVeto, setSollVorVeto] = useState<Map<string, number> | null>(null)
  const [neuZuZaehlen, setNeuZuZaehlen] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    if (sollVorVeto === null || zustand.phase !== 'bereit' || zustand.laedtNach) return
    const geaendert = new Set<string>()
    for (const zeile of zustand.daten) {
      const vorher = sollVorVeto.get(zeile.artikelId)
      if (vorher !== undefined && vorher !== zeile.menge) geaendert.add(zeile.artikelId)
    }
    // Der Anlass ist die ANKUNFT des nachgeladenen Bestands, kein Wert, aus
    // dem sich waehrend des Renderns ableiten liesse — dieselbe Lage und
    // dieselbe Begruendung wie in InventurNeu.tsx. oxlint meldet je Effekt nur
    // die erste Stelle dieser Regel.
    // oxlint-disable-next-line react/set-state-in-effect
    setEingaben((e) => {
      const rest = { ...e }
      for (const id of geaendert) delete rest[id]
      return rest
    })
    // Vereinigen statt ersetzen: Eine Zeile, die ein FRUEHERES Veto schon
    // markiert hat und seither niemand angefasst hat, behaelt ihre Marke.
    setNeuZuZaehlen((n) => new Set([...n, ...geaendert]))
    setSollVorVeto(null)
  }, [sollVorVeto, zustand])

  /**
   * Ruling R33 (analog): Der Sperrgrund braucht eine Kennung, damit der Knopf
   * und das schuldige Feld ueber aria-describedby auf IHN zeigen koennen. Ohne
   * das hoert eine Verwalterin am Screenreader nur "Zaehlung buchen,
   * abgeblendet" und muesste jedes Feld einzeln abhoeren. Die Verbindung
   * traegt die Auskunft, seit der Satz selbst nur noch hoeflich angesagt wird
   * (Ruling R40) — sie ist damit nicht Beiwerk, sondern der Weg.
   */
  const sperrgrundId = useId()
  const erklaerungId = useId()
  // Grundlage fuer die Kennung des Glas-Hinweises je Zeile (Spez 3.78): ein
  // useId fuer die ganze Liste, die Artikelkennung macht ihn eindeutig.
  const glasHinweisBasis = useId()

  const zeilen: Zaehlzeile[] = (zustand.phase === 'bereit' ? zustand.daten : [])
    .filter((zeile) => zeile.aktiv)
    .map((zeile) => {
      const getippt = eingaben[zeile.artikelId]
      // Ruling R42: Ein unangetastetes Feld traegt den Systemwert und ist
      // immer lesbar — auch ein negativer gefuehrter Bestand. Es ist damit
      // zugleich nie eine Abweichung, denn es ist der Ausgangswert selbst.
      // Erst was jemand eintippt, geht durch die strenge Lesung.
      if (getippt === undefined) {
        return { zeile, text: String(zeile.menge), wert: zeile.menge }
      }
      return { zeile, text: getippt, wert: gelesen(getippt) }
    })

  const abweichende = zeilen.flatMap((z) => abweichung(z) ?? [])
  const unlesbar = zeilen.some((z) => z.wert === null)
  const grund = sperrgrund(unlesbar, abweichende.length, kommentar)

  // Die Navigationssperre (Spez 3.104), Bauform wie in InventurNeu.tsx. Die
  // Felder sind vorbefuellt, deshalb zaehlt die Abweichung und nicht, dass
  // etwas dasteht. Nach einem Ladefehler gibt es keine Zeilen, die Eingaben
  // leben aber weiter und kommen mit „Erneut versuchen“ zurueck.
  const sperre = useContext(NavigationssperreKontext)
  const setzeSperrsatz = sperre === null ? null : sperre.setzeSperrsatz
  const etwasOffen =
    kommentar.trim() !== '' ||
    (zustand.phase === 'bereit' ? unlesbar || abweichende.length > 0 : Object.keys(eingaben).length > 0)
  const sperrsatz = bucht ? BUCHT_SATZ : etwasOffen ? UNGEBUCHT_SATZ : null
  useEffect(() => {
    if (setzeSperrsatz === null || sperrsatz === null) return
    setzeSperrsatz(sperrsatz, SEITEN_RAHMEN)
    return () => {
      setzeSperrsatz(null)
    }
  }, [setzeSperrsatz, sperrsatz])

  const meldungRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (erfolg !== null || fehler !== null) holeInsBild(meldungRef.current)
  }, [erfolg, fehler])

  /**
   * Ruling R38: Nach einem Fehler — und Ruling R43: schon waehrend des
   * laufenden Versuchs — bleibt die Kennung nur, solange die Eingaben
   * UNVERAENDERT sind. Der blosse Wiederholungsklick trifft denselben Vorgang —
   * das ist der Sinn der Idempotenz. Eine geaenderte Zahl ist dagegen eine
   * ANDERE Zaehlung, und sie unter der alten Kennung zu schicken hiesse: Die
   * Datenbank erkennt den Vorgang wieder und antwortet "bereits gebucht", ohne
   * die neue Zahl anzusehen. Die Korrektur ginge lautlos verloren.
   *
   * WARUM DAS NICHT DOPPELT BUCHT — die Frage, an der es haengt: Jede Zeile
   * traegt den Bestand mit, den die Maske gezeigt hat (`sollErwartet`). Wurde
   * der erste Versuch in Wahrheit gebucht und ging nur die Antwort verloren,
   * steht der Bestand nicht mehr auf diesem Wert, und bestand_korrigieren
   * lehnt unter der neuen Kennung mit SK061 ab, statt ein zweites Mal zu
   * buchen. Die Kennung schuetzt den reinen Wiederholungsklick, das Veto
   * schuetzt den Rest. (Bis zum 23.11.2026 trug das die Rechenart
   * `gezaehlt - laufender Bestand`; dieselbe Rechenart rechnete aber jeden
   * Verkauf zwischen Zaehlen und Buchen weg.)
   *
   * WARUM AUCH `bucht` (Ruling R43): Wer tippt, waehrend der Aufruf noch
   * laeuft, hat noch keinen Fehler gesehen — `fehler` ist null. Scheitert der
   * Versuch danach, ginge der Wiederholungsklick mit den NEUEN Zahlen unter
   * der ALTEN Kennung hinaus; war der erste in Wahrheit gebucht und ging nur
   * die Antwort verloren, antwortete die Datenbank "bereits gebucht", und die
   * Aenderung fiele still unter den Tisch. Dem laufenden Aufruf schadet die
   * Erneuerung nicht: Er traegt seine Kennung als Argument bereits bei sich.
   * Gelingt er, wird ohnehin erneuert; scheitert er, ist die erneuerte genau
   * die richtige.
   */
  function nachEingabe() {
    if ((fehler === null && !bucht) || kennungErneuert) return
    setKennungErneuert(true)
    setVorgangId(neueKennung())
  }

  async function buchen() {
    // SEIT RULING R84 IST DIESE WACHE DER SPERRMECHANISMUS SELBST und nicht
    // mehr nur ein Netz dahinter. Der Knopf traegt kein `disabled` mehr — er
    // nimmt den Klick also entgegen, und was danach passiert, entscheidet
    // allein diese Zeile. Vorher war sie unerreichbar, weil `disabled` den
    // Klick schluckte.
    //
    // `zustand.laedtNach` ist dabei neu und nicht nur der Vollstaendigkeit
    // halber: Seit Ruling R64 kann ein Nachladen laufen, WAEHREND die
    // Eingaben vollstaendig dastehen (der Knopf im Buchfehler-Kasten stoesst
    // es an, `grund` ist dann null). Wer in diesem Fenster buchte, buchte
    // gegen den alten Stand, den der Ladevorgang im naechsten Moment ersetzt —
    // dieselbe Begruendung, aus der die Felder dort gesperrt sind (R86).
    //
    // Ein stiller Rueckweg ist die Wache NICHT: Jeder Fall, den sie abfaengt,
    // steht als Satz neben dem Knopf und haengt ueber aria-describedby an
    // ihm — bzw. ist als aria-busy an ihm selbst angesagt. Ein zusaetzlicher
    // Fehlersatz sagte dasselbe noch einmal, lauter.
    if (grund !== null || bucht || zustand.laedtNach) return

    setFehler(null)
    setErfolg(null)
    // Der naechste Versuch bekommt seine eigene Gelegenheit, die Kennung zu
    // erneuern (Ruling R38, praezisiert durch R43): zurueckgesetzt wird beim
    // START, damit auch eine Aenderung WAEHREND des Fluges zaehlt.
    setKennungErneuert(false)
    setBucht(true)
    try {
      const antwort = await korrigiereBestand(
        client,
        vorgangId,
        // NUR die abweichenden Zeilen. Alle zu schicken saehe am Ergebnis
        // genauso aus — die Datenbank buchte trotzdem nur die Differenzen
        // ungleich 0 —, ruehrte aber bei jedem Zaehlvorgang die Grenze von
        // 500 Positionen an, die die RPC zieht.
        abweichende,
        // Getrimmt, weil die Bedingung der Tabelle ohnehin mit btrim rechnet
        // und fuehrende Leerzeichen sonst dauerhaft in der Spalte staenden.
        // NIE null: `p_kommentar => null` ergaebe 23502, eine rohe englische
        // Not-Null-Verletzung statt der geprueften Ablehnung (siehe
        // src/data/bestand.ts).
        kommentar.trim(),
      )

      setErfolg(antwort.bereitsGebucht ? BEREITS_GEBUCHT : erfolgssatz(antwort.gebucht))
      // Nach JEDEM Erfolg: neue Kennung, sonst liefe die naechste Zaehlung in
      // dieselbe Antwort und die Datenbank meldete "bereits gebucht", ohne zu
      // buchen.
      setVorgangId(neueKennung())
      setEingaben({})
      setKommentar('')
      setNeuZuZaehlen(new Set())
      // Eine Wahrheit, nicht zwei: Der neue Bestand kommt vom Server zurueck,
      // statt hier von Hand nachgerechnet zu werden.
      zustand.neuLaden()
    } catch (unbekannt) {
      const f = zuAppError(unbekannt)
      // SK061 IST DIE AUSNAHME von "kein Nachladen von selbst" (unten): Das
      // Veto sagt, dass der gezeigte Bestand nicht mehr gilt. Ohne den neuen
      // Stand liefe jeder weitere Versuch in dasselbe Veto. Nichts wurde
      // gebucht; die Kennung ist frei und bleibt stehen.
      if (f.code === 'SK061') {
        setSollVorVeto(new Map(abweichende.map((z) => [z.artikelId, z.sollErwartet])))
        zustand.neuLaden()
      }
      // Nach einem Fehler bleibt ALLES stehen: dieselbe Kennung (der
      // Wiederholungsversuch trifft denselben Vorgang), dieselben Eingaben
      // (sonst muesste alles noch einmal gezaehlt werden) und kein neuLaden
      // VON SELBST (es ueberholte die Eingaben nicht mehr — sie ueberleben
      // einen Ladevorgang —, aber es beantwortete eine Frage, die niemand
      // gestellt hat, und verdeckte mit neuen Zahlen, woran der Versuch
      // gescheitert ist). Seit Ruling R64 steht das Nachladen als KNOPF im
      // Fehlerkasten unten: angeboten, nicht verhaengt. Der Satz des Servers
      // unveraendert (Ruling R25), kein eigener Wortlaut.
      setFehler(f.message)
    } finally {
      setBucht(false)
    }
  }

  /**
   * Ruling R85, wortgleich mit `beiNeuLaden` in src/pages/Bestand.tsx, wo die
   * Entscheidung ausgeschrieben steht: Ein zweiter Klick, waehrend schon
   * nachgeladen wird, bleibt folgenlos.
   *
   * SEIT RULING R127 IST DAS DER GURT UND NICHT MEHR DIE SPERRE. Die eigentliche
   * Sperre gegen einen zweiten GLEICHZEITIGEN Durchlauf sitzt in
   * `useAsync.neuLaden`, und sie verwirft den Aufruf nicht, sondern holt ihn
   * nach der Ankunft nach. Diese Wache hier greift frueher. Die ANSAGE am
   * Bildschirm haengt dagegen an keiner von beiden: `aria-busy` am Knopf
   * steht direkt an `zustand.laedtNach` (siehe unten am Knopf). Wache und
   * Ansage lesen also denselben Wert — die Wache traegt die Marke nicht,
   * sie fiele ohne sie auch nicht weg.
   *
   * Die Wache steht HIER und nicht als `disabled` am Knopf (Ruling R46):
   * Sperrt der Browser den gerade geklickten Knopf, nimmt er ihm im selben Zug
   * den Fokus (Focus-Fixup) — und wer mit der Tastatur zaehlt, staende danach
   * wieder am Seitenanfang. Angesagt ist der Zustand trotzdem: ueber aria-busy
   * am Knopf und den Satz aus R85 ueber der Liste.
   */
  function listeNeuLaden() {
    if (zustand.laedtNach) return
    zustand.neuLaden()
  }

  /**
   * DIE ANTWORT STEHT UEBER DEM KNOPF (Spez 3.104), solange die Liste steht,
   * und sonst oben. Oben auf der Seite lag sie am Telefon weit ausserhalb des
   * Bildes. Der Fokus bleibt auf dem Knopf (Ruling R84), und scroll-mb haelt
   * ihn unter der Meldung im Bild.
   */
  const listeSteht = zustand.phase === 'bereit' && zeilen.length > 0
  const meldung = (erfolg !== null || fehler !== null) && (
    <div ref={meldungRef} className="flex scroll-mt-4 scroll-mb-32 flex-col gap-4">
      {erfolg !== null && (
        // art="info", nicht "fehler": Auch "bereits gebucht" ist ein Erfolg.
        // `hoeflich` (Ruling R37) macht daraus ein role="status": angesagt,
        // aber ohne den Screenreader zu unterbrechen. Ohne das erschiene die
        // Meldung fuer eine blinde Verwalterin gar nicht.
        <Hinweis hoeflich titel="Das Nachzählen ist gebucht">
          <p>{erfolg}</p>
        </Hinweis>
      )}

      {fehler !== null && (
        <Hinweis
          art="fehler"
          titel="Das Nachzählen wurde nicht gebucht"
          /**
           * RULING R64 (Befund N10): Der Kasten bekommt die Handlung, die
           * sein Satz verlangt. Einer der Saetze, die hier ankommen koennen,
           * ist der zu SK071 — "Diesen Artikel gibt es nicht mehr. Bitte die
           * Liste neu laden." —, und ohne diesen Knopf gab es das am
           * Bildschirm gar nicht: Die Maske blieb bis F5 unbuchbar, und F5
           * warf die ganze Zaehlung weg.
           *
           * DAS KRITERIUM AUS RULING R29 ist hier erfuellt, anders als am
           * Speicherfehler der Artikelmaske: Die Ursache liegt im DATENSATZ,
           * nicht im Entwurf, und der Knopf kostet keine einzige Eingabe —
           * `eingaben` haengt an der Artikelkennung und ueberlebt einen
           * Ladevorgang, der Kommentar steht ohnehin in seinem eigenen
           * Zustand.
           *
           * DER SATZ BLEIBT DABEI STEHEN, und das ist keine Nachlaessigkeit,
           * sondern die Bedingung fuer Ruling R38: nachEingabe() praegt nur
           * dann eine neue Vorgangskennung, wenn ein Fehler steht (oder
           * gerade gebucht wird). Raeumte dieser Knopf den Kasten weg, ginge
           * eine danach GEAENDERTE Zahl unter der ALTEN Kennung hinaus — die
           * Datenbank erkennte den Vorgang wieder, antwortete "bereits
           * gebucht" und saehe die neue Zahl nie an. Der Satz handelt
           * ausserdem vom Buchen und nicht von der Liste; er wird erst durch
           * den naechsten Versuch falsch, und genau dann raeumt buchen() ihn
           * weg.
           *
           * DER ZWEITE KLICK BRAUCHT TROTZDEM EINE WACHE (Ruling R85).
           * Gegen eine UEBERHOLTE ANTWORT ist der Knopf von sich aus
           * sicher — useAsync bricht den vorigen Durchlauf ab (Abbruchmarke),
           * das gilt unveraendert. Ein Doppelklick am Tresen ist keine
           * Seltenheit; dafuer steht listeNeuLaden() oben, wie am Knopf "Neu
           * laden" der Bestandsansicht. SEIT RULING R127 IST DAS DER GURT:
           * Dass kein zweiter GLEICHZEITIGER Durchlauf hinausgeht, sichert
           * `useAsync.neuLaden` selbst zu — es merkt einen Aufruf waehrend
           * eines laufenden Durchlaufs vor und holt ihn nach der Ankunft nach,
           * statt ihn zu verwerfen. Die Wache hier greift frueher und traegt
           * `aria-busy`.
           *
           * IN DER PHASE 'fehler' STEHT DIE HANDLUNG EINMAL, im
           * Ladefehler-Kasten als "Erneut versuchen" (Ruling R103, Vorbild
           * Bestand.tsx). Der Satz bleibt, R38 haengt an ihm.
           */
          aktionen={
            zustand.phase !== 'fehler' ? (
              <Knopf
                // `|| undefined` statt schlicht laedtNach: Sonst stuende hier
                // dauerhaft aria-busy="false" — gueltig, aber Laerm im Baum der
                // Barrierefreiheit.
                aria-busy={zustand.laedtNach || undefined}
                onClick={listeNeuLaden}
                symbol="erneut"
              >
                Liste neu laden
              </Knopf>
            ) : undefined
          }
        >
          {/* Die Eingaben stehen weiter darunter; der Knopf ist wieder frei.
              Der Wiederholungsversuch ist damit ein Klick, und er trifft
              denselben Vorgang. */}
          <p>{fehler}</p>
        </Hinweis>
      )}
    </div>
  )

  return (
    <div className="flex max-w-zaehlliste flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Nachzählen</h2>
        <Seitenzweck kennung="zaehlung" />
      </div>

      {!listeSteht && meldung}

      {zustand.phase === 'laedt' && <Warten text="Der Bestand wird geladen …" />}

      {/* RULING R92 — DAS GEGENSTUECK ZU R85, fuer das Buchen statt fuer das
          Nachladen. Bisher sagten in diesem Fenster nur die Dimmung des
          Knopfes (Ruling R87) und die grauen Felder (R48), dass etwas laeuft;
          bei langsamer Verbindung sah das aus wie ein Haenger, und der
          naechste Griff waere der zweite Klick. Eine Handlung ohne sichtbare
          Folge ist aus Nutzersicht stilles Scheitern (CLAUDE.md).

          role="status" und NICHT "alert" (Rulings R37/R40), wie der Satz
          darunter: Es ist nichts schiefgegangen.

          DIE BEIDEN SAETZE STEHEN NIE ZUGLEICH, und das ist zugesichert und
          nicht gehofft: `bucht` faellt im finally von buchen(), `laedtNach`
          beginnt erst mit dem Effekt, den das dort gerufene neuLaden()
          ausloest. React fasst beide Setzungen zu EINEM Rendern zusammen
          (automatisches Buendeln seit React 18, hier 19) — dazwischen liegt
          ein Rendern ohne beide Saetze, nie eines mit beiden. Der umgekehrte
          Weg ist ebenfalls zu: buchen() steigt aus, solange `laedtNach` steht.
          Gemessen in Zaehlung.dom.test.tsx, "uebergibt an den Nachlade-Satz,
          ohne je zugleich mit ihm dazustehen". */}
      {bucht && (
        <p role="status" className="text-text-schwach">
          Das Nachzählen wird gebucht …
        </p>
      )}

      {/* Ruling R85, ausgeschrieben in src/pages/Bestand.tsx: Seit R61 baut
          ein Nachladevorgang die Liste nicht mehr ab — ohne diesen Satz saehe
          man dem Bildschirm nach dem Buchen sekundenlang gar nichts an.
          role="status" und nicht "alert" (R37/R40): Es ist nichts
          schiefgegangen. Er erklaert zugleich, warum die Felder in diesem
          Fenster gesperrt sind (Ruling R86, siehe unten). */}
      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Der Bestand wird neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Der Bestand konnte nicht geladen werden"
          // Ein Fehlerkasten, dessen Satz etwas verlangt, bietet die Handlung
          // daneben an (Review 14).
          aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          {/* Der Satz des Datenmoduls unveraendert (Ruling R25). Und
              ausdruecklich KEINE leere Liste daneben: Eine Stoerung darf nicht
              aussehen wie "nichts zu zaehlen". */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zeilen.length === 0 && (
        <Hinweis
          titel="Kein aktives Getränk zum Zählen"
          // Ruling R36: Ein Leerzustand bekommt die Handlung daneben, die sein
          // Satz verlangt — sonst endet die Maske in einer Sackgasse. Anders
          // als in src/pages/Bestand.tsx braucht der Verweis hier KEINE
          // Rollenfrage: Diese Seite liegt hinter RequireRolle, wer sie
          // ueberhaupt sieht, darf auch Artikel anlegen. Dort erreicht die
          // Ansicht auch eine Tresenkraft, fuer die der Weg ins Leere fuehrte.
          aktionen={
            <GeschuetzterLink
              zu="/verwaltung/artikel"
              className="flex min-h-touch items-center rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
            >
              Zu den Getränken
            </GeschuetzterLink>
          }
        >
          <p>
            Gezählt wird, was verkauft werden kann. Sobald ein Getränk angelegt und aktiv
            ist, steht es hier mit seinem Bestand.
          </p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zeilen.length > 0 && (
        <>
          {/* UEBER der Liste, nicht darunter: Er ist die Gegenleistung dafuer,
              dass die Felder vorbefuellt sind. */}
          <p className="text-text-schwach">{VORBEFUELLT_SATZ}</p>
          <p id={erklaerungId} className="text-sm text-text-schwach">
            {ZAEHL_ERKLAERUNG}
          </p>

          <ul
            // Ruling R85: waehrend des Nachladens als beschaeftigt gemeldet —
            // die Liste steht ja weiter da. `|| undefined`, damit nicht
            // dauerhaft aria-busy="false" im Baum steht.
            aria-busy={zustand.laedtNach || undefined}
            className="flex flex-col gap-2"
            // Enter springt von Zeile zu Zeile und schliesst am Ende nur die
            // Tastatur. Gebucht wird allein ueber den Knopf (Spez 3.50).
            onKeyDown={weiterMitEingabetaste}
          >
            {zeilen.map((z, platz) => {
              const abweicht = abweichung(z) !== null
              // Spez 3.78: Bei einem eingeschenkten Getraenk ist ein Stueck
              // ein Glas. Der Hinweis steht unter der Zeile und haengt per
              // aria-describedby am Feld, zwischen dem Satz ueber der Liste
              // und dem Sperrgrund. Bei ganzen Flaschen gibt es ihn nicht.
              const eingeschenkt = z.zeile.glaeserJeFlasche > 1
              const glasHinweisId = `${glasHinweisBasis}-${z.zeile.artikelId}`
              const beschreibung = [
                erklaerungId,
                eingeschenkt ? glasHinweisId : null,
                z.wert === null ? sperrgrundId : null,
              ]
                .filter((id) => id !== null)
                .join(' ')
              return (
                <li
                  key={z.zeile.artikelId}
                  className="flex flex-col gap-1 border-b border-rand py-2"
                >
                  <div className="flex items-center gap-3">
                    {/* Beschriftung je Zeile, sonst hat ein Screenreader
                        zwanzig namenlose Zahlenfelder. */}
                    <label className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                      {/* Bei grosser Schrift rutscht das Feld darunter, wie in
                          der Inventur (Zaehlvorlage.tsx, Spez 3.105). */}
                      <span className="min-w-0 flex-1 basis-24 hyphens-auto wrap-anywhere"><Getraenkename bezeichnung={z.zeile.bezeichnung} groesse={z.zeile.groesse} /></span>
                      <input
                        // EIN TEXTFELD mit Ziffern-Tastatur (Ruling R99): Ein
                        // Zahlenfeld machte aus einer Zwischeneingabe wie "2."
                        // als WERT die leere Zeichenkette, waehrend im Feld
                        // weiter "2." stand — hier waere das eine gesperrte
                        // Zeile ohne erkennbaren Grund. Diese Maske nutzt die
                        // Komponente Ganzzahlfeld NICHT: Sie hat kein <form>
                        // und ein anderes Fehlermuster (ein Sperrgrund am Knopf
                        // statt ein Satz je Feld).
                        type="text"
                        inputMode="numeric"
                        // Zwanzig gleichartige Felder untereinander: Ohne dies
                        // schlaege ein Browser in jedem davon Mengen aus
                        // frueheren Zaehlungen vor.
                        autoComplete="off"
                        enterKeyHint={platz === zeilen.length - 1 ? 'done' : 'next'}
                        // Ruling R33 (analog): Ohne diese beiden bliebe der
                        // gesperrte Knopf fuer eine Verwalterin am Screenreader
                        // eine Sackgasse — sie muesste jedes Feld einzeln
                        // abhoeren, um das eine unlesbare zu finden.
                        aria-invalid={z.wert === null}
                        aria-describedby={beschreibung}
                        // Ruling R48: Waehrend gebucht wird, ist das Feld
                        // gesperrt — wie `beschaeftigt` in den Dialogmasken.
                        // Sonst waere im Flug Getipptes bei Erfolg wortlos weg:
                        // buchen() setzt eingaben auf {} und kommentar auf ''.
                        // Die Wache in nachEingabe() (Ruling R43) bleibt
                        // trotzdem stehen; sie deckt jetzt nur noch, was ueber
                        // die Oberflaeche gar nicht mehr geht. Warum die Felder
                        // gerade grau sind, sagt seit Ruling R92 der Satz ueber
                        // der Liste — genau wie der aus R85 das Fenster des
                        // Nachladens erklaert.
                        //
                        // RULING R86 setzt das ueber das Nachladen fort. Seit
                        // R61 steht die Liste auch danach noch, und zwar mit den
                        // VORGEBUCHTEN Mengen: buchen() hat die Eingaben schon
                        // geleert, der neue Bestand ist aber noch unterwegs. Wer
                        // in diesem Fenster zaehlte, zaehlte in einen Stand
                        // hinein, den der laufende Ladevorgang im naechsten
                        // Moment ersetzt — die Eingabe waere wortlos weg. Der
                        // Satz aus R85 ueber der Liste erklaert das Fenster.
                        disabled={bucht || zustand.laedtNach}
                        // Dieselbe Auskunft fuer das Auge: aria-invalid ist
                        // unsichtbar, und ohne Rand saehe eine sehende Kraft
                        // ebenfalls nur einen gesperrten Knopf und einen Satz
                        // ueber "alle Felder". Die Farbe traegt den Unterschied
                        // nicht allein — der Satz nennt ihn, hier steht nur, WO.
                        className={`ml-auto min-h-touch w-24 rounded-kachel border bg-flaeche px-3 text-right ${
                          z.wert === null ? 'border-gefahr' : 'border-feldrand'
                        }`}
                        value={z.text}
                        onChange={(e) => {
                          const id = z.zeile.artikelId
                          setEingaben({ ...eingaben, [id]: e.target.value })
                          // Wer tippt, hat neu gezaehlt: Die Marke faellt.
                          if (neuZuZaehlen.has(id)) {
                            const rest = new Set(neuZuZaehlen)
                            rest.delete(id)
                            setNeuZuZaehlen(rest)
                          }
                          nachEingabe()
                        }}
                      />
                    </label>
                  </div>
                  {/* Nur an der abweichenden Zeile: Wer die Zahl ueberschrieben
                      hat, sieht sonst nicht mehr, wovon sie abweicht; die Zahl
                      im Satz unten haette dann keinen Bezug mehr. Nach einem
                      Veto steht hier stattdessen die Marke; die Farbe traegt
                      sie nicht allein, der Satz nennt sie. Unter der Zeile und
                      nicht rechts daneben (Spez 3.98): Dort blieben am Telefon
                      124 px fuer eine meist leere Spalte frei. <div>, weil ein <p>
                      am Rechner nach 75 Zeichen endet, weit links vom Feld. */}
                  {neuZuZaehlen.has(z.zeile.artikelId) ? (
                    <div className="text-right text-sm font-medium text-gefahr">{SATZ_NEU_ZAEHLEN}</div>
                  ) : (
                    abweicht && (
                      <div className="text-right text-sm text-text-schwach">
                        {`Erwartet: ${z.zeile.menge} Stück`}
                      </div>
                    )
                  )}
                  {/* Ausserhalb der <label>: darin gehoerte der Satz zum
                      Namen des Feldes. */}
                  {eingeschenkt && (
                    <p id={glasHinweisId} className="text-sm text-text-schwach">
                      <GlaeserZaehlhinweis glaeserJeFlasche={z.zeile.glaeserJeFlasche} />
                    </p>
                  )}
                </li>
              )
            })}
          </ul>

          <label className="flex flex-col gap-1">
            <span>{KOMMENTAR_LABEL}</span>
            <textarea
              // Ruling R24: dieselbe obere Grenze wie die Bedingung in der
              // Datenbank, damit sie beim Tippen sichtbar wird und nicht erst
              // beim Buchen.
              maxLength={500}
              rows={2}
              // Ruling R48, wie bei den Mengenfeldern: Bei Erfolg raeumt
              // buchen() auch den Kommentar weg. Und Ruling R86 ebenso — bis
              // der neue Bestand da ist, gehoert die Maske dem Ladevorgang.
              disabled={bucht || zustand.laedtNach}
              className="rounded-kachel border border-feldrand bg-flaeche p-3"
              value={kommentar}
              onChange={(e) => {
                setKommentar(e.target.value)
                nachEingabe()
              }}
            />
          </label>

          {meldung}

          <div className="flex flex-col gap-2">
            <p className="text-text-schwach">
              {abweichungssatz(abweichende.length, zeilen.length)}
            </p>

            <div className="flex flex-wrap items-center gap-3">
              {/* KEIN <form>: Die Eingabetaste in einem Zahlenfeld schickte
                  sonst am gesperrten Knopf vorbei ab, und der Schutz dagegen
                  waere ein Pfad, den kein Test erreicht. */}
              <Knopf
                type="button"
                betonung="haupt"
                // RULING R84: GESPERRT, ABER NICHT `disabled`.
                //
                // Der Knopf ist nach JEDEM erfolgreichen Buchen gesperrt —
                // die geleerten Eingaben ergeben null Abweichungen (Ruling
                // R21). Mit `disabled` naehme der Browser ihm im selben Zug
                // den Fokus (Focus-Fixup) und truege ihn aus der
                // Tabreihenfolge aus: Wer mit der Tastatur zaehlt, staende
                // nach jedem Buchen wieder am Seitenanfang — genau der
                // Befund, wegen dessen useAsync die Liste ueberhaupt stehen
                // laesst (N9). aria-disabled sagt denselben Zustand an und
                // laesst ihn fokussierbar; gesperrt wird er durch die Wache
                // in buchen().
                //
                // ZWEI ATTRIBUTE UND NICHT EINES, weil es zwei verschiedene
                // Auskuenfte sind: aria-disabled heisst "hier fehlt noch
                // etwas" (der Sperrgrund daneben nennt es), aria-busy heisst
                // "es laeuft gerade". `|| undefined` bei beiden, damit nicht
                // dauerhaft aria-…="false" im Baum steht.
                //
                // DIE MENGENFELDER BLEIBEN `disabled` (Rulings R48/R86): Sie
                // sind nicht der Knopf, dem jemand den Fokus zurueckgegeben
                // hat, und ein Feld, das Eingaben entgegennimmt, die gleich
                // wortlos verschwinden, waere schlimmer als ein gesperrtes.
                aria-disabled={grund !== null || undefined}
                aria-busy={bucht || zustand.laedtNach || undefined}
                // Ruling R33 (analog): Der Knopf sagt selbst nicht, was fehlt.
                // Erst der Verweis auf den Satz macht aus "abgeblendet" eine
                // Auskunft.
                aria-describedby={grund === null ? undefined : sperrgrundId}
                onClick={() => void buchen()}
              >
                Nachzählen buchen
              </Knopf>
              {/* KEIN Hinweis-Kasten: Der Satz gehoert neben seinen Knopf und
                  nicht in einen Rahmen weiter oben.

                  role="status" und NICHT "alert" (Ruling R40). Anders als der
                  Satz am Geldfeld der Artikelmaske (Ruling R33) entsteht
                  dieser nicht erst durch eine Handlung, die sonst stumm
                  endete: Er steht schon im Ruhezustand da — null Abweichungen,
                  leerer Kommentar —, und ein alert wuerde beim blossen Oeffnen
                  der Maske vorgelesen. Das entwertete genau die Meldungen, auf
                  die es ankommt. Der Grund erreicht den Screenreader trotzdem,
                  und zwar ueber das FELD: Es traegt aria-invalid, zeigt ueber
                  aria-describedby auf diesen Satz und ist bedienbar — es liegt
                  also in der Tabreihenfolge, und beim Fokus wird der Grund
                  angesagt.

                  Der gesperrte Knopf zeigt ebenfalls hierher — und seit
                  Ruling R84 wirkt das auf BEIDEN Wegen. Vorher trug er
                  `disabled`, lag damit in gar keiner Tabreihenfolge und war
                  nicht fokussierbar; seine Angabe erreichte nur den Lesemodus
                  des Screenreaders, in dem man die Seite Element fuer Element
                  durchgeht. Mit aria-disabled bleibt er fokussierbar: Der
                  Grund wird jetzt auch angesagt, wenn man ihn antabbt — und
                  das ist der Weg, den jemand nimmt, der buchen will und nicht
                  kann. */}
              {grund !== null && (
                <p id={sperrgrundId} role="status" className="text-sm text-text-schwach">
                  {grund}
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
