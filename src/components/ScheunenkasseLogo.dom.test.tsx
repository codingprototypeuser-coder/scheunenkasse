import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ScheunenkasseLogo } from './ScheunenkasseLogo'

describe('ScheunenkasseLogo', () => {
  it('traegt einen Namen fuer die Sprachausgabe', () => {
    render(<ScheunenkasseLogo />)
    expect(screen.getByRole('img', { name: 'Scheunenkasse' })).toBeDefined()
  })

  it('nimmt Groesse und Eckenradius an', () => {
    const { container } = render(<ScheunenkasseLogo size={88} radius={20} />)
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('width')).toBe('88')
    // Der viewBox bleibt das 64er Raster — skaliert wird ueber width/height.
    expect(svg?.getAttribute('viewBox')).toBe('0 0 64 64')
    expect(container.querySelector('rect')?.getAttribute('rx')).toBe('20')
  })

  it('gibt jedem Vorkommen eine EIGENE Verlaufskennung', () => {
    // Der Kern der Sache: Mit einer festen id trueg auf einer Seite mit zwei
    // Logos das zweite Element dieselbe id wie das erste, und der Verlauf
    // loeste je nach Browser auf das falsche auf. Der Test haelt fest, dass
    // die Kennung je Vorkommen entsteht UND dass die Flaeche genau die
    // eigene anspricht.
    const { container } = render(
      <>
        <ScheunenkasseLogo />
        <ScheunenkasseLogo />
      </>,
    )

    const kennungen = [...container.querySelectorAll('linearGradient')].map((v) => v.id)
    expect(kennungen).toHaveLength(2)
    expect(kennungen[0]).not.toBe(kennungen[1])
    expect(kennungen.every(Boolean)).toBe(true)

    const fuellungen = [...container.querySelectorAll('rect[fill^="url("]')].map((r) =>
      r.getAttribute('fill'),
    )
    expect(fuellungen).toEqual(kennungen.map((id) => `url(#${id})`))
  })
})
