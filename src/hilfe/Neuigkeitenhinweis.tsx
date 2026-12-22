import { useEffect, useId, useRef, useState } from 'react'
import { Knopf } from '../components/Knopf'
import { Pfeilsymbol } from '../components/Pfeilsymbol'
import { naechstesBedienbares } from '../lib/fokus'
import { gesehenLesen, gesehenMerken } from './gesehen'
import { NEUIGKEITEN } from './neuigkeiten'
import type { Neuigkeiten as NeuigkeitenDaten } from './neuigkeiten'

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
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm hyphens-auto wrap-anywhere">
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

/** Die Monate fuer '3. Dezember 2026'; reines Nachschlagen, kein Date (keine Zeitzone im Spiel). */
const MONATE = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const

/** 'JJJJ-MM-TT' als '3. Dezember 2026'. */
function alsTag(tag: string): string {
  const [jahr, monat, tagImMonat] = tag.split('-')
  return `${Number(tagImMonat)}. ${MONATE[Number(monat) - 1] ?? monat} ${jahr}`
}

/**
 * Der Inhalt der Karte „Was ist neu“ in der Hilfe (Spezifikation 3.64, als
 * Klappliste seit 3.74): alle Versionen mit Saetzen, die neueste zuerst, jede
 * als eigene Zeile zum Aufklappen. Offen ist zu Beginn nur die neueste; die
 * Liste waechst mit jedem Release, und ganz offen wuerde sie die Karte zur
 * Bleiwueste machen. Versionen ohne Saetze (Wartung) stehen nicht in den
 * Daten und deshalb auch hier nicht.
 *
 * DASSELBE MUSTER WIE DIE SEITE (Hilfe.tsx): `hand` ist, was die Person von
 * Hand geoeffnet hat, und die Suche legt sich als abgeleiteter Filter darueber.
 * Waehrend einer Suche ist jede Version offen, in der MINDESTENS EIN Suchwort
 * steht. Die Karte selbst passt, wenn ALLE Woerter irgendwo in ihr stehen
 * (R145), und die koennen auf verschiedene Versionen verteilt sein; mit „alle
 * Woerter je Version“ bliebe ein hervorgehobener Treffer in einer
 * zugeklappten Zeile verborgen. Beim Leeren der Suche gilt wieder `hand`.
 *
 * KEIN <Hilfekarte> FUER DIE ZEILEN: Die rendert ein h2 und eine id, und die
 * Seite zaehlt jedes h2 als Karte. Hier ein schlichtes <details> mit
 * <summary>, ohne Ueberschrift.
 *
 * ECHO-FILTER wie in Hilfekarte.tsx: `toggle` feuert auch, wenn React `open`
 * von aussen setzt; gemeldet wird nur, was vom Prop abweicht. Reacts onToggle
 * wandert ausserdem durch die Vorfahren: Das Aufklappen einer Zeile ruft auch
 * den Handler der umgebenden Karte, deren `open` sich dabei nicht aendert,
 * und deren Filter laesst es fallen (Hilfe.dom.test.tsx misst das).
 *
 * DER PFEIL HAENGT AN EINER BENANNTEN GRUPPE (`group/version`): Ein schlichtes
 * `group-open:` traefe auch die offene Karte drumherum, und jede Zeile zeigte
 * „offen“, sobald die Karte offen ist.
 */
export function Neuigkeitenliste({
  neuigkeiten = NEUIGKEITEN,
  woerter = [],
}: {
  neuigkeiten?: NeuigkeitenDaten
  /** Die Suchwoerter der Hilfe (suchwoerter()), leer ohne Suche. */
  woerter?: readonly string[]
}) {
  const neueste = neuigkeiten.versionen[0]?.version
  const [hand, setHand] = useState<ReadonlySet<string>>(() => new Set(neueste === undefined ? [] : [neueste]))

  if (neuigkeiten.versionen.length === 0) {
    return <p>Noch keine Neuigkeiten.</p>
  }

  function wechsle(version: string, offen: boolean) {
    setHand((vorher) => {
      if (vorher.has(version) === offen) return vorher
      const nachher = new Set(vorher)
      if (offen) nachher.add(version)
      else nachher.delete(version)
      return nachher
    })
  }

  return (
    <div className="flex flex-col divide-y divide-rand">
      {neuigkeiten.versionen.map((eintrag) => {
        const text = [`Version ${eintrag.version}`, ...eintrag.punkte].join(' ').toLocaleLowerCase('de-DE')
        const getroffen = woerter.some((wort) => text.includes(wort))
        const offen = getroffen || hand.has(eintrag.version)
        return (
          <details
            key={eintrag.version}
            open={offen}
            onToggle={(ereignis) => {
              const jetzt = ereignis.currentTarget.open
              if (jetzt !== offen) wechsle(eintrag.version, jetzt)
            }}
            className="neuigkeit group/version"
          >
            <summary
              className={
                'flex min-h-touch cursor-pointer items-center justify-between gap-3 rounded-kachel py-2 ' +
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer'
              }
            >
              <span>
                <span className="font-medium">Version {eintrag.version}</span>
                <span className="text-text-schwach"> · {alsTag(eintrag.datum)}</span>
              </span>
              <span className="shrink-0 transition-transform group-open/version:rotate-180">
                <Pfeilsymbol offen={false} />
              </span>
            </summary>
            <ul className="mb-3 list-disc space-y-1 pl-5">
              {eintrag.punkte.map((punkt) => (
                <li key={punkt}>{punkt}</li>
              ))}
            </ul>
          </details>
        )
      })}
    </div>
  )
}
