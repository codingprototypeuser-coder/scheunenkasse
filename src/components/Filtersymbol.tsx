/**
 * Das Symbol am Filtern-Knopf: ein Trichter.
 *
 * Bauform wie Augensymbol.tsx: 20 px auf einem 24er Raster, currentColor,
 * Strichstaerke 2, runde Enden, aria-hidden — der Knopf traegt seinen Namen
 * im aria-label, das Symbol darf keinen zweiten beisteuern.
 *
 * OHNE PROPS UND OHNE ZUSTAND: Anders als Menuesymbol (offen/zu) oder
 * Augensymbol (durchgestrichen) ist Filtern kein Umschalter, sondern ein
 * Ausloeser — es gibt nur die eine Handlung "jetzt filtern", also nur die
 * eine Form des Symbols.
 */
export function Filtersymbol() {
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
      <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3Z" />
    </svg>
  )
}
