import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { DialogKnoepfe } from './DialogKnoepfe'

describe('DialogKnoepfe', () => {
  it('rendert die Kinder in einer klebenden Leiste am unteren Rand', () => {
    render(
      <DialogKnoepfe>
        <button>Buchen</button>
      </DialogKnoepfe>,
    )

    const leiste = screen.getByRole('button', { name: 'Buchen' }).closest('[data-dialog-knoepfe]')
    expect(leiste).not.toBeNull()
    expect(leiste?.classList.contains('sticky')).toBe(true)
    expect(leiste?.classList.contains('bg-flaeche')).toBe(true)
    expect(leiste?.classList.contains('-bottom-6')).toBe(true)
  })
})
