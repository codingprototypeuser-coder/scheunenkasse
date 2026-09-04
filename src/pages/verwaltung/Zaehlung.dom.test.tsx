import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Zaehlung } from './Zaehlung'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Geruest aus Aufgabe 14 (Ruling R1) — die Route steht bereits in App.tsx und
 * in der Navigation, also braucht sie einen Satz. Aufgabe 17 baut die Maske
 * aus und ersetzt diesen Test.
 */
describe('Zaehlung (Geruest)', () => {
  it('sagt mit einem Satz, dass die Maske noch fehlt, statt leer zu bleiben', () => {
    render(<Zaehlung client={{} as Kassenclient} />)

    // getAllByRole: Hinweis rendert ebenfalls ein h2; die Ueberschrift der
    // Seite ist die erste — derselbe Griff wie in Shell.dom.test.tsx.
    expect(screen.getAllByRole('heading', { level: 2 })[0]?.textContent).toBe('Zählung')
    expect(screen.getByText(/noch nicht gebaut/)).toBeDefined()
  })
})
