import type { ReactNode } from 'react'

/**
 * Ein Kasten mit Ueberschrift, Satz und optionalen Schaltflaechen.
 *
 * Gebraucht wird er ueberall dort, wo sonst eine leere Flaeche staende. Laut
 * CLAUDE.md ist eine leere Flaeche ein Fehler: Wer nichts sieht, weiss nicht,
 * ob die Anwendung laedt, nichts gefunden hat oder kaputt ist.
 *
 * Keine konkrete Farbe im Code, ausschliesslich die semantischen Tokens aus
 * index.css — sonst waere der spaetere Palettenwechsel ein Umbau statt einer
 * Aenderung an einer Datei.
 */

export type Hinweisart = 'info' | 'warnung' | 'fehler'

const RAND: Record<Hinweisart, string> = {
  info: 'border-rand',
  warnung: 'border-warnung',
  fehler: 'border-gefahr',
}

const MARKE: Record<Hinweisart, string> = {
  info: 'text-text-schwach',
  warnung: 'text-warnung',
  fehler: 'text-gefahr',
}

export function Hinweis({
  art = 'info',
  dringend = art === 'fehler',
  titel,
  children,
  aktionen,
}: {
  art?: Hinweisart
  /**
   * Ob die Meldung vorgelesen werden soll, sobald sie erscheint.
   *
   * Bewusst getrennt von `art`: "wie auffaellig ist der Kasten" und "muss der
   * Nutzer das sofort erfahren" sind zwei verschiedene Fragen. Eine gesperrte
   * Anmeldung ist optisch eine Warnung und trotzdem dringend — sie loest die
   * Ansicht ab, auf die der Nutzer gerade gewartet hat. Waeren beide an einer
   * Eigenschaft aufgehaengt, muesste man sie roter faerben, als sie ist, nur
   * um sie hoerbar zu machen.
   */
  dringend?: boolean
  titel: string
  children?: ReactNode
  aktionen?: ReactNode
}) {
  return (
    <section
      // Nicht jeder Hinweis unterbricht die Vorlesereihenfolge. Ein 'alert'
      // fuer jeden Kasten wuerde Screenreader bei jeder Ansicht unterbrechen
      // und damit genau die Meldungen entwerten, auf die es ankommt.
      role={dringend ? 'alert' : undefined}
      className={`rounded-kachel border bg-flaeche-2 p-4 ${RAND[art]}`}
    >
      {/* Die Farbe traegt den Unterschied NIE allein — bei Farbsehschwaeche
          und in greller Sonne am Tresen ist sie unsichtbar. Deshalb steht die
          Art immer auch als Wort in der Ueberschrift. */}
      <h2 className={`font-semibold ${MARKE[art]}`}>{titel}</h2>
      {children !== undefined && <div className="mt-2 text-sm">{children}</div>}
      {aktionen !== undefined && <div className="mt-4 flex flex-wrap gap-2">{aktionen}</div>}
    </section>
  )
}
