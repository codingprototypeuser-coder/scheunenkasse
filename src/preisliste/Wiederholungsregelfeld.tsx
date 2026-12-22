import { useId, useState } from 'react'
import { Ganzzahlfeld } from '../components/Ganzzahlfeld'
import { WAHLFLAECHE } from '../components/wahlflaeche'
import { GANZZAHL_SATZ, leseGanzzahl } from '../lib/ganzzahl'
import type { Wiederholungsregel } from './typen'
import { WOCHENTAGE } from './typen'

/**
 * Die Wiederholungsregel als Formular (F-41): Wochentage, Beginn, Dauer in
 * Minuten. Meldet `null`, solange kein Wochentag gewaehlt ist — eine Regel
 * ohne Wochentag traefe nie und ist am Server ohnehin unzulaessig
 * (private.wiederholungsregel_gueltig).
 *
 * DAUER UEBER Ganzzahlfeld/leseGanzzahl, NICHT ueber ein rohes <input> mit
 * Number.parseInt (Ganzzahl-Konvention des Hauses, Befund N6, Ruling
 * R62/R99): `Number.parseInt` liest so weit es kann und wirft den Rest weg —
 * "2.5" wuerde still zu 2, "420abc" still zu 420. Ganzzahlfeld zeigt
 * stattdessen GANZZAHL_SATZ, solange der Text keine ganze Zahl ist. Die
 * Wertegrenze 1 bis 1440 zieht bewusst nicht dieses Feld, sondern der Server
 * (23514, siehe speicherePreisliste in src/data/preisliste.ts) — ein
 * doppelt gefuehrtes Limit hier waere eine zweite Umsetzung derselben Regel.
 */
const BEGINN_UNLESBAR = '„Beginn“ ist keine vollständige Uhrzeit. Bitte Stunde und Minute eintragen.'

export function Wiederholungsregelfeld({
  regel,
  onRegel,
}: {
  regel: Wiederholungsregel | null
  onRegel: (regel: Wiederholungsregel | null) => void
}) {
  const [wochentage, setWochentage] = useState<number[]>(regel?.wochentage ?? [])
  const [start, setStart] = useState(regel?.start ?? '')
  const [dauerText, setDauerText] = useState(regel?.dauerMinuten !== undefined ? String(regel.dauerMinuten) : '')
  const [dauerFehler, setDauerFehler] = useState<string | null>(null)
  // Spez 3.59: Eine halbe Uhrzeit liefert value '' und feuert kein Ereignis;
  // erst beim Verlassen steht validity.badInput (wie beim Datumsfeld, 3.55).
  // Ohne diesen Satz blieb die Regel still unvollstaendig.
  const [startUnlesbar, setStartUnlesbar] = useState(false)
  const gruppenId = useId()
  const startFehlerId = useId()
  const grundId = useId()

  // Was der Regel noch fehlt (Spez 3.104, wie fensterGrund in
  // Preislisten.tsx): Bis dahin blieb „Speichern“ grau, ohne dass dastand,
  // warum. Ein unlesbarer Wert hat seinen eigenen Satz am Feld.
  const leereFelder = [
    start === '' && !startUnlesbar ? '„Beginn“' : null,
    dauerText.trim() === '' ? '„Dauer in Minuten“' : null,
  ].filter((name) => name !== null)
  const grund = [
    wochentage.length === 0 ? 'Bitte mindestens einen Wochentag wählen.' : null,
    leereFelder.length > 0 ? `Bitte ${leereFelder.join(' und ')} eintragen.` : null,
  ]
    .filter((satz) => satz !== null)
    .join(' ')

  function melde(naechsteWochentage: number[], naechsterStart: string, naechsterDauerText: string) {
    const dauer = leseGanzzahl(naechsterDauerText.trim())
    if (naechsteWochentage.length === 0 || naechsterStart === '' || dauer === null) {
      onRegel(null)
      return
    }
    onRegel({ wochentage: [...naechsteWochentage].sort((a, b) => a - b), start: naechsterStart, dauerMinuten: dauer })
  }

  function schalte(tag: number) {
    const naechste = wochentage.includes(tag) ? wochentage.filter((w) => w !== tag) : [...wochentage, tag]
    setWochentage(naechste)
    melde(naechste, start, dauerText)
  }

  // Leer ist hier kein Fehler (die Regel bleibt dann unvollstaendig, siehe
  // melde), nur ein unlesbarer Text ist einer — dasselbe Muster wie das
  // Suchfeld in Bons.tsx.
  function pruefeDauer(text: string): string | null {
    return text.trim() === '' || leseGanzzahl(text.trim()) !== null ? null : GANZZAHL_SATZ
  }

  return (
    <fieldset aria-describedby={grund === '' ? undefined : grundId} className="flex min-w-0 flex-col gap-3">
      <legend id={gruppenId} className="font-medium">
        Wiederholt sich
      </legend>
      {/* Am Telefon gleich breite Spalten: zwei ab 360 px, darunter und bei
          grosser Schrift eine. Frei umbrechend standen kurze und lange Namen
          in jeder Reihe anders. */}
      <div
        role="group"
        aria-labelledby={gruppenId}
        className="flex flex-wrap gap-3 max-md:grid max-md:grid-cols-[repeat(auto-fit,minmax(min(100%,8.25rem),1fr))] max-md:gap-2"
      >
        {WOCHENTAGE.map((tag) => (
          <label key={tag.wert} className={`${WAHLFLAECHE} max-md:border-rand md:min-h-0 md:gap-1`}>
            <input
              type="checkbox"
              className="accent-primaer"
              checked={wochentage.includes(tag.wert)}
              onChange={() => schalte(tag.wert)}
            />
            {/* -mr-2: „Donnerstag“ passt so auch fett in die halbe Breite bei
                360 px; erst bei sehr grosser Schrift bricht der Name um. */}
            <span className="min-w-0 wrap-anywhere max-md:-mr-2">{tag.name}</span>
          </label>
        ))}
      </div>
      <label className="flex flex-col gap-1">
        <span>Beginn</span>
        <input
          type="time"
          // w-full: Chrome auf Android gibt type="time" sonst feste 160 px,
          // die das Strecken im Label aufheben (Spez 3.69, wie das Monatsfeld).
          className="min-h-touch w-full min-w-0 rounded-kachel border border-feldrand bg-flaeche px-3"
          value={start}
          aria-invalid={startUnlesbar || undefined}
          aria-describedby={startUnlesbar ? startFehlerId : undefined}
          onChange={(e) => {
            setStart(e.target.value)
            setStartUnlesbar(e.target.validity.badInput)
            melde(wochentage, e.target.value, dauerText)
          }}
          onBlur={(e) => setStartUnlesbar(e.target.validity.badInput)}
        />
      </label>
      {startUnlesbar && (
        <p id={startFehlerId} role="alert" className="text-sm text-gefahr">
          {BEGINN_UNLESBAR}
        </p>
      )}
      <Ganzzahlfeld
        beschriftung="Dauer in Minuten"
        wert={dauerText}
        fehler={dauerFehler}
        onWert={(text) => {
          setDauerText(text)
          melde(wochentage, start, text)
        }}
        onFehler={setDauerFehler}
        pruefe={pruefeDauer}
      />
      {grund !== '' && (
        <p id={grundId} className="text-sm text-text-schwach">
          {grund}
        </p>
      )}
    </fieldset>
  )
}
