// Die Leseanimation (Spez 3.42) bewegt sich nur, wenn niemand „Bewegung
// reduzieren“ eingestellt hat. Die Regel steht als eigenes CSS in index.css,
// nicht als Tailwind-Variante (Tailwind laesst unbekannte Varianten still
// weg); dieser Test liest sie deshalb am Quelltext, wie src/index.css.test.ts.
import { describe, expect, it } from 'vitest'
import css from '../../index.css?raw'

/** Der Inhalt jedes Blocks `@media (prefers-reduced-motion: reduce) { … }`, Klammern gezaehlt. */
function reduzierteBloecke(text: string): string[] {
  const bloecke: string[] = []
  const kopf = /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)\s*\{/g
  for (let treffer = kopf.exec(text); treffer !== null; treffer = kopf.exec(text)) {
    let tiefe = 1
    let i = treffer.index + treffer[0].length
    const anfang = i
    while (i < text.length && tiefe > 0) {
      if (text[i] === '{') tiefe++
      else if (text[i] === '}') tiefe--
      i++
    }
    bloecke.push(text.slice(anfang, i - 1))
  }
  return bloecke
}

describe('Leseanimation im CSS', () => {
  it('hat Keyframes und eine Klasse fuer den Streifen', () => {
    expect(css).toMatch(/@keyframes\s+lesestreifen\s*\{/)
    expect(css).toMatch(/\.lesestreifen\s*\{[^}]*animation:[^;]*lesestreifen/)
  })

  it('steht unter reduzierter Bewegung still', () => {
    const bloecke = reduzierteBloecke(css)
    expect(bloecke.some((b) => /\.lesestreifen\s*\{[^}]*animation:\s*none/.test(b))).toBe(true)
  })
})
