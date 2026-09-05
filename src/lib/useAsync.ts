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
 * Zeilen darunter haben.
 *
 * `neuLaden()` IGNORIERT AUFRUFE, SOLANGE EIN DURCHLAUF LAEUFT (Ruling R102,
 * Befund #8). Die Wachen der Seiten (`listeNeuLaden` in der Zaehlung,
 * `beiNeuLaden` in der Bestandsansicht) pruefen `laedtNach` — und das ist
 * allein in der Phase 'bereit' wahr. Beim ERSTEN Ladevorgang und nach einem
 * GESCHEITERTEN Nachladen sehen sie den laufenden Durchlauf also gar nicht,
 * und zwei schnelle Klicks schickten zwei Anfragen hinaus; die Abbruchmarke
 * unten verwirft nur die ueberholte ANTWORT. Die Referenz `laeuft` schliesst
 * die Luecke fuer jeden Durchlauf, gleich woher er kommt. Die Seitenwachen
 * bleiben als Gurt und fuer `aria-busy`.
 *
 * DAS CLEANUP SETZT `laeuft` NICHT ZURUECK, und das ist Absicht: Es laeuft
 * genau dann, wenn die Abhaengigkeiten wechseln oder der Zaehler hochzaehlt —
 * also unmittelbar bevor der NAECHSTE Effekt startet und die Referenz selbst
 * wieder setzt. Ein Zuruecksetzen dazwischen oeffnete ein Fenster, in dem
 * `neuLaden()` durchkaeme, obwohl gleich ohnehin ein neuer Durchlauf beginnt —
 * genau der doppelte Aufruf, den R102 verhindert. Beim Abhaengen der
 * Komponente ist die Referenz ohne Belang, sie verschwindet mit ihr.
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
): Zustand<T> & { neuLaden: () => void } {
  const [zustand, setZustand] = useState<Zustand<T>>(LAEDT)
  const [zaehler, setZaehler] = useState(0)

  const ladenRef = useRef(laden)
  ladenRef.current = laden

  // Ruling R102, siehe oben: Laeuft gerade ein Durchlauf? Eine Referenz und
  // kein Zustand — der Wert steuert keine Anzeige, und ein Setzen duerfte hier
  // kein Rendern ausloesen.
  const laeuft = useRef(false)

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

    // Ruling R102: Ab hier laeuft ein Durchlauf. Gesetzt wird VOR der Kette,
    // nicht in ihr — sonst laege zwischen dem Ausfuehren des Effekts und dem
    // Mikrotask ein Fenster, in dem `neuLaden()` durchkaeme.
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
          if (abgebrochen) return
          laeuft.current = false
          setZustand({ phase: 'bereit', daten, fehler: null, laedtNach: false })
        },
        (fehler: unknown) => {
          if (abgebrochen) return
          laeuft.current = false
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
      // `laeuft` wird hier bewusst NICHT zurueckgesetzt (Ruling R102), der
      // Absatz oberhalb der Funktion schreibt aus, warum.
      abgebrochen = true
    }
    // laden bewusst nicht in den Abhaengigkeiten, siehe Kommentar oberhalb
    // der Funktion.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [...abhaengigkeiten, zaehler])

  const neuLaden = useCallback(() => {
    // Ruling R102: Ein Durchlauf, der noch laeuft, bekommt keinen zweiten
    // hinterher. Die Abbruchmarke im Effekt schuetzt nur vor der ueberholten
    // ANTWORT; die zweite ANFRAGE ginge trotzdem hinaus. Die Wachen der Seiten
    // (laedtNach) sehen die Phase 'laedt' nicht — diese hier sieht jeden
    // Durchlauf.
    if (laeuft.current) return
    setZaehler((z) => z + 1)
  }, [])

  return { ...zustand, neuLaden }
}
