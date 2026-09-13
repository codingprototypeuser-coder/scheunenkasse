import { useId } from 'react'
import type { SVGProps } from 'react'

/**
 * Das Hauszeichen als Inline-SVG: zwei anstossende Kruege.
 *
 * Gedacht fuer die Anmeldeseite und jede andere Stelle, an der das Zeichen
 * gross und scharf stehen soll. Fuer Browser-Tab, Startbildschirm und
 * PWA-Eintrag ist NICHT diese Komponente zustaendig, sondern die Dateien in
 * `public/` — beide entstehen aus derselben Geometrie in `scripts/icons.mjs`.
 * Wer das Motiv oder die Farben aendert, aendert BEIDE Stellen und faehrt
 * `npm run icons`; ein Zeichen, das im Tab anders aussieht als auf der
 * Anmeldung, faellt sonst erst einem Dritten auf.
 *
 * DIE FARBEN STEHEN HIER ALS HEX und nicht als Token, und das ist dieselbe
 * Ausnahme wie im Generator: Ein `fill` im SVG kann keine semantische
 * Bedeutung tragen — es gibt kein Token „Bierfarbe". Die Werte sind die nach
 * sRGB gerechneten Tokens der Richtung B aus src/index.css, ihre Herkunft
 * steht am Generator.
 */
export function ScheunenkasseLogo({
  size = 64,
  radius = 14,
  ...rest
}: SVGProps<SVGSVGElement> & {
  /** Kantenlaenge in Bildpunkten. */
  size?: number
  /** Eckenradius im 64er Raster. Siehe RADIUS in scripts/icons.mjs. */
  radius?: number
}) {
  /**
   * Der Verlauf braucht eine Kennung, und sie muss je Vorkommen eigen sein.
   * Mit einer festen Zeichenkette stuenden zwei Logos auf derselben Seite fuer
   * zwei Elemente mit gleicher id — der zweite Verlauf loeste dann je nach
   * Browser auf den ersten auf. Gleiche Loesung wie bei den Sperrgruenden in
   * src/kasse/Bezahlen.tsx.
   *
   * Der bekannte Einwand gegen useId in einem url(#...) trifft hier NICHT:
   * Bis React 18 sah eine Kennung wie `:r0:` aus, und der Doppelpunkt machte
   * die Verweisung unbrauchbar. React 19 liefert `_r_0_` — nachgemessen am
   * gerenderten Baum, nicht der Dokumentation entnommen. Wer auf eine
   * aeltere Fassung zurueckgeht, braucht hier ein `.replaceAll(':', '')`.
   */
  const verlaufId = useId()

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label="Scheunenkasse"
      {...rest}
    >
      <defs>
        <linearGradient id={verlaufId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8f2b11" />
          <stop offset="1" stopColor="#a14206" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx={radius} fill={`url(#${verlaufId})`} />
      <g transform="rotate(12 20 52)">
        <path
          d="M9 30 H4 Q1 30 1 33 V42 Q1 45 4 45 H9"
          fill="none"
          stroke="#e8a95c"
          strokeWidth="3"
        />
        <rect x="9" y="22" width="18" height="30" rx="2.5" fill="#e8a95c" />
        <path d="M9 22 H27 V27 Q22 25 18 27.5 Q13.5 30 9 27 Z" fill="#fffcf6" />
      </g>
      <g transform="rotate(-12 44 52)">
        <path
          d="M55 30 H60 Q63 30 63 33 V42 Q63 45 60 45 H55"
          fill="none"
          stroke="#e8a95c"
          strokeWidth="3"
        />
        <rect x="37" y="22" width="18" height="30" rx="2.5" fill="#e8a95c" />
        <path d="M37 22 H55 V27 Q50.5 30 46 27.5 Q42 25 37 27 Z" fill="#fffcf6" />
      </g>
      <path
        d="M32 6 V11 M25.5 8.5 L28.5 12 M38.5 8.5 L35.5 12"
        stroke="#fffcf6"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}
