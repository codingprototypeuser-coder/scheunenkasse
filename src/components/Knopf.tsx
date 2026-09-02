import type { ButtonHTMLAttributes } from 'react'

/**
 * Eine Schaltflaeche mit Beruehrungsziel.
 *
 * Sie existiert wegen N-01: mindestens 44 px, und zwar ueberall. Als Token
 * `--spacing-touch` statt als Zahl im Code, damit eine spaetere Anhebung an
 * einer Stelle passiert und nicht in zwanzig Komponenten vergessen wird.
 */
export function Knopf({
  betonung = 'zweit',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { betonung?: 'haupt' | 'zweit' }) {
  const farben =
    betonung === 'haupt'
      ? 'bg-primaer text-primaer-text'
      : 'bg-flaeche border border-rand text-text'

  return (
    <button
      className={
        `min-h-touch rounded-kachel px-4 font-medium ${farben} ` +
        // disabled:opacity statt einer eigenen Farbe: Die Abstufung soll dem
        // Palettenwechsel folgen.
        'disabled:cursor-not-allowed disabled:opacity-50 ' +
        `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer ${className}`
      }
      {...rest}
    />
  )
}
