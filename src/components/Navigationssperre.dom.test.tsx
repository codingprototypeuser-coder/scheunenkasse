import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { NavigationssperreProvider } from './Navigationssperre'
import { useNavigationssperre } from './navigationssperreKontext'

/**
 * Der Provider haelt EINEN Satz. Mehr pruefen diese Faelle nicht — und mehr
 * gibt es auch nicht: Die Wirkung des Satzes (die Rueckfrage vor dem
 * Verlassen) haengt in Shell.dom.test.tsx, wo sie hingehoert.
 */

/** Liest die Sperre, zeigt den Satz und bietet beide Richtungen an. */
function Kind() {
  const { sperrsatz, setzeSperrsatz } = useNavigationssperre()

  return (
    <div>
      <p>{sperrsatz ?? 'kein Sperrsatz'}</p>
      <button
        onClick={() => {
          setzeSperrsatz('Bitte warten')
        }}
      >
        Sperren
      </button>
      <button
        onClick={() => {
          setzeSperrsatz(null)
        }}
      >
        Frei
      </button>
    </div>
  )
}

describe('NavigationssperreProvider', () => {
  it('traegt den Satz, den ein Kind setzt', () => {
    render(
      <NavigationssperreProvider>
        <Kind />
      </NavigationssperreProvider>,
    )

    expect(screen.queryByText('Bitte warten')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Sperren' }))

    expect(screen.getByText('Bitte warten')).toBeDefined()
  })

  it('nimmt den Satz wieder zurueck', () => {
    render(
      <NavigationssperreProvider>
        <Kind />
      </NavigationssperreProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Sperren' }))
    fireEvent.click(screen.getByRole('button', { name: 'Frei' }))

    expect(screen.queryByText('Bitte warten')).toBeNull()
    expect(screen.getByText('kein Sperrsatz')).toBeDefined()
  })

  it('traegt den Rahmen mit dem Satz und nimmt ihn mit dem Satz zurueck', () => {
    const identitaeten: unknown[] = []
    function MitRahmen() {
      const { sperrsatz, sperrrahmen, setzeSperrsatz } = useNavigationssperre()
      identitaeten.push(setzeSperrsatz)
      return (
        <div>
          <p>{sperrrahmen === null ? 'kein Rahmen' : `${sperrrahmen.titel} / ${sperrrahmen.bleiben}`}</p>
          <p>{sperrsatz ?? 'kein Sperrsatz'}</p>
          <button
            onClick={() => {
              setzeSperrsatz('Ungespeichert', { titel: 'Seite verlassen?', bleiben: 'Auf der Seite bleiben' })
            }}
          >
            Sperren
          </button>
          <button
            onClick={() => {
              setzeSperrsatz(null)
            }}
          >
            Frei
          </button>
        </div>
      )
    }
    render(
      <NavigationssperreProvider>
        <MitRahmen />
      </NavigationssperreProvider>,
    )

    expect(screen.getByText('kein Rahmen')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Sperren' }))
    expect(screen.getByText('Seite verlassen? / Auf der Seite bleiben')).toBeDefined()
    expect(screen.getByText('Ungespeichert')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Frei' }))
    expect(screen.getByText('kein Rahmen')).toBeDefined()

    // Die Kasse und „Einkauf erfassen" haengen ihren Sperr-Effekt an
    // setzeSperrsatz: Eine neue Identitaet je Rendern liesse ihn bei jedem
    // Satzwechsel aufraeumen und neu setzen.
    expect(new Set(identitaeten).size).toBe(1)
  })

  it('wirft ohne Provider und nennt den Provider beim Namen', () => {
    // React protokolliert einen Wurf beim Rendern zusaetzlich ueber
    // console.error. Ohne diese Stummschaltung staende der erwartete Fehler
    // als roter Block im Protokoll und saehe aus wie ein Schaden.
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => render(<Kind />)).toThrow(/NavigationssperreProvider/)

    fehler.mockRestore()
  })
})
