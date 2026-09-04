import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Bestand } from './Bestand'
import type { Kassenclient } from '../lib/supabase'

/**
 * Geruest aus Aufgabe 14. Aufgabe 16 baut die Ansicht aus und ersetzt diesen
 * Test — bis dahin ist die Route ueber die Navigation erreichbar, und laut
 * CLAUDE.md ist eine leere Flaeche ein Fehler.
 *
 * `{} as Kassenclient` ist die einzige erlaubte Typzusicherung hier
 * (Ruling R17): Die Seite bekommt den Client als Prop, damit kein Test
 * src/lib/supabase.ts auswertet — jenes Modul wirft ohne Umgebung.
 */
describe('Bestand (Geruest)', () => {
  it('sagt mit einem Satz, dass die Ansicht noch fehlt, statt leer zu bleiben', () => {
    render(<Bestand client={{} as Kassenclient} />)

    // getAllByRole: Hinweis rendert ebenfalls ein h2; die Ueberschrift der
    // Seite ist die erste — derselbe Griff wie in Shell.dom.test.tsx.
    expect(screen.getAllByRole('heading', { level: 2 })[0]?.textContent).toBe('Bestand')
    expect(screen.getByText(/noch nicht gebaut/)).toBeDefined()
  })
})
