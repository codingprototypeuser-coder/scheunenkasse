/**
 * Das Symbol am Neu-laden-Knopf: ein Kreispfeil.
 *
 * Bauform wie Augensymbol.tsx: 20 px auf einem 24er Raster, currentColor,
 * Strichstaerke 2, runde Enden, aria-hidden — der Knopf traegt seinen Namen
 * im aria-label (z.B. "Kasse neu laden", "Bestand neu laden"), das Symbol
 * darf keinen zweiten beisteuern.
 *
 * Ohne Props: Neu-Laden ist ein Ausloeser wie Filtern, keine Umschaltung.
 * Urspruenglich inline in Kasse.tsx (Nutzerentscheidung vom 08.09.2026: nur
 * ein Zeichen, kein Wort, weil am Handy neben dem Suchfeld nur Platz fuer
 * ein Quadrat ist); hierher gezogen, als Bestand.tsx als zweite Stelle
 * denselben Knopf brauchte (19.09.2026).
 */
export function Neuladensymbol() {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  )
}
