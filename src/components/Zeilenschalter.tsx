import { Aufklappknopf } from './Aufklappknopf'
import { Pfeilsymbol } from './Pfeilsymbol'

/**
 * Der Schalter einer Zeile in einer `kompaktliste` (index.css, Spez 3.99):
 * unter 48rem unsichtbar ueber der ganzen Zeile, zu sehen ist nur der Pfeil.
 * Darueber gibt es ihn nicht, dort steht alles in den Spalten.
 *
 * Er steht als erstes Kind in der Zelle „Aktionen“ und nicht in der Namens-
 * zelle: Sonst hiesse diese fuer einen Screenreader „Pils Pils: Einzelheiten“.
 * Ausnahme ist NutzerZeile, wo vor „Aktionen“ schon Felder stehen.
 */
export function Zeilenschalter({
  name,
  offen,
  steuert,
  onClick,
}: {
  name: string
  offen: boolean
  /** Die ids der Zellen, die der Schalter zeigt. */
  steuert: string
  onClick: () => void
}) {
  return (
    <Aufklappknopf
      offen={offen}
      steuert={steuert}
      symbol={<Pfeilsymbol offen={offen} />}
      aria-label={name}
      className="aufklappen text-text-schwach md:hidden"
      onClick={onClick}
    />
  )
}
