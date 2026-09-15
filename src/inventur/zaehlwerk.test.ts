import { describe, expect, it } from 'vitest'
import { artikelName, zaehlungenAus, zaehlwerk, zaehlwerkSatz } from './zaehlwerk'
import type { InventurArtikel } from './typen'

const ZEILEN: InventurArtikel[] = [
  { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48 },
  { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 30 },
  { artikelId: 'a3', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei', sollMenge: -2 },
]

describe('zaehlwerk', () => {
  it('zaehlt nur gefuellte Zeilen als gezaehlt und nur lesbare Abweichungen als Abweichung', () => {
    expect(zaehlwerk(ZEILEN, { a1: '48', a2: '27' })).toEqual({ gezaehlt: 2, gesamt: 3, abweichungen: 1, unlesbar: 0 })
  })

  it('eine leere Zeichenkette ist nicht gezaehlt — Leerraum ebenfalls nicht', () => {
    expect(zaehlwerk(ZEILEN, { a1: '', a2: '  ' })).toEqual({ gezaehlt: 0, gesamt: 3, abweichungen: 0, unlesbar: 0 })
  })

  it('eine unlesbare Eingabe zaehlt als gezaehlt und als unlesbar, nicht als Abweichung', () => {
    expect(zaehlwerk(ZEILEN, { a1: '2.5' })).toEqual({ gezaehlt: 1, gesamt: 3, abweichungen: 0, unlesbar: 1 })
  })

  it('0 bei negativem Soll ist eine Abweichung — der leere Kasten raeumt F-35 auf', () => {
    expect(zaehlwerk(ZEILEN, { a3: '0' }).abweichungen).toBe(1)
  })
})

describe('zaehlwerkSatz', () => {
  it('formuliert Singular und Plural', () => {
    expect(zaehlwerkSatz({ gezaehlt: 14, gesamt: 38, abweichungen: 3, unlesbar: 0 })).toBe('14 von 38 gezählt · 3 Abweichungen')
    expect(zaehlwerkSatz({ gezaehlt: 1, gesamt: 38, abweichungen: 1, unlesbar: 0 })).toBe('1 von 38 gezählt · 1 Abweichung')
    expect(zaehlwerkSatz({ gezaehlt: 0, gesamt: 38, abweichungen: 0, unlesbar: 0 })).toBe('0 von 38 gezählt · keine Abweichung')
  })
})

describe('zaehlungenAus', () => {
  it('uebertraegt nur gefuellte Zeilen, mit dem Soll, das die Maske gesehen hat', () => {
    expect(zaehlungenAus(ZEILEN, { a1: '48', a3: '0' })).toEqual([
      { artikelId: 'a1', istMenge: 48, sollErwartet: 48 },
      { artikelId: 'a3', istMenge: 0, sollErwartet: -2 },
    ])
  })

  it('ist null, sobald eine gefuellte Zeile unlesbar oder negativ ist', () => {
    expect(zaehlungenAus(ZEILEN, { a1: '48', a2: 'zwölf' })).toBeNull()
    expect(zaehlungenAus(ZEILEN, { a1: '-1' })).toBeNull()
  })

  it('ist eine leere Liste, wenn nichts gefuellt ist — die Datenbank sagt dann SK060', () => {
    expect(zaehlungenAus(ZEILEN, {})).toEqual([])
  })
})

describe('artikelName', () => {
  it('haengt die Groesse mit Leerzeichen an, ohne Groesse nur die Bezeichnung', () => {
    expect(artikelName({ bezeichnung: 'Pils', groesse: '0,5 l' })).toBe('Pils 0,5 l')
    expect(artikelName({ bezeichnung: 'Sekt', groesse: null })).toBe('Sekt')
  })
})
