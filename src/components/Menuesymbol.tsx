/**
 * Das Symbol am Menue-Knopf: drei Striche, solange das Menue zu ist, ein
 * Kreuz, wenn es offen ist.
 *
 * Bauform wie Augensymbol.tsx: 20 px auf einem 24er Raster, currentColor,
 * Strichstaerke 2, runde Enden, aria-hidden — der Knopf traegt seinen Namen im
 * Text, das Symbol darf keinen zweiten beisteuern.
 *
 * RICHTUNG wie beim Auge: Das Symbol nennt die NAECHSTE HANDLUNG. Zu heisst
 * „hier oeffnen" (drei Striche), offen heisst „hier schliessen" (Kreuz).
 */
export function Menuesymbol({ offen }: { offen: boolean }) {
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
      {offen ? (
        <>
          <path d="M6 6 18 18" />
          <path d="M18 6 6 18" />
        </>
      ) : (
        <>
          <path d="M4 6h16" />
          <path d="M4 12h16" />
          <path d="M4 18h16" />
        </>
      )}
    </svg>
  )
}
