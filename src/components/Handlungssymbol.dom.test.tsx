import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Handlungssymbol } from './Handlungssymbol'
import { SYMBOLNAMEN } from './handlungssymbolPfade'

describe('Handlungssymbol', () => {
  it('zeichnet jedes Symbol in der Bauform des Hauses und versteckt es vor Screenreadern', () => {
    for (const name of SYMBOLNAMEN) {
      const { container, unmount } = render(<Handlungssymbol name={name} />)
      const svg = container.querySelector('svg')
      expect(svg?.getAttribute('aria-hidden')).toBe('true')
      expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24')
      expect(svg?.getAttribute('stroke')).toBe('currentColor')
      expect(svg?.getAttribute('data-symbol')).toBe(name)
      // Ein leeres Symbol waere ein stiller Fehler: Der Knopf saehe aus, als
      // fehle nur ein Bild.
      expect(svg?.children.length).toBeGreaterThan(0)
      unmount()
    }
  })
})
