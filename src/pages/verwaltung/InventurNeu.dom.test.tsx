import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { NEU_ZU_ZAEHLEN_SATZ } from '../../inventur/Zaehlvorlage'
import { InventurNeu } from './InventurNeu'

vi.mock('../../data/inventur')
import { bucheInventur, ladeZaehlvorlage } from '../../data/inventur'

const CLIENT = {} as Kassenclient

const VORLAGE = [
  { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48, glaeserJeFlasche: 1 },
  { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 30, glaeserJeFlasche: 1 },
]

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeZaehlvorlage).mockResolvedValue(VORLAGE)
})

function baue() {
  return render(
    <MemoryRouter>
      <InventurNeu client={CLIENT} />
    </MemoryRouter>,
  )
}

describe('InventurNeu', () => {
  it('bucht nur die gefuellten Zeilen mit dem gesehenen Soll und zeigt danach den Weg zum Bericht', async () => {
    vi.mocked(bucheInventur).mockResolvedValue({ bereitsGebucht: false, positionen: 1, bewegungen: 1 })
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '46' } })
    fireEvent.change(screen.getByLabelText('Bemerkung (freiwillig)'), { target: { value: 'Sommer' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    expect(vi.mocked(bucheInventur).mock.calls[0]?.[1]).toMatchObject({
      zaehlungen: [{ artikelId: 'a1', istMenge: 46, sollErwartet: 48 }],
      bemerkung: 'Sommer',
    })
    const kennung = vi.mocked(bucheInventur).mock.calls[0]?.[1].id
    expect(kennung).toMatch(/^[0-9a-f-]{36}$/)
    expect(screen.getByRole('link', { name: 'Zum Inventurbericht' }).getAttribute('href')).toBe(`/verwaltung/inventur/${kennung}`)
    expect(screen.getByText('Inventur gebucht: 1 Position, 1 Bewegung.')).toBeDefined()
  })

  it('sperrt den Knopf mit Satz, solange eine gefuellte Zeile unlesbar ist', async () => {
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '2.5' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    expect(bucheInventur).not.toHaveBeenCalled()
    expect(screen.getByText('Bitte alle gefüllten Felder mit einer ganzen Zahl ab 0 füllen.')).toBeDefined()
  })

  it('bucht ohne eine einzige Zahl nicht und sagt es am Knopf (Spez 3.104)', async () => {
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))
    const knopf = screen.getByRole('button', { name: 'Inventur buchen' })
    await act(async () => {
      fireEvent.click(knopf)
    })

    expect(bucheInventur).not.toHaveBeenCalled()
    const satz = screen.getByText('Bitte mindestens ein Getränk zählen.')
    expect(knopf.getAttribute('aria-describedby')?.split(' ')).toContain(satz.id)
    expect(satz.compareDocumentPosition(knopf) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)

    // Mit der ersten Zahl ist der Satz hinfaellig.
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '46' } })
    expect(screen.queryByText('Bitte mindestens ein Getränk zählen.')).toBeNull()
  })

  it.each([
    ['Erfolg', 'Gebucht'],
    ['Fehler', 'Die Inventur wurde nicht gebucht'],
  ])('holt die Antwort nach dem Buchen ins Bild, direkt ueber dem Knopf: %s (Spez 3.104)', async (art, titel) => {
    if (art === 'Erfolg') {
      vi.mocked(bucheInventur).mockResolvedValue({ bereitsGebucht: false, positionen: 1, bewegungen: 1 })
    } else {
      vi.mocked(bucheInventur).mockRejectedValue(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    }
    const gerollt: Element[] = []
    const spion = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      gerollt.push(this)
    })
    try {
      baue()
      await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))
      fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '46' } })
      const knopf = screen.getByRole('button', { name: 'Inventur buchen' })
      knopf.focus()
      await act(async () => {
        fireEvent.click(knopf)
      })

      const meldung = await screen.findByText(titel)
      expect(gerollt.some((ziel) => ziel.contains(meldung))).toBe(true)
      // Hinter der Liste und vor dem Knopf; der Fokus bleibt, wo er war.
      const liste = screen.getByRole('list', { name: 'Zählung' })
      expect(liste.compareDocumentPosition(meldung) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
      const jetzt = screen.getByRole('button', { name: 'Inventur buchen' })
      expect(meldung.compareDocumentPosition(jetzt) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
      expect(document.activeElement).toBe(jetzt)
    } finally {
      spion.mockRestore()
    }
  })

  it('nach SK061: zeigt den Satz, laedt den Soll nach, leert und markiert nur die geaenderten Zeilen, behaelt die Kennung', async () => {
    const satz = 'Bei Radler 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.'
    vi.mocked(bucheInventur).mockRejectedValueOnce(new AppError(satz, { klasse: 'dauerhaft', code: 'SK061' }))
    vi.mocked(ladeZaehlvorlage)
      .mockResolvedValueOnce(VORLAGE)
      .mockResolvedValueOnce([VORLAGE[0]!, { ...VORLAGE[1]!, sollMenge: 28 }])
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    const [pils, radler] = screen.getAllByRole('textbox')
    fireEvent.change(pils!, { target: { value: '48' } })
    fireEvent.change(radler!, { target: { value: '27' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    await waitFor(() => screen.getByText(satz))
    await waitFor(() => screen.getByText('Erwartet: 28 Stück'))

    const zeileRadler = screen.getByRole('listitem', { name: 'Radler 0,5 l' })
    expect((within(zeileRadler).getByRole('textbox') as HTMLInputElement).value).toBe('')
    expect(within(zeileRadler).getByText(NEU_ZU_ZAEHLEN_SATZ)).toBeDefined()
    const zeilePils = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    expect((within(zeilePils).getByRole('textbox') as HTMLInputElement).value).toBe('48')
    expect(ladeZaehlvorlage).toHaveBeenCalledTimes(2)

    // Zweiter Versuch: dieselbe Kennung, Radler mit neuem Soll.
    vi.mocked(bucheInventur).mockResolvedValueOnce({ bereitsGebucht: false, positionen: 2, bewegungen: 0 })
    fireEvent.change(within(zeileRadler).getByRole('textbox'), { target: { value: '28' } })
    expect(within(zeileRadler).queryByText(NEU_ZU_ZAEHLEN_SATZ)).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    const [erster, zweiter] = vi.mocked(bucheInventur).mock.calls
    expect(zweiter?.[1].id).toBe(erster?.[1].id)
    expect(zweiter?.[1].zaehlungen).toEqual([
      { artikelId: 'a1', istMenge: 48, sollErwartet: 48 },
      { artikelId: 'a2', istMenge: 28, sollErwartet: 28 },
    ])
  })

  it('nach einem zweiten SK061 bleibt die Marke einer weiterhin leeren Zeile aus dem ersten Veto stehen', async () => {
    const satzRadler = 'Bei Radler 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.'
    const satzPils = 'Bei Pils 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.'
    vi.mocked(bucheInventur)
      .mockRejectedValueOnce(new AppError(satzRadler, { klasse: 'dauerhaft', code: 'SK061' }))
      .mockRejectedValueOnce(new AppError(satzPils, { klasse: 'dauerhaft', code: 'SK061' }))
    vi.mocked(ladeZaehlvorlage)
      .mockResolvedValueOnce(VORLAGE)
      .mockResolvedValueOnce([VORLAGE[0]!, { ...VORLAGE[1]!, sollMenge: 28 }])
      .mockResolvedValueOnce([{ ...VORLAGE[0]!, sollMenge: 50 }, { ...VORLAGE[1]!, sollMenge: 28 }])
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    // Erstes Veto: Radler weicht ab, wird geleert und markiert; Pils bleibt stehen.
    const [pils] = screen.getAllByRole('textbox')
    fireEvent.change(pils!, { target: { value: '48' } })
    fireEvent.change(screen.getAllByRole('textbox')[1]!, { target: { value: '27' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    await waitFor(() => screen.getByText(satzRadler))
    const zeileRadler = screen.getByRole('listitem', { name: 'Radler 0,5 l' })
    await waitFor(() => within(zeileRadler).getByText(NEU_ZU_ZAEHLEN_SATZ))
    expect((within(zeileRadler).getByRole('textbox') as HTMLInputElement).value).toBe('')

    // Zweites Veto: nur Pils ist noch gefuellt und wird diesmal abgelehnt.
    // Radler ist seit dem ersten Veto unveraendert leer — kein neuer Vergleich
    // erfasst es, die Marke aus dem ERSTEN Veto muss trotzdem stehen bleiben.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    await waitFor(() => screen.getByText(satzPils))
    await waitFor(() => screen.getByText('Erwartet: 50 Stück'))

    const zeilePils = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    expect((within(zeilePils).getByRole('textbox') as HTMLInputElement).value).toBe('')
    expect(within(zeilePils).getByText(NEU_ZU_ZAEHLEN_SATZ)).toBeDefined()
    expect((within(zeileRadler).getByRole('textbox') as HTMLInputElement).value).toBe('')
    expect(within(zeileRadler).getByText(NEU_ZU_ZAEHLEN_SATZ)).toBeDefined()
    expect(ladeZaehlvorlage).toHaveBeenCalledTimes(3)
  })

  it('zeigt jeden anderen Fehler mit dem Satz des Servers und laesst alles stehen', async () => {
    vi.mocked(bucheInventur).mockRejectedValueOnce(
      new AppError('Ein Getränk steht zweimal in der Zählung. Bitte die Liste neu laden.', { klasse: 'dauerhaft', code: 'SK062' }),
    )
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '48' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    await waitFor(() => screen.getByText('Ein Getränk steht zweimal in der Zählung. Bitte die Liste neu laden.'))
    expect((screen.getAllByRole('textbox')[0] as HTMLInputElement).value).toBe('48')
    expect(ladeZaehlvorlage).toHaveBeenCalledTimes(1)
  })

  it('vergibt bei SK164 eine neue Kennung und lässt die Eingaben stehen', async () => {
    const satz = 'Dieser Eintrag wurde gelöscht und kann nicht erneut gebucht werden. Bitte neu speichern.'
    vi.mocked(bucheInventur)
      .mockRejectedValueOnce(new AppError(satz, { klasse: 'dauerhaft', code: 'SK164' }))
      .mockResolvedValueOnce({ bereitsGebucht: false, positionen: 1, bewegungen: 0 })
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '48' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    await waitFor(() => screen.getByText(satz))
    expect((screen.getAllByRole('textbox')[0] as HTMLInputElement).value).toBe('48')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    const [erster, zweiter] = vi.mocked(bucheInventur).mock.calls
    expect(zweiter?.[1].id).not.toBe(erster?.[1].id)
    expect(zweiter?.[1].zaehlungen).toEqual(erster?.[1].zaehlungen)
  })

  it('meldet „bereits gebucht" als Erfolg', async () => {
    vi.mocked(bucheInventur).mockResolvedValue({ bereitsGebucht: true, positionen: 1, bewegungen: 0 })
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '48' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    expect(screen.getByText('Diese Inventur war bereits gebucht.')).toBeDefined()
  })

  it('zeigt den SK061-Satz weiter, wenn das Nachladen der Vorlage scheitert', async () => {
    const satz = 'Bei Radler 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.'
    vi.mocked(bucheInventur).mockRejectedValueOnce(new AppError(satz, { klasse: 'dauerhaft', code: 'SK061' }))
    vi.mocked(ladeZaehlvorlage)
      .mockResolvedValueOnce(VORLAGE)
      .mockRejectedValueOnce(new AppError('Netzwerkfehler. Bitte erneut versuchen.', { klasse: 'netz' }))
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '48' } })
    fireEvent.change(screen.getAllByRole('textbox')[1]!, { target: { value: '27' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    await waitFor(() => screen.getByText(satz))
    expect(screen.getByText('Die Inventur wurde nicht gebucht')).toBeDefined()
    expect(screen.getByText('Die Zählvorlage konnte nicht geladen werden')).toBeDefined()
    expect(screen.getByText('Netzwerkfehler. Bitte erneut versuchen.')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeDefined()
  })

  it('raeumt Erfolgskasten und alten Fehler ab, wenn eine unlesbare Eingabe das Buchen sperrt', async () => {
    vi.mocked(bucheInventur).mockResolvedValueOnce({ bereitsGebucht: false, positionen: 1, bewegungen: 1 })
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '46' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    expect(screen.getByText('Gebucht')).toBeDefined()

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: 'abc' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    expect(screen.getByText('Bitte alle gefüllten Felder mit einer ganzen Zahl ab 0 füllen.')).toBeDefined()
    expect(screen.queryByText('Gebucht')).toBeNull()
  })

  it('bietet vor dem Buchen die Spanne des Vergleichs an, vorausgewaehlt eine Woche', async () => {
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    const gruppe = screen.getByRole('group', { name: 'Danach vergleichen mit' })
    const radios = within(gruppe).getAllByRole('radio') as HTMLInputElement[]
    expect(radios.map((r) => r.labels?.[0]?.textContent)).toEqual([
      'einer Woche vorher', 'einem Monat vorher', 'einem Jahr vorher',
    ])
    expect(radios.map((r) => r.checked)).toEqual([true, false, false])
    // Die Wahl steht ueber dem Buchen-Knopf.
    const knopf = screen.getByRole('button', { name: 'Inventur buchen' })
    expect(gruppe.compareDocumentPosition(knopf) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.each([
    ['einer Woche vorher', 'woche'],
    ['einem Monat vorher', 'monat'],
    ['einem Jahr vorher', 'jahr'],
  ])('nennt nach dem Buchen mit „%s“ neben dem Bericht den Weg zum Vergleich', async (wahl, spanne) => {
    vi.mocked(bucheInventur).mockResolvedValue({ bereitsGebucht: false, positionen: 1, bewegungen: 1 })
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    fireEvent.click(screen.getByRole('radio', { name: wahl }))
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '46' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    const kennung = vi.mocked(bucheInventur).mock.calls[0]?.[1].id
    expect(screen.getByRole('link', { name: 'Zum Vergleich' }).getAttribute('href')).toBe(
      `/verwaltung/inventur/vergleich?bis=${kennung}&spanne=${spanne}`,
    )
    expect(screen.getByRole('link', { name: 'Zum Inventurbericht' }).getAttribute('href')).toBe(`/verwaltung/inventur/${kennung}`)
  })

  it('haelt die Spanne des gebuchten Vergleichs fest, auch wenn danach anders gewaehlt wird', async () => {
    vi.mocked(bucheInventur).mockResolvedValue({ bereitsGebucht: false, positionen: 1, bewegungen: 1 })
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    fireEvent.click(screen.getByRole('radio', { name: 'einem Monat vorher' }))
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '46' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    fireEvent.click(screen.getByRole('radio', { name: 'einem Jahr vorher' }))

    expect(screen.getByRole('link', { name: 'Zum Vergleich' }).getAttribute('href')).toMatch(/&spanne=monat$/)
  })
})

describe('InventurNeu: eingeschenkte Getraenke (Spezifikation 3.78)', () => {
  it('reicht glaeserJeFlasche bis an die Zeile durch: dort steht der Glas-Hinweis', async () => {
    vi.mocked(ladeZaehlvorlage).mockResolvedValue([
      ...VORLAGE,
      { artikelId: 'a3', bezeichnung: 'Goldkrone', groesse: '0,7 l', kategorieName: 'Schnaps', sollMenge: 20, glaeserJeFlasche: 16 },
    ])
    baue()
    const zeile = await waitFor(() => screen.getByRole('listitem', { name: 'Goldkrone 0,7 l' }))

    expect(within(zeile).getByText('In Gläsern zählen: Eine volle Flasche sind 16.')).toBeDefined()
    expect(within(screen.getByRole('listitem', { name: 'Pils 0,5 l' })).queryByText(/In Gläsern zählen/)).toBeNull()
  })
})
