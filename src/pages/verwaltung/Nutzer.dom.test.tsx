import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Nutzer } from './Nutzer'
import {
  ladeNutzer,
  ladeRuecksetzcode,
  legeNutzerAn,
  sendeTestmail,
  setzeAktiv,
  setzeKontakt,
  setzeMails,
  setzeRolle,
  versucheMailsErneut,
  ladeMailStoerungen,
  schickeStartcode,
  sendeBestaetigung,
} from '../../data/nutzerVerwaltung'
import { fordereRuecksetzungAn } from '../../auth/passwort'
import type { NutzerZeile, Ruecksetzcode } from '../../nutzer/typen'
import {
  erneutSatz,
  MAILS_NUR_VERWALTER,
  MAILS_OHNE_ADRESSE,
  STOERUNG_ERNEUT_HINWEIS,
  stoerungSatz,
  TESTMAIL_SCHON_ANGELEGT,
  TESTMAIL_UNTERWEGS,
  VERSAND_STEHT_TITEL,
} from '../../nutzer/mailstand'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { pruefeZeilenschalter, telefonrollen } from '../../test/zeilenschalter'

/**
 * Aufbau wie Lieferanten.dom.test.tsx: ersetztes Datenmodul, Client als
 * beliebiges Objekt, kein SitzungKontext und kein Router — die Seite kennt
 * die Datenbank nicht und die Sitzung nur ueber ist_ich aus der Zeile.
 */
vi.mock('../../data/nutzerVerwaltung')
// Anfordern laeuft ueber einen Auth-Endpunkt, nicht ueber eine RPC — deshalb
// ein zweites Modul.
//
// MIT FABRIK, NICHT ALS AUTOMOCK: Ein vi.mock ohne Fabrik importiert das
// Original, um dessen Form zu lesen — und src/auth/passwort.ts zieht den
// supabase-Einzelclient nach, der ohne Umgebungsvariablen beim Auswerten
// WIRFT. Lokal deckt .env.local das zu, in der CI nicht.
vi.mock('../../auth/passwort', () => ({
  fordereRuecksetzungAn: vi.fn(),
}))

const CLIENT = {} as Kassenclient

const ICH: NutzerZeile = {
  id: 'p-ich', anzeigename: 'Daniela', anmeldename: 'daniela@example.org', email: null,
  rolle: 'admin', aktiv: true, kontoVorhanden: true, letzteAnmeldung: '2026-09-15T10:00:00+00:00', istIch: true,
  mailsEmpfangen: false, mailLetzte: null, emailBestaetigt: false, hatPasswort: true,
}
const BERND: NutzerZeile = {
  id: 'p-bernd', anzeigename: 'Bernd', anmeldename: 'bernd123', email: 'bernd@example.org',
  rolle: 'benutzer', aktiv: true, kontoVorhanden: true, letzteAnmeldung: '2026-09-14T19:00:00+00:00', istIch: false,
  // Ein Altkonto mit Passwort und unbestaetigter Adresse (Spezifikation 3.66):
  // Die Ruecksetzung geht hier den bisherigen Weg (lesen, anfordern, lesen).
  mailsEmpfangen: false, mailLetzte: null, emailBestaetigt: false, hatPasswort: true,
}
const EHEMALIGE: NutzerZeile = {
  id: 'p-ehem', anzeigename: 'Ehemalige', anmeldename: null, email: null,
  rolle: 'benutzer', aktiv: true, kontoVorhanden: false, letzteAnmeldung: null, istIch: false,
  mailsEmpfangen: false, mailLetzte: null, emailBestaetigt: false, hatPasswort: false,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, EHEMALIGE])
  vi.mocked(setzeRolle).mockImplementation((_c, id, rolle) => Promise.resolve({ ...BERND, id, rolle }))
  vi.mocked(setzeAktiv).mockImplementation((_c, id, aktiv) => Promise.resolve({ ...BERND, id, aktiv }))
  vi.mocked(setzeKontakt).mockImplementation((_c, id, anzeigename, email) =>
    Promise.resolve({ ...BERND, id, anzeigename, email }),
  )
  vi.mocked(ladeRuecksetzcode).mockResolvedValue(KEIN_CODE)
  vi.mocked(fordereRuecksetzungAn).mockResolvedValue(undefined)
  vi.mocked(ladeMailStoerungen).mockResolvedValue({ gescheitert: 0, versandSteht: false })
  vi.mocked(sendeTestmail).mockResolvedValue({ bereitsAngelegt: false })
  vi.mocked(versucheMailsErneut).mockResolvedValue(0)
  // anmeldename mitgeben: Die Zusicherung unten spricht ueber genau diese
  // Adresse, und ein geerbtes 'bernd123' liesse sie wie einen Zufall aussehen.
  vi.mocked(legeNutzerAn).mockResolvedValue({
    ...BERND, id: 'p-neu', anzeigename: 'Neu am Tresen', anmeldename: 'neu.tresen', email: 'neu@example.org',
    letzteAnmeldung: null, hatPasswort: false,
  })
  vi.mocked(schickeStartcode).mockImplementation((_c, id) => Promise.resolve({ ...OHNE_PASSWORT, id }))
  vi.mocked(sendeBestaetigung).mockImplementation((_c, id) => Promise.resolve({ ...BERND, id }))
})

/** Ein neues Konto der Rolle Benutzer, das sich noch nie angemeldet hat (Spezifikation 3.66). */
const OHNE_PASSWORT: NutzerZeile = {
  ...BERND, id: 'p-carla', anzeigename: 'Carla', anmeldename: 'carla', email: 'carla@example.org',
  letzteAnmeldung: null, hatPasswort: false,
}
/** Ein Konto mit Passwort und bestaetigter Adresse: Der Ruecksetzcode geht per Mail. */
const BESTAETIGT: NutzerZeile = {
  ...BERND, id: 'p-dora', anzeigename: 'Dora', anmeldename: 'dora', email: 'dora@example.org',
  emailBestaetigt: true,
}

const KEIN_CODE: Ruecksetzcode = {
  code: null, angefordertAm: null, gueltigBis: null, zuvorGelesenVon: null, zuvorGelesenAm: null,
}

const CODE: Ruecksetzcode = {
  code: '24681357',
  angefordertAm: '2026-09-15T21:00:00+00:00',
  gueltigBis: '2026-09-15T22:00:00+00:00',
  zuvorGelesenVon: null,
  zuvorGelesenAm: null,
}

async function baue() {
  render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
  await screen.findByRole('table')
}

/**
 * Oeffnet die Ruecksetzung einer Zeile und bestaetigt die Rueckfrage
 * (Spezifikation 3.7); vorher lief sie schon beim Klick in der Zeile.
 */
function setzeZurueck(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `Passwort von ${name} zurücksetzen` }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Zurücksetzen' }))
}

/** Tippt in ein Feld, so wie React es mitbekommt. */
function tippe(feld: HTMLElement, wert: string) {
  const setzer = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setzer?.call(feld, wert)
  feld.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Oeffnet „Anlegen“ und fuellt die drei Pflichtfelder; die Rolle bleibt Benutzer. */
function fuelleAnlegen(werte: { anmeldename?: string; anzeigename?: string; email?: string } = {}) {
  fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }))
  fireEvent.change(screen.getByLabelText('Anmeldename'), { target: { value: werte.anmeldename ?? 'neu.tresen' } })
  fireEvent.change(screen.getByLabelText('Anzeigename'), { target: { value: werte.anzeigename ?? 'Neu am Tresen' } })
  fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), { target: { value: werte.email ?? 'neu@example.org' } })
}

describe('Nutzer — Liste', () => {
  it('zeigt den Leerzustand mit Satz statt einer leeren Flaeche', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([])
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)

    // Auf den Dashboard-Satz zu pruefen taugt hier NICHT mehr: Er steht seit
    // dem 17.09.2026 dauerhaft ueber der Tabelle, diese Probe faende ihn also
    // auch dann, wenn der Leerzustand ganz fehlte. Geprueft wird der Satz, den
    // nur der Leerzustand traegt.
    expect(await screen.findByText(/Sobald ein Konto angelegt ist/)).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    await baue()

    expect(screen.getByRole('heading', { level: 2, name: 'Nutzer' })).toBeDefined()
    expect(screen.getByText(/Konten anlegen, Rollen ändern/).textContent).toMatch(/Passwörter\s+zurücksetzen\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=nutzer#nutzer')
  })

  // Der Satz stand bis zum 17.09.2026 NUR am Leerzustand — und "noch keine
  // Nutzer" tritt nie ein, weil immer mindestens der Admin dasteht, der gerade
  // hinsieht. Er war damit ab dem ersten Tag unsichtbar, und ein Admin, der
  // "Nutzer anlegen" suchte, fand weder den Knopf noch den Grund.
  //
  // Dieselbe Lehre steht seit Ergaenzung 1.4 in F-23 fuer die Lieferungsliste:
  // Ein Weg, der allein am Leerzustand haengt, ist ab dem ersten Datensatz
  // fort. Diese Probe haelt sie fuer die Nutzerseite fest.
  //
  // Seit Etappe 15 legt die Anwendung Konten selbst an (ueber den
  // Anlegen-Knopf, siehe unten) statt im Supabase-Dashboard — der Satz dazu
  // steht nicht mehr hier, sondern im eigenen describe-Block.
  it('nennt auch bei gefuellter Liste den Startcode statt eines Passworts und dass nicht geloescht wird', async () => {
    await baue()

    expect(screen.getByText(/sondern einen Startcode\./)).toBeDefined()
    expect(screen.getByText(/Gelöscht wird nicht/)).toBeDefined()
  })

  it('zeigt je Zeile Anzeigename, Anmeldename, E-Mail, Rolle, Status und letzte Anmeldung', async () => {
    await baue()

    const bernd = screen.getByRole('row', { name: /Bernd/ })
    expect(bernd.textContent).toContain('bernd123')
    expect(bernd.textContent).toContain('bernd@example.org')
    expect(bernd.textContent).toContain('Aktiv')
    expect(bernd.textContent).toContain('14.09.2026')
    expect(screen.getByRole('combobox', { name: 'Rolle von Bernd' })).toBeDefined()
  })

  it('schreibt "keine Adresse" in eine leere E-Mail-Zelle, keinen Gedankenstrich (Spezifikation 3.8, 3.66)', async () => {
    await baue()

    const ich = screen.getByRole('row', { name: /Daniela/ })
    const email = within(ich).getAllByRole('cell').find((z) => z.getAttribute('data-label') === 'E-Mail')
    expect(email?.textContent).toBe('keine Adresse')
    expect(ich.textContent).not.toMatch(/[—–]/)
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
    // Ohne Anmeldung steht „nie“, kein leeres Feld (Runbook 1.4).
    expect(ehem.textContent).toContain('nie')
    expect(screen.queryByRole('combobox', { name: 'Rolle von Ehemalige' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ehemalige bearbeiten' })).toBeNull()
  })

  it('zeigt einen Ladefehler mit dem Satz des Servers und ohne Tabelle', async () => {
    vi.mocked(ladeNutzer).mockRejectedValue(
      new AppError('Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.', { klasse: 'dauerhaft', code: 'SK002' }),
    )
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)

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

describe('Nutzer — Rolle herabstufen (Spezifikation 3.7)', () => {
  const ANNA: NutzerZeile = { ...BERND, id: 'p-anna', anzeigename: 'Anna', anmeldename: 'anna', rolle: 'admin' }
  const CARLA: NutzerZeile = { ...BERND, id: 'p-carla', anzeigename: 'Carla', anmeldename: 'carla', rolle: 'verwalter' }

  function rolleVon(name: string) {
    return screen.getByRole('combobox', { name: `Rolle von ${name}` }) as HTMLSelectElement
  }

  beforeEach(() => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, ANNA, CARLA])
  })

  it('fragt vor dem Herabstufen nach, zeigt bis dahin die alte Rolle und ruft bei „Abbrechen“ nichts', async () => {
    await baue()

    fireEvent.change(rolleVon('Anna'), { target: { value: 'verwalter' } })

    const dialog = screen.getByRole('dialog', { name: 'Rolle von Anna ändern?' })
    expect(within(dialog).getByText(
      'Als Verwalter kann Anna keine Nutzer mehr verwalten und keine Abrechnung mehr korrigieren.',
    )).toBeDefined()
    expect(within(dialog).queryByText('Das lässt sich nicht rückgängig machen.')).toBeNull()
    expect(rolleVon('Anna').value).toBe('admin')

    const knoepfe = within(dialog).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', 'Herabstufen'])
    expect(knoepfe[1]?.className).toContain('bg-gefahr')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(setzeRolle).not.toHaveBeenCalled()
    expect(rolleVon('Anna').value).toBe('admin')
  })

  it('stuft nach Bestaetigung genau einmal herab', async () => {
    await baue()

    fireEvent.change(rolleVon('Carla'), { target: { value: 'benutzer' } })
    const dialog = screen.getByRole('dialog', { name: 'Rolle von Carla ändern?' })
    expect(within(dialog).getByText(/Als Benutzer kann Carla keine Bons mehr zurücknehmen/)).toBeDefined()
    // Der Satz zaehlt auf, was wegfaellt (N-16) — seit 3.18 auch „Einkauf",
    // das vorher in „Lager" mitgemeint war.
    expect(
      within(dialog).getByText(/und sieht Einkauf, Getränke und Preise, Lager und Berichte nicht mehr\./),
    ).toBeDefined()
    // Von Verwalter aus fehlt der Admin-Zusatz.
    expect(within(dialog).queryByText(/Nutzerverwaltung/)).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Herabstufen' }))

    await waitFor(() => expect(setzeRolle).toHaveBeenCalledWith(CLIENT, 'p-carla', 'benutzer'))
    expect(setzeRolle).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('nennt beim Herabstufen von Admin auf Benutzer auch die Nutzerverwaltung', async () => {
    await baue()

    fireEvent.change(rolleVon('Anna'), { target: { value: 'benutzer' } })
    expect(within(screen.getByRole('dialog')).getByText(/Auch die Nutzerverwaltung und das Korrigieren einer Abrechnung fallen weg/)).toBeDefined()
  })

  it('hebt ohne Rueckfrage an', async () => {
    await baue()

    fireEvent.change(rolleVon('Carla'), { target: { value: 'admin' } })

    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(setzeRolle).toHaveBeenCalledWith(CLIENT, 'p-carla', 'admin'))
  })
})

describe('Nutzer — Status', () => {
  it('fragt vor dem Deaktivieren nach und ruft bei „Abbrechen" nichts', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd deaktivieren' }))
    const dialog = screen.getByRole('dialog', { name: 'Bernd deaktivieren?' })
    expect(within(dialog).getByText('Der nächste Schreibversuch wird abgewiesen.')).toBeDefined()
    // Zuruecknehmbar, also ohne Endgueltig-Satz, aber mit dem Rueckweg (Spezifikation 3.7).
    expect(within(dialog).getByText('Mit „Aktivieren“ lässt es sich zurücknehmen.')).toBeDefined()
    expect(within(dialog).queryByText('Das lässt sich nicht rückgängig machen.')).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    expect(setzeAktiv).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('stellt „Abbrechen“ zuerst und den roten Knopf dahinter (Spezifikation 3.7)', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd deaktivieren' }))
    // jsdom baut den Fokus von showModal() nicht nach; die Reihenfolge ist
    // das, was ihn im Browser auf „Abbrechen“ legt.
    const knoepfe = within(screen.getByRole('dialog')).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', 'Deaktivieren'])
    expect(knoepfe[1]?.className).toContain('bg-gefahr')
  })

  it('deaktiviert nach Bestaetigung und wechselt den Knopf auf „Aktivieren"', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd deaktivieren' }))
    fireEvent.click(screen.getByRole('button', { name: 'Deaktivieren' }))

    await waitFor(() => expect(setzeAktiv).toHaveBeenCalledWith(CLIENT, 'p-bernd', false))
    expect(setzeAktiv).toHaveBeenCalledTimes(1)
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
  it('sagt ohne Anzeigenamen, warum „Speichern“ grau ist (Spez 3.105)', async () => {
    await baue()
    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    const name = screen.getByLabelText('Anzeigename')
    expect(name.getAttribute('aria-describedby')).toBeNull()
    tippe(name as HTMLInputElement, ' ')
    expect(name.getAttribute('aria-describedby')).toBe(screen.getByText('Bitte einen Anzeigenamen eintragen.').id)
  })

  it('oeffnet den Dialog mit den Werten der Zeile und speichert beide Felder', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    const name = screen.getByLabelText('Anzeigename') as HTMLInputElement
    const email = screen.getByLabelText('E-Mail-Adresse') as HTMLInputElement
    expect(name.value).toBe('Bernd')
    expect(email.value).toBe('bernd@example.org')

    tippe(name, 'Bernd Gesperrt')
    // Aendern statt leeren: Eine eingetragene Adresse laesst sich nicht
    // loeschen (SK147, Spezifikation 3.66).
    tippe(email, 'bernd.neu@example.org')
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(setzeKontakt).toHaveBeenCalledWith(CLIENT, 'p-bernd', 'Bernd Gesperrt', 'bernd.neu@example.org'),
    )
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

  it('nimmt den Fehlerkasten einer fremden Handlung zurueck, sobald gespeichert wird', async () => {
    vi.mocked(setzeRolle).mockRejectedValue(
      new AppError('Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.', {
        klasse: 'dauerhaft', code: 'SK108',
      }),
    )
    await baue()

    // Erst ein gescheiterter Rollenwechsel — der Kasten oben spricht von
    // GENAU dieser Handlung.
    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Bernd' }), { target: { value: 'verwalter' } })
    expect(await screen.findByText('Die Änderung wurde nicht gespeichert')).toBeTruthy()

    // Danach eine andere Handlung, die gelingt. Stuenden beide Saetze
    // nebeneinander, laese der Tresen den Erfolgssatz der Kontaktdaten unter
    // der Fehlerueberschrift des gescheiterten Rollenwechsels — derselbe
    // Widerspruch, den R3 beim Anlegen mit einem eigenen Kasten ausgeraeumt
    // hat.
    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('sind gespeichert.'))
    expect(screen.queryByText('Die Änderung wurde nicht gespeichert')).toBeNull()
  })

  it('nimmt den Erfolgssatz einer fremden Handlung zurueck, auch wenn das Speichern reisst', async () => {
    vi.mocked(setzeKontakt).mockRejectedValue(
      new AppError('Die E-Mail-Adresse ist nicht gültig.', { klasse: 'dauerhaft', code: 'SK112' }),
    )
    await baue()

    // Erst ein gelungener Rollenwechsel — sein Satz gehoert zu dieser
    // abgeschlossenen Handlung.
    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Bernd' }), { target: { value: 'verwalter' } })
    expect((await screen.findByRole('status')).textContent).toContain('Bernd ist jetzt Verwalter.')

    // Die naechste Handlung beginnt und reisst. Der alte Satz bleibt zwar
    // wahr, spricht aber von etwas anderem als dem, was der Tresen gerade
    // vor sich hat — dieselbe Regel wie in fuehreAus, das beide Saetze am
    // Aufrufbeginn raeumt.
    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(await screen.findByText('Die E-Mail-Adresse ist nicht gültig.')).toBeDefined()
    expect(screen.queryByRole('status')).toBeNull()
  })
})


describe('Nutzer — Symbolknoepfe am Rechner', () => {
  // Entscheidung vom 25.11.2026: Am Rechner nur das Symbol, damit die Tabelle
  // passt. Seit der Spalte „Mails“ beginnt der Rechner hier bei 64rem
  // (`kartenliste-lg`, index.css); darunter Karten mit Symbol und Wort.
  // jsdom kennt keine Breakpoints, also an den Klassen gemessen; die Breite
  // misst die Handabnahme im Browser.
  const FAELLE = [
    { name: 'Bernd deaktivieren', wort: 'Deaktivieren', symbol: 'deaktivieren', aktiv: true },
    { name: 'Bernd bearbeiten', wort: 'Bearbeiten', symbol: 'bearbeiten', aktiv: true },
    { name: 'Passwort von Bernd zurücksetzen', wort: 'Passwort zurücksetzen', symbol: 'passwort', aktiv: true },
    { name: 'Bernd aktivieren', wort: 'Aktivieren', symbol: 'aktivieren', aktiv: false },
    { name: 'Bestätigung an Bernd schicken', wort: 'Bestätigung schicken', symbol: 'bestaetigen', aktiv: true },
  ]

  for (const fall of FAELLE) {
    it(`zeigt „${fall.name}“ mit Symbol, Hinweis und dem Wort nur unter 64rem`, async () => {
      vi.mocked(ladeNutzer).mockResolvedValue([ICH, { ...BERND, aktiv: fall.aktiv }])
      await baue()

      // Der zugaengliche Name bleibt genau das aria-label. Der title traegt
      // denselben Text: so liest der Screenreader ihn nicht ein zweites Mal
      // als Beschreibung vor (Pruefbefund 25.11.2026).
      const knopf = screen.getByRole('button', { name: fall.name })
      expect(knopf.getAttribute('title')).toBe(fall.name)
      expect(knopf.querySelector(`svg[data-symbol="${fall.symbol}"]`)).not.toBeNull()
      const wort = within(knopf).getByText(fall.wort)
      expect(wort.tagName).toBe('SPAN')
      expect(wort.className.split(' ')).toContain('lg:hidden')
    })
  }

  it('stellt die Knoepfe der Zeile als Quadrate nebeneinander', async () => {
    await baue()

    const raster = screen.getByRole('button', { name: 'Bernd bearbeiten' }).parentElement
    expect(raster?.className).toContain('lg:[&>*]:w-touch')
    expect(raster?.className).toContain('lg:grid-flow-col')
  })

  it('klappt die Tabelle schon unter 64rem in Karten', async () => {
    // Mit acht Spalten braucht die Tabelle mindestens 832 px; bei 768 px
    // Fenster hat der Inhalt 736 px, und „Aktionen“ lag ausserhalb des
    // Bildes (gemessen am 28.11.2026). `kartenliste-lg` ist der einzige
    // Aufhaenger dafuer, `kartenliste` traegt weiter die Karten unter 48rem.
    await baue()

    const tabelle = screen.getByRole('table')
    expect(tabelle.classList.contains('kartenliste-lg')).toBe(true)
    expect(tabelle.classList.contains('kartenliste')).toBe(true)
    // Keine md:-Klasse in den Zeilen: Zwischen 48 und 64rem ist die Zeile
    // eine Karte, und eine md:-Klasse gaebe ihr Tabellenformen. Ausnahme:
    // Der Schalter der kompakten Zeile verschwindet ab 48rem (Spez 3.99).
    const zeilen = Array.from(tabelle.querySelectorAll('tbody tr'))
    expect(zeilen.length).toBeGreaterThan(0)
    for (const zeile of zeilen) {
      const klassen = Array.from(zeile.querySelectorAll('[class]')).flatMap((e) => Array.from(e.classList))
      expect(klassen.filter((k) => k.startsWith('md:') && k !== 'md:hidden')).toEqual([])
    }
  })

  it('bricht Adressen nur nach „@“ und Punkten um, nicht mitten im Wort', async () => {
    // Mit overflow-wrap:anywhere quetschte die Tabelle die E-Mail-Spalte auf
    // 44 px, Adressen standen in Stuecken von drei Zeichen (Pruefung in prod,
    // 25.11.2026). <wbr> nach „@“ und Punkt legt die Mindestbreite auf das
    // laengste Stueck.
    await baue()

    const zellen = within(screen.getByRole('row', { name: /Bernd/ })).getAllByRole('cell')
    const email = zellen.find((z) => z.getAttribute('data-label') === 'E-Mail')
    expect(email?.className).not.toContain('[overflow-wrap:anywhere]')
    // Die Adresse steht im ersten Kind, der Stand darunter im zweiten (3.66).
    const adresse = email?.firstElementChild
    expect(adresse?.textContent).toBe('bernd@example.org')
    expect(adresse?.innerHTML).toBe('bernd<wbr>@<wbr>example.<wbr>org')
  })

  it('erlaubt in den langen Spaltenkoepfen genau eine Trennstelle', async () => {
    await baue()

    const koepfe = screen.getAllByRole('columnheader').map((k) => k.textContent)
    expect(koepfe).toContain('Anzeige\u00ADname')
    expect(koepfe).toContain('Anmelde\u00ADname')
  })

  it('setzt die Umbruchstellen auch im Anmeldenamen', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, { ...BERND, anmeldename: 'bernd.meier@example.org' }])
    await baue()

    const zellen = within(screen.getByRole('row', { name: /Bernd/ })).getAllByRole('cell')
    const anmeldename = zellen.find((z) => z.getAttribute('data-label') === 'Anmeldename')
    expect(anmeldename?.className).not.toContain('[overflow-wrap:anywhere]')
    expect(anmeldename?.innerHTML).toBe('bernd.<wbr>meier<wbr>@<wbr>example.<wbr>org')
  })
})


describe('Nutzer — Passwort zuruecksetzen', () => {
  it('bietet die Ruecksetzung nur bei aktiven Konten mit Anmeldekonto an', async () => {
    const INAKTIV: NutzerZeile = { ...BERND, id: 'p-inaktiv', anzeigename: 'Carla', aktiv: false }
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, EHEMALIGE, INAKTIV])
    await baue()

    expect(screen.getByRole('button', { name: 'Passwort von Bernd zurücksetzen' })).toBeTruthy()
    // Das eigene Konto (SK107), ein Profil ohne Konto (SK109) und ein
    // deaktiviertes (SK114) tragen den Knopf nicht — ein Knopf, der
    // verlaesslich in einen Fehler laeuft, ist keiner.
    expect(screen.queryByRole('button', { name: 'Passwort von Daniela zurücksetzen' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Passwort von Ehemalige zurücksetzen' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Passwort von Carla zurücksetzen' })).toBeNull()
  })

  it('fragt vor dem Zuruecksetzen nach und liest bei „Abbrechen“ nichts (Spezifikation 3.7)', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Passwort von Bernd zurücksetzen' }))
    const dialog = screen.getByRole('dialog', { name: 'Passwort von Bernd zurücksetzen?' })
    expect(within(dialog).getByText(/Liegt noch ein gültiger Code vor, wird genau dieser wieder angezeigt/)).toBeDefined()
    expect(within(dialog).getByText(/Wer den Code ansieht, wird mitgeschrieben/)).toBeDefined()
    expect(within(dialog).queryByText('Das lässt sich nicht rückgängig machen.')).toBeNull()

    const knoepfe = within(dialog).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', 'Zurücksetzen'])
    // Nicht rot: Eine Ruecksetzung nimmt nichts weg.
    expect(knoepfe[1]?.className).not.toContain('bg-gefahr')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(ladeRuecksetzcode).not.toHaveBeenCalled()
    expect(fordereRuecksetzungAn).not.toHaveBeenCalled()
  })

  it('liest nach Bestaetigung genau einmal, wenn ein gueltiger Code vorliegt', async () => {
    vi.mocked(ladeRuecksetzcode).mockResolvedValue(CODE)
    await baue()

    setzeZurueck('Bernd')

    await waitFor(() => expect(screen.getByText('24681357')).toBeTruthy())
    expect(ladeRuecksetzcode).toHaveBeenCalledTimes(1)
    // findByRole und nicht getByRole: getByText findet den Code schon im
    // gerenderten, aber noch geschlossenen <dialog> — showModal() laeuft erst
    // im Effekt danach. Unter Last in der CI lag eine Abfrage genau in diesem
    // Fenster (main 115e73a, 27.11.2026) und sah noch keinen Dialog.
    expect(await screen.findByRole('dialog', { name: 'Passwort von Bernd zurücksetzen' })).toBeTruthy()
  })

  it('fordert an, wenn kein Code vorliegt, und zeigt danach den geholten Code', async () => {
    vi.mocked(ladeRuecksetzcode)
      .mockResolvedValueOnce(KEIN_CODE)
      .mockResolvedValueOnce(CODE)
    await baue()
    setzeZurueck('Bernd')

    await waitFor(() => expect(screen.getByText('24681357')).toBeTruthy())
    expect(fordereRuecksetzungAn).toHaveBeenCalledWith('bernd123@konto.scheunenkasse.invalid')
    expect(ladeRuecksetzcode).toHaveBeenCalledTimes(2)
  })

  /**
   * DIE ZUSICHERUNG, WEGEN DER DIE SEITE ERST LIEST.
   *
   * GoTrue haelt einen Token je Konto und drosselt /recover je Adresse auf 60
   * Sekunden. Unbesehen anzufordern entwertete also den Code, den der Admin
   * gerade vorgelesen hat, und liefe beim zweiten Klick in die Drossel.
   */
  it('fordert NICHT erneut an, wenn schon ein gueltiger Code vorliegt', async () => {
    vi.mocked(ladeRuecksetzcode).mockResolvedValue(CODE)
    await baue()
    setzeZurueck('Bernd')

    await waitFor(() => expect(screen.getByText('24681357')).toBeTruthy())
    expect(fordereRuecksetzungAn).not.toHaveBeenCalled()
    expect(ladeRuecksetzcode).toHaveBeenCalledTimes(1)
  })

  it('nennt Stundenlimit und den naechsten Weg, ohne Technikworte (Spez 3.104)', async () => {
    vi.mocked(ladeRuecksetzcode).mockResolvedValue(KEIN_CODE)
    await baue()
    setzeZurueck('Bernd')

    await waitFor(() => expect(screen.getByText('Kein Rücksetzcode angekommen')).toBeTruthy())
    const satz = screen.getByText(/es liegt kein Code vor/)
    expect(satz.textContent).toMatch(/Stundenlimit für Rücksetzmails erreicht/)
    expect(satz.textContent).toMatch(/in einer Stunde noch einmal\s+versuchen/)
    expect(satz.textContent).toMatch(/der Person Bescheid geben, die die App\s+betreut/)
    expect(satz.textContent).not.toMatch(/Hook|Runbook/)
  })

  it('zeigt den Satz des Servers, wenn das Lesen abgewiesen wird', async () => {
    vi.mocked(ladeRuecksetzcode).mockRejectedValue(
      new AppError('Für ein deaktiviertes Konto lässt sich kein Rücksetzcode erzeugen.', { klasse: 'dauerhaft' }),
    )
    await baue()
    setzeZurueck('Bernd')

    await waitFor(() => {
      expect(screen.getByText('Für ein deaktiviertes Konto lässt sich kein Rücksetzcode erzeugen.')).toBeTruthy()
    })
    // Kein Dialog mit halber Auskunft daneben.
    expect(screen.queryByText('24681357')).toBeNull()
  })

  it('sperrt waehrend des Holens die Knoepfe aller Zeilen sichtbar', async () => {
    let loese: (w: Ruecksetzcode) => void = () => {}
    vi.mocked(ladeRuecksetzcode).mockReturnValue(new Promise((r) => { loese = r }))
    await baue()
    setzeZurueck('Bernd')

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Bernd bearbeiten' }).hasAttribute('disabled')).toBe(true)
    })
    loese(CODE)
    await waitFor(() => expect(screen.getByText('24681357')).toBeTruthy())
  })
})


describe('Nutzer — Passwort zuruecksetzen, die Spur (R5)', () => {
  it('warnt, wenn dieser Code schon einmal von jemandem gelesen wurde', async () => {
    vi.mocked(ladeRuecksetzcode).mockResolvedValue({
      ...CODE,
      zuvorGelesenVon: 'Bernd',
      zuvorGelesenAm: '2026-09-15T21:05:00+00:00',
    })
    await baue()
    setzeZurueck('Bernd')

    await waitFor(() => expect(screen.getByText('Dieser Code wurde schon einmal angesehen')).toBeTruthy())
    expect(screen.getByText(/Bernd hat ihn am/)).toBeTruthy()
    // Der Code steht trotzdem da — die Warnung ersetzt ihn nicht, sie begleitet ihn.
    expect(screen.getByText('24681357')).toBeTruthy()
  })

  it('warnt NICHT beim ersten Lesen', async () => {
    vi.mocked(ladeRuecksetzcode).mockResolvedValue(CODE)
    await baue()
    setzeZurueck('Bernd')

    await waitFor(() => expect(screen.getByText('24681357')).toBeTruthy())
    expect(screen.queryByText('Dieser Code wurde schon einmal angesehen')).toBeNull()
  })
})

describe('Anlegen (Etappe 15, F-02)', () => {
  it('bietet den Weg dauerhaft in der Kopfzeile an, nicht nur am Leerzustand (N-15)', async () => {
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    // Die Liste ist NICHT leer — der Knopf steht trotzdem da.
    expect(screen.getByRole('button', { name: 'Anlegen' })).toBeTruthy()
  })

  it('nennt das Dashboard nicht mehr — der Satz waere unwahr', async () => {
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    expect(screen.queryByText(/Supabase-Dashboard/)).toBeNull()
    // Die Abwesenheit allein waere auch bei einem LEEREN Absatz gruen. Erst
    // der zweite Satz macht daraus eine Aussage.
    expect(screen.getByText(/sondern einen Startcode\./)).toBeTruthy()
  })

  it('verlangt eine E-Mail-Adresse: ohne sie bleibt der Knopf gesperrt (Spezifikation 3.66)', async () => {
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }))
    fireEvent.change(screen.getByLabelText('Anmeldename'), { target: { value: 'neu.tresen' } })
    fireEvent.change(screen.getByLabelText('Anzeigename'), { target: { value: 'Neu am Tresen' } })

    const dialog = screen.getByRole('dialog', { name: 'Neues Konto anlegen' })
    expect(within(dialog).queryByText(/freiwillig/)).toBeNull()
    const email = within(dialog).getByLabelText('E-Mail-Adresse')
    expect(email.hasAttribute('required')).toBe(true)
    expect(within(dialog).getByText('Darüber kommt ein vergessenes Passwort zurück.')).toBeDefined()
    const knopf = within(dialog).getByRole('button', { name: 'Anlegen und Startcode schicken' })
    expect(knopf.hasAttribute('disabled')).toBe(true)

    fireEvent.change(email, { target: { value: 'neu@example.org' } })
    expect(knopf.hasAttribute('disabled')).toBe(false)
    // Leerzeichen allein sind keine Adresse.
    fireEvent.change(email, { target: { value: '   ' } })
    expect(knopf.hasAttribute('disabled')).toBe(true)
  })

  it('sagt, welche Angaben fuer das neue Konto noch fehlen (Spez 3.104)', async () => {
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')
    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Neues Konto anlegen' }))

    const satz = dialog.getByText('Bitte „Anmeldename“, „Anzeigename“ und „E-Mail-Adresse“ eintragen.')
    for (const name of ['Anmeldename', 'Anzeigename', 'E-Mail-Adresse']) {
      expect(dialog.getByLabelText(name).getAttribute('aria-describedby')?.split(' ')).toContain(satz.id)
    }
    fireEvent.change(dialog.getByLabelText('Anmeldename'), { target: { value: 'neu.tresen' } })
    expect(satz.textContent).toBe('Bitte „Anzeigename“ und „E-Mail-Adresse“ eintragen.')
    fireEvent.change(dialog.getByLabelText('Anzeigename'), { target: { value: 'Neu' } })
    fireEvent.change(dialog.getByLabelText('E-Mail-Adresse'), { target: { value: 'neu@example.org' } })
    expect(dialog.queryByText(/eintragen\.$/)).toBeNull()
  })

  it('nennt den Knopf nach der Rolle: Startcode per Mail nur bei Benutzern', async () => {
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }))
    expect(screen.getByRole('button', { name: 'Anlegen und Startcode schicken' })).toBeDefined()

    fireEvent.change(screen.getByLabelText('Rolle'), { target: { value: 'verwalter' } })
    expect(screen.getByRole('button', { name: 'Anlegen und Code zeigen' })).toBeDefined()
    fireEvent.change(screen.getByLabelText('Rolle'), { target: { value: 'admin' } })
    expect(screen.getByRole('button', { name: 'Anlegen und Code zeigen' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Anlegen und Startcode schicken' })).toBeNull()
  })

  it('schickt einer neuen Benutzerin den Startcode, ohne ihn zu lesen (Spezifikation 3.66)', async () => {
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fuelleAnlegen()
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Startcode schicken' }))

    const dialog = await screen.findByRole('dialog', { name: 'Startcode ist unterwegs' })
    expect(vi.mocked(legeNutzerAn).mock.calls[0]?.[1]).toEqual({
      anmeldename: 'neu.tresen', anzeigename: 'Neu am Tresen', rolle: 'benutzer', email: 'neu@example.org',
    })
    expect(fordereRuecksetzungAn).toHaveBeenCalledWith('neu.tresen@konto.scheunenkasse.invalid')
    // Die Freigabe setzt nutzer_anlegen selbst; ein zweiter Aufruf waere doppelt.
    expect(schickeStartcode).not.toHaveBeenCalled()
    // DER KERN: Wer den Code liest, stempelt gelesen_am, und dann bestaetigt
    // die Einloesung die Adresse nie (Spezifikation 3.66, 5.1 a).
    expect(ladeRuecksetzcode).not.toHaveBeenCalled()
    // U4 (3.67): Der Dialog verspricht keine sichere Zustellung, denn die
    // Drossel im Hook kann still nichts einreihen.
    expect(within(dialog).getByText(
      'Die App schickt den Code an neu@example.org. Kommt keiner an, „Code anzeigen“ wählen.',
    )).toBeDefined()
    expect(within(dialog).getByText('Sag Neu am Tresen den Anmeldenamen „neu.tresen“.')).toBeDefined()
    expect(screen.queryByText('32569766')).toBeNull()
    expect(screen.getByText('Neu am Tresen ist angelegt.')).toBeTruthy()
  })

  it('zeigt den Startcode erst auf „Code anzeigen“, im bekannten Dialog', async () => {
    vi.mocked(ladeRuecksetzcode).mockResolvedValue({
      code: '32569766', angefordertAm: '2026-09-17T16:00:00+00:00',
      gueltigBis: '2026-09-17T17:00:00+00:00', zuvorGelesenVon: null, zuvorGelesenAm: null,
    })
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fuelleAnlegen()
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Startcode schicken' }))
    const unterwegs = await screen.findByRole('dialog', { name: 'Startcode ist unterwegs' })
    fireEvent.click(within(unterwegs).getByRole('button', { name: 'Code anzeigen' }))

    await waitFor(() => expect(screen.getByText('32569766')).toBeTruthy())
    expect(ladeRuecksetzcode).toHaveBeenCalledTimes(1)
    expect(ladeRuecksetzcode).toHaveBeenCalledWith(CLIENT, 'p-neu')
    // Nur der Code-Dialog steht noch; „unterwegs“ ist geschlossen.
    expect(await screen.findByRole('dialog', { name: 'Startcode für Neu am Tresen' })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Startcode ist unterwegs' })).toBeNull()
    // Angefordert wurde nur einmal, beim Anlegen.
    expect(fordereRuecksetzungAn).toHaveBeenCalledTimes(1)
  })

  it('legt Verwalter und Admins an wie bisher und zeigt den Code sofort', async () => {
    vi.mocked(legeNutzerAn).mockResolvedValue({
      ...BERND, id: 'p-neu', anzeigename: 'Neu am Tresen', anmeldename: 'neu.tresen', email: 'neu@example.org',
      rolle: 'admin', letzteAnmeldung: null, hatPasswort: false,
    })
    vi.mocked(ladeRuecksetzcode)
      .mockResolvedValueOnce(KEIN_CODE)
      .mockResolvedValueOnce({
        code: '32569766', angefordertAm: '2026-09-17T16:00:00+00:00',
        gueltigBis: '2026-09-17T17:00:00+00:00', zuvorGelesenVon: null, zuvorGelesenAm: null,
      })

    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fuelleAnlegen()
    fireEvent.change(screen.getByLabelText('Rolle'), { target: { value: 'admin' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Code zeigen' }))

    await waitFor(() => expect(screen.getByText('32569766')).toBeTruthy())
    expect(vi.mocked(legeNutzerAn).mock.calls[0]?.[1]).toEqual({
      anmeldename: 'neu.tresen', anzeigename: 'Neu am Tresen', rolle: 'admin', email: 'neu@example.org',
    })
    expect(vi.mocked(fordereRuecksetzungAn)).toHaveBeenCalledWith('neu.tresen@konto.scheunenkasse.invalid')
    expect(ladeRuecksetzcode).toHaveBeenCalledTimes(2)
    expect(schickeStartcode).not.toHaveBeenCalled()
    // Der Titel unterscheidet den frisch angelegten Fall von einer
    // gewoehnlichen Ruecksetzung, deren Titel den Namen der Zeile traegt.
    // findByRole: Der Code steht schon im noch geschlossenen <dialog>,
    // showModal() folgt erst im Effekt.
    expect(await screen.findByRole('dialog', { name: 'Startcode für Neu am Tresen' })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Startcode ist unterwegs' })).toBeNull()
    // VORHER (Fund von Fix-Runde 3): `setStatus(text)` in anlegenSpeichern
    // stand vor `await zuruecksetzen(...)`, dessen erste synchrone Zeile
    // selbst `setStatus(null)` ist — React batcht beides in denselben
    // Durchlauf, der Satz kam nie am Bildschirm an, unabhaengig vom Ausgang.
    expect(screen.getByText('Neu am Tresen ist angelegt.')).toBeTruthy()
  })

  it('weist eine unzulaessige Namensform ab, bevor sie den Server erreicht', async () => {
    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fuelleAnlegen({ anmeldename: 'ab', anzeigename: 'Zu kurz' })
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Startcode schicken' }))

    await waitFor(() =>
      expect(screen.getByText(/besteht aus 3 bis 32 Buchstaben/)).toBeTruthy(),
    )
    expect(vi.mocked(legeNutzerAn)).not.toHaveBeenCalled()
  })

  it('zeigt den Satz der Datenbank, wenn der Name vergeben ist', async () => {
    vi.mocked(legeNutzerAn).mockRejectedValue(
      new AppError('Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.', {
        klasse: 'dauerhaft',
        code: 'SK115',
      }),
    )

    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fuelleAnlegen({ anmeldename: 'bernd123', anzeigename: 'Zwilling' })
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Startcode schicken' }))

    await waitFor(() =>
      expect(screen.getByText('Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.')).toBeTruthy(),
    )
  })

  it('nennt den Rueckweg, wenn das Konto steht, der Code aber nicht kommt (R3)', async () => {
    // Zwei UNTERSCHIEDLICHE Ursachen (Ratenlimit vs. Netzfehler): Die
    // Bildschirm-Ueberschrift ist fuer beide identisch, console.warn
    // muss die beiden trotzdem auseinanderhalten — sonst waere die Ursache
    // stillschweigend verloren (CLAUDE.md: kein catch{} ohne Reaktion).
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // Bei einer Benutzerin reisst seit 3.66 das Anfordern selbst; gelesen
    // wird dort nicht mehr.
    vi.mocked(fordereRuecksetzungAn).mockRejectedValue(
      new AppError('Zu viele Anfragen. Bitte kurz warten.', { klasse: 'dauerhaft', code: 'over_email_send_rate_limit' }),
    )

    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fuelleAnlegen()
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Startcode schicken' }))

    await waitFor(() =>
      expect(screen.getByText(/Das Konto ist angelegt, aber es liegt noch kein Startcode vor/)).toBeTruthy(),
    )
    // Die Ueberschrift muss wahr sein: Das Konto STEHT, nur der Code fehlt.
    // Ohne diese Probe waere eine falsche Ueberschrift daneben schon gruen
    // gewesen — die Zusicherung oben prueft nur den Satz, nicht den Rahmen.
    expect(screen.getByText('Konto angelegt, Startcode fehlt noch')).toBeTruthy()
    expect(screen.queryByText('Die Änderung wurde nicht gespeichert')).toBeNull()
    // Die Ursache MUSS irgendwo ankommen, sonst sind ein Ratenlimit, eine
    // ungueltige Adresse und ein totes Netz vom Bildschirm aus nicht mehr zu
    // unterscheiden. Ohne diese Zusicherung waere ein catch{}, das die
    // Ursache stillschweigend wegwirft, ebenso gruen gewesen.
    expect(warnung).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ code: 'over_email_send_rate_limit' }),
    )
  })

  it('nimmt den Startcode-Hinweis zurueck, sobald eine andere Zeile eine neue Handlung beginnt', async () => {
    vi.mocked(fordereRuecksetzungAn).mockRejectedValue(new AppError('Netz weg', { klasse: 'netz' }))

    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fuelleAnlegen()
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Startcode schicken' }))

    await waitFor(() =>
      expect(screen.getByText('Konto angelegt, Startcode fehlt noch')).toBeTruthy(),
    )

    // Eine voellig unbeteiligte Handlung an einer ANDEREN Zeile: ein
    // Rollenwechsel bei Bernd hat mit dem neuen Konto nichts zu tun. Der
    // Hinweis oben beschreibt trotzdem etwas, das nicht mehr aktuell ist,
    // sobald diese Handlung beginnt — er muss verschwinden.
    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Bernd' }), { target: { value: 'verwalter' } })

    await waitFor(() => expect(setzeRolle).toHaveBeenCalledWith(CLIENT, 'p-bernd', 'verwalter'))
    expect(screen.queryByText('Konto angelegt, Startcode fehlt noch')).toBeNull()
  })

  it('nimmt den Startcode-Hinweis zurueck, wenn eine Kontaktbearbeitung beginnt (Fix-Runde 4)', async () => {
    vi.mocked(fordereRuecksetzungAn).mockRejectedValue(new AppError('Netz weg', { klasse: 'netz' }))

    render(<MemoryRouter><Nutzer client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Bernd')

    fuelleAnlegen()
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Startcode schicken' }))

    await waitFor(() =>
      expect(screen.getByText('Konto angelegt, Startcode fehlt noch')).toBeTruthy(),
    )

    // Eine voellig unbeteiligte Handlung: Kontaktdaten einer ANDEREN Zeile zu
    // bearbeiten hat mit dem neuen Konto nichts zu tun. Der Hinweis oben
    // beschreibt trotzdem etwas, das nicht mehr aktuell ist, sobald diese
    // Handlung beginnt — er muss verschwinden (oeffneBearbeiten).
    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))

    expect(screen.queryByText('Konto angelegt, Startcode fehlt noch')).toBeNull()
  })
})

describe('Nutzer — Passwort zuruecksetzen per Mail (Spezifikation 3.66)', () => {
  it('schickt einem Konto ohne Passwort erst den Startcode frei, dann fordert es an', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, OHNE_PASSWORT])
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Passwort von Carla zurücksetzen' }))
    const frage = screen.getByRole('dialog', { name: 'Passwort von Carla zurücksetzen?' })
    expect(within(frage).getByText('Der Code geht per Mail an carla@example.org.')).toBeDefined()
    expect(within(frage).queryByText(/wird genau dieser wieder angezeigt/)).toBeNull()
    fireEvent.click(within(frage).getByRole('button', { name: 'Zurücksetzen' }))

    const dialog = await screen.findByRole('dialog', { name: 'Startcode ist unterwegs' })
    expect(schickeStartcode).toHaveBeenCalledWith(CLIENT, 'p-carla')
    expect(fordereRuecksetzungAn).toHaveBeenCalledWith('carla@konto.scheunenkasse.invalid')
    // Die Reihenfolge ist der Sinn: Ohne offene Freigabe reiht der Hook
    // keine Startcode-Mail ein.
    expect(vi.mocked(schickeStartcode).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(fordereRuecksetzungAn).mock.invocationCallOrder[0] ?? 0,
    )
    expect(ladeRuecksetzcode).not.toHaveBeenCalled()
    expect(within(dialog).getByText(
      'Die App schickt den Code an carla@example.org. Kommt keiner an, „Code anzeigen“ wählen.',
    )).toBeDefined()
    expect(within(dialog).getByText('Sag Carla den Anmeldenamen „carla“.')).toBeDefined()
    expect(within(dialog).getByText('Mit „Code anzeigen“ bleibt die Adresse unbestätigt.')).toBeDefined()
  })

  it('nennt einen eigenen Satz, wenn der Startcode freigegeben ist, das Anfordern aber scheitert (3.67)', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, OHNE_PASSWORT])
    vi.mocked(fordereRuecksetzungAn).mockRejectedValue(
      new AppError('Zu viele Anforderungen in kurzer Zeit. Bitte eine Minute warten und es dann erneut versuchen.', {
        klasse: 'dauerhaft', code: 'over_email_send_rate_limit', status: 429,
      }),
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await baue()

    setzeZurueck('Carla')

    expect(await screen.findByText(
      'Der Startcode ist freigegeben, aber die Anforderung ist gescheitert. ' +
        'Bitte in einer Minute noch einmal „Passwort zurücksetzen“ wählen.',
    )).toBeDefined()
    // Die Freigabe IST gespeichert; die Ueberschrift des Fehlerkastens waere falsch.
    expect(screen.queryByText('Die Änderung wurde nicht gespeichert')).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Startcode ist unterwegs' })).toBeNull()
    expect(schickeStartcode).toHaveBeenCalledTimes(1)
    // Die Ursache geht nicht verloren, sie steht in der Konsole.
    expect(warn).toHaveBeenCalled()
    expect(JSON.stringify(warn.mock.calls)).toContain('over_email_send_rate_limit')
    warn.mockRestore()
  })

  it('zeigt SK149 im Fehlerkasten, fordert nicht an und laedt die veraltete Zeile neu', async () => {
    // Carla hat ihr Passwort inzwischen ueber die Mail gesetzt; die Liste
    // zeigt noch den Stand ohne Passwort.
    const SK149 = 'Dieses Konto hat inzwischen ein Passwort. Bitte noch einmal „Passwort zurücksetzen“ wählen.'
    vi.mocked(ladeNutzer)
      .mockResolvedValueOnce([ICH, OHNE_PASSWORT])
      .mockResolvedValue([ICH, { ...OHNE_PASSWORT, hatPasswort: true }])
    vi.mocked(schickeStartcode).mockRejectedValue(new AppError(SK149, { klasse: 'dauerhaft', code: 'SK149' }))
    await baue()
    expect(ladeNutzer).toHaveBeenCalledTimes(1)

    setzeZurueck('Carla')

    expect(await screen.findByText(SK149)).toBeDefined()
    expect(screen.getByText('Die Änderung wurde nicht gespeichert')).toBeDefined()
    expect(fordereRuecksetzungAn).not.toHaveBeenCalled()
    await waitFor(() => expect(ladeNutzer).toHaveBeenCalledTimes(2))
    await screen.findByRole('table')

    // Mit der frischen Zeile geht derselbe Knopf den Weg fuer ein Konto mit
    // Passwort und nicht wieder in SK149.
    setzeZurueck('Carla')
    await waitFor(() => expect(ladeRuecksetzcode).toHaveBeenCalled())
    expect(schickeStartcode).toHaveBeenCalledTimes(1)
  })

  it('laedt auch bei SK150 neu, bei einem Netzfehler aber nicht', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, OHNE_PASSWORT])
    vi.mocked(schickeStartcode)
      .mockRejectedValueOnce(new AppError('Netz weg', { klasse: 'netz', code: null }))
      .mockRejectedValueOnce(new AppError(
        'Einen Startcode per Mail gibt es nur für die Rolle Benutzer. Bitte den Code vorlesen.',
        { klasse: 'dauerhaft', code: 'SK150' },
      ))
    await baue()

    setzeZurueck('Carla')
    expect(await screen.findByText('Netz weg')).toBeDefined()
    expect(ladeNutzer).toHaveBeenCalledTimes(1)

    setzeZurueck('Carla')
    expect(await screen.findByText('Einen Startcode per Mail gibt es nur für die Rolle Benutzer. Bitte den Code vorlesen.')).toBeDefined()
    await waitFor(() => expect(ladeNutzer).toHaveBeenCalledTimes(2))
  })

  it('schickt bei bestaetigter Adresse einen neuen Code per Mail, ohne ihn zu zeigen', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BESTAETIGT])
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Passwort von Dora zurücksetzen' }))
    const frage = screen.getByRole('dialog', { name: 'Passwort von Dora zurücksetzen?' })
    expect(within(frage).getByText('Der Code geht per Mail an dora@example.org.')).toBeDefined()
    fireEvent.click(within(frage).getByRole('button', { name: 'Zurücksetzen' }))

    const dialog = await screen.findByRole('dialog', { name: 'Code ist per Mail unterwegs' })
    // Gelesen wird nicht von selbst (3.67): Wer liest, stempelt gelesen_am.
    expect(ladeRuecksetzcode).not.toHaveBeenCalled()
    expect(fordereRuecksetzungAn).toHaveBeenCalledWith('dora@konto.scheunenkasse.invalid')
    expect(schickeStartcode).not.toHaveBeenCalled()
    expect(within(dialog).getByText(
      'Die App schickt den Code an dora@example.org. Kommt keiner an, „Code anzeigen“ wählen.',
    )).toBeDefined()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Code anzeigen' }))
    await waitFor(() => expect(ladeRuecksetzcode).toHaveBeenCalledTimes(1))
    // Kein Startcode, also der Titel einer gewoehnlichen Ruecksetzung.
    expect(await screen.findByRole('dialog', { name: 'Passwort von Dora zurücksetzen' })).toBeTruthy()
  })

  it('liest bei bestaetigter Adresse auch einen noch gueltigen Code nicht von selbst, sondern schickt einen neuen (3.67)', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BESTAETIGT])
    vi.mocked(ladeRuecksetzcode).mockResolvedValue(CODE)
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Passwort von Dora zurücksetzen' }))
    const frage = screen.getByRole('dialog', { name: 'Passwort von Dora zurücksetzen?' })
    // Die Rueckfrage bleibt, verspricht aber keinen alten Code mehr.
    expect(within(frage).queryByText(/Liegt noch ein gültiger Code vor/)).toBeNull()
    fireEvent.click(within(frage).getByRole('button', { name: 'Zurücksetzen' }))

    expect(await screen.findByRole('dialog', { name: 'Code ist per Mail unterwegs' })).toBeTruthy()
    expect(fordereRuecksetzungAn).toHaveBeenCalledTimes(1)
    expect(ladeRuecksetzcode).not.toHaveBeenCalled()
    expect(screen.queryByText('24681357')).toBeNull()
  })

  it('oeffnet bei der Drossel (429) denselben Dialog statt eines Fehlers (3.67)', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BESTAETIGT])
    vi.mocked(fordereRuecksetzungAn).mockRejectedValue(
      new AppError('Zu viele Anforderungen in kurzer Zeit. Bitte eine Minute warten und es dann erneut versuchen.', {
        klasse: 'dauerhaft', code: 'over_email_send_rate_limit', status: 429,
      }),
    )
    await baue()

    setzeZurueck('Dora')

    const dialog = await screen.findByRole('dialog', { name: 'Code ist per Mail unterwegs' })
    expect(within(dialog).getByText(
      'Die App schickt den Code an dora@example.org. Kommt keiner an, „Code anzeigen“ wählen.',
    )).toBeDefined()
    expect(screen.queryByText('Die Änderung wurde nicht gespeichert')).toBeNull()
    expect(ladeRuecksetzcode).not.toHaveBeenCalled()
  })

  it('zeigt auf dem Mail-Weg jeden anderen Fehler beim Anfordern im Fehlerkasten', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BESTAETIGT])
    vi.mocked(fordereRuecksetzungAn).mockRejectedValue(new AppError('Netz weg', { klasse: 'netz', code: null }))
    await baue()

    setzeZurueck('Dora')

    expect(await screen.findByText('Netz weg')).toBeDefined()
    expect(screen.getByText('Die Änderung wurde nicht gespeichert')).toBeDefined()
    expect(screen.queryByRole('dialog', { name: 'Code ist per Mail unterwegs' })).toBeNull()
  })

  it('geht ohne bestaetigte Adresse den bisherigen Weg und nennt in der Rueckfrage keine Mail', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Passwort von Bernd zurücksetzen' }))
    const frage = screen.getByRole('dialog', { name: 'Passwort von Bernd zurücksetzen?' })
    expect(within(frage).queryByText(/per Mail/)).toBeNull()
    expect(within(frage).getByText(/Liegt noch ein gültiger Code vor/)).toBeDefined()
  })

  it('geht auch bei einem Verwalter ohne Passwort den bisherigen Weg (kein Startcode per Mail)', async () => {
    const VERWALTER_NEU: NutzerZeile = { ...OHNE_PASSWORT, rolle: 'verwalter' }
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, VERWALTER_NEU])
    vi.mocked(ladeRuecksetzcode).mockResolvedValueOnce(KEIN_CODE).mockResolvedValueOnce(CODE)
    await baue()

    setzeZurueck('Carla')

    await waitFor(() => expect(screen.getByText('24681357')).toBeTruthy())
    expect(schickeStartcode).not.toHaveBeenCalled()
    expect(ladeRuecksetzcode).toHaveBeenCalledTimes(2)
  })
})

describe('Nutzer — Stand der Adresse und Bestaetigung (Spezifikation 3.66)', () => {
  function emailzelle(name: RegExp) {
    return within(screen.getByRole('row', { name })).getAllByRole('cell').find((z) => z.getAttribute('data-label') === 'E-Mail')
  }

  it('zeigt je Zeile „bestätigt“, „nicht bestätigt“ oder „keine Adresse“', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, BESTAETIGT])
    await baue()

    expect(emailzelle(/Bernd/)?.textContent).toBe('bernd@example.orgnicht bestätigt')
    expect(emailzelle(/Dora/)?.textContent).toBe('dora@example.orgbestätigt')
    expect(emailzelle(/Daniela/)?.textContent).toBe('keine Adresse')
  })

  it('„Bestätigung schicken“ ruft sendeBestaetigung und meldet den Weg', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bestätigung an Bernd schicken' }))

    await waitFor(() => expect(sendeBestaetigung).toHaveBeenCalledWith(CLIENT, 'p-bernd'))
    expect((await screen.findByRole('status')).textContent).toContain('Bestätigung an bernd@example.org ist unterwegs.')
    expect(sendeBestaetigung).toHaveBeenCalledTimes(1)
  })

  it('sagt bei einer inzwischen bestaetigten Adresse nicht „unterwegs“', async () => {
    // Die Datenbank laesst eine schon bestaetigte Adresse ohne Fehler und
    // ohne Mail, wie sie ist (adresse_bestaetigung_senden).
    vi.mocked(sendeBestaetigung).mockImplementation((_c, id) => Promise.resolve({ ...BERND, id, emailBestaetigt: true }))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bestätigung an Bernd schicken' }))

    expect((await screen.findByRole('status')).textContent).toContain('Die Adresse von Bernd ist schon bestätigt.')
    expect(screen.getByRole('status').textContent).not.toContain('unterwegs')
    expect(screen.queryByRole('button', { name: 'Bestätigung an Bernd schicken' })).toBeNull()
  })

  it('bietet „Bestätigung schicken“ nur an, wo sie gehen kann', async () => {
    const INAKTIV: NutzerZeile = { ...BERND, id: 'p-e', anzeigename: 'Emil', aktiv: false }
    const OHNE_ADRESSE: NutzerZeile = { ...BERND, id: 'p-f', anzeigename: 'Frieda', email: null }
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, BESTAETIGT, OHNE_PASSWORT, INAKTIV, OHNE_ADRESSE])
    await baue()

    expect(screen.getByRole('button', { name: 'Bestätigung an Bernd schicken' })).toBeDefined()
    // Schon bestaetigt, ohne Passwort (SK152), deaktiviert (SK156), ohne
    // Adresse (SK131): Ein Knopf, der verlaesslich in einen Fehler laeuft,
    // ist keiner. Die eigene Zeile traegt ohnehin keine Handlungen.
    for (const name of ['Dora', 'Carla', 'Emil', 'Frieda', 'Daniela']) {
      expect(screen.queryByRole('button', { name: `Bestätigung an ${name} schicken` })).toBeNull()
    }
  })

  it('zeigt SK151 im Fehlerkasten und laedt neu', async () => {
    vi.mocked(sendeBestaetigung).mockRejectedValue(new AppError(
      'Eine Bestätigung ist gerade erst hinausgegangen. Bitte eine Minute warten.',
      { klasse: 'dauerhaft', code: 'SK151' },
    ))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bestätigung an Bernd schicken' }))

    expect(await screen.findByText('Eine Bestätigung ist gerade erst hinausgegangen. Bitte eine Minute warten.')).toBeDefined()
    expect(screen.getByText('Die Änderung wurde nicht gespeichert')).toBeDefined()
    await waitFor(() => expect(ladeNutzer).toHaveBeenCalledTimes(2))
  })

  it('zeigt SK148 beim Anheben eines Kontos ohne Passwort als Satz der Datenbank', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, OHNE_PASSWORT])
    vi.mocked(setzeRolle).mockRejectedValue(new AppError(
      'Eine höhere Rolle gibt es erst, wenn das Konto ein Passwort hat. Bitte warten, bis sich die Person einmal angemeldet hat.',
      { klasse: 'dauerhaft', code: 'SK148' },
    ))
    await baue()

    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Carla' }), { target: { value: 'verwalter' } })

    expect(await screen.findByText(/Eine höhere Rolle gibt es erst, wenn das Konto ein Passwort hat\./)).toBeDefined()
  })

  it('haelt eine eingetragene Adresse beim Bearbeiten als Pflichtfeld', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, { ...BERND, id: 'p-f', anzeigename: 'Frieda', email: null }])
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    expect(screen.getByLabelText('E-Mail-Adresse').hasAttribute('required')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))

    // Ohne Adresse bleibt das Feld frei: Es gibt nichts, was verloren ginge.
    fireEvent.click(screen.getByRole('button', { name: 'Frieda bearbeiten' }))
    expect(screen.getByLabelText('E-Mail-Adresse').hasAttribute('required')).toBe(false)
  })
})

describe('Beschreibung (Wortlaut)', () => {
  it('erklaert das Nichtloeschen mit Doppelpunkt, ohne Gedankenstrich', async () => {
    await baue()
    const absatz = screen.getByText(/Gelöscht wird nicht/).closest('p')
    expect(absatz?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      // „zum Vorlesen“ ist seit 3.66 fort: Benutzer bekommen ihn per Mail.
      'Ein neues Konto bekommt kein Passwort, sondern einen Startcode. ' +
        'Gelöscht wird nicht: Wer gebucht hat, bleibt als Beleg stehen; Deaktivieren nimmt den Zugang sofort.',
    )
  })
})

describe('Nutzer — Mails (Spezifikation 3.23)', () => {
  /** Bernd als Verwalter mit Adresse: Er darf Mails bekommen, der Schalter ist aus. */
  const BERND_VERWALTER: NutzerZeile = { ...BERND, rolle: 'verwalter' }
  /** Bernd als Empfaenger: Schalter an, die letzte Mail scheiterte. */
  const BERND_EMPFAENGER: NutzerZeile = {
    ...BERND_VERWALTER,
    mailsEmpfangen: true,
    mailLetzte: { zustand: 'gescheitert', am: '2026-11-27T22:10:00+00:00', fehler: 'Das Postfach ist noch nicht eingerichtet.' },
  }

  function mailzelle(name: RegExp) {
    return within(screen.getByRole('row', { name })).getAllByRole('cell').find((z) => z.getAttribute('data-label') === 'Mails')
  }

  it('zeigt den Schalter als Checkbox mit Namen', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_VERWALTER])
    vi.mocked(setzeMails).mockResolvedValue({ ...BERND_VERWALTER, mailsEmpfangen: true })
    await baue()

    const schalter = screen.getByRole('checkbox', { name: 'E-Mails empfangen: Bernd' }) as HTMLInputElement
    expect(schalter.checked).toBe(false)
    expect(mailzelle(/Bernd/)?.textContent).toContain('E-Mails empfangen')
    fireEvent.click(schalter)

    await waitFor(() => expect(setzeMails).toHaveBeenCalledWith(CLIENT, 'p-bernd', true))
    // Die zurueckgegebene Zeile ersetzt die alte, ohne Neuladen.
    await waitFor(() =>
      expect((screen.getByRole('checkbox', { name: 'E-Mails empfangen: Bernd' }) as HTMLInputElement).checked).toBe(true),
    )
    expect(ladeNutzer).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status').textContent).toContain('Bernd bekommt jetzt Mails.')
  })

  it('zeigt SK131 als Satz und laedt neu, wenn das Einschalten abgewiesen wird', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_VERWALTER])
    vi.mocked(setzeMails).mockRejectedValue(new AppError(
      'Ohne E-Mail-Adresse gehen keine Mails. Bitte zuerst bei „Bearbeiten“ eine E-Mail-Adresse eintragen.',
      { klasse: 'dauerhaft', code: 'SK131' },
    ))
    await baue()

    fireEvent.click(screen.getByRole('checkbox', { name: 'E-Mails empfangen: Bernd' }))

    expect(await screen.findByText(/Ohne E-Mail-Adresse gehen keine Mails\./)).toBeDefined()
    await waitFor(() => expect(ladeNutzer).toHaveBeenCalledTimes(2))
  })

  it('zeigt an der eigenen Zeile keinen Schalter, aber den Stand und „Testmail senden“', async () => {
    const ICH_EMPFAENGER: NutzerZeile = {
      ...ICH,
      email: 'daniela@example.org',
      mailsEmpfangen: true,
      mailLetzte: { zustand: 'versendet', am: '2026-11-27T22:10:00+00:00', fehler: null },
    }
    vi.mocked(ladeNutzer).mockResolvedValue([ICH_EMPFAENGER, BERND])
    await baue()

    expect(screen.queryByRole('checkbox', { name: 'E-Mails empfangen: Daniela' })).toBeNull()
    const zelle = mailzelle(/Daniela/)
    expect(zelle?.textContent).toContain('an')
    expect(zelle?.textContent).toContain('Zuletzt versendet am 27.11.2026, 23:10.')
    expect(screen.getByRole('button', { name: 'Testmail senden: Daniela' })).toBeDefined()
  })

  it('zeigt an der eigenen Zeile „aus“ und keine Testmail, solange sie keine Mails bekommt', async () => {
    await baue()

    const zelle = mailzelle(/Daniela/)
    expect(zelle?.textContent).toBe('aus')
    expect(screen.queryByRole('button', { name: 'Testmail senden: Daniela' })).toBeNull()
  })

  it('zeigt bei fehlender Adresse den Satz statt des Schalters', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, { ...BERND_VERWALTER, email: null }])
    await baue()

    expect(screen.queryByRole('checkbox', { name: 'E-Mails empfangen: Bernd' })).toBeNull()
    expect(mailzelle(/Bernd/)?.textContent).toBe(MAILS_OHNE_ADRESSE)
  })

  it('zeigt bei Benutzern den Satz statt des Schalters', async () => {
    await baue()

    expect(screen.queryByRole('checkbox', { name: 'E-Mails empfangen: Bernd' })).toBeNull()
    expect(mailzelle(/Bernd/)?.textContent).toBe(MAILS_NUR_VERWALTER)
  })

  it('zeigt bei deaktivierten Konten und Profilen ohne Konto „aus“', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, { ...BERND_VERWALTER, aktiv: false }, EHEMALIGE])
    await baue()

    expect(mailzelle(/Bernd/)?.textContent).toBe('aus')
    expect(mailzelle(/Ehemalige/)?.textContent).toBe('aus')
  })

  it('zeigt den Stand der letzten Mail unter dem Schalter', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    await baue()

    expect(mailzelle(/Bernd/)?.textContent).toContain('Letzte Mail nicht zugestellt: Das Postfach ist noch nicht eingerichtet.')
  })

  it('sperrt Schalter und Testmail, solange ein Aufruf laeuft', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(setzeAktiv).mockImplementation(() => new Promise(() => {}))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd deaktivieren' }))
    fireEvent.click(screen.getByRole('button', { name: 'Deaktivieren' }))

    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'E-Mails empfangen: Bernd' }).hasAttribute('disabled')).toBe(true),
    )
    expect(screen.getByRole('button', { name: 'Testmail senden: Bernd' }).hasAttribute('disabled')).toBe(true)
  })

  it('Testmail behält die Kennung bei Wiederholung', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(sendeTestmail)
      .mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
      .mockResolvedValue({ bereitsAngelegt: false })
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))
    const erneut = await screen.findByRole('button', { name: 'Erneut senden' })
    const [, profilId, kennung] = vi.mocked(sendeTestmail).mock.calls[0] ?? []
    expect(profilId).toBe('p-bernd')
    expect(kennung).toBeTypeOf('string')

    fireEvent.click(erneut)
    await waitFor(() => expect(sendeTestmail).toHaveBeenCalledTimes(2))
    expect(vi.mocked(sendeTestmail).mock.calls[1]?.[2]).toBe(kennung)
    expect((await screen.findByRole('status')).textContent).toContain(TESTMAIL_UNTERWEGS)
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull()

    // Ein neuer Klick ist ein neuer Auftrag, also eine neue Kennung.
    fireEvent.click(await screen.findByRole('button', { name: 'Testmail senden: Bernd' }))
    await waitFor(() => expect(sendeTestmail).toHaveBeenCalledTimes(3))
    expect(vi.mocked(sendeTestmail).mock.calls[2]?.[2]).not.toBe(kennung)
  })

  // Fix-Runde 1 der Review (Spezifikation 3.23, „Je Klick eine neue Zeile“):
  // Die offene Kennung gehoert dem Fehlerkasten, nicht der Zeile.
  it('nimmt nach einem Netzfehler beim Klick in der Zeile eine NEUE Kennung', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(sendeTestmail).mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))
    expect(await screen.findByRole('button', { name: 'Erneut senden' })).toBeDefined()
    const offen = vi.mocked(sendeTestmail).mock.calls[0]?.[2]

    // Der Kasten steht noch; geklickt wird trotzdem in der Zeile.
    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))
    await waitFor(() => expect(sendeTestmail).toHaveBeenCalledTimes(2))
    expect(vi.mocked(sendeTestmail).mock.calls[1]?.[2]).not.toBe(offen)
    expect((await screen.findByRole('status')).textContent).toContain(TESTMAIL_UNTERWEGS)
  })

  it('„Erneut senden“ nimmt die offene Kennung', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(sendeTestmail)
      .mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
      .mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Erneut senden' }))
    await waitFor(() => expect(sendeTestmail).toHaveBeenCalledTimes(2))
    // Auch ein zweiter Netzfehler laesst dieselbe Kennung offen.
    fireEvent.click(await screen.findByRole('button', { name: 'Erneut senden' }))
    await waitFor(() => expect(sendeTestmail).toHaveBeenCalledTimes(3))

    const kennungen = vi.mocked(sendeTestmail).mock.calls.map((aufruf) => aufruf[2])
    expect(new Set(kennungen).size).toBe(1)
  })

  it('verwirft die offene Kennung, sobald der Kasten geraeumt wird', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(sendeTestmail).mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    // Bernd bleibt nach dem Rollenwechsel Empfaenger, damit sein Knopf stehen bleibt.
    vi.mocked(setzeRolle).mockImplementation((_c, id, rolle) => Promise.resolve({ ...BERND_EMPFAENGER, id, rolle }))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))
    expect(await screen.findByRole('button', { name: 'Erneut senden' })).toBeDefined()
    const offen = vi.mocked(sendeTestmail).mock.calls[0]?.[2]

    // Eine andere Handlung raeumt den Kasten und mit ihm die Kennung.
    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Bernd' }), { target: { value: 'admin' } })
    await waitFor(() => expect(setzeRolle).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull()

    fireEvent.click(await screen.findByRole('button', { name: 'Testmail senden: Bernd' }))
    await waitFor(() => expect(sendeTestmail).toHaveBeenCalledTimes(2))
    expect(vi.mocked(sendeTestmail).mock.calls[1]?.[2]).not.toBe(offen)
  })

  it('sagt bei bereits_angelegt, dass keine zweite Testmail entsteht, statt „unterwegs“', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(sendeTestmail)
      .mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
      .mockResolvedValueOnce({ bereitsAngelegt: true })
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Erneut senden' }))

    expect((await screen.findByRole('status')).textContent).toContain(TESTMAIL_SCHON_ANGELEGT)
    expect(screen.getByRole('status').textContent).not.toContain(TESTMAIL_UNTERWEGS)
  })

  it('laedt nach einer Testmail die Liste neu, damit der Stand stimmt', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))

    expect((await screen.findByRole('status')).textContent).toContain(TESTMAIL_UNTERWEGS)
    await waitFor(() => expect(ladeNutzer).toHaveBeenCalledTimes(2))
  })

  it('zeigt SK134 als Satz', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(sendeTestmail).mockRejectedValue(new AppError(
      'Eine Testmail geht höchstens einmal in der Minute. Bitte kurz warten.',
      { klasse: 'dauerhaft', code: 'SK134' },
    ))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))

    expect(await screen.findByText('Eine Testmail geht höchstens einmal in der Minute. Bitte kurz warten.')).toBeDefined()
    // Keine Wiederholung mit derselben Kennung: Die Datenbank hat geantwortet.
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull()
  })

  it('nimmt nach einer Antwort der Datenbank beim naechsten Klick eine neue Kennung und laedt neu', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(sendeTestmail).mockRejectedValueOnce(new AppError(
      'Eine Testmail geht höchstens einmal in der Minute. Bitte kurz warten.',
      { klasse: 'dauerhaft', code: 'SK134' },
    ))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))
    expect(await screen.findByText('Die Testmail wurde nicht verschickt')).toBeDefined()
    await waitFor(() => expect(ladeNutzer).toHaveBeenCalledTimes(2))
    const erste = vi.mocked(sendeTestmail).mock.calls[0]?.[2]

    fireEvent.click(await screen.findByRole('button', { name: 'Testmail senden: Bernd' }))
    await waitFor(() => expect(sendeTestmail).toHaveBeenCalledTimes(2))
    expect(vi.mocked(sendeTestmail).mock.calls[1]?.[2]).not.toBe(erste)
  })

  it('nimmt den Testmail-Kasten zurueck, sobald eine andere Handlung beginnt', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(sendeTestmail).mockRejectedValue(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))
    expect(await screen.findByText('Unklar, ob die Testmail unterwegs ist')).toBeDefined()

    // Ein Rollenwechsel laeuft ueber fuehreAus.
    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Bernd' }), { target: { value: 'admin' } })
    await waitFor(() => expect(setzeRolle).toHaveBeenCalled())
    expect(screen.queryByText('Unklar, ob die Testmail unterwegs ist')).toBeNull()
  })

  it('nimmt den Testmail-Kasten zurueck, sobald Kontaktdaten gespeichert werden', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    vi.mocked(sendeTestmail).mockRejectedValue(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Testmail senden: Bernd' }))
    expect(await screen.findByText('Unklar, ob die Testmail unterwegs ist')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    // Das Oeffnen allein ist keine Handlung und laesst den Kasten stehen.
    expect(screen.getByText('Unklar, ob die Testmail unterwegs ist')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(setzeKontakt).toHaveBeenCalled())
    expect(screen.queryByText('Unklar, ob die Testmail unterwegs ist')).toBeNull()
  })

  it('scheitert die Zaehlung, bleibt die Seite und warnt die Konsole', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(ladeMailStoerungen).mockRejectedValue(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    try {
      await baue()

      await waitFor(() => expect(warnung).toHaveBeenCalledTimes(1))
      expect(screen.getByRole('row', { name: /Bernd/ })).toBeDefined()
      expect(screen.queryByText(/zugestellt werden/)).toBeNull()
      expect(screen.queryByRole('button', { name: 'Erneut versuchen' })).toBeNull()
    } finally {
      warnung.mockRestore()
    }
  })

  it('zeigt Störungen mit „Erneut versuchen“', async () => {
    vi.mocked(ladeMailStoerungen)
      .mockResolvedValueOnce({ gescheitert: 2, versandSteht: false })
      .mockResolvedValue({ gescheitert: 0, versandSteht: false })
    vi.mocked(versucheMailsErneut).mockResolvedValue(2)
    await baue()

    expect(await screen.findByText(stoerungSatz(2))).toBeDefined()
    // M-1: Der Kasten verspricht keinen Grund je Mail; die Spalte zeigt nur die letzte.
    expect(screen.getByText(STOERUNG_ERNEUT_HINWEIS)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    await waitFor(() => expect(versucheMailsErneut).toHaveBeenCalledWith(CLIENT))
    // Der Satz steht im Status, nicht im Stoerungskasten: Der verschwindet
    // nach dem Neuladen, weil die Zahl dann 0 ist.
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain(erneutSatz(2)))
    await waitFor(() => expect(ladeNutzer).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(ladeMailStoerungen).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText(stoerungSatz(2))).toBeNull())
    expect(screen.getByRole('status').textContent).toContain(erneutSatz(2))
  })

  it('zeigt den stehenden Versand nicht hier, nur auf „Abrechnung“', async () => {
    vi.mocked(ladeMailStoerungen).mockResolvedValue({ gescheitert: 0, versandSteht: true })
    await baue()

    await waitFor(() => expect(ladeMailStoerungen).toHaveBeenCalled())
    expect(screen.getByRole('row', { name: /Bernd/ })).toBeDefined()
    expect(screen.queryByText(VERSAND_STEHT_TITEL)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Erneut versuchen' })).toBeNull()
  })

  it('zeigt keinen Störungshinweis bei 0', async () => {
    await baue()

    await waitFor(() => expect(ladeMailStoerungen).toHaveBeenCalled())
    expect(screen.queryByText(/zugestellt werden/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Erneut versuchen' })).toBeNull()
  })

  it('Bearbeiten: kuendigt beim Leeren einer eingetragenen Adresse kein Abschalten an (SK147, 3.66)', async () => {
    // Bis 3.66 stand hier der Hinweis, Leeren schalte die Mails ab. Eine
    // eingetragene Adresse laesst sich seither nicht mehr leeren; der Satz
    // kuendigte eine Folge an, die nie eintritt.
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND_EMPFAENGER])
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    tippe(screen.getByLabelText('E-Mail-Adresse'), '  ')

    expect(screen.queryByText(/gehen keine Mails mehr/)).toBeNull()
    expect(screen.getByLabelText('E-Mail-Adresse').hasAttribute('required')).toBe(true)
    expect(setzeKontakt).not.toHaveBeenCalled()
  })
})

describe('Nutzer — kompakte Zeile am Telefon (Spez 3.99)', () => {
  it('klappt je Konto Einzelheiten und Knöpfe auf, auch am eigenen', async () => {
    await baue()
    pruefeZeilenschalter(screen.getAllByRole('row').length - 1)
  })

  it('sagt die Rolle auch dem Screenreader und klappt vor allen Feldern auf', async () => {
    await baue()
    const zeile = screen.getByRole('row', { name: /Bernd/ })
    expect(zeile.querySelector('.nur-zu')?.closest('[aria-hidden]')).toBeNull()
    expect(zeile.querySelector('button, select, input')?.classList.contains('aufklappen')).toBe(true)
  })

  it('zeigt die Rolle zugeklappt nur als Wort, damit ein Tipp sie nicht ändert', async () => {
    await baue()
    const auswahl = within(screen.getByRole('row', { name: /Bernd/ })).getByRole('combobox')
    expect(auswahl.closest('.nur-offen')).not.toBeNull()
    const wort = auswahl.closest('td')?.querySelector('.nur-zu')
    expect(wort?.textContent).toBe('Benutzer')
    // Ab 48rem steht nur das Feld da.
    expect(wort?.classList.contains('md:hidden')).toBe(true)
  })

  it('zeigt „Deaktiviert“ auch zugeklappt, „Aktiv“ erst nach dem Tipp', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, { ...BESTAETIGT, aktiv: false }])
    await baue()
    const rollen = (name: RegExp) => telefonrollen(screen.getByRole('row', { name }))
    const zellen = (status: string) => [
      'Anzeigename', 'Anmeldename unter', 'E-Mail mehr', 'Rolle wert', status, 'Letzte Anmeldung mehr', 'Mails mehr', 'Aktionen',
    ]
    expect(rollen(/Bernd/)).toEqual(zellen('Status mehr'))
    expect(rollen(/Dora/)).toEqual(zellen('Status unter'))
  })
})
