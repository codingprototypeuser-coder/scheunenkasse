import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { RequireAuth } from './RequireAuth'
import { SitzungKontext } from './sitzungKontext'
import type { Sitzung } from './sitzungKontext'
import type { AuthPhase } from './authZustand'
import { AppError } from '../lib/errors'

/**
 * Der Sitzungszustand wird direkt gesetzt statt ueber den Provider erzeugt.
 * Dadurch kommt in diesem Test weder supabase-js noch ein Zeitverhalten vor —
 * geprueft wird ausschliesslich, WAS eine Phase auf den Bildschirm bringt.
 */
/** Die Anmeldemaske als Probe: Sie zeigt zusaetzlich, wohin es danach zurueckgeht. */
function Anmeldeprobe() {
  const ort = useLocation()
  const von = (ort.state as { von?: string } | null)?.von
  return (
    <>
      <p>Anmeldemaske</p>
      <p>zurück nach: {von ?? 'ohne Ziel'}</p>
    </>
  )
}

function baue(phase: AuthPhase, ueberschreibung: Partial<Sitzung> = {}, eintrag = '/geschuetzt') {
  const sitzung: Sitzung = {
    phase,
    profil: null,
    email: 'anna.tresen@example.org',
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    abmelden: vi.fn(() => Promise.resolve()),
    profilNeuLaden: vi.fn(),
    ...ueberschreibung,
  }

  render(
    <SitzungKontext.Provider value={sitzung}>
      <MemoryRouter initialEntries={[eintrag]}>
        <Routes>
          <Route path="/anmelden" element={<Anmeldeprobe />} />
          <Route element={<RequireAuth />}>
            <Route path="/geschuetzt" element={<p>Geheimer Inhalt</p>} />
            <Route path="/adresse-bestaetigen" element={<p>Geheimer Inhalt</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )

  return sitzung
}

const inhaltSichtbar = () => screen.queryByText('Geheimer Inhalt') !== null
const anmeldemaskeSichtbar = () => screen.queryByText('Anmeldemaske') !== null

describe('durchlassen und umleiten', () => {
  it('zeigt den Inhalt in der Phase bereit', () => {
    baue('bereit')

    expect(inhaltSichtbar()).toBe(true)
  })

  it('leitet ohne Sitzung zur Anmeldung um', () => {
    baue('abgemeldet')

    expect(anmeldemaskeSichtbar()).toBe(true)
    expect(inhaltSichtbar()).toBe(false)
  })

  it('merkt sich beim Umleiten das Fragment mit, nicht nur den Pfad', () => {
    // Der Schluessel des Bestaetigungslinks steht im Fragment (Spez. 3.66).
    // Ohne ihn kaeme der Nutzer nach der Anmeldung auf eine Seite, der der
    // Schluessel fehlt.
    baue('abgemeldet', {}, '/adresse-bestaetigen#abc')

    expect(screen.getByText('zurück nach: /adresse-bestaetigen#abc')).toBeDefined()
  })
})

describe('die Wartephasen zeigen nichts Falsches', () => {
  it('zeigt in laedt weder Inhalt noch Anmeldemaske', () => {
    // Wuerde hier schon die Anmeldemaske stehen, blitzte sie bei jedem
    // Seitenaufruf auf, obwohl der Nutzer angemeldet ist (F-04).
    baue('laedt')

    expect(anmeldemaskeSichtbar()).toBe(false)
    expect(inhaltSichtbar()).toBe(false)
  })

  it('sagt beim Warten, worauf gewartet wird', () => {
    // Eine leere Flaeche ist laut CLAUDE.md ein Fehler.
    baue('profil_laedt')

    expect(screen.getByText(/wird geladen|Anmeldung wird/i)).toBeDefined()
    expect(inhaltSichtbar()).toBe(false)
  })
})

describe('die drei unbequemen Phasen', () => {
  it('erklaert ein fehlendes Profil und bietet das Abmelden an', () => {
    // Genau der Fall bei Anlage im Dashboard, wenn der Trigger nicht lief.
    const sitzung = baue('kein_profil')

    expect(screen.getByRole('alert').textContent).toMatch(/Profil/)
    expect(inhaltSichtbar()).toBe(false)

    // Ohne Abmelden saesse jemand, der sich im Konto vertan hat, fest.
    screen.getByRole('button', { name: 'Abmelden' }).click()
    expect(sitzung.abmelden).toHaveBeenCalled()
  })

  it('laesst bei fehlendem Profil einen zweiten Anlauf zu', () => {
    // Der Regelfall dieser Etappe: Anna ruft an, der Admin traegt das Profil
    // in dreissig Sekunden nach und sagt "probier's noch mal". Ohne Knopf
    // bleibt ihr nur Abmelden und neu anmelden — oder die Seite neu laden,
    // worauf am Tresen niemand kommt.
    const sitzung = baue('kein_profil')

    screen.getByRole('button', { name: 'Erneut versuchen' }).click()

    expect(sitzung.profilNeuLaden).toHaveBeenCalled()
  })

  it('nennt die Sperre beim Namen und zeigt das betroffene Konto', () => {
    const sitzung = baue('deaktiviert')

    const meldung = screen.getByRole('alert').textContent ?? ''
    expect(meldung).toMatch(/gesperrt|deaktiviert/)
    // Die Adresse gehoert dazu: Sonst weiss der Admin am Telefon nicht,
    // welches Konto er freischalten soll.
    expect(meldung).toMatch(/anna.tresen@example.org/)

    screen.getByRole('button', { name: 'Abmelden' }).click()
    expect(sitzung.abmelden).toHaveBeenCalled()
  })

  it('zeigt auf der Sperrseite den Nutzernamen statt der Kunstadresse (R4)', () => {
    baue('deaktiviert', { email: 'bernd123@konto.scheunenkasse.invalid' })

    const meldung = screen.getByRole('alert').textContent ?? ''
    expect(meldung).toMatch(/Angemeldet als bernd123/)
    expect(meldung).not.toMatch(/konto\.scheunenkasse\.invalid/)
  })

  it('zeigt bei einem Profilfehler den Satz des Servers und laesst es erneut versuchen', () => {
    const fehler = new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
      klasse: 'netz',
    })
    const sitzung = baue('profil_fehler', { profilFehler: fehler })

    expect(screen.getByRole('alert').textContent).toMatch(/Netzverbindung prüfen/)

    screen.getByRole('button', { name: 'Erneut versuchen' }).click()
    expect(sitzung.profilNeuLaden).toHaveBeenCalled()
  })

  it('bleibt auch ohne mitgelieferten Fehler aussagefaehig', () => {
    // profilFehler koennte null sein, wenn die Phase anders zustande kommt.
    // Eine leere Fehlermeldung waere die schlimmste aller Ansichten.
    baue('profil_fehler')

    expect(screen.getByRole('alert').textContent).not.toBe('')
  })
})
