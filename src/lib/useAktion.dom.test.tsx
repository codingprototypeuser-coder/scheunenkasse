import { act, render } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { describe, expect, it } from 'vitest'
import { useAktion } from './useAktion'

interface Stand {
  aktion: string | null
  ort: string
  erledigt: () => void
  zurueck: () => void
}

function Probe({ bei }: { bei: (stand: Stand) => void }) {
  const { aktion, erledigt } = useAktion(['tresor'] as const)
  const ort = useLocation()
  const navigate = useNavigate()
  bei({
    aktion,
    ort: ort.pathname + ort.search,
    erledigt,
    zurueck: () => void navigate(-1),
  })
  return null
}

function zeige(eintraege: string[], index?: number) {
  const stand: { aktuell: Stand | null } = { aktuell: null }
  render(
    <MemoryRouter initialEntries={eintraege} initialIndex={index}>
      <Probe bei={(neu) => (stand.aktuell = neu)} />
    </MemoryRouter>,
  )
  return () => stand.aktuell as Stand
}

describe('useAktion', () => {
  it('liefert die erlaubte Aktion', () => {
    expect(zeige(['/abschluss?aktion=tresor'])().aktion).toBe('tresor')
  })

  it('liefert null fuer einen unbekannten Wert', () => {
    expect(zeige(['/abschluss?aktion=unsinn'])().aktion).toBeNull()
  })

  it('entfernt nur den Parameter aktion', () => {
    const jetzt = zeige(['/abschluss?aktion=tresor&x=1'])
    act(() => jetzt().erledigt())
    expect(jetzt().ort).toBe('/abschluss?x=1')
    expect(jetzt().aktion).toBeNull()
  })

  it('ersetzt den Verlaufseintrag statt einen neuen anzulegen', () => {
    const jetzt = zeige(['/davor', '/abschluss?aktion=tresor'], 1)
    act(() => jetzt().erledigt())
    expect(jetzt().ort).toBe('/abschluss')
    act(() => jetzt().zurueck())
    expect(jetzt().ort).toBe('/davor')
  })
})
