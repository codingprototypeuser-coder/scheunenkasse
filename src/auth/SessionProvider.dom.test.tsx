import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'

// Der einzige Ort, an dem der echte Client ersetzt wird. src/lib/supabase.ts
// wirft beim Auswerten des Moduls ohne gesetzte Umgebung — ohne diesen Mock
// waere der Test lokal gruen und in der CI rot.
//
// vi.hoisted ist noetig, nicht Geschmack: vi.mock wird an den Dateianfang
// gehoben, also VOR jede gewoehnliche Konstante. Eine Fabrik, die eine solche
// Konstante nennt, scheitert mit "Cannot access before initialization".
const H = vi.hoisted(() => {
  type Hoerer = (ereignis: string, sitzung: unknown) => void

  const zustand = {
    hoerer: [] as Hoerer[],
    abbestellt: 0,
    profilAbfragen: [] as string[],
    profilAntwort: { data: null as unknown, error: null as unknown, status: 200 },
    anmeldeAntwort: { error: null as unknown },
    anmeldeDaten: null as { email?: string; password?: string } | null,
    abmeldeAntwort: { error: null as unknown },
    abmeldeOptionen: [] as unknown[],
    // Bremst die Profilabfrage an, damit der Zwischenzustand beobachtbar ist.
    // Ohne sie loest sich das Versprechen noch innerhalb desselben
    // act-Durchlaufs auf, und 'profil_laedt' waere nie zu sehen.
    profilBremsen: false,
    // Ein Aufloeser JE Abfrage. Der globale Schalter oben kann immer nur alle
    // Abfragen gemeinsam anhalten — fuer einen Wettlauf braucht der Test aber
    // genau die zweite Antwort vor der ersten.
    einzeln: false,
    aufloeser: [] as ((a: unknown) => void)[],
  }

  const fakeSupabase = {
    auth: {
      onAuthStateChange(rueckruf: Hoerer) {
        zustand.hoerer.push(rueckruf)
        return {
          data: {
            subscription: {
              unsubscribe() {
                zustand.abbestellt += 1
              },
            },
          },
        }
      },
      signInWithPassword: (daten: { email?: string; password?: string }) => {
        zustand.anmeldeDaten = daten
        return Promise.resolve(zustand.anmeldeAntwort)
      },
      signOut: (optionen?: unknown) => {
        zustand.abmeldeOptionen.push(optionen)
        // Bildet auth-js 2.112.4 nach: _signOut ruft removeCurrentSession()
        // und feuert SIGNED_OUT AUCH dann, wenn der Serveraufruf scheitert —
        // nachgelesen in GoTrueClient.js (_signOut) und _removeSession.
        // Lokal ist der Nutzer also abgemeldet, nur die serverseitige
        // Sperrung der Sitzung ist offen.
        queueMicrotask(() => {
          for (const h of zustand.hoerer) h('SIGNED_OUT', null)
        })
        return Promise.resolve(zustand.abmeldeAntwort)
      },
    },
    from(_tabelle: string) {
      return {
        select() {
          return {
            eq(_spalte: string, wert: string) {
              zustand.profilAbfragen.push(wert)
              return {
                abortSignal(_signal: AbortSignal) {
                  return {
                    maybeSingle: () =>
                      new Promise<typeof zustand.profilAntwort>((aufloesen) => {
                        zustand.aufloeser.push(aufloesen as (a: unknown) => void)
                        if (!zustand.profilBremsen && !zustand.einzeln) {
                          aufloesen(zustand.profilAntwort)
                        }
                      }),
                  }
                },
              }
            },
          }
        },
      }
    },
  }

  return { zustand, fakeSupabase }
})

vi.mock('../lib/supabase', () => ({ supabase: H.fakeSupabase }))

import { SessionProvider } from './SessionProvider'
import { useSession } from './useSession'

const ANNA = { user: { id: 'anna-id', email: 'anna.tresen@example.org' } }
const BERND = { user: { id: 'bernd-id', email: 'bernd.gesperrt@example.org' } }

const PROFIL_ANNA = { id: 'p-anna', anzeigename: 'Anna', rolle: 'benutzer', aktiv: true }
const PROFIL_BERND = { id: 'p-bernd', anzeigename: 'Bernd', rolle: 'benutzer', aktiv: true }

const ANTWORT = (profil: unknown) => ({ data: profil, error: null, status: 200 })

/** Meldet, was das Gate entschieden hat — mehr braucht der Test nicht. */
function Sonde() {
  const sitzung = useSession()
  return (
    <>
      <span data-testid="phase">{sitzung.phase}</span>
      <span data-testid="name">{sitzung.profil?.anzeigename ?? '—'}</span>
      <span data-testid="email">{sitzung.email ?? '—'}</span>
      <span data-testid="fehler">{sitzung.profilFehler?.message ?? '—'}</span>
      <span data-testid="klasse">{sitzung.profilFehler?.klasse ?? '—'}</span>
      <button onClick={() => void sitzung.abmelden()}>Abmelden</button>
    </>
  )
}

function aufbauen() {
  return render(
    <SessionProvider>
      <Sonde />
    </SessionProvider>,
  )
}

/** Ein Auth-Ereignis so zustellen, wie supabase-js es zustellt. */
async function ereignis(name: string, sitzung: unknown) {
  await act(async () => {
    for (const h of H.zustand.hoerer) h(name, sitzung)
  })
}

const phase = () => screen.getByTestId('phase').textContent

beforeEach(() => {
  H.zustand.hoerer = []
  H.zustand.abbestellt = 0
  H.zustand.profilAbfragen = []
  H.zustand.profilAntwort = { data: PROFIL_ANNA, error: null, status: 200 }
  H.zustand.anmeldeAntwort = { error: null }
  H.zustand.anmeldeDaten = null
  H.zustand.profilBremsen = false
  H.zustand.einzeln = false
  H.zustand.aufloeser = []
  H.zustand.abmeldeAntwort = { error: null }
  H.zustand.abmeldeOptionen = []
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Stufe 1 — die Sitzung', () => {
  it('zeigt laedt, bevor supabase-js die gespeicherte Sitzung gemeldet hat', () => {
    aufbauen()

    // Ohne diese Phase blitzt bei jedem Seitenaufruf die Anmeldemaske auf,
    // obwohl der Nutzer angemeldet ist (F-04).
    expect(phase()).toBe('laedt')
  })

  it('geht bei INITIAL_SESSION ohne Sitzung auf abgemeldet', async () => {
    aufbauen()

    await ereignis('INITIAL_SESSION', null)

    expect(phase()).toBe('abgemeldet')
  })

  it('bestellt den Kanal beim Abbau wieder ab', () => {
    aufbauen().unmount()

    expect(H.zustand.abbestellt).toBe(1)
  })
})

describe('Stufe 2 — das Profil', () => {
  it('geht ueber profil_laedt nach bereit und kennt den Anzeigenamen', async () => {
    aufbauen()

    await ereignis('INITIAL_SESSION', ANNA)

    await waitFor(() => expect(phase()).toBe('bereit'))
    expect(screen.getByTestId('name').textContent).toBe('Anna')
    expect(screen.getByTestId('email').textContent).toBe('anna.tresen@example.org')
  })

  it('meldet kein_profil, wenn keine Zeile kommt', async () => {
    H.zustand.profilAntwort = { data: null, error: null, status: 200 }
    aufbauen()

    await ereignis('INITIAL_SESSION', ANNA)

    await waitFor(() => expect(phase()).toBe('kein_profil'))
  })

  it('meldet deaktiviert bei aktiv = false', async () => {
    H.zustand.profilAntwort = { data: { ...PROFIL_ANNA, aktiv: false }, error: null, status: 200 }
    aufbauen()

    await ereignis('INITIAL_SESSION', BERND)

    await waitFor(() => expect(phase()).toBe('deaktiviert'))
  })

  it('meldet profil_fehler bei einer gescheiterten Abfrage', async () => {
    H.zustand.profilAntwort = { data: null, error: { message: 'Failed to fetch' }, status: 0 }
    aufbauen()

    await ereignis('INITIAL_SESSION', ANNA)

    await waitFor(() => expect(phase()).toBe('profil_fehler'))
  })

  it('reicht den deutschen Satz und die Klasse des Fehlers unveraendert durch', async () => {
    // Die Phase allein sagt nichts darueber, WAS auf dem Bildschirm landet.
    // Wird der fertige AppError aus ladeNutzerProfil ein zweites Mal
    // uebersetzt, faellt er ohne Status auf 'dauerhaft' und den Ersatztext
    // "Der Vorgang wurde vom Server abgelehnt." — aus einem Netzproblem wird
    // eine Meldung, die den Nutzer den Admin rufen laesst statt das WLAN zu
    // pruefen.
    H.zustand.profilAntwort = { data: null, error: { message: 'Failed to fetch' }, status: 0 }
    aufbauen()

    await ereignis('INITIAL_SESSION', ANNA)

    await waitFor(() => expect(phase()).toBe('profil_fehler'))
    expect(screen.getByTestId('fehler').textContent).toMatch(/Netzverbindung/)
    expect(screen.getByTestId('klasse').textContent).toBe('netz')
  })
})

describe('Wettlauf zweier Profilabfragen', () => {
  it('laesst eine ueberholte Antwort die gueltige nicht verdraengen', async () => {
    // Zwei Tabs am selben Tablet: In Tab 1 haengt Annas Profilabfrage im
    // schwachen WLAN, waehrend ueber den BroadcastChannel von supabase-js
    // bereits Bernds Anmeldung eintrifft. Bernds Antwort ist zuerst da.
    //
    // Verdraengt Annas verspaetete Antwort danach das gueltige Ergebnis,
    // passt der Schluessel beim Rendern nicht mehr, die Phase faellt auf
    // 'profil_laedt' zurueck — und bleibt dort, weil sich die Abhaengigkeiten
    // des Effekts nicht geaendert haben. In dieser Phase zeigt RequireAuth nur
    // die Wartezeile ohne jede Schaltflaeche: Die Kasse ist bis zum Neuladen
    // tot.
    H.zustand.einzeln = true
    aufbauen()

    await ereignis('INITIAL_SESSION', ANNA)
    await ereignis('SIGNED_OUT', null)
    await ereignis('SIGNED_IN', BERND)

    expect(H.zustand.profilAbfragen).toEqual(['anna-id', 'bernd-id'])

    await act(async () => H.zustand.aufloeser[1]?.(ANTWORT(PROFIL_BERND)))
    await waitFor(() => expect(phase()).toBe('bereit'))

    // Annas ueberholte Antwort trifft ein.
    await act(async () => H.zustand.aufloeser[0]?.(ANTWORT(PROFIL_ANNA)))

    expect(phase()).toBe('bereit')
    expect(screen.getByTestId('name').textContent).toBe('Bernd')
  })
})

describe('die beiden Fallstricke aus dem Plan', () => {
  it('laedt das Profil bei einem Token-Refresh NICHT erneut', async () => {
    aufbauen()
    await ereignis('INITIAL_SESSION', ANNA)
    await waitFor(() => expect(phase()).toBe('bereit'))

    // Neues Sitzungsobjekt, gleiche Nutzerkennung — genau das liefert
    // supabase-js stuendlich. Haengt der Effekt am Sitzungsobjekt statt an der
    // Kennung, laedt die Anwendung jede Stunde grundlos neu.
    await ereignis('TOKEN_REFRESHED', { user: { ...ANNA.user } })

    await waitFor(() => expect(phase()).toBe('bereit'))
    expect(H.zustand.profilAbfragen).toEqual(['anna-id'])
  })

  it('laedt das Profil bei einem Nutzerwechsel sehr wohl erneut', async () => {
    aufbauen()
    await ereignis('INITIAL_SESSION', ANNA)
    await waitFor(() => expect(phase()).toBe('bereit'))

    await ereignis('SIGNED_IN', BERND)

    await waitFor(() => expect(H.zustand.profilAbfragen).toEqual(['anna-id', 'bernd-id']))
  })
})

describe('Abmelden (F-04)', () => {
  it('vergisst das Profil, statt es bei der naechsten Anmeldung wiederzuverwenden', async () => {
    // Der gefaehrliche Fall: Derselbe Nutzer meldet sich erneut an. Bleibt das
    // Ergebnis der vorigen Sitzung liegen, passt sein Schluessel wieder, und
    // die Anwendung zeigt sofort 'bereit' — mit dem ALTEN Profil, bevor die
    // neue Abfrage zurueck ist. Wurde der Nutzer zwischenzeitlich gesperrt,
    // steht ihm fuer einen Wimpernschlag die Kasse offen (F-03).
    aufbauen()
    await ereignis('INITIAL_SESSION', ANNA)
    await waitFor(() => expect(phase()).toBe('bereit'))

    await ereignis('SIGNED_OUT', null)
    expect(phase()).toBe('abgemeldet')

    // Die zweite Abfrage haengt, damit der Zwischenzustand sichtbar bleibt.
    H.zustand.profilBremsen = true
    await ereignis('SIGNED_IN', ANNA)

    expect(phase()).toBe('profil_laedt')
  })


  it('faellt auf abgemeldet zurueck und gibt den Namen des Vorgaengers frei', async () => {
    aufbauen()
    await ereignis('INITIAL_SESSION', ANNA)
    await waitFor(() => expect(phase()).toBe('bereit'))

    await act(async () => {
      screen.getByRole('button', { name: 'Abmelden' }).click()
    })

    await waitFor(() => expect(phase()).toBe('abgemeldet'))
    expect(screen.getByTestId('name').textContent).toBe('—')
  })

  it('meldet ausdruecklich global ab, also auf allen Geraeten (Spezifikation 3.66)', async () => {
    // Die Vorgabe von auth-js ist heute schon 'global'. Ausdruecklich steht
    // es trotzdem da: Nach einer Ruecksetzung soll eine fremde Sitzung nicht
    // davon abhaengen, dass die Bibliothek ihre Vorgabe behaelt.
    aufbauen()
    await ereignis('INITIAL_SESSION', ANNA)
    await waitFor(() => expect(phase()).toBe('bereit'))

    await act(async () => {
      screen.getByRole('button', { name: 'Abmelden' }).click()
    })

    expect(H.zustand.abmeldeOptionen).toEqual([{ scope: 'global' }])
  })
})

describe('Abmelden bei gestoerter Verbindung', () => {
  it('protokolliert das gescheiterte serverseitige Abmelden, statt es zu verschlucken', async () => {
    // auth-js loescht die Sitzung lokal und feuert SIGNED_OUT auch im
    // Fehlerfall — der Nutzer ist am Geraet abgemeldet. Was still scheitert,
    // ist die Sperrung der Sitzung am Server: Der Refresh-Token kann auf einem
    // anderen Geraet weiterleben. Das ist folgenarm genug fuer die Konsole und
    // zu folgenreich fuer gar nichts.
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {})
    H.zustand.abmeldeAntwort = {
      error: { message: 'Failed to fetch', status: 0, name: 'AuthRetryableFetchError' },
    }

    aufbauen()
    await ereignis('INITIAL_SESSION', ANNA)
    await waitFor(() => expect(phase()).toBe('bereit'))

    await act(async () => {
      screen.getByRole('button', { name: 'Abmelden' }).click()
    })

    // Lokal abgemeldet — das leistet auth-js selbst.
    await waitFor(() => expect(phase()).toBe('abgemeldet'))
    // Und der Fehler ist nicht verschwunden.
    await waitFor(() => expect(warnung).toHaveBeenCalled())
    expect(String(warnung.mock.calls[0]?.[0])).toMatch(/Abmelden/)
  })
})

describe('Anmelden', () => {
  it('schneidet Leerraum aus der E-Mail-Adresse, nicht aus dem Passwort', async () => {
    // Tastaturen auf Mobilgeraeten setzen hinter die Adresse gern ein
    // Leerzeichen. GoTrue vergleicht buchstaeblich und antwortet dann mit
    // invalid_credentials — ein Fehler, den am Tresen niemand findet.
    // Das Passwort bleibt unangetastet: Ein Leerzeichen darin ist ein Zeichen
    // wie jedes andere und darf nicht stillschweigend verschwinden.
    function Anmelder() {
      const { anmelden } = useSession()
      return <button onClick={() => void anmelden('  anna.tresen@example.org  ', ' geheim ')}>Los</button>
    }

    render(
      <SessionProvider>
        <Anmelder />
      </SessionProvider>,
    )
    await act(async () => {
      screen.getByRole('button', { name: 'Los' }).click()
    })

    await waitFor(() =>
      expect(H.zustand.anmeldeDaten).toEqual({
        email: 'anna.tresen@example.org',
        password: ' geheim ',
      }),
    )
  })

  it('reicht einen abgelehnten Versuch als deutschen Satz weiter', async () => {
    H.zustand.anmeldeAntwort = {
      error: { message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' },
    }

    let ergebnis: unknown
    function Anmelder() {
      const { anmelden } = useSession()
      return (
        <button
          onClick={() => {
            void anmelden('anna.tresen@example.org', 'falsch').catch((f: unknown) => {
              ergebnis = f
            })
          }}
        >
          Los
        </button>
      )
    }

    render(
      <SessionProvider>
        <Anmelder />
      </SessionProvider>,
    )
    await act(async () => {
      screen.getByRole('button', { name: 'Los' }).click()
    })

    await waitFor(() => expect(ergebnis).toBeDefined())
    expect((ergebnis as Error).message).toMatch(/E-Mail-Adresse oder Passwort/)
  })
})

describe('useSession ausserhalb des Providers', () => {
  it('wirft einen erklaerenden Fehler statt undefined zu liefern', () => {
    // Ohne diese Pruefung ist der Folgefehler ein "cannot read property of
    // undefined" irgendwo tief in einer Komponente.
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => render(<Sonde />)).toThrow(/SessionProvider/)
  })
})
