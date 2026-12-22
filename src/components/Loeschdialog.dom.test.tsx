import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { Loeschdialog } from './Loeschdialog'
import { ENDGUELTIG_SATZ } from './Rueckfrage'
import {
  HINWEIS_EINKAUF_GELD,
  HINWEIS_EINKAUF_PREIS,
  HINWEIS_PREIS_BLEIBT,
  HINWEIS_TRESOR_REST,
  HINWEIS_UNTER_NULL,
  hinweisMonat,
} from '../lib/loeschen'
import type { LoeschGetraenk, LoeschUebersicht } from '../lib/loeschen'
import { monatName } from '../lib/datetime'

function getraenk(teil: Partial<LoeschGetraenk> = {}): LoeschGetraenk {
  return {
    artikelId: 'a1',
    bezeichnung: 'Cola',
    groesse: '0,33',
    bestandHeute: 12,
    bestandDanach: 0,
    unterNull: false,
    preisHeuteCent: 45,
    preisDanachCent: 45,
    preisBleibt: true,
    ...teil,
  }
}

function uebersicht(teil: Partial<LoeschUebersicht> = {}): LoeschUebersicht {
  return {
    art: 'einkauf',
    id: 'e1',
    bezeichnung: 'Einkauf vom 18.12.2026, Getränke Meier',
    loeschbar: true,
    sperren: [],
    monate: [],
    stand: 'x',
    abrechnung: null,
    getraenke: [getraenk()],
    ohneAenderung: 0,
    bezahltAus: null,
    betragCent: null,
    ...teil,
  }
}

type Props = Parameters<typeof Loeschdialog>[0]

/** Haelt die Begruendung wie useLoeschen, damit das Feld tippbar ist. */
function MitBegruendung(props: Omit<Props, 'begruendung' | 'beiBegruendung'>) {
  const [begruendung, setBegruendung] = useState('')
  return <Loeschdialog {...props} begruendung={begruendung} beiBegruendung={setBegruendung} />
}

function zeige(teil: Partial<Omit<Props, 'begruendung' | 'beiBegruendung'>> = {}) {
  const beiLoeschen = vi.fn()
  const beiSchliessen = vi.fn()
  const beiErneutLaden = vi.fn()
  render(
    <MitBegruendung
      offen
      titel="Einkauf vom 18.12.2026 löschen?"
      uebersicht={uebersicht()}
      laedt={false}
      ladefehler={null}
      laeuft={false}
      fehler={null}
      beiErneutLaden={beiErneutLaden}
      beiLoeschen={beiLoeschen}
      beiSchliessen={beiSchliessen}
      {...teil}
    />,
  )
  return { beiLoeschen, beiSchliessen, beiErneutLaden }
}

const knopfnamen = () => screen.getAllByRole('button').map((k) => k.textContent)

describe('Loeschdialog', () => {
  it('zeigt beim Laden nur „Schließen“', () => {
    zeige({ laedt: true, uebersicht: null })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(knopfnamen()).toEqual(['Schließen'])
  })

  it('zeigt einen Ladefehler mit „Erneut versuchen“', () => {
    const { beiErneutLaden } = zeige({ uebersicht: null, ladefehler: 'Keine Verbindung.' })
    expect(screen.getByText('Die Übersicht konnte nicht geladen werden')).toBeDefined()
    expect(screen.getByText('Keine Verbindung.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
    expect(beiErneutLaden).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Schließen' })).toBeDefined()
  })

  it('gibt den Fokus an „Abbrechen“, wenn „Schließen“ mit der Uebersicht verschwindet (Spez 3.104)', () => {
    const teil = {
      offen: true,
      titel: 'Einkauf löschen?',
      ladefehler: null,
      laeuft: false,
      fehler: null,
      beiErneutLaden: vi.fn(),
      beiLoeschen: vi.fn(),
      beiSchliessen: vi.fn(),
    }
    const { rerender } = render(<MitBegruendung {...teil} laedt uebersicht={null} />)
    screen.getByRole('button', { name: 'Schließen' }).focus()
    rerender(<MitBegruendung {...teil} laedt={false} uebersicht={uebersicht()} />)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Abbrechen' }))

    // Wer schon tippt, behaelt sein Feld.
    const feld = screen.getByRole('textbox')
    feld.focus()
    rerender(<MitBegruendung {...teil} laedt uebersicht={uebersicht()} />)
    rerender(<MitBegruendung {...teil} laedt={false} uebersicht={uebersicht({ stand: 'y' })} />)
    expect(document.activeElement).toBe(feld)
  })

  it('verliert den Fokus nicht, wenn der Eintrag erst beim Loeschen gesperrt wird (Spez 3.104)', () => {
    const teil = {
      offen: true,
      titel: 'Einkauf löschen?',
      laedt: false,
      ladefehler: null,
      laeuft: false,
      fehler: null,
      beiErneutLaden: vi.fn(),
      beiLoeschen: vi.fn(),
      beiSchliessen: vi.fn(),
    }
    const { rerender } = render(<MitBegruendung {...teil} uebersicht={uebersicht()} />)
    screen.getByRole('button', { name: 'Endgültig löschen' }).focus()
    rerender(<MitBegruendung {...teil} uebersicht={uebersicht({ loeschbar: false })} />)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Schließen' }))
  })

  it('nennt Warenwert und Zahlquelle getrennt (Spez 3.104)', () => {
    zeige({ uebersicht: uebersicht({ bezahltAus: 'tresor', betragCent: 1234 }) })
    expect(screen.getByText(/^Warenwert:/).textContent?.replace(/\s/g, ' ')).toBe('Warenwert: 12,34 €')
    expect(screen.getByText(/^Bezahlt aus:/).textContent).toBe('Bezahlt aus: Tresor')
  })

  it('nennt bei einer Sperre jeden Satz und bietet kein Löschen an', () => {
    const satz =
      'Pils 0,5 wurde am 18.12.2026 um 19:30 neu gezählt. Zuerst die Inventur vom 18.12.2026, 19:30 löschen.'
    zeige({
      uebersicht: uebersicht({ loeschbar: false, sperren: [{ grund: 'neu_gezaehlt', satz }] }),
    })
    expect(screen.getByText(satz)).toBeDefined()
    expect(screen.getByText('Dieser Eintrag lässt sich nicht löschen.')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Endgültig löschen' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(knopfnamen()).toEqual(['Schließen'])
  })

  it('stellt „Abbrechen“ vor „Endgültig löschen“ und färbt diesen rot', () => {
    zeige()
    expect(knopfnamen()).toEqual(['Abbrechen', 'Endgültig löschen'])
    expect(screen.getByRole('button', { name: 'Endgültig löschen' }).className).toContain('bg-gefahr')
    expect(screen.getByText(ENDGUELTIG_SATZ)).toBeDefined()
    expect(screen.getByRole('textbox', { name: /Begründung \(Pflicht\)/ })).toBeDefined()
  })

  it('zeigt je Getränk Bestand heute und danach und den Satz bei unter null', () => {
    zeige({
      uebersicht: uebersicht({
        getraenke: [getraenk({ bestandHeute: 12, bestandDanach: -12, unterNull: true })],
      }),
    })
    const zeile = screen.getByText(/Cola/).closest('tr') as HTMLElement
    expect(zeile.textContent).toMatch(/12/)
    expect(zeile.textContent).toMatch(/[−-]12/)
    expect(screen.getByText(HINWEIS_UNTER_NULL)).toBeDefined()
    // Entwurf: Zeile hervorgehoben, nicht nur der Satz.
    const bestand = zeile.querySelectorAll('td')[1] as HTMLElement
    expect(bestand.className).toContain('text-gefahr')
  })

  it('hebt den Bestand ohne unter null nicht hervor', () => {
    zeige()
    const zeile = screen.getByText(/Cola/).closest('tr') as HTMLElement
    const bestand = zeile.querySelectorAll('td')[1] as HTMLElement
    expect(bestand.className).not.toContain('text-gefahr')
  })

  it('zeigt „bleibt“ beim Einkaufspreis ganzer Flaschen und alt → neu sonst', () => {
    zeige({
      uebersicht: uebersicht({
        getraenke: [
          getraenk({ artikelId: 'a1', bezeichnung: 'Cola', preisHeuteCent: 45, preisBleibt: true }),
          getraenk({
            artikelId: 'a2',
            bezeichnung: 'Goldkrone',
            groesse: null,
            preisHeuteCent: 62,
            preisDanachCent: 59,
            preisBleibt: false,
          }),
        ],
      }),
    })
    const cola = screen.getByText(/Cola/).closest('tr') as HTMLElement
    expect(cola.textContent).toMatch(/0,45\s€/)
    expect(cola.textContent).toContain('bleibt')
    const gold = screen.getByText(/Goldkrone/).closest('tr') as HTMLElement
    expect(gold.textContent).toMatch(/0,62\s€/)
    expect(gold.textContent).toMatch(/0,59\s€/)
    const goldPreis = gold.querySelectorAll('td')[2] as HTMLElement
    expect(goldPreis.textContent).toContain('→')
    expect(goldPreis.textContent).not.toContain('bleibt')
  })

  it('zeigt „bleibt“, wenn der Preis danach gleich ist, auch ohne preisBleibt', () => {
    zeige({
      uebersicht: uebersicht({
        getraenke: [getraenk({ preisHeuteCent: 45, preisDanachCent: 45, preisBleibt: false })],
      }),
    })
    const zeile = screen.getByText(/Cola/).closest('tr') as HTMLElement
    const preis = zeile.querySelectorAll('td')[2] as HTMLElement
    expect(preis.textContent).toContain('bleibt')
    expect(preis.textContent).not.toContain('→')
  })

  it('zeigt beim Einkauf beide festen Hinweise', () => {
    zeige()
    expect(screen.getByText(HINWEIS_EINKAUF_GELD)).toBeDefined()
    expect(screen.getByText(HINWEIS_EINKAUF_PREIS)).toBeDefined()
  })

  it('verweist auf „Getränke“, sobald ein Einkaufspreis bleibt', () => {
    zeige()
    expect(screen.getByText(HINWEIS_PREIS_BLEIBT)).toBeDefined()
  })

  it('lässt den Verweis weg, wenn sich jeder Einkaufspreis ändert', () => {
    zeige({
      uebersicht: uebersicht({
        getraenke: [getraenk({ preisHeuteCent: 62, preisDanachCent: 59, preisBleibt: false })],
      }),
    })
    expect(screen.queryByText(HINWEIS_PREIS_BLEIBT)).toBeNull()
  })

  it('zeigt bei einer Inventur keine Preisspalte und die Zahl ohne Änderung', () => {
    zeige({
      uebersicht: uebersicht({
        art: 'inventur',
        getraenke: [getraenk({ preisHeuteCent: null, preisDanachCent: null, preisBleibt: true })],
        ohneAenderung: 3,
      }),
    })
    expect(screen.queryByText('Einkaufspreis')).toBeNull()
    expect(screen.queryByText(HINWEIS_EINKAUF_GELD)).toBeNull()
    expect(screen.getByText(/3 Getränke ohne Änderung/)).toBeDefined()
  })

  const abrechnung = {
    zeitraumVon: '2026-12-01T10:00:00+01:00',
    zeitraumBis: '2026-12-18T22:00:00+01:00',
    anfangsgeldHeuteCent: 5000,
    anfangsgeldDanachCent: 4000,
    bonsImZeitraum: 7,
    geldeintraegeImZeitraum: 2,
    tresorCent: 12300,
    bestaetigt: false,
    mitgezaehlt: false,
    korrekturen: 0,
    mails: 0,
  }

  it('zeigt bei einer Abrechnung den Tresorsatz nur bei tresorCent > 0', () => {
    zeige({
      uebersicht: uebersicht({ art: 'abrechnung', getraenke: [], abrechnung }),
    })
    const satz = screen.getByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes(HINWEIS_TRESOR_REST))
    expect(satz.textContent).toMatch(/123,00\s€/)
    expect(screen.getByText('Zählung')).toBeDefined()
    expect(screen.queryByText('Bestätigung')).toBeNull()
    expect(screen.queryByText('Mitgezählt')).toBeNull()
    expect(screen.queryByText(/Korrektur/)).toBeNull()
    expect(screen.queryByText(/Mail/)).toBeNull()
  })

  it('lässt den Tresorsatz bei tresorCent 0 weg und nennt Bestätigung, Korrekturen und Mails', () => {
    zeige({
      uebersicht: uebersicht({
        art: 'abrechnung',
        getraenke: [],
        abrechnung: { ...abrechnung, tresorCent: 0, bestaetigt: true, mitgezaehlt: true, korrekturen: 1, mails: 2 },
      }),
    })
    expect(screen.queryByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes(HINWEIS_TRESOR_REST))).toBeNull()
    expect(screen.getByText('Bestätigung')).toBeDefined()
    expect(screen.getByText('Mitgezählt')).toBeDefined()
    expect(screen.getByText('1 Korrektur')).toBeDefined()
    expect(screen.getByText('2 noch nicht verschickte Mails')).toBeDefined()
  })

  it('nennt unter „Verschwindet mit“ nur die Namen als Liste, ohne Füllwort', () => {
    zeige({
      uebersicht: uebersicht({
        art: 'abrechnung',
        getraenke: [],
        abrechnung: { ...abrechnung, bestaetigt: true, mitgezaehlt: false, korrekturen: 2, mails: 1 },
      }),
    })
    const liste = screen.getByRole('list')
    expect(within(liste).getAllByRole('listitem').map((e) => e.textContent)).toEqual([
      'Zählung',
      'Bestätigung',
      '2 Korrekturen',
      '1 noch nicht verschickte Mail',
    ])
    expect(screen.queryByText('dabei')).toBeNull()
  })

  it('zeigt je gespeichertem Monat den Monatssatz', () => {
    zeige({ uebersicht: uebersicht({ monate: ['2026-12'] }) })
    expect(screen.getByText(hinweisMonat(monatName('2026-12')))).toBeDefined()
  })

  it('begrenzt die Begründung auf 500 Zeichen wie die Datenbank', () => {
    zeige()
    const feld = screen.getByRole('textbox', { name: /Begründung \(Pflicht\)/ }) as HTMLTextAreaElement
    expect(feld.maxLength).toBe(500)
  })

  it('reicht die Begründung an beiLoeschen', () => {
    const { beiLoeschen } = zeige()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Probe' } })
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
    expect(beiLoeschen).toHaveBeenCalledWith('Probe')
  })

  it('sendet bei Doppelklick während laeuft nicht noch einmal', () => {
    const { beiLoeschen } = zeige({ laeuft: true })
    const knopf = screen.getByRole('button', { name: 'Endgültig löschen' })
    fireEvent.click(knopf)
    fireEvent.click(knopf)
    expect(beiLoeschen).not.toHaveBeenCalled()
    expect(knopf.getAttribute('aria-busy')).toBe('true')
    expect(knopf.getAttribute('aria-disabled')).toBe('true')
    expect((screen.getByRole('button', { name: 'Abbrechen' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('zeigt die Antwort der Datenbank als Fehler', () => {
    zeige({ fehler: 'Bitte kurz angeben, warum, mit mindestens drei Zeichen.' })
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Das hat nicht geklappt')).toBeDefined()
    expect(within(dialog).getByText('Bitte kurz angeben, warum, mit mindestens drei Zeichen.')).toBeDefined()
  })

  it('setzt den Fehlerkasten direkt vor das Feld der Begründung, nicht über die Übersicht', () => {
    zeige({ fehler: 'Bitte kurz angeben, warum, mit mindestens drei Zeichen.' })
    const kasten = screen.getByText('Das hat nicht geklappt')
    const feld = screen.getByRole('textbox', { name: /Begründung \(Pflicht\)/ })
    const tabelle = screen.getByRole('table')
    // Der Kasten folgt auf die Uebersicht und steht vor dem Feld.
    expect(tabelle.compareDocumentPosition(kasten) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(kasten.compareDocumentPosition(feld) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText(HINWEIS_EINKAUF_PREIS).compareDocumentPosition(kasten) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('behält beim Neuladen der Übersicht Feld, Begründung und Fehlersatz und sendet nicht', () => {
    const satz = 'Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.'
    const { beiLoeschen } = zeige({ laedt: true, fehler: satz })
    const feld = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(screen.getByText(satz)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
    expect(beiLoeschen).not.toHaveBeenCalled()
    expect(feld.disabled).toBe(true)
  })

  it('zeigt den Satz der Datenbank auch bei einer Sperre nach dem Neuladen', () => {
    const satz = 'Dieser Eintrag lässt sich nicht löschen. Bitte die Übersicht neu ansehen.'
    zeige({
      fehler: satz,
      uebersicht: uebersicht({ loeschbar: false, sperren: [{ grund: 'berichtigt', satz: 'Probe.' }] }),
    })
    expect(screen.getByText(satz)).toBeDefined()
  })

  it('rendert nichts, wenn nicht offen', () => {
    zeige({ offen: false })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
