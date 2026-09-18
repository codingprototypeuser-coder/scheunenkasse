import { describe, expect, it } from 'vitest'
import { textAus } from './suchtext'

/**
 * Laeuft im Projekt 'logik' (node): JSX-Literale sind Aufrufe von jsx() und
 * ergeben gewoehnliche Objekte, solange niemand sie rendert — genau die
 * Objekte, die textAus liest.
 */
describe('textAus', () => {
  it('gibt Zeichenketten und Zahlen als Text, Leeres als leere Zeichenkette', () => {
    expect(textAus('Hallo')).toBe('Hallo')
    expect(textAus(12)).toBe('12')
    expect(textAus(null)).toBe('')
    expect(textAus(undefined)).toBe('')
    expect(textAus(true)).toBe('')
    expect(textAus(false)).toBe('')
  })

  it('liest die Kinder eines Elements und eines Fragments', () => {
    expect(
      textAus(
        <p>
          Hallo <strong>Welt</strong>
        </p>,
      ),
    ).toBe('Hallo Welt')
    expect(
      textAus(
        <>
          <p>a</p>
          <p>b</p>
        </>,
      ),
    ).toBe('a b')
  })

  it('haelt Elementgrenzen als Wortgrenzen', () => {
    // Sonst traefe „ab" ueber zwei Listenpunkte hinweg.
    const text = textAus(
      <ol>
        <li>a</li>
        <li>b</li>
      </ol>,
    )

    expect(text).toBe('a b')
    expect(text).not.toContain('ab')
  })

  it('laesst ein ausdrueckliches Leerzeichen zwischen Text und Element stehen', () => {
    // Das Muster aus inhalt.tsx: Ein{' '}<strong>Verwalter</strong>.
    expect(
      textAus(
        <p>
          Ein{' '}
          <strong>Verwalter</strong> darf
        </p>,
      ),
    ).toBe('Ein Verwalter darf')
  })

  it('zieht Leerraum zu einem Leerzeichen zusammen und schneidet die Raender', () => {
    expect(textAus(<p>{'  a \n\n  b  '}</p>)).toBe('a b')
    expect(textAus(['  ', 'a', '  '])).toBe('a')
  })

  it('wirft bei einem Knoten, den es nicht kennt, statt ihn zu schlucken', () => {
    // Nie stilles Scheitern: Ein Knoten, der keinen Text ergibt, fiele sonst
    // still aus dem Suchindex — und eine Karte waere nicht mehr zu finden.
    expect(() => textAus({} as never)).toThrow()
    expect(() => textAus((() => null) as never)).toThrow()
  })
})
