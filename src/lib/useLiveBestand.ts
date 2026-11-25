import { useEffect, useRef, useState } from 'react'

/**
 * Der Live-Bestand (N-03): ein Overlay aus Absolutwerten je Getraenk, das die
 * Seiten ueber ihre geladenen Daten legen.
 *
 * DER HOOK KENNT DIE DATENBANK NICHT. Abo und Nachladen kommen als Funktionen
 * herein (aus src/data/bestandLive.ts, an den Client der Seite gebunden) —
 * dasselbe Muster wie useAsync(() => ladeX(client), [client]). lib/ darf
 * data/ nicht importieren; die Seite fuegt beides zusammen.
 *
 * DIE REIHENFOLGE ZWEIER QUELLEN. Das Overlay hat zwei Zufluesse: Ereignisse
 * und das Nachladen beim (Wieder-)Verbinden. Ein Nachladen liest einen
 * Schnappschuss; trifft WAEHREND seines Flugs ein Ereignis ein, ist dieses
 * mindestens so frisch wie der Schnappschuss (gleicher Wert, oder eine
 * spaetere Aenderung). Deshalb zaehlt jedes Ereignis eine laufende Nummer
 * hoch, und der Schnappschuss ueberschreibt nur Getraenke, deren letztes
 * Ereignis vor seinem Start lag.
 *
 * SOLANGE VERBUNDEN, GEWINNT DAS OVERLAY gegen die Seitendaten: Jede Aenderung
 * erzeugt ein Ereignis, das Overlay ist also nie aelter als ein Seitenlauf.
 * OHNE VERBINDUNG gilt das nicht mehr — die Kasse laedt nach jedem Bon neu, und
 * ein altes Overlay verdeckte dann frischere Zahlen. Deshalb wirft der Hook
 * sein Overlay weg, sobald sich `basis` (die Seitendaten) aendert, waehrend
 * keine Verbindung steht. Beim Wiederverbinden laedt er ohnehin neu.
 *
 * KEIN STILLES SCHEITERN, ABER AUCH KEIN LAERM AM TRESEN. Faellt das Abo aus,
 * zeigt die Seite weiter ihre geladenen Zahlen und bleibt voll benutzbar; der
 * Ausfall steht als console.warn da, einmal je Ausfall und nicht je
 * Wiederholungsversuch des Kanals. Eine Anzeige gibt es nicht, weil es keine
 * gibt, die sie spiegeln koennte: Der Verbindungsstatus aus N-05 ist noch
 * nicht gebaut.
 */

export interface LiveBestandHandler {
  /** Ein Ereignis: der neue ABSOLUTE Bestand des Getraenks. */
  beiMenge(artikelId: string, menge: number): void
  /** Das Abo steht (erstmals oder wieder). */
  beiVerbunden(): void
  /** Das Abo ist unterbrochen; `grund` ist fuer die Konsole. */
  beiAusfall(grund: string): void
}

export type Bestandsmengen = ReadonlyMap<string, number>

const LEER: Bestandsmengen = new Map()

export function useLiveBestand(
  abonnieren: (handler: LiveBestandHandler) => () => void,
  ladeMengen: () => Promise<Bestandsmengen>,
  abhaengigkeiten: unknown[],
  basis: unknown,
): Bestandsmengen {
  const [mengen, setMengen] = useState<Bestandsmengen>(LEER)

  // Die Funktionen wechseln bei jedem Rendern ihre Identitaet (Pfeil in der
  // Seite); das Abo haengt an `abhaengigkeiten`, nicht an ihnen. Dasselbe
  // Muster wie `ladenRef` in useAsync.ts, mit derselben Blockform.
  const abonnierenRef = useRef(abonnieren)
  const ladeRef = useRef(ladeMengen)
  /* oxlint-disable react/refs */
  abonnierenRef.current = abonnieren
  ladeRef.current = ladeMengen
  /* oxlint-enable react/refs */

  const verbundenRef = useRef(false)

  useEffect(() => {
    let aktiv = true
    let ausgefallen = false
    let nummer = 0
    const zuletzt = new Map<string, number>()

    const handler: LiveBestandHandler = {
      beiMenge(artikelId, menge) {
        if (!aktiv) return
        nummer += 1
        zuletzt.set(artikelId, nummer)
        setMengen((vorher) => {
          if (vorher.get(artikelId) === menge) return vorher
          const neu = new Map(vorher)
          neu.set(artikelId, menge)
          return neu
        })
      },
      beiVerbunden() {
        if (!aktiv) return
        verbundenRef.current = true
        ausgefallen = false
        // Bei JEDEM Verbinden, auch dem ersten: Zwischen dem Laden der Seite
        // und dem Beitritt zum Kanal kann schon verkauft worden sein.
        const start = nummer
        ladeRef.current().then(
          (frisch) => {
            if (!aktiv) return
            setMengen((vorher) => {
              const neu = new Map(vorher)
              for (const [artikelId, menge] of frisch) {
                if ((zuletzt.get(artikelId) ?? 0) > start) continue
                neu.set(artikelId, menge)
              }
              return neu
            })
          },
          (fehler: unknown) => {
            if (!aktiv) return
            // Folgenlos fuer den Tresen: Die Seite zeigt ihre geladenen Zahlen,
            // und das naechste Ereignis je Getraenk bringt den richtigen Wert.
            console.warn(
              'Live-Bestand: Nachladen nach dem Verbinden gescheitert, es gilt der zuletzt bekannte Stand.',
              fehler,
            )
          },
        )
      },
      beiAusfall(grund) {
        if (!aktiv) return
        verbundenRef.current = false
        if (ausgefallen) return
        ausgefallen = true
        // Der Kanal versucht es selbst erneut; beim Wiederverbinden laedt
        // beiVerbunden nach. Bis dahin bleibt die Seite benutzbar.
        console.warn(
          'Live-Bestand: Verbindung unterbrochen, die Seite zeigt den zuletzt geladenen Stand.',
          grund,
        )
      },
    }

    let abmelden: (() => void) | null = null
    try {
      abmelden = abonnierenRef.current(handler)
    } catch (fehler) {
      // Ohne Abo bleibt die Seite, was sie vor N-03 war: geladen und mit
      // „Neu laden“. Das ist kein Grund, den Tresen anzuhalten.
      console.warn('Live-Bestand: Abo konnte nicht angelegt werden.', fehler)
    }

    return () => {
      // ERST die eigene Abmeldung vermerken, DANN den Kanal schliessen: Das
      // Schliessen meldet CLOSED, und das ist kein Ausfall.
      aktiv = false
      verbundenRef.current = false
      abmelden?.()
      setMengen(LEER)
    }
    // Die Abhaengigkeiten reicht der Aufrufer herein wie bei useAsync.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, abhaengigkeiten)

  // Neue Seitendaten ohne Verbindung: das Overlay ist nicht mehr sicher
  // frischer als sie (Kopfkommentar).
  useEffect(() => {
    if (!verbundenRef.current) setMengen(LEER)
  }, [basis])

  return mengen
}
