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
          setZustand({ phase: 'bereit', daten, fehler: null, laedtNach: false })
        },
        (fehler: unknown) => {
          if (abgebrochen) return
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
      abgebrochen = true
    }
    // laden bewusst nicht in den Abhaengigkeiten, siehe Kommentar oberhalb
    // der Funktion.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [...abhaengigkeiten, zaehler])

  const neuLaden = useCallback(() => {
    setZaehler((z) => z + 1)
  }, [])

  return { ...zustand, neuLaden }
}
