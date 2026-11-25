import type { ReactNode } from 'react'
import { Hinweis } from '../components/Hinweis'
import { Kalendersymbol } from '../components/Kalendersymbol'
import { Knopf } from '../components/Knopf'

/**
 * Das Formular „Einschalten bis …“ (F-43): Fehlersatz, ein frei belegbarer
 * Platz darueber, das Feld „Gilt bis“ und das Knopfpaar Einschalten und
 * Abbrechen. Gebraucht in der Verwaltung (pages/verwaltung/Preislisten.tsx,
 * je Zeile) und an der Kasse (Ergaenzung 3.10, mit der Listenwahl im Platz
 * `children`).
 *
 * NUR DARSTELLUNG: Das Formular kennt weder Client noch Sitzung (Schichtung,
 * CLAUDE.md: src/preisliste/ importiert components/ und lib/). Was eingetragen
 * wird, gehoert der aufrufenden Seite; sie fuehrt `giltBis`, ruft
 * setzeUebersteuerung und meldet `laeuft` und `fehler` zurueck.
 *
 * „Gilt bis“ STEHT LEER, wenn der Dialog aufgeht, an beiden Stellen gleich:
 * Wer Festpreise einschaltet, soll das Ende bewusst setzen, statt einen
 * vorgeschlagenen Zeitpunkt blind zu bestaetigen.
 */
export function Einschaltformular({
  fehler,
  giltBis,
  onGiltBis,
  laeuft,
  bereit = true,
  onEinschalten,
  onAbbrechen,
  knopfKlasse = '',
  children,
}: {
  /** Der Satz eines gescheiterten Einschaltens, unveraendert angezeigt. */
  fehler: string | null
  /** Der Wert des Feldes im Format von datetime-local. */
  giltBis: string
  onGiltBis: (wert: string) => void
  /** Laeuft das Einschalten gerade? Dann sind beide Knoepfe gesperrt. */
  laeuft: boolean
  /**
   * Was die Seite ausserdem verlangt, bevor eingeschaltet werden darf: das
   * eigene Profil (Verwaltung) oder eine gewaehlte Liste (Kasse).
   */
  bereit?: boolean
  onEinschalten: () => void
  onAbbrechen: () => void
  /**
   * Zusaetzliche Klassen fuer Feld und Knoepfe, etwa `min-h-touch-kasse` am
   * Tresen (52 px statt 44 px, N-01), wie bei Rueckfrage.
   */
  knopfKlasse?: string
  /** Was ueber dem Feld steht: ein Sachstand oder die Listenwahl. */
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-4">
      {fehler !== null && (
        <Hinweis art="fehler" titel="Die Liste wurde nicht eingeschaltet"><p>{fehler}</p></Hinweis>
      )}
      {children}
      <label className="flex flex-col gap-1">
        <span>Gilt bis</span>
        {/* `appearance-none`: iOS Safari nimmt dabei das eingebaute
            Kalendersymbol mit (gemessen an Einkauf.tsx, 19.09.2026),
            deshalb das eigene daneben. */}
        <div className="relative">
          <input type="datetime-local"
            className={`min-h-touch w-full appearance-none rounded-kachel border border-rand bg-flaeche px-3 pr-9 ${knopfKlasse}`}
            value={giltBis}
            onChange={(e) => onGiltBis(e.target.value)} />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
            <Kalendersymbol />
          </span>
        </div>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Knopf
          type="button"
          betonung="haupt"
          symbol="einschalten"
          className={knopfKlasse}
          disabled={giltBis === '' || laeuft || !bereit}
          onClick={onEinschalten}
        >
          Einschalten
        </Knopf>
        <Knopf type="button" symbol="abbrechen" className={knopfKlasse} disabled={laeuft} onClick={onAbbrechen}>
          Abbrechen
        </Knopf>
      </div>
    </div>
  )
}
