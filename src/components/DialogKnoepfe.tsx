import type { ReactNode } from 'react'

/**
 * Die Knopfreihe eines Dialogs, die unten am Rand kleben bleibt, waehrend der
 * Inhalt darueber scrollt (Spez 3.53). Gedacht fuer Dialoge mit
 * `tastaturfest`: Steht die Bildschirmtastatur offen, ist der sichtbare
 * Ausschnitt so niedrig, dass „Buchen“ sonst unter dem letzten Feld
 * verschwindet. Gemessen im Android-Emulator am 01.12.2026: „Buchen“ lag
 * schon OHNE Tastatur nur angeschnitten am Rand.
 *
 * Die Masse gehoeren zusammen und sind in Chromium, Firefox und WebKit
 * gemessen (360x655, scrollTop 0, Mitte und Ende): Die Unterkante der Leiste
 * liegt an allen drei Stellen genau auf der Innenkante des Dialogs.
 * - `sticky -bottom-6`: Browser ziehen die Klebegrenze um das Padding des
 *   Scrollbehaelters nach innen. Der Dialog traegt `p-6`; erst
 *   `bottom: -1.5rem` legt die Leiste buendig auf seinen Rand statt 24 px
 *   darueber, wo der Inhalt durch die Luecke darunter sichtbar waere.
 * - `-mx-6 px-6`: reicht ueber das seitliche Padding, damit der Hintergrund
 *   bis an den Rand deckt; die Knoepfe stehen dabei, wo sie vorher standen.
 * - `-mb-6 pb-6`: Am Ende des Scrollwegs fuellt die Leiste das untere
 *   Padding selbst, statt einen Streifen Inhalt darunter stehen zu lassen.
 * - `bg-flaeche`: der Grund des Dialogs; sonst schiene der darunter
 *   scrollende Inhalt durch.
 *
 * `data-dialog-knoepfe` ist der Griff fuer Tests (`closest`), weil die
 * Leiste keine eigene Rolle hat.
 */
export function DialogKnoepfe({ children }: { children: ReactNode }) {
  return (
    <div
      data-dialog-knoepfe=""
      className="sticky -bottom-6 -mx-6 -mb-6 border-t border-rand bg-flaeche px-6 pt-4 pb-6"
    >
      {children}
    </div>
  )
}
