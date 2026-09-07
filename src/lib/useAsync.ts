import { useCallback, useEffect, useRef, useState } from 'react'
import { zuAppError, type AppError } from './errors'

/**
 * Ladezustand einer asynchronen Abfrage an einer Stelle: laedt, bereit oder
 * fehler — nie eine vierte, unbenannte Kombination aus laufenden Feldern, die
 * eine Seite erst selbst zusammensetzen muesste.
 *
 * `laedtNach` steht in ALLEN DREI Zweigen, damit eine Seite es ohne
 * Fallunterscheidung lesen kann. Wahr ist es allein im Zweig 'bereit': Es
 * meldet ein NACHladen, also einen Durchlauf, der auf schon angezeigten Daten
 * aufsetzt. Beim ersten Ladevorgang und im Fehlerfall ist es false — dort
 * sagen 'laedt' und 'fehler' bereits alles.
 */
export type Zustand<T> =
  | { phase: 'laedt'; daten: null; fehler: null; laedtNach: boolean }
  | { phase: 'bereit'; daten: T; fehler: null; laedtNach: boolean }
  | { phase: 'fehler'; daten: null; fehler: AppError; laedtNach: boolean }

const LAEDT = { phase: 'laedt', daten: null, fehler: null, laedtNach: false } as const

/**
 * Laedt `laden()` bei jeder Aenderung von `abhaengigkeiten` neu und liefert
 * Ladezustand, Ergebnis und Fehler an einer Stelle. `neuLaden()` stoesst einen
 * weiteren Durchlauf ohne Aenderung der Abhaengigkeiten an.
 *
 * EIN NACHLADEVORGANG BAUT DIE ANZEIGE NICHT AB (Ruling R61, Befund N9).
 * Solange schon Daten dastehen, bleibt die Phase 'bereit' und die alten Daten
 * bleiben sichtbar, bis die neuen da sind; gemeldet wird der Vorgang ueber
 * `laedtNach`. Vorher setzte dieser Effekt bei JEDEM Durchlauf 'laedt' mit
 * daten null — und weil die Seiten nach jedem Speichern, Loeschen und Buchen
 * `neuLaden()` rufen, baute die Seite dabei ihre Tabelle ab. Der Fokus, den
 * der Dialog gerade auf sein ausloesendes Element zurueckgegeben hatte
 * (Ruling R14 in src/components/Dialog.tsx), fiel mit dem Knopf auf <body>:
 * Wer mit der Tastatur arbeitet, stand nach jeder Aenderung wieder am
 * Seitenanfang.
 *
 * DIE REGEL UNTERSCHEIDET NICHT, WOHER DER DURCHLAUF KOMMT, und ist damit
 * breiter als R61: Sie behaelt die Daten auch bei einem Wechsel der
 * ABHAENGIGKEITEN, waehrend R61 nur vom Nachladen spricht. Folgenlos ist das
 * heute, und zwar nachgesehen und nicht angenommen — alle fuenf Aufrufer
 * uebergeben `[client]` (Bestand, Zaehlung, Artikel, Kategorien,
 * Lieferanten), und der Client wechselt waehrend einer Sitzung nicht; der Fall
 * tritt also gar nicht ein. Bekaeme useAsync einmal eine echte Abhaengigkeit —
 * etwa einen Auswertungszeitraum, den man umschaltet —, staende beim
 * Umschalten die Liste des ALTEN Zeitraums noch da, mit `laedtNach` daneben.
 * Ob das dann richtig ist, ist zu entscheiden und nicht stillschweigend von
 * hier zu erben.
 *
 * Der ERSTE Ladevorgang bleibt 'laedt' — es gibt nichts zu behalten, und eine
 * leere Flaeche waere laut CLAUDE.md ein Fehler. Und ein GESCHEITERTES
 * Nachladen geht wie bisher auf 'fehler' mit daten null: Ein Fehlerkasten
 * ueber einer veralteten Liste waere auf den Verwalterseiten irrefuehrender
 * als der Fehlerkasten allein, weil niemand mehr saehe, welchen Stand die
 * Zeilen darunter haben. Die eine Ausnahme traegt Ruling R131 und steht am
 * Fehlerzweig unten: Ist im Augenblick des Fehlers schon ein Nachholen
 * vorgemerkt, geht der Zustand gleich auf 'laedt' — der Fehlerkasten stuende
 * sonst einen Stapel lang fuer eine Stoerung, die gerade wiederholt wird.
 *
 * `neuLaden()` WAEHREND EINES LAUFENDEN DURCHLAUFS WIRD NACHGEHOLT, NICHT
 * VERWORFEN (Ruling R127; ersetzt den Kern von R102). Es geht kein zweiter
 * gleichzeitiger Durchlauf hinaus — das ist Befund #8 —, aber der Aufruf ist
 * auch nicht weg: Er wird ueber die Referenz `nachholen` vorgemerkt und nach
 * der Ankunft des laufenden Durchlaufs eingeloest, bei Erfolg wie bei Fehler.
 * Mehrere Aufrufe im selben Fenster fallen dabei zu EINEM Nachholen zusammen.
 *
 * `laedtNach` WIRD SYNCHRON GESETZT UND NICHT ERST IM EFFEKT (Ruling R130).
 * Die Marke faellt in demselben Stapel wie der Zaehler — in `neuLaden` und im
 * Erfolgszweig, wo ein vorgemerktes Nachholen sie durchreicht. Lag dazwischen
 * ein Commit, war die Maske darin als untaetig gemeldet, obwohl der naechste
 * Durchlauf schon angestossen war; die ausgeschriebene Begruendung samt dem
 * Weg, auf dem das erreichbar ist, steht an den beiden Stellen selbst.
 *
 * WARUM DIE WACHE HIER SITZT UND NICHT NUR AUF DEN SEITEN: Die Wachen der
 * Seiten (`listeNeuLaden` in der Zaehlung, `beiNeuLaden` in der
 * Bestandsansicht) pruefen `laedtNach` — und das ist allein in der Phase
 * 'bereit' wahr. Beim ERSTEN Ladevorgang und nach einem GESCHEITERTEN
 * Nachladen sehen sie den laufenden Durchlauf also gar nicht, und zwei
 * schnelle Klicks schickten zwei Anfragen hinaus; die Abbruchmarke unten
 * verwirft nur die ueberholte ANTWORT. Die Seitenwachen bleiben als Gurt und
 * fuer `aria-busy`.
 *
 * WARUM NACHHOLEN UND NICHT VERWERFEN: Verworfen traf es nicht nur den
 * Doppelklick, sondern auch das `neuLaden()` NACH einem geglueckten
 * Schreibvorgang. In der Artikelmaske ist genau das erreichbar (der Fall steht
 * in Artikel.dom.test.tsx): Loeschen scheitert mit SK072, der Knopf im
 * Loeschfehler startet ein Nachladen und laesst das Formular offen, die
 * Verwalterin nimmt den Haken "Aktiv" weg und speichert — und die Auffrischung
 * nach dem Schreiben fiele weg. Zurueck kaeme die Antwort des VOR dem
 * Speichern abgeschickten Durchlaufs: Die Liste zeigte den alten Stand, und
 * ein Bearbeiten daraus schriebe ihn still zurueck.
 *
 * DER ENTARTUNGSFALL bleibt derselbe wie unter R102: Antwortet ein Durchlauf
 * nie (ein haengendes Netz ohne Zeitueberschreitung), kommt auch das
 * vorgemerkte Nachholen nie — `neuLaden()` bleibt fuer die Lebensdauer der
 * Komponente ohne sichtbare Folge. Angesagt ist der Zustand weiterhin ueber
 * 'laedt' bzw. `laedtNach`.
 *
 * `durchlaeufe` ZAEHLT BEENDETE DURCHLAEUFE, NICHT EINGETROFFENE DATEN. Die
 * Zahl steigt bei JEDER Ankunft, die dieser Haken verarbeitet — bei Erfolg,
 * bei Fehlschlag und auch bei dem Fehlschlag mit vorgemerktem Nachholen, der
 * oben (R131) gleich auf LAEDT geht. Ein abgebrochener Durchlauf zaehlt nicht
 * mit; seine Antwort wird verworfen, bevor sie irgendetwas setzt.
 *
 * SIE EXISTIERT, WEIL EINE SEITE EINEN AUSFALL SONST NICHT SEHEN KANN. Der
 * Fehlschlag mit Vormerkung setzt die eingefrorene Modulkonstante LAEDT: Kam
 * die Seite aus 'laedt' oder 'fehler', faellt `daten` dabei von null auf null,
 * und weder Phase noch Objektidentitaet noch `laedtNach` aendern sich. Ein
 * Effekt, der an `daten` haengt, laeuft dann GAR NICHT — fuer ihn ist ein
 * ausgefallener Durchlauf von "nichts geschah" nicht zu unterscheiden. Die
 * Kasse merkt sich beim Ablehnen einer Buchung den Stand dieser Zahl und
 * wendet erst die Ankunft eines SPAETEREN Durchlaufs auf ihren Bon an
 * (src/pages/Kasse.tsx, `abDurchlauf`); zaehlte sie stattdessen Ankuenfte ab,
 * verbrauchte der nachgeholte Durchlauf die Zahl des ausgefallenen, und der
 * Bon truege weiter die alten Preise, waehrend "Kassieren" mit einer
 * Begruendung gesperrt bliebe, die nicht mehr stimmt.
 *
 * DAS CLEANUP SETZT `laeuft` NICHT ZURUECK. Der Grund ist die Reihenfolge in
 * React: Cleanup und der naechste Effekt laufen in DEMSELBEN Commit, ohne
 * Rendern dazwischen — es gibt also gar kein Fenster, in dem ein
 * `neuLaden()` eine zurueckgesetzte Marke saehe. Genau deshalb ist die
 * Entscheidung auch NICHT ZUGESICHERT: Eine Mutation, die hier zuruecksetzt,
 * ueberlebte jeden Fall dieses Projekts, und ein Test dafuer muesste einen
 * Augenblick treffen, den React von aussen nicht anbietet. Sie steht hier als
 * die einfachere von zwei gleichwertigen Fassungen (eine Zuweisung weniger),
 * nicht als gemessener Schutz. Beim Abhaengen der Komponente ist die Referenz
 * ohne Belang, sie verschwindet mit ihr.
 *
 * `laden` bekommt hier bewusst KEINEN Platz in der Abhaengigkeitsliste des
 * Effekts, obwohl es eine Funktion ist: Aufrufer schreiben `laden` fast immer
 * inline (`() => ladeIrgendwas(id)`), und eine inline geschriebene
 * Pfeilfunktion hat bei jedem Rendern eine neue Identitaet. Stuende sie in den
 * Abhaengigkeiten, liefe der Effekt nach jedem Rendern erneut, setzte Zustand,
 * das loeste ein weiteres Rendern aus — eine Endlosschleife, die sich als
 * "die Seite laedt dauernd" zeigt und nicht als Absturz. Die jeweils aktuelle
 * Fassung von `laden` wird deshalb ueber eine Referenz gelesen, die bei jedem
 * Rendern aktualisiert wird; der Effekt haengt nur an den ausgebreiteten
 * `abhaengigkeiten` und am Zaehler, den `neuLaden` hochzaehlt.
 */
export function useAsync<T>(
  laden: () => Promise<T>,
  abhaengigkeiten: unknown[],
): Zustand<T> & { neuLaden: () => void; durchlaeufe: number } {
  const [zustand, setZustand] = useState<Zustand<T>>(LAEDT)
  const [zaehler, setZaehler] = useState(0)
  // Siehe den Absatz `durchlaeufe` oberhalb der Funktion. Ein eigener Zustand
  // und nicht aus `zaehler` abgeleitet: `zaehler` zaehlt die STARTS und steht
  // im Erfolgszweig mit Vormerkung schon auf dem naechsten Durchlauf, waehrend
  // die Daten des vorigen im selben Commit ankommen — wer damit rechnete,
  // wendete gerade die veralteten an.
  const [durchlaeufe, setDurchlaeufe] = useState(0)

  const ladenRef = useRef(laden)
  ladenRef.current = laden

  // Ruling R127, siehe oben. `laeuft`: Ist gerade ein Durchlauf unterwegs?
  // `nachholen`: Ist waehrenddessen ein `neuLaden()` gekommen, das nach der
  // Ankunft einzuloesen ist? Referenzen und kein Zustand — beide Werte steuern
  // keine Anzeige, und ein Setzen duerfte hier kein Rendern ausloesen.
  const laeuft = useRef(false)
  const nachholen = useRef(false)

  useEffect(() => {
    let abgebrochen = false

    // Ruling R61, siehe oben. Die Fallunterscheidung liest den bisherigen
    // Zustand ueber die AKTUALISIERUNGSFUNKTION und nicht ueber `zustand`
    // selbst: Stuende `zustand` hier im Rumpf, muesste es in die
    // Abhaengigkeitsliste — und der Effekt liefe nach jedem Setzen erneut,
    // eine Endlosschleife derselben Art, wie sie der Kommentar ueber der
    // Funktion fuer `laden` beschreibt. Eine Referenz daneben waere die
    // zweite Wahrheit ueber denselben Wert.
    setZustand((vorher) => (vorher.phase === 'bereit' ? { ...vorher, laedtNach: true } : LAEDT))

    // Die Fassung von laden fuer GENAU diesen Durchlauf wird synchron beim
    // Ausfuehren des Effekts aus der Referenz gelesen und in einer lokalen
    // Konstante festgehalten. Wuerde stattdessen unten `ladenRef.current()`
    // direkt in der .then-Kette gelesen, laese ein spaeterer Mikrotask die
    // Referenz aus, NACHDEM ein Abhaengigkeitswechsel sie schon auf die naechste
    // Fassung von laden umgestellt hat — dieser Durchlauf riefe dann
    // faelschlich den naechsten laden-Aufruf auf, statt seinen eigenen.
    const ladenJetzt = ladenRef.current

    // Ruling R127: Ab hier laeuft ein Durchlauf. Gesetzt wird VOR der Kette,
    // nicht in ihr — sonst laege zwischen dem Ausfuehren des Effekts und dem
    // Mikrotask ein Fenster, in dem `neuLaden()` einen zweiten gleichzeitigen
    // Durchlauf startete, statt ihn vorzumerken.
    laeuft.current = true

    // Promise.resolve().then(...) statt ladenJetzt() direkt aufzurufen: Wirft
    // laden() SYNCHRON (etwa ein Tippfehler im Aufrufer), faengt ein direkter
    // Aufruf das nicht als Ablehnung, der Fehler faellt aus dem Effekt und
    // landet nie im Zustand — stilles Scheitern durch die Hintertuer. Ueber
    // Promise.resolve() gehoert auch der synchrone Wurf zur selben Kette und
    // damit zum catch unten.
    Promise.resolve()
      .then(() => ladenJetzt())
      .then(
        (daten) => {
          // Die Marke faellt NACH der Abbruchpruefung. Stuende sie davor,
          // loeschte die ueberholte Antwort eines ABGEBROCHENEN Durchlaufs
          // sie, waehrend der neue noch laeuft — und der naechste
          // `neuLaden()` ginge sofort hinaus statt vorgemerkt zu werden.
          if (abgebrochen) return
          laeuft.current = false
          setDurchlaeufe((n) => n + 1)
          // RULING R130, zweite Stelle: `laedtNach` traegt hier den Stand der
          // Vormerkung und nicht pauschal false. Ist ein Nachholen vorgemerkt,
          // startet es im NAECHSTEN Stapel — mit `false` faellt die Marke
          // dazwischen einen Commit lang, und in dem sieht jede Wache eine
          // Maske, die angeblich nichts tut; es ist dasselbe Ein-Commit-
          // Fenster wie in `neuLaden`, nur aus dem Nachholzweig heraus. So
          // bleibt sie durchgehend wahr, bis das Nachholen selbst ankommt.
          // Gelesen wird `nachholen.current` VOR dem Zuruecksetzen darunter.
          setZustand({ phase: 'bereit', daten, fehler: null, laedtNach: nachholen.current })
          // Ruling R127: Das waehrend des Durchlaufs vorgemerkte Nachladen
          // wird jetzt eingeloest — genau einmal, gleich wie viele Aufrufe im
          // Fenster lagen. Beide Setter stehen im selben Mikrotask und damit
          // im selben Stapel: Die Phase bleibt 'bereit', die Liste steht
          // (R61), und gemeldet ist der Vorgang ueber `laedtNach`.
          if (nachholen.current) {
            nachholen.current = false
            setZaehler((z) => z + 1)
          }
        },
        (fehler: unknown) => {
          // Reihenfolge wie im Erfolgszweig, aus demselben Grund.
          if (abgebrochen) return
          laeuft.current = false
          // VOR der Fallunterscheidung darunter und nicht in ihren beiden
          // Zweigen: Der Zweig mit Vormerkung kehrt frueh zurueck, und genau
          // SEINE Ankunft ist die, die eine Seite sonst nirgends sieht.
          setDurchlaeufe((n) => n + 1)
          // Ruling R127 gilt fuer die Ankunft, nicht fuer den Erfolg: Auch ein
          // gescheiterter Durchlauf loest das vorgemerkte Nachladen ein —
          // sonst ginge eine Auffrischung, die nach einem Schreibvorgang
          // faellig war, ausgerechnet an einer Stoerung verloren.
          //
          // RULING R131: Dann aber OHNE Umweg ueber 'fehler'. Vorher wurde
          // erst der Fehlerzustand committet und im naechsten Stapel 'laedt' —
          // der Ladefehler-Kasten mit role="alert" stand einen Stapel lang im
          // Baum, und ein Screenreader sagte eine Stoerung an, die gerade
          // schon wiederholt wird. LAEDT ist hier der richtige Stand und kein
          // Notbehelf: Es ist derselbe, den ein `neuLaden()` aus 'fehler'
          // heraus setzt ("faengt nach einem Fehler wieder bei laedt an"), und
          // auch derselbe, den ein GESCHEITERTES Nachladen erreicht haette —
          // dessen Phase waere ohnehin 'fehler' mit daten null gewesen, also
          // ohne Liste, die hier stehen bleiben koennte (Ruling R61).
          if (nachholen.current) {
            nachholen.current = false
            setZustand(LAEDT)
            setZaehler((z) => z + 1)
            return
          }
          setZustand({
            phase: 'fehler',
            daten: null,
            fehler: zuAppError(fehler),
            laedtNach: false,
          })
        },
      )

    return () => {
      // Abbruchmarke gegen ueberholte Antworten: Wechselt die Abhaengigkeit
      // waehrend ein Ladevorgang laeuft, kommt dessen Antwort moeglicherweise
      // NACH der des neuen Durchlaufs an. Ohne diese Marke wuerde sie den
      // gueltigen Zustand wieder ueberschreiben.
      //
      // `laeuft` wird hier bewusst NICHT zurueckgesetzt (Ruling R127), der
      // Absatz oberhalb der Funktion schreibt aus, warum — und sagt auch, dass
      // das keine zugesicherte Entscheidung ist.
      abgebrochen = true
    }
    // laden bewusst nicht in den Abhaengigkeiten, siehe Kommentar oberhalb
    // der Funktion.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [...abhaengigkeiten, zaehler])

  const neuLaden = useCallback(() => {
    // Ruling R127: Ein Durchlauf, der noch laeuft, bekommt keinen zweiten
    // hinterher — der Aufruf wird aber VORGEMERKT statt verworfen. Die
    // Abbruchmarke im Effekt schuetzt nur vor der ueberholten ANTWORT; die
    // zweite ANFRAGE ginge trotzdem hinaus, und die Wachen der Seiten
    // (laedtNach) sehen die Phase 'laedt' gar nicht. Verwerfen kostete
    // dagegen die Auffrischung nach einem geglueckten Schreibvorgang: Sie
    // faellt oft genau dann an, wenn schon ein Nachladen laeuft.
    if (laeuft.current) {
      nachholen.current = true
      return
    }
    // RULING R130: `laedtNach` faellt SYNCHRON mit dem Zaehler und nicht erst
    // im Effekt. Vorher lag zwischen beidem ein ganzer Commit: Nach einem
    // geglueckten Speichern rendert die Artikelmaske EINEN Commit mit Dialog
    // zu, `beschaeftigt` false, Zaehler+1 — und `laedtNach` noch false. In der
    // passiven Spuelung genau dieses Commits gibt der Dialog den Fokus auf den
    // Zeilenknopf zurueck (Ruling R14 in src/components/Dialog.tsx), und wer
    // die Eingabetaste haelt, trifft mit der Wiederholung diesen Knopf: Seine
    // Wache liest `arbeitet` als false und oeffnet das Formular aus der ALTEN
    // Zeile. Gemessen waren rund 3 ms Fenster, auf main 87 ms.
    //
    // Aktualisierungsfunktion und nur in der Phase 'bereit': `zustand` hier im
    // Rumpf zu lesen zwaenge ihn in die Abhaengigkeiten dieses useCallback,
    // und in 'laedt'/'fehler' bleibt `laedtNach` false, weil die Phase dort
    // schon alles sagt (Ruling R61). Der Effekt setzt es gleich darauf noch
    // einmal — das ist idempotent und bleibt als die Stelle, die auch einen
    // Abhaengigkeitswechsel abdeckt.
    setZustand((vorher) => (vorher.phase === 'bereit' ? { ...vorher, laedtNach: true } : vorher))
    setZaehler((z) => z + 1)
  }, [])

  return { ...zustand, neuLaden, durchlaeufe }
}
