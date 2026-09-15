/**
 * Das Auge am Passwortschalter.
 *
 * Gleiche Bauform wie der Papierkorb in src/kasse/Bonbereich.tsx: 20 px auf
 * einem 24er Raster, `currentColor`, Strichstaerke 2, runde Enden. Eine
 * Symbolbibliothek hat das Haus nicht, und fuer zwei Symbole lohnt sie nicht.
 *
 * `aria-hidden`, UND DAS IST HIER KEINE FORMALIE: Der Knopf traegt seinen
 * ganzen zugaenglichen Namen in `aria-label`. Bekaeme das SVG eine eigene
 * Beschriftung, stuenden zwei Namen an einem Bedienelement; bekaeme der Knopf
 * kein `aria-label`, waere er nach dem Wegfall des Textes NAMENLOS — der
 * haeufigste Fehler beim Umstieg von Text auf Symbol.
 *
 * RICHTUNG: Das offene Auge steht am VERBORGENEN Passwort und meint „hier
 * klicken, um zu zeigen". Es benennt damit dieselbe naechste Handlung wie das
 * `aria-label` daneben, statt den aktuellen Zustand zu beschreiben. Wer beides
 * mischt, baut den Widerspruch, den der Kommentar am Knopf fuer `aria-pressed`
 * schon einmal ausgeschlossen hat.
 */
export function Augensymbol({ durchgestrichen }: { durchgestrichen: boolean }) {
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
      {durchgestrichen ? (
        <>
          <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
          <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19" />
          <path d="M6.61 6.61A18.45 18.45 0 0 0 1 12s4 7 11 7a9.74 9.74 0 0 0 5.39-1.61" />
          <path d="M2 2 22 22" />
        </>
      ) : (
        <>
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  )
}
