import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import type { Kassenclient } from '../../lib/supabase'
import { SitzungKontext } from '../../auth/sitzungKontext'
import type { Sitzung } from '../../auth/sitzungKontext'
import { Preislisten } from './Preislisten'

import {
  beendeFestpreise, blendeFestpreiseAus, blendeFestpreiseEin, ladeAktivePreisliste, ladeBeendungen,
  ladeLoeschbarkeit, ladeSonderlisten,
  ladeUebersteuerungen, loescheFestpreise, setzeUebersteuerung, speicherePreisliste,
} from '../../data/preisliste'
import { AppError } from '../../lib/errors'
import { geraetezeitJetzt } from '../../lib/datetime'
import { pruefeZeilenschalter, telefonrollen } from '../../test/zeilenschalter'

/**
 * Geprueft wird die SEITE, nicht PostgREST: Das Datenmodul ist ersetzt: seine
 * eigenen Faelle stehen in src/data/preisliste.test.ts.
 *
 * Der Client ist ein beliebiges Objekt (Ruling R17). Die Seite bekommt ihn
 * als Prop und importiert ihn nicht — src/lib/supabase.ts wirft beim
 * Auswerten des Moduls ohne Umgebung, und ein Import zoege diesen Wurf
 * hierher.
 *
 * SitzungKontext.Provider IST NOETIG und keine Behauptung ueber
 * Abhaengigkeiten, die es nicht gibt (Ruling R26): Die Seite liest die
 * eigene Profilkennung ueber useSession, fuer setzeUebersteuerung — dasselbe
 * Muster wie Bons.dom.test.tsx:61-71 fuer darfStornieren.
 *
 * MIT MemoryRouter, WIE Bestand.dom.test.tsx UND Zaehlung.dom.test.tsx: Jede
 * Sonderlisten-Zeile traegt einen <Link> auf die Detailseite (Task 7); ohne
 * Router wirft react-router beim Rendern. Nur "zeigt einen Leerzustand ohne
 * Sonderlisten" kommt ohne aus — bei einer leeren Liste entsteht gar kein
 * <Link>, und ein Rahmen, den die Komponente in diesem Fall nicht braucht,
 * waere eine Behauptung ins Blaue.
 */
vi.mock('../../data/preisliste')

const CLIENT = {} as Kassenclient

const SITZUNG: Sitzung = {
  phase: 'bereit',
  profil: { id: 'p1', anzeigename: 'Anna', rolle: 'verwalter', aktiv: true },
  email: 'anna.tresen@example.org',
  profilFehler: null,
  anmelden: () => Promise.resolve(),
  abmelden: () => Promise.resolve(),
  profilNeuLaden: () => {},
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeSonderlisten).mockResolvedValue([
    { id: 's1', bezeichnung: 'Sommerfest', gueltigVon: '2026-08-01T00:00:00Z', gueltigBis: '2026-08-02T00:00:00Z',
      wiederholungsregel: null, aktiv: true },
  ])
  vi.mocked(ladeUebersteuerungen).mockResolvedValue([])
  vi.mocked(ladeLoeschbarkeit).mockResolvedValue(new Set())
  vi.mocked(ladeAktivePreisliste).mockResolvedValue({
    id: 'std', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null,
  })
  vi.mocked(ladeBeendungen).mockResolvedValue([])
  vi.mocked(beendeFestpreise).mockResolvedValue()
  vi.mocked(blendeFestpreiseAus).mockResolvedValue()
  vi.mocked(blendeFestpreiseEin).mockResolvedValue()
  vi.mocked(loescheFestpreise).mockResolvedValue()
})

const SOMMERFEST = {
  id: 's1', bezeichnung: 'Sommerfest', gueltigVon: '2026-08-01T00:00:00Z', gueltigBis: '2026-08-02T00:00:00Z',
  wiederholungsregel: null, aktiv: true,
}
const GRILLABEND = {
  id: 's2', bezeichnung: 'Grillabend', gueltigVon: null, gueltigBis: null,
  wiederholungsregel: { wochentage: [5], start: '18:00', dauerMinuten: 240 }, aktiv: true,
}
const ALT = { ...SOMMERFEST, id: 's3', bezeichnung: 'Altfest', aktiv: false }

async function baue() {
  const ergebnis = render(
    <SitzungKontext.Provider value={SITZUNG}>
      <MemoryRouter>
        <Preislisten client={CLIENT} />
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
  // ALS LINK und nicht als blosser Text: Seit Teil 4 der
  // Schlussdurchsicht-Fixrunde kann der "Aktivierungs-Verlauf" "Sommerfest"
  // ebenfalls zeigen (als reinen Text, kein Link) — ein Test, der
  // ladeUebersteuerungen mit einem Eintrag zu 's1' fuellt, faende
  // /Sommerfest/ dann zweimal. Der Link in der Sonderlisten-Tabelle bleibt
  // eindeutig.
  // GENAUER NAME und kein Muster: Seit Spezifikation 3.54 traegt jede Zeile
  // dazu den Link „Sommerfest: Preise“, und /Sommerfest/ traefe beide.
  await screen.findByRole('link', { name: 'Sommerfest' })
  // UND `verlauf` fertig geladen — sonst raest ein Test, der sofort danach
  // "Jetzt aktivieren bis ..." klickt (Teil 4), gegen die noch offene
  // ladeUebersteuerungen-Promise: aktuellAktiv braucht `verlauf.phase ===
  // 'bereit'`. Funktioniert unabhaengig davon, ob der Verlauf am Ende leer
  // ist oder nicht — beide Faelle raeumen den Ladehinweis weg.
  await waitFor(() => expect(screen.queryByText(/Der Verlauf wird geladen/)).toBeNull())
  return ergebnis
}

describe('Preislisten', () => {
  it('zeigt die Standardliste und alle Sonderlisten', async () => {
    await baue()
    expect(screen.getByText('Normale Preise')).toBeDefined()
    expect(screen.getByText(/Sommerfest/)).toBeDefined()
  })

  it('schreibt in „Gültigkeit“ die Wochentage aus und nennt die manuelle Liste ohne Fehlerton', async () => {
    // Nutzerrueckmeldung: „Wiederholt: 18:00 Uhr, 240 Minuten" nannte keinen
    // Tag, und „Kein Zeitfenster hinterlegt" las sich wie ein Fehler.
    vi.mocked(ladeSonderlisten).mockResolvedValue([
      { id: 's1', bezeichnung: 'Sommerfest', gueltigVon: null, gueltigBis: null, wiederholungsregel: null, aktiv: true },
      { id: 's2', bezeichnung: 'Grillabend', gueltigVon: null, gueltigBis: null,
        wiederholungsregel: { wochentage: [6, 5], start: '18:00', dauerMinuten: 360 }, aktiv: true },
    ])
    await baue()

    const gueltigkeit = (name: string) => {
      const zeile = screen.getByRole('link', { name }).closest('tr')
      const zelle = zeile?.querySelector('[data-label="Gültigkeit"]')
      return zelle?.textContent
    }
    expect(gueltigkeit('Grillabend')).toBe('Wiederholt: Fr und Sa, ab 18:00 Uhr, 6 Stunden')
    expect(gueltigkeit('Sommerfest')).toBe('Nur beim Einschalten')
  })

  it('legt ueber den Dialog eine neue Sonderliste mit Zeitfenster an', async () => {
    vi.mocked(speicherePreisliste).mockResolvedValue({
      id: 's2', bezeichnung: 'Weihnachtsmarkt', gueltigVon: '2026-12-01T00:00:00Z',
      gueltigBis: '2026-12-24T00:00:00Z', wiederholungsregel: null, aktiv: true,
    })
    await baue()

    fireEvent.click(screen.getByRole('button', { name: /neu/i }))
    fireEvent.change(screen.getByLabelText(/bezeichnung/i), { target: { value: 'Weihnachtsmarkt' } })
    // BEIDE Daten, seit der Speichern-Knopf ein Zeitfenster mit nur einer
    // gesetzten Grenze sperrt (Teil 1 der Schlussdurchsicht-Fixrunde): ohne
    // "Bis" bliebe der Knopf hier gesperrt und speicherePreisliste liefe nie.
    fireEvent.change(screen.getByLabelText(/^von$/i), { target: { value: '2026-12-01T00:00' } })
    fireEvent.change(screen.getByLabelText(/^bis$/i), { target: { value: '2026-12-24T00:00' } })
    fireEvent.click(screen.getByRole('button', { name: /speichern/i }))

    await waitFor(() => expect(speicherePreisliste).toHaveBeenCalledTimes(1))
    // EIGENER waitFor UND KEIN BLOSSER expect DANACH (Befund, gemessen beim
    // ersten Lauf dieses Tests): Zwischen der Ankunft von speicherePreisliste
    // und dem Aufruf von listen.neuLaden() liegen zwei eigene Renderzyklen
    // (der Erfolgszweig von speichern(), dann der Effekt in useAsync, der
    // ladeSonderlisten ueber eine eigene Promise.resolve().then()-Kette
    // erneut anstoesst) — derselbe Grund, aus dem Lieferanten.dom.test.tsx:166
    // und Kategorien.dom.test.tsx:175 diese Zusicherung ebenfalls in einem
    // eigenen waitFor fuehren und nicht direkt hinter dem vorigen.
    await waitFor(() => expect(ladeSonderlisten).toHaveBeenCalledTimes(2))
  })

  it('loest ueber "Jetzt aktivieren bis" eine Uebersteuerung aus', async () => {
    vi.mocked(setzeUebersteuerung).mockResolvedValue({
      id: 'u1', preislisteId: 's1', bezeichnung: 'Sommerfest', giltAb: '2026-09-11T20:00:00Z',
      giltBis: '2026-09-11T23:00:00Z', erstelltAm: '2026-09-11T20:00:00Z',
    })
    await baue()

    const knoepfe = screen.getAllByRole('button', { name: /einschalten bis/i })
    fireEvent.click(knoepfe[0]!)

    // Gescoped auf den offenen Dialog (dasselbe Muster wie Kasse.dom.test.tsx
    // und Bons.dom.test.tsx): UNgescoped faende /aktivieren/i sowohl den
    // Bestaetigen-Knopf im Dialog als auch JEDEN der "Jetzt aktivieren
    // bis ..."-Knoepfe darunter — jsdom baut die Sperre ausserhalb eines
    // <dialog> nicht nach (src/test/setupDom.ts), die Zeilen bleiben also im
    // Baum erreichbar, waehrend ein echter Browser sie hinter dem Backdrop
    // inert schaltet.
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.change(dialog.getByLabelText(/gilt bis/i), { target: { value: '2026-09-11T23:00' } })
    fireEvent.click(dialog.getByRole('button', { name: /^einschalten$/i }))

    await waitFor(() => expect(setzeUebersteuerung).toHaveBeenCalledTimes(1))
    // nutzerId kommt aus der Sitzung, nicht aus einem Formularfeld — ohne
    // diese Zusicherung koennte die Seite fremde oder leere Werte schicken
    // und die RLS-Policy (Task 2) wiese jede Uebersteuerung mit 42501 ab,
    // ohne dass ein Test das je gesehen haette.
    expect(setzeUebersteuerung).toHaveBeenCalledWith(
      CLIENT,
      expect.objectContaining({ nutzerId: 'p1' }),
    )
  })

  it('haelt Speichern gesperrt, wenn „Wiederholt sich" ohne Wochentag gewaehlt ist', async () => {
    // Teil 1 der Schlussdurchsicht-Fixrunde: Wiederholungsregelfeld meldet
    // null, solange kein Wochentag gewaehlt ist (siehe dessen
    // Kopfkommentar) — ohne diese Sperre liesse sich eine Sonderliste
    // anlegen, die nie greift (Migrationskommentar zu
    // preisliste_zeitfenster_beide_oder_keins: "eine Sonderliste, die
    // niemals greift, faellt sonst niemandem auf").
    await baue()

    fireEvent.click(screen.getByRole('button', { name: /neu/i }))
    fireEvent.change(screen.getByLabelText(/bezeichnung/i), { target: { value: 'Testliste' } })
    fireEvent.click(screen.getByLabelText(/wiederholt sich/i))

    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('button', { name: /speichern/i }).hasAttribute('disabled')).toBe(true)
  })

  it('speichert auch dann nicht, wenn das Formular per Eingabetaste abgeschickt wird (Regel ohne Wochentag)', async () => {
    // Der gesperrte Knopf (Test oben) verhindert nur einen KLICK. Die
    // Eingabetaste in einem Textfeld schickt ein <form> unabhaengig vom
    // Knopfzustand ab — genau der zweite Weg, den die Pruefung in
    // speichern() selbst kommentiert ("Dieselbe Bedingung sperrt unten die
    // Schaltflaeche. Hier noch einmal, weil die Eingabetaste im Feld
    // ebenfalls abschickt."). fireEvent.submit bildet das nach, ohne den
    // (gesperrten) Knopf anzufassen.
    await baue()

    fireEvent.click(screen.getByRole('button', { name: /neu/i }))
    fireEvent.change(screen.getByLabelText(/bezeichnung/i), { target: { value: 'Testliste' } })
    fireEvent.click(screen.getByLabelText(/wiederholt sich/i))

    const form = screen.getByRole('dialog').querySelector('form')
    expect(form).not.toBeNull()
    fireEvent.submit(form!)

    expect(speicherePreisliste).not.toHaveBeenCalled()
  })

  it('haelt Speichern gesperrt, wenn beim Zeitfenster nur ein Datum gefuellt ist', async () => {
    // Der zweite Fall aus Teil 1: EIN Datum gesetzt, das andere leer — der
    // Server wiese das nur mit einem rohen 23514 ab (preisliste_zeitfenster_
    // beide_oder_keins), ohne klaren Satz am Tresen.
    await baue()

    fireEvent.click(screen.getByRole('button', { name: /neu/i }))
    fireEvent.change(screen.getByLabelText(/bezeichnung/i), { target: { value: 'Testliste' } })
    fireEvent.change(screen.getByLabelText(/^von$/i), { target: { value: '2026-09-11T18:00' } })
    // "Bis" bleibt bewusst leer.

    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('button', { name: /speichern/i }).hasAttribute('disabled')).toBe(true)
  })

  it('legt ueber „Nur beim Einschalten“ eine Sonderliste ohne Zeitfenster und ohne Regel an', async () => {
    // Die dritte, legitime Art (F-41: "optional" - weder Zeitfenster noch
    // Regel sind Pflicht): eine Sonderliste, die ausschliesslich ueber "Jetzt
    // aktivieren bis ..." (Entscheidung 3) wirksam wird. Anders als die
    // beiden Faelle oben ist ein voellig leeres drittes Formular hier
    // KORREKT vollstaendig, nicht ein Bug, den entwurfVollstaendig() faengt.
    vi.mocked(speicherePreisliste).mockResolvedValue({
      id: 's3', bezeichnung: 'Nur-manuell-Liste', gueltigVon: null, gueltigBis: null,
      wiederholungsregel: null, aktiv: true,
    })
    await baue()

    fireEvent.click(screen.getByRole('button', { name: /neu/i }))
    fireEvent.change(screen.getByLabelText(/bezeichnung/i), { target: { value: 'Nur-manuell-Liste' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Nur beim Einschalten' }))
    expect(screen.getByText('Diese Festpreisliste gilt nur, wenn du sie über „Einschalten bis …“ einschaltest.')).toBeDefined()

    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('button', { name: /speichern/i }).hasAttribute('disabled')).toBe(false)

    fireEvent.click(dialog.getByRole('button', { name: /speichern/i }))

    await waitFor(() => expect(speicherePreisliste).toHaveBeenCalledTimes(1))
    expect(speicherePreisliste).toHaveBeenCalledWith(
      CLIENT,
      expect.objectContaining({ gueltigVon: null, gueltigBis: null, wiederholungsregel: null }),
    )
  })

  // Teil 4 und Aenderung 3.56: Der Sachstand im Dialog kommt aus
  // aktuelle_preisliste(), nicht aus dem Verlauf. Die Faelle stellen den
  // Befund vom 01.12.2026 nach: Eine Anordnung bis 23:30 wurde um 21:04 per
  // „Jetzt beenden“ beendet; der Verlauf traegt sie weiter mit ihrem
  // geplanten Ende, die Datenbank meldet aber die Standardliste.
  function laufendeAnordnung() {
    const jetzt = Date.now()
    return {
      id: 'u1', preislisteId: 's1', bezeichnung: 'Sommerfest',
      giltAb: geraetezeitJetzt(new Date(jetzt - 3600_000)),
      giltBis: geraetezeitJetzt(new Date(jetzt + 3600_000)),
      erstelltAm: geraetezeitJetzt(new Date(jetzt - 3600_000)),
    }
  }

  async function oeffneEinschalten() {
    await baue()
    fireEvent.click(screen.getAllByRole('button', { name: /einschalten bis/i })[0]!)
    // Gescoped auf den Dialog: Das Banner der Seite traegt denselben Satz.
    return within(screen.getByRole('dialog'))
  }

  it('zeigt im Einschalten-Dialog die gerade geltenden Festpreise (Teil 4)', async () => {
    const u = laufendeAnordnung()
    vi.mocked(ladeUebersteuerungen).mockResolvedValue([u])
    vi.mocked(ladeAktivePreisliste).mockResolvedValue({
      id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: u.giltBis,
    })
    const dialog = await oeffneEinschalten()
    expect(await dialog.findByText(/Gerade gelten Festpreise: „Sommerfest“ bis/)).toBeTruthy()
  })

  it('fragt beim Öffnen des Dialogs neu, ob Festpreise gelten (3.59)', async () => {
    // Beim Laden der Seite galt nichts; inzwischen hat ein Zeitfenster begonnen.
    const u = laufendeAnordnung()
    vi.mocked(ladeAktivePreisliste)
      .mockResolvedValueOnce({ id: 'std', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null })
      .mockResolvedValue({ id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: u.giltBis })
    const dialog = await oeffneEinschalten()
    expect(await dialog.findByText(/Gerade gelten Festpreise: „Sommerfest“ bis/)).toBeTruthy()
    expect(ladeAktivePreisliste).toHaveBeenCalledTimes(2)
  })

  it('zeigt im Dialog keinen alten Stand, solange die neue Antwort aussteht (3.59)', async () => {
    // Beim Laden der Seite galt das Sommerfest; die Frage beim Oeffnen haengt.
    const u = laufendeAnordnung()
    vi.mocked(ladeAktivePreisliste)
      .mockResolvedValueOnce({ id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: u.giltBis })
      .mockReturnValue(new Promise(() => {}))
    await baue()
    await screen.findByText(/Gerade gelten Festpreise: „Sommerfest“/)
    fireEvent.click(screen.getAllByRole('button', { name: /einschalten bis/i })[0]!)
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.queryByText(/Gerade gelten Festpreise/)).toBeNull()
  })

  it('zeigt im Einschalten-Dialog keinen Hinweis, wenn die laufende Anordnung beendet wurde (3.56)', async () => {
    const u = laufendeAnordnung()
    vi.mocked(ladeUebersteuerungen).mockResolvedValue([u])
    vi.mocked(ladeBeendungen).mockResolvedValue([{
      id: 'b1', preislisteId: 's1', bezeichnung: 'Sommerfest',
      von: geraetezeitJetzt(new Date(Date.now() - 600_000)), bis: u.giltBis, beendetVon: 'Anna',
    }])
    // Beforeach: aktuelle_preisliste() meldet die Standardliste.
    const dialog = await oeffneEinschalten()
    expect(dialog.queryByText(/Gerade (gelten Festpreise|eingeschaltet)/)).toBeNull()
  })

  it('zeigt im Einschalten-Dialog keinen Hinweis, wenn nichts eingeschaltet ist', async () => {
    const dialog = await oeffneEinschalten()
    expect(dialog.queryByText(/Gerade (gelten Festpreise|eingeschaltet)/)).toBeNull()
  })

  it('zeigt einen Leerzustand ohne Sonderlisten', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([])
    // MemoryRouter auch hier: Der Seitenzweck unter der Ueberschrift traegt
    // einen Link in die Hilfe, also braucht die Seite auch ohne Sonderlisten
    // einen Router.
    render(
      <SitzungKontext.Provider value={SITZUNG}>
        <MemoryRouter>
          <Preislisten client={CLIENT} />
        </MemoryRouter>
      </SitzungKontext.Provider>,
    )
    expect(await screen.findByText(/keine Festpreise angelegt/i)).toBeDefined()
    expect(screen.getByText('Festpreise werden für Feste und Feiern angelegt.')).toBeDefined()
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    await baue()

    expect(screen.getByText(/Neben den normalen Preisen Festpreise für Feste und Feiern anlegen, einschalten und beenden\./)).toBeDefined()
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=preislisten#preislisten')
  })

  it('zeigt an einer benutzten Liste „Ausblenden“ und an einer leeren „Löschen“', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([SOMMERFEST, GRILLABEND])
    vi.mocked(ladeLoeschbarkeit).mockResolvedValue(new Set(['s2']))
    render(
      <SitzungKontext.Provider value={SITZUNG}><MemoryRouter><Preislisten client={CLIENT} /></MemoryRouter></SitzungKontext.Provider>,
    )
    expect(await screen.findByRole('button', { name: 'Grillabend: Löschen' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Sommerfest: Ausblenden' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Sommerfest: Löschen' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Grillabend: Ausblenden' })).toBeNull()
  })

  it('ändert Bezeichnung und Zeitfenster über „Bearbeiten“', async () => {
    vi.mocked(speicherePreisliste).mockResolvedValue({ ...SOMMERFEST, bezeichnung: 'Sommerfest 2' })
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Sommerfest bearbeiten' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('heading', { name: 'Festpreise bearbeiten' })).toBeDefined()
    expect((dialog.getByLabelText(/bezeichnung/i) as HTMLInputElement).value).toBe('Sommerfest')
    expect((dialog.getByLabelText(/^von$/i) as HTMLInputElement).value).toBe('2026-08-01T02:00')
    fireEvent.change(dialog.getByLabelText(/bezeichnung/i), { target: { value: 'Sommerfest 2' } })
    fireEvent.change(dialog.getByLabelText(/^bis$/i), { target: { value: '2026-08-03T22:00' } })
    fireEvent.click(dialog.getByRole('button', { name: /speichern/i }))

    await waitFor(() => expect(speicherePreisliste).toHaveBeenCalledTimes(1))
    expect(speicherePreisliste).toHaveBeenCalledWith(
      CLIENT,
      expect.objectContaining({
        id: 's1', bezeichnung: 'Sommerfest 2', gueltigVon: '2026-08-01T02:00', gueltigBis: '2026-08-03T22:00',
      }),
    )
  })

  it('blendet nach Rückfrage aus und zeigt die Liste unter „Ausgeblendete anzeigen“', async () => {
    await baue()
    expect(screen.queryByRole('button', { name: /Ausgeblendete/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Sommerfest: Ausblenden' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('heading', { name: '„Sommerfest“ ausblenden?' })).toBeDefined()
    expect(dialog.queryByText(/gelten gerade/)).toBeNull()

    vi.mocked(ladeSonderlisten).mockResolvedValue([{ ...SOMMERFEST, aktiv: false }])
    fireEvent.click(dialog.getByRole('button', { name: 'Ausblenden' }))
    await waitFor(() => expect(blendeFestpreiseAus).toHaveBeenCalledWith(CLIENT, 's1'))

    const umschalter = await screen.findByRole('button', { name: 'Ausgeblendete anzeigen' })
    expect(umschalter.hasAttribute('aria-pressed')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Sommerfest: Einblenden' })).toBeNull()
    fireEvent.click(umschalter)
    expect(screen.getByRole('button', { name: 'Sommerfest: Einblenden' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Ausgeblendete verbergen' })).toBeDefined()
  })

  it('warnt beim Ausblenden einer gerade geltenden Liste', async () => {
    vi.mocked(ladeAktivePreisliste).mockResolvedValue({
      id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: '2026-08-02T00:00:00Z',
    })
    await baue()
    await waitFor(() => expect(ladeAktivePreisliste).toHaveBeenCalled())

    fireEvent.click(screen.getByRole('button', { name: 'Sommerfest: Ausblenden' }))
    expect(within(screen.getByRole('dialog')).getByText(
      'Diese Festpreise gelten gerade. Ab sofort gelten wieder die normalen Preise, außer eine andere Festpreisliste ist an der Reihe.',
    )).toBeDefined()
  })

  it('bietet an ausgeblendeten Listen kein „Einschalten bis …“', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([ALT])
    render(
      <SitzungKontext.Provider value={SITZUNG}><MemoryRouter><Preislisten client={CLIENT} /></MemoryRouter></SitzungKontext.Provider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Ausgeblendete anzeigen' }))
    expect(screen.getByRole('button', { name: 'Altfest: Einblenden' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Altfest: Einschalten bis …' })).toBeNull()
    expect(screen.getByText('Zurzeit sind keine Festpreise eingeblendet.')).toBeDefined()
  })

  it('blendet wieder ein', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([ALT])
    render(
      <SitzungKontext.Provider value={SITZUNG}><MemoryRouter><Preislisten client={CLIENT} /></MemoryRouter></SitzungKontext.Provider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Ausgeblendete anzeigen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Altfest: Einblenden' }))
    await waitFor(() => expect(blendeFestpreiseEin).toHaveBeenCalledWith(CLIENT, 's3'))
    await waitFor(() => expect(ladeSonderlisten).toHaveBeenCalledTimes(2))
  })

  it('löscht eine leere Liste nach Rückfrage', async () => {
    vi.mocked(ladeLoeschbarkeit).mockResolvedValue(new Set(['s1']))
    await baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Sommerfest: Löschen' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('heading', { name: '„Sommerfest“ löschen?' })).toBeDefined()
    expect(dialog.getByText('Das lässt sich nicht rückgängig machen.')).toBeDefined()
    fireEvent.click(dialog.getByRole('button', { name: 'Löschen' }))
    await waitFor(() => expect(loescheFestpreise).toHaveBeenCalledWith(CLIENT, 's1'))
    await waitFor(() => expect(ladeSonderlisten).toHaveBeenCalledTimes(2))
  })

  it('zeigt den Satz und lädt neu, wenn das Löschen an einer inzwischen benutzten Liste scheitert', async () => {
    vi.mocked(ladeLoeschbarkeit).mockResolvedValueOnce(new Set(['s1'])).mockResolvedValue(new Set())
    vi.mocked(loescheFestpreise).mockRejectedValue(
      new AppError('Diese Liste ist nicht leer. Sie lässt sich nur noch ausblenden.', { klasse: 'dauerhaft' }),
    )
    await baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Sommerfest: Löschen' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Löschen' }))

    expect(await screen.findByText('Diese Liste ist nicht leer. Sie lässt sich nur noch ausblenden.')).toBeDefined()
    await waitFor(() => expect(ladeSonderlisten).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('button', { name: 'Sommerfest: Ausblenden' })).toBeDefined()
  })

  // Geschuetztes Leerzeichen (U+00A0); der Standard-Normalizer von Testing
  // Library macht daraus ein gewoehnliches, getByText findet den Satz also so
  // oder so. Erst textContent sieht den Unterschied.
  const GILT_BIS_GESCHUETZT = `Gilt${String.fromCharCode(0xa0)}bis`

  it('erklärt an der Zeile „Normale Preise“, dass Einschalten vor Zeitfenster und Wiederholung geht', async () => {
    await baue()
    const zeile = within(screen.getByText('Normale Preise').closest('tr')!)
    // "Gilt bis" ist der Name eines Feldes und darf nicht umbrechen (360 px, 03.12.2026).
    expect(zeile.getByText(/^Gelten, wenn/).textContent).toContain(GILT_BIS_GESCHUETZT)
    expect(zeile.getByText('Gelten, wenn keine Festpreise gelten. Eingeschaltet haben die normalen Preise bis „Gilt bis“ Vorrang vor Festpreisen mit Zeitfenster oder Wiederholung.')).toBeDefined()
  })

  it('nennt im Dialog „Normale Preise“, dass auch Zeitfenster und Wiederholung aussetzen, und nur dort', async () => {
    await baue()
    const satz = 'Bis „Gilt bis“ gelten die normalen Preise, auch wenn eine Festpreisliste mit Zeitfenster oder Wiederholung an der Reihe wäre. Eine danach eingeschaltete Festpreisliste gilt trotzdem.'
    fireEvent.click(screen.getByRole('button', { name: 'Normale Preise: Einschalten bis …' }))
    expect(within(screen.getByRole('dialog')).getByText(satz)).toBeDefined()
    expect(within(screen.getByRole('dialog')).getByText(satz).textContent).toContain(GILT_BIS_GESCHUETZT)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /abbrechen/i }))

    fireEvent.click(screen.getByRole('button', { name: 'Sommerfest: Einschalten bis …' }))
    expect(within(screen.getByRole('dialog')).queryByText(satz)).toBeNull()
  })

  it('zeigt nach „Einschalten bis …“ sofort den Hinweis auf die laufenden Festpreise', async () => {
    vi.mocked(setzeUebersteuerung).mockResolvedValue({
      id: 'u1', preislisteId: 's1', bezeichnung: 'Sommerfest', giltAb: '2026-09-11T20:00:00Z',
      giltBis: '2026-09-11T23:00:00Z', erstelltAm: '2026-09-11T20:00:00Z',
    })
    vi.mocked(ladeAktivePreisliste).mockResolvedValueOnce({
      id: 'std', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null,
    }).mockResolvedValue({ id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: '2026-09-11T21:00:00Z' })
    await baue()
    expect(screen.queryByText(/Gerade gelten Festpreise/)).toBeNull()

    fireEvent.click(screen.getAllByRole('button', { name: /einschalten bis/i })[0]!)
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.change(dialog.getByLabelText(/gilt bis/i), { target: { value: '2026-09-11T23:00' } })
    fireEvent.click(dialog.getByRole('button', { name: /^einschalten$/i }))

    expect(await screen.findByText(/Gerade gelten Festpreise: „Sommerfest“/)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Jetzt beenden' })).toBeDefined()
  })

  it('bietet an einer eben angelegten, leeren Liste „Löschen“ an', async () => {
    vi.mocked(speicherePreisliste).mockResolvedValue({
      id: 's9', bezeichnung: 'Neu', gueltigVon: null, gueltigBis: null, wiederholungsregel: null, aktiv: true,
    })
    vi.mocked(ladeSonderlisten).mockResolvedValueOnce([SOMMERFEST])
      .mockResolvedValue([SOMMERFEST, { ...SOMMERFEST, id: 's9', bezeichnung: 'Neu', gueltigVon: null, gueltigBis: null }])
    vi.mocked(ladeLoeschbarkeit).mockResolvedValueOnce(new Set()).mockResolvedValue(new Set(['s9']))
    await baue()

    fireEvent.click(screen.getByRole('button', { name: /neu/i }))
    fireEvent.change(screen.getByLabelText(/bezeichnung/i), { target: { value: 'Neu' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Nur beim Einschalten' }))
    fireEvent.click(screen.getByRole('button', { name: /speichern/i }))

    expect(await screen.findByRole('button', { name: 'Neu: Löschen' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Sommerfest: Ausblenden' })).toBeDefined()
  })

  describe('laufende Festpreise', () => {
    const LAEUFT = { id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: '2026-08-01T21:00:00Z' }

    it('zeigt „Gerade gelten Festpreise“ mit Ende, wenn eine Festpreisliste gilt', async () => {
      vi.mocked(ladeAktivePreisliste).mockResolvedValue(LAEUFT)
      await baue()
      expect(await screen.findByText('Gerade gelten Festpreise: „Sommerfest“ bis 01.08.2026, 23:00')).toBeDefined()
      expect(screen.getByRole('button', { name: 'Jetzt beenden' })).toBeDefined()
    })

    it('zeigt keinen solchen Hinweis bei normalen Preisen', async () => {
      await baue()
      await waitFor(() => expect(ladeAktivePreisliste).toHaveBeenCalled())
      expect(screen.queryByText(/Gerade gelten Festpreise/)).toBeNull()
      expect(screen.queryByRole('button', { name: 'Jetzt beenden' })).toBeNull()
    })

    it('beendet nach Rückfrage und lädt neu', async () => {
      vi.mocked(ladeAktivePreisliste).mockResolvedValueOnce(LAEUFT).mockResolvedValue({
        id: 'std', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null,
      })
      await baue()
      fireEvent.click(await screen.findByRole('button', { name: 'Jetzt beenden' }))
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.getByText('„Sommerfest“ jetzt beenden?')).toBeDefined()
      expect(dialog.getByText('Ab sofort gelten wieder die normalen Preise, außer eine andere Festpreisliste ist an der Reihe.')).toBeDefined()
      expect(dialog.queryByText(/gelten diese Festpreise wieder nach ihrem Zeitplan/)).toBeNull()
      fireEvent.click(dialog.getByRole('button', { name: 'Jetzt beenden' }))

      await waitFor(() => expect(beendeFestpreise).toHaveBeenCalledWith(CLIENT, 's1'))
      await waitFor(() => expect(ladeAktivePreisliste).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(screen.queryByText(/Gerade gelten Festpreise/)).toBeNull())
    })

    it('nennt bei einer Liste mit Wiederholung das Ende des Beendens in der Rückfrage', async () => {
      vi.mocked(ladeSonderlisten).mockResolvedValue([GRILLABEND])
      vi.mocked(ladeAktivePreisliste).mockResolvedValue({ ...LAEUFT, id: 's2', bezeichnung: 'Grillabend' })
      render(
        <SitzungKontext.Provider value={SITZUNG}>
          <MemoryRouter><Preislisten client={CLIENT} /></MemoryRouter>
        </SitzungKontext.Provider>,
      )
      fireEvent.click(await screen.findByRole('button', { name: 'Jetzt beenden' }))
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.getByText('Ab sofort gelten wieder die normalen Preise, außer eine andere Festpreisliste ist an der Reihe.')).toBeDefined()
      expect(dialog.getByText('Ab 01.08.2026, 23:00 gelten diese Festpreise wieder nach ihrem Zeitplan.')).toBeDefined()
    })

    it('zeigt den Datenbanksatz, wenn die Festpreise inzwischen nicht mehr gelten', async () => {
      vi.mocked(ladeAktivePreisliste).mockResolvedValueOnce(LAEUFT).mockResolvedValue({
        id: 'std', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null,
      })
      vi.mocked(beendeFestpreise).mockRejectedValue(
        new AppError('Diese Festpreise gelten gerade nicht mehr. Bitte die Seite neu laden.', { klasse: 'dauerhaft' }),
      )
      await baue()
      fireEvent.click(await screen.findByRole('button', { name: 'Jetzt beenden' }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Jetzt beenden' }))

      expect(await screen.findByText('Diese Festpreise gelten gerade nicht mehr. Bitte die Seite neu laden.')).toBeDefined()
      await waitFor(() => expect(ladeAktivePreisliste).toHaveBeenCalledTimes(2))
    })

    it('zeigt einen Hinweis mit „Erneut versuchen“, wenn sich die geltende Liste nicht laden lässt', async () => {
      vi.mocked(ladeAktivePreisliste).mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
        .mockResolvedValue(LAEUFT)
      await baue()
      expect(await screen.findByText('Es ließ sich nicht prüfen, ob gerade Festpreise gelten')).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
      expect(await screen.findByText(/Gerade gelten Festpreise: „Sommerfest“/)).toBeDefined()
      expect(screen.queryByText('Es ließ sich nicht prüfen, ob gerade Festpreise gelten')).toBeNull()
    })

    it('sagt beim Ausblenden, dass sich nicht prüfen ließ, ob die Festpreise gelten', async () => {
      vi.mocked(ladeAktivePreisliste).mockRejectedValue(new AppError('Keine Verbindung.', { klasse: 'netz' }))
      await baue()
      await screen.findByText('Es ließ sich nicht prüfen, ob gerade Festpreise gelten')
      fireEvent.click(screen.getByRole('button', { name: 'Sommerfest: Ausblenden' }))
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.getByText('Ob diese Festpreise gerade gelten, ließ sich nicht prüfen.')).toBeDefined()
      expect(dialog.queryByText(/Diese Festpreise gelten gerade/)).toBeNull()
    })

    it('sagt beim Ausblenden auch während des Ladens, dass sich nicht prüfen ließ, ob die Festpreise gelten', async () => {
      vi.mocked(ladeAktivePreisliste).mockReturnValue(new Promise(() => {}))
      await baue()
      fireEvent.click(screen.getByRole('button', { name: 'Sommerfest: Ausblenden' }))
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.getByText('Ob diese Festpreise gerade gelten, ließ sich nicht prüfen.')).toBeDefined()
    })

    it('warnt beim Löschen einer gerade geltenden Liste', async () => {
      vi.mocked(ladeLoeschbarkeit).mockResolvedValue(new Set(['s1']))
      vi.mocked(ladeAktivePreisliste).mockResolvedValue(LAEUFT)
      await baue()
      await screen.findByText(/Gerade gelten Festpreise/)
      fireEvent.click(screen.getByRole('button', { name: 'Sommerfest: Löschen' }))
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.getByText('Diese Festpreise gelten gerade. Ab sofort gelten wieder die normalen Preise, außer eine andere Festpreisliste ist an der Reihe.')).toBeDefined()
    })

    it('zeigt einen Hinweis mit „Erneut versuchen“, wenn sich die Beendungen nicht laden lassen', async () => {
      vi.mocked(ladeBeendungen).mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
        .mockResolvedValue([])
      await baue()
      expect(await screen.findByText('Der Verlauf ist unvollständig')).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
      await waitFor(() => expect(screen.queryByText('Der Verlauf ist unvollständig')).toBeNull())
      expect(ladeBeendungen).toHaveBeenCalledTimes(2)
    })

    it('zeigt im Verlauf, wer wann beendet hat', async () => {
      vi.mocked(ladeUebersteuerungen).mockResolvedValue([
        { id: 'u1', preislisteId: 's1', bezeichnung: 'Sommerfest', giltAb: '2026-07-12T16:00:00Z',
          giltBis: '2026-07-12T21:00:00Z', erstelltAm: '2026-07-12T15:59:00Z' },
      ])
      vi.mocked(ladeBeendungen).mockResolvedValue([
        // deckt die Anordnung u1: von liegt in ihrem Zeitraum
        { id: 'b1', preislisteId: 's1', bezeichnung: 'Sommerfest', von: '2026-07-12T19:04:00Z',
          bis: '2026-07-12T21:00:00Z', beendetVon: 'Anna' },
        // keine Anordnung dazu (Wiederholung), Liste inzwischen geloescht
        { id: 'b2', preislisteId: 's9', bezeichnung: 'Weinfest', von: '2026-07-17T17:30:00Z',
          bis: '2026-07-17T20:00:00Z', beendetVon: 'Ben' },
      ])
      await baue()
      expect(await screen.findByText(
        'Sommerfest: 12.07.2026, 18:00 bis 12.07.2026, 23:00, beendet von Anna um 21:04',
      )).toBeDefined()
      expect(screen.getByText('Weinfest: beendet von Ben am 17.07.2026 um 19:30')).toBeDefined()
    })

    /** So viele Eintraege, der erste am 01.07.2026, der juengste zuletzt. */
    function eingeschaltet(anzahl: number) {
      vi.mocked(ladeUebersteuerungen).mockResolvedValue(Array.from({ length: anzahl }, (_, i) => ({
        id: `u${i}`, preislisteId: 's1', bezeichnung: `Fest ${i + 1}`, giltAb: `2026-07-0${i + 1}T16:00:00Z`,
        giltBis: `2026-07-0${i + 1}T21:00:00Z`, erstelltAm: `2026-07-0${i + 1}T15:59:00Z`,
      })))
    }
    const feste = () => screen.getAllByText(/^Fest \d: /).map((e) => e.textContent?.split(':')[0])

    it('zeigt unter „Eingeschaltet“ die fünf neuesten und auf Wunsch alle (Spez 3.99)', async () => {
      eingeschaltet(7)
      await baue()
      const neueste = ['Fest 7', 'Fest 6', 'Fest 5', 'Fest 4', 'Fest 3']
      expect(feste()).toEqual(neueste)
      fireEvent.click(screen.getByRole('button', { name: 'Alle 7 zeigen' }))
      expect(feste()).toEqual([...neueste, 'Fest 2', 'Fest 1'])
      fireEvent.click(screen.getByRole('button', { name: 'Nur die neuesten zeigen' }))
      expect(feste()).toEqual(neueste)
    })

    it('bietet bei fünf Einträgen kein „Alle zeigen“ an (Spez 3.99)', async () => {
      eingeschaltet(5)
      await baue()
      expect(feste()).toHaveLength(5)
      expect(screen.queryByRole('button', { name: /^Alle/ })).toBeNull()
    })

    it('zeigt im Verlauf den Namen beim Einschalten, nicht den von heute', async () => {
      // s1 heisst heute „Sommerfest“ (LISTEN oben); eingeschaltet wurde sie
      // als „Sommerfest 2025“ (Handabnahme 25.11.2026, Befund B-1).
      vi.mocked(ladeUebersteuerungen).mockResolvedValue([
        { id: 'u1', preislisteId: 's1', bezeichnung: 'Sommerfest 2025', giltAb: '2026-07-12T16:00:00Z',
          giltBis: '2026-07-12T21:00:00Z', erstelltAm: '2026-07-12T15:59:00Z' },
      ])
      vi.mocked(ladeBeendungen).mockResolvedValue([
        { id: 'b3', preislisteId: 's1', bezeichnung: 'Sommerfest 2025', von: '2026-06-01T17:30:00Z',
          bis: '2026-06-01T20:00:00Z', beendetVon: 'Ben' },
      ])
      await baue()
      expect(await screen.findByText(
        'Sommerfest 2025: 12.07.2026, 18:00 bis 12.07.2026, 23:00',
      )).toBeDefined()
      expect(screen.getByText('Sommerfest 2025: beendet von Ben am 01.06.2026 um 19:30')).toBeDefined()
      expect(screen.queryByText(/^Sommerfest: /)).toBeNull()
    })
  })

  describe('Symbole, Zeilenaktionen und Rückfragen (Spezifikation 3.7)', () => {
    /** Die Namen der Knoepfe im offenen Dialog, in der Reihenfolge am Bildschirm. */
    function knoepfeImDialog(): string[] {
      return within(screen.getByRole('dialog')).getAllByRole('button').map((k) => k.textContent)
    }

    it('heisst „Bearbeiten“ statt „Ändern“', async () => {
      await baue()
      const knopf = screen.getByRole('button', { name: 'Sommerfest bearbeiten' })
      expect(knopf.textContent).toBe('Bearbeiten')
      expect(screen.queryByRole('button', { name: /Ändern/ })).toBeNull()
    })

    it('traegt an jeder Zelle beider Tabellen eine Kartenbeschriftung und die Knoepfe in Zeilenaktionen', async () => {
      vi.mocked(ladeSonderlisten).mockResolvedValue([SOMMERFEST, ALT])
      await baue()
      fireEvent.click(screen.getByRole('button', { name: 'Ausgeblendete anzeigen' }))
      const zellen = Array.from(document.querySelectorAll('table.kartenliste tbody td'))
      // Standardliste, Sommerfest, Altfest: je drei Zellen.
      expect(zellen).toHaveLength(9)
      expect(zellen.map((z) => z.getAttribute('data-label'))).toEqual([
        'Bezeichnung', 'Gültigkeit', 'Aktionen',
        'Bezeichnung', 'Gültigkeit', 'Aktionen',
        'Bezeichnung', 'Gültigkeit', 'Aktionen',
      ])
      for (const zelle of document.querySelectorAll('td[data-label="Aktionen"]')) {
        // Zeilenaktionen statt der alten umbrechenden Flexzeile; davor steht
        // seit 3.99 der Schalter der Zeile.
        expect(zelle.lastElementChild?.className).toContain('grid')
      }
    })

    it('klappt am Telefon die Knöpfe je Zeile auf, auch unter „Ausgeblendete“ (Spez 3.99)', async () => {
      vi.mocked(ladeSonderlisten).mockResolvedValue([SOMMERFEST, ALT])
      await baue()
      fireEvent.click(screen.getByRole('button', { name: 'Ausgeblendete anzeigen' }))
      pruefeZeilenschalter(3)
      for (const zeile of document.querySelectorAll('table.kompaktliste tbody tr')) {
        expect(telefonrollen(zeile)).toEqual(['Bezeichnung', 'Gültigkeit unter', 'Aktionen'])
      }
    })

    it('zeigt vor jedem wiederkehrenden Knopf sein Symbol', async () => {
      vi.mocked(ladeLoeschbarkeit).mockResolvedValue(new Set(['s2']))
      vi.mocked(ladeSonderlisten).mockResolvedValue([SOMMERFEST, GRILLABEND])
      await baue()
      const symbol = (name: string) =>
        screen.getByRole('button', { name }).querySelector('svg')?.getAttribute('data-symbol')
      expect(symbol('Neu')).toBe('neu')
      expect(symbol('Sommerfest bearbeiten')).toBe('bearbeiten')
      expect(symbol('Sommerfest: Einschalten bis …')).toBe('einschalten')
      expect(symbol('Sommerfest: Ausblenden')).toBe('ausblenden')
      expect(symbol('Grillabend: Löschen')).toBe('loeschen')
    })

    it('stellt die Art der Gültigkeit am Telefon in Schaltflächen (Spez 3.101)', async () => {
      await baue()
      fireEvent.click(screen.getByRole('button', { name: 'Neu' }))
      const punkte = within(screen.getByRole('radiogroup', { name: 'Art der Gültigkeit' })).getAllByRole('radio')
      expect(punkte).toHaveLength(3)
      for (const punkt of punkte) {
        const klassen = [...punkt.closest('label')!.classList]
        expect(klassen).toEqual(expect.arrayContaining(['min-h-touch', 'max-md:border', 'max-md:border-rand']))
      }
    })

    it('stellt im Formular Abbrechen vor Speichern, gleich breit', async () => {
      await baue()
      fireEvent.click(screen.getByRole('button', { name: 'Neu' }))
      expect(knoepfeImDialog()).toEqual(['Abbrechen', 'Speichern'])
      const fuss = within(screen.getByRole('dialog')).getByRole('button', { name: 'Speichern' }).parentElement
      expect(fuss?.className).toContain('grid-cols-paar')
    })

    it('sagt, dass die Bezeichnung fehlt, solange „Speichern“ deshalb grau ist (Spez 3.104)', async () => {
      await baue()
      fireEvent.click(screen.getByRole('button', { name: 'Neu' }))
      const dialog = within(screen.getByRole('dialog'))
      const satz = dialog.getByText('Bitte eine Bezeichnung eintragen.')
      const feld = dialog.getByLabelText('Bezeichnung')
      expect(feld.getAttribute('aria-describedby')).toBe(satz.id)
      fireEvent.change(feld, { target: { value: 'Sommer' } })
      expect(dialog.queryByText('Bitte eine Bezeichnung eintragen.')).toBeNull()
    })

    it('fragt vor dem Löschen mit „Abbrechen“ zuerst, rot und endgültig', async () => {
      vi.mocked(ladeLoeschbarkeit).mockResolvedValue(new Set(['s1']))
      await baue()
      fireEvent.click(await screen.findByRole('button', { name: 'Sommerfest: Löschen' }))
      expect(knoepfeImDialog()).toEqual(['Abbrechen', 'Löschen'])
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.getByRole('button', { name: 'Löschen' }).className).toContain('bg-gefahr')
      // Genau einmal: der eigene Endgueltig-Satz ist durch den der Rueckfrage ersetzt.
      expect(dialog.getAllByText('Das lässt sich nicht rückgängig machen.')).toHaveLength(1)

      fireEvent.click(dialog.getByRole('button', { name: 'Abbrechen' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(loescheFestpreise).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Sommerfest: Löschen' }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Löschen' }))
      await waitFor(() => expect(loescheFestpreise).toHaveBeenCalledTimes(1))
    })

    it('fragt vor dem Ausblenden mit „Abbrechen“ zuerst, ohne Rot und ohne Endgültig-Satz', async () => {
      await baue()
      fireEvent.click(screen.getByRole('button', { name: 'Sommerfest: Ausblenden' }))
      expect(knoepfeImDialog()).toEqual(['Abbrechen', 'Ausblenden'])
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.getByText('Mit „Einblenden“ lässt es sich zurücknehmen.')).toBeDefined()
      expect(dialog.queryByText('Das lässt sich nicht rückgängig machen.')).toBeNull()
      expect(dialog.getByRole('button', { name: 'Ausblenden' }).className).not.toContain('bg-gefahr')

      fireEvent.click(dialog.getByRole('button', { name: 'Abbrechen' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(blendeFestpreiseAus).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Sommerfest: Ausblenden' }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ausblenden' }))
      await waitFor(() => expect(blendeFestpreiseAus).toHaveBeenCalledTimes(1))
    })

    it('fragt vor „Jetzt beenden“ mit „Abbrechen“ zuerst, rot und endgültig', async () => {
      vi.mocked(ladeAktivePreisliste).mockResolvedValue({
        id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: '2026-08-01T21:00:00Z',
      })
      await baue()
      const oeffnen = await screen.findByRole('button', { name: 'Jetzt beenden' })
      expect(oeffnen.querySelector('svg')?.getAttribute('data-symbol')).toBe('beenden')
      fireEvent.click(oeffnen)
      expect(knoepfeImDialog()).toEqual(['Abbrechen', 'Jetzt beenden'])
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.getByRole('button', { name: 'Jetzt beenden' }).className).toContain('bg-gefahr')
      expect(dialog.getByText('Das lässt sich nicht rückgängig machen.')).toBeDefined()

      fireEvent.click(dialog.getByRole('button', { name: 'Abbrechen' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(beendeFestpreise).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Jetzt beenden' }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Jetzt beenden' }))
      await waitFor(() => expect(beendeFestpreise).toHaveBeenCalledTimes(1))
    })
  })

  describe('Einstiege zur Preisseite (Spezifikation 3.54)', () => {
    /** Zeigt Pfad und `state.angelegt` der aktuellen Route, damit die Weiterleitung messbar ist. */
    function Standort() {
      const { pathname, state } = useLocation()
      const angelegt = (state as { angelegt?: unknown } | null)?.angelegt === true
      return <output data-testid="standort">{`${pathname}|${angelegt ? 'angelegt' : '-'}`}</output>
    }

    /**
     * Mit Routes: Die Liste bleibt unter /verwaltung/preislisten stehen, die
     * Preisseite ist ein Platzhalter. So verschwindet die Liste nach der
     * Weiterleitung wirklich, wie in App.tsx.
     */
    async function baueMitRouten() {
      render(
        <SitzungKontext.Provider value={SITZUNG}>
          <MemoryRouter initialEntries={['/verwaltung/preislisten']}>
            <Routes>
              <Route path="/verwaltung/preislisten" element={<Preislisten client={CLIENT} />} />
              <Route path="/verwaltung/preislisten/:id" element={<p>Die Preisseite</p>} />
            </Routes>
            <Standort />
          </MemoryRouter>
        </SitzungKontext.Provider>,
      )
      await screen.findByRole('link', { name: 'Sommerfest' })
      await waitFor(() => expect(screen.queryByText(/Der Verlauf wird geladen/)).toBeNull())
    }

    const standort = () => screen.getByTestId('standort').textContent

    it('fuehrt aus jeder eingeblendeten und ausgeblendeten Festpreiszeile mit „Preise“ zur Preisseite', async () => {
      vi.mocked(ladeSonderlisten).mockResolvedValue([SOMMERFEST, ALT])
      await baue()
      fireEvent.click(screen.getByRole('button', { name: 'Ausgeblendete anzeigen' }))

      const sommerfest = screen.getByRole('link', { name: 'Sommerfest: Preise' })
      expect(sommerfest.getAttribute('href')).toBe('/verwaltung/preislisten/s1')
      expect(sommerfest.textContent).toBe('Preise')
      expect(sommerfest.querySelector('svg')?.getAttribute('data-symbol')).toBe('preise')

      const altfest = within(screen.getByRole('table', { name: 'Ausgeblendete Festpreise' }))
        .getByRole('link', { name: 'Altfest: Preise' })
      expect(altfest.getAttribute('href')).toBe('/verwaltung/preislisten/s3')
      expect(altfest.querySelector('svg')?.getAttribute('data-symbol')).toBe('preise')

      // Erstes Kind in Zeilenaktionen, in beiden Tabellen.
      for (const link of [sommerfest, altfest]) {
        expect(link.parentElement?.firstElementChild).toBe(link)
        expect(link.closest('td')?.getAttribute('data-label')).toBe('Aktionen')
      }

      // Der Link auf dem Namen bleibt.
      expect(screen.getByRole('link', { name: 'Sommerfest' }).getAttribute('href')).toBe('/verwaltung/preislisten/s1')
      expect(screen.getByRole('link', { name: 'Altfest' }).getAttribute('href')).toBe('/verwaltung/preislisten/s3')
    })

    it('bietet an der Zeile „Normale Preise“ keinen Link', async () => {
      await baue()
      const zeile = screen.getByText('Normale Preise').closest('tr')
      expect(zeile).not.toBeNull()
      expect(within(zeile!).queryByRole('link')).toBeNull()
      expect(screen.getAllByRole('link', { name: /: Preise$/ })).toHaveLength(1)
    })

    it('oeffnet nach dem Anlegen die Preisseite der neuen Liste', async () => {
      vi.mocked(speicherePreisliste).mockResolvedValue({
        id: 'neu-77', bezeichnung: 'Erntedank', gueltigVon: null, gueltigBis: null, wiederholungsregel: null, aktiv: true,
      })
      await baueMitRouten()
      expect(standort()).toBe('/verwaltung/preislisten|-')

      fireEvent.click(screen.getByRole('button', { name: 'Neu' }))
      fireEvent.change(screen.getByLabelText(/bezeichnung/i), { target: { value: 'Erntedank' } })
      fireEvent.click(screen.getByRole('radio', { name: 'Nur beim Einschalten' }))
      fireEvent.click(screen.getByRole('button', { name: /speichern/i }))

      expect(await screen.findByText('Die Preisseite')).toBeDefined()
      expect(standort()).toBe('/verwaltung/preislisten/neu-77|angelegt')
    })

    it('bleibt nach dem Bearbeiten auf den Preislisten', async () => {
      vi.mocked(speicherePreisliste).mockResolvedValue({ ...SOMMERFEST, bezeichnung: 'Sommerfest 2' })
      await baueMitRouten()

      fireEvent.click(screen.getByRole('button', { name: 'Sommerfest bearbeiten' }))
      const dialog = within(screen.getByRole('dialog'))
      fireEvent.change(dialog.getByLabelText(/bezeichnung/i), { target: { value: 'Sommerfest 2' } })
      fireEvent.click(dialog.getByRole('button', { name: /speichern/i }))

      // Erst wenn das Speichern sichtbar fertig ist (die Liste laedt neu),
      // sagt der unveraenderte Pfad etwas.
      await waitFor(() => expect(ladeSonderlisten).toHaveBeenCalledTimes(2))
      expect(standort()).toBe('/verwaltung/preislisten|-')
      expect(screen.queryByText('Die Preisseite')).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })
})

describe('Preislisten: Zeitfenster prüfen (Spez 3.55)', () => {
  it('nennt den Grund statt nur Speichern zu sperren, wenn „Bis“ nicht nach „Von“ liegt', async () => {
    await baue()
    fireEvent.click(screen.getByRole('button', { name: 'Sommerfest bearbeiten' }))
    const dialog = within(screen.getByRole('dialog'))
    const speichern = dialog.getByRole('button', { name: /speichern/i }) as HTMLButtonElement
    expect(speichern.disabled).toBe(false)
    expect(dialog.queryByText('„Bis“ muss nach „Von“ liegen.')).toBeNull()

    fireEvent.change(dialog.getByLabelText(/^bis$/i), { target: { value: '2026-08-01T02:00' } })
    expect(dialog.getByText('„Bis“ muss nach „Von“ liegen.')).toBeDefined()
    expect(speichern.disabled).toBe(true)
  })

  it('nennt ein halb ausgefülltes „Von“ beim Verlassen', async () => {
    await baue()
    fireEvent.click(screen.getByRole('button', { name: 'Sommerfest bearbeiten' }))
    const dialog = within(screen.getByRole('dialog'))
    const von = dialog.getByLabelText(/^von$/i)
    Object.defineProperty(von, 'validity', { value: { badInput: true }, configurable: true })
    fireEvent.change(von, { target: { value: '' } })
    fireEvent.blur(von)
    const satz = dialog.getByText(
      '„Von“ ist kein vollständiger Zeitpunkt. Bitte Datum mit vierstelligem Jahr und Uhrzeit eintragen.',
    )
    expect(von.getAttribute('aria-describedby')).toBe(satz.id)
    expect((dialog.getByRole('button', { name: /speichern/i }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('nennt ein leeres Fenster', async () => {
    await baue()
    fireEvent.click(screen.getByRole('button', { name: 'Sommerfest bearbeiten' }))
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.change(dialog.getByLabelText(/^bis$/i), { target: { value: '' } })
    expect(dialog.getByText('Bitte „Von“ und „Bis“ eintragen.')).toBeDefined()
  })
})
