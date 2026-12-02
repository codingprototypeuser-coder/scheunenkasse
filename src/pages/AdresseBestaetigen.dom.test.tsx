import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { useState } from 'react'
import { AdresseBestaetigen } from './AdresseBestaetigen'
import { bestaetigeAdresse } from '../data/adresseBestaetigen'
import { RequireAuth } from '../auth/RequireAuth'
import { SitzungKontext } from '../auth/sitzungKontext'
import { useSession } from '../auth/useSession'
import type { Sitzung } from '../auth/sitzungKontext'
import type { AuthPhase } from '../auth/authZustand'
import type { Kassenclient } from '../lib/supabase'
import { AppError } from '../lib/errors'

/**
 * MIT FABRIK, NICHT ALS AUTOMOCK, aus demselben Grund wie in
 * PasswortNeu.dom.test.tsx: Ohne Fabrik importierte Vitest das Originalmodul,
 * und dessen Kette darf in der CI ohne Umgebung nicht ausgewertet werden.
 */
vi.mock('../data/adresseBestaetigen', () => ({
  bestaetigeAdresse: vi.fn(),
}))

const client = {} as Kassenclient

const SK153 =
  'Dieser Bestätigungslink passt nicht zu deinem Konto. Bitte mit dem Konto anmelden, an dessen Adresse die Mail ging.'

/**
 * Wie Login.tsx: Solange jemand angemeldet ist, geht es sofort weiter nach
 * `state.von`; erst abgemeldet steht die Maske. So sieht der Test, ob der
 * Ausweg bei SK153 hin und her springt oder sauber auf der Anmeldung landet.
 */
const zurueckgeschickt = vi.fn()

function Anmeldeprobe() {
  const { phase } = useSession()
  const ort = useLocation()
  const von = (ort.state as { von?: string } | null)?.von ?? 'ohne Ziel'
  if (phase !== 'abgemeldet') {
    zurueckgeschickt(von)
    return <Navigate to={von} replace />
  }
  return <p>Anmeldeseite, zurück nach: {von}</p>
}

/** Ein Sitzungszustand, der beim Abmelden wirklich auf `abgemeldet` wechselt. */
function Rahmen({ abmelden, eintrag }: { abmelden: () => void; eintrag: string }) {
  const [phase, setPhase] = useState<AuthPhase>('bereit')
  const sitzung: Sitzung = {
    phase,
    profil: null,
    email: 'anna@example.org',
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    // Wie supabase-js: Die Abmeldung kommt erst nach einem Netzaufruf an,
    // nicht im selben Takt wie der Klick.
    abmelden: () => {
      abmelden()
      return new Promise<void>((fertig) => {
        setTimeout(() => {
          setPhase('abgemeldet')
          fertig()
        }, 0)
      })
    },
    profilNeuLaden: vi.fn(),
  }
  return (
    <SitzungKontext.Provider value={sitzung}>
      <MemoryRouter initialEntries={[eintrag]}>
        <Routes>
          <Route path="/anmelden" element={<Anmeldeprobe />} />
          <Route element={<RequireAuth />}>
            <Route path="/adresse-bestaetigen" element={<AdresseBestaetigen client={client} />} />
            <Route path="/" element={<p>Kasse</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </SitzungKontext.Provider>
  )
}

/**
 * Das Fragment steht zweimal: im MemoryRouter, aus dem die Seite liest, und in
 * der echten Adresszeile von jsdom, aus der sie es entfernt. Im Browser ist
 * beides dieselbe Zeile.
 */
function baue(fragment = '#abc', abmelden: () => void = vi.fn()) {
  window.history.replaceState(null, '', '/adresse-bestaetigen' + fragment)
  render(<Rahmen abmelden={abmelden} eintrag={'/adresse-bestaetigen' + fragment} />)
}

beforeEach(() => {
  vi.resetAllMocks()
})

afterEach(() => {
  window.history.replaceState(null, '', '/')
})

describe('AdresseBestaetigen — erst der Tipp bestätigt', () => {
  it('ruft nichts beim Öffnen und bestätigt nach dem Tipp', async () => {
    vi.mocked(bestaetigeAdresse).mockResolvedValue({ email: 'anna@example.org' })
    baue()

    expect(screen.getByRole('heading', { level: 1, name: 'Adresse bestätigen' })).toBeTruthy()
    expect(
      screen.getByText(
        'Tipp auf „Bestätigen“, damit Mails mit einem neuen Passwort an diese Adresse gehen dürfen.',
      ),
    ).toBeTruthy()
    // Manche Mailprogramme rufen Links probeweise auf (Spec 5.1 b, Punkt 4).
    expect(bestaetigeAdresse).not.toHaveBeenCalled()

    act(() => screen.getByRole('button', { name: 'Bestätigen' }).click())

    expect(await screen.findByText('Deine Adresse ist bestätigt.')).toBeTruthy()
    expect(bestaetigeAdresse).toHaveBeenCalledTimes(1)
    expect(bestaetigeAdresse).toHaveBeenCalledWith(client, 'abc')
    expect(screen.getByRole('link', { name: 'Zur Kasse' }).getAttribute('href')).toBe('/')
    expect(screen.queryByRole('button', { name: 'Bestätigen' })).toBeNull()
  })

  it('räumt den Schlüssel aus der Adresszeile', () => {
    baue('#abc')

    expect(window.location.hash).toBe('')
    expect(window.location.pathname).toBe('/adresse-bestaetigen')
  })

  it('ruft bei einem Doppeltipp nur einmal', async () => {
    let erfuellen: (wert: { email: string }) => void = () => undefined
    vi.mocked(bestaetigeAdresse).mockReturnValue(
      new Promise((aufloesen) => {
        erfuellen = aufloesen
      }),
    )
    baue()

    const knopf = screen.getByRole('button', { name: 'Bestätigen' })
    act(() => knopf.click())
    act(() => knopf.click())
    expect(bestaetigeAdresse).toHaveBeenCalledTimes(1)

    await act(async () => {
      erfuellen({ email: 'anna@example.org' })
      await Promise.resolve()
    })
    expect(await screen.findByText('Deine Adresse ist bestätigt.')).toBeTruthy()
  })
})

describe('AdresseBestaetigen — Fehler', () => {
  it('zeigt bei SK153 den Satz und den Ausweg über ein anderes Konto (Review Focus 4)', async () => {
    vi.mocked(bestaetigeAdresse).mockRejectedValue(
      new AppError(SK153, { klasse: 'dauerhaft', code: 'SK153', status: 400 }),
    )
    const abmelden = vi.fn()
    baue('#abc', abmelden)

    act(() => screen.getByRole('button', { name: 'Bestätigen' }).click())

    expect((await screen.findByRole('alert')).textContent).toContain(SK153)
    const ausweg = screen.getByRole('button', { name: 'Abmelden und mit anderem Konto anmelden' })

    act(() => ausweg.click())

    // Der Schluessel uebersteht den Umweg: Nach der Anmeldung geht es mit ihm
    // zurueck auf diese Seite.
    expect(
      await screen.findByText('Anmeldeseite, zurück nach: /adresse-bestaetigen#abc'),
    ).toBeTruthy()
    expect(abmelden).toHaveBeenCalledTimes(1)
    // Kein Hin und Her: Die Anmeldeseite sah nie eine Sitzung, die sie
    // zurueckgeschickt haette (erst abmelden, dann navigieren).
    expect(zurueckgeschickt).not.toHaveBeenCalled()
  })

  it('bietet den Ausweg bei anderen Fehlern nicht an', async () => {
    const satz =
      'Dieser Bestätigungslink gilt nicht mehr. Bitte einen Admin, dir eine neue Bestätigung zu schicken.'
    vi.mocked(bestaetigeAdresse).mockRejectedValue(
      new AppError(satz, { klasse: 'dauerhaft', code: 'SK154', status: 400 }),
    )
    baue()

    act(() => screen.getByRole('button', { name: 'Bestätigen' }).click())

    expect((await screen.findByRole('alert')).textContent).toContain(satz)
    expect(screen.queryByRole('button', { name: 'Abmelden und mit anderem Konto anmelden' })).toBeNull()
  })

  it('lässt nach einem Netzfehler einen zweiten Versuch mit demselben Schlüssel zu', async () => {
    vi.mocked(bestaetigeAdresse)
      .mockRejectedValueOnce(
        new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
          klasse: 'netz',
          status: 0,
        }),
      )
      .mockResolvedValueOnce({ email: 'anna@example.org' })
    baue()

    act(() => screen.getByRole('button', { name: 'Bestätigen' }).click())
    expect((await screen.findByRole('alert')).textContent).toContain('Netzverbindung prüfen')

    act(() => screen.getByRole('button', { name: 'Bestätigen' }).click())
    expect(await screen.findByText('Deine Adresse ist bestätigt.')).toBeTruthy()
    await waitFor(() => expect(bestaetigeAdresse).toHaveBeenLastCalledWith(client, 'abc'))
  })
})

describe('AdresseBestaetigen — ohne Schlüssel', () => {
  it.each(['', '#'])('zeigt den Leerzustand mit Satz (Fragment %j)', (fragment) => {
    baue(fragment)

    expect(
      screen.getByText('In diesem Link fehlt etwas. Bitte den Knopf in der Mail noch einmal antippen.'),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Bestätigen' })).toBeNull()
    expect(bestaetigeAdresse).not.toHaveBeenCalled()
  })
})
