/**
 * Der Winkel am Gruppenknopf: nach unten, solange die Gruppe zu ist, nach
 * oben, wenn sie offen ist.
 *
 * Bauform wie Augensymbol.tsx und Menuesymbol.tsx; aria-hidden, weil der Knopf
 * seinen Namen im Text traegt.
 *
 * RICHTUNG: Der Winkel zeigt, wohin sich die Liste bewegt — nach unten heisst
 * „klappt nach unten auf", nach oben „klappt wieder zu". Er beschreibt damit
 * dieselbe naechste Handlung wie das Menuesymbol daneben.
 */
export function Pfeilsymbol({ offen }: { offen: boolean }) {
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
      <path d={offen ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
    </svg>
  )
}
