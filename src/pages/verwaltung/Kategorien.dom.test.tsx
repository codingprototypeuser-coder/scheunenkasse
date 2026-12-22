import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Kategorien } from './Kategorien'
import { ladeKategorien, loescheKategorie, speichereKategorie } from '../../data/kategorie'
import type { Kategorie } from '../../data/kategorie'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { pruefeZeilenschalter, telefonrollen } from '../../test/zeilenschalter'

/**
 * Geprueft wird die SEITE, nicht PostgREST: Das Datenmodul ist ersetzt und
 * antwortet kontrolliert; seine eigenen Tests stehen in
 * src/data/kategorie.test.ts.
 *
 * Der Client ist ein beliebiges Objekt (Ruling R17). Die Seite bekommt ihn als
 * Prop und importiert ihn nicht — src/lib/supabase.ts wirft beim Auswerten des
 * Moduls ohne Umgebung, und ein Import zoege diesen Wurf hierher.
 *
 * Bewusst OHNE SitzungKontext.Provider, anders als Shell.dom.test.tsx: Diese
 * Maske liest die Sitzung nicht. Ein Rahmen, den die Komponente nicht braucht,
 * waere eine Behauptung ueber ihre Abhaengigkeiten, die nicht stimmt. Den
 * MemoryRouter braucht sie dagegen seit Spezifikation 3.28: Der Seitenzweck
 * unter der Ueberschrift traegt einen Link in die Hilfe.
 */
vi.mock('../../data/kategorie')

const CLIENT = {} as Kassenclient

const BIER: Kategorie = { id: 'k-bier', bezeichnung: 'Bier', sortierung: 10, aktiv: true }
const WEIN: Kategorie = { id: 'k-wein', bezeichnung: 'Wein', sortierung: 20, aktiv: false }

const LEERZUSTAND = /Noch keine Gruppe angelegt/
/** Ruling R78 — derselbe Satz wie in der Artikelmaske. */
const GANZZAHL_SATZ = 'Bitte eine ganze Zahl wie 12 eingeben.'

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeKategorien).mockResolvedValue([])
  vi.mocked(speichereKategorie).mockResolvedValue(BIER)
  vi.mocked(loescheKategorie).mockResolvedValue(undefined)
})

function baue() {
  render(
    <MemoryRouter>
      <Kategorien client={CLIENT} />
    </MemoryRouter>,
  )
}

/** Rendert und wartet, bis der erste Ladevorgang durch ist. */
async function baueMitListe(liste: Kategorie[]) {
  vi.mocked(ladeKategorien).mockResolvedValue(liste)
  baue()
  await screen.findByRole('table')
}

describe('Kategorien — Leerzustand', () => {
  it('sagt im leeren Formular, warum „Speichern“ grau ist (Spez 3.105)', async () => {
    baue()
    fireEvent.click((await screen.findAllByRole('button', { name: /^(Neu|.*anlegen)$/ }))[0]!)
    const feld = screen.getByLabelText('Bezeichnung')
    expect(feld.getAttribute('aria-describedby')).toBe(screen.getByText('Bitte eine Bezeichnung eintragen.').id)
    fireEvent.change(feld, { target: { value: 'Probe' } })
    expect(screen.queryByText('Bitte eine Bezeichnung eintragen.')).toBeNull()
  })

  it('zeigt den Satz und den Knopf zum Anlegen, statt einer leeren Flaeche', async () => {
    baue()

    expect(await screen.findByText('Gruppen ordnen die Kacheln an der Kasse.')).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Noch keine Gruppe angelegt' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Gruppe anlegen' })).toBeDefined()
    // Keine Tabelle mit null Zeilen daneben — der Leerzustand ersetzt sie.
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('Kategorien — Zweck der Seite', () => {
  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    baue()

    await waitFor(() => screen.getByRole('heading', { level: 2, name: 'Gruppen' }))
    expect(screen.getByText(/Die Reiter der Kasse:/).textContent).toMatch(/die Reihenfolge am Tresen\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=kategorien#kategorien')
  })
})

describe('Kategorien — Liste', () => {
  it('zeigt jede Kategorie mit ihren Werten und keinen Leerzustand', async () => {
    await baueMitListe([BIER, WEIN])

    expect(screen.getByText('Bier')).toBeDefined()
    expect(screen.getByText('Wein')).toBeDefined()
    expect(screen.getByText('10')).toBeDefined()
    expect(screen.getByText('20')).toBeDefined()
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })
})

describe('Kategorien — Ladefehler', () => {
  it('zeigt den Satz des AppError und KEINE leere Tabelle', async () => {
    // Der Fehler ist einer, wie ihn ladeKategorien tatsaechlich wirft: ein
    // AppError mit deutschem Satz, Klasse 'netz' und OHNE SK-Code. Seit
    // Ruling R25 reicht zuAppError so einen Fehler unveraendert durch, und
    // der Satz kommt genau so an der Seite an — vorher wurde er unterwegs
    // durch "Der Vorgang wurde vom Server abgelehnt." ersetzt.
    vi.mocked(ladeKategorien).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )
    baue()

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(
      /Keine Verbindung zum Server\. Bitte die Netzverbindung prüfen\./,
    )
    // Die drei Zusicherungen, die eine Stoerung von "noch nichts angelegt"
    // unterscheiden. Ohne sie saehen beide Zustaende gleich aus.
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('Kategorien — Loeschen', () => {
  it('fragt mit dem Namen zurueck, bevor irgendetwas geloescht wird', async () => {
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))

    expect(await screen.findByText('Gruppe „Bier“ wirklich löschen?')).toBeDefined()
    expect(loescheKategorie).not.toHaveBeenCalled()
  })

  it('loescht bei Abbruch nichts', async () => {
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Gruppe „Bier“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))

    await waitFor(() =>
      expect(screen.queryByText('Gruppe „Bier“ wirklich löschen?')).toBeNull(),
    )
    expect(loescheKategorie).not.toHaveBeenCalled()
    expect(screen.getByText('Bier')).toBeDefined()
  })

  // Ohne diesen Fall waere "Abbruch loescht nichts" auch dann gruen, wenn die
  // Maske ueberhaupt nie loeschen wuerde.
  it('loescht nach Bestaetigung und laedt die Liste neu', async () => {
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Gruppe „Bier“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    await waitFor(() => expect(loescheKategorie).toHaveBeenCalledWith(CLIENT, 'k-bier'))
    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))
  })

  it('zeigt den Satz des Datenmoduls unveraendert, wenn das Loeschen scheitert', async () => {
    vi.mocked(loescheKategorie).mockRejectedValue(
      new AppError('Zu dieser Gruppe gehören noch Getränke. Ordnen Sie sie zuerst um.', {
        klasse: 'dauerhaft',
        code: '23503',
      }),
    )
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Gruppe „Bier“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(
      /Zu dieser Gruppe gehören noch Getränke\. Ordnen Sie sie zuerst um\./,
    )
    // Die Zeile bleibt stehen — geloescht wurde ja nichts.
    expect(screen.getByText('Bier')).toBeDefined()
  })
})

describe('Kategorien — Anlegen und Aendern', () => {
  it('schickt beim Anlegen die Werte OHNE Kennung', async () => {
    // Ruling R5: Die Kennung vergibt die Datenbank. Schickt die Maske eine
    // mit, antwortet Postgres mit 42501 — auch fuer eine Verwalterin.
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereKategorie).toHaveBeenCalled())
    const werte = vi.mocked(speichereKategorie).mock.calls[0]?.[1]
    expect(werte).not.toHaveProperty('id')
    expect(werte).toEqual({ bezeichnung: 'Limonade', sortierung: 0, aktiv: true })
    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))
  })

  it('schickt beim Aendern die Kennung im Filter mit', async () => {
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier bearbeiten' }))
    fireEvent.change(await screen.findByLabelText('Bezeichnung'), {
      target: { value: 'Bier vom Fass' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereKategorie).toHaveBeenCalledWith(CLIENT, {
        id: 'k-bier',
        bezeichnung: 'Bier vom Fass',
        sortierung: 10,
        aktiv: true,
      }),
    )
  })

  it('laesst ein leeres Pflichtfeld nicht abschicken', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    const speichern = screen.getByRole('button', { name: 'Speichern' })
    expect(speichern.hasAttribute('disabled')).toBe(true)

    // Leerzeichen sind kein Name.
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: '   ' } })
    expect(speichern.hasAttribute('disabled')).toBe(true)

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    expect(speichern.hasAttribute('disabled')).toBe(false)
  })

  it('zeigt den Satz des Datenmoduls und laesst die Eingabe stehen, wenn das Speichern scheitert', async () => {
    vi.mocked(speichereKategorie).mockRejectedValue(
      new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Bier' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Diesen Namen gibt es schon\./)
    // Das Formular bleibt offen und behaelt die Eingabe — sonst muesste alles
    // noch einmal getippt werden.
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Bier')
  })
})

describe('Kategorien — Ladezustand und Wiederholen', () => {
  it('sagt waehrend des Ladens, worauf gewartet wird', async () => {
    // Eine leere Flaeche waehrend des Ladens ist laut CLAUDE.md ein Fehler:
    // Niemand kann sie von "nichts gefunden" oder "kaputt" unterscheiden.
    vi.mocked(ladeKategorien).mockReturnValue(new Promise(() => {}))
    baue()

    expect(await screen.findByText('Die Gruppen werden geladen …')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })

  it('laedt nach einem Ladefehler auf Knopfdruck erneut', async () => {
    vi.mocked(ladeKategorien).mockRejectedValue(
      new AppError('Die Gruppen konnten nicht gelesen werden.', { klasse: 'netz' }),
    )
    baue()
    await screen.findByRole('alert')

    vi.mocked(ladeKategorien).mockResolvedValue([BIER])
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    expect(await screen.findByRole('table')).toBeDefined()
    expect(ladeKategorien).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('Kategorien — der Dialog waehrend des Speicherns', () => {
  it('laesst sich nicht schliessen, solange gespeichert wird — sonst faellt der Fehlersatz unter den Tisch', async () => {
    // Der Ablauf, der ohne Sperre still scheitert: Der Dialog wird geschlossen,
    // waehrend das Speichern laeuft; danach setzt der Rueckruf den Fehlersatz,
    // aber es gibt kein Element mehr, das ihn zeigt. CLAUDE.md: "Nie stilles
    // Scheitern."
    let ablehnen: ((grund: unknown) => void) | undefined
    vi.mocked(speichereKategorie).mockReturnValue(
      new Promise((_, zurueckweisen) => {
        ablehnen = zurueckweisen
      }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    const abbrechen = screen.getByRole('button', { name: 'Abbrechen' })
    await waitFor(() => expect(abbrechen.hasAttribute('disabled')).toBe(true))
    fireEvent.click(abbrechen)

    // Und ueber Escape ebenso wenig. Gemessen wird, was hier ehrlich messbar
    // ist: dass der Dialog dem Abbruch WIDERSPRICHT. Ob der Browser dem
    // folgt, kann jsdom nicht zeigen — die Nachruestung in
    // src/test/setupDom.ts schliesst nach 'cancel' gar nicht erst selbst.
    // Was passiert, wenn er NICHT folgt, steht im Test darunter.
    const abbruch = new Event('cancel', { cancelable: true })
    document.querySelector('dialog')?.dispatchEvent(abbruch)
    expect(abbruch.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog')).toBeDefined()

    ablehnen?.(new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Diesen Namen gibt es schon\./)
    // Und danach wieder bedienbar.
    expect(screen.getByRole('button', { name: 'Abbrechen' }).hasAttribute('disabled')).toBe(false)
  })
  it('nimmt das Veto nach einem gescheiterten Speichern zurueck — Escape geht wieder', async () => {
    // Die Gegenprobe zum Fall darueber: `schliessbar={!speichert}` muss auch
    // wieder auf true gehen. Bliebe das Veto stehen, waere der Dialog nach
    // einem Fehler nur noch ueber "Abbrechen" zu verlassen — die Tastatur
    // liefe ins Leere, ohne dass irgendetwas sichtbar scheiterte.
    vi.mocked(speichereKategorie).mockRejectedValue(
      new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await screen.findByRole('alert')

    // WARUM DIESER ABBRUCH IN EINEM waitFor STEHT (Flackern, gemessen am
    // 05.09.2026 unter Last, 3 Ausfaelle in 14 Laeufen, je Maske einer): Der
    // Zustandswechsel kommt aus einem Versprechen und damit von
    // AUSSERHALB von act(). React malt den Fehlersatz in einem Durchlauf, den
    // `findByRole('alert')` ueber einen MutationObserver sieht — die Referenz
    // `schliessbarRef` in Dialog.tsx zieht dagegen erst ein Effekt nach, und
    // unter Last liegen die beiden auseinander. Ohne die Wiederholung misst
    // die Zusicherung gelegentlich noch das alte Veto ("expected true to be
    // false"). Jeder Versuch ist folgenlos: Ein abgelehntes 'cancel'
    // schliesst nichts, und der erste angenommene beendet die Schleife.
    await waitFor(() => {
      const abbruch = new Event('cancel', { cancelable: true })
      document.querySelector('dialog')?.dispatchEvent(abbruch)
      expect(abbruch.defaultPrevented).toBe(false)
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // Und der Satz geht mit: Er handelte von einem Vorgang, den die Nutzerin
    // gerade abgebrochen hat.
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('raeumt den Fehlersatz weg, wenn der Dialog danach von Hand geschlossen wird', async () => {
    // Sonst springt der Kasten aus dem Dialog auf die Seite und bleibt dort
    // stehen, obwohl die Nutzerin den Vorgang gerade abgebrochen hat — eine
    // Meldung ueber etwas, das niemand mehr versucht.
    vi.mocked(speichereKategorie).mockRejectedValue(
      new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('zeigt den Fehlersatz auf der SEITE, wenn der Browser das Veto uebergeht', async () => {
    // Das Sicherheitsnetz aus Ruling R30: Browser halten das Veto nicht
    // absolut (ein zweites Escape ohne Nutzeraktivierung dazwischen
    // schliesst trotzdem). Dann gibt es den Dialog nicht mehr, in dem der
    // Satz stehen sollte — er gehoert dann auf die Seite. Ohne das waere
    // genau hier wieder ein stiller Pfad.
    let ablehnen: ((grund: unknown) => void) | undefined
    vi.mocked(speichereKategorie).mockReturnValue(
      new Promise((_, zurueckweisen) => {
        ablehnen = zurueckweisen
      }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    // So, wie ein Browser wider das Veto schliesst: Das Element ist zu, und
    // 'close' meldet es.
    const dialogElement = document.querySelector('dialog')
    dialogElement?.removeAttribute('open')
    if (dialogElement !== null) fireEvent(dialogElement, new Event('close'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    ablehnen?.(new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Diesen Namen gibt es schon\./)
  })
})

describe('Kategorien — Anlegen aus der gefuellten Liste, Schalter und Sortierung', () => {
  it('legt auch ueber den Knopf "Neu" ohne Kennung an', async () => {
    // Der Leerzustandsknopf und der Knopf in der Kopfzeile sind zwei
    // verschiedene Elemente; nur einer von beiden war bisher gemessen.
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Neu' }))
    fireEvent.change(await screen.findByLabelText('Bezeichnung'), {
      target: { value: 'Limonade' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereKategorie).toHaveBeenCalled())
    const werte = vi.mocked(speichereKategorie).mock.calls[0]?.[1]
    expect(werte).not.toHaveProperty('id')
    expect(werte).toEqual({ bezeichnung: 'Limonade', sortierung: 0, aktiv: true })
  })

  it('faerbt das Aktiv-Kaestchen mit der Hausfarbe (Befund T3)', async () => {
    // Siehe Lieferanten.dom.test.tsx: ohne `accent-color` zeichnet iOS sein
    // eigenes Blau. Geprueft wird die Klasse, nicht die Farbe.
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier bearbeiten' }))

    expect((await screen.findByLabelText('Aktiv')).className).toMatch(/\baccent-primaer\b/)
  })

  it('reicht ein ausgeschaltetes Aktiv als false durch', async () => {
    // Eine Kategorie stillzulegen, ohne sie zu loeschen, ist der einzige Weg
    // an Artikeln vorbei, die noch auf sie verweisen.
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier bearbeiten' }))
    fireEvent.click(await screen.findByLabelText('Aktiv'))
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereKategorie).toHaveBeenCalledWith(CLIENT, {
        id: 'k-bier',
        bezeichnung: 'Bier',
        sortierung: 10,
        aktiv: false,
      }),
    )
  })

  it('schickt die Sortierung als Zahl, nicht als Zeichenkette', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.change(screen.getByLabelText('Sortierung'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereKategorie).toHaveBeenCalledWith(CLIENT, {
        bezeichnung: 'Limonade',
        sortierung: 12,
        aktiv: true,
      }),
    )
  })

  it('macht aus einem leeren Sortierfeld die Vorbelegung 0 statt NaN', async () => {
    // Number.parseInt('') ist NaN, und NaN wuerde als JSON zu null werden —
    // die Spalte ist not null, das ergaebe ein 23502 mit Ersatztext statt
    // einer brauchbaren Zahl.
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.change(screen.getByLabelText('Sortierung'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereKategorie).toHaveBeenCalledWith(CLIENT, {
        bezeichnung: 'Limonade',
        sortierung: 0,
        aktiv: true,
      }),
    )
  })

  it('nimmt auch eine negative Sortierung an — die Grenze zieht die Datenbank', async () => {
    // Ruling R62: Der Leser ist vorzeichenneutral. `sortierung` traegt in
    // 20260903010000_stammdaten.sql:34 KEINE Bedingung; ein Minus ist dort
    // erlaubt und bleibt es.
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.change(screen.getByLabelText('Sortierung'), { target: { value: '-5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereKategorie).toHaveBeenCalledWith(CLIENT, {
        bezeichnung: 'Limonade',
        sortierung: -5,
        aktiv: true,
      }),
    )
  })
})

describe('Kategorien — das Sortierfeld (Befund N6, Rulings R62 und R78)', () => {
  /**
   * Vorher las diese Maske die Sortierung mit einem blossen
   * `Number.parseInt`, NaN wurde zu 0. "1e2" ergab damit 1 — ein Browser
   * nimmt die Schreibweise im Zahlenfeld an, gespeichert wurde die falsche
   * Zahl, und nichts scheiterte dabei.
   */
  it('blockiert das Speichern bei „1e2" in der Sortierung und zeigt den Satz', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.change(screen.getByLabelText('Sortierung'), { target: { value: '1e2' } })
    // ABSICHTLICH OHNE blur: Die Eingabetaste im Feld schickt ebenfalls ab,
    // und ein Klick auf Speichern loest in jsdom kein Verlassen aus. Wer nur
    // beim Verlassen pruefte, schriebe hier still die 1.
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(await screen.findByText(GANZZAHL_SATZ)).toBeDefined()
    await waitFor(() => expect(speichereKategorie).not.toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Speichern' }).hasAttribute('disabled')).toBe(true)
    expect((screen.getByLabelText('Sortierung') as HTMLInputElement).value).toBe('1e2')
  })

  it('meldet den Satz an seinem Feld und nimmt ihn nach der Korrektur zurueck', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    const feld = screen.getByLabelText('Sortierung') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '2.5' } })
    fireEvent.blur(feld)

    // Ruling R33: Der Satz braucht eine Kennung, damit das Feld ueber
    // aria-describedby auf IHN zeigen kann.
    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toBe(GANZZAHL_SATZ)
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    expect(meldung.getAttribute('id')).not.toBeNull()
    expect(feld.getAttribute('aria-describedby')).toBe(meldung.getAttribute('id'))

    fireEvent.change(feld, { target: { value: '30' } })

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(feld.getAttribute('aria-invalid')).toBe('false')
    expect(feld.getAttribute('aria-describedby')).toBeNull()
  })

  it('traegt keinen Satz aus dem abgebrochenen Formular ins naechste', async () => {
    // DER SATZ GEHOERT ZUM VORGANG und verschwindet mit ihm — dieselbe Regel,
    // nach der schliesseFormular() auch den Speicherfehler raeumt und nach der
    // die Artikelmaske ihre zwei Schreibfehler UND ihre fuenf Feldfehler
    // gemeinsam zuruecksetzt (formularfehlerZuruecksetzen in Artikel.tsx,
    // dessen Kopfkommentar sie so aufzaehlt) — sieben Marken, aber nicht
    // sieben Felder. Was hier gemessen wird, ist die
    // ZUSICHERUNG dahinter: Im frisch geoeffneten Formular steht nichts mehr
    // vom vorigen, und "Speichern" ist nicht ueber einen unsichtbaren
    // Sortierfehler gesperrt.
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    const feld = screen.getByLabelText('Sortierung') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '1e2' } })
    fireEvent.blur(feld)
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Gruppe anlegen' }))
    await screen.findByLabelText('Sortierung')

    expect(screen.queryByRole('alert')).toBeNull()
    expect((screen.getByLabelText('Sortierung') as HTMLInputElement).value).toBe('0')
    // Und der Knopf ist frei, sobald eine Bezeichnung dasteht: Ein
    // stehengebliebener Sortierfehler sperrte ihn, ohne dass irgendwo stuende,
    // warum.
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    expect(screen.getByRole('button', { name: 'Speichern' }).hasAttribute('disabled')).toBe(false)
  })

  /**
   * BEFUND #10 (Ruling R99): "2." ist die haeufigste Zwischeneingabe
   * ueberhaupt — wer "2.5" tippen will, tippt sie unterwegs. In einem
   * <input type="number"> ist der WERT dabei die leere Zeichenkette, waehrend
   * im Feld weiter "2." steht (am 05.09.2026 mit einer Probe in diesem
   * Projekt nachgemessen). Die Maske hielt das fuer ein geleertes Feld und
   * nahm ihre Ruecklage: gespeichert wurde Sortierung 0 — ohne Satz, ohne
   * Markierung, ohne dass irgendetwas scheiterte.
   */
  it('blockiert das Speichern bei „2.“ in der Sortierung und zeigt den Satz', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    const feld = screen.getByLabelText('Sortierung') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '2.' } })
    fireEvent.blur(feld)
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    // Zuerst das Schweigen der RPC — und im roten Lauf nennt genau diese
    // Zeile die Zahl, die stattdessen gespeichert wurde.
    expect(vi.mocked(speichereKategorie).mock.calls[0]?.[1]).toBeUndefined()
    await waitFor(() => expect(speichereKategorie).not.toHaveBeenCalled())
    expect(await screen.findByText(GANZZAHL_SATZ)).toBeDefined()
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    // Und die Eingabe bleibt stehen: Wer sich vertippt hat, soll sehen, was
    // er getippt hat.
    expect(feld.value).toBe('2.')

    // KLEIN 6: pinnt das ATTRIBUT. Ohne noValidate spraeche der Browser mit
    // seiner eigenen Blase vor dem Haussatz (Ruling R99). Den EFFEKT kann
    // jsdom hier nicht mehr zeigen — seit R99 traegt kein Feld dieses
    // Formulars ein required, pattern, min oder step, es gibt also nichts
    // mehr, was der Browser beanstanden koennte; das misst die Handabnahme.
    expect(
      (screen.getByRole('dialog').querySelector('form') as HTMLFormElement).noValidate,
    ).toBe(true)
  })

  it('liest „ 12 “ mit Leerzeichen als 12 (Ruling R114)', async () => {
    // Ein Textfeld liefert den ROHTEXT; beim Einfuegen oder per Autofill
    // kommen Leerzeichen mit. Das Zahlenfeld tat das nie — ohne Trim waere
    // " 12 " seit Ruling R99 ein Haussatz fuer eine Eingabe, die jeder als 12
    // liest.
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    const feld = screen.getByLabelText('Sortierung') as HTMLInputElement
    fireEvent.change(feld, { target: { value: ' 12 ' } })
    fireEvent.blur(feld)

    // Kein Satz beim Verlassen: Der Leser des Feldes trimmt selbst.
    expect(screen.queryByText(GANZZAHL_SATZ)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereKategorie).toHaveBeenCalledWith(CLIENT, {
        bezeichnung: 'Limonade',
        sortierung: 12,
        aktiv: true,
      }),
    )
  })
})

describe('Kategorien — was nach dem Erfolg passiert', () => {
  it('schliesst den Dialog nach erfolgreichem Anlegen', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Gruppe anlegen' }))
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Limonade' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('schliesst den Dialog nach erfolgreichem Bearbeiten', async () => {
    await baueMitListe([BIER])
    fireEvent.click(screen.getByRole('button', { name: 'Bier bearbeiten' }))
    fireEvent.change(await screen.findByLabelText('Bezeichnung'), { target: { value: 'Bierchen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('laesst den Fokus auf dem Bearbeiten-Knopf, auch nachdem die Liste nachgeladen ist', async () => {
    // Befund N9, Ruling R61. Der Dialog gibt den Fokus beim Schliessen an sein
    // ausloesendes Element zurueck (Ruling R14) — und das Nachladen riss ihn
    // gleich wieder weg: useAsync setzte die Phase auf 'laedt', die Tabelle
    // wurde abgebaut, der Knopf mit ihr, und der Fokus fiel auf <body>. Wer
    // mit der Tastatur arbeitet, stand nach JEDEM Speichern wieder am
    // Seitenanfang.
    await baueMitListe([BIER])

    const bearbeiten = screen.getByRole('button', { name: 'Bier bearbeiten' })
    // Von Hand fokussieren: fireEvent.click setzt den Fokus NICHT, anders als
    // ein echter Klick. Ohne diese Zeile merkte sich der Dialog <body> als
    // ausloesendes Element, und der Test maesse seine eigene Vorbereitung.
    bearbeiten.focus()
    fireEvent.click(bearbeiten)

    fireEvent.change(await screen.findByLabelText('Bezeichnung'), {
      target: { value: 'Bierchen' },
    })

    // Das Nachladen HAENGT, und zwar mit Absicht: Antwortete die Ersetzung
    // sofort, kaeme React gar nicht dazu, die Phase 'laedt' zu zeichnen — der
    // Zustandswechsel aus dem Effekt und die Antwort aus dem Mikrotask lagen
    // dann in demselben Durchlauf, die Tabelle bliebe auch ohne R61 stehen,
    // und dieser Fall waere schon vor der Aenderung gruen gewesen. Gemessen
    // am 05.09.2026 mit genau dieser Fassung.
    let loeseZweiten: (liste: Kategorie[]) => void = () => {}
    vi.mocked(ladeKategorien).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    const speichern = screen.getByRole('button', { name: 'Speichern' })
    // Der Fokus wandert IN den Dialog, wie es die Fokusfalle eines Browsers
    // taete — jsdom setzt sie nicht um (siehe src/test/setupDom.ts). Ohne
    // diese Zeile bliebe der Fokus die ganze Zeit auf dem Bearbeiten-Knopf,
    // und die Zusicherung unten waere auch dann wahr, wenn der Dialog ihn
    // niemals zurueckgaebe (Ruling R14). Dasselbe Muster wie in
    // Dialog.dom.test.tsx.
    speichern.focus()
    fireEvent.click(speichern)
    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))

    expect(document.activeElement).toBe(bearbeiten)
    // Der Mechanismus dahinter: Die Liste steht noch. Frueher stand hier
    // <Warten/> und die Tabelle war abgebaut.
    expect(screen.getByRole('table')).toBeDefined()

    // Und nach der Ankunft der neuen Daten ebenso. Die zweite Antwort traegt
    // den NEUEN Namen — nur daran ist zu erkennen, dass die nachgeladene
    // Liste dasteht und nicht noch die alte.
    loeseZweiten([{ ...BIER, bezeichnung: 'Bierchen' }])
    await screen.findByRole('button', { name: 'Bierchen bearbeiten' })
    // DERSELBE Knoten, nicht bloss irgendein Knopf mit dem richtigen Namen:
    // Baut React die Zeile ab und neu auf, ist der Fokus weg, auch wenn am
    // Bildschirm gleich wieder etwas Gleichnamiges steht.
    expect(document.activeElement).toBe(bearbeiten)
  })

  it('oeffnet waehrend des Nachladens kein Formular aus der alten Zeile (Ruling R100)', async () => {
    // BEFUND #1, RULING R100 — derselbe Augenblick wie im Fall darueber, nur
    // eine Frage weiter: Der Fokus ist zurueck auf dem Bearbeiten-Knopf
    // (Ruling R14), der Dialog ist zu, und die Liste laedt nach. Die Wache
    // kannte bisher nur `beschaeftigt` und liess in genau diesem Fenster ein
    // zweites Formular aufgehen — mit der VERALTETEN Zeile darin. Ein
    // Speichern daraus schriebe den alten Stand still zurueck;
    // speichereKategorie hat keine Versionspruefung. Im Handabnahme-Protokoll
    // vom 05.09. steht der Nachlade-Status dieser Maske 78 ms lang (in der
    // Artikelmaske 87 ms).
    //
    // KEIN user-event fuer die Eingabetaste: Das Paket ist nicht installiert
    // (package.json). Der Knopf traegt hier ohnehin den Fokus, und ein Klick
    // laeuft durch denselben Handler wie Enter auf ihm.
    await baueMitListe([BIER])

    const bearbeiten = screen.getByRole('button', { name: 'Bier bearbeiten' })
    // Von Hand fokussieren, wie im Fall darueber: fireEvent.click setzt den
    // Fokus NICHT, und der Dialog merkte sich sonst <body>.
    bearbeiten.focus()
    fireEvent.click(bearbeiten)

    fireEvent.change(await screen.findByLabelText('Bezeichnung'), {
      target: { value: 'Bierchen' },
    })

    // Das Nachladen bleibt in der HAND DES TESTS. Antwortete die Ersetzung
    // sofort, waere das Fenster schon wieder zu, bevor die erste Zusicherung
    // es ansieht — der Fall waere gruen, ohne irgendetwas zu messen.
    let loeseZweiten: (liste: Kategorie[]) => void = () => {}
    vi.mocked(ladeKategorien).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    const speichern = screen.getByRole('button', { name: 'Speichern' })
    // Der Fokus wandert IN den Dialog, wie es die Fokusfalle eines Browsers
    // taete — sonst maesse die Zusicherung unten ihre eigene Vorbereitung.
    speichern.focus()
    fireEvent.click(speichern)
    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))

    expect(document.activeElement).toBe(bearbeiten)
    // Angesagt ist der Zustand auch: Eine stille Wache waere ein stiller
    // Rueckweg (CLAUDE.md).
    expect(bearbeiten.getAttribute('aria-busy')).toBe('true')

    fireEvent.click(bearbeiten)
    expect(screen.queryByRole('dialog')).toBeNull()

    // DIE BEIDEN ANDEREN WACHEN, jede an ihrer eigenen Stelle: `arbeitet` ist
    // zwar dieselbe Konstante, steht aber dreimal einzeln im Code. Ohne diese
    // Zusicherungen bliebe ein Rueckbau auf `beschaeftigt` an nur einer der
    // Stellen gruen.
    const loeschen = screen.getByRole('button', { name: 'Bier löschen' })
    const neu = screen.getByRole('button', { name: 'Neu' })

    fireEvent.click(loeschen)
    expect(screen.queryByText('Gruppe „Bier“ wirklich löschen?')).toBeNull()
    fireEvent.click(neu)
    expect(screen.queryByRole('dialog')).toBeNull()

    // Und angesagt sind auch sie.
    expect(loeschen.getAttribute('aria-busy')).toBe('true')
    expect(neu.getAttribute('aria-busy')).toBe('true')

    // Der vierte Knopf mit derselben Marke — „Gruppe anlegen" im
    // Leerzustand — kommt in DIESEM Fall nicht vor: Die Liste ist gefuellt,
    // er ist gar nicht gerendert. Einen eigenen Fall hat er auch sonst
    // nirgends, und der Grund ist nicht, dass er unbaubar waere: Mit einer
    // leeren Liste steht er da, und dasselbe gehaltene Nachladen liesse sich
    // an ihm genauso messen wie hier an den dreien. Ihn hat bloss niemand
    // geschrieben.

    // Die Liste kommt an: Der Knopf traegt den NEUEN Namen — nur daran ist zu
    // erkennen, dass die nachgeladene Liste dasteht — und jetzt oeffnet er
    // ein Formular mit dem neuen Wert.
    loeseZweiten([{ ...BIER, bezeichnung: 'Bierchen' }])
    const nachher = await screen.findByRole('button', { name: 'Bierchen bearbeiten' })
    expect(nachher.hasAttribute('aria-busy')).toBe(false)
    expect(
      screen.getByRole('button', { name: 'Bierchen löschen' }).hasAttribute('aria-busy'),
    ).toBe(false)
    expect(neu.hasAttribute('aria-busy')).toBe(false)
    fireEvent.click(nachher)
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Bierchen')
  })

  it('meldet das Nachladen hoeflich, ohne die Liste abzubauen (Ruling R85)', async () => {
    // Seit Ruling R61 bleibt die Liste beim Nachladen stehen — und genau
    // deshalb sah man dem Bildschirm sekundenlang gar nichts mehr an: kein
    // <Warten/>, keine Aenderung, nichts. Eine Handlung ohne sichtbare Folge
    // ist aus Nutzersicht stilles Scheitern.
    await baueMitListe([BIER, WEIN])

    let loeseZweiten: (liste: Kategorie[]) => void = () => {}
    vi.mocked(ladeKategorien).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Gruppe „Bier“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))

    // Hoeflich angesagt (Ruling R37/R40): role="status" wartet auf die
    // naechste Pause des Screenreaders. Ein 'alert' waere hier falsch — es
    // ist nichts schiefgegangen, und es unterbraeche bei jedem Speichern.
    const status = screen.getByText('Die Liste wird neu geladen …')
    expect(status.closest('[role="status"]')).not.toBeNull()
    // Und die Liste steht weiter, mit ihren Zeilen — das ist der Unterschied
    // zum alten <Warten/>, das sie abgebaut hat.
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')
    expect(screen.getByText('Bier')).toBeDefined()

    loeseZweiten([WEIN])
    await waitFor(() => expect(screen.queryByText('Die Liste wird neu geladen …')).toBeNull())
    expect(screen.getByRole('table').getAttribute('aria-busy')).not.toBe('true')
    expect(screen.queryByText('Bier')).toBeNull()
    expect(screen.getByText('Wein')).toBeDefined()
  })

  it('sperrt "Abbrechen" und lehnt Escape ab, solange geloescht wird', async () => {
    // Ohne beides schliesst ein Abbruch im Flug nur die RUECKFRAGE — das
    // Loeschen laeuft trotzdem durch, und der Satz danach (Erfolg wie Fehler)
    // faende kein Element mehr. Genau der Ablauf, den Ruling R30 fuer alle
    // drei Masken verlangt und den bisher nur die Artikelmaske hatte.
    let ablehnen: ((grund: unknown) => void) | undefined
    vi.mocked(loescheKategorie).mockReturnValue(
      new Promise((_, zurueckweisen) => {
        ablehnen = zurueckweisen
      }),
    )
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Gruppe „Bier“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    const abbrechen = screen.getByRole('button', { name: 'Abbrechen' })
    await waitFor(() => expect(abbrechen.hasAttribute('disabled')).toBe(true))

    // Und ueber Escape ebenso wenig. Gemessen wird, was hier ehrlich messbar
    // ist: dass der Dialog dem Abbruch WIDERSPRICHT — die Nachruestung in
    // src/test/setupDom.ts schliesst nach 'cancel' gar nicht erst selbst.
    const abbruch = new Event('cancel', { cancelable: true })
    document.querySelector('dialog')?.dispatchEvent(abbruch)
    expect(abbruch.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog')).toBeDefined()

    ablehnen?.(
      new AppError('Zu dieser Gruppe gehören noch Getränke. Ordnen Sie sie zuerst um.', {
        klasse: 'dauerhaft',
      }),
    )

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Ordnen Sie sie zuerst um\./)
  })

  it('bietet nach einem gescheiterten Loeschen an, die Liste neu zu laden', async () => {
    // Der Satz des Datenmoduls verlangt eine Handlung ("Bitte die Liste neu
    // laden."). Ohne einen Knopf dafuer bliebe am Tresen nur, die ganze Seite
    // neu zu laden — worauf niemand kommt.
    vi.mocked(loescheKategorie).mockRejectedValue(
      new AppError('Diese Gruppe gibt es nicht mehr. Bitte die Liste neu laden.', {
        klasse: 'dauerhaft',
      }),
    )
    await baueMitListe([BIER])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Gruppe „Bier“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))

    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })
})

describe('Kategorien — Sperren waehrend laufender Arbeit (Befund N4, Rulings R63 und R72)', () => {
  /**
   * DER BEFUND: Waehrend ein Speichern lief, waren "Neu", "Bearbeiten" und
   * "Loeschen" der Liste unveraendert bedienbar. Ein Browser darf das Veto des
   * Dialogs uebergehen (Close-Watcher: ein zweites Escape ohne
   * Nutzeraktivierung dazwischen, siehe Dialog.tsx:28-30) — dann steht die
   * Liste offen da, waehrend As Aufruf noch laeuft. Wer jetzt B oeffnet,
   * bekommt As spaetes Ergebnis in Bs Formular: bei Erfolg raeumt es Bs
   * Eingaben weg, bei Fehler steht As Satz ueber Bs Formular.
   *
   * DIE GESTALT DER LOESUNG ist die aus Ruling R46/R63: aria-busy statt
   * `disabled`, die Wache im Handler. `disabled` naehme dem gerade geklickten
   * Knopf im selben Zug den Fokus (Focus-Fixup) — und wer mit der Tastatur
   * arbeitet, staende nach jedem Speichern wieder am Seitenanfang. jsdom
   * bildet dieses Fixup nicht ab; messbar ist hier die Gestalt: nicht
   * gesperrt, aria-busy, und der Klick bleibt folgenlos.
   */
  async function speichereMitHaengendemAufruf() {
    let aufloesen: (wert: Kategorie) => void = () => undefined
    vi.mocked(speichereKategorie).mockReturnValue(
      new Promise((erfuellen) => {
        aufloesen = erfuellen
      }),
    )
    await baueMitListe([BIER, WEIN])

    fireEvent.click(screen.getByRole('button', { name: 'Bier bearbeiten' }))
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(speichereKategorie).toHaveBeenCalled())
    return { aufloesen: () => aufloesen(BIER) }
  }

  it('meldet Neu, Bearbeiten und Loeschen als beschaeftigt, ohne sie zu sperren', async () => {
    await speichereMitHaengendemAufruf()

    for (const name of ['Neu', 'Wein bearbeiten', 'Wein löschen']) {
      const knopf = screen.getByRole('button', { name })
      expect(knopf.getAttribute('aria-busy')).toBe('true')
      // NICHT gesperrt — das ist der Kern von R63/R72 und die Bedingung
      // dafuer, dass ein geklickter Knopf seinen Fokus behaelt.
      expect(knopf.hasAttribute('disabled')).toBe(false)
    }
  })

  it('laesst einen Klick auf Bearbeiten, Loeschen und Neu folgenlos, solange gespeichert wird', async () => {
    const { aufloesen } = await speichereMitHaengendemAufruf()

    // jsdom setzt die Sperrwirkung eines modalen Dialogs nicht um (siehe
    // src/test/setupDom.ts) — die Liste dahinter ist also anklickbar, genau
    // wie sie es im Browser waere, nachdem der Close-Watcher den Dialog
    // weggeraeumt hat. Damit ist dieser Fall der ehrliche Nachweis der Wache.
    fireEvent.click(screen.getByRole('button', { name: 'Wein bearbeiten' }))
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Bier')

    fireEvent.click(screen.getByRole('button', { name: 'Wein löschen' }))
    expect(screen.queryByText('Gruppe „Wein“ wirklich löschen?')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Neu' }))
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Bier')

    // UND DAS ERGEBNIS VON A BIS ZU ENDE: Es gehoert weiterhin zu As
    // Formular, raeumt es also regulaer weg und laedt die Liste einmal nach —
    // kein Fehlersatz, kein zweites Formular.
    aufloesen()
    // Auf den LADEVORGANG warten und nicht auf den geschlossenen Dialog: Das
    // Schliessen ist der Malvorgang, das Nachladen stoesst erst der Effekt
    // danach an. Wer nur den Dialog abwartet, misst unter Last gelegentlich
    // eine 1 (gemessen am 05.09.2026) — dieselbe Falle wie beim Flackern der
    // Veto-Faelle.
    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('gibt die drei Knoepfe wieder frei, sobald das Speichern durch ist', async () => {
    // Die Gegenprobe: Ein aria-busy, das haengen bliebe, meldete einem
    // Screenreader dauerhaft eine Arbeit, die laengst getan ist — und die
    // Wache sperrte die Maske dann fuer immer aus.
    //
    // ZWEI ZUSTANDSWECHSEL, NICHT EINER (Ruling R119): Mit dem geschlossenen
    // Dialog faellt `speichert`, aber im selben Zug stoesst der Effekt das
    // Nachladen an — und seit Ruling R100 haengt aria-busy auch daran. Die
    // Marke geht also noch einmal AN und erst mit der Ankunft der Liste wieder
    // aus. Das Nachladen bleibt dafuer in der HAND DES TESTS: Loeste es
    // sofort auf, sicherte die frueher hier stehende synchrone Schleife nur
    // zu, was die Mikrotasks zufaellig schon erledigt hatten — und der
    // Zwischenzustand waere ueberhaupt nicht gemessen.
    const { aufloesen } = await speichereMitHaengendemAufruf()

    let loeseNachladen: (liste: Kategorie[]) => void = () => {}
    vi.mocked(ladeKategorien).mockReturnValue(
      new Promise((erfuellen) => {
        loeseNachladen = erfuellen
      }),
    )

    aufloesen()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const NAMEN = ['Neu', 'Wein bearbeiten', 'Wein löschen']

    // Der ZWISCHENZUSTAND: Das Speichern ist durch, das Nachladen laeuft, die
    // Liste zeigt den Stand von vorhin. Genau hier muss die Marke stehen.
    for (const name of NAMEN) {
      await waitFor(() =>
        expect(screen.getByRole('button', { name }).getAttribute('aria-busy')).toBe('true'),
      )
    }

    // Und erst danach faellt sie — je Knopf abgewartet, weil zwischen dem
    // geschlossenen Dialog und der fertigen Liste zwei Renderdurchlaeufe
    // liegen.
    loeseNachladen([BIER, WEIN])
    for (const name of NAMEN) {
      await waitFor(() =>
        expect(screen.getByRole('button', { name }).hasAttribute('aria-busy')).toBe(false),
      )
    }
  })

  it('meldet die drei Knoepfe auch waehrend eines laufenden Loeschens als beschaeftigt', async () => {
    // `beschaeftigt` ist speichert ODER loescht: Ein laufendes Loeschen ist
    // derselbe Wettlauf. Ohne diesen Fall waere nur die eine Haelfte gemessen.
    vi.mocked(loescheKategorie).mockReturnValue(new Promise(() => undefined))
    await baueMitListe([BIER, WEIN])

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    await screen.findByText('Gruppe „Bier“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await waitFor(() => expect(loescheKategorie).toHaveBeenCalled())

    const neu = screen.getByRole('button', { name: 'Neu' })
    expect(neu.getAttribute('aria-busy')).toBe('true')
    expect(neu.hasAttribute('disabled')).toBe(false)

    fireEvent.click(neu)
    expect(screen.queryByLabelText('Bezeichnung')).toBeNull()
  })
})

describe('Kategorien — die Rueckfrage vor dem Loeschen (Spezifikation 3.7)', () => {
  const TITEL = 'Gruppe „Bier“ wirklich löschen?'

  async function oeffneRueckfrage() {
    await baueMitListe([BIER])
    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    return screen.findByRole('dialog', { name: TITEL })
  }

  it('stellt „Abbrechen“ an die erste Stelle', async () => {
    // showModal() fokussiert das erste fokussierbare Element; jsdom baut das
    // nicht nach. Geprueft wird deshalb die Reihenfolge, der Browser den Fokus.
    const dialog = await oeffneRueckfrage()
    const knoepfe = within(dialog).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', 'Löschen'])
  })

  it('nennt die Folge und den Endgueltig-Satz, und nur hier ist der Knopf rot', async () => {
    const dialog = await oeffneRueckfrage()
    expect(
      within(dialog).getByText('Die Gruppe verschwindet aus der Liste und aus der Auswahl bei den Getränken.'),
    ).toBeDefined()
    expect(within(dialog).getByText('Das lässt sich nicht rückgängig machen.')).toBeDefined()
    expect(within(dialog).getByRole('button', { name: 'Löschen' }).className).toContain(
      'bg-gefahr',
    )
  })

  it('ruft beim Abbrechen nichts und beim Bestaetigen genau einmal', async () => {
    const dialog = await oeffneRueckfrage()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: TITEL })).toBeNull())
    expect(loescheKategorie).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Bier löschen' }))
    const zweiter = await screen.findByRole('dialog', { name: TITEL })
    fireEvent.click(within(zweiter).getByRole('button', { name: 'Löschen' }))
    await waitFor(() => expect(ladeKategorien).toHaveBeenCalledTimes(2))
    expect(loescheKategorie).toHaveBeenCalledTimes(1)
  })

  it('zeigt die Zeilenknoepfe mit ihrem Symbol, der Name bleibt das Wort', async () => {
    await baueMitListe([BIER])
    const symbol = (name: string) =>
      screen.getByRole('button', { name }).querySelector('svg')?.getAttribute('data-symbol')
    expect(symbol('Bier bearbeiten')).toBe('bearbeiten')
    expect(symbol('Bier löschen')).toBe('loeschen')
  })
})

describe('Kategorien — kompakte Zeile am Telefon (Spez 3.99)', () => {
  it('klappt je Zeile Einzelheiten und Knöpfe auf', async () => {
    await baueMitListe([BIER, { ...BIER, id: 'k2', bezeichnung: 'Wein' }])
    pruefeZeilenschalter(2)
  })
  it('zeigt „Aktiv: Nein“ und die Sortierung auch zugeklappt', async () => {
    await baueMitListe([BIER, WEIN])
    const rollen = (name: string) => telefonrollen(screen.getByRole('cell', { name }).closest('tr'))
    expect(rollen('Bier')).toEqual(['Bezeichnung', 'Sortierung unter benannt', 'Aktiv mehr', 'Aktionen'])
    expect(rollen('Wein')).toEqual(['Bezeichnung', 'Sortierung unter benannt', 'Aktiv unter benannt', 'Aktionen'])
  })
})
