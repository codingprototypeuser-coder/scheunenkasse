import { useEffect, useId, useRef, useState } from 'react'
import { Knopf } from '../components/Knopf'
import { naechstesBedienbares } from '../lib/fokus'
import { gesehenLesen, gesehenMerken } from './gesehen'
import { NEUIGKEITEN } from './neuigkeiten'
import type { Neuigkeiten as NeuigkeitenDaten } from './neuigkeiten'

/** 'JJJJ-MM-TT' als '02.12.2026'; reines Umstellen, keine Zeitrechnung. */
function alsDatum(tag: string): string {
  const [jahr, monat, tagImMonat] = tag.split('-')
  return `${tagImMonat}.${monat}.${jahr}`
}

/**
 * Der einmalige Hinweis nach einer neuen Version (Spezifikation 3.64): auf der
 * Anmeldeseite und oben in der Hilfe, nie in der Kasse, damit er am Tresen
 * niemanden beim Kassieren stoert.
 *
 * Er zeigt die neueste Version, die Saetze hat, solange dieses Geraet sie
 * (Nummer und Zahl der Saetze) nicht mit „Gelesen“ weggeklickt hat (src/hilfe/gesehen.ts). Er traegt die
 * Punkte selbst, statt auf die Hilfe zu verweisen: Auf der Anmeldeseite ist
 * die Hilfe noch nicht erreichbar.
 *
 * KEINE UEBERSCHRIFT und KEINE Statusregion: Die Hilfe zaehlt jede h2 als
 * Karte und hat schon eine role="status"-Zeile fuer die Suche. Der Kasten ist
 * eine benannte Region (aria-labelledby), die beim Laden nichts ansagt.
 *
 * Daten und Speicher kommen als Props mit Vorgabe herein, damit die Tests
 * nicht an der echten Datei haengen, die der Release umschreibt.
 */
export function Neuigkeitenhinweis({
  neuigkeiten = NEUIGKEITEN,
  lesen = gesehenLesen,
  merken = gesehenMerken,
}: {
  neuigkeiten?: NeuigkeitenDaten
  lesen?: () => string | null
  merken?: (version: string) => void
}) {
  const titelId = useId()
  const [gesehen, setGesehen] = useState(lesen)
  // Nach „Gelesen“ verschwindet der Knopf mit dem Fokus. Das Ziel wird beim
  // Klick bestimmt, solange der Kasten noch im DOM steht, und nach dem Commit
  // fokussiert, wenn er weg ist (src/lib/fokus.ts).
  const kasten = useRef<HTMLElement>(null)
  const fokusZiel = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const ziel = fokusZiel.current
    if (ziel === null) return
    fokusZiel.current = null
    // Nur wenn der Fokus wirklich auf <body> gefallen ist (wie im
    // Installationshinweis): Wer inzwischen woanders steht, bleibt dort.
    if (document.activeElement === null || document.activeElement === document.body) ziel.focus()
  }, [gesehen])
  const neueste = neuigkeiten.versionen[0]
  if (neueste === undefined) return null
  // Nummer UND Zahl der Saetze: Vergibt ein Lauf dieselbe Nummer ein zweites
  // Mal (Runbook 1.3), haengt das Skript neue Saetze an den vorhandenen
  // Abschnitt. Mit der Nummer allein saehe ein Geraet, das sie schon
  // weggeklickt hat, die nachgereichten nie.
  const kennung = `${neueste.version}:${neueste.punkte.length}`
  if (gesehen === kennung) return null

  function gelesen() {
    fokusZiel.current = kasten.current === null ? null : naechstesBedienbares(kasten.current)
    merken(kennung)
    setGesehen(kennung)
  }

  return (
    <section ref={kasten} aria-labelledby={titelId} className="rounded-kachel border border-rand bg-flaeche-2 p-4">
      <p id={titelId} className="font-semibold">
        Neu in Version {neueste.version}
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
        {neueste.punkte.map((punkt) => (
          <li key={punkt}>{punkt}</li>
        ))}
      </ul>
      <div className="mt-4">
        <Knopf type="button" onClick={gelesen}>
          Gelesen
        </Knopf>
      </div>
    </section>
  )
}

/**
 * Der Inhalt der Karte „Was ist neu“ in der Hilfe: alle Versionen mit Saetzen,
 * die neueste zuerst. Versionen ohne Saetze (Wartung) stehen nicht in den
 * Daten und deshalb auch hier nicht.
 */
export function Neuigkeitenliste({ neuigkeiten = NEUIGKEITEN }: { neuigkeiten?: NeuigkeitenDaten }) {
  if (neuigkeiten.versionen.length === 0) {
    return <p>Noch keine Neuigkeiten.</p>
  }
  return (
    <div className="flex flex-col gap-4">
      {neuigkeiten.versionen.map((eintrag) => (
        <div key={eintrag.version}>
          <p className="font-medium">
            Version {eintrag.version} vom {alsDatum(eintrag.datum)}
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {eintrag.punkte.map((punkt) => (
              <li key={punkt}>{punkt}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
