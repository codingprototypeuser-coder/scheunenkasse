import { Children } from 'react'
import type { ReactNode } from 'react'

/**
 * Die Knoepfe einer Tabellenzeile, alle gleich breit (Spezifikation 3.7).
 *
 * Unter 48rem, wo die Tabelle als Karten steht (`.kartenliste` in
 * index.css), eine Spalte: jeder Knopf in voller Kartenbreite untereinander.
 * Vorher brachen die Knoepfe dort mit `flex-wrap` rechtsbuendig und
 * verschieden breit um (Rueckmeldung vom 25.11.2026).
 *
 * Am Rechner bis zu ZWEI Knoepfe nebeneinander, ab drei untereinander. Drei
 * breite Knoepfe nebeneinander sprengten die Tabelle, gemessen am 25.11.2026:
 * Preislisten bei 800 px 834 px breit, Nutzer bei 1280 px 1871 px. In beiden
 * Faellen gleich breit, so breit wie der breiteste Knopf der Zeile.
 *
 * Drei Klassen tragen das, und jede hat ihre Messung:
 * - `md:w-max`: Im automatischen Tabellenlayout bekaeme die Zelle sonst nur
 *   ihre Mindestbreite, und die Knoepfe waeren verschieden breit.
 * - `md:auto-cols-[1fr]` und NICHT `auto-cols-fr`: Tailwind setzt dort
 *   minmax(0, 1fr), die Spalten schrumpften auf 104 px und der Text lief
 *   ueber den Knopf hinaus.
 * - `[&>*]:whitespace-nowrap`: Ohne sie ginge die Mindestbreite bis auf das
 *   laengste Wort herunter (Nutzer-Knoepfe 33 px, „Einschalten bis …“
 *   zweizeilig).
 *
 * Ein Raster und nicht `flex-1`: dieselbe Abwaegung wie im Bonbereich der
 * Kasse (src/kasse/Bonbereich.tsx), wo `flex-1` zwei Pixel ungleich ausfiel.
 */
export function Zeilenaktionen({ children }: { children: ReactNode }) {
  // Children.toArray laesst false/null weg: Bedingt gerenderte Knoepfe
  // („Löschen“ nur bei leerer Liste) zaehlen nur, wenn sie da sind.
  const nebeneinander = Children.toArray(children).length <= 2
  const rechner = nebeneinander ? 'md:auto-cols-[1fr] md:grid-flow-col' : 'md:grid-cols-1'
  return (
    <div className={`grid w-full gap-2 md:inline-grid md:w-max ${rechner} [&>*]:whitespace-nowrap`}>
      {children}
    </div>
  )
}
