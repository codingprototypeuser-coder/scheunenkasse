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
})
