/**
 * Ab welchem Unterschied zwischen Layouthoehe und sichtbarer Hoehe die
 * Bildschirmtastatur als offen gilt. 150 px liegt sicher ueber dem, was eine
 * ein- und ausfahrende Adressleiste ausmacht (rund 56 px in Chrome Android),
 * und sicher unter jeder Tastatur (283 px im Emulator, 655 - 372).
 */
const TASTATUR_SCHWELLE_PX = 150

/**
 * `height * scale` statt `height`: Beim Aufziehen mit zwei Fingern
 * (Pinch-Zoom) schrumpft `height` ebenfalls, bei Faktor 2 auf die Haelfte,
 * ohne dass eine Tastatur da ist (Review 01.12.2026, im Emulator 655 gegen
 * 327). Mal dem Faktor ergibt das wieder die Bildschirmhoehe; nur die
 * Tastatur nimmt davon wirklich etwas weg.
 */
export function istTastaturOffen(sicht: VisualViewport): boolean {
  return window.innerHeight - sicht.height * sicht.scale > TASTATUR_SCHWELLE_PX
}
