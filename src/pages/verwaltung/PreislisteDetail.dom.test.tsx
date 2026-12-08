import { MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NavigationssperreKontext } from '../../components/navigationssperreKontext'
import type { Navigationssperre } from '../../components/navigationssperreKontext'
import type { Artikel } from '../../data/artikel'
import type { Kategorie } from '../../data/kategorie'
import type { Sonderliste } from '../../data/preisliste'
import type { Festpreisaenderung, FestpreisStand } from '../../preisliste/festpreise'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { PreislisteDetail } from './PreislisteDetail'

vi.mock('../../data/preisliste', async (importOriginal) => {
  // Die Konstante ANTWORT_UNVOLLSTAENDIG_CODE bleibt echt; nur die Zugriffe
  // werden ersetzt.
  const echt = await importOriginal<typeof import('../../data/preisliste')>()
  return {
    ...echt,
    ladeSonderlisten: vi.fn(),
    ladeFestpreisStand: vi.fn(),
    ladeAktivePreisliste: vi.fn(),
    speichereFestpreise: vi.fn(),
  }
})
vi.mock('../../data/artikel')
vi.mock('../../data/kategorie')

import {
  ladeAktivePreisliste,
  ladeFestpreisStand,
  ladeSonderlisten,
  speichereFestpreise,
} from '../../data/preisliste'
import { ladeArtikel } from '../../data/artikel'
import { ladeKategorien } from '../../data/kategorie'

const CLIENT = {} as Kassenclient

function getraenk(id: string, bezeichnung: string, kategorieId: string, aktiv = true): Artikel {
  return {
    id, bezeichnung, groesse: '0,5 l', kategorieId, kategorieName: kategorieId === 'k1' ? 'Bier' : 'Alkoholfrei',
    gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv,
    glaeserJeFlasche: 1, pfandFlascheCent: null, pfandKastenCent: null,
  }
}

// Bier hat die kleinere sortierung und steht deshalb VOR „Alkoholfrei“,
// obwohl das Alphabet es umgekehrt saehe (kategorienAus in Kacheln.tsx).
const KATEGORIEN: Kategorie[] = [
  { id: 'k2', bezeichnung: 'Alkoholfrei', sortierung: 2, aktiv: true },
  { id: 'k1', bezeichnung: 'Bier', sortierung: 1, aktiv: true },
]

const ARTIKEL: Artikel[] = [
  getraenk('a1', 'Pils', 'k1'),
  getraenk('a2', 'Helles', 'k1'),
  getraenk('a3', 'Cola', 'k2'),
  getraenk('a4', 'Weizen', 'k1', false),
]

const STAND: FestpreisStand[] = [
  { artikelId: 'a1', normalpreisCent: 300, festpreisCent: 250 },
  { artikelId: 'a2', normalpreisCent: 280, festpreisCent: null },
  { artikelId: 'a3', normalpreisCent: null, festpreisCent: null },
  { artikelId: 'a4', normalpreisCent: 320, festpreisCent: 200 },
]

function liste(aktiv = true): Sonderliste {
  return { id: 's1', bezeichnung: 'Sommerfest', gueltigVon: null, gueltigBis: null, wiederholungsregel: null, aktiv }
}

const SK144_SATZ =
  'Inzwischen wurden diese Festpreise an einem anderen Gerät geändert: „Pils 0,5 l“. Es wurde nichts gespeichert. Bitte die Seite neu laden.'

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeSonderlisten).mockResolvedValue([liste()])
  vi.mocked(ladeFestpreisStand).mockResolvedValue(STAND)
  vi.mocked(ladeArtikel).mockResolvedValue(ARTIKEL)
  vi.mocked(ladeKategorien).mockResolvedValue(KATEGORIEN)
  vi.mocked(ladeAktivePreisliste).mockResolvedValue({ id: 'std', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function baue(optionen: { state?: unknown; sperre?: Navigationssperre } = {}) {
  const seite = (
    <MemoryRouter initialEntries={[{ pathname: '/verwaltung/preislisten/s1', state: optionen.state }]}>
      <Routes>
        <Route path="/verwaltung/preislisten/:id" element={<PreislisteDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>
  )
  return render(
    optionen.sperre === undefined ? seite : (
      <NavigationssperreKontext.Provider value={optionen.sperre}>{seite}</NavigationssperreKontext.Provider>
    ),
  )
}

function feld(name: string): HTMLInputElement {
  return screen.getByRole('textbox', { name: `Festpreis ${name}` }) as HTMLInputElement
}

/** Tippen und verlassen, wie am Geraet: Das Geldfeld schreibt beim Verlassen zurueck. */
function tippe(name: string, text: string) {
  fireEvent.change(feld(name), { target: { value: text } })
  fireEvent.blur(feld(name))
}

function speichernKnopf(): HTMLElement {
  return screen.getByRole('button', { name: 'Speichern' })
}

async function klickeSpeichern() {
  await act(async () => {
    fireEvent.click(speichernKnopf())
  })
}

async function geladen() {
  await screen.findByRole('textbox', { name: 'Festpreis Pils 0,5 l' })
}

describe('PreislisteDetail', () => {
  it('fuehrt mit einem Link zurueck zu den Preislisten', async () => {
    // Handabnahme 25.11.2026, Befund B-3.
    baue()
    const link = await screen.findByRole('link', { name: 'Zurück zu den Preislisten' })
    expect(link.getAttribute('href')).toBe('/verwaltung/preislisten')
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('zurueck')
  })

  it('zeigt Ueberschrift, Erklaerung und die Folge fuer das Loeschen', async () => {
    baue()
    expect(await screen.findByRole('heading', { name: 'Festpreise: Sommerfest' })).toBeDefined()
    expect(screen.getByText('Leeres Feld: Es gilt der normale Preis. 0 heißt kostenlos.')).toBeDefined()
    expect(
      screen.getByText('Sobald ein Festpreis gespeichert ist, lässt sich die Liste nicht mehr löschen, nur ausblenden.'),
    ).toBeDefined()
    expect(ladeFestpreisStand).toHaveBeenCalledWith(CLIENT, 's1')
  })

  it('gruppiert nach sortierung, ordnet je Gruppe nach Name und stellt Getraenke ausser Verkauf ans Ende', async () => {
    baue()
    await geladen()
    const ueberschriften = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(ueberschriften).toEqual(['Bier', 'Alkoholfrei', 'Nicht mehr im Verkauf'])
    const zeilen = screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))
    expect(zeilen).toEqual(['Helles 0,5 l', 'Pils 0,5 l', 'Cola 0,5 l', 'Weizen 0,5 l'])
  })

  it('nennt den normalen Preis und sagt, wenn keiner hinterlegt ist', async () => {
    baue()
    await geladen()
    const pils = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    expect(pils.textContent).toContain('Normaler Preis: 3,00')
    const cola = screen.getByRole('listitem', { name: 'Cola 0,5 l' })
    expect(cola.textContent).toContain('Normaler Preis: keiner hinterlegt')
  })

  it('belegt die Felder mit dem Festpreis vor und laesst sie sonst leer', async () => {
    baue()
    await geladen()
    expect(feld('Pils 0,5 l').value).toBe('2,50')
    expect(feld('Helles 0,5 l').value).toBe('')
    expect(feld('Weizen 0,5 l').value).toBe('2,00')
  })

  it('setzt an jedem Feld enterkeyhint=next und steht in keinem Formular', async () => {
    baue()
    await geladen()
    const felder = screen.getAllByRole('textbox')
    expect(felder).toHaveLength(4)
    for (const f of felder) {
      expect(f.getAttribute('enterkeyhint')).toBe('next')
      expect((f as HTMLInputElement).form).toBeNull()
    }
  })

  it('springt mit Enter ueber die Gruppengrenze zum naechsten Feld', async () => {
    baue()
    await geladen()
    feld('Pils 0,5 l').focus()
    fireEvent.keyDown(feld('Pils 0,5 l'), { key: 'Enter' })
    expect(document.activeElement).toBe(feld('Cola 0,5 l'))
  })

  it('schickt nur die Aenderungen, jeweils mit dem gesehenen Festpreis', async () => {
    vi.mocked(speichereFestpreise).mockResolvedValue({ gesetzt: 2, zurueckgenommen: 0 })
    baue()
    await geladen()

    tippe('Pils 0,5 l', '2')
    tippe('Helles 0,5 l', '1,5')
    // Durchtabben ohne Aenderung: kein Eintrag im Auftrag.
    fireEvent.blur(feld('Weizen 0,5 l'))
    expect(screen.getByText('2 Änderungen')).toBeDefined()

    await klickeSpeichern()

    expect(speichereFestpreise).toHaveBeenCalledTimes(1)
    expect(vi.mocked(speichereFestpreise).mock.calls[0]?.[1]).toBe('s1')
    expect(vi.mocked(speichereFestpreise).mock.calls[0]?.[2]).toEqual([
      { artikelId: 'a1', preisCent: 200, bisherCent: 250 },
      { artikelId: 'a2', preisCent: 150, bisherCent: null },
    ])
  })

  it('kuendigt das Zuruecknehmen an, wenn ein Feld mit Festpreis geleert wird', async () => {
    vi.mocked(speichereFestpreise).mockResolvedValue({ gesetzt: 0, zurueckgenommen: 1 })
    baue()
    await geladen()

    tippe('Helles 0,5 l', '')
    // Ein leeres Feld ohne bisherigen Festpreis ist keine Aenderung.
    expect(screen.queryByText('Wird zurückgenommen. Dann gilt der normale Preis.')).toBeNull()

    tippe('Pils 0,5 l', '')
    const pils = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    expect(within(pils).getByRole('status').textContent).toBe('Wird zurückgenommen. Dann gilt der normale Preis.')
    expect(screen.getByText('1 Änderung')).toBeDefined()

    await klickeSpeichern()
    expect(vi.mocked(speichereFestpreise).mock.calls[0]?.[2]).toEqual([
      { artikelId: 'a1', preisCent: null, bisherCent: 250 },
    ])
  })

  it('haelt „Speichern“ zu, solange nichts geaendert ist, und nennt den Grund', async () => {
    baue()
    await geladen()
    const knopf = speichernKnopf()
    expect(knopf.getAttribute('aria-disabled')).toBe('true')
    const grund = document.getElementById(knopf.getAttribute('aria-describedby') ?? '')
    expect(grund?.textContent).toBe('Noch nichts geändert.')

    await klickeSpeichern()
    expect(speichereFestpreise).not.toHaveBeenCalled()
  })

  it('haelt „Speichern“ bei unlesbaren oder zu grossen Betraegen zu und markiert die Felder rot', async () => {
    baue()
    await geladen()
    tippe('Pils 0,5 l', 'abc')
    // Lesbar fuer das Geldfeld, aber ausserhalb dessen, was die Datenbank annimmt.
    tippe('Helles 0,5 l', '-1')

    const knopf = speichernKnopf()
    expect(knopf.getAttribute('aria-disabled')).toBe('true')
    const grund = document.getElementById(knopf.getAttribute('aria-describedby') ?? '')
    expect(grund?.textContent).toBe('Bitte die rot markierten Beträge prüfen.')
    expect(feld('Pils 0,5 l').getAttribute('aria-invalid')).toBe('true')
    expect(feld('Helles 0,5 l').getAttribute('aria-invalid')).toBe('true')
    expect(feld('Helles 0,5 l').className).toContain('border-gefahr')
    // Das Feld ohne eigenen Fehlersatz zeigt auf den Sperrgrund.
    expect(feld('Helles 0,5 l').getAttribute('aria-describedby')).toContain(grund?.id ?? '-')
    // Spez 3.59: Der eigene Satz steht unter der ganzen Zeile, nicht in der
    // 8rem-Spalte des Feldes, und das Feld verweist auf ihn.
    const pilsZeile = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    const satz = within(pilsZeile).getByRole('alert')
    expect(satz.textContent).toBe('Bitte einen Betrag wie 3,50 eingeben.')
    expect(satz.parentElement).toBe(pilsZeile)
    expect(feld('Pils 0,5 l').getAttribute('aria-describedby')).toBe(satz.id)
    // Der Satz verschwindet beim Tippen, wie im Geldfeld.
    fireEvent.change(feld('Pils 0,5 l'), { target: { value: '2' } })
    expect(within(pilsZeile).queryByRole('alert')).toBeNull()

    await klickeSpeichern()
    expect(speichereFestpreise).not.toHaveBeenCalled()
  })

  it('schickt bei einem Doppelklick nur einen Auftrag und sperrt die Felder waehrend des Sendens', async () => {
    let antworten: (wert: { gesetzt: number; zurueckgenommen: number }) => void = () => {}
    vi.mocked(speichereFestpreise).mockReturnValue(
      new Promise((resolve) => {
        antworten = resolve
      }),
    )
    baue()
    await geladen()
    tippe('Pils 0,5 l', '2')

    await act(async () => {
      fireEvent.click(speichernKnopf())
      fireEvent.click(speichernKnopf())
    })
    expect(speichereFestpreise).toHaveBeenCalledTimes(1)
    expect(feld('Pils 0,5 l').disabled).toBe(true)
    expect(speichernKnopf().getAttribute('aria-busy')).toBe('true')

    await act(async () => {
      antworten({ gesetzt: 1, zurueckgenommen: 0 })
    })
  })

  it('laedt nach dem Speichern neu, meldet die Zahlen und zeigt den neuen Stand', async () => {
    vi.mocked(speichereFestpreise).mockResolvedValue({ gesetzt: 2, zurueckgenommen: 1 })
    baue()
    await geladen()
    tippe('Pils 0,5 l', '2')
    tippe('Helles 0,5 l', '1,5')
    tippe('Weizen 0,5 l', '')

    // Der neue Stand weicht bei Pils von der Eingabe ab (ein zweites Geraet
    // hat danach gespeichert): So zeigt sich, dass die Felder aus dem Stand
    // kommen und nicht aus den alten Eingaben.
    vi.mocked(ladeFestpreisStand).mockResolvedValue([
      { artikelId: 'a1', normalpreisCent: 300, festpreisCent: 210 },
      { artikelId: 'a2', normalpreisCent: 280, festpreisCent: 150 },
      { artikelId: 'a3', normalpreisCent: null, festpreisCent: null },
    ])
    await klickeSpeichern()

    expect(await screen.findByText('Gespeichert: 2 Festpreise gesetzt, 1 zurückgenommen.')).toBeDefined()
    await waitFor(() => {
      expect(screen.queryByRole('listitem', { name: 'Weizen 0,5 l' })).toBeNull()
    })
    expect(ladeFestpreisStand).toHaveBeenCalledTimes(2)
    expect(feld('Pils 0,5 l').value).toBe('2,10')
    expect(feld('Helles 0,5 l').value).toBe('1,50')
    expect(screen.getByText('Noch nichts geändert.')).toBeDefined()
    expect(feld('Pils 0,5 l').disabled).toBe(false)
  })

  it.each([
    [1, 0, 'Gespeichert: 1 Festpreis gesetzt.'],
    [0, 2, 'Gespeichert: 2 Festpreise zurückgenommen.'],
    [1, 1, 'Gespeichert: 1 Festpreis gesetzt, 1 zurückgenommen.'],
    [0, 0, 'Es gab nichts zu ändern.'],
  ])('meldet %i gesetzt und %i zurueckgenommen als „%s“', async (gesetzt, zurueckgenommen, satz) => {
    vi.mocked(speichereFestpreise).mockResolvedValue({ gesetzt, zurueckgenommen })
    baue()
    await geladen()
    tippe('Pils 0,5 l', '2')
    await klickeSpeichern()
    expect(await screen.findByText(satz)).toBeDefined()
  })

  it('behaelt nach SK144 die Eingaben und bietet „Neu laden“ an', async () => {
    vi.mocked(speichereFestpreise).mockRejectedValue(
      new AppError(SK144_SATZ, { klasse: 'dauerhaft', code: 'SK144' }),
    )
    baue()
    await geladen()
    tippe('Pils 0,5 l', '2')
    await klickeSpeichern()

    const kasten = await screen.findByRole('alert')
    expect(within(kasten).getByText('Die Festpreise wurden nicht gespeichert')).toBeDefined()
    expect(within(kasten).getByText(SK144_SATZ)).toBeDefined()
    expect(feld('Pils 0,5 l').value).toBe('2,00')
    expect(feld('Pils 0,5 l').disabled).toBe(false)
    expect(screen.getByText('1 Änderung')).toBeDefined()

    // Neu laden: der Stand des anderen Geraets kommt, die Eingabe bleibt und
    // wird gegen ihn verglichen.
    vi.mocked(ladeFestpreisStand).mockResolvedValue([
      { artikelId: 'a1', normalpreisCent: 300, festpreisCent: 220 },
      ...STAND.slice(1),
    ])
    await act(async () => {
      fireEvent.click(within(kasten).getByRole('button', { name: 'Neu laden' }))
    })
    await waitFor(() => {
      expect(ladeFestpreisStand).toHaveBeenCalledTimes(2)
    })
    expect(screen.queryByText('Die Festpreise wurden nicht gespeichert')).toBeNull()
    expect(feld('Pils 0,5 l').value).toBe('2,00')
  })

  // Die Hinweise stehen im Fluss HINTER der Liste, nur die Leiste klebt. Am
  // Telefon mitten in der Liste gespeichert, laege der Ausgang sonst
  // ausserhalb des Bildes (Fix-Runde P, Befund 1). jsdom rechnet keine
  // Geometrie; gemessen wird, dass der Kasten hereingerollt und fokussiert
  // wird.
  it.each([
    ['gespeichert', 'Gespeichert', () => {
      vi.mocked(speichereFestpreise).mockResolvedValue({ gesetzt: 1, zurueckgenommen: 0 })
    }],
    ['abgelehnt (SK144)', 'Die Festpreise wurden nicht gespeichert', () => {
      vi.mocked(speichereFestpreise).mockRejectedValue(new AppError(SK144_SATZ, { klasse: 'dauerhaft', code: 'SK144' }))
    }],
    ['unklar (Netz)', 'Die Festpreise wurden vielleicht nicht gespeichert', () => {
      vi.mocked(speichereFestpreise).mockRejectedValue(
        new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
      )
    }],
  ] as const)('rollt den Ausgang %s ins Bild und setzt den Fokus darauf', async (_fall, titel, antwort) => {
    const rollen = vi.fn<(optionen?: ScrollIntoViewOptions) => void>()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: rollen })
    try {
      antwort()
      baue()
      await geladen()
      tippe('Pils 0,5 l', '2')
      expect(rollen).not.toHaveBeenCalled()
      await klickeSpeichern()

      const ueberschrift = await screen.findByRole('heading', { name: titel })
      const huelle = ueberschrift.closest('[tabindex="-1"]')
      expect(huelle).not.toBeNull()
      await waitFor(() => {
        expect(document.activeElement).toBe(huelle)
      })
      expect(rollen.mock.contexts).toContain(huelle)
      expect(rollen).toHaveBeenCalledWith({ block: 'nearest' })
      // Der Abstand nach unten haelt den Kasten ueber der klebenden Leiste.
      expect(huelle?.className).toContain('scroll-mb-[10rem]')
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })

  it('vergisst beim Neuladen nur angetippte Felder, damit ein fremder Preis nicht still ueberschrieben wird', async () => {
    vi.mocked(speichereFestpreise)
      .mockRejectedValueOnce(new AppError(SK144_SATZ, { klasse: 'dauerhaft', code: 'SK144' }))
      .mockResolvedValueOnce({ gesetzt: 1, zurueckgenommen: 0 })
    baue()
    await geladen()
    // Weizen nur angetippt: Das Geldfeld schreibt „2,00“ als Eingabe zurueck.
    fireEvent.blur(feld('Weizen 0,5 l'))
    tippe('Pils 0,5 l', '2')
    await klickeSpeichern()
    const kasten = await screen.findByRole('alert')

    // Ein zweites Geraet hat inzwischen Weizen geaendert.
    vi.mocked(ladeFestpreisStand).mockResolvedValue([
      ...STAND.slice(0, 3),
      { artikelId: 'a4', normalpreisCent: 320, festpreisCent: 180 },
    ])
    await act(async () => {
      fireEvent.click(within(kasten).getByRole('button', { name: 'Neu laden' }))
    })
    await waitFor(() => {
      expect(feld('Weizen 0,5 l').value).toBe('1,80')
    })
    expect(feld('Pils 0,5 l').value).toBe('2,00')
    expect(screen.getByText('1 Änderung')).toBeDefined()

    await klickeSpeichern()
    expect(vi.mocked(speichereFestpreise).mock.calls[1]?.[2]).toEqual([
      { artikelId: 'a1', preisCent: 200, bisherCent: 250 },
    ])
  })

  it('beginnt beim Wechsel zu einer anderen Liste ohne die Eingaben der vorigen', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([
      liste(),
      { ...liste(), id: 's2', bezeichnung: 'Winterfest' },
    ])
    // Derselbe Route-Eintrag bleibt eingehaengt, nur der Parameter wechselt.
    function ZuWinterfest() {
      const navigiere = useNavigate()
      return (
        <button type="button" onClick={() => navigiere('/verwaltung/preislisten/s2')}>
          Zu Winterfest
        </button>
      )
    }
    render(
      <MemoryRouter initialEntries={['/verwaltung/preislisten/s1']}>
        <ZuWinterfest />
        <Routes>
          <Route path="/verwaltung/preislisten/:id" element={<PreislisteDetail client={CLIENT} />} />
        </Routes>
      </MemoryRouter>,
    )
    await geladen()
    tippe('Pils 0,5 l', '2')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Zu Winterfest' }))
    })
    expect(await screen.findByRole('heading', { name: 'Festpreise: Winterfest' })).toBeDefined()
    await geladen()
    expect(feld('Pils 0,5 l').value).toBe('2,50')
    expect(screen.getByText('Noch nichts geändert.')).toBeDefined()
  })

  it('schickt nach einem Netzfehler mit „Erneut senden“ denselben Auftrag und sperrt bis dahin die Felder', async () => {
    vi.mocked(speichereFestpreise)
      .mockRejectedValueOnce(
        new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
      )
      .mockResolvedValueOnce({ gesetzt: 1, zurueckgenommen: 0 })
    baue()
    await geladen()
    tippe('Pils 0,5 l', '2')
    await klickeSpeichern()

    const kasten = await screen.findByRole('alert')
    expect(within(kasten).getByText('Die Festpreise wurden vielleicht nicht gespeichert')).toBeDefined()
    expect(feld('Pils 0,5 l').disabled).toBe(true)
    expect(speichernKnopf().getAttribute('aria-disabled')).toBe('true')

    await act(async () => {
      fireEvent.click(within(kasten).getByRole('button', { name: 'Erneut senden' }))
    })

    expect(speichereFestpreise).toHaveBeenCalledTimes(2)
    const erster = vi.mocked(speichereFestpreise).mock.calls[0]?.[2] as readonly Festpreisaenderung[]
    expect(vi.mocked(speichereFestpreise).mock.calls[1]?.[2]).toBe(erster)
    expect(await screen.findByText('Gespeichert: 1 Festpreis gesetzt.')).toBeDefined()
  })

  it('zeigt eine unvollstaendige Antwort als gespeichert und nicht als abgelehnt', async () => {
    vi.mocked(speichereFestpreise).mockRejectedValue(
      new AppError(
        'Die Festpreise wurden gespeichert, aber die Antwort des Servers war unvollständig. Bitte die Seite neu laden.',
        { klasse: 'dauerhaft', code: 'ANTWORT_UNVOLLSTAENDIG' },
      ),
    )
    baue()
    await geladen()
    tippe('Pils 0,5 l', '2')
    await klickeSpeichern()

    expect(await screen.findByText('Die Festpreise wurden gespeichert')).toBeDefined()
    expect(screen.queryByText('Die Festpreise wurden nicht gespeichert')).toBeNull()
    // Gespeichert ist gespeichert: Die Seite laedt den Stand neu.
    await waitFor(() => {
      expect(ladeFestpreisStand).toHaveBeenCalledTimes(2)
    })
  })

  it('setzt die Navigationssperre bei Aenderungen und waehrend des Sendens und loest sie danach', async () => {
    let antworten: (wert: { gesetzt: number; zurueckgenommen: number }) => void = () => {}
    vi.mocked(speichereFestpreise).mockReturnValue(
      new Promise((resolve) => {
        antworten = resolve
      }),
    )
    const sperre: Navigationssperre = { sperrsatz: null, sperrrahmen: null, setzeSperrsatz: vi.fn() }
    const rahmen = { titel: 'Seite verlassen?', bleiben: 'Auf der Seite bleiben' }
    baue({ sperre })
    await geladen()
    // Durchtabben allein sperrt nicht.
    fireEvent.blur(feld('Pils 0,5 l'))
    expect(sperre.setzeSperrsatz).not.toHaveBeenCalled()

    tippe('Pils 0,5 l', '2')
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(
      'Die geänderten Festpreise sind noch nicht gespeichert.',
      rahmen,
    )

    await klickeSpeichern()
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(
      'Die Festpreise werden gerade gespeichert. Beim Verlassen ist nicht zu sehen, ob sie angekommen sind.',
      rahmen,
    )

    vi.mocked(ladeFestpreisStand).mockResolvedValue([
      { artikelId: 'a1', normalpreisCent: 300, festpreisCent: 200 },
      ...STAND.slice(1),
    ])
    await act(async () => {
      antworten({ gesetzt: 1, zurueckgenommen: 0 })
    })
    await screen.findByText('Gespeichert: 1 Festpreis gesetzt.')
    await waitFor(() => {
      expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(null)
    })
  })

  it('behaelt „Gespeichert“, wenn ein Feld den Fokus bis nach dem Speichern haelt', async () => {
    // Review P, 01.12.2026: Hilfstechniken koennen den Fokus im Feld lassen.
    // Erst der Fokus auf den Ausgang verlaesst es, und das Zurueckschreiben
    // („2“ wird „2,00“) darf den Ausgang nicht loeschen.
    vi.mocked(speichereFestpreise).mockResolvedValue({ gesetzt: 1, zurueckgenommen: 0 })
    baue()
    await geladen()
    vi.mocked(ladeFestpreisStand).mockResolvedValue([
      { artikelId: 'a1', normalpreisCent: 300, festpreisCent: 200 },
      ...STAND.slice(1),
    ])
    feld('Pils 0,5 l').focus()
    fireEvent.change(feld('Pils 0,5 l'), { target: { value: '2' } })
    await klickeSpeichern()

    expect(await screen.findByText('Gespeichert: 1 Festpreis gesetzt.')).toBeDefined()
    await waitFor(() => {
      expect(ladeFestpreisStand).toHaveBeenCalledTimes(2)
    })
    expect(screen.getByText('Gespeichert: 1 Festpreis gesetzt.')).toBeDefined()
    expect(feld('Pils 0,5 l').value).toBe('2,00')
    expect(screen.getByText('Noch nichts geändert.')).toBeDefined()
  })

  it('zeigt eine ausgeblendete Liste nur zum Ansehen', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([liste(false)])
    baue()
    await screen.findByRole('listitem', { name: 'Pils 0,5 l' })

    expect(screen.getByText('Diese Festpreise sind ausgeblendet')).toBeDefined()
    expect(screen.getByText('Zum Ändern der Preise die Liste bitte zuerst einblenden.')).toBeDefined()
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull()
    expect(screen.getByRole('listitem', { name: 'Pils 0,5 l' }).textContent).toContain('Festpreis: 2,50')
    expect(screen.getByRole('listitem', { name: 'Helles 0,5 l' }).textContent).toContain('Festpreis: keiner')
  })

  it('zeigt „nicht gefunden“ fuer eine unbekannte Liste, auch wenn der Stand mit SK119 scheitert', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([])
    vi.mocked(ladeFestpreisStand).mockRejectedValue(
      new AppError('Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.', { klasse: 'dauerhaft', code: 'SK119' }),
    )
    baue()
    expect(await screen.findByText('Diese Festpreisliste wurde nicht gefunden')).toBeDefined()
    expect(screen.getByText(/ihre Preise werden bei den Getränken gepflegt\./)).toBeDefined()
    expect(screen.queryByText('Die Festpreise konnten nicht geladen werden')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('zeigt einen Ladefehler mit „Erneut versuchen“', async () => {
    vi.mocked(ladeArtikel).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    baue()
    const kasten = await screen.findByRole('alert')
    expect(within(kasten).getByText('Die Festpreise konnten nicht geladen werden')).toBeDefined()
    await act(async () => {
      fireEvent.click(within(kasten).getByRole('button', { name: 'Erneut versuchen' }))
    })
    await geladen()
  })

  it('zeigt einen Leerzustand, wenn es keine Getraenke gibt', async () => {
    vi.mocked(ladeFestpreisStand).mockResolvedValue([])
    baue()
    expect(
      await screen.findByText('Es ist gerade kein Getränk im Verkauf. Getränke werden unter „Getränke“ gepflegt.'),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull()
  })

  it('begruesst nach dem Anlegen mit dem Hinweis auf die Festpreise', async () => {
    baue({ state: { angelegt: true } })
    expect(await screen.findByText('Die Liste ist angelegt')).toBeDefined()
    expect(screen.getByText('Jetzt die Festpreise eintragen.')).toBeDefined()
  })

  it('zeigt den Hinweis zum Anlegen nicht ohne den Zustand', async () => {
    baue()
    await geladen()
    expect(screen.queryByText('Die Liste ist angelegt')).toBeNull()
  })

  it('sagt, wenn diese Festpreise gerade gelten', async () => {
    vi.mocked(ladeAktivePreisliste).mockResolvedValue({ id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: null })
    baue()
    expect(
      await screen.findByText('Diese Festpreise gelten gerade. Gespeicherte Änderungen gelten sofort an der Kasse.'),
    ).toBeDefined()
  })

  it('schweigt zu „gelten gerade“, wenn eine andere Liste gilt', async () => {
    baue()
    await geladen()
    await waitFor(() => {
      expect(ladeAktivePreisliste).toHaveBeenCalled()
    })
    expect(screen.queryByText(/gelten gerade/)).toBeNull()
  })

  it('bleibt bedienbar, wenn die geltende Liste nicht geladen werden kann', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(ladeAktivePreisliste).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    baue()
    await geladen()
    await waitFor(() => {
      expect(warn).toHaveBeenCalled()
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/gelten gerade/)).toBeNull()
  })
})
