import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import { formatiereZeitpunkt } from '../lib/datetime'
import { Bonliste } from './Bonliste'
import type { Bonposition, Bonzeile, Gegenbonhinweis } from './typen'
import { artikelZelle } from './zeilenzustand'
import { pruefeZeilenschalter, telefonrollen } from '../test/zeilenschalter'

/**
 * Geprueft wird der Baustein, nicht die Seite: Die Zeilen kommen als Prop
 * herein, jeder Storno-Tipp geht als `beiStorno(zeile)` hinaus (Aufgabe 5).
 *
 * `baue` ist der Aufbauhelfer der Datei: Vorgaben fuer alle sieben Props,
 * ueberschreibbar per `Partial<ComponentProps<typeof Bonliste>>`, die Meldung
 * als vi.fn(). Die Vorgabe ist genau EINE offene Zeile mit `nummer: 47` und
 * `darfStornieren: true` — auf ihr baut UI-Fall 3 seinen Knopfnamen auf, und
 * UI-Fall 14a trifft ihn deshalb ohne eigenen Aufbau.
 */
const POS_PILS: Bonposition = {
  artikelId: 'artikel-pils',
  menge: 3,
  einzelpreisCent: 250,
  artikelBezeichnung: 'Pils',
  artikelGroesse: '0,5 l',
}
const POS_COLA: Bonposition = {
  artikelId: 'artikel-cola',
  menge: 1,
  einzelpreisCent: 100,
  artikelBezeichnung: 'Cola',
  artikelGroesse: null,
}

function bonzeile(ueberschreibungen: Partial<Bonzeile> = {}): Bonzeile {
  return {
    id: 'bon-47',
    nummer: 47,
    jahr: 2026,
    summeCent: 850,
    kassiertAm: '2026-09-08T19:42:00.000Z',
    storniertBonId: null,
    bargeldZurueck: null,
    nachtraeglich: false,
    positionen: [POS_PILS, POS_COLA],
    ...ueberschreibungen,
  }
}

const BON_47 = bonzeile()
const BON_49 = bonzeile({ id: 'bon-49', nummer: 49 })

const GEGENBON_48: Gegenbonhinweis = { id: 'bon-48', nummer: 48, jahr: 2026, bargeldZurueck: true }

// Der eigene Verweis (storniertBonId) sticht: Diese Zeile IST ein Gegenbon,
// unabhaengig davon, was eine gegenbons-Map ueber sie sagt (zeilenzustand.ts).
const BON_GEGENBON = bonzeile({
  id: 'bon-51',
  nummer: 51,
  summeCent: -850,
  storniertBonId: 'bon-47',
  bargeldZurueck: true,
  positionen: [
    { ...POS_PILS, menge: -3 },
    { ...POS_COLA, menge: -1 },
  ],
})

function baue(ueberschreibungen: Partial<ComponentProps<typeof Bonliste>> = {}) {
  const beiStorno = vi.fn()
  const props: ComponentProps<typeof Bonliste> = {
    zeilen: [BON_47],
    gegenbons: new Map(),
    suche: null,
    laedtNach: false,
    gesperrt: false,
    darfStornieren: true,
    beiStorno,
    ...ueberschreibungen,
  }
  const ergebnis = render(<Bonliste {...props} />)
  return { ...ergebnis, beiStorno }
}

describe('Bonliste', () => {
  it('zeigt bei leerer Liste ohne Suche den Titel „Noch keine Bons" und seinen Satz', () => {
    baue({ zeilen: [] })
    expect(screen.getByText('Noch keine Bons')).toBeDefined()
    expect(
      screen.getByText('Sobald an der Kasse gebucht wird, erscheinen die Bons hier.'),
    ).toBeDefined()
  })

  it('zeigt bei leerer Liste mit Suche 47 den Titel „Kein Treffer" und die Nummer im Satz', () => {
    baue({ zeilen: [], suche: 47 })
    expect(screen.getByText('Kein Treffer')).toBeDefined()
    expect(
      screen.getByText('Zu der Bonnummer 47 gibt es keinen Bon. Bitte die Nummer prüfen.'),
    ).toBeDefined()
  })

  it('zeigt bei einem offenen Bon den Knopf „Bon zurücknehmen (Nr. 47)"', () => {
    baue()
    expect(screen.getByRole('button', { name: 'Bon zurücknehmen (Nr. 47)' })).toBeDefined()
  })

  it('zeigt bei einem stornierten Bon „Zurückgenommen mit Bon 48 · Geld zurückgegeben"', () => {
    baue({ gegenbons: new Map([[BON_47.id, GEGENBON_48]]) })
    expect(screen.getByText('Zurückgenommen mit Bon 48 · Geld zurückgegeben')).toBeDefined()
  })

  it('zeigt bei bargeldZurueck: false „· Fehlbuchung"', () => {
    baue({ gegenbons: new Map([[BON_47.id, { ...GEGENBON_48, bargeldZurueck: false }]]) })
    expect(screen.getByText('Zurückgenommen mit Bon 48 · Fehlbuchung')).toBeDefined()
  })

  it('zeigt bei einem stornierten Bon keinen Rücknahme-Knopf', () => {
    baue({ gegenbons: new Map([[BON_47.id, GEGENBON_48]]) })
    expect(screen.queryByRole('button', { name: 'Bon zurücknehmen (Nr. 47)' })).toBeNull()
  })

  it('zeigt bei einem Gegenbon das Merkmal „Rücknahme-Bon" und keinen Knopf', () => {
    baue({ zeilen: [BON_GEGENBON] })
    expect(screen.getByText('Rücknahme-Bon')).toBeDefined()
    expect(screen.queryByRole('button', { name: /zurücknehmen/i })).toBeNull()
  })

  it('zeigt die Summe über <Betrag>; ein Gegenbon zeigt sie negativ', () => {
    const erste = baue()
    // \s statt eines getippten Leerzeichens: formatCent setzt vor das
    // Eurozeichen ein schmales geschuetztes Leerzeichen (U+202F).
    expect(screen.getByText(/8,50\s€/)).toBeDefined()
    erste.unmount()

    baue({ zeilen: [BON_GEGENBON] })
    expect(screen.getByText(/-8,50\s€/)).toBeDefined()
  })

  it('zeigt die Artikelzelle als EINEN Textknoten mit „ · " zwischen den Positionen', () => {
    const { container } = baue()
    const zelle = container.querySelector('td[data-label="Getränke"]')
    if (zelle === null) throw new Error('keine Artikelzelle gefunden')

    // Ein einziger Textknoten und nicht mehrere Geschwisterelemente: Unter
    // 48rem wird die Zelle eine Flexzeile mit space-between (src/index.css)
    // und mehrere Kinder liefen darin nebeneinander ueber die Kartenbreite.
    expect(zelle.childNodes.length).toBe(1)
    expect(zelle.childNodes[0]?.nodeType).toBe(Node.TEXT_NODE)
    expect(zelle.textContent).toBe(artikelZelle(BON_47.positionen))
    expect(zelle.textContent).toContain(' · ')
  })

  it('trägt an der Handlungszelle data-label="Aktionen" — Plural', () => {
    // UI-Fall 10 rechnet genau das Detail NICHT heraus, das UI-Fall 11 nur als
    // „irgendein data-label" prueft: src/index.css:208 und :215 binden die
    // Rechtsbuendigkeit und das Unterdruecken der Beschriftung an genau den
    // Wert „Aktionen" im Plural.
    const { container } = baue()
    expect(container.querySelector('td[data-label="Aktionen"]')).not.toBeNull()
  })

  it('trägt an jeder Zelle ihr data-label; sechs Spalten je Zeile', () => {
    const { container } = baue()
    const zeile = container.querySelector('tbody tr')
    if (zeile === null) throw new Error('keine Zeile gefunden')

    const zellen = [...zeile.querySelectorAll('td[data-label]')]
    expect(zellen.length).toBe(6)
    expect(zellen.map((z) => z.getAttribute('data-label'))).toEqual([
      'Nummer',
      'Zeit',
      'Summe',
      'Getränke',
      'Zustand',
      'Aktionen',
    ])
  })

  it('zeigt in der Zeitspalte formatiereZeitpunkt, nicht die rohe Zeichenkette', () => {
    baue()
    expect(screen.getByText(formatiereZeitpunkt(BON_47.kassiertAm))).toBeDefined()
    expect(screen.queryByText(BON_47.kassiertAm)).toBeNull()
  })

  it('setzt bei laedtNach aria-busy an der Tabelle', () => {
    baue({ laedtNach: true })
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')
  })

  it('setzt bei gesperrt aria-busy an jedem Zeilenknopf, nicht disabled', () => {
    baue({ zeilen: [BON_47, BON_49], gesperrt: true })

    for (const name of ['Bon zurücknehmen (Nr. 47)', 'Bon zurücknehmen (Nr. 49)']) {
      const knopf = screen.getByRole('button', { name })
      expect(knopf.getAttribute('aria-busy')).toBe('true')
      expect(knopf.hasAttribute('disabled')).toBe(false)
    }
  })

  it('ruft beiStorno NICHT, wenn der Tipp den gesperrten Zeilenknopf trifft', () => {
    const { beiStorno } = baue({ gesperrt: true })
    // aria-busy ja, disabled nein (UI-Fall 14) — der Klick kommt also an, und
    // nur die Wache im Handler haelt ihn auf (Ruling R213).
    fireEvent.click(screen.getByRole('button', { name: 'Bon zurücknehmen (Nr. 47)' }))
    expect(beiStorno).not.toHaveBeenCalled()
  })

  it('blendet bei darfStornieren: false alle Knöpfe aus', () => {
    baue({ zeilen: [BON_47, BON_49], darfStornieren: false })
    expect(screen.queryByRole('button', { name: /zurücknehmen/i })).toBeNull()
  })

  it('ruft bei zwei offenen Zeilen beiStorno der ZWEITEN Zeile auf', () => {
    // Bei einer einzigen Zeile waere zeilen[0] genau diese Zeile — die
    // Mutation (l) waere die Identitaet und bliebe gruen (Ruling R214).
    const { beiStorno } = baue({ zeilen: [BON_47, BON_49] })
    fireEvent.click(screen.getByRole('button', { name: 'Bon zurücknehmen (Nr. 49)' }))
    expect(beiStorno).toHaveBeenCalledWith(BON_49)
  })

  it('trägt am Zeilenknopf sichtbar die Beschriftung „Bon zurücknehmen"', () => {
    // aria-label ueberschreibt den Kindtext im Baum der Barrierefreiheit —
    // UI-Fall 3 sichert nur den zusammengesetzten Namen zu, nicht den
    // sichtbaren Text. Das Literal und nicht STORNIEREN: Der Test kennt den
    // Wortlaut, die Komponente die Konstante.
    baue()
    expect(screen.getByRole('button', { name: 'Bon zurücknehmen (Nr. 47)' }).textContent).toBe(
      'Bon zurücknehmen',
    )
  })

  it('klappt nur auf, wo sich etwas zurücknehmen lässt (Spez 3.99)', () => {
    baue({ zeilen: [BON_47, BON_49, BON_GEGENBON] })
    expect(screen.getByText('Bon antippen, um ihn zurückzunehmen.')).toBeDefined()
    pruefeZeilenschalter(2)
    const gegenbon = [...document.querySelectorAll('tbody tr')].at(-1)
    expect(gegenbon?.hasAttribute('data-offen')).toBe(false)
  })

  it('zeigt zugeklappt Nummer, Summe, Zeit, Getränke und Zustand (Spez 3.99)', () => {
    baue({ zeilen: [BON_47, BON_GEGENBON] })
    for (const zeile of document.querySelectorAll('tbody tr')) {
      expect(telefonrollen(zeile)).toEqual([
        'Nummer', 'Zeit unter', 'Summe wert', 'Getränke unter', 'Zustand unter', 'Aktionen',
      ])
    }
  })

  it('fordert nur am Telefon zum Antippen auf und nur, solange etwas zurückzunehmen ist (Spez 3.99)', () => {
    const { unmount } = baue()
    expect(screen.getByText('Bon antippen, um ihn zurückzunehmen.').classList.contains('md:hidden')).toBe(true)
    unmount()
    baue({ zeilen: [BON_GEGENBON] })
    expect(screen.queryByText('Bon antippen, um ihn zurückzunehmen.')).toBeNull()
  })

  it('fordert niemanden zum Antippen auf, der nichts zurücknehmen darf (Spez 3.99)', () => {
    baue({ darfStornieren: false })
    expect(screen.queryByText('Bon antippen, um ihn zurückzunehmen.')).toBeNull()
    pruefeZeilenschalter(0)
  })

  it('stellt „Bon zurücknehmen“ mit Symbol in die Zeilenaktionen (Spezifikation 3.7)', () => {
    // Die Zeilenaktionen sind ein Raster: am Telefon jeder Knopf in voller
    // Kartenbreite statt rechtsbuendig und verschieden breit.
    const { container } = baue()
    const knopf = screen.getByRole('button', { name: 'Bon zurücknehmen (Nr. 47)' })
    expect(knopf.querySelector('svg[data-symbol="zuruecknehmen"]')).not.toBeNull()
    const huelle = knopf.parentElement
    expect(huelle?.className).toMatch(/(^|\s)grid(\s|$)/)
    expect(huelle?.parentElement).toBe(container.querySelector('td[data-label="Aktionen"]'))
  })
})
