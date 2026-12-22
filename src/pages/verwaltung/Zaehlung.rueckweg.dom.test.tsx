import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SitzungKontext } from '../../auth/sitzungKontext'
import type { Sitzung } from '../../auth/sitzungKontext'
import { NavigationssperreProvider } from '../../components/Navigationssperre'
import { Shell } from '../../components/Shell'
import { korrigiereBestand, ladeBestand } from '../../data/bestand'
import type { BestandZeile } from '../../data/bestand'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { Zaehlung } from './Zaehlung'

vi.mock('../../data/bestand')

/**
 * Die Rueckfrage vor dem Verlassen von „Nachzählen“ und der Ort der Antwort
 * (Spezifikation 3.104), durch die ECHTE Shell gemessen wie in
 * InventurNeu.rueckweg.dom.test.tsx.
 */

const CLIENT = {} as Kassenclient

const PILS: BestandZeile = {
  artikelId: 'a-pils',
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  kategorieName: 'Bier',
  menge: 10,
  mindestbestand: 5,
  aktiv: true,
  unterMindestbestand: false,
  negativ: false,
  glaeserJeFlasche: 1,
}

const SITZUNG: Sitzung = {
  phase: 'bereit',
  profil: { id: 'p-anna', anzeigename: 'Anna', rolle: 'verwalter', aktiv: true },
  email: 'anna.tresen@example.org',
  profilFehler: null,
  anmelden: () => Promise.resolve(),
  abmelden: () => Promise.resolve(),
  profilNeuLaden: () => {},
}

const KOMMENTAR_LABEL = 'Womit hängt das Nachzählen zusammen?'

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeBestand).mockResolvedValue([PILS])
})

async function baue() {
  render(
    <SitzungKontext.Provider value={SITZUNG}>
      <MemoryRouter initialEntries={['/verwaltung/zaehlung']}>
        <NavigationssperreProvider>
          <Routes>
            <Route element={<Shell />}>
              <Route path="/verwaltung/zaehlung" element={<Zaehlung client={CLIENT} />} />
              <Route path="/hilfe" element={<p>Hilfeseite</p>} />
              <Route path="/bestand" element={<p>Bestandsseite</p>} />
            </Route>
          </Routes>
        </NavigationssperreProvider>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
  await screen.findByLabelText('Pils 0,5 l')
}

const hilfelink = () => screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' })
const rueckfrage = () => screen.queryByRole('dialog', { name: 'Seite verlassen?' })

describe('Nachzählen: Rueckfrage vor dem Verlassen (3.104)', () => {
  it('laesst ohne Abweichung gehen: Die vorbefuellten Felder sind keine Eingabe', async () => {
    await baue()
    fireEvent.click(hilfelink())
    expect(rueckfrage()).toBeNull()
    expect(await screen.findByText('Hilfeseite')).toBeDefined()
  })

  it('fragt bei einer Abweichung, am Hilfelink wie im Menue, und behaelt die Zahl', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText('Pils 0,5 l'), { target: { value: '7' } })
    for (const link of [hilfelink(), screen.getByRole('link', { name: 'Bestand' })]) {
      fireEvent.click(link)
      expect(rueckfrage()).not.toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Auf der Seite bleiben' }))
    }
    expect((screen.getByLabelText('Pils 0,5 l') as HTMLInputElement).value).toBe('7')
  })

  it('fragt auch, wenn nur der Kommentar dasteht', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(KOMMENTAR_LABEL), { target: { value: 'Lieferung' } })
    fireEvent.click(hilfelink())
    expect(rueckfrage()).not.toBeNull()
  })

  it('fragt auch am Weg zu den Getraenken, wenn die Liste beim Neuladen leer wird', async () => {
    vi.mocked(korrigiereBestand).mockRejectedValue(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    await baue()
    fireEvent.change(screen.getByLabelText('Pils 0,5 l'), { target: { value: '7' } })
    fireEvent.change(screen.getByLabelText(KOMMENTAR_LABEL), { target: { value: 'Lieferung' } })
    fireEvent.click(screen.getByRole('button', { name: 'Nachzählen buchen' }))
    await screen.findByText('Keine Verbindung.')
    vi.mocked(ladeBestand).mockResolvedValue([])
    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Zu den Getränken' }))
    expect(rueckfrage()).not.toBeNull()
  })

  it('nennt waehrend des Buchens den Buchungssatz', async () => {
    vi.mocked(korrigiereBestand).mockReturnValue(new Promise(() => {}))
    await baue()
    fireEvent.change(screen.getByLabelText('Pils 0,5 l'), { target: { value: '7' } })
    fireEvent.change(screen.getByLabelText(KOMMENTAR_LABEL), { target: { value: 'Lieferung' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Nachzählen buchen' }))
    })
    fireEvent.click(hilfelink())
    expect(screen.getByText(/^Das Nachzählen wird gerade gebucht\./)).toBeDefined()
  })
})

describe('Nachzählen: Die Antwort steht ueber dem Knopf und wird ins Bild geholt (3.104)', () => {
  it.each(['Erfolg', 'Fehler'])('%s', async (art) => {
    if (art === 'Erfolg') {
      vi.mocked(korrigiereBestand).mockResolvedValue({ bereitsGebucht: false, gebucht: 1 })
    } else {
      vi.mocked(korrigiereBestand).mockRejectedValue(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    }
    const gerollt: Element[] = []
    const spion = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      gerollt.push(this)
    })
    try {
      await baue()
      fireEvent.change(screen.getByLabelText('Pils 0,5 l'), { target: { value: '7' } })
      fireEvent.change(screen.getByLabelText(KOMMENTAR_LABEL), { target: { value: 'Lieferung' } })
      const knopf = screen.getByRole('button', { name: 'Nachzählen buchen' })
      knopf.focus()
      fireEvent.click(knopf)

      await waitFor(() => expect(gerollt.length).toBeGreaterThan(0))
      const meldung = gerollt.at(-1)!
      expect(meldung.textContent).toMatch(art === 'Erfolg' ? /1 Zeile korrigiert\./ : /Keine Verbindung\./)
      expect(meldung.compareDocumentPosition(knopf) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
      expect(document.activeElement).toBe(knopf)
    } finally {
      spion.mockRestore()
    }
  })
})
