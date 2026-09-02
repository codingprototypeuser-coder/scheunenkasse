import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { Shell } from './Shell'
import { Start } from '../pages/Start'
import { NichtGefunden } from '../pages/NichtGefunden'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import type { NutzerProfil, Rolle } from '../data/nutzerProfil'

/**
 * Diese Datei schliesst eine Luecke, die keine Pruefstufe bemerkt haette:
 * Shell, Start und NichtGefunden haengen unterhalb von RequireAuth, und der
 * Rauchtest meldet sich ausdruecklich nie an — Playwright kann sie also nie
 * sehen. Ohne diese Tests haette ein Umbau der Kopfzeile den Abmeldeknopf
 * entfernen koennen, an dem F-04 haengt, und alle Stufen waeren gruen
 * geblieben.
 */

const ANNA: NutzerProfil = {
  id: 'p-anna',
  anzeigename: 'Anna',
  rolle: 'verwalter',
  aktiv: true,
}

function baue(profil: NutzerProfil | null, pfad = '/') {
  const sitzung: Sitzung = {
    phase: 'bereit',
    profil,
    email: 'anna.tresen@example.org',
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    abmelden: vi.fn(() => Promise.resolve()),
    profilNeuLaden: vi.fn(),
  }

  render(
    <SitzungKontext.Provider value={sitzung}>
      <MemoryRouter initialEntries={[pfad]}>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/" element={<Start />} />
            <Route path="*" element={<NichtGefunden />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )

  return sitzung
}

describe('Shell', () => {
  it('bietet das Abmelden an — daran haengt F-04', () => {
    const sitzung = baue(ANNA)

    screen.getByRole('button', { name: 'Abmelden' }).click()

    expect(sitzung.abmelden).toHaveBeenCalled()
  })

  it('traegt die Ueberschrift Scheunenkasse', () => {
    baue(ANNA)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheunenkasse')
  })
})

describe('Start', () => {
  it('zeigt Anzeigename und Rolle in Klartext', () => {
    baue(ANNA)

    // getAllByRole, weil Hinweis ebenfalls ein h2 rendert; die Ueberschrift
    // der Seite ist die erste.
    expect(screen.getAllByRole('heading', { level: 2 })[0]?.textContent).toMatch(/Anna/)
    expect(screen.getByText(/Rolle:/).textContent).toMatch(/Verwalter/)
  })

  it('bleibt ein vollstaendiger Satz, wenn das Profil fehlt', () => {
    // 'bereit' ohne Profil kann der Provider nicht erzeugen — die Komponente
    // muss trotzdem lesbar bleiben. "Angemeldet als" ohne Namen ist ein
    // abgebrochener Satz, und eine leere Flaeche ist laut CLAUDE.md ein Fehler.
    baue(null)

    expect(screen.getAllByRole('heading', { level: 2 })[0]?.textContent).not.toMatch(/als\s*$/)
  })

  it('laesst das Rollenfeld auch bei einer unbekannten Rolle nicht leer', () => {
    // Migrationen gehen dem Deploy voraus. Fuehrt Etappe 13 eine vierte Rolle
    // ein, liest ein hochgestufter Nutzer die Startseite, bevor das Frontend
    // den Wert kennt — und saehe "Rolle:" ohne Angabe dahinter.
    baue({ ...ANNA, rolle: 'kassenpruefer' as Rolle })

    const zeile = screen.getByText(/Rolle:/).textContent ?? ''
    expect(zeile.replace(/Rolle:\s*/, '')).not.toBe('')
  })
})

describe('NichtGefunden', () => {
  it('erklaert die Lage und fuehrt zurueck', () => {
    baue(ANNA, '/gibtesnicht')

    expect(screen.getByText(/keiner Ansicht/)).toBeDefined()
    expect(screen.getByRole('link', { name: 'Zur Startseite' }).getAttribute('href')).toBe('/')
  })
})
