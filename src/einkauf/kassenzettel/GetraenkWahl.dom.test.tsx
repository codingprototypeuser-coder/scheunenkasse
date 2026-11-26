import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach } from 'vitest'
import { GetraenkWahl } from './GetraenkWahl'
import type { ZettelGetraenk } from './typen'

afterEach(cleanup)

const g = (id: string, bezeichnung: string, aktiv = true): ZettelGetraenk => ({
  id,
  bezeichnung,
  groesse: '0,5 l',
  gebindeGroesse: 20,
  aktiv,
})
const GETRAENKE = [g('g1', 'Mio Mate Banane'), g('g2', 'Club-Mate'), g('g3', 'Pils'), g('g4', 'Mate', false)]

function zeige(zetteltext = 'MIO MATE BANANE', getraenke: readonly ZettelGetraenk[] = GETRAENKE) {
  const onWaehlen = vi.fn()
  const onNeu = vi.fn()
  const onAbbrechen = vi.fn()
  const props = { zetteltext, getraenke, onWaehlen, onNeu, onAbbrechen }
  const ergebnis = render(<GetraenkWahl offen {...props} />)
  return { ...ergebnis, props, onWaehlen, onNeu, onAbbrechen }
}

/** Die Knopfnamen einer Region, in Reihenfolge der Seite. */
const knoepfe = (region: string) =>
  within(screen.getByRole('region', { name: region }))
    .getAllByRole('button')
    .map((k) => k.textContent)

const suche = () => screen.getByRole('searchbox', { name: 'Suchen' }) as HTMLInputElement

describe('GetraenkWahl', () => {
  it('zeigt den gelesenen Text', () => {
    zeige()
    expect(screen.getByText('Gelesen: MIO MATE BANANE')).toBeTruthy()
  })

  it('listet Vorschlaege nach Aehnlichkeit', () => {
    zeige()
    expect(knoepfe('Vorschläge')).toEqual(['Mio Mate Banane 0,5 l', 'Club-Mate 0,5 l'])
  })

  it('listet alle aktiven Getraenke alphabetisch, ohne das inaktive', () => {
    zeige()
    expect(knoepfe('Alle Getränke')).toEqual(['Club-Mate 0,5 l', 'Mio Mate Banane 0,5 l', 'Pils 0,5 l'])
  })

  it('filtert bei einer Suche und blendet die Vorschlaege aus', () => {
    zeige()
    fireEvent.change(suche(), { target: { value: 'club' } })
    expect(knoepfe('Alle Getränke')).toEqual(['Club-Mate 0,5 l'])
    expect(screen.queryByRole('region', { name: 'Vorschläge' })).toBeNull()
  })

  it('sagt bei einer Suche ohne Treffer einen Satz und laesst Neu anlegen stehen', () => {
    zeige()
    fireEvent.change(suche(), { target: { value: 'xyz' } })
    expect(screen.getByText('Kein aktives Getränk passt zu „xyz“. Mit „Neu anlegen“ lässt es sich anlegen.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Neu anlegen' })).toBeTruthy()
  })

  it('sagt ohne jedes aktive Getraenk einen eigenen Satz', () => {
    zeige('PILS', [g('g4', 'Mate', false)])
    expect(screen.getByText('Es gibt noch kein aktives Getränk. Mit „Neu anlegen“ lässt es sich anlegen.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Neu anlegen' })).toBeTruthy()
  })

  it('meldet Wahl, Neu und Abbrechen', () => {
    const { onWaehlen, onNeu, onAbbrechen } = zeige()
    fireEvent.click(within(screen.getByRole('region', { name: 'Alle Getränke' })).getByRole('button', { name: 'Pils 0,5 l' }))
    expect(onWaehlen).toHaveBeenCalledWith('g3')
    fireEvent.click(screen.getByRole('button', { name: 'Neu anlegen' }))
    expect(onNeu).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(onAbbrechen).toHaveBeenCalledTimes(1)
  })

  it('beginnt jede Oeffnung mit leerer Suche und den Vorschlaegen der neuen Zeile', () => {
    const { rerender, props } = zeige()
    fireEvent.change(suche(), { target: { value: 'club' } })
    rerender(<GetraenkWahl offen={false} {...props} />)
    rerender(<GetraenkWahl offen {...props} zetteltext="PILS" />)
    expect(suche().value).toBe('')
    expect(knoepfe('Vorschläge')).toEqual(['Pils 0,5 l'])
  })
})
