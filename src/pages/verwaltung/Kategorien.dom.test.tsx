import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Kategorien } from './Kategorien'
import { ladeKategorien, loescheKategorie, speichereKategorie } from '../../data/kategorie'
import type { Kategorie } from '../../data/kategorie'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Geprueft wird die SEITE, nicht PostgREST: Das Datenmodul ist ersetzt und
 * antwortet kontrolliert; seine eigenen Tests stehen in
 * src/data/kategorie.test.ts.
 *
 * Der Client ist ein beliebiges Objekt (Ruling R17). Die Seite bekommt ihn als
 * Prop und importiert ihn nicht — src/lib/supabase.ts wirft beim Auswerten des
 * Moduls ohne Umgebung, und ein Import zoege diesen Wurf hierher.
 *
 * Bewusst OHNE SitzungKontext.Provider und MemoryRouter, anders als
 * Shell.dom.test.tsx: Diese Maske liest weder die Sitzung noch den Ort. Ein
 * Rahmen, den die Komponente nicht braucht, waere eine Behauptung ueber ihre
 * Abhaengigkeiten, die nicht stimmt.
 */
vi.mock('../../data/kategorie')

const CLIENT = {} as Kassenclient

const BIER: Kategorie = { id: 'k-bier', bezeichnung: 'Bier', sortierung: 10, aktiv: true }
const WEIN: Kategorie = { id: 'k-wein', bezeichnung: 'Wein', sortierung: 20, aktiv: false }

const LEERZUSTAND = /Noch keine Kategorie angelegt/

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeKategorien).mockResolvedValue([])
  vi.mocked(speichereKategorie).mockResolvedValue(BIER)
  vi.mocked(loescheKategorie).mockResolvedValue(undefined)
})

function baue() {
  render(<Kategorien client={CLIENT} />)
}

/** Rendert und wartet, bis der erste Ladevorgang durch ist. */
async function baueMitListe(liste: Kategorie[]) {
  vi.mocked(ladeKategorien).mockResolvedValue(liste)
  baue()
  await screen.findByRole('table')
}

describe('Kategorien — Leerzustand', () => {
  it('zeigt den Satz und den Knopf zum Anlegen, statt einer leeren Flaeche', async () => {
    baue()

    expect(await screen.findByText('Kategorien gruppieren die Kacheln an der Kasse.')).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Noch keine Kategorie angelegt' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Kategorie anlegen' })).toBeDefined()
    // Keine Tabelle mit null Zeilen daneben — der Leerzustand ersetzt sie.
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('Kategorien — Liste', () => {
  it('zeigt jede Kategorie mit ihren Werten und keinen Leerzustand', async () => {
    await baueMitListe([BIER, WEIN])

    expect(screen.getByText('Bier')).toBeDefined()
    expect(screen.getByText('Wein')).toBeDefined()
    expect(screen.getByText('10')).toBeDefined()
    expect(screen.getByText('20')).toBeDefined()
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })
})

describe('Kategorien — Ladefehler', () => {
  it('zeigt den Satz des AppError und KEINE leere Tabelle', async () => {
    // Der Fehler traegt einen SK-Code, weil nur solche Saetze zuAppError
    // unveraendert durchlaufen — useAsync klassifiziert jeden Fehler ein
    // zweites Mal. Fuer einen AppError ohne SK-Code ersetzt es den Satz durch
    // den Ersatztext seiner Klasse; das ist ein gemessener Mangel in
    // src/lib/errors.ts, nicht in dieser Seite (siehe Bericht zu Aufgabe 14).
    // Mit SK-Code prueft dieser Fall genau das, was zugesichert ist: Die Seite
    // zeigt fehler.message und keinen eigenen Wortlaut.
    vi.mocked(ladeKategorien).mockRejectedValue(
      new AppError('Die Kategorien konnten nicht gelesen werden.', {
        klasse: 'dauerhaft',
        code: 'SK900',
      }),
    )
    baue()

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Die Kategorien konnten nicht gelesen werden\./)
    // Die drei Zusicherungen, die eine Stoerung von "noch nichts angelegt"
    // unterscheiden. Ohne sie saehen beide Zustaende gleich aus.
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('Kategorien — Loeschen', () => {
  it('fragt mit dem Namen zurueck, bevor irgendetwas geloescht wird', async () => {
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))

    expect(await screen.findByText('Kategorie „Bier" wirklich löschen?')).toBeDefined()
    expect(loescheKategorie).not.toHaveBeenCalled()
  })

  it('loescht bei Abbruch nichts', async () => {
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Kategorie „Bier" wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))

    await waitFor(() =>
      expect(screen.queryByText('Kategorie „Bier" wirklich löschen?')).toBeNull(),
    )
    expect(loescheKategorie).not.toHaveBeenCalled()
    expect(screen.getByText('Bier')).toBeDefined()
  })

  // Ohne diesen Fall waere "Abbruch loescht nichts" auch dann gruen, wenn die
  // Maske ueberhaupt nie loeschen wuerde.
  it('loescht nach Bestaetigung und laedt die Liste neu', async () => {
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Kategorie „Bier" wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    await waitFor(() => expect(loescheKategorie).toHaveBeenCalledWith(CLIENT, 'k-bier'))
    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))
  })

  it('zeigt den Satz des Datenmoduls unveraendert, wenn das Loeschen scheitert', async () => {
    vi.mocked(loescheKategorie).mockRejectedValue(
      new AppError('Zu dieser Kategorie gehören noch Artikel. Ordnen Sie sie zuerst um.', {
        klasse: 'dauerhaft',
        code: '23503',
      }),
    )
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Kategorie „Bier" wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(
      /Zu dieser Kategorie gehören noch Artikel\. Ordnen Sie sie zuerst um\./,
    )
    // Die Zeile bleibt stehen — geloescht wurde ja nichts.
    expect(screen.getByText('Bier')).toBeDefined()
  })
})

describe('Kategorien — Anlegen und Aendern', () => {
  it('schickt beim Anlegen die Werte OHNE Kennung', async () => {
    // Ruling R5: Die Kennung vergibt die Datenbank. Schickt die Maske eine
    // mit, antwortet Postgres mit 42501 — auch fuer eine Verwalterin.
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Kategorie anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereKategorie).toHaveBeenCalled())
    const werte = vi.mocked(speichereKategorie).mock.calls[0]?.[1]
    expect(werte).not.toHaveProperty('id')
    expect(werte).toEqual({ bezeichnung: 'Limonade', sortierung: 0, aktiv: true })
    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))
  })

  it('schickt beim Aendern die Kennung im Filter mit', async () => {
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier bearbeiten' }))
    fireEvent.change(await screen.findByLabelText('Bezeichnung'), {
      target: { value: 'Bier vom Fass' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereKategorie).toHaveBeenCalledWith(CLIENT, {
        id: 'k-bier',
        bezeichnung: 'Bier vom Fass',
        sortierung: 10,
        aktiv: true,
      }),
    )
  })

  it('laesst ein leeres Pflichtfeld nicht abschicken', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Kategorie anlegen' }))

    const speichern = screen.getByRole('button', { name: 'Speichern' })
    expect(speichern.hasAttribute('disabled')).toBe(true)

    // Leerzeichen sind kein Name.
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: '   ' } })
    expect(speichern.hasAttribute('disabled')).toBe(true)

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    expect(speichern.hasAttribute('disabled')).toBe(false)
  })

  it('zeigt den Satz des Datenmoduls und laesst die Eingabe stehen, wenn das Speichern scheitert', async () => {
    vi.mocked(speichereKategorie).mockRejectedValue(
      new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Kategorie anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Bier' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Diesen Namen gibt es schon\./)
    // Das Formular bleibt offen und behaelt die Eingabe — sonst muesste alles
    // noch einmal getippt werden.
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Bier')
  })
})
