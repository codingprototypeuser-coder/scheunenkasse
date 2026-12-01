import { describe, expect, it } from 'vitest'
import { aenderungenAus } from './festpreise'
import type { FestpreisStand } from './festpreise'

/**
 * Der Vergleich der Preisseite (Spez 3.54, Entwurf Abschnitt 7): geparste
 * Cent gegen den geladenen Stand, nie Text gegen Text.
 */
const PILS: FestpreisStand = { artikelId: 'a-pils', normalpreisCent: 250, festpreisCent: 200 }
const COLA: FestpreisStand = { artikelId: 'a-cola', normalpreisCent: 180, festpreisCent: null }
const WASSER: FestpreisStand = { artikelId: 'a-wasser', normalpreisCent: null, festpreisCent: null }

describe('aenderungenAus', () => {
  it('liest ein leeres Feld als null, und ein Feld mit Leerzeichen ist leer', () => {
    // Ohne Festpreis ist leer keine Aenderung, egal ob '' oder '  '.
    expect(aenderungenAus([COLA, WASSER], { 'a-cola': '', 'a-wasser': '   ' })).toEqual({
      aenderungen: [],
      unlesbar: [],
    })
    // Mit Festpreis heisst dasselbe Leerzeichen-Feld: zuruecknehmen.
    expect(aenderungenAus([PILS], { 'a-pils': '  ' }).aenderungen).toEqual([
      { artikelId: 'a-pils', preisCent: null, bisherCent: 200 },
    ])
  })

  it('sieht in „2“ und „2,00“ gegen 200 keine Aenderung', () => {
    expect(aenderungenAus([PILS], { 'a-pils': '2' })).toEqual({ aenderungen: [], unlesbar: [] })
    expect(aenderungenAus([PILS], { 'a-pils': '2,00' })).toEqual({ aenderungen: [], unlesbar: [] })
  })

  it('liest „0“ als 0 und nicht als null', () => {
    expect(aenderungenAus([COLA], { 'a-cola': '0' }).aenderungen).toEqual([
      { artikelId: 'a-cola', preisCent: 0, bisherCent: null },
    ])
  })

  it('nimmt einen vorhandenen Festpreis beim Leeren zurueck', () => {
    expect(aenderungenAus([PILS], { 'a-pils': '' }).aenderungen).toEqual([
      { artikelId: 'a-pils', preisCent: null, bisherCent: 200 },
    ])
  })

  it('macht aus dem Leeren ohne Festpreis nichts', () => {
    expect(aenderungenAus([COLA], { 'a-cola': '' }).aenderungen).toEqual([])
  })

  it('setzt einen Wert gleich dem normalen Preis trotzdem', () => {
    expect(aenderungenAus([COLA], { 'a-cola': '1,80' }).aenderungen).toEqual([
      { artikelId: 'a-cola', preisCent: 180, bisherCent: null },
    ])
  })

  it('setzt einen geaenderten Festpreis mit dem bisherigen daneben', () => {
    expect(aenderungenAus([PILS], { 'a-pils': '2,50' }).aenderungen).toEqual([
      { artikelId: 'a-pils', preisCent: 250, bisherCent: 200 },
    ])
  })

  it('sammelt Unlesbares in unlesbar und nicht in den Aenderungen', () => {
    expect(aenderungenAus([PILS, COLA], { 'a-pils': 'zwei', 'a-cola': '1,50' })).toEqual({
      aenderungen: [{ artikelId: 'a-cola', preisCent: 150, bisherCent: null }],
      unlesbar: ['a-pils'],
    })
  })

  it('fuehrt einen negativen Betrag als unlesbar, nicht als Aenderung', () => {
    expect(aenderungenAus([COLA], { 'a-cola': '-1' })).toEqual({ aenderungen: [], unlesbar: ['a-cola'] })
    expect(aenderungenAus([PILS], { 'a-pils': '-0,01' })).toEqual({ aenderungen: [], unlesbar: ['a-pils'] })
  })

  it('fuehrt einen Betrag ueber 9 999 999 Cent als unlesbar, die Grenze selbst geht durch', () => {
    expect(aenderungenAus([COLA], { 'a-cola': '100000' })).toEqual({ aenderungen: [], unlesbar: ['a-cola'] })
    expect(aenderungenAus([COLA], { 'a-cola': '99999,99' })).toEqual({
      aenderungen: [{ artikelId: 'a-cola', preisCent: 9_999_999, bisherCent: null }],
      unlesbar: [],
    })
  })

  it('haelt die Reihenfolge des Stands, nicht die der Eingaben', () => {
    const ergebnis = aenderungenAus([PILS, COLA, WASSER], {
      'a-wasser': '1',
      'a-cola': 'x',
      'a-pils': '3',
    })
    expect(ergebnis.aenderungen.map((a) => a.artikelId)).toEqual(['a-pils', 'a-wasser'])
    expect(ergebnis.unlesbar).toEqual(['a-cola'])
  })

  it('laesst eine Zeile ohne Eingabe unberuehrt, auch wenn sie einen Festpreis hat', () => {
    // Ein fehlender Schluessel ist kein leeres Feld: Sonst naehme die Seite
    // einen Festpreis zurueck, ohne dass jemand etwas getippt hat.
    expect(aenderungenAus([PILS, COLA], {})).toEqual({ aenderungen: [], unlesbar: [] })
  })

  it('uebergeht Eingaben zu Getraenken, die nicht im Stand stehen', () => {
    expect(aenderungenAus([COLA], { 'a-unbekannt': '3' })).toEqual({ aenderungen: [], unlesbar: [] })
  })
})
