import { MemoryRouter, Route, Routes } from 'react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { PreislisteDetail } from './PreislisteDetail'

vi.mock('../../data/preisliste')
vi.mock('../../data/artikel')

import { fuegePreislistePositionHinzu, ladePreislistePositionen, ladeSonderlisten } from '../../data/preisliste'
import { ladeArtikel } from '../../data/artikel'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeArtikel).mockResolvedValue([
    { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1', kategorieName: 'Bier',
      gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true },
  ])
  vi.mocked(ladePreislistePositionen).mockResolvedValue([])
  vi.mocked(ladeSonderlisten).mockResolvedValue([
    { id: 's1', bezeichnung: 'Abendpreise', gueltigVon: null, gueltigBis: null, wiederholungsregel: null, aktiv: true },
  ])
})

function baue() {
  return render(
    <MemoryRouter initialEntries={['/verwaltung/preislisten/s1']}>
      <Routes>
        <Route path="/verwaltung/preislisten/:id" element={<PreislisteDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('PreislisteDetail', () => {
  it('fuegt eine Sonderpreis-Position hinzu', async () => {
    vi.mocked(fuegePreislistePositionHinzu).mockResolvedValue({
      artikelId: 'a1', preisCent: 250, gueltigAb: '2026-09-11T20:00:00Z',
    })
    baue()
    await screen.findByLabelText(/getränk/i)
    expect(screen.getByRole('heading', { name: /festpreise: abendpreise/i })).toBeDefined()

    fireEvent.change(screen.getByLabelText(/getränk/i), { target: { value: 'a1' } })
    fireEvent.change(screen.getByLabelText(/preis/i), { target: { value: '2,50' } })
    fireEvent.blur(screen.getByLabelText(/preis/i))
    fireEvent.click(screen.getByRole('button', { name: /hinzuf.gen/i }))

    await waitFor(() =>
      expect(fuegePreislistePositionHinzu).toHaveBeenCalledWith(CLIENT, {
        preislisteId: 's1', artikelId: 'a1', preisCent: 250,
      }),
    )
    // EIGENER waitFor UND KEIN BLOSSER expect DANACH (Befund, gemessen beim
    // ersten Lauf dieses Tests): Zwischen der Ankunft von
    // fuegePreislistePositionHinzu und dem Aufruf von inhalt.neuLaden()
    // liegen zwei eigene Renderzyklen (der Erfolgszweig von hinzufuegen(),
    // dann der Effekt in useAsync, der ladePreislistePositionen UND
    // ladeArtikel gemeinsam ueber eine eigene Promise.resolve().then()-Kette
    // erneut anstoesst — positionen und artikel teilen sich EIN useAsync,
    // siehe PreislisteDetail.tsx) — derselbe Grund, aus dem
    // Preislisten.dom.test.tsx:94,
    // Lieferanten.dom.test.tsx:130 und Kategorien.dom.test.tsx:175 diese
    // Zusicherung ebenfalls in einem eigenen waitFor fuehren und nicht
    // direkt hinter dem vorigen.
    await waitFor(() => expect(ladePreislistePositionen).toHaveBeenCalledTimes(2))
    // Derselbe Durchlauf laedt auch artikel neu mit — ein akzeptierter
    // Nebeneffekt des gemeinsamen useAsync (Vorbild Einkauf.tsx:100-115),
    // kein eigener Fall zum Testen: es gibt keinen Zustand, in dem
    // ladePreislistePositionen zum zweiten Mal liefe, ohne dass ladeArtikel
    // es auch taete — beide haengen an DEMSELBEN Effekt.
  })

  it('fuehrt mit einem Link zurueck zu den Preislisten', async () => {
    // Handabnahme 25.11.2026, Befund B-3: Zurueck ging es nur ueber die
    // Navigation oder den Browser.
    baue()
    const link = await screen.findByRole('link', { name: 'Zurück zu den Preislisten' })
    expect(link.getAttribute('href')).toBe('/verwaltung/preislisten')
    // Spezifikation 3.7: das feste Symbol vor dem Wort, der Name bleibt das Wort.
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('zurueck')
  })

  it('zeigt vor „Hinzufügen“ das Symbol fuer Neues', async () => {
    baue()
    await screen.findByLabelText(/getränk/i)
    const knopf = screen.getByRole('button', { name: 'Hinzufügen' })
    expect(knopf.querySelector('svg')?.getAttribute('data-symbol')).toBe('neu')
  })

  it('beschriftet die Zellen der Festpreise fuer die Kartenansicht', async () => {
    vi.mocked(ladePreislistePositionen).mockResolvedValue([
      { artikelId: 'a1', preisCent: 250, gueltigAb: '2026-09-11T20:00:00Z' },
    ])
    baue()
    await screen.findByRole('table')
    const zellen = Array.from(document.querySelectorAll('tbody td'))
    expect(zellen.map((z) => z.getAttribute('data-label'))).toEqual(['Getränk', 'Preis'])
  })

  it('zeigt einen Leerzustand ohne Sonderpreise', async () => {
    baue()
    expect(await screen.findByText(/noch kein festpreis/i)).toBeDefined()
  })

  it('zeigt einen Hinweis statt des Formulars fuer eine unbekannte oder die Standardliste', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([])
    baue()
    expect(await screen.findByText(/nicht gefunden/i)).toBeDefined()
    expect(screen.getByText(/ihre Preise werden bei den Getränken gepflegt\./)).toBeDefined()
    expect(screen.queryByLabelText(/getränk/i)).toBeNull()
  })

  // Ohne das gemeinsame useAsync in PreislisteDetail.tsx (positionen +
  // artikel, Vorbild Einkauf.tsx:100-115) bliebe ein gescheitertes
  // ladeArtikel unbemerkt: Das Formular staende trotzdem da, mit einer
  // leeren, unerklaerten Artikelauswahl — stilles Scheitern (CLAUDE.md,
  // Abschnitt Fehler). Mit dem gemeinsamen useAsync faellt ein gescheitertes
  // ladeArtikel auf denselben Fehlerzweig wie ein gescheitertes
  // ladePreislistePositionen, und das Formular erscheint gar nicht erst.
  it('zeigt einen Fehler statt eines stumm leeren Formulars, wenn ladeArtikel scheitert', async () => {
    vi.mocked(ladeArtikel).mockRejectedValue(
      new AppError('Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    baue()
    const kasten = await screen.findByRole('alert')
    expect(kasten.textContent).toContain('Bitte die Netzverbindung prüfen.')
    expect(screen.queryByLabelText(/getränk/i)).toBeNull()
    expect(screen.queryByText(/noch kein festpreis/i)).toBeNull()
  })
})

describe('PreislisteDetail: Eingabetaste (Spezifikation 3.50)', () => {
  it('Enter im letzten Feld speichert nicht', async () => {
    // Der Preis ist das einzige Textfeld des Abschnitts, also sein letztes.
    // Kein <form>: Enter schliesst nur die Tastatur, hinzugefuegt wird allein
    // ueber den Knopf, auch wenn alles bereitstuende.
    baue()
    await screen.findByLabelText(/getränk/i)
    fireEvent.change(screen.getByLabelText(/getränk/i), { target: { value: 'a1' } })
    const preis = screen.getByLabelText(/preis/i)
    fireEvent.change(preis, { target: { value: '2,50' } })

    preis.focus()
    expect(preis.getAttribute('enterkeyhint')).toBe('done')
    expect(fireEvent.keyDown(preis, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).not.toBe(preis)
    expect(fuegePreislistePositionHinzu).not.toHaveBeenCalled()
  })
})
