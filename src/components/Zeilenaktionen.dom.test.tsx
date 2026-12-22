import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Zeilenaktionen } from './Zeilenaktionen'

function raster(knoepfe: number, mitLuecke = false, nurSymbole = false) {
  const { container } = render(
    <Zeilenaktionen nurSymbole={nurSymbole}>
      {Array.from({ length: knoepfe }, (_, i) => <button key={i}>Knopf {i}</button>)}
      {mitLuecke && false}
    </Zeilenaktionen>,
  )
  return container.firstElementChild?.className ?? ''
}

describe('Zeilenaktionen', () => {
  it('stellt am Rechner bis zu zwei Knoepfe nebeneinander, gleich breit', () => {
    const klassen = raster(2)
    expect(klassen).toContain('md:grid-flow-col')
    // auto-cols-[1fr] und nicht auto-cols-fr: minmax(0,1fr) liess den Text
    // ueber den Knopf laufen (gemessen am 25.11.2026).
    expect(klassen).toContain('md:auto-cols-[1fr]')
    expect(klassen).not.toContain('md:auto-cols-fr ')
  })

  it('stellt ab drei Knoepfen auch am Rechner untereinander', () => {
    expect(raster(3)).toContain('md:grid-cols-1')
    expect(raster(3)).not.toContain('md:grid-flow-col')
  })

  it('zaehlt einen nicht gerenderten Knopf nicht mit', () => {
    expect(raster(2, true)).toContain('md:grid-flow-col')
  })

  it('verhindert den Umbruch im Knopf nur am Rechner und fordert dort die volle Breite ein', () => {
    // Am Telefon muss ein langer Knopf umbrechen duerfen (Spez 3.107): Bei
    // 200 % Schrift ragte er sonst aus dem Bild.
    for (const [klassen, schwelle] of [[raster(2), 'md'], [raster(3), 'md'], [raster(3, false, true), 'lg']] as const) {
      expect(klassen.split(/\s+/)).toContain(`${schwelle}:[&>*]:whitespace-nowrap`)
      expect(klassen.split(/\s+/)).not.toContain('[&>*]:whitespace-nowrap')
    }
    const klassen = raster(2)
    expect(klassen).toContain('md:w-max')
  })

  describe('mit nurSymbole', () => {
    // Die Schwelle ist hier 64rem (`lg:`): Die Nutzertabelle steht darunter
    // als Karten (`kartenliste-lg`, index.css), seit die Spalte „Mails“ sie
    // bei 768 px 96 px ueber ihren Platz trieb (gemessen am 28.11.2026).
    it('stellt am Rechner auch drei Knoepfe nebeneinander', () => {
      const klassen = raster(3, false, true)
      expect(klassen).toContain('lg:grid-flow-col')
      expect(klassen).not.toContain('lg:grid-cols-1')
    })

    it('macht jeden Knopf am Rechner zum 44er Quadrat ohne Polster', () => {
      const klassen = raster(3, false, true)
      expect(klassen).toContain('lg:[&>*]:w-touch')
      expect(klassen).toContain('lg:[&>*]:px-0')
      // auto-cols-max statt 1fr: Gleiche Quadrate brauchen kein Angleichen.
      expect(klassen).toContain('lg:auto-cols-max')
      expect(klassen).toContain('lg:inline-grid')
      expect(klassen).toContain('lg:w-max')
    })

    it('setzt die Quadrate am Rechner enger (4 px), damit die Nutzertabelle passt', () => {
      // Mit echten Adressen fehlten 4 px (740 bei 736 px, gemessen am 25.11.2026).
      expect(raster(3, false, true)).toContain('lg:gap-1')
      expect(raster(2)).not.toContain('gap-1')
    })

    it('laesst zwischen 48 und 64rem die Karte unberuehrt: keine md:-Klasse', () => {
      // Eine einzige md:-Klasse genuegte, und die Karte am Tablet bekaeme
      // wieder die schmalen Quadrate der Tabelle.
      expect(raster(3, false, true)).not.toContain('md:')
    })

    it('laesst das Telefon unberuehrt: eine Spalte, volle Breite', () => {
      const klassen = raster(3, false, true)
      expect(klassen).toMatch(/(^| )grid( |$)/)
      expect(klassen).toMatch(/(^| )w-full( |$)/)
      expect(klassen).not.toMatch(/(^| )(grid-flow-col|w-touch)/)
    })
  })

  it('haelt ohne nurSymbole die Schwelle 48rem: keine lg:-Klasse', () => {
    expect(raster(2)).toContain('md:inline-grid')
    expect(raster(3)).toContain('md:inline-grid')
    expect(raster(2)).not.toContain('lg:')
    expect(raster(3)).not.toContain('lg:')
  })

  it('setzt ohne nurSymbole keine Quadrate', () => {
    expect(raster(2)).not.toContain('w-touch')
  })
})
