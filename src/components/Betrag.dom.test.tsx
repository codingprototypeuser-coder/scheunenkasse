import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Betrag } from './Betrag'

describe('Betrag', () => {
  it('zeigt Cent als deutschen Eurobetrag', () => {
    render(<Betrag cent={350} />)
    expect(screen.getByText('3,50 €')).toBeDefined()
  })

  it('zeigt null als "unbekannt", nicht als 0,00 €', () => {
    // Eine 0 waere eine Luege: unbekannt ist nicht null. Der Rohertrag haenge
    // sonst am Vollpreis (F-62).
    render(<Betrag cent={null} />)
    expect(screen.getByText('unbekannt')).toBeDefined()
  })

  it('nimmt fuer den unbekannten Fall einen eigenen Text an', () => {
    render(<Betrag cent={null} unbekannt="noch kein Preis" />)
    expect(screen.getByText('noch kein Preis')).toBeDefined()
  })

  it('zeigt 0 als 0,00 € und nicht als unbekannt', () => {
    // Das Freigetraenk fuer die Helfer ist ein Preis.
    render(<Betrag cent={0} />)
    expect(screen.getByText('0,00 €')).toBeDefined()
  })
})
