import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Dialog } from './Dialog'

/**
 * Diese Datei prueft NICHT die Fokusfalle: jsdom kennt showModal() nicht und
 * setzt sie nicht um (siehe die Nachruestung in src/test/setupDom.ts). Ein
 * Test darueber wuerde die Nachruestung pruefen, nicht den Browser.
 */

describe('Dialog', () => {
  it('rendert die Kinder, wenn offen', () => {
    render(
      <Dialog offen titel="Titel" onSchliessen={vi.fn()}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    expect(screen.getByText('Inhalt des Dialogs')).toBeDefined()
    expect(screen.getByText('Titel')).toBeDefined()
  })

  it('rendert nichts, wenn geschlossen', () => {
    const { container } = render(
      <Dialog offen={false} titel="Titel" onSchliessen={vi.fn()}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    expect(screen.queryByText('Inhalt des Dialogs')).toBeNull()
    expect(container.querySelector('dialog')).toBeNull()
  })

  it('ruft onSchliessen beim Abbruchereignis, das der Browser bei Escape ausloest', () => {
    const onSchliessen = vi.fn()
    const { container } = render(
      <Dialog offen titel="Titel" onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    const dialogElement = container.querySelector('dialog')
    expect(dialogElement).not.toBeNull()

    // Ein echter Browser loest bei Escape auf einem modalen <dialog> zuerst
    // dieses 'cancel'-Ereignis aus und schliesst danach. Der Test schickt
    // genau dieses Ereignis los, nicht 'close' — 'close' feuert auch beim
    // programmatischen Schliessen und wuerde hier nichts Browserechtes pruefen.
    dialogElement?.dispatchEvent(new Event('cancel', { cancelable: true }))

    expect(onSchliessen).toHaveBeenCalledTimes(1)
  })
})
