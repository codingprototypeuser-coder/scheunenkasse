/**
 * Holt ein Element ins Bild und laesst den Fokus, wo er ist (Spez 3.104): fuer
 * eine Meldung direkt am Knopf, der sie ausgeloest hat. Zum Lesen von
 * scrollTop siehe setzeFokusInsBild.
 */
export function holeInsBild(ziel: HTMLElement | null | undefined): void {
  if (!ziel) return
  void document.documentElement.scrollTop
  ziel.scrollIntoView({ block: 'nearest' })
}

/**
 * Setzt den Fokus auf ein Element und holt es ins Bild (Spez 3.97).
 *
 * focus() allein genuegt in Safari nicht. Gemessen am 22.12.2026 (WebKit,
 * 390 x 664): Zu einem Auswahlfeld rollt es gar nicht, und wenn sich die Seite
 * im selben Zug umbaut, haelt die Scroll-Verankerung sie an der alten Stelle
 * fest; die Bestaetigung „Einkauf gespeichert“ lag dann 404 px ueber dem Bild.
 * Das Lesen von scrollTop erzwingt vorher das neue Layout.
 *
 * Mit `bereich` rollt dessen Anfang an die Oberkante, statt dass das Ziel nur
 * gerade eben zu sehen ist (Spez 3.98).
 */
export function setzeFokusInsBild(ziel: HTMLElement | null | undefined, bereich?: HTMLElement | null): void {
  if (!ziel) return
  void document.documentElement.scrollTop
  ziel.focus({ preventScroll: true })
  if (bereich) bereich.scrollIntoView({ block: 'start' })
  else ziel.scrollIntoView({ block: 'nearest' })
}
