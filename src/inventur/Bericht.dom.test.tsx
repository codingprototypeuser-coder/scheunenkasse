import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Berichtstabelle } from './Berichtstabelle'
import { Differenzanzeige } from './Differenzanzeige'
import type { InventurBericht } from './typen'
import { telefonrollen } from '../test/zeilenschalter'

const BERICHT: InventurBericht = {
  id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: null,
  anzahlGezaehlt: 2, anzahlNichtGezaehlt: 1, anzahlAbweichungen: 1,
  bewerteteDifferenzCent: -225, bewertungUnvollstaendig: true,
  positionen: [
    { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
      sollMenge: 48, istMenge: 48, differenz: 0, einkaufspreisCent: 80, differenzCent: 0 },
    { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
      sollMenge: 30, istMenge: 27, differenz: -3, einkaufspreisCent: null, differenzCent: null },
    { artikelId: 'a3', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei', gezaehlt: false,
      sollMenge: null, istMenge: null, differenz: null, einkaufspreisCent: null, differenzCent: null },
  ],
}

describe('Berichtstabelle', () => {
  it('zeigt eine nicht gezaehlte Zeile als „nicht gezählt" — nicht als 0 und nicht als Luecke (F-65)', () => {
    render(<Berichtstabelle positionen={BERICHT.positionen} />)
    const wasser = screen.getByRole('row', { name: /Wasser/ })
    expect(within(wasser).getByText('nicht gezählt')).toBeDefined()
    expect(within(wasser).queryByText('0')).toBeNull()
  })

  it('zeigt Erwartet, Gezaehlt und Unterschied einer gezaehlten Zeile und „unbekannt" fuer einen fehlenden Preis (R6)', () => {
    render(<Berichtstabelle positionen={BERICHT.positionen} />)
    const radler = screen.getByRole('row', { name: /Radler/ })
    const zellen = within(radler).getAllByRole('cell').map((c) => c.textContent)
    expect(zellen).toEqual(['Radler 0,5 l', 'Bier', '30 Stück', '27 Stück', '-3 Stück', 'unbekannt', 'unbekannt'])
  })

  it('stellt am Bildschirm Abweichungen nach vorn und nicht Gezaehltes nach hinten, auf dem Blatt nicht (Spez 3.100)', () => {
    const [pils, radler, wasser] = BERICHT.positionen
    const positionen = [wasser!, pils!, radler!]
    const namen = () => screen.getAllByRole('row').slice(1).map((z) => z.getAttribute('aria-label'))
    const { unmount } = render(<Berichtstabelle positionen={positionen} />)
    expect(namen()).toEqual(['Radler 0,5 l', 'Pils 0,5 l', 'Wasser'])
    unmount()
    render(<Berichtstabelle positionen={positionen} druck />)
    expect(namen()).toEqual(['Wasser', 'Pils 0,5 l', 'Radler 0,5 l'])
  })

  it('zeigt am Telefon je Getränk den Unterschied oben und alles Übrige darunter (Spez 3.100)', () => {
    render(<Berichtstabelle positionen={BERICHT.positionen} />)
    expect(screen.getByRole('table').classList.contains('berichtsliste')).toBe(true)
    const radler = screen.getByRole('row', { name: /Radler/ })
    expect(telefonrollen(radler)).toEqual([
      'Getränk', 'Gruppe unter', 'Erwartet unter benannt', 'Gezählt unter benannt', 'Unterschied wert',
      'Einkaufspreis je Flasche unter benannt', 'Unterschied in Euro unter benannt',
    ])
    expect(radler.querySelector<HTMLElement>('.wert')?.dataset.kurz).toBe('Unterschied')
    expect(telefonrollen(screen.getByRole('row', { name: /Wasser/ }))).toEqual(['Getränk', 'Gruppe unter', 'Zählung wert'])
  })

  it('nennt die Spalten in einfachen Woertern', () => {
    render(<Berichtstabelle positionen={BERICHT.positionen} />)
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Getränk', 'Gruppe', 'Erwartet', 'Gezählt', 'Unterschied', 'Einkaufspreis je Flasche', 'Unterschied in Euro',
    ])
  })

  it('markiert eine Abweichung drucksicher mit Fettung und linkem Rand, nie nur mit Farbe', () => {
    render(<Berichtstabelle positionen={BERICHT.positionen} druck />)
    const abweichung = screen.getByRole('row', { name: /Radler/ }).className
    expect(abweichung).toContain('font-semibold')
    expect(abweichung).toContain('border-l-4')
    const normal = screen.getByRole('row', { name: /Pils/ }).className
    expect(normal).not.toContain('font-semibold')
    expect(normal).not.toContain('border-l-4')
  })

  it('beschriftet die nicht gezaehlte Zelle mit „Zählung", nicht mit „Erwartet"', () => {
    render(<Berichtstabelle positionen={BERICHT.positionen} />)
    const wasser = screen.getByRole('row', { name: /Wasser/ })
    expect(within(wasser).getByText('nicht gezählt').getAttribute('data-label')).toBe('Zählung')
  })

  it('nutzt auf dem Bildschirm die Kartenliste, im Druck nicht', () => {
    const { unmount } = render(<Berichtstabelle positionen={BERICHT.positionen} />)
    expect(screen.getByRole('table').className).toContain('kartenliste')
    unmount()
    render(<Berichtstabelle positionen={BERICHT.positionen} druck />)
    expect(screen.getByRole('table').className).not.toContain('kartenliste')
  })
})

describe('Differenzanzeige', () => {
  it('nennt Zaehlstand, Abweichungen, bewertete Differenz und den Satz zur unvollstaendigen Bewertung (R6)', () => {
    render(<Differenzanzeige bericht={BERICHT} />)
    expect(screen.getByText('2 von 3 Getränken gezählt · 1 Abweichung · 1 nicht gezählt')).toBeDefined()
    // formatCent rendert ueber Intl: Bindestrich-Minus und ein GESCHUETZTES
    // Leerzeichen vor dem Euro — deshalb \s und kein Literal (money.ts).
    expect(screen.getByText(/Unterschied in Euro:/).textContent).toMatch(/-2,25\s€/)
    expect(
      screen.getByText('Die Bewertung ist unvollständig: Mindestens ein abweichendes Getränk hat keinen Einkaufspreis.'),
    ).toBeDefined()
  })

  it('schweigt ueber die Vollstaendigkeit, wenn alle Preise bekannt sind', () => {
    render(<Differenzanzeige bericht={{ ...BERICHT, bewertungUnvollstaendig: false }} />)
    expect(screen.queryByText(/unvollständig/)).toBeNull()
  })
})
