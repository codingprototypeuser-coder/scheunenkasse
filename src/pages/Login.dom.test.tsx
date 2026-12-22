import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { Login } from './Login'
import { version } from '../../package.json'
import { NEUIGKEITEN } from '../hilfe/neuigkeiten'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import type { AuthPhase } from '../auth/authZustand'
import { AppError } from '../lib/errors'
import { installationAbfangen } from '../lib/installation'

function baue(
  anmelden: Sitzung['anmelden'] = () => Promise.resolve(),
  phase: AuthPhase = 'abgemeldet',
) {
  const sitzung: Sitzung = {
    phase,
    profil: null,
    email: null,
    profilFehler: null,
    anmelden,
    abmelden: () => Promise.resolve(),
    profilNeuLaden: vi.fn(),
  }

  render(
    <SitzungKontext.Provider value={sitzung}>
      <MemoryRouter initialEntries={['/anmelden']}>
        <Routes>
          <Route path="/anmelden" element={<Login />} />
          <Route path="/" element={<p>Startseite</p>} />
        </Routes>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

/** Tippt in ein Feld, so wie React es mitbekommt. */
function tippe(feld: HTMLElement, wert: string) {
  const setzer = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setzer?.call(feld, wert)
  feld.dispatchEvent(new Event('input', { bubbles: true }))
}

function ausfuellenUndSenden(anmeldename: string, passwort: string) {
  tippe(screen.getByLabelText('Anmeldename'), anmeldename)
  tippe(screen.getByLabelText('Passwort'), passwort)
  screen.getByRole('button', { name: 'Anmelden' }).click()
}

describe('Aufbau der Maske', () => {
  it('traegt die Ueberschrift Scheunenkasse', () => {
    // Der Rauchtest in e2e/smoke.spec.ts prueft genau diese Ueberschrift als
    // Beweis, dass React gemountet hat. Wird sie hier umbenannt, muss die
    // Zusicherung dort im selben Commit mit.
    baue()

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheunenkasse')
  })

  it('zeigt das Hauszeichen, haelt es aber aus der Sprachausgabe heraus', () => {
    // Das Zeichen steht unmittelbar ueber der h1 mit demselben Wort. Ohne
    // aria-hidden kaeme "Scheunenkasse, Ueberschrift Scheunenkasse" an.
    baue()

    expect(document.querySelector('svg[aria-hidden]')).not.toBeNull()
    expect(screen.queryAllByRole('img', { name: 'Scheunenkasse' })).toHaveLength(0)
  })

  it('bietet ein Anmeldename- und ein Passwortfeld mit Beschriftung', () => {
    baue()

    const name = screen.getByLabelText('Anmeldename')
    const passwort = screen.getByLabelText('Passwort')

    // type=text: Ein Nutzername ist keine Adresse; type=email wuerde
    // „Bernd123" schon im Browser abweisen. type=password verbirgt die
    // Eingabe vor den Umstehenden.
    expect(name.getAttribute('type')).toBe('text')
    expect(name.getAttribute('autocomplete')).toBe('username')
    expect(passwort.getAttribute('type')).toBe('password')
    expect(screen.getByText('Nutzername oder E-Mail-Adresse')).toBeDefined()
  })
})

describe('Absenden', () => {
  it('uebergibt die eingegebenen Zugangsdaten', async () => {
    const anmelden = vi.fn(() => Promise.resolve())
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'geheim')

    await waitFor(() =>
      expect(anmelden).toHaveBeenCalledWith('anna.tresen@example.org', 'geheim'),
    )
  })

  it('macht aus einem Nutzernamen die Kunstadresse, bevor anmelden gerufen wird (R4)', async () => {
    const anmelden = vi.fn(() => Promise.resolve())
    baue(anmelden)

    ausfuellenUndSenden('Bernd123', 'geheim')

    await waitFor(() =>
      expect(anmelden).toHaveBeenCalledWith('bernd123@konto.scheunenkasse.invalid', 'geheim'),
    )
  })

  it('zeigt bei einem unzulaessigen Anmeldenamen den Satz und ruft anmelden nicht', async () => {
    const anmelden = vi.fn(() => Promise.resolve())
    baue(anmelden)

    ausfuellenUndSenden('an dy', 'geheim')

    expect(
      await screen.findByText(
        'Der Anmeldename besteht aus 3 bis 32 Buchstaben, Ziffern, Punkten oder Bindestrichen.',
      ),
    ).toBeDefined()
    expect(anmelden).not.toHaveBeenCalled()
    // Die Maske bleibt frei: Der Nutzer korrigiert und schickt erneut.
    expect(screen.getByRole('button', { name: 'Anmelden' }).hasAttribute('disabled')).toBe(false)
  })

  it('sperrt die Schaltflaeche waehrend des Sendens', async () => {
    // Ohne die Sperre erzeugt ein doppelter Fingertipp am Tresen zwei
    // Anmeldeversuche und laeuft in die Ratenbegrenzung von GoTrue.
    let loesen: (() => void) | undefined
    const anmelden = vi.fn(() => new Promise<void>((r) => (loesen = r)))
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'geheim')

    const knopf = screen.getByRole('button', { name: /Anmelden|Anmeldung/ })
    await waitFor(() => expect(knopf.hasAttribute('disabled')).toBe(true))

    loesen?.()
    await waitFor(() => expect(anmelden).toHaveBeenCalledTimes(1))
  })
})

describe('Fehler', () => {
  it('zeigt den deutschen Satz und gibt die Maske wieder frei', async () => {
    const anmelden = vi.fn(() =>
      Promise.reject(
        new AppError('E-Mail-Adresse oder Passwort stimmt nicht.', {
          klasse: 'dauerhaft',
          code: 'invalid_credentials',
        }),
      ),
    )
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'falsch')

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(/E-Mail-Adresse oder Passwort/),
    )
    // Wieder bedienbar — sonst muesste man die Seite neu laden, um es noch
    // einmal zu versuchen.
    expect(screen.getByRole('button', { name: 'Anmelden' }).hasAttribute('disabled')).toBe(false)
  })

  it('raeumt den alten Fehler weg, BEVOR der zweite Versuch laeuft', async () => {
    // Der zweite Versuch haengt absichtlich. Loeste er sich sofort auf, wuerde
    // die Zusicherung erst nach der Antwort erreicht — und der Test koennte
    // nicht unterscheiden, ob der Fehler vor dem Absenden verschwindet oder
    // erst danach. Genau das ist aber die Aussage: Ein stehengebliebener
    // Fehler neben einer laufenden Anmeldung ist die widerspruechlichste
    // Ansicht, die eine Maske haben kann.
    let zweiterVersuch: (() => void) | undefined
    let ablehnen = true
    const anmelden = vi.fn(() =>
      ablehnen
        ? Promise.reject(
            new AppError('E-Mail-Adresse oder Passwort stimmt nicht.', { klasse: 'dauerhaft' }),
          )
        : new Promise<void>((r) => (zweiterVersuch = r)),
    )
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'falsch')
    await waitFor(() => expect(screen.getByRole('alert')).toBeDefined())

    ablehnen = false
    screen.getByRole('button', { name: 'Anmelden' }).click()

    // Im haengenden Zustand: Fehler weg, Schaltflaeche gesperrt.
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(screen.getByRole('button', { name: /Anmelden|Anmeldung/ }).hasAttribute('disabled')).toBe(
      true,
    )

    zweiterVersuch?.()
  })

  it('protokolliert die technische Ursache, ohne Zugangsdaten preiszugeben', async () => {
    // AppError.ursache traegt den englischen Rohtext, damit er nicht verloren
    // geht. Ohne diese Zeile ginge er es doch — im ganzen Quellbaum las ihn
    // niemand. Was NICHT hineingehoert, ist die eingegebene Adresse oder gar
    // das Passwort.
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const anmelden = vi.fn(() =>
      Promise.reject(
        new AppError('E-Mail-Adresse oder Passwort stimmt nicht.', {
          klasse: 'dauerhaft',
          code: 'invalid_credentials',
          status: 400,
          ursache: 'Invalid login credentials',
        }),
      ),
    )
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'geheim-und-privat')

    await waitFor(() => expect(warnung).toHaveBeenCalled())
    const protokoll = warnung.mock.calls.flat().map(String).join(' ')
    expect(protokoll).toMatch(/invalid_credentials/)
    expect(protokoll).toMatch(/Invalid login credentials/)
    expect(protokoll).not.toMatch(/geheim-und-privat/)
    expect(protokoll).not.toMatch(/anna.tresen@example.org/)
  })

  it('zeigt niemals einen englischen Rohtext', async () => {
    const anmelden = vi.fn(() => Promise.reject(new Error('Invalid login credentials')))
    baue(anmelden)

    ausfuellenUndSenden('anna.tresen@example.org', 'falsch')

    await waitFor(() => expect(screen.getByRole('alert')).toBeDefined())
    expect(screen.getByRole('alert').textContent).not.toMatch(/Invalid login credentials/)
  })
})

describe('bereits angemeldet', () => {
  // Login zeigt die Maske ausschliesslich in 'abgemeldet'. Jede andere Phase
  // bedeutet: Es gibt eine Sitzung — und was daraus folgt, entscheidet
  // RequireAuth an einer Stelle. Wuerde die Maske bei kein_profil oder
  // deaktiviert stehen bleiben, erreichte der Nutzer die erklaerende Ansicht
  // nie und probierte stattdessen Passwoerter durch.
  it.each(['bereit', 'profil_laedt', 'kein_profil', 'deaktiviert', 'profil_fehler'] as const)(
    'leitet in der Phase %s weiter statt die Maske zu zeigen',
    (phase) => {
      baue(() => Promise.resolve(), phase)

      expect(screen.getByText('Startseite')).toBeDefined()
      expect(screen.queryByLabelText('Passwort')).toBeNull()
    },
  )

  it('zeigt in laedt weder Maske noch Weiterleitung', () => {
    // 'laedt' heisst: Es ist noch nicht bekannt, ob eine Sitzung existiert.
    // Wuerde hier weitergeleitet, landete ein Abgemeldeter kurz auf einer
    // geschuetzten Route und wuerde von dort zurueckgeworfen — ein Flackern.
    baue(() => Promise.resolve(), 'laedt')

    expect(screen.queryByLabelText('Passwort')).toBeNull()
    expect(screen.queryByText('Startseite')).toBeNull()
  })
})

describe('Sichtbar-Schalter fuers Passwort (Befund D4)', () => {
  // Der Anlass war echt: Am 09.09.2026 scheiterte eine Anmeldung, und der
  // Nutzer konnte nicht nachsehen, was er getippt hatte. Auf einem Telefon
  // ist das der Normalfall — dort tippt niemand ein langes Passwort blind
  // richtig, und am Tresen steht ein Tablet.

  function schalter() {
    return screen.getByRole('button', { name: /Passwort (anzeigen|verbergen)/ })
  }

  it('zeigt das Passwort verborgen und den Schalter auf "anzeigen"', () => {
    baue()

    expect(screen.getByLabelText('Passwort').getAttribute('type')).toBe('password')
    expect(schalter().getAttribute('aria-label')).toBe('Passwort anzeigen')
  })

  it('traegt ein Symbol statt Text und behaelt trotzdem seinen Namen', () => {
    // Der haeufigste Fehler beim Umstieg von Text auf Symbol ist ein
    // NAMENLOSER Knopf: Der zugaengliche Name kam vorher aus dem Textinhalt,
    // und mit dem Symbol faellt er ersatzlos weg. Hier traegt ihn schon immer
    // aria-label, und dieser Fall haelt fest, dass das so bleibt — samt der
    // Bedingung, dass das SVG selbst KEINEN zweiten Namen beisteuert.
    baue()

    expect(schalter().textContent).toBe('')
    expect(schalter().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(schalter().getAttribute('aria-label')).toBe('Passwort anzeigen')
  })

  it('wechselt das Symbol mit dem Zustand', () => {
    // Verborgen steht das offene Auge ("klicken, um zu zeigen"), sichtbar das
    // durchgestrichene. Der Strich ist die Linie von 2,2 nach 22,22 — an ihr
    // laesst sich die Fassung unterscheiden, ohne das ganze Pfadwerk
    // abzuschreiben.
    baue()

    const strich = () => schalter().querySelector('path[d="M2 2 22 22"]')

    expect(strich()).toBeNull()
    fireEvent.click(schalter())
    expect(strich()).not.toBeNull()
    fireEvent.click(schalter())
    expect(strich()).toBeNull()
  })

  it('traegt KEIN aria-pressed, weil der Name selbst wechselt', () => {
    // Beides zusammen widerspricht sich: Der Name benennt die naechste
    // Handlung, aria-pressed den aktuellen Stand. Bei sichtbarem Passwort
    // saehe ein Screenreader "Passwort verbergen, gedrueckt" — und meldete
    // damit das Gegenteil dessen, was am Bildschirm steht. Die Anleitung des
    // W3C verlangt fuer einen Umschalter eine Beschriftung, die sich mit dem
    // Zustand NICHT aendert; wechselt sie doch, faellt aria-pressed weg.
    //
    // Der Auftrag vom 09.09.2026 hatte beides zusammen verlangt. Dieser Fall
    // haelt die Abweichung fest, damit sie niemand fuer ein Versehen haelt
    // und "nachbessert".
    baue()

    expect(schalter().hasAttribute('aria-pressed')).toBe(false)
    fireEvent.click(schalter())
    expect(schalter().hasAttribute('aria-pressed')).toBe(false)
  })

  it('schaltet auf Klartext um und wieder zurueck', () => {
    baue()

    fireEvent.click(schalter())

    expect(screen.getByLabelText('Passwort').getAttribute('type')).toBe('text')
    expect(schalter().getAttribute('aria-label')).toBe('Passwort verbergen')

    fireEvent.click(schalter())

    expect(screen.getByLabelText('Passwort').getAttribute('type')).toBe('password')
    expect(schalter().getAttribute('aria-label')).toBe('Passwort anzeigen')
  })

  it('behaelt das Getippte ueber den Wechsel hinweg', () => {
    // Der Umbau von <label>-umschliessend auf htmlFor/id koennte das Feld
    // beim Typwechsel neu erzeugen; dann waere das Passwort nach dem Klick
    // weg und der Schalter schlimmer als keiner.
    baue()

    tippe(screen.getByLabelText('Passwort'), 'geheim')
    fireEvent.click(schalter())

    expect((screen.getByLabelText('Passwort') as HTMLInputElement).value).toBe('geheim')
  })

  it('steht AUSSERHALB der Beschriftung', () => {
    // Ein <label> darf ausser seinem eigenen Bedienelement keinen weiteren
    // beschriftbaren Nachfahren enthalten, und ein <button> ist beschriftbar.
    // Umschloesse die Beschriftung beide, waere das Markup unzulaessig und der
    // zugaengliche Name des Feldes hiesse "Passwort Anzeigen".
    //
    // Die Faelle darueber faengt dieselbe Aenderung zwar mit ab — getippt
    // wird ueber getByLabelText('Passwort'), und das findet ein Feld mit
    // fremdem Namen nicht mehr (nachgestellt: zwei der Faelle fallen). Aber
    // sie faengt es NEBENBEI. Diese Zusicherung sagt es geradeheraus, damit
    // der Grund nicht in einem Fehlerbild ueber ein Textfeld untergeht.
    baue()

    expect(schalter().closest('label')).toBeNull()
    expect(screen.getByLabelText('Passwort').tagName).toBe('INPUT')
  })

  it('sendet das Formular nicht mit', () => {
    // Ein <button> ohne type ist in einem <form> ein Absendeknopf. Ohne
    // type="button" loeste jeder Blick aufs Passwort einen Anmeldeversuch
    // aus — und nach dem zweiten Fingertipp die Ratenbegrenzung von GoTrue.
    const anmelden = vi.fn(() => Promise.resolve())
    baue(anmelden)

    tippe(screen.getByLabelText('Anmeldename'), 'anna.tresen@example.org')
    tippe(screen.getByLabelText('Passwort'), 'geheim')
    fireEvent.click(schalter())

    expect(schalter().getAttribute('type')).toBe('button')
    expect(anmelden).not.toHaveBeenCalled()
  })

  it('bleibt ein Beruehrungsziel von 44 px (N-01)', () => {
    // Nur die KLASSE ist hier messbar — jsdom rechnet kein Layout. Der Wert
    // hinter dem Token steht in src/index.css (--spacing-touch: 2.75rem).
    // Dass die gebaute Regel ihn traegt, ist im erzeugten Stylesheet
    // nachgesehen (`.min-w-touch{min-width:var(--spacing-touch)}`) — NICHT
    // von scripts/css-touchziele.mjs: der prueft die 52-px-Regel der Kasse
    // gegen die 44er, nicht die Breite hier.
    baue()

    expect(schalter().className).toMatch(/\bmin-h-touch\b/)
    expect(schalter().className).toMatch(/\bmin-w-touch\b/)
  })
})

describe('Login auf der Buehne (Aussenseite)', () => {
  it('zeigt den Wartezustand schon auf der Buehne, damit beim Laden nichts aufblitzt', () => {
    baue(undefined, 'laedt')
    expect(screen.getByText('Anmeldung wird geprüft …')).toBeDefined()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheunenkasse')
  })

  it('betitelt die Formularspalte mit „Anmelden“ unterhalb des Schriftzugs', () => {
    baue()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheunenkasse')
    expect(screen.getByRole('heading', { level: 2, name: 'Anmelden' })).toBeDefined()
  })
})

describe('Passwort vergessen (Wortlaut)', () => {
  it('nennt den Weg per Mail, ohne Gedankenstrich und ohne den Admin als Codequelle', () => {
    baue()
    const link = screen.getByRole('link', { name: 'Neues Passwort per Mail' })
    const satz = link.closest('p')?.textContent?.replace(/\s+/g, ' ').trim()
    expect(satz).toBe('Passwort vergessen? Neues Passwort per Mail')
    expect(link.getAttribute('href')).toBe('/passwort-neu')
  })

  it('nimmt den schon getippten Anmeldenamen auf die Ruecksetzseite mit', async () => {
    function Ruecksetzprobe() {
      const zustand = useLocation().state as { anmeldename?: string } | null
      return <p>Ruecksetzseite: {zustand?.anmeldename ?? 'ohne Namen'}</p>
    }
    render(
      <SitzungKontext.Provider
        value={{
          phase: 'abgemeldet', profil: null, email: null, profilFehler: null,
          anmelden: () => Promise.resolve(), abmelden: () => Promise.resolve(), profilNeuLaden: vi.fn(),
        }}
      >
        <MemoryRouter initialEntries={['/anmelden']}>
          <Routes>
            <Route path="/anmelden" element={<Login />} />
            <Route path="/passwort-neu" element={<Ruecksetzprobe />} />
          </Routes>
        </MemoryRouter>
      </SitzungKontext.Provider>,
    )
    tippe(screen.getByLabelText('Anmeldename'), 'anna')
    fireEvent.click(screen.getByRole('link', { name: 'Neues Passwort per Mail' }))

    expect(await screen.findByText('Ruecksetzseite: anna')).toBeTruthy()
  })
})

describe('Versionsnummer (3.62)', () => {
  it('steht unter der Maske, also auch ohne Zugang lesbar', () => {
    baue()

    expect(screen.getByText(`Version ${version}`).textContent).toBe(`Version ${version}`)
  })
})

describe('Was ist neu (3.64)', () => {
  afterEach(() => window.localStorage.clear())

  it('zeigt den Hinweis mit den Punkten selbst, denn die Hilfe ist hier nicht erreichbar', () => {
    const neueste = NEUIGKEITEN.versionen[0]
    baue()

    const kasten = screen.getByRole('region', { name: `Neu in Version ${neueste?.version}` })
    expect(kasten.textContent).toContain(neueste?.punkte[0] ?? '')
    // Die Versionszeile bleibt hier Text, kein Link in die Hilfe.
    expect(screen.queryByRole('link', { name: /^Version / })).toBeNull()
  })

  it('gibt den Fokus nach „Gelesen“ weiter, statt ihn auf <body> fallen zu lassen', async () => {
    baue()
    const knopf = screen.getByRole('button', { name: 'Gelesen' })
    knopf.focus()

    fireEvent.click(knopf)

    // Hinter dem Kasten kommt nichts Bedienbares mehr; davor steht der Weg
    // zur Ruecksetzung (Spez 3.101). Der Installationsknopf dazwischen
    // erscheint in jsdom nicht (kein Installationsangebot).
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Neues Passwort per Mail' })))
  })
})

describe('Passwort vergessen (Spez 3.101)', () => {
  it('steht direkt unter der Maske, vor den Hinweisen', () => {
    baue()
    const weg = screen.getByRole('link', { name: 'Neues Passwort per Mail' })
    expect(document.querySelector('form')?.nextElementSibling?.contains(weg)).toBe(true)
    // 20 px Zeile und zweimal 12 px Polster: 44 px zum Antippen.
    expect([...weg.classList]).toEqual(expect.arrayContaining(['inline-block', 'py-3', '-my-3']))
  })
})

describe('Als App installieren (3.61)', () => {
  // Der Baustein selbst ist in src/components/Installationshinweis*.test.tsx
  // geprueft; hier nur, dass die Anmeldeseite ihn traegt. Mit dem echten
  // Stand aus src/lib/installation.ts, gefuettert mit einem Angebot.
  let abmelden: () => void = () => {}
  afterEach(() => abmelden())

  it('zeigt den Knopf, wenn der Browser anbietet', () => {
    abmelden = installationAbfangen(window)
    const angebot = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn(async () => {}),
      userChoice: new Promise(() => {}),
    })
    act(() => {
      window.dispatchEvent(angebot)
    })

    baue()

    expect(screen.getByRole('button', { name: 'Als App installieren' })).toBeDefined()
  })

  it('zeigt ohne Angebot keinen Knopf', () => {
    abmelden = installationAbfangen(window)

    baue()

    expect(screen.queryByRole('button', { name: 'Als App installieren' })).toBeNull()
  })
})
