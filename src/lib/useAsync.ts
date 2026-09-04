import { useCallback, useEffect, useRef, useState } from 'react'
import { zuAppError, type AppError } from './errors'

/**
 * Ladezustand einer asynchronen Abfrage an einer Stelle: laedt, bereit oder
 * fehler — nie eine vierte, unbenannte Kombination aus laufenden Feldern, die
 * eine Seite erst selbst zusammensetzen muesste.
 */
export type Zustand<T> =
  | { phase: 'laedt'; daten: null; fehler: null }
  | { phase: 'bereit'; daten: T; fehler: null }
  | { phase: 'fehler'; daten: null; fehler: AppError }

const LAEDT = { phase: 'laedt', daten: null, fehler: null } as const

/**
 * Laedt `laden()` bei jeder Aenderung von `abhaengigkeiten` neu und liefert
 * Ladezustand, Ergebnis und Fehler an einer Stelle. `neuLaden()` stoesst einen
 * weiteren Durchlauf ohne Aenderung der Abhaengigkeiten an.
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
    setZustand(LAEDT)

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
          setZustand({ phase: 'bereit', daten, fehler: null })
        },
        (fehler: unknown) => {
          if (abgebrochen) return
          setZustand({ phase: 'fehler', daten: null, fehler: zuAppError(fehler) })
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
