import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Nutzer } from './Nutzer'
import { ladeNutzer, setzeAktiv, setzeKontakt, setzeRolle } from '../../data/nutzerVerwaltung'
import type { NutzerZeile } from '../../nutzer/typen'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Aufbau wie Lieferanten.dom.test.tsx: ersetztes Datenmodul, Client als
 * beliebiges Objekt, kein SitzungKontext und kein Router — die Seite kennt
 * die Datenbank nicht und die Sitzung nur ueber ist_ich aus der Zeile.
 */
vi.mock('../../data/nutzerVerwaltung')

const CLIENT = {} as Kassenclient

const ICH: NutzerZeile = {
  id: 'p-ich', anzeigename: 'Daniela', anmeldename: 'daniela@example.org', email: null,
  rolle: 'admin', aktiv: true, kontoVorhanden: true, letzteAnmeldung: '2026-09-15T10:00:00+00:00', istIch: true,
}
const BERND: NutzerZeile = {
  id: 'p-bernd', anzeigename: 'Bernd', anmeldename: 'bernd123', email: 'bernd@example.org',
  rolle: 'benutzer', aktiv: true, kontoVorhanden: true, letzteAnmeldung: null, istIch: false,
}
const EHEMALIGE: NutzerZeile = {
  id: 'p-ehem', anzeigename: 'Ehemalige', anmeldename: null, email: null,
  rolle: 'benutzer', aktiv: true, kontoVorhanden: false, letzteAnmeldung: null, istIch: false,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, EHEMALIGE])
  vi.mocked(setzeRolle).mockImplementation((_c, id, rolle) => Promise.resolve({ ...BERND, id, rolle }))
  vi.mocked(setzeAktiv).mockImplementation((_c, id, aktiv) => Promise.resolve({ ...BERND, id, aktiv }))
  vi.mocked(setzeKontakt).mockImplementation((_c, id, anzeigename, email) =>
    Promise.resolve({ ...BERND, id, anzeigename, email }),
  )
})

async function baue() {
  render(<Nutzer client={CLIENT} />)
  await screen.findByRole('table')
}

/** Tippt in ein Feld, so wie React es mitbekommt. */
function tippe(feld: HTMLElement, wert: string) {
  const setzer = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setzer?.call(feld, wert)
  feld.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('Nutzer — Liste', () => {
  it('zeigt den Leerzustand mit Satz statt einer leeren Flaeche', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([])
    render(<Nutzer client={CLIENT} />)

    expect(await screen.findByText(/Konten werden im Supabase-Dashboard angelegt/)).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('zeigt je Zeile Anzeigename, Anmeldename, E-Mail, Rolle, Status und letzte Anmeldung', async () => {
    await baue()

    const bernd = screen.getByRole('row', { name: /Bernd/ })
    expect(bernd.textContent).toContain('bernd123')
    expect(bernd.textContent).toContain('bernd@example.org')
    expect(bernd.textContent).toContain('Aktiv')
    expect(bernd.textContent).toContain('nie')
    expect(screen.getByRole('combobox', { name: 'Rolle von Bernd' })).toBeDefined()
  })

  it('zeigt die eigene Zeile ohne Handlungen, mit dem Satz (R2)', async () => {
    await baue()

    const ich = screen.getByRole('row', { name: /Daniela/ })
    expect(ich.textContent).toContain('Das eigene Konto ändert ein anderer Admin.')
    expect(screen.queryByRole('combobox', { name: 'Rolle von Daniela' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Daniela deaktivieren' })).toBeNull()
  })

  it('zeigt eine Zeile ohne Anmeldekonto gedaempft, ohne Handlungen (R6, N-09)', async () => {
    await baue()

    const ehem = screen.getByRole('row', { name: /Ehemalige/ })
    expect(ehem.textContent).toContain('kein Anmeldekonto')
    expect(screen.queryByRole('combobox', { name: 'Rolle von Ehemalige' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ehemalige bearbeiten' })).toBeNull()
  })

  it('zeigt einen Ladefehler mit dem Satz des Servers und ohne Tabelle', async () => {
    vi.mocked(ladeNutzer).mockRejectedValue(
      new AppError('Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.', { klasse: 'dauerhaft', code: 'SK002' }),
    )
    render(<Nutzer client={CLIENT} />)

    expect(await screen.findByText('Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('Nutzer — Rolle', () => {
  it('speichert die neue Rolle sofort und meldet den Erfolg als Satz', async () => {
    await baue()

    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Bernd' }), { target: { value: 'verwalter' } })

    await waitFor(() => expect(setzeRolle).toHaveBeenCalledWith(CLIENT, 'p-bernd', 'verwalter'))
    expect(await screen.findByRole('status')).toBeDefined()
    expect(screen.getByRole('status').textContent).toContain('Bernd ist jetzt Verwalter.')
    // Die Zeile traegt die zurueckgegebene Rolle, ohne Neuladen.
    expect(ladeNutzer).toHaveBeenCalledTimes(1)
    expect((screen.getByRole('combobox', { name: 'Rolle von Bernd' }) as HTMLSelectElement).value).toBe('verwalter')
  })

  it('zeigt SK108 als Hinweis und laedt die Liste neu', async () => {
    vi.mocked(setzeRolle).mockRejectedValue(
      new AppError('Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.', { klasse: 'dauerhaft', code: 'SK108' }),
    )
    await baue()

    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Bernd' }), { target: { value: 'verwalter' } })

    expect(await screen.findByText('Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.')).toBeDefined()
    await waitFor(() => expect(ladeNutzer).toHaveBeenCalledTimes(2))
  })
})

describe('Nutzer — Status', () => {
  it('fragt vor dem Deaktivieren nach und ruft bei „Abbrechen" nichts', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd deaktivieren' }))
    expect(screen.getByRole('dialog', { name: 'Bernd deaktivieren?' })).toBeDefined()
    expect(screen.getByText('Der nächste Schreibversuch wird abgewiesen.')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(setzeAktiv).not.toHaveBeenCalled()
  })

  it('deaktiviert nach Bestaetigung und wechselt den Knopf auf „Aktivieren"', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd deaktivieren' }))
    fireEvent.click(screen.getByRole('button', { name: 'Deaktivieren' }))

    await waitFor(() => expect(setzeAktiv).toHaveBeenCalledWith(CLIENT, 'p-bernd', false))
    expect(await screen.findByRole('button', { name: 'Bernd aktivieren' })).toBeDefined()
    expect(screen.getByRole('status').textContent).toContain('Bernd ist deaktiviert.')
  })

  it('aktiviert ohne Rueckfrage', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, { ...BERND, aktiv: false }])
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd aktivieren' }))

    await waitFor(() => expect(setzeAktiv).toHaveBeenCalledWith(CLIENT, 'p-bernd', true))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('wartet bei der Bestaetigung auf das Ergebnis und sperrt die Knopfe aller Zeilen sichtbar', async () => {
    const CARLA: NutzerZeile = { ...BERND, id: 'p-carla', anzeigename: 'Carla' }
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, CARLA])
    vi.mocked(setzeAktiv).mockImplementation(() => new Promise(() => {}))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd deaktivieren' }))
    fireEvent.click(screen.getByRole('button', { name: 'Deaktivieren' }))

    await waitFor(() => expect(setzeAktiv).toHaveBeenCalledWith(CLIENT, 'p-bernd', false))
    expect(setzeAktiv).toHaveBeenCalledTimes(1)
    expect((screen.getByRole('combobox', { name: 'Rolle von Bernd' }) as HTMLSelectElement).hasAttribute('disabled')).toBe(true)
    // Der Guard sperrt ALLE Zeilen, nicht nur die laufende — sonst wirkt
    // Carlas Zeile bedienbar, tut aber nichts (stilles Scheitern).
    expect(screen.getByRole('combobox', { name: 'Rolle von Carla' }).hasAttribute('disabled')).toBe(true)
  })
})

describe('Nutzer — Kontaktdaten', () => {
  it('oeffnet den Dialog mit den Werten der Zeile und speichert beide Felder', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    const name = screen.getByLabelText('Anzeigename') as HTMLInputElement
    const email = screen.getByLabelText('E-Mail-Adresse') as HTMLInputElement
    expect(name.value).toBe('Bernd')
    expect(email.value).toBe('bernd@example.org')

    tippe(name, 'Bernd Gesperrt')
    tippe(email, '')
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(setzeKontakt).toHaveBeenCalledWith(CLIENT, 'p-bernd', 'Bernd Gesperrt', null))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('row', { name: /Bernd Gesperrt/ })).toBeDefined()
  })

  it('haelt den Dialog bei einem Fehler offen und zeigt den Satz darin', async () => {
    vi.mocked(setzeKontakt).mockRejectedValue(
      new AppError('Die E-Mail-Adresse ist nicht gültig.', { klasse: 'dauerhaft', code: 'SK112' }),
    )
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(await screen.findByText('Die E-Mail-Adresse ist nicht gültig.')).toBeDefined()
    expect(screen.getByRole('dialog')).toBeDefined()
  })
})
