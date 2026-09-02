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

  it('raeumt den alten Fehler weg, BEVOR der zweite Versuch laeuft', async () => {
    // Der zweite Versuch haengt absichtlich. Loeste er sich sofort auf, wuerde
    // die Zusicherung erst nach der Antwort erreicht — und der Test koennte
    // nicht unterscheiden, ob der Fehler vor dem Absenden verschwindet oder
    // erst danach. Genau das ist aber die Aussage: Ein stehengebliebener
    // Fehler neben einer laufenden Anmeldung ist die widerspruechlichste
    // Ansicht, die eine Maske haben kann.
    let zweiterVersuch: (() => void) | undefined
    let ablehnen = true
    const anmelden = vi.fn(() =>
      ablehnen
        ? Promise.reject(
            new AppError('E-Mail-Adresse oder Passwort stimmt nicht.', { klasse: 'dauerhaft' }),
          )
        : new Promise<void>((r) => (zweiterVersuch = r)),
    )
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'falsch')
    await waitFor(() => expect(screen.getByRole('alert')).toBeDefined())

    ablehnen = false
    screen.getByRole('button', { name: 'Anmelden' }).click()

    // Im haengenden Zustand: Fehler weg, Schaltflaeche gesperrt.
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(screen.getByRole('button', { name: /Anmelden|Anmeldung/ }).hasAttribute('disabled')).toBe(
      true,
    )

    zweiterVersuch?.()
  })

  it('protokolliert die technische Ursache, ohne Zugangsdaten preiszugeben', async () => {
    // AppError.ursache traegt den englischen Rohtext, damit er nicht verloren
    // geht. Ohne diese Zeile ginge er es doch — im ganzen Quellbaum las ihn
    // niemand. Was NICHT hineingehoert, ist die eingegebene Adresse oder gar
    // das Passwort.
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const anmelden = vi.fn(() =>
      Promise.reject(
        new AppError('E-Mail-Adresse oder Passwort stimmt nicht.', {
          klasse: 'dauerhaft',
          code: 'invalid_credentials',
          status: 400,
          ursache: 'Invalid login credentials',
        }),
      ),
    )
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'geheim-und-privat')

    await waitFor(() => expect(warnung).toHaveBeenCalled())
    const protokoll = warnung.mock.calls.flat().map(String).join(' ')
    expect(protokoll).toMatch(/invalid_credentials/)
    expect(protokoll).toMatch(/Invalid login credentials/)
    expect(protokoll).not.toMatch(/geheim-und-privat/)
    expect(protokoll).not.toMatch(/anna.tresen@example.org/)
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
  // Login zeigt die Maske ausschliesslich in 'abgemeldet'. Jede andere Phase
  // bedeutet: Es gibt eine Sitzung — und was daraus folgt, entscheidet
  // RequireAuth an einer Stelle. Wuerde die Maske bei kein_profil oder
  // deaktiviert stehen bleiben, erreichte der Nutzer die erklaerende Ansicht
  // nie und probierte stattdessen Passwoerter durch.
  it.each(['bereit', 'profil_laedt', 'kein_profil', 'deaktiviert', 'profil_fehler'] as const)(
    'leitet in der Phase %s weiter statt die Maske zu zeigen',
    (phase) => {
      baue(() => Promise.resolve(), phase)

      expect(screen.getByText('Startseite')).toBeDefined()
      expect(screen.queryByLabelText('Passwort')).toBeNull()
    },
  )

  it('zeigt in laedt weder Maske noch Weiterleitung', () => {
    // 'laedt' heisst: Es ist noch nicht bekannt, ob eine Sitzung existiert.
    // Wuerde hier weitergeleitet, landete ein Abgemeldeter kurz auf einer
    // geschuetzten Route und wuerde von dort zurueckgeworfen — ein Flackern.
    baue(() => Promise.resolve(), 'laedt')

    expect(screen.queryByLabelText('Passwort')).toBeNull()
    expect(screen.queryByText('Startseite')).toBeNull()
  })
})
