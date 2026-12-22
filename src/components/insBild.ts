/**
 * Setzt den Fokus auf ein Element und holt es ins Bild (Spez 3.97).
 *
 * focus() allein genuegt in Safari nicht. Gemessen am 22.12.2026 (WebKit,
 * 390 x 664): Zu einem Auswahlfeld rollt es gar nicht, und wenn sich die Seite
 * im selben Zug umbaut, haelt die Scroll-Verankerung sie an der alten Stelle
 * fest; die Bestaetigung „Einkauf gespeichert“ lag dann 404 px ueber dem Bild.
 * Das Lesen von scrollTop erzwingt vorher das neue Layout.
 */
export function setzeFokusInsBild(ziel: HTMLElement | null | undefined): void {
  if (!ziel) return
  void document.documentElement.scrollTop
  ziel.focus({ preventScroll: true })
  ziel.scrollIntoView({ block: 'nearest' })
}
