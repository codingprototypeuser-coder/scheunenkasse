import type { InputHTMLAttributes } from 'react'
import { Kalendersymbol } from './Kalendersymbol'
import { DATUM_MAX, istLesbarerDatumswert } from '../lib/datumswert'
import type { Datumsart } from '../lib/datumswert'

/**
 * Das Datumsfeld des Hauses fuer `date` und `datetime-local` (Spezifikation
 * 3.55). Vorher stand dasselbe Markup zwoelfmal in den Seiten, und die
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
 * Den Satz zeigt die Seite, nicht das Feld: Er gehoert ausserhalb des
 * <label>, sonst rutscht er in den Namen des Feldes. Die Seite haengt ihn
 * per `aria-describedby` an, das wie jedes andere Attribut durchgereicht wird.
 *
 * `time` und `month` bleiben nativ und laufen NICHT hierueber: Ohne
 * `appearance-none` behalten sie ihr eigenes Symbol, und mit dem Ersatz
 * bekaemen sie denselben Fehler, den 3.55 behebt.
 */
export function Datumsfeld({
  art,
  wert,
  aufAenderung,
  aufUnlesbar,
  kasse = false,
  huelleKlasse = '',
  className = '',
  onBlur,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'max'> & {
  art: Datumsart
  wert: string
  aufAenderung: (wert: string) => void
  /** true, solange das Feld etwas zeigt, das kein lesbarer Wert ist. */
  aufUnlesbar?: (unlesbar: boolean) => void
  /** 52 px statt 44 px, das Beruehrungsziel am Tresen (N-01). */
  kasse?: boolean
  /** Klassen fuer die Huelle um Feld und Symbol, etwa `flex-1 min-w-0`. */
  huelleKlasse?: string
}) {
  function melde(feld: HTMLInputElement) {
    aufUnlesbar?.(feld.validity.badInput || !istLesbarerDatumswert(feld.value, art))
  }

  return (
    <div className={`relative ${huelleKlasse}`}>
      <input
        {...rest}
        type={art}
        max={DATUM_MAX[art]}
        className={`${kasse ? 'min-h-touch-kasse' : 'min-h-touch'} w-full min-w-0 appearance-none rounded-kachel border border-rand bg-flaeche px-3 pr-9 ${className}`}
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
