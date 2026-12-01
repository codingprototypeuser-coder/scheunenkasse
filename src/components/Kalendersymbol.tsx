/**
 * Das Symbol am Datumsfeld: ein Kalenderblatt.
 *
 * Bauform wie Augensymbol.tsx: 20 px auf einem 24er Raster, currentColor,
 * Strichstaerke 2, runde Enden, aria-hidden. Das Symbol selbst nimmt keinen
 * Klick an (pointer-events-none in Datumsfeld.tsx): Der Klick geht durch auf
 * den unsichtbaren nativen Indikator, den index.css genau darunter legt
 * (Spezifikation 3.55). Bis dahin lag der Indikator links daneben, und ein
 * Klick aufs Symbol oeffnete in Chromium und Firefox nichts. In Firefox
 * blendet index.css das Symbol aus, weil dort das native sichtbar bleibt.
 *
 * EIGENGEZEICHNET UND NICHT DAS NATIVE SYMBOL: `appearance-none` an
 * input[type=date] ist noetig, damit iOS Safari `width: 100%` beachtet
 * (Einkauf.tsx), es nimmt dabei auch das eingebaute Kalendersymbol mit, ein
 * `::-webkit-calendar-picker-indicator` bringt es nicht zurueck (gemessen am
 * Geraet, 19.09.2026). Ohne Props, aus demselben Grund wie Filtersymbol.tsx:
 * kein Umschalter, nur eine Form.
 */
export function Kalendersymbol() {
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
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4" />
      <path d="M8 2v4" />
      <path d="M3 10h18" />
    </svg>
  )
}
