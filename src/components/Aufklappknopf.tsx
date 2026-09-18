import type { ComponentProps, ReactNode } from 'react'

/**
 * Ein Knopf, der ein Feld auf- und zuklappt (APG „Disclosure", Etappe 16).
 *
 * KEINE EIGENE DISPLAY-UTILITY. Der Aufrufer setzt sie — `inline-flex
 * md:hidden` am Menue-Knopf, `inline-flex` am Gruppenknopf. Der Grund ist
 * nicht Geschmack: `hidden` und `inline-flex` liegen in derselben Schicht des
 * erzeugten Stylesheets, und welche gewinnt, entscheidet die Reihenfolge
 * DORT, nicht die im Klassenattribut. Ein Baustein, der hier `inline-flex`
 * mitbraechte, machte `md:hidden` beim Aufrufer unzuverlaessig.
 *
 * KEIN <Knopf>: Der bringt Rand und Flaeche mit, und ein Gruppenknopf soll
 * aussehen wie ein Navigationspunkt daneben, nicht wie eine Schaltflaeche.
 *
 * Kein aria-pressed und kein wechselnder Name — die Hausregel laesst eines von
 * beiden zu, dieser Knopf braucht keines: aria-expanded sagt den Zustand, das
 * Symbol zeigt die naechste Handlung, und das SVG traegt aria-hidden.
 *
 * ComponentProps statt ButtonHTMLAttributes, damit `ref` typt — React 19
 * reicht es als gewoehnliches Prop durch {...rest} (wie Knopf.tsx:14-16).
 */
export function Aufklappknopf({
  offen,
  steuert,
  symbol,
  className = '',
  children,
  ...rest
}: ComponentProps<'button'> & { offen: boolean; steuert: string; symbol: ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={offen}
      aria-controls={steuert}
      className={
        'min-h-touch items-center gap-1 rounded-kachel px-3 font-medium ' +
        `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer ${className}`
      }
      {...rest}
    >
      {children}
      {symbol}
    </button>
  )
}
