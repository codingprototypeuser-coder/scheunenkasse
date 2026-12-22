import { useId } from 'react'
import type { ReactNode } from 'react'
import { centAlsDezimal } from '../lib/money'
import { GELD_SATZ, leseGeldfeld } from './geldwert'
import type { Eingabetastenhinweis } from './eingabetaste'

/**
 * Ein Geldfeld: Text hinein, Cent hinaus.
 *
 * Beim Verlassen wird geparst und der geparste Wert mit `centAlsDezimal`
 * ZURUECKGESCHRIEBEN — nicht mit `formatCent`: Das Feld soll "3,50" zeigen
 * und nicht "3,50 €", sonst waere die eigene Ausgabe beim naechsten Speichern
 * wieder Eingabe. Das Zurueckschreiben ist keine Kosmetik, sondern die
 * Ruecknahme fuer den Grenzfall aus dem Kopfkommentar von money.ts: "3,456"
 * ergibt 345600, und nur weil danach "3456,00" im Feld steht, sieht die
 * Verwalterin es und korrigiert.
 *
 * Bei unlesbarer Eingabe bleibt der TEXT stehen — wer sich vertippt hat, soll
 * sehen, was er getippt hat, statt vor einem geleerten Feld zu sitzen.
 *
 * Seit Etappe 5 hat das Feld zwei Aufrufer — Artikelmaske und
 * Bezahlen-Dialog — und lebt deshalb hier; `disabled` sperrt es, waehrend ein
 * Buchungsversuch laeuft (Ruling R48/R86: Eingabefelder werden gesperrt,
 * Knoepfe nicht).
 *
 * Der Leser `leseGeldfeld`, der Typ `Geldwert` und `GELD_SATZ` wohnen nebenan
 * in geldwert.ts (Ruling R153/R155); diese Datei exportiert nur die
 * Komponente.
 */
export function Geldfeld({
  beschriftung,
  wert,
  fehler,
  onWert,
  onFehler,
  disabled,
  ungueltig = false,
  beschriebenVon,
  className = '',
  erklaerung,
  enterKeyHint,
  vorgelesen,
  children,
}: {
  beschriftung: string
  wert: string
  fehler: string | null
  onWert: (wert: string) => void
  onFehler: (fehler: string | null) => void
  disabled?: boolean
  /**
   * Das Feld ist aus einem Grund unbrauchbar, den der AUFRUFER kennt — etwa
   * „diese Position ist unvollstaendig“ in der Wareneingangsmaske.
   *
   * WARUM ES DAS PROP GIBT (Befund der Durchsicht zu Aufgabe 6, Etappe 9): Ein
   * LEERES Geldfeld ist fuer diese Komponente in Ordnung — `leseGeldfeld('')`
   * ist `{ ok: true, cent: null }`, `verlassen()` ruft also `onFehler(null)`,
   * und „leer“ heisst je nach Aufrufer „kein Preisstand“ (Artikelmaske) oder
   * „Einstandspreis unbekannt“. Fuer die Wareneingangsmaske heisst es dagegen
   * „Zeile unfertig“: Der Sperrgrund am Knopf nennt den Preis, aber die
   * schuldige Zeile trug ohne dieses Prop KEINE Marke — bei vierzig Positionen
   * haette eine Verwalterin am Screenreader alle vierzig Preisfelder abhoeren
   * muessen, um die eine zu finden. Ob ein leeres Feld ein Mangel ist, weiss
   * nur der Aufrufer; deshalb entscheidet er es und nicht diese Komponente.
   *
   * VERODERT mit dem eigenen Fehlerzustand und ersetzt ihn nicht: Ein
   * unlesbarer Betrag bleibt unlesbar, auch wenn der Aufrufer nichts meldet.
   * Weggelassen aendert es nichts — die vier uebrigen Aufrufer bleiben
   * unberuehrt.
   */
  ungueltig?: boolean
  /**
   * Die Kennung des Satzes, der die fremde Ungueltigkeit erklaert. Der EIGENE
   * Fehlersatz gewinnt: Er steht direkt unter dem Feld und ist der genauere
   * („Bitte einen Betrag wie 3,50 eingeben."), waehrend der fremde Satz
   * typischerweise ein Sperrgrund neben dem Knopf ist und von allen Zeilen
   * spricht. Ohne diesen Verweis waere `ungueltig` ein rotes Feld ohne
   * Begruendung — sichtbar, aber stumm.
   */
  beschriebenVon?: string
  /**
   * Zusaetzliche Klassen fuer das Eingabefeld, ANGEHAENGT und nicht ersetzend —
   * dasselbe Muster wie in Knopf.tsx. Die Kasse hebt damit ihr Beruehrungsziel
   * auf `min-h-touch-kasse` (52 px); die Verwaltungsmasken uebergeben nichts
   * und bleiben bei den 44 px, die index.css fuer sie vorsieht.
   *
   * DASS DIE 52 GEWINNEN, entscheidet die Reihenfolge im ERZEUGTEN CSS und
   * nicht die im className-String: Tailwind sortiert `min-h` nach Wert, und
   * `.min-h-touch-kasse` steht dort hinter `.min-h-touch` bei gleicher
   * Spezifitaet (gemessen). Ein Test kann das nicht zusichern — jsdom rechnet
   * kein Layout.
   */
  className?: string
  /**
   * Eine Zeile Klartext unter dem Feld, die sagt, was der Betrag bedeutet. Der
   * Input verweist per aria-describedby darauf: ohne eigenen Fehler nach einem
   * vorhandenen `beschriebenVon`, mit Fehler nach dem Fehlersatz. Ohne das Prop
   * aendert sich nichts.
   */
  erklaerung?: ReactNode
  /**
   * Was die Eingabetaste der Bildschirmtastatur anzeigt (Spez 3.50). Geht
   * unveraendert an das <input>; weggelassen fehlt das Attribut, und das DOM
   * bleibt, wie es war (die Kasse uebergibt nichts). Den Sprung selbst macht
   * nicht das Feld, sondern `weiterMitEingabetaste` am Container.
   */
  enterKeyHint?: Eingabetastenhinweis
  /**
   * Ein Zusatz zum zugaenglichen Namen, der nur vorgelesen wird (Spez 3.54).
   * Auf der Preisseite steht in jeder Zeile ein Feld „Festpreis“; sichtbar
   * reicht das, weil der Name des Getraenks daneben steht. Vorgelesen hiesse
   * aber jedes Feld nur „Festpreis“. Mit `vorgelesen="Pils 0,5 l"` heisst es
   * „Festpreis Pils 0,5 l“, wie die sr-only-Beschriftung in Zaehlvorlage.tsx.
   * Die sichtbare Beschriftung bleibt unveraendert; weggelassen aendert sich
   * am DOM nichts.
   */
  vorgelesen?: string
  children?: ReactNode
}) {
  /**
   * Ruling R33: Der Satz braucht eine Kennung, damit das Eingabefeld ueber
   * aria-describedby auf IHN zeigen kann. Bei zwei unlesbaren Geldfeldern
   * stehen sonst zwei wortgleiche Saetze da, und ein Screenreader sagt nicht,
   * zu welchem Feld welcher gehoert.
   */
  const fehlerId = useId()
  const erklaerungId = useId()
  const hatErklaerung = erklaerung !== undefined && erklaerung !== null && erklaerung !== false
  const verweise =
    [fehler === null ? beschriebenVon : fehlerId, hatErklaerung ? erklaerungId : undefined]
      .filter((id) => id !== undefined)
      .join(' ') || undefined

  /**
   * Ob das Feld als unbrauchbar dasteht — aus eigenem Fehlersatz ODER weil der
   * Aufrufer es meldet. Eine Marke und nicht zwei: Fuer Auge und Screenreader
   * ist „hier stimmt etwas nicht“ eine Auskunft, und zwei Stufen von Rot waeren
   * eine Unterscheidung, die niemand deuten kann. Der UNTERSCHIED steht im
   * Satz, auf den aria-describedby zeigt.
   */
  const markiert = fehler !== null || ungueltig

  function verlassen() {
    const gelesen = leseGeldfeld(wert)
    if (!gelesen.ok) {
      onFehler(GELD_SATZ)
      return
    }
    onFehler(null)
    // Ein leeres Feld bleibt leer; centAlsDezimal(null) gibt ohnehin ''.
    onWert(centAlsDezimal(gelesen.cent))
  }

  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span>
          {beschriftung}
          {/* Das Leerzeichen steht als eigener Textknoten VOR dem versteckten
              Teil und nicht in ihm: Die Namensberechnung schneidet den Text
              eines Kindelements an den Raendern ab, aus „ Pils“ innen wurde
              „GegebenPils“ (gemessen im Test). Sichtbar ist ein Leerzeichen
              am Zeilenende nicht. */}
          {vorgelesen !== undefined && (
            <>
              {' '}
              <span className="sr-only">{vorgelesen}</span>
            </>
          )}
        </span>
        <input
          // Kein type="number": Das Feld nimmt deutsche Schreibweise mit
          // Komma entgegen, und ein Zahlenfeld verwirft sie je nach
          // Gebietsschema des Browsers stillschweigend.
          inputMode="decimal"
          enterKeyHint={enterKeyHint}
          disabled={disabled}
          // Dieselbe Auskunft fuer das Auge: aria-invalid ist unsichtbar, und
          // ohne Rand saehe eine sehende Kraft nur einen gesperrten Knopf und
          // einen Satz, der von „jeder Position“ spricht. Die Farbe traegt den
          // Unterschied nicht allein — der Satz nennt ihn, hier steht nur, WO.
          // Gleiche Schreibweise wie in Zaehlung.tsx und EinkaufNeu.tsx.
          className={`min-h-touch rounded-kachel border bg-flaeche px-3 ${
            markiert ? 'border-gefahr' : 'border-feldrand'
          } ${className}`}
          // Ruling R33: Ohne diese beiden endet "Speichern" fuer eine
          // Verwalterin am Screenreader an einem still gesperrten Knopf, und
          // der Grund steht zwar am Bildschirm, wird aber nie vorgelesen.
          //
          // Der EIGENE Satz gewinnt beim Verweis (siehe `beschriebenVon`);
          // `markiert` deckt dagegen beide Gruende ab.
          aria-invalid={markiert}
          aria-describedby={verweise}
          value={wert}
          onChange={(e) => {
            // Der Satz verschwindet beim Tippen, sonst bliebe die
            // Schaltflaeche gesperrt, obwohl die Eingabe schon stimmt.
            onFehler(null)
            onWert(e.target.value)
          }}
          onBlur={verlassen}
        />
      </label>
      {hatErklaerung && (
        <p id={erklaerungId} className="text-sm text-text-schwach">
          {erklaerung}
        </p>
      )}
      {fehler !== null && (
        // role="alert" und KEIN Hinweis-Kasten: Der Satz gehoert unter sein
        // Feld, nicht in einen zweiten Rahmen daneben — ein Kasten je Feld
        // machte aus einem Tippfehler eine Stoerungsmeldung.
        <p id={fehlerId} role="alert" className="text-sm text-gefahr">
          {fehler}
        </p>
      )}
      {children}
    </div>
  )
}
