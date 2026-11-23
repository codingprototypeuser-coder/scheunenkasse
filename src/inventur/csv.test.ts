import { describe, expect, it } from 'vitest'
import { inventurBerichtCsv } from './csv'
import type { InventurBericht } from './typen'

const BOM = '﻿'

const BERICHT: InventurBericht = {
  id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: null,
  anzahlGezaehlt: 2, anzahlNichtGezaehlt: 1, anzahlAbweichungen: 1,
  bewerteteDifferenzCent: -225, bewertungUnvollstaendig: false,
  positionen: [
    { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
      sollMenge: 48, istMenge: 48, differenz: 0, einkaufspreisCent: 80, differenzCent: 0 },
    { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
      sollMenge: 30, istMenge: 27, differenz: -3, einkaufspreisCent: 75, differenzCent: -225 },
    { artikelId: 'a3', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei', gezaehlt: false,
      sollMenge: null, istMenge: null, differenz: null, einkaufspreisCent: null, differenzCent: null },
  ],
}

describe('inventurBerichtCsv', () => {
  it('schreibt je Getraenk Gruppe, Wurde gezaehlt, Erwartet, Gezaehlt, Unterschied (vorzeichenbehaftet), Einkaufspreis und Unterschied in Euro', () => {
    const z = inventurBerichtCsv(BERICHT).slice(BOM.length).split('\r\n').filter((x) => x !== '')
    expect(z[0]).toBe('Getränk;Größe;Gruppe;Wurde gezählt;Erwartet;Gezählt;Unterschied;Einkaufspreis je Flasche;Unterschied in Euro')
    expect(z[1]).toBe('Pils;0,5 l;Bier;ja;48;48;0;0,80;0,00')
    expect(z[2]).toBe('Radler;0,5 l;Bier;ja;30;27;-3;0,75;-2,25')
  })

  it('laesst bei einer nicht gezaehlten Zeile alle Mengen leer — nicht 0', () => {
    const z = inventurBerichtCsv(BERICHT).slice(BOM.length).split('\r\n')
    expect(z[3]).toBe('Wasser;;Alkoholfrei;nein;;;;;')
  })
})
