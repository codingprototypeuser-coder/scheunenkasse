import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Unterschiedsatz } from './Unterschiedsatz'

/** Textinhalt mit vereinheitlichten Leerzeichen (Intl setzt ein schmales geschuetztes). */
function satzFuer(cent: number): string {
  const { container } = render(<Unterschiedsatz cent={cent} />)
  return (container.textContent ?? '').replace(/\s+/g, ' ')
}

describe('Unterschiedsatz', () => {
  it('sagt bei zu wenig Geld, wie viel fehlt', () => {
    expect(satzFuer(-1320)).toBe('Es fehlen 13,20 €')
  })

  it('nennt auch den kleinsten Fehlbetrag', () => {
    expect(satzFuer(-1)).toBe('Es fehlen 0,01 €')
  })

  it('sagt bei null, dass es stimmt', () => {
    expect(satzFuer(0)).toBe('Stimmt genau')
  })

  it('sagt bei zu viel Geld, wie viel es zu viel ist', () => {
    expect(satzFuer(200)).toBe('Es sind 2,00 € zu viel')
  })
})
