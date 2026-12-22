import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NEU_ZU_ZAEHLEN_SATZ, Zaehlvorlage } from './Zaehlvorlage'
import type { InventurArtikel } from './typen'

const ZEILEN: InventurArtikel[] = [
  { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48, glaeserJeFlasche: 1 },
  { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 30, glaeserJeFlasche: 1 },
]

/** Die Seite haelt den Zustand; hier steht ihr kleinster Ersatz. */
function Harness({
  neuZuZaehlen = new Set<string>(),
  gesperrt = false,
  zeilen = ZEILEN,
}: {
  neuZuZaehlen?: Set<string>
  gesperrt?: boolean
  zeilen?: InventurArtikel[]
}) {
  const [eingaben, setEingaben] = useState<Record<string, string>>({})
  return (
    <Zaehlvorlage
      zeilen={zeilen}
      eingaben={eingaben}
      onEingabe={(id, text) => setEingaben((e) => ({ ...e, [id]: text }))}
      onStimmt={(id) => setEingaben((e) => ({ ...e, [id]: String(zeilen.find((z) => z.artikelId === id)?.sollMenge) }))}
      gesperrt={gesperrt}
      neuZuZaehlen={neuZuZaehlen}
      sperrgrundId="sperrgrund"
    />
  )
}

describe('Zaehlvorlage', () => {
  it('erklaert das Zaehlfeld einmal ueber der Liste und verbindet es mit jedem Feld', () => {
    render(<Harness />)
    const erklaerung = screen.getAllByText('Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77.')
    expect(erklaerung).toHaveLength(1)
    for (const feld of screen.getAllByRole('textbox')) {
      expect(feld.getAttribute('aria-describedby') ?? '').toContain(erklaerung[0]!.id)
    }
    expect(screen.getByLabelText('Gezählt (Stück) Pils 0,5 l')).toBeDefined()
  })

  it('startet LEER — kein Feld sieht nach gezaehlt aus (R1)', () => {
    render(<Harness />)
    const felder = screen.getAllByRole('textbox')
    expect(felder).toHaveLength(2)
    expect(felder.map((f) => (f as HTMLInputElement).value)).toEqual(['', ''])
    expect(screen.getByRole('status').textContent).toBe('0 von 2 gezählt · keine Abweichung')
  })

  it('zeigt das Erwartete je Zeile und traegt ihn mit „Stimmt" ein (R1/R4)', () => {
    render(<Harness />)
    const zeile = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    expect(within(zeile).getByText('Erwartet: 48 Stück')).toBeDefined()

    fireEvent.click(within(zeile).getByRole('button', { name: 'Pils 0,5 l: Stimmt' }))

    expect((within(zeile).getByRole('textbox') as HTMLInputElement).value).toBe('48')
    expect(screen.getByRole('status').textContent).toBe('1 von 2 gezählt · keine Abweichung')
  })

  it('erklaert den Haken ueber der Liste (Spez 3.104)', () => {
    render(<Harness />)
    const satz = screen.getByText('Stimmt die erwartete Zahl, genügt ein Tipp auf den Haken.')
    const liste = screen.getByRole('list', { name: 'Zählung' })
    expect(satz.compareDocumentPosition(liste) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
  })

  it('klebt den Stand deckend ueber die Liste und haelt die Felder davon frei (3.98)', () => {
    render(<Harness />)
    const stand = screen.getByRole('status')
    const liste = screen.getByRole('list', { name: 'Zählung' })
    expect(stand.classList.contains('klebestand')).toBe(true)
    expect(stand.compareDocumentPosition(liste) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
  })

  // jsdom rechnet kein Layout; gemessen ist in Chromium bei 320 bis 390 px und
  // 100 bis 200 % Schrift.
  it('haelt Feld und Haken zusammen und laesst sie bei grosser Schrift unter den Namen rutschen (3.103)', () => {
    render(<Harness />)
    const zeile = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    const eingabe = within(zeile).getByRole('button', { name: 'Pils 0,5 l: Stimmt' }).parentElement!
    const reihe = eingabe.parentElement!
    expect(reihe.classList.contains('flex-wrap')).toBe(true)
    expect(reihe.children).toHaveLength(2)
    // Rechts, auch in der eigenen Zeile: Der Daumen trifft immer dieselbe Stelle.
    expect([...eingabe.classList]).toEqual(expect.arrayContaining(['ml-auto', 'shrink-0']))
    const name = reihe.firstElementChild as HTMLElement
    // Unter 6rem wird der Name nicht gequetscht, dann bricht die Reihe um.
    expect([...name.classList]).toEqual(expect.arrayContaining(['flex-1', 'basis-24', 'min-w-0']))
    const [feld, haken] = [...eingabe.children] as HTMLElement[]
    expect(within(name!).getByText('Erwartet: 48 Stück')).toBeDefined()
    expect(within(name!).getByText('Bier')).toBeDefined()
    expect(within(feld!).getByRole('textbox')).toBeDefined()
    expect(haken!.getAttribute('aria-label')).toBe('Pils 0,5 l: Stimmt')
  })

  it('zaehlt eine getippte Abweichung und markiert eine unlesbare Eingabe', () => {
    render(<Harness />)
    const [pils, radler] = screen.getAllByRole('textbox')

    fireEvent.change(pils!, { target: { value: '46' } })
    expect(screen.getByRole('status').textContent).toBe('1 von 2 gezählt · 1 Abweichung')
    expect(pils!.getAttribute('aria-invalid')).toBe('false')

    fireEvent.change(radler!, { target: { value: '2.5' } })
    expect(radler!.getAttribute('aria-invalid')).toBe('true')
    expect(radler!.getAttribute('aria-describedby')?.split(' ')).toContain('sperrgrund')
  })

  it('markiert eine Zeile, deren Bestand sich geaendert hat, mit dem Satz (R2)', () => {
    render(<Harness neuZuZaehlen={new Set(['a2'])} />)
    const radler = screen.getByRole('listitem', { name: 'Radler 0,5 l' })
    expect(within(radler).getByText(NEU_ZU_ZAEHLEN_SATZ)).toBeDefined()
    const pils = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    expect(within(pils).queryByText(NEU_ZU_ZAEHLEN_SATZ)).toBeNull()
  })

  it('sperrt Felder und Knoepfe waehrend des Buchens', () => {
    render(<Harness gesperrt />)
    expect(screen.getAllByRole('textbox').every((f) => (f as HTMLInputElement).disabled)).toBe(true)
    expect(screen.getAllByRole('button', { name: /: Stimmt$/ }).every((k) => (k as HTMLButtonElement).disabled)).toBe(true)
  })

  it('sperrt „Stimmt" bei negativem Soll, laesst es bei positivem Soll aktiv (M6)', () => {
    const zeilen: InventurArtikel[] = [
      { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: -3, glaeserJeFlasche: 1 },
      { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 4, glaeserJeFlasche: 1 },
    ]
    render(<Harness zeilen={zeilen} />)

    const pils = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    const radler = screen.getByRole('listitem', { name: 'Radler 0,5 l' })
    expect((within(pils).getByRole('button', { name: 'Pils 0,5 l: Stimmt' }) as HTMLButtonElement).disabled).toBe(true)
    expect((within(radler).getByRole('button', { name: 'Radler 0,5 l: Stimmt' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('Zaehlvorlage: Eingabetaste (Spezifikation 3.50)', () => {
  it('Enter springt ins nächste Feld', () => {
    render(<Harness />)
    const [pils, radler] = screen.getAllByRole('textbox')

    pils!.focus()
    expect(fireEvent.keyDown(pils!, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(radler)
    expect([pils, radler].map((f) => f!.getAttribute('enterkeyhint'))).toEqual(['next', 'done'])
  })

  it('Enter im letzten Feld speichert nicht', () => {
    // Kein <form>: Am letzten Feld geht nur die Tastatur zu. Die Maske
    // bucht ohnehin nie selbst; hier zaehlt, dass Enter nicht verpufft,
    // sondern das Feld verlaesst, und dass nichts eingetragen wird.
    render(<Harness />)
    const [pils, radler] = screen.getAllByRole('textbox')

    radler!.focus()
    expect(fireEvent.keyDown(radler!, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).not.toBe(radler)
    expect([pils, radler].map((f) => (f as HTMLInputElement).value)).toEqual(['', ''])
  })
})

describe('Zaehlvorlage: eingeschenkte Getraenke (Spezifikation 3.78)', () => {
  const GOLDKRONE: InventurArtikel = {
    artikelId: 'a3', bezeichnung: 'Goldkrone', groesse: '0,7 l', kategorieName: 'Schnaps', sollMenge: 20, glaeserJeFlasche: 16,
  }
  const HINWEIS = 'In Gläsern zählen: Eine volle Flasche sind 16.'
  const ERKLAERUNG = 'Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77.'

  it('sagt an der Zeile, dass in Gläsern gezählt wird, und haengt den Satz an ihr Feld', () => {
    render(<Harness zeilen={[...ZEILEN, GOLDKRONE]} />)

    const zeile = screen.getByRole('listitem', { name: 'Goldkrone 0,7 l' })
    const hinweis = within(zeile).getByText(HINWEIS)
    expect(hinweis.id).not.toBe('')
    expect(screen.getAllByText(HINWEIS)).toHaveLength(1)

    // Die Beschriftung bleibt, wie sie war: Der Satz steht ausserhalb.
    const feld = screen.getByLabelText('Gezählt (Stück) Goldkrone 0,7 l')
    const erklaerung = screen.getByText(ERKLAERUNG)
    expect(feld.getAttribute('aria-describedby')?.split(' ')).toEqual([erklaerung.id, hinweis.id])
  })

  it('haengt bei einer unlesbaren Eingabe den Sperrgrund dahinter', () => {
    render(<Harness zeilen={[GOLDKRONE]} />)
    const feld = screen.getByLabelText('Gezählt (Stück) Goldkrone 0,7 l')
    fireEvent.change(feld, { target: { value: '2.5' } })

    const hinweis = screen.getByText(HINWEIS)
    const erklaerung = screen.getByText(ERKLAERUNG)
    expect(feld.getAttribute('aria-describedby')?.split(' ')).toEqual([erklaerung.id, hinweis.id, 'sperrgrund'])
  })

  it('laesst die Zeilen ganzer Flaschen ohne den Satz', () => {
    render(<Harness zeilen={[...ZEILEN, GOLDKRONE]} />)
    const erklaerung = screen.getByText(ERKLAERUNG)
    for (const name of ['Pils 0,5 l', 'Radler 0,5 l']) {
      const zeile = screen.getByRole('listitem', { name })
      expect(within(zeile).queryByText(/In Gläsern zählen/)).toBeNull()
      expect(within(zeile).getByRole('textbox').getAttribute('aria-describedby')).toBe(erklaerung.id)
    }
  })
})
