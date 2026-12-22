import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { Seitenzweck } from './Seitenzweck'

describe('Seitenzweck', () => {
  // 24 px Zeile und zweimal 10 px Polster; der Gegenrand haelt den Abstand.
  // jsdom rechnet kein Layout, deshalb die Klassen.
  it('macht „Mehr dazu in der Hilfe“ 44 px hoch antippbar, ohne mehr Platz (Spez 3.101)', () => {
    render(<MemoryRouter><Seitenzweck kennung="bestand" /></MemoryRouter>)
    const klassen = [...screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).classList]
    expect(klassen).toEqual(expect.arrayContaining(['inline-block', 'py-2.5', '-my-2.5']))
  })
})
