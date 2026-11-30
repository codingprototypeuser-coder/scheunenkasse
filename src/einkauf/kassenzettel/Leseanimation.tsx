/**
 * Das Bild beim Lesen eines Kassenzettels (Spez 3.42): ein gezeichneter
 * Zettel, ueber den ein Lesestreifen laeuft. Seit Spez 3.46 steht es in der
 * Mitte der Leseueberdeckung und ist dafuer anderthalbmal so gross.
 *
 * NUR SCHMUCK: Der Satz darunter („Der Kassenzettel wird gelesen …“) traegt
 * die Bedeutung, das Bild ist aria-hidden. Es hat keinen eigenen Zeitgeber:
 * Es steht, solange KassenzettelErfassung im Zweig des Lesens rendert, und
 * verschwindet mit ihm, auf jedem Weg (Pruefung, Fehler, leer, mehrere Bons).
 *
 * Die Bewegung kommt aus `.lesestreifen` in index.css; unter „Bewegung
 * reduzieren“ steht der Streifen still. Nur Klassen, kein style-Attribut
 * (CSP).
 */
export function Leseanimation() {
  return (
    <div aria-hidden="true" className="leseanimation relative h-[8.25rem] w-24 shrink-0">
      <svg viewBox="0 0 64 88" width="96" height="132" className="absolute inset-0" fill="none">
        {/* Zettel mit gezackter Unterkante wie abgerissenes Thermopapier. */}
        <path
          d="M6 2h52v78l-6.5 6-6.5-6-6.5 6-6.5-6-6.5 6-6.5-6-6.5 6L6 80z"
          className="fill-flaeche stroke-rand"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <g className="stroke-text-schwach" strokeWidth="2.5" strokeLinecap="round">
          <path d="M16 14h32" />
          <path d="M14 28h22M42 28h8" />
          <path d="M14 38h18M42 38h8" />
          <path d="M14 48h24M42 48h8" />
          <path d="M14 62h16M38 62h12" />
        </g>
      </svg>
      <div className="lesestreifen absolute inset-x-1 h-1.5 rounded-full bg-primaer/30" />
    </div>
  )
}
