// Wohin der Fokus geht, wenn das Element mit ihm verschwindet.
//
// Klickt jemand einen Knopf, der seinen eigenen Kasten ausblendet („Gelesen“
// in src/hilfe/Neuigkeitenhinweis.tsx), faellt der Fokus sonst auf <body>
// zurueck: Der naechste Tab beginnt wieder oben auf der Seite, und ein
// Screenreader sagt nichts. Stattdessen geht er an das naechste bedienbare
// Element HINTER dem Kasten, also dorthin, wo die Person mit Tab ohnehin als
// Naechstes gelandet waere.

const BEDIENBAR = [
  'a[href]',
  'button:not([disabled])',
  // Nur Eingaben ohne Tastatur. Ein Textfeld als Ziel oeffnete am Telefon die
  // Bildschirmtastatur, obwohl niemand tippen will: React fuehrt den Effekt
  // noch in der Tipp-Geste aus, und die Wache auf <body> greift auf iOS wie
  // Android (iOS fokussiert den getippten Knopf gar nicht). Gefunden am
  // 02.12.2026 in der Pruefung von PR #150: In der Hilfe waere es das
  // Suchfeld gewesen.
  'input[type="button"]:not([disabled])',
  'input[type="submit"]:not([disabled])',
  'input[type="checkbox"]:not([disabled])',
  'input[type="radio"]:not([disabled])',
  'select:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/**
 * Das erste bedienbare Element nach `nach` in Dokumentreihenfolge, das keine
 * Tastatur braucht (kein Textfeld, siehe BEDIENBAR), ausserhalb von `nach` selbst und nicht in einem verborgenen Teil (`hidden`, `inert`;
 * die Hilfe verbirgt Karten waehrend einer Suche mit `hidden`). Kommt dahinter
 * nichts mehr, das letzte davor: Auf der Anmeldeseite steht der Kasten seit
 * Spez 3.101 als Letztes. Null, wenn es beides nicht gibt.
 */
export function naechstesBedienbares(nach: Element): HTMLElement | null {
  let davor: HTMLElement | null = null
  for (const kandidat of nach.ownerDocument.querySelectorAll<HTMLElement>(BEDIENBAR)) {
    if (nach.contains(kandidat) || kandidat.contains(nach)) continue
    if (kandidat.closest('[hidden], [inert]') !== null) continue
    if (nach.compareDocumentPosition(kandidat) & Node.DOCUMENT_POSITION_FOLLOWING) return kandidat
    davor = kandidat
  }
  return davor
}
