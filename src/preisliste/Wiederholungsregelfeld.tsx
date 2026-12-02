import { useId, useState } from 'react'
import { Ganzzahlfeld } from '../components/Ganzzahlfeld'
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
    <fieldset className="flex flex-col gap-3">
      <legend id={gruppenId} className="font-medium">
        Wiederholt sich
      </legend>
      <div role="group" aria-labelledby={gruppenId} className="flex flex-wrap gap-3">
        {WOCHENTAGE.map((tag) => (
          <label key={tag.wert} className="flex items-center gap-1">
            <input
              type="checkbox"
              className="accent-primaer"
              checked={wochentage.includes(tag.wert)}
              onChange={() => schalte(tag.wert)}
            />
            <span>{tag.name}</span>
          </label>
        ))}
      </div>
      <label className="flex flex-col gap-1">
        <span>Beginn</span>
        <input
          type="time"
          // w-full: Chrome auf Android gibt type="time" sonst feste 160 px,
          // die das Strecken im Label aufheben (Spez 3.69, wie das Monatsfeld).
          className="min-h-touch w-full min-w-0 rounded-kachel border border-rand bg-flaeche px-3"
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
    </fieldset>
  )
}
