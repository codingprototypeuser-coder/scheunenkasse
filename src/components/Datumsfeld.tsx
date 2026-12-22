import { useEffect, useRef } from 'react'
import type { InputHTMLAttributes } from 'react'
import { Kalendersymbol } from './Kalendersymbol'
import { DATUM_MAX, istLesbarerDatumswert } from '../lib/datumswert'
import type { Kalenderart } from '../lib/datumswert'

/**
 * Das Datumsfeld des Hauses fuer `date`, `datetime-local` und seit 3.69 auch
 * `month` (Spezifikation 3.55). Vorher stand dasselbe Markup zwoelfmal in den Seiten, und die
 * Kopien liefen auseinander: In KassenzettelPruefen fehlte die Breite.
 *
 * Es buendelt, was jedes dieser Felder braucht:
 * - `appearance-none`, damit iOS Safari `width: 100%` beachtet (gemessen am
 *   Geraet, 19.09.2026). Es nimmt dabei das eingebaute Kalendersymbol mit,
 *   deshalb das eigene daneben (Kalendersymbol.tsx).
 * - Die Klasse `kalender-ersatz` an diesem Symbol: index.css legt den
 *   unsichtbaren nativen Indikator genau darunter und blendet das Symbol in
 *   Firefox aus, wo das native Symbol sichtbar bleibt.
 * - `max` (9999-12-31 bzw. 9999-12-31T23:59). Das ist nur ein Gurt, siehe
 *   lib/datumswert.ts.
 * - Die Meldung, ob der Wert lesbar ist (`aufUnlesbar`), beim Tippen UND beim
 *   Verlassen: Ein halb ausgefuelltes Feld feuert kein `change`, erst beim
 *   Verlassen zeigt `validity.badInput` es an (gemessen am 01.12.2026).
 *
 * - Das Zuruecksetzen von aussen (Spezifikation 3.58). Bei einem halb
 *   ausgefuellten Feld ist der React-Wert schon '', ein `wert=''` der Seite
 *   aendert also nichts, React schreibt nichts ins DOM, und die halbe Eingabe
 *   bliebe samt Satz stehen. Deshalb `zuruecksetzen`: Aendert sich dieser
 *   Schluessel, schreibt das Feld `wert` selbst ins DOM (das leert auch die
 *   halbe native Eingabe) und meldet neu. Und aendert sich `wert` von aussen
 *   (etwa „Letzte Woche“), meldet es ebenfalls neu, denn dabei feuert kein
 *   `change`, und der alte Satz bliebe sonst stehen.
 *
 * Den Satz zeigt die Seite, nicht das Feld: Er gehoert ausserhalb des
 * <label>, sonst rutscht er in den Namen des Feldes. Die Seite haengt ihn
 * per `aria-describedby` an, das wie jedes andere Attribut durchgereicht wird.
 *
 * `month` laeuft seit 3.69 hierueber (Issue #152): Chrome auf Android gibt
 * dem nativen Monatsfeld eine feste Breite von 160 px, die das Strecken im
 * Label aufhebt; „November 2026“ war abgeschnitten. Und iOS Safari zeigt am
 * Monatsfeld kein Symbol. `w-full` behebt das eine, das Ersatzsymbol das
 * andere; index.css legt auch den Monatsindikator unter das Symbol (gemessen
 * im Android-Emulator, Chrome 124: 160 px vorher, 328 px nachher, Tipp aufs
 * Symbol oeffnet „Monat festlegen“).
 *
 * `time` bleibt nativ und laeuft NICHT hierueber.
 */
function istUnlesbar(feld: HTMLInputElement, art: Kalenderart): boolean {
  return feld.validity.badInput || !istLesbarerDatumswert(feld.value, art)
}

export function Datumsfeld({
  art,
  wert,
  aufAenderung,
  aufUnlesbar,
  kasse = false,
  rot = false,
  huelleKlasse = '',
  className = '',
  onBlur,
  zuruecksetzen,
  max,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'max'> & {
  art: Kalenderart
  /** Engere Grenze als der Gurt aus DATUM_MAX, etwa der Vormonat. */
  max?: string
  wert: string
  aufAenderung: (wert: string) => void
  /** true, solange das Feld etwas zeigt, das kein lesbarer Wert ist. */
  aufUnlesbar?: (unlesbar: boolean) => void
  /** 52 px statt 44 px, das Beruehrungsziel am Tresen (N-01). */
  kasse?: boolean
  /** Roter Rand; `aria-invalid` und den Satz dazu gibt die Seite. */
  rot?: boolean
  /** Klassen fuer die Huelle um Feld und Symbol, etwa `flex-1 min-w-0`. */
  huelleKlasse?: string
  /** Aendert sich dieser Schluessel, leert das Feld eine halbe Eingabe (3.58). */
  zuruecksetzen?: number
}) {
  const feldRef = useRef<HTMLInputElement>(null)
  // Die juengsten Props fuer die Effekte unten, ohne sie an jede neue
  // Pfeilfunktion der Seite zu haengen. Steht vor ihnen und laeuft deshalb
  // zuerst.
  const aktuell = useRef({ aufUnlesbar, wert, art })
  useEffect(() => {
    aktuell.current = { aufUnlesbar, wert, art }
  })

  function melde(feld: HTMLInputElement) {
    aufUnlesbar?.(istUnlesbar(feld, art))
  }

  // Ein neuer Wert von aussen feuert kein `change`; neu melden (3.58).
  useEffect(() => {
    const feld = feldRef.current
    if (feld !== null) aktuell.current.aufUnlesbar?.(istUnlesbar(feld, art))
  }, [wert, art])

  // Zuruecksetzen von aussen (3.58): `wert` selbst ins DOM, auch wenn React
  // keinen Unterschied sieht. Nicht beim Einhaengen.
  const ersterLauf = useRef(true)
  useEffect(() => {
    if (ersterLauf.current) {
      ersterLauf.current = false
      return
    }
    const feld = feldRef.current
    if (feld === null) return
    feld.value = aktuell.current.wert
    aktuell.current.aufUnlesbar?.(istUnlesbar(feld, aktuell.current.art))
  }, [zuruecksetzen])

  return (
    <div className={`relative ${huelleKlasse}`}>
      <input
        {...rest}
        ref={feldRef}
        type={art}
        max={max ?? DATUM_MAX[art]}
        className={`${kasse ? 'min-h-touch-kasse' : 'min-h-touch'} w-full min-w-0 appearance-none rounded-kachel border ${rot ? 'border-gefahr' : 'border-feldrand'} bg-flaeche px-3 pr-9 ${className}`}
        value={wert}
        onChange={(e) => {
          aufAenderung(e.target.value)
          melde(e.currentTarget)
        }}
        onBlur={(e) => {
          melde(e.currentTarget)
          onBlur?.(e)
        }}
      />
      <span className="kalender-ersatz pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
        <Kalendersymbol />
      </span>
    </div>
  )
}
