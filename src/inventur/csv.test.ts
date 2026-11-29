import { describe, expect, it } from 'vitest'
import { inventurBerichtCsv, inventurVergleichCsv } from './csv'
import type { InventurBericht, InventurVergleich, InventurVergleichZeile } from './typen'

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

const GEZAEHLT: InventurVergleichZeile = {
  artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier',
  gezaehltA: true, gezaehltB: true,
  anfang: 30, eingekauft: 24, verkauft: 20, bruch: 1, nachgezaehlt: -1, zwischeninventuren: 2,
  sollB: 34, istB: 31, fehltB: -3, zeitversatz: 0, ungeklaert: -2, verbrauch: 23,
  verkauftCent: 5000, eingekauftCent: 1800, ekCent: 75, vkCent: 250,
  bruchEkCent: 75, bruchVkCent: 250, ungeklaertEkCent: -150, ungeklaertVkCent: -500, verbrauchVkCent: 5750,
}

const NICHT_IN_B: InventurVergleichZeile = {
  ...GEZAEHLT, artikelId: 'a2', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei',
  gezaehltA: false, gezaehltB: false,
  istB: null, fehltB: null, zeitversatz: null, ungeklaert: null, verbrauch: null,
  ekCent: null, vkCent: null, bruchEkCent: null, bruchVkCent: null,
  ungeklaertEkCent: null, ungeklaertVkCent: null, verbrauchVkCent: null,
}

const VERGLEICH: InventurVergleich = {
  bis: { id: 'b', gezaehltAm: '2026-11-28T14:13:00+00:00', person: 'Brian' },
  von: { id: 'a', gezaehltAm: '2026-11-21T17:10:00+00:00', person: 'Anna' },
  spanne: 'woche', spanneVerfehlt: false, dauerMinuten: 9903,
  zeilen: [GEZAEHLT, NICHT_IN_B],
  summen: {
    anzahlNichtGezaehlt: 1, anzahlNichtBewertet: 1, anzahlZeitversatz: 0, verkauftCent: 10000, eingekauftCent: 3600, verbrauchVkCent: 5750, abstandCent: 750,
    bruchEkCent: 75, bruchVkCent: 250, ungeklaertEkCent: -150, ungeklaertVkCent: -500, unvollstaendig: true,
  },
  kasse: null,
  hinweise: null,
}

describe('inventurVergleichCsv', () => {
  it('schreibt alle Spalten der Rechnung mit den Worten der Seite, Mengen mit Vorzeichen und Euro als Dezimalzahl', () => {
    const z = inventurVergleichCsv(VERGLEICH).slice(BOM.length).split('\r\n').filter((x) => x !== '')
    // Kopf = Bildschirmwort (F-65, Ergaenzung 3.0): dieselben Beschriftungen wie in Vergleichstabelle.tsx.
    expect(z[0]).toBe([
      'Getränk', 'Größe', 'Gruppe', 'Anfang', 'Anfang gezählt', 'Eingekauft', 'Verkauft', 'Bruch', 'Nachgezählt',
      'Zwischeninventuren', 'Erwartet', 'Gezählt', 'Fehlt', 'Zeitversatz', 'Ungeklärt', 'Verbrauch', 'Verkauft in Euro',
      'Eingekauft in Euro', 'Einkaufspreis je Flasche', 'Normaler Preis je Flasche', 'Bruch zum Einkaufspreis',
      'Bruch zum normalen Preis', 'Ungeklärt zum Einkaufspreis', 'Ungeklärt zum normalen Preis',
      'Verbrauch zum normalen Preis',
    ].join(';'))
    expect(z[1]).toBe('Pils;0,5 l;Bier;30;ja;24;20;1;-1;2;34;31;-3;0;-2;23;50,00;18,00;0,75;2,50;0,75;2,50;-1,50;-5,00;57,50')
  })

  it('laesst nicht gezaehlte und unbekannte Werte leer, nie 0', () => {
    const z = inventurVergleichCsv(VERGLEICH).slice(BOM.length).split('\r\n')
    expect(z[2]).toBe('Wasser;;Alkoholfrei;30;nein;24;20;1;-1;2;34;;;;;;50,00;18,00;;;;;;;')
  })
})
