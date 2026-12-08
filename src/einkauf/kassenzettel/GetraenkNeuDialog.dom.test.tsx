import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { GetraenkNeuDialog } from './GetraenkNeuDialog'
import { AppError } from '../../lib/errors'
import type { GetraenkNeuEingabe, ZettelGetraenk, ZettelKategorie } from './typen'

afterEach(cleanup)

const K1: ZettelKategorie = { id: 'k1', bezeichnung: 'Mate', aktiv: true }
const K2: ZettelKategorie = { id: 'k2', bezeichnung: 'Altlast', aktiv: false }
const KATEGORIEN: ZettelKategorie[] = [K1, K2]
const GETRAENKE: ZettelGetraenk[] = [
  { id: 'g3', bezeichnung: 'Pils', groesse: '0,5 l', gebindeGroesse: 20, aktiv: true, glaeserJeFlasche: 1 },
  { id: 'g5', bezeichnung: 'Radler', groesse: '0,5 l', gebindeGroesse: 20, aktiv: false, glaeserJeFlasche: 1 },
]
const NEU: ZettelGetraenk = { id: 'g9', bezeichnung: 'Mate', groesse: null, gebindeGroesse: 20, aktiv: true, glaeserJeFlasche: 1 }

type Vorschlag = { bezeichnung: string; groesse: string | null; flaschenJeKasten: number | null }
const VORSCHLAG: Vorschlag = { bezeichnung: 'CLUB-M.GRANAT', groesse: '0,5 l', flaschenJeKasten: null }

interface Optionen {
  vorschlag?: Vorschlag
  alsKasten?: boolean
  kategorien?: readonly ZettelKategorie[] | null
  kategorienFehler?: string | null
  onSpeichern?: Mock<(e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>>
}

function zeige(o: Optionen = {}) {
  const onSpeichern: Mock<(e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>> = o.onSpeichern ?? vi.fn<(e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>>().mockResolvedValue(NEU)
  const onAngelegt = vi.fn()
  const onNehmen = vi.fn()
  const onAbbrechen = vi.fn()
  const mach = (offen: boolean, vorschlag: Vorschlag = o.vorschlag ?? VORSCHLAG) => (
    <GetraenkNeuDialog
      offen={offen}
      vorschlag={vorschlag}
      alsKasten={o.alsKasten ?? false}
      kategorien={o.kategorien === undefined ? KATEGORIEN : o.kategorien}
      kategorienFehler={o.kategorienFehler ?? null}
      getraenke={GETRAENKE}
      onSpeichern={onSpeichern}
      onAngelegt={onAngelegt}
      onNehmen={onNehmen}
      onAbbrechen={onAbbrechen}
    />
  )
  const ergebnis = render(mach(true))
  return { ...ergebnis, mach, onSpeichern, onAngelegt, onNehmen, onAbbrechen }
}

const name = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement
const groesse = () => screen.getByRole('textbox', { name: 'Größe' }) as HTMLInputElement
const flaschen = () => screen.getByRole('textbox', { name: 'Flaschen je Kasten oder Karton' }) as HTMLInputElement
const preis = () => screen.getByRole('textbox', { name: 'Verkaufspreis' }) as HTMLInputElement
const gruppe = () => screen.getByRole('combobox', { name: 'Gruppe' }) as HTMLSelectElement
const anlegen = () => screen.getByRole('button', { name: 'Anlegen' })

function fuelle(n: string, g: string, k: string, f: string) {
  fireEvent.change(name(), { target: { value: n } })
  fireEvent.change(groesse(), { target: { value: g } })
  fireEvent.change(gruppe(), { target: { value: k } })
  fireEvent.change(flaschen(), { target: { value: f } })
}

describe('GetraenkNeuDialog', () => {
  it('uebernimmt die Vorgaben aus dem Vorschlag', () => {
    zeige()
    expect(name().value).toBe('CLUB-M.GRANAT')
    expect(groesse().value).toBe('0,5 l')
    expect(flaschen().value).toBe('1')
  })

  it('nimmt flaschenJeKasten aus dem Vorschlag und laesst bei alsKasten sonst leer', () => {
    zeige({ vorschlag: { ...VORSCHLAG, flaschenJeKasten: 24 }, alsKasten: true })
    expect(flaschen().value).toBe('24')
    cleanup()
    zeige({ alsKasten: true })
    expect(flaschen().value).toBe('')
  })

  it('sperrt ohne Gruppe mit Grund und ruft onSpeichern nicht', () => {
    const { onSpeichern } = zeige()
    expect(anlegen().getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText('Bitte eine Gruppe wählen.')).toBeTruthy()
    fireEvent.click(anlegen())
    expect(onSpeichern).not.toHaveBeenCalled()
  })

  it('sperrt mit leerem Namen', () => {
    zeige()
    fireEvent.change(name(), { target: { value: '  ' } })
    expect(screen.getByText('Bitte einen Namen eintragen.')).toBeTruthy()
  })

  it('verlangt bei alsKasten die Flaschen je Kasten oder Karton', () => {
    zeige({ alsKasten: true })
    expect(screen.getByText('Bitte die Flaschen je Kasten oder Karton eintragen.')).toBeTruthy()
  })

  it('nennt bei unlesbarer Flaschenzahl und unlesbarem Preis den Satz des Feldes', () => {
    zeige()
    fireEvent.change(gruppe(), { target: { value: 'k1' } })
    fireEvent.change(flaschen(), { target: { value: 'x' } })
    expect(screen.getByText('Bitte eine ganze Zahl wie 12 eingeben.')).toBeTruthy()
    fireEvent.change(flaschen(), { target: { value: '12' } })
    fireEvent.change(preis(), { target: { value: 'abc' } })
    expect(screen.getByText('Bitte einen Betrag wie 3,50 eingeben.')).toBeTruthy()
  })

  it('bietet nur aktive Gruppen an', () => {
    zeige()
    const optionen = Array.from(gruppe().options).map((o) => o.textContent)
    expect(optionen).toEqual(['bitte wählen', 'Mate'])
  })

  it('zeigt waehrend die Gruppen laden den Ladesatz', () => {
    zeige({ kategorien: null })
    expect(screen.getByText('Die Gruppen werden geladen …')).toBeTruthy()
    expect(anlegen().getAttribute('aria-disabled')).toBe('true')
  })

  it('zeigt einen Ladefehler der Gruppen als Hinweis', () => {
    zeige({ kategorien: null, kategorienFehler: 'Die Gruppen ließen sich nicht laden.' })
    expect(screen.getByText('Gruppen nicht geladen')).toBeTruthy()
    expect(screen.getByText('Die Gruppen ließen sich nicht laden.')).toBeTruthy()
  })

  it('sagt, wenn es keine aktive Gruppe gibt', () => {
    zeige({ kategorien: [K2] })
    expect(screen.getByText('Es gibt keine aktive Gruppe. Unter „Gruppen“ lässt sich eine anlegen.')).toBeTruthy()
    expect(screen.getByText('Bitte eine Gruppe wählen.')).toBeTruthy()
  })

  it('nennt den Satz zum Verkaufspreis wörtlich', () => {
    zeige()
    expect(screen.getByText('Ohne Verkaufspreis steht das Getränk an der Kasse gesperrt, bis ein Preis eingetragen ist.')).toBeTruthy()
  })

  it('legt an und meldet das Ergebnis', async () => {
    const { onSpeichern, onAngelegt } = zeige()
    fuelle('Mate', '', 'k1', '20')
    fireEvent.click(anlegen())
    await waitFor(() => expect(onAngelegt).toHaveBeenCalledWith(NEU))
    expect(onSpeichern).toHaveBeenCalledWith({
      id: expect.any(String),
      bezeichnung: 'Mate',
      groesse: null,
      kategorieId: 'k1',
      gebindeGroesse: 20,
      preisCent: null,
    })
  })

  it('schickt einen eingetragenen Preis in Cent', async () => {
    const { onSpeichern } = zeige()
    fuelle('Mate', '', 'k1', '20')
    fireEvent.change(preis(), { target: { value: '1,50' } })
    fireEvent.click(anlegen())
    await waitFor(() => expect(onSpeichern).toHaveBeenCalled())
    expect(onSpeichern.mock.calls[0]?.[0]).toMatchObject({ preisCent: 150 })
  })

  it('zeigt die Ablehnung als Satz und der zweite Klick traegt dieselbe id', async () => {
    const onSpeichern = vi
      .fn<(e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>>()
      .mockRejectedValue(new AppError('Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.', { klasse: 'dauerhaft', code: '23505' }))
    zeige({ onSpeichern })
    fuelle('Mate', '', 'k1', '20')
    fireEvent.click(anlegen())
    expect(await screen.findByText('Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.')).toBeTruthy()
    expect(screen.getByText('Das Getränk wurde nicht angelegt')).toBeTruthy()
    await waitFor(() => expect(anlegen().getAttribute('aria-busy')).toBeNull())
    fireEvent.click(anlegen())
    await waitFor(() => expect(onSpeichern).toHaveBeenCalledTimes(2))
    expect(onSpeichern.mock.calls[1]?.[0].id).toBe(onSpeichern.mock.calls[0]?.[0].id)
  })

  it('erkennt ein aktives Getraenk gleichen Namens, bietet es an und sperrt Anlegen', () => {
    const { onNehmen, onSpeichern } = zeige()
    fuelle('  pils ', '0,5 L', 'k1', '20')
    expect(screen.getByText('Ein Getränk mit diesem Namen gibt es schon.')).toBeTruthy()
    expect(anlegen().getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(anlegen())
    expect(onSpeichern).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Dieses Getränk nehmen' }))
    expect(onNehmen).toHaveBeenCalledWith('g3')
  })

  it('erkennt ein inaktives Getraenk gleichen Namens ohne Knopf', () => {
    zeige()
    fuelle('Radler', '0,5 l', 'k1', '20')
    expect(
      screen.getByText('Ein Getränk mit diesem Namen gibt es schon, es ist aber nicht aktiv. Unter „Getränke“ lässt es sich wieder aktivieren.'),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Dieses Getränk nehmen' })).toBeNull()
    expect(anlegen().getAttribute('aria-disabled')).toBe('true')
  })

  it('beginnt jede Oeffnung mit neuen Werten und anderer id', async () => {
    const { rerender, mach, onSpeichern } = zeige()
    fuelle('Mate', '', 'k1', '20')
    fireEvent.click(anlegen())
    await waitFor(() => expect(onSpeichern).toHaveBeenCalledTimes(1))
    rerender(mach(false))
    rerender(mach(true, { bezeichnung: 'Fritz Cola', groesse: null, flaschenJeKasten: 24 }))
    expect(name().value).toBe('Fritz Cola')
    expect(flaschen().value).toBe('24')
    fireEvent.change(gruppe(), { target: { value: 'k1' } })
    fireEvent.click(anlegen())
    await waitFor(() => expect(onSpeichern).toHaveBeenCalledTimes(2))
    expect(onSpeichern.mock.calls[1]?.[0].id).not.toBe(onSpeichern.mock.calls[0]?.[0].id)
  })

  it('haelt Abbrechen und Escape waehrend des Speicherns zurueck', async () => {
    const onSpeichern = vi.fn<(e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>>().mockReturnValue(new Promise(() => {}))
    const { onAbbrechen } = zeige({ onSpeichern })
    fuelle('Mate', '', 'k1', '20')
    fireEvent.click(anlegen())
    await waitFor(() => expect(anlegen().getAttribute('aria-busy')).toBe('true'))
    expect((screen.getByRole('button', { name: 'Abbrechen' }) as HTMLButtonElement).disabled).toBe(true)
    const dialog = document.querySelector('dialog') as HTMLDialogElement
    const cancel = new Event('cancel', { cancelable: true })
    dialog.dispatchEvent(cancel)
    expect(cancel.defaultPrevented).toBe(true)
    expect(onAbbrechen).not.toHaveBeenCalled()
  })
})

describe('GetraenkNeuDialog: Eingabetaste (Spezifikation 3.50)', () => {
  it('Enter springt ins nächste Feld und trägt die Hinweise', () => {
    const { onSpeichern } = zeige()
    name().focus()
    expect(fireEvent.keyDown(name(), { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(groesse())
    expect(onSpeichern).not.toHaveBeenCalled()

    expect([name(), groesse(), flaschen(), preis()].map((f) => f.getAttribute('enterkeyhint'))).toEqual([
      'next', 'next', 'next', 'go',
    ])
  })

  it('Enter im letzten Feld wird nicht verhindert', () => {
    // Im <form> schickt der Browser selbst ab; die Wache in absenden()
    // entscheidet, nicht der Handler.
    zeige()
    preis().focus()
    expect(fireEvent.keyDown(preis(), { key: 'Enter' })).toBe(true)
    expect(document.activeElement).toBe(preis())
  })
})
