import type { ChangeEvent, ReactNode } from 'react'
import { Handlungssymbol } from './Handlungssymbol'
import type { Symbolname } from './Handlungssymbol'

/**
 * Ein Knopf, der eine Datei waehlen laesst, in der Bauform von Knopf (zweite
 * Betonung, N-01: mindestens 44 px).
 *
 * Ein <label> um ein verstecktes <input type="file"> OHNE `capture`: iOS
 * bietet so „Fotogalerie“, „Foto aufnehmen“ und „Datei auswaehlen“, auch
 * unter `Permissions-Policy camera=()` (Ergebnis 0b, am iPhone gemessen).
 *
 * Ein inline-Label traegt kein min-height; darum immer inline-flex.
 * `disabled` sitzt am Eingabefeld, also greifen Sperre und Fokus ueber
 * `has-*` am Label. `has-focus-visible` statt `focus-within`, damit der
 * Rahmen nach dem Tippen nicht stehen bleibt.
 */
export function Dateiknopf({
  children,
  symbol,
  accept,
  disabled = false,
  onDatei,
}: {
  children: ReactNode
  symbol?: Symbolname
  accept: string
  disabled?: boolean
  onDatei: (datei: File) => void
}) {
  function geaendert(e: ChangeEvent<HTMLInputElement>) {
    const eingabe = e.currentTarget
    const datei = eingabe.files?.[0]
    if (datei !== undefined) onDatei(datei)
    // Leeren, damit dasselbe Foto erneut waehlbar ist (sonst kein change).
    eingabe.value = ''
  }

  return (
    <label
      className={
        'inline-flex min-h-touch cursor-pointer items-center justify-center gap-2 rounded-kachel ' +
        'border border-rand bg-flaeche px-4 font-medium text-text ' +
        'has-disabled:cursor-not-allowed has-disabled:opacity-50 ' +
        'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primaer'
      }
    >
      {symbol !== undefined && <Handlungssymbol name={symbol} />}
      {children}
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={geaendert}
        className="sr-only"
      />
    </label>
  )
}
