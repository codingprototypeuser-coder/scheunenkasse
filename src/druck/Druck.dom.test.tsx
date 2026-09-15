import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Druckkopf } from './Druckkopf'
import { Druckseite } from './Druckseite'

afterEach(() => {
  document.title = 'Scheunenkasse'
  vi.restoreAllMocks()
})

describe('Druckseite', () => {
  it('setzt den Dokumenttitel (Dateiname bei „Als PDF speichern“) und stellt ihn beim Verlassen zurueck', () => {
    const { unmount } = render(
      <MemoryRouter>
        <Druckseite titel="Zählliste 2026-09-15" zurueck={{ zu: '/verwaltung/inventur', text: 'Zurück zur Inventur' }}>
          <p>Inhalt</p>
        </Druckseite>
      </MemoryRouter>,
    )
    expect(document.title).toBe('Zählliste 2026-09-15')
    unmount()
    expect(document.title).toBe('Scheunenkasse')
  })

  it('rendert keine Navigation, traegt .druckseite und haelt Knopf und Rueckweg in .nur-bildschirm', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    render(
      <MemoryRouter>
        <Druckseite titel="T" zurueck={{ zu: '/verwaltung/inventur', text: 'Zurück zur Inventur' }}>
          <p>Inhalt</p>
        </Druckseite>
      </MemoryRouter>,
    )
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(document.querySelector('.druckseite')).not.toBeNull()
    const leiste = document.querySelector('.nur-bildschirm')
    expect(leiste?.textContent).toContain('Drucken')
    expect(screen.getByRole('link', { name: 'Zurück zur Inventur' }).getAttribute('href')).toBe('/verwaltung/inventur')
    screen.getByRole('button', { name: 'Drucken' }).click()
    expect(print).toHaveBeenCalledTimes(1)
  })
})

describe('Druckkopf', () => {
  it('traegt Titel, Untertitel, Erstellungsdatum und Unterschriftszeile (F-67)', () => {
    render(<Druckkopf titel="Inventurbericht" untertitel="Gezählt am 15.09.2026, 18:00" unterschrift />)
    expect(screen.getByRole('heading', { level: 1, name: 'Inventurbericht' })).toBeDefined()
    expect(screen.getByText('Gezählt am 15.09.2026, 18:00')).toBeDefined()
    expect(screen.getByText(/^Erstellt am \d{2}\.\d{2}\.\d{4}$/)).toBeDefined()
    expect(screen.getByText('Datum, Unterschrift')).toBeDefined()
  })

  it('laesst die Unterschriftszeile ohne `unterschrift` weg', () => {
    render(<Druckkopf titel="Zählliste" />)
    expect(screen.queryByText('Datum, Unterschrift')).toBeNull()
  })
})
