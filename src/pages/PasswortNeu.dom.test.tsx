import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { useState } from 'react'
import { PasswortNeu } from './PasswortNeu'
import {
  bestaetigeAdresseMitCode,
  fordereRuecksetzungAn,
  loeseCodeEin,
  setzeNeuesPasswort,
} from '../auth/passwort'
import { anmeldeFehler } from '../auth/anmeldeFehler'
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
  fordereRuecksetzungAn: vi.fn(),
  loeseCodeEin: vi.fn(),
  bestaetigeAdresseMitCode: vi.fn(),
  setzeNeuesPasswort: vi.fn(),
}))

/** Zeigt an, wohin weitergeleitet wurde UND welchen Satz die Seite mitgab. */
function Anmeldeprobe() {
  const ort = useLocation()
  const zustand = ort.state as { hinweis?: string } | null
  return <p>Anmeldeseite: {zustand?.hinweis ?? 'ohne Satz'}</p>
}

function baue(
  phase: AuthPhase = 'abgemeldet',
  abmelden: Sitzung['abmelden'] = () => Promise.resolve(),
  eintrag: string | { pathname: string; state: unknown } = '/passwort-neu',
) {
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
      <MemoryRouter initialEntries={[eintrag]}>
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
  vi.mocked(fordereRuecksetzungAn).mockResolvedValue(undefined)
  vi.mocked(loeseCodeEin).mockResolvedValue(undefined)
  vi.mocked(bestaetigeAdresseMitCode).mockResolvedValue(undefined)
  vi.mocked(setzeNeuesPasswort).mockResolvedValue(undefined)
})

afterEach(() => {
  // Das Fragment steht in der echten Adresszeile von jsdom, nicht im
  // MemoryRouter; ohne diese Zeile wanderte es in den naechsten Test.
  window.history.replaceState(null, '', '/')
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

  it('meldet ein zu kurzes Passwort, bevor der Code verbraucht ist (3.67)', async () => {
    baue()
    // Elf Zeichen: eines zu wenig. Mit dem Einloesen waere der Code weg, und
    // der Nutzer muesste einen neuen anfordern, nur weil das Passwort kurz war.
    ausfuellenUndSenden('andy', '12345678', 'elf-zeichen')
    await waitFor(() => {
      expect(screen.getByText('Das Passwort ist zu kurz. Es braucht mindestens 12 Zeichen.')).toBeTruthy()
    })
    expect(screen.getByText('Passwort nicht geändert')).toBeTruthy()
    expect(loeseCodeEin).not.toHaveBeenCalled()
    expect(setzeNeuesPasswort).not.toHaveBeenCalled()
  })

  it('zaehlt wie GoTrue in UTF-8-Bytes: elf Zeichen mit Umlauten reichen', async () => {
    baue()
    // Elf Zeichen, aber 14 Bytes (drei Umlaute bzw. Eszett je zwei). GoTrue zaehlt mit Go
    // len() Bytes und nimmt das an; die Vorpruefung darf es nicht abweisen.
    const passwort = 'Grüße-Bär12'
    expect(passwort.length).toBe(11)
    expect(new TextEncoder().encode(passwort).length).toBeGreaterThanOrEqual(12)
    ausfuellenUndSenden('andy', '12345678', passwort)
    await waitFor(() => expect(loeseCodeEin).toHaveBeenCalled())
    expect(screen.queryByText('Das Passwort ist zu kurz. Es braucht mindestens 12 Zeichen.')).toBeNull()
  })

  it('weist elf ASCII-Zeichen (elf Bytes) weiter ab', async () => {
    baue()
    const passwort = 'elf-zeichen'
    expect(new TextEncoder().encode(passwort).length).toBe(11)
    ausfuellenUndSenden('andy', '12345678', passwort)
    await waitFor(() => {
      expect(screen.getByText('Das Passwort ist zu kurz. Es braucht mindestens 12 Zeichen.')).toBeTruthy()
    })
    expect(loeseCodeEin).not.toHaveBeenCalled()
  })

  it('laesst ein Passwort mit genau 12 Zeichen durch', async () => {
    baue()
    ausfuellenUndSenden('andy', '12345678', 'zwoelf-zeich')
    await waitFor(() => expect(setzeNeuesPasswort).toHaveBeenCalledWith('zwoelf-zeich'))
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

  it('bestaetigt die Adresse zwischen Einloesen und Setzen, mit der Sitzung aus dem Code', async () => {
    baue()
    ausfuellenUndSenden('andy', '12345678', 'ein-langes-passwort')

    await waitFor(() => expect(setzeNeuesPasswort).toHaveBeenCalled())
    expect(bestaetigeAdresseMitCode).toHaveBeenCalledWith('12345678')
    const [einloesen] = vi.mocked(loeseCodeEin).mock.invocationCallOrder
    const [bestaetigen] = vi.mocked(bestaetigeAdresseMitCode).mock.invocationCallOrder
    const [setzen] = vi.mocked(setzeNeuesPasswort).mock.invocationCallOrder
    expect(einloesen).toBeLessThan(bestaetigen ?? 0)
    expect(bestaetigen).toBeLessThan(setzen ?? 0)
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
    expect(bestaetigeAdresseMitCode).not.toHaveBeenCalled()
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
    ausfuellenUndSenden('andy', '12345678', 'ein-langes-passwort')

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

    ausfuellenUndSenden('andy', '12345678', 'ein-langes-passwort')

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

describe('PasswortNeu — vorbelegt aus dem Mail-Link und der Anmeldeseite', () => {
  it('fuellt Name und Code aus dem Fragment und raeumt es danach aus der Adresszeile', () => {
    window.history.replaceState(null, '', '/passwort-neu#name=anna&code=12345678')
    baue()

    expect((screen.getByLabelText('Anmeldename') as HTMLInputElement).value).toBe('anna')
    expect((screen.getByLabelText('Rücksetzcode') as HTMLInputElement).value).toBe('12345678')
    expect(window.location.hash).toBe('')
    expect(window.location.href).not.toContain('#')
    expect(window.location.pathname).toBe('/passwort-neu')
  })

  it('uebernimmt einen kaputten Code nicht und stuerzt dabei nicht ab', () => {
    window.history.replaceState(null, '', '/passwort-neu#code=12ab')
    baue()

    expect((screen.getByLabelText('Rücksetzcode') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Anmeldename') as HTMLInputElement).value).toBe('')
    expect(window.location.hash).toBe('')
  })

  it('kommt mit einem leeren Namen im Fragment zurecht', () => {
    window.history.replaceState(null, '', '/passwort-neu#name=&code=87654321')
    baue()

    expect((screen.getByLabelText('Anmeldename') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Rücksetzcode') as HTMLInputElement).value).toBe('87654321')
  })

  it('nimmt den auf der Anmeldeseite getippten Namen mit', () => {
    baue('abgemeldet', undefined, { pathname: '/passwort-neu', state: { anmeldename: 'bernd' } })

    expect((screen.getByLabelText('Anmeldename') as HTMLInputElement).value).toBe('bernd')
  })
})

describe('PasswortNeu — Code per Mail schicken', () => {
  const SATZ = 'Ist für diesen Namen eine bestätigte Adresse hinterlegt, kommt gleich eine Mail mit Code.'

  function knopf() {
    return screen.getByRole('button', { name: /Code per Mail schicken|Neuer Code in/ })
  }

  afterEach(() => {
    vi.useRealTimers()
  })

  it('ist kein Absendeknopf, damit Enter im Formular weiter das Passwort setzt', () => {
    baue()
    expect(screen.getByRole('button', { name: 'Code per Mail schicken' }).getAttribute('type')).toBe('button')
  })

  it('fragt mit der Kunstadresse nach einem Code und zeigt den Satz fuer jeden Namen', async () => {
    baue()
    tippe(screen.getByLabelText('Anmeldename'), 'Anna')
    fireEvent.click(screen.getByRole('button', { name: 'Code per Mail schicken' }))

    expect(await screen.findByText(SATZ)).toBeTruthy()
    expect(fordereRuecksetzungAn).toHaveBeenCalledWith('anna@konto.scheunenkasse.invalid')
    expect(loeseCodeEin).not.toHaveBeenCalled()
  })

  it('weist einen unmoeglichen Namen ab, ohne den Server zu fragen', async () => {
    baue()
    tippe(screen.getByLabelText('Anmeldename'), 'ab')
    fireEvent.click(screen.getByRole('button', { name: 'Code per Mail schicken' }))

    expect(await screen.findByText(/3 bis 32 Buchstaben/)).toBeTruthy()
    expect(fordereRuecksetzungAn).not.toHaveBeenCalled()
    expect(screen.queryByText(SATZ)).toBeNull()
  })

  it('zeigt denselben Satz auch bei der Drossel (429), ohne Fehlerkasten', async () => {
    vi.mocked(fordereRuecksetzungAn).mockRejectedValue(
      anmeldeFehler({ name: 'AuthApiError', message: 'rate limit', status: 429, code: 'over_email_send_rate_limit' }),
    )
    baue()
    tippe(screen.getByLabelText('Anmeldename'), 'anna')
    fireEvent.click(screen.getByRole('button', { name: 'Code per Mail schicken' }))

    expect(await screen.findByText(SATZ)).toBeTruthy()
    expect(screen.queryByText(/Zu viele Anforderungen/)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(knopf().textContent).toMatch(/Neuer Code in \d+ s/)
  })

  it('nennt bei fehlendem Netz den Grund statt des Satzes und sperrt nicht', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(fordereRuecksetzungAn).mockRejectedValue(
      anmeldeFehler({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 }),
    )
    baue()
    tippe(screen.getByLabelText('Anmeldename'), 'anna')
    fireEvent.click(screen.getByRole('button', { name: 'Code per Mail schicken' }))

    expect(await screen.findByText(/Bitte die Netzverbindung prüfen/)).toBeTruthy()
    expect(screen.queryByText(SATZ)).toBeNull()
    expect(knopf().textContent).toBe('Code per Mail schicken')
    expect(knopf().getAttribute('aria-disabled')).toBeNull()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('sperrt sich danach 60 s mit sichtbarem Countdown und gibt sich dann wieder frei', async () => {
    vi.useFakeTimers()
    baue()
    tippe(screen.getByLabelText('Anmeldename'), 'anna')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Code per Mail schicken' }))
    })

    expect(screen.getByText(SATZ)).toBeTruthy()
    expect(knopf().textContent).toBe('Neuer Code in 60 s')
    expect(knopf().getAttribute('aria-disabled')).toBe('true')

    act(() => { vi.advanceTimersByTime(1000) })
    expect(knopf().textContent).toBe('Neuer Code in 59 s')

    // Gesperrt heisst: ein zweiter Tipp fragt nicht noch einmal.
    fireEvent.click(knopf())
    expect(fordereRuecksetzungAn).toHaveBeenCalledTimes(1)

    act(() => { vi.advanceTimersByTime(59_000) })
    expect(knopf().textContent).toBe('Code per Mail schicken')
    expect(knopf().getAttribute('aria-disabled')).toBeNull()
  })

  it('behaelt den Fokus auf dem Knopf, statt ihn auf <body> fallen zu lassen', async () => {
    baue()
    tippe(screen.getByLabelText('Anmeldename'), 'anna')
    const k = screen.getByRole('button', { name: 'Code per Mail schicken' })
    k.focus()
    fireEvent.click(k)

    await screen.findByText(SATZ)
    expect(knopf().hasAttribute('disabled')).toBe(false)
    expect(document.activeElement).toBe(knopf())
  })
})

describe('PasswortNeu — Wortlaut', () => {
  it('sagt, woher der Code kommt, und was tun, wenn keine Mail kommt', () => {
    baue()
    expect(screen.getByText('Den Code schickt dir die App per Mail. Er gilt eine Stunde.')).toBeTruthy()
    expect(screen.getByText('Keine Mail bekommen? Schau im Spam-Ordner nach oder frag einen Admin.')).toBeTruthy()
    expect(screen.queryByText(/gibt ein Admin heraus/)).toBeNull()
  })
})
