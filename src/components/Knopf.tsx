import type { ComponentProps } from 'react'
import { Handlungssymbol } from './Handlungssymbol'
import type { Symbolname } from './Handlungssymbol'

/**
 * Eine Schaltflaeche mit Beruehrungsziel.
 *
 * Sie existiert wegen N-01: mindestens 44 px, und zwar ueberall. Als Token
 * `--spacing-touch` statt als Zahl im Code, damit eine spaetere Anhebung an
 * einer Stelle passiert und nicht in zwanzig Komponenten vergessen wird.
 */
export function Knopf({
  betonung = 'zweit',
  symbol,
  className = '',
  children,
  ...rest
  // ComponentProps statt ButtonHTMLAttributes, damit <Knopf ref> typt — React 19
  // reicht ref als gewoehnliches Prop durch {...rest} (Etappe 5, der
  // Kassieren-Knopf).
}: ComponentProps<'button'> & {
  /**
   * 'gefahr' fuer Handlungen, die etwas wegnehmen (Loeschen, Beenden,
   * Verwerfen): das Token --color-gefahr, ein Signalrot, klar abgesetzt von
   * primaer, damit der Loeschen-Knopf nicht wie „Kassieren“ aussieht
   * (index.css, Abstand und Kontrast dort gemessen). Nur in einer
   * Rueckfrage, nie als erster Knopf einer Zeile (Spezifikation 3.7).
   */
  betonung?: 'haupt' | 'zweit' | 'gefahr'
  /**
   * Das feste Symbol der Handlung, VOR dem Wort. Es ist aria-hidden; der
   * zugaengliche Name bleibt das Wort (Spezifikation 3.7); wo das Wort am
   * Rechner verborgen ist (Nutzertabelle), traegt ihn ein aria-label.
   */
  symbol?: Symbolname
}) {
  const farben =
    betonung === 'haupt'
      ? 'bg-primaer text-primaer-text'
      : betonung === 'gefahr'
        ? 'bg-gefahr text-primaer-text'
        : 'bg-flaeche border border-rand text-text'
  // Mit Symbol: Symbol und Wort mittig in einer Zeile. Ohne Symbol bleibt
  // die bisherige Bauform unveraendert, damit kein Knopf ungefragt umbricht.
  const anordnung = symbol === undefined ? '' : 'inline-flex items-center justify-center gap-2 '

  return (
    <button
      className={
        `${anordnung}min-h-touch rounded-kachel px-4 py-1 font-medium ${farben} ` +
        // ALLE DREI SPERRARTEN SEHEN GLEICH AUS. Ein Knopf, der einen Klick
        // nicht annimmt, muss das zeigen — egal, welcher der drei Wege ihn
        // gerade sperrt. `opacity` statt einer eigenen Farbe, damit die
        // Abstufung dem Palettenwechsel folgt.
        //
        // `disabled`: der gewoehnliche Weg.
        //
        // `aria-disabled` (Ruling R84): gesperrt OHNE `disabled`, damit der
        // Knopf seinen Fokus behaelt und in der Tabreihenfolge bleibt. Ohne
        // die Zeile saehe der Buchen-Knopf der Zaehlmaske bedienbar aus und
        // taete auf Klick nichts — schlimmer als vorher.
        //
        // `aria-busy` (Ruling R87): waehrend ein Vorgang laeuft. Denselben
        // Fall gab es hier noch einmal — waehrend `bucht` traegt der
        // Buchen-Knopf nur aria-busy, sah also voll bedienbar aus und
        // schluckte den Klick still. Kein `cursor-not-allowed` dazu: Der Knopf
        // ist nicht unzulaessig, es dauert nur. Nebenwirkung, und zwar die
        // gewollte: Die Bearbeiten-Knoepfe der Listen dimmen jetzt, solange
        // ein Formular oeffnet oder ein Schreibvorgang laeuft — genau die
        // sichtbare Rueckmeldung, die Ruling R35 verlangt hat.
        'disabled:cursor-not-allowed disabled:opacity-50 ' +
        'aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ' +
        'aria-busy:opacity-50 ' +
        `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer ${className}`
      }
      {...rest}
    >
      {symbol !== undefined && <Handlungssymbol name={symbol} />}
      {children}
    </button>
  )
}
