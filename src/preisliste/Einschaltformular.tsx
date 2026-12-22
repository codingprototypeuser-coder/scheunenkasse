import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Hinweis } from '../components/Hinweis'
import { Datumsfeld } from '../components/Datumsfeld'
import { Knopf } from '../components/Knopf'
import { unlesbarSatz } from '../lib/datumswert'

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
/** Der Grund fuer den gesperrten Knopf, solange „Gilt bis“ leer ist. */
const GILT_BIS_FEHLT = 'Bitte eintragen, bis wann diese Preise gelten.'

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
  // Spez 3.55: Ein halb ausgefuelltes Feld liefert '' wie ein leeres. Ohne
  // diesen Zustand stand nur ein grauer Knopf da, ohne Grund.
  const [unlesbar, setUnlesbar] = useState(false)
  const grundId = useId()
  const grund = unlesbar
    ? unlesbarSatz('Gilt bis', 'datetime-local')
    : giltBis === ''
      ? GILT_BIS_FEHLT
      : null
  return (
    <div className="flex flex-col gap-4">
      {fehler !== null && (
        <Hinweis art="fehler" titel="Die Liste wurde nicht eingeschaltet"><p>{fehler}</p></Hinweis>
      )}
      {children}
      <div className="flex flex-col gap-1">
        <label className="flex flex-col gap-1">
          <span>Gilt bis</span>
          <Datumsfeld
            art="datetime-local"
            className={knopfKlasse}
            aria-describedby={grund === null ? undefined : grundId}
            aria-invalid={unlesbar}
            wert={giltBis}
            aufAenderung={onGiltBis}
            aufUnlesbar={setUnlesbar}
          />
        </label>
        {grund !== null && (
          // Der leere Anfang ist kein Fehler (siehe Kopfkommentar), nur ein
          // Grund fuer den gesperrten Knopf; der unlesbare Wert ist einer.
          <p id={grundId} role={unlesbar ? 'alert' : undefined} className={`text-sm ${unlesbar ? 'text-gefahr' : 'text-text-schwach'}`}>
            {grund}
          </p>
        )}
      </div>
      <div className="grid grid-cols-paar gap-2">
        <Knopf type="button" symbol="abbrechen" className={knopfKlasse} disabled={laeuft} onClick={onAbbrechen}>
          Abbrechen
        </Knopf>
        <Knopf
          type="button"
          betonung="haupt"
          symbol="einschalten"
          className={knopfKlasse}
          disabled={grund !== null || laeuft || !bereit}
          onClick={onEinschalten}
        >
          Einschalten
        </Knopf>
      </div>
    </div>
  )
}
