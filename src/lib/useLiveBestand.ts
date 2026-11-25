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
 * DREI QUELLEN, EINE ORDNUNG. Die Zahl einer Zeile kommt aus einem Ereignis,
 * aus dem Nachladen beim (Wieder-)Verbinden oder aus der Ladung der Seite
 * selbst (`basis`). Ein Lesevorgang liest einen Schnappschuss; trifft WAEHREND
 * seines Flugs ein Ereignis ein, ist dieses mindestens so frisch wie der
 * Schnappschuss (gleicher Wert, oder eine spaetere Aenderung). Deshalb zieht
 * jeder Vorgang eine Nummer aus EINEM Takt: jedes Ereignis, jeder Start eines
 * Nachladens und jeder Start einer Seitenladung (`laedt` wird wahr). Die
 * Regel ist fuer alle gleich: Was nach dem Start eines Lesevorgangs kam,
 * ueberlebt dessen Antwort; was vorher kam, ersetzt sie.
 *
 * DAS GILT AUCH BEI STEHENDER VERBINDUNG. Ein Kanal kann tot sein, bevor er
 * es meldet (Tablet aus dem Schlaf, die Kasse laedt beim Aufwachen neu), und
 * dann muss „Neu laden“ die Zahl richten koennen. Ein Overlay, das jede
 * Seitenladung schluege, machte genau das unmoeglich.
 *
 * KEIN STILLES SCHEITERN, ABER AUCH KEIN LAERM AM TRESEN. Faellt das Abo aus,
 * zeigt die Seite weiter ihre geladenen Zahlen und bleibt voll benutzbar; der
 * Ausfall steht als console.warn da, einmal je Ausfall und nicht je
 * Wiederholungsversuch des Kanals. Dazu gibt der Hook den Zustand des Abos
 * heraus (`abo`): 'verbindet' bis zum ersten SUBSCRIBED, 'live' solange es
 * steht, 'unterbrochen' nach einem Ausfall oder wenn das Abo gar nicht erst
 * angelegt werden konnte. Daraus macht src/lib/verbindungshinweis.ts den
 * ruhigen Hinweis aus N-05; der Hook selbst zeigt nichts an.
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

/** Der Zustand des Abos, fuer den Verbindungshinweis (N-05). */
export type AboStatus = 'verbindet' | 'live' | 'unterbrochen'

export interface LiveBestand {
  mengen: Bestandsmengen
  abo: AboStatus
}

const LEER: Bestandsmengen = new Map()

export function useLiveBestand(
  abonnieren: (handler: LiveBestandHandler) => () => void,
  ladeMengen: () => Promise<Bestandsmengen>,
  abhaengigkeiten: unknown[],
  basis: unknown,
  laedt: boolean,
): LiveBestand {
  const [mengen, setMengen] = useState<Bestandsmengen>(LEER)
  const [abo, setAbo] = useState<AboStatus>('verbindet')

  // Die Funktionen wechseln bei jedem Rendern ihre Identitaet (Pfeil in der
  // Seite); das Abo haengt an `abhaengigkeiten`, nicht an ihnen. Dasselbe
  // Muster wie `ladenRef` in useAsync.ts, mit derselben Blockform.
  const abonnierenRef = useRef(abonnieren)
  const ladeRef = useRef(ladeMengen)
  /* oxlint-disable react/refs */
  abonnierenRef.current = abonnieren
  ladeRef.current = ladeMengen
  /* oxlint-enable react/refs */

  // Der Takt und, je Getraenk, die Nummer des Vorgangs, der den Wert im
  // Overlay gesetzt hat. Refs, weil Abo und Seitenladung ihn teilen.
  const taktRef = useRef(0)
  const zuletztRef = useRef(new Map<string, number>())
  const ladeStartRef = useRef<number | null>(null)
  // Der Start der zuletzt ANGEKOMMENEN Seitenladung. Ein Nachladen, das
  // davor begann, liest einen aelteren Schnappschuss als die Seite schon
  // zeigt, auch wenn seine Antwort erst danach eintrifft. `zuletzt` kann das
  // nicht sagen: Die Seitenladung hat ihre Eintraege dort geloescht.
  const basisGrenzeRef = useRef(0)
  const laedtRef = useRef(laedt)
  /* oxlint-disable react/refs */
  laedtRef.current = laedt
  /* oxlint-enable react/refs */

  useEffect(() => {
    let aktiv = true
    let ausgefallen = false
    const zuletzt = zuletztRef.current
    const takt = () => ++taktRef.current

    const handler: LiveBestandHandler = {
      beiMenge(artikelId, menge) {
        if (!aktiv) return
        zuletzt.set(artikelId, takt())
        setMengen((vorher) => {
          if (vorher.get(artikelId) === menge) return vorher
          const neu = new Map(vorher)
          neu.set(artikelId, menge)
          return neu
        })
      },
      beiVerbunden() {
        if (!aktiv) return
        ausgefallen = false
        setAbo('live')
        // Bei JEDEM Verbinden, auch dem ersten: Zwischen dem Laden der Seite
        // und dem Beitritt zum Kanal kann schon verkauft worden sein.
        const start = takt()
        ladeRef.current().then(
          (frisch) => {
            if (!aktiv) return
            // Aelter als die Seitendaten: ganz verwerfen. Was seit dem Start
            // per Ereignis kam, steht ohnehin schon im Overlay.
            if (start < basisGrenzeRef.current) return
            // Ausserhalb des Updaters entschieden: Die Nummern stehen JETZT
            // fest, ein spaeteres Ereignis reiht seinen Updater dahinter ein.
            const uebernehmen: Array<[string, number]> = []
            for (const [artikelId, menge] of frisch) {
              if ((zuletzt.get(artikelId) ?? 0) > start) continue
              zuletzt.set(artikelId, start)
              uebernehmen.push([artikelId, menge])
            }
            setMengen((vorher) => {
              const neu = new Map(vorher)
              for (const [artikelId, menge] of uebernehmen) neu.set(artikelId, menge)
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
        // Vor der Entprellung unten: Der Zustand ist bei jeder Meldung
        // derselbe, nur die Konsole soll ihn einmal je Ausfall hoeren.
        setAbo('unterbrochen')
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
      // Ohne Abo laufen die Zahlen nicht mit; das sagt der Hinweis (N-05).
      // Ueber beiAusfall, das den Zustand VOR seiner Entprellung setzt: Mit
      // `ausgefallen` schon wahr bleibt es bei der einen Warnung oben.
      ausgefallen = true
      handler.beiAusfall('Abo nicht angelegt')
    }

    return () => {
      // ERST die eigene Abmeldung vermerken, DANN den Kanal schliessen: Das
      // Schliessen meldet CLOSED, und das ist kein Ausfall.
      aktiv = false
      abmelden?.()
      zuletzt.clear()
      setMengen(LEER)
      // Ein neues Abo (anderer Client) beginnt wieder beim Verbinden.
      setAbo('verbindet')
    }
    // Die Abhaengigkeiten reicht der Aufrufer herein wie bei useAsync.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, abhaengigkeiten)

  // Eine Seitenladung beginnt: ihren Start im Takt vermerken. Der Effekt
  // laeuft kurz NACH dem echten Start; ein Ereignis in dieser Luecke gilt
  // dadurch als spaeter und ueberlebt — das ist nach der Regel oben harmlos,
  // es ist mindestens so frisch wie die Antwort.
  useEffect(() => {
    if (laedt) ladeStartRef.current = ++taktRef.current
  }, [laedt])

  // Ihre Antwort kommt an: alles, was vor ihrem Start gesetzt wurde, weicht
  // den Seitendaten. Ohne vermerkten Start (sollte nicht vorkommen) weicht
  // alles bis jetzt. Laeuft schon die naechste Ladung (useAsync holt einen
  // vorgemerkten Aufruf sofort nach), beginnt deren Takt hier.
  useEffect(() => {
    if (basis === null || basis === undefined) return
    const grenze = ladeStartRef.current ?? ++taktRef.current
    if (grenze > basisGrenzeRef.current) basisGrenzeRef.current = grenze
    ladeStartRef.current = laedtRef.current ? ++taktRef.current : null
    const zuletzt = zuletztRef.current
    const weg: string[] = []
    for (const [artikelId, nummer] of zuletzt) if (nummer < grenze) weg.push(artikelId)
    if (weg.length === 0) return
    for (const artikelId of weg) zuletzt.delete(artikelId)
    setMengen((vorher) => {
      const neu = new Map(vorher)
      for (const artikelId of weg) neu.delete(artikelId)
      return neu
    })
  }, [basis])

  return { mengen, abo }
}
