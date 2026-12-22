import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { version } from '../../package.json'
import { Versionsnummer } from './Versionsnummer'

describe('Versionsnummer (3.62)', () => {
  it('zeigt die Version aus package.json', () => {
    render(<Versionsnummer />)
    expect(screen.getByText(`Version ${version}`).textContent).toBe(`Version ${version}`)
  })

  it('nimmt eine Semver-Nummer, nie einen Platzhalter', () => {
    render(<Versionsnummer />)
    expect(screen.getByText(/^Version \d+\.\d+\.\d+$/).textContent).toMatch(/^Version /)
  })

  it('ist als Link 44 px hoch antippbar, ohne mehr Platz (Spez 3.101)', () => {
    render(<Versionsnummer zu="#neuigkeiten" />)
    // 16 px Zeile und zweimal 14 px Polster.
    expect([...screen.getByRole('link').classList]).toEqual(expect.arrayContaining(['inline-block', 'py-3.5', '-my-3.5']))
  })
})
