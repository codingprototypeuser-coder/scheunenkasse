import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { useRef } from 'react'
import { useTrefferHervorhebung } from './useTrefferHervorhebung'

/**
 * jsdom kennt weder `CSS` noch `Highlight` (gemessen am 18.09.2026:
 * typeof CSS === 'undefined'). Der erste Fall misst genau diesen Zustand —
 * den eines Browsers ohne die API. Die uebrigen stellen beides nach:
 * `CSS.highlights` als Map, `Highlight` als Set, dessen Konstruktor wie das
 * Original EINZELNE Ranges nimmt (Set selbst naehme EIN Iterable und liefe
 * ueber den ersten Range).
 */
class HighlightStub extends Set<Range> {
  constructor(...bereiche: Range[]) {
    super(bereiche)
  }
}

function stubbeApi(): Map<string, HighlightStub> {
  const highlights = new Map<string, HighlightStub>()
  vi.stubGlobal('CSS', { highlights })
  vi.stubGlobal('Highlight', HighlightStub)
  return highlights
}

function Probe({ woerter }: { woerter: string[] }) {
  const wurzel = useRef<HTMLDivElement>(null)
  useTrefferHervorhebung(woerter, wurzel)
  return (
    <div ref={wurzel}>
      <p>Der Rücksetzcode gilt eine Stunde, der Startcode auch.</p>
      <p hidden>Ein verborgener Rücksetzcode zaehlt nicht.</p>
    </div>
  )
}

describe('useTrefferHervorhebung', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('tut ohne die Highlight-API nichts und wirft nicht', () => {
    expect(typeof (globalThis as { CSS?: unknown }).CSS).toBe('undefined')

    expect(() => render(<Probe woerter={['rücksetzcode']} />)).not.toThrow()
  })

  it('legt zu jedem Treffer einen Bereich an, ohne verborgene Knoten', () => {
    const highlights = stubbeApi()
    render(<Probe woerter={['rücksetzcode', 'code']} />)

    const eintrag = highlights.get('hilfe-treffer')
    expect(eintrag).toBeDefined()
    // „rücksetzcode" einmal, „code" zweimal (Ruecksetzcode, Startcode) — der
    // verborgene Absatz traegt nichts bei.
    expect(eintrag?.size).toBe(3)
    for (const bereich of eintrag ?? []) {
      expect(bereich.toString().toLocaleLowerCase('de-DE')).toMatch(/^(rücksetzcode|code)$/)
    }
  })

  it('loescht den Eintrag, sobald keine Woerter mehr da sind', () => {
    const highlights = stubbeApi()
    const { rerender } = render(<Probe woerter={['stunde']} />)
    expect(highlights.get('hilfe-treffer')?.size).toBe(1)

    rerender(<Probe woerter={[]} />)
    expect(highlights.has('hilfe-treffer')).toBe(false)
  })

  it('loescht den Eintrag beim Abbau', () => {
    const highlights = stubbeApi()
    const { unmount } = render(<Probe woerter={['stunde']} />)
    expect(highlights.has('hilfe-treffer')).toBe(true)

    unmount()
    expect(highlights.has('hilfe-treffer')).toBe(false)
  })
})
