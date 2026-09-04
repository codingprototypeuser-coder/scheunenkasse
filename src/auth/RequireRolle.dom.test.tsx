import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { RequireRolle } from './RequireRolle'
import { SitzungKontext } from './sitzungKontext'
import type { Sitzung } from './sitzungKontext'
import type { NutzerProfil, Rolle } from '../data/nutzerProfil'

/**
 * Aufbau abgeschrieben aus src/components/Shell.dom.test.tsx: die Sitzung von
 * Hand bauen statt den Provider zu mocken, damit hier weder supabase-js noch
 * ein Zeitverhalten vorkommt.
 */
function baue(profil: NutzerProfil | null, mindestens: Rolle = 'verwalter') {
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
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<RequireRolle mindestens={mindestens} />}>
            <Route path="/" element={<div>geschuetzt</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

function profil(rolle: Rolle): NutzerProfil {
  return { id: 'p-1', anzeigename: 'Anna', rolle, aktiv: true }
}

const inhaltSichtbar = () => screen.queryByText('geschuetzt') !== null

describe('RequireRolle', () => {
  it('weist benutzer bei mindestens verwalter ab', () => {
    baue(profil('benutzer'), 'verwalter')

    expect(inhaltSichtbar()).toBe(false)
    expect(screen.getByText(/Verwaltern vorbehalten/)).toBeDefined()
  })

  it('laesst verwalter bei mindestens verwalter durch', () => {
    baue(profil('verwalter'), 'verwalter')

    expect(inhaltSichtbar()).toBe(true)
  })

  // Der Fall, der die Ordnung traegt: Ein Vergleich, der nur benutzer und
  // verwalter kennt, kann `rolle >= mindestens` nicht von `rolle ===
  // mindestens` unterscheiden. Erst admin bei mindestens verwalter zeigt den
  // Unterschied.
  it('laesst admin bei mindestens verwalter durch', () => {
    baue(profil('admin'), 'verwalter')

    expect(inhaltSichtbar()).toBe(true)
  })

  it('weist ein fehlendes Profil ab — kein Profil ist keine ausreichende Rolle', () => {
    baue(null, 'verwalter')

    expect(inhaltSichtbar()).toBe(false)
    expect(screen.getByText(/Verwaltern vorbehalten/)).toBeDefined()
  })

  // F5 aus dem Review: mindestens ist vom Typ Rolle, nicht auf 'verwalter'
  // beschraenkt — der Satz muss also dem tatsaechlichen Wert folgen, statt
  // "Verwaltern" fest zu verdrahten.
  it('passt das Substantiv der Meldung an mindestens an, statt es fest zu verdrahten', () => {
    baue(profil('verwalter'), 'admin')

    expect(inhaltSichtbar()).toBe(false)
    expect(screen.getByText(/Admins vorbehalten/)).toBeDefined()
    expect(screen.queryByText(/Verwaltern vorbehalten/)).toBeNull()
  })
})
