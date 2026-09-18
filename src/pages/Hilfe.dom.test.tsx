import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Hilfe } from './Hilfe'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import type { NutzerProfil, Rolle } from '../data/nutzerProfil'

/**
 * Die Hilfeseite ohne Shell: Sie braucht nur die Sitzung (fuer die Rolle) und
 * einen Router (fuer nichts weiter als die Umgebung, in der sie haengt).
 *
 * Gemessen wird der ROLLENFILTER und die GLIEDERUNG, nicht der Wortlaut. Der
 * Wortlaut steht in src/hilfe/inhalt.tsx und aendert sich, ohne dass eine
 * Zusicherung rot werden soll; die Gliederung ist die Zusage aus F-71.
 */
const ANNA: NutzerProfil = {
  id: 'p-anna',
  anzeigename: 'Anna',
  rolle: 'verwalter',
  aktiv: true,
}

function baue(rolle: Rolle | null) {
  const sitzung: Sitzung = {
    phase: 'bereit',
    profil: rolle === null ? null : { ...ANNA, rolle },
    email: 'anna.tresen@example.org',
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    abmelden: vi.fn(() => Promise.resolve()),
    profilNeuLaden: vi.fn(),
  }

  return render(
    <SitzungKontext.Provider value={sitzung}>
      <MemoryRouter initialEntries={['/hilfe']}>
        <Hilfe />
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

function abschnitte() {
  return screen.getAllByRole('heading', { level: 2 }).map((ueberschrift) => ueberschrift.textContent)
}

function abschnitt(kennung: string) {
  const bereich = document.getElementById(kennung)
  if (bereich === null) throw new Error(`Kein Abschnitt "${kennung}"`)
  return within(bereich)
}

describe('Hilfeseite', () => {
  it('traegt die Ueberschrift Hilfe', () => {
    baue('benutzer')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hilfe')
  })

  it('fuehrt den Einstieg als ersten Abschnitt', () => {
    baue('benutzer')

    expect(document.getElementById('einstieg')).not.toBeNull()
    expect(abschnitte()[0]).toBe('Erste Schritte')
  })

  it('nennt im Einstieg die drei Rollen', () => {
    // Die eine Inhaltszusicherung dieser Datei, und sie steht hier, weil der
    // Einstieg das einzige Stueck Hilfetext ist, das KEINEN Menuepunkt hat:
    // Faellt er weg, faellt es sonst nirgends auf.
    baue('benutzer')

    for (const rolle of ['Benutzer', 'Verwalter', 'Admin']) {
      expect(abschnitt('einstieg').getAllByText(new RegExp(rolle)).length).toBeGreaterThan(0)
    }
  })

  it('zeigt einem Benutzer nur die Abschnitte Kasse, Bestand und Abschluss', () => {
    baue('benutzer')

    expect(abschnitte()).toEqual(['Erste Schritte', 'Kasse', 'Bestand', 'Abschluss', 'Begriffe'])
  })

  it('zeigt einer Verwalterin die Stammdaten, aber nicht „Nutzer"', () => {
    baue('verwalter')

    expect(abschnitte()).toContain('Artikel')
    expect(abschnitte()).toContain('Bons')
    expect(abschnitte()).not.toContain('Nutzer')
  })

  it('zeigt einer Adminin „Nutzer"', () => {
    baue('admin')

    expect(abschnitte()).toContain('Nutzer')
  })

  it('zeigt ohne Profil nur die rollenfreien Abschnitte', () => {
    // Der Fall, den authZustand.ts kennt: angemeldet, aber ohne Profil. Kein
    // Profil ist keine ausreichende Rolle — und die Seite bricht trotzdem nicht.
    baue(null)

    expect(abschnitte()).toEqual(['Erste Schritte', 'Kasse', 'Bestand', 'Abschluss', 'Begriffe'])
  })

  it('laesst die Hilfe selbst aus den Abschnitten heraus', () => {
    // Ein Abschnitt „Hilfe" auf der Hilfeseite erklaerte das, was die Leserin
    // gerade offen hat.
    baue('admin')

    expect(abschnitte()).not.toContain('Hilfe')
  })

  it('haelt die Abschnitte in der Reihenfolge der Navigation', () => {
    // Dieselbe Ordnung wie im Menue — wer dort sucht, findet hier an derselben
    // Stelle.
    baue('admin')

    expect(abschnitte()).toEqual([
      'Erste Schritte',
      'Kasse',
      'Bestand',
      'Abschluss',
      'Artikel',
      'Kategorien',
      'Lieferanten',
      'Preislisten',
      'Einkauf',
      'Zählung',
      'Inventur',
      'Auswertungen',
      'Monatsabschluss',
      'Bons',
      'Nutzer',
      'Begriffe',
    ])
  })

  it('fuehrt in der Inhaltsliste zu jedem sichtbaren Abschnitt einen Anker, dessen Ziel es gibt', () => {
    baue('admin')
    const inhalt = screen.getByRole('navigation', { name: 'Inhalt' })
    const anker = within(inhalt).getAllByRole('link')

    expect(anker.length).toBeGreaterThan(0)
    for (const link of anker) {
      const kennung = (link.getAttribute('href') ?? '').replace('#', '')
      expect(document.getElementById(kennung), `kein Ziel zu #${kennung}`).not.toBeNull()
    }
  })

  it('nennt in der Inhaltsliste die Gruppen, aber nicht als Ueberschrift', () => {
    // Nicht als <h2>: Die Ueberschriften der Ebene 2 sind die Abschnitte, und
    // eine Gruppenzeile dazwischen zaehlte in jeder Abfrage mit.
    baue('verwalter')
    const inhalt = screen.getByRole('navigation', { name: 'Inhalt' })

    expect(within(inhalt).getByText('Stammdaten')).toBeDefined()
    expect(within(inhalt).queryByRole('heading')).toBeNull()
  })

  it('gliedert jeden Abschnitt in Wozu, Wer darf, So geht es und Worauf achten', () => {
    baue('benutzer')

    expect(
      abschnitt('kasse')
        .getAllByRole('heading', { level: 3 })
        .map((ueberschrift) => ueberschrift.textContent),
    ).toEqual(['Wozu', 'Wer darf', 'So geht es', 'Worauf achten'])
  })

  it('leitet „Wer darf" aus der Navigation ab', () => {
    // Nicht aus einem Feld in HILFE: Ein geschriebener Satz koennte von der
    // Navigation wegdriften, eine abgeleitete Angabe kann es nicht.
    baue('admin')

    expect(abschnitt('kasse').getByText(/Jede angemeldete Person/)).toBeDefined()
    expect(abschnitt('artikel').getByText(/Verwalter und Admin/)).toBeDefined()
    expect(abschnitt('nutzer').getByText(/Nur Admin/)).toBeDefined()
  })

  it('fuehrt das Begriffsverzeichnis fuer jede Rolle', () => {
    baue('benutzer')

    expect(document.getElementById('begriffe')).not.toBeNull()
    expect(abschnitt('begriffe').getByText('Gegenbon')).toBeDefined()
  })
})
