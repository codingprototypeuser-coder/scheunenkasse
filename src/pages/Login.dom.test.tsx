import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { Login } from './Login'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import type { AuthPhase } from '../auth/authZustand'
import { AppError } from '../lib/errors'

function baue(
  anmelden: Sitzung['anmelden'] = () => Promise.resolve(),
  phase: AuthPhase = 'abgemeldet',
) {
  const sitzung: Sitzung = {
    phase,
    profil: null,
    email: null,
    profilFehler: null,
    anmelden,
    abmelden: () => Promise.resolve(),
    profilNeuLaden: vi.fn(),
  }

  render(
    <SitzungKontext.Provider value={sitzung}>
      <MemoryRouter initialEntries={['/anmelden']}>
        <Routes>
          <Route path="/anmelden" element={<Login />} />
          <Route path="/" element={<p>Startseite</p>} />
        </Routes>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

/** Tippt in ein Feld, so wie React es mitbekommt. */
function tippe(feld: HTMLElement, wert: string) {
  const setzer = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setzer?.call(feld, wert)
  feld.dispatchEvent(new Event('input', { bubbles: true }))
}

function ausfuellenUndSenden(email: string, passwort: string) {
  tippe(screen.getByLabelText('E-Mail-Adresse'), email)
  tippe(screen.getByLabelText('Passwort'), passwort)
  screen.getByRole('button', { name: 'Anmelden' }).click()
}

describe('Aufbau der Maske', () => {
  it('traegt die Ueberschrift Scheunenkasse', () => {
    // Der Rauchtest in e2e/smoke.spec.ts prueft genau diese Ueberschrift als
    // Beweis, dass React gemountet hat. Wird sie hier umbenannt, muss die
    // Zusicherung dort im selben Commit mit.
    baue()

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheunenkasse')
  })

  it('bietet ein E-Mail- und ein Passwortfeld mit Beschriftung', () => {
    baue()

    const email = screen.getByLabelText('E-Mail-Adresse')
    const passwort = screen.getByLabelText('Passwort')

    // type=email bringt am Tresen die richtige Tastatur aufs Handy,
    // type=password verbirgt die Eingabe vor den Umstehenden.
    expect(email.getAttribute('type')).toBe('email')
    expect(passwort.getAttribute('type')).toBe('password')
  })
})

describe('Absenden', () => {
  it('uebergibt die eingegebenen Zugangsdaten', async () => {
    const anmelden = vi.fn(() => Promise.resolve())
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'geheim')

    await waitFor(() =>
      expect(anmelden).toHaveBeenCalledWith('anna.tresen@example.org', 'geheim'),
    )
  })

  it('sperrt die Schaltflaeche waehrend des Sendens', async () => {
    // Ohne die Sperre erzeugt ein doppelter Fingertipp am Tresen zwei
    // Anmeldeversuche und laeuft in die Ratenbegrenzung von GoTrue.
    let loesen: (() => void) | undefined
    const anmelden = vi.fn(() => new Promise<void>((r) => (loesen = r)))
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'geheim')

    const knopf = screen.getByRole('button', { name: /Anmelden|Anmeldung/ })
    await waitFor(() => expect(knopf.hasAttribute('disabled')).toBe(true))

    loesen?.()
    await waitFor(() => expect(anmelden).toHaveBeenCalledTimes(1))
  })
})

describe('Fehler', () => {
  it('zeigt den deutschen Satz und gibt die Maske wieder frei', async () => {
    const anmelden = vi.fn(() =>
      Promise.reject(
        new AppError('E-Mail-Adresse oder Passwort stimmt nicht.', {
          klasse: 'dauerhaft',
          code: 'invalid_credentials',
        }),
      ),
    )
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'falsch')

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(/E-Mail-Adresse oder Passwort/),
    )
    // Wieder bedienbar — sonst muesste man die Seite neu laden, um es noch
    // einmal zu versuchen.
    expect(screen.getByRole('button', { name: 'Anmelden' }).hasAttribute('disabled')).toBe(false)
  })

  it('raeumt den alten Fehler weg, bevor es erneut versucht', async () => {
    let ablehnen = true
    const anmelden = vi.fn(() =>
      ablehnen
        ? Promise.reject(new AppError('E-Mail-Adresse oder Passwort stimmt nicht.', { klasse: 'dauerhaft' }))
        : Promise.resolve(),
    )
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'falsch')
    await waitFor(() => expect(screen.getByRole('alert')).toBeDefined())

    ablehnen = false
    screen.getByRole('button', { name: 'Anmelden' }).click()

    // Ein stehengebliebener Fehler neben einer laufenden Anmeldung ist die
    // widerspruechlichste Ansicht, die eine Maske haben kann.
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('zeigt niemals einen englischen Rohtext', async () => {
    const anmelden = vi.fn(() => Promise.reject(new Error('Invalid login credentials')))
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'falsch')

    await waitFor(() => expect(screen.getByRole('alert')).toBeDefined())
    expect(screen.getByRole('alert').textContent).not.toMatch(/Invalid login credentials/)
  })
})

describe('bereits angemeldet', () => {
  it('leitet weiter statt die Maske zu zeigen', () => {
    // Sonst landet ein Angemeldeter, der /anmelden aufruft, vor einem
    // Formular, das er nicht braucht — und meldet sich im Zweifel neu an.
    baue(() => Promise.resolve(), 'bereit')

    expect(screen.getByText('Startseite')).toBeDefined()
    expect(screen.queryByLabelText('Passwort')).toBeNull()
  })
})
