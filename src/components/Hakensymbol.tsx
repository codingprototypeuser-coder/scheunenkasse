/**
 * Das Symbol am „Stimmt"-Knopf: ein Haken.
 *
 * Bauform wie Augensymbol.tsx: 20 px auf einem 24er Raster, Strichstaerke 2,
 * runde Enden, aria-hidden — der Knopf traegt seinen Namen im aria-label.
 *
 * GRUEN UND NICHT `currentColor` (anders als Filtersymbol.tsx): Der Haken
 * meldet einen Erfolg — dass die gezaehlte Menge dem Soll entspricht — und
 * nicht bloss eine Handlung wie Filtern oder Menue. `text-erfolg` ist damit
 * die erste Verwendung des seit Etappe 1 reservierten Tokens
 * `--color-erfolg` (Nutzerentscheidung vom 19.09.2026, Nachlese zur
 * Zaehlmaske).
 */
export function Hakensymbol() {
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
      className="text-erfolg"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}
