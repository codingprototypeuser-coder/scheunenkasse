import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { useState } from 'react'
import { PasswortNeu } from './PasswortNeu'
import { loeseCodeEin, setzeNeuesPasswort } from '../auth/passwort'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import type { AuthPhase } from '../auth/authZustand'
import { AppError } from '../lib/errors'

/**
 * MIT FABRIK, NICHT ALS AUTOMOCK. Ein `vi.mock(pfad)` ohne Fabrik importiert
 * das Originalmodul, um die Form des Ersatzes daraus abzuleiten — und
 * src/auth/passwort.ts zieht den supabase-Einzelclient nach, der beim
 * Auswerten WIRFT, wenn die Umgebung fehlt (Absicht, siehe lib/supabase.ts).
 * Lokal faellt das nicht auf, weil .env.local existiert; in der CI gibt es
 * keine, und die Datei scheiterte dort beim Laden.
 */
vi.mock('../auth/passwort', () => ({
  loeseCodeEin: vi.fn(),
  setzeNeuesPasswort: vi.fn(),
}))

/** Zeigt an, wohin weitergeleitet wurde UND welchen Satz die Seite mitgab. */
function Anmeldeprobe() {
  const ort = useLocation()
  const zustand = ort.state as { hinweis?: string } | null
  return <p>Anmeldeseite: {zustand?.hinweis ?? 'ohne Satz'}</p>
}

function baue(phase: AuthPhase = 'abgemeldet', abmelden: Sitzung['abmelden'] = () => Promise.resolve()) {
  const sitzung: Sitzung = {
    phase,
    profil: null,
    email: null,
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    abmelden,
    profilNeuLaden: vi.fn(),
  }

  render(
    <SitzungKontext.Provider value={sitzung}>
      <MemoryRouter initialEntries={['/passwort-neu']}>
        <Routes>
          <Route path="/passwort-neu" element={<PasswortNeu />} />
          <Route path="/anmelden" element={<Anmeldeprobe />} />
        </Routes>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

function tippe(feld: HTMLElement, wert: string) {
  const setzer = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setzer?.call(feld, wert)
  feld.dispatchEvent(new Event('input', { bubbles: true }))
}

function ausfuellenUndSenden(name: string, code: string, passwort: string) {
  tippe(screen.getByLabelText('Anmeldename'), name)
  tippe(screen.getByLabelText('Rücksetzcode'), code)
  tippe(screen.getByLabelText('Neues Passwort'), passwort)
  screen.getByRole('button', { name: 'Passwort setzen' }).click()
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(loeseCodeEin).mockResolvedValue(undefined)
  vi.mocked(setzeNeuesPasswort).mockResolvedValue(undefined)
})

describe('PasswortNeu — Zugang', () => {
  it('weist bei bestehender Sitzung ab, statt sie still zu ersetzen', () => {
    baue('bereit')
    expect(screen.getByText('Es ist noch jemand angemeldet')).toBeTruthy()
    expect(screen.queryByLabelText('Rücksetzcode')).toBeNull()
  })

  it('bietet dabei den Ausweg an, statt in eine Sackgasse zu fuehren', () => {
    const abmelden = vi.fn(() => Promise.resolve())
    baue('bereit', abmelden)
    screen.getByRole('button', { name: 'Abmelden und fortfahren' }).click()
    expect(abmelden).toHaveBeenCalledTimes(1)
  })

  it('zeigt die Maske, wenn niemand angemeldet ist', () => {
    baue()
    expect(screen.getByLabelText('Rücksetzcode')).toBeTruthy()
  })
})

describe('PasswortNeu — Eingabe', () => {
  it('weist einen unmoeglichen Anmeldenamen ab, ohne den Server zu fragen', async () => {
    baue()
    ausfuellenUndSenden('ab', '12345678', 'ein-langes-passwort')
    await waitFor(() => {
      expect(screen.getByText('Passwort nicht geändert')).toBeTruthy()
    })
    expect(loeseCodeEin).not.toHaveBeenCalled()
  })

  it('macht aus dem Nutzernamen die Kunstadresse, bevor der Code eingeloest wird', async () => {
    baue()
    ausfuellenUndSenden('Andy', '12345678', 'ein-langes-passwort')
    await waitFor(() => {
      expect(loeseCodeEin).toHaveBeenCalledWith('andy@konto.scheunenkasse.invalid', '12345678')
    })
  })

  it('holt am Telefon das Ziffernfeld und bietet den Code aus der Zwischenablage an', () => {
    baue()
    const feld = screen.getByLabelText('Rücksetzcode')
    expect(feld.getAttribute('inputMode')).toBe('numeric')
    expect(feld.getAttribute('autocomplete')).toBe('one-time-code')
  })
})

describe('PasswortNeu — der Ablauf', () => {
  it('loest ein, setzt das Passwort, meldet ab und leitet mit dem Satz weiter', async () => {
    const abmelden = vi.fn(() => Promise.resolve())
    baue('abgemeldet', abmelden)
    ausfuellenUndSenden('andy', '12345678', 'ein-langes-passwort')

    await waitFor(() => {
      expect(screen.getByText(/Anmeldeseite:/)).toBeTruthy()
    })
    expect(setzeNeuesPasswort).toHaveBeenCalledWith('ein-langes-passwort')
    // Abgemeldet wird ueber den Sitzungskontext, nicht mit einem eigenen
    // signOut — das Geraet am Tresen gehoert oft einem anderen.
    expect(abmelden).toHaveBeenCalled()
    expect(screen.getByText(/Das Passwort wurde geändert/)).toBeTruthy()
  })

  it('setzt das Passwort NUR nach erfolgreichem Einloesen', async () => {
    vi.mocked(loeseCodeEin).mockRejectedValue(new AppError('Der Rücksetzcode stimmt nicht.', { klasse: 'dauerhaft' }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    baue()
    ausfuellenUndSenden('andy', '00000000', 'ein-langes-passwort')

    await waitFor(() => {
      expect(screen.getByText('Der Rücksetzcode stimmt nicht.')).toBeTruthy()
    })
    expect(setzeNeuesPasswort).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  /**
   * DIE ZUSICHERUNG, WEGEN DER DIE SEITE BEIDE SCHRITTE IN EINEM ABSENDEN TUT.
   *
   * loeseCodeEin erzeugt eine vollwertige Sitzung. Scheitert danach das
   * Setzen, waere der Nutzer angemeldet, waehrend das ALTE Passwort weiter
   * gilt — ein offenes Fenster, das niemand bemerkt.
   */
  it('verwirft die Sitzung, wenn das Setzen nach dem Einloesen scheitert', async () => {
    vi.mocked(setzeNeuesPasswort).mockRejectedValue(
      new AppError('Das Passwort ist zu kurz. Es braucht mindestens 12 Zeichen.', { klasse: 'dauerhaft' }),
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const abmelden = vi.fn(() => Promise.resolve())
    baue('abgemeldet', abmelden)
    ausfuellenUndSenden('andy', '12345678', 'kurz')

    await waitFor(() => {
      expect(screen.getByText(/mindestens 12 Zeichen/)).toBeTruthy()
    })
    expect(abmelden).toHaveBeenCalledTimes(1)
    // Und gerade NICHT weitergeleitet: Der Nutzer soll den Satz lesen.
    expect(screen.queryByText(/Anmeldeseite:/)).toBeNull()
    warn.mockRestore()
  })

  it('gibt die Schaltflaeche nach einem Fehler wieder frei', async () => {
    vi.mocked(loeseCodeEin).mockRejectedValue(new AppError('Fehlgeschlagen.', { klasse: 'dauerhaft' }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    baue()
    ausfuellenUndSenden('andy', '1', 'ein-langes-passwort')

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Passwort setzen' }).hasAttribute('disabled')).toBe(false)
    })
    warn.mockRestore()
  })

  it('protokolliert weder Code noch Passwort in der Konsole', async () => {
    vi.mocked(loeseCodeEin).mockRejectedValue(new AppError('Fehlgeschlagen.', { klasse: 'dauerhaft' }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    baue()
    ausfuellenUndSenden('andy', '87654321', 'geheimes-passwort')

    await waitFor(() => expect(warn).toHaveBeenCalled())
    const ausgabe = warn.mock.calls.flat().join(' ')
    expect(ausgabe).not.toContain('87654321')
    expect(ausgabe).not.toContain('geheimes-passwort')
    warn.mockRestore()
  })
})


/**
 * DER FALL, DEN EIN GEMOCKTES AUTH-MODUL NICHT VON SELBST ZEIGT.
 *
 * verifyOtp meldet SIGNED_IN, BEVOR loeseCodeEin zurueckkehrt — die Phase
 * verlaesst also mitten im Absenden `abgemeldet`. Hier wird genau das
 * nachgestellt: Ein Provider, dessen Phase der Aufruf selbst umschaltet.
 */
describe('PasswortNeu — die Sitzung entsteht mitten im Absenden', () => {
  function baueMitWechsel(setzePasswort: () => Promise<void>) {
    function Huelle() {
      const [phase, setPhase] = useState<AuthPhase>('abgemeldet')

      // Genau die Reihenfolge des echten Ablaufs: erst die Sitzung, dann das
      // Setzen des Passworts.
      vi.mocked(loeseCodeEin).mockImplementation(() => {
        setPhase('bereit')
        return Promise.resolve()
      })
      vi.mocked(setzeNeuesPasswort).mockImplementation(setzePasswort)
      const sitzung: Sitzung = {
        phase, profil: null, email: null, profilFehler: null,
        anmelden: () => Promise.resolve(),
        abmelden: () => { setPhase('abgemeldet'); return Promise.resolve() },
        profilNeuLaden: vi.fn(),
      }
      return (
        <SitzungKontext.Provider value={sitzung}>
          <MemoryRouter initialEntries={['/passwort-neu']}>
            <Routes>
              <Route path="/passwort-neu" element={<PasswortNeu />} />
              <Route path="/anmelden" element={<Anmeldeprobe />} />
            </Routes>
          </MemoryRouter>
        </SitzungKontext.Provider>
      )
    }
    render(<Huelle />)
  }

  it('zeigt NICHT die Warnung „Es ist noch jemand angemeldet", waehrend abgesendet wird', async () => {
    let loeseSetzen: () => void = () => {}
    baueMitWechsel(() => new Promise<void>((r) => { loeseSetzen = () => r() }))

    ausfuellenUndSenden('andy', '12345678', 'ein-langes-passwort')

    // Die Sitzung steht jetzt, das Passwort noch nicht. Genau hier stand vor
    // der Korrektur die Warnung samt Abmeldeknopf.
    await waitFor(() => expect(setzeNeuesPasswort).toHaveBeenCalled())
    expect(screen.queryByText('Es ist noch jemand angemeldet')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abmelden und fortfahren' })).toBeNull()
    expect(screen.getByLabelText('Rücksetzcode')).toBeTruthy()

    await act(async () => { loeseSetzen() })
    await waitFor(() => expect(screen.getByText(/Anmeldeseite:/)).toBeTruthy())
  })

  it('zeigt den Fehlersatz, wenn das Setzen scheitert — und nicht die Warnung', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    baueMitWechsel(() =>
      Promise.reject(new AppError('Das Passwort ist zu kurz. Es braucht mindestens 12 Zeichen.', { klasse: 'dauerhaft' })),
    )

    ausfuellenUndSenden('andy', '12345678', 'kurz')

    await waitFor(() => expect(screen.getByText(/mindestens 12 Zeichen/)).toBeTruthy())
    expect(screen.queryByText('Es ist noch jemand angemeldet')).toBeNull()
    // Die Sitzung wurde verworfen, die Maske steht wieder bereit.
    expect(screen.getByLabelText('Rücksetzcode')).toBeTruthy()
    warn.mockRestore()
  })
})

describe('PasswortNeu auf der Buehne (Aussenseite)', () => {
  it('bleibt die Ueberschrift der Seite; der Schriftzug steht daneben, ohne Ueberschrift zu sein', () => {
    baue()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Passwort neu setzen')
    expect(screen.getByText('Scheunenkasse')).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'Scheunenkasse' })).toBeNull()
  })

  it('stellt auch die Rueckfrage an eine bestehende Sitzung auf die Buehne', () => {
    baue('bereit')
    expect(screen.getByText('Es ist noch jemand angemeldet')).toBeDefined()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Passwort neu setzen')
    expect(screen.getByText('Scheunenkasse')).toBeDefined()
  })

  it('zeigt den Wartezustand schon auf der Buehne', () => {
    baue('laedt')
    expect(screen.getByText('Anmeldung wird geprüft …')).toBeDefined()
    expect(screen.getByText('Scheunenkasse')).toBeDefined()
  })
})

describe('Passwort setzen (Betonung)', () => {
  it('ist der Hauptknopf der Seite, wie „Anmelden“ auf der Anmeldung', () => {
    baue()
    // Nur die Klasse, nicht die Farbe: jsdom rechnet kein Stylesheet. Dass
    // bg-primaer der Hauptknopf ist, sagt Knopf.tsx.
    expect(screen.getByRole('button', { name: 'Passwort setzen' }).className).toContain('bg-primaer')
  })
})
