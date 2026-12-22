import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Artikel } from './Artikel'
import {
  ladeArtikel,
  ladeEinkaufspreise,
  ladeGlaspreisHerkunft,
  ladePreishistorie,
  ladeStandardverkaufspreise,
  loescheArtikel,
  speichereArtikel,
} from '../../data/artikel'
import type { Artikel as Artikelsatz, Glaspreisherkunft } from '../../data/artikel'
import { ladeKategorien } from '../../data/kategorie'
import type { Kategorie } from '../../data/kategorie'
import { AppError, zuAppError } from '../../lib/errors'
import { formatCent } from '../../lib/money'
import type { Kassenclient } from '../../lib/supabase'
import { pruefeZeilenschalter, telefonrollen } from '../../test/zeilenschalter'

/**
 * Geprueft wird die SEITE, nicht PostgREST: Die beiden Datenmodule sind
 * ersetzt und antworten kontrolliert; ihre eigenen Tests stehen in
 * src/data/artikel.test.ts und src/data/kategorie.test.ts.
 *
 * Der Client ist ein beliebiges Objekt (Ruling R17). Die Seite bekommt ihn als
 * Prop und importiert ihn nicht — src/lib/supabase.ts wirft beim Auswerten des
 * Moduls ohne Umgebung, und ein Import zoege diesen Wurf hierher.
 *
 * Bewusst OHNE SitzungKontext.Provider (Ruling R26), wie
 * Kategorien.dom.test.tsx: Diese Maske liest die Sitzung nicht. Ein Rahmen,
 * den die Komponente nicht braucht, waere eine Behauptung ueber ihre
 * Abhaengigkeiten, die nicht stimmt.
 *
 * MIT MemoryRouter dagegen, wie Zaehlung.dom.test.tsx: Seit Ruling R36 traegt
 * der Kasten "Ohne Gruppe kein Getränk" einen <Link> zur
 * Kategorienpflege, und ohne Router wirft react-router beim Rendern — und
 * zwar auch in den Faellen, die den Kasten gar nicht zeigen, denn geworfen
 * wird beim Rendern des Elements. Der Rahmen ist damit keine Behauptung ins
 * Blaue, sondern genau die Abhaengigkeit, die es gibt.
 *
 * KEIN Eurozeichen in den Erwartungen: Betraege AM BILDSCHIRM werden ueber
 * formatCent aus src/lib/money.ts erwartet. Intl setzt vor das
 * Waehrungssymbol ein schmales geschuetztes Leerzeichen (U+202F); ein
 * handgeschriebenes "3,50 €" schluege fehl, obwohl die Ausgabe stimmt.
 *
 * FELDWERTE dagegen stehen als Literale da ("3,50", "0,80", "3456,00"). Sie
 * kommen aus centAlsDezimal — ohne Tausenderpunkt, ohne Waehrungszeichen und
 * ohne Sonderleerzeichen. Genau deshalb sind sie hier wortwoertlich
 * hinschreibbar, und genau das soll gemessen werden: dass das Eingabefeld
 * eine wieder parsbare Zahl zeigt und keine Anzeigeform.
 */
vi.mock('../../data/artikel')
vi.mock('../../data/kategorie')

const CLIENT = {} as Kassenclient

const KAT_BIER: Kategorie = { id: 'k-bier', bezeichnung: 'Bier', sortierung: 10, aktiv: true }
const KAT_WEIN: Kategorie = { id: 'k-wein', bezeichnung: 'Wein', sortierung: 20, aktiv: true }

const PILS: Artikelsatz = {
  id: 'a-pils',
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  kategorieId: 'k-bier',
  kategorieName: 'Bier',
  gebindeGroesse: 20,
  mindestbestand: 10,
  zielbestand: 40,
  aktiv: true,
  glaeserJeFlasche: 1,
  pfandFlascheCent: null,
  pfandKastenCent: null,
}

/**
 * Bezeichnung und Kategoriename sind absichtlich VERSCHIEDEN ('Riesling' in
 * der Kategorie 'Wein'). Hiessen beide gleich, faende getByRole('cell', …)
 * zwei Zellen, und die Spaltenpruefung unten liefe ins Leere.
 */
const RIESLING: Artikelsatz = {
  id: 'a-riesling',
  bezeichnung: 'Riesling',
  groesse: '0,2 l',
  kategorieId: 'k-wein',
  kategorieName: 'Wein',
  gebindeGroesse: 6,
  mindestbestand: 5,
  zielbestand: 12,
  aktiv: false,
  glaeserJeFlasche: 1,
  pfandFlascheCent: null,
  pfandKastenCent: null,
}

const LEERZUSTAND = /Noch kein Getränk angelegt/
const GELD_SATZ = 'Bitte einen Betrag wie 3,50 eingeben.'
/** Ruling R78 — ein Satz fuer alle Ganzzahlfelder, nach dem Muster des Geldsatzes. */
const GANZZAHL_SATZ = 'Bitte eine ganze Zahl wie 12 eingeben.'
/**
 * Ruling R122 — der Satz zur lesbaren Zahl UNTER der Grenze des Feldes. Ein
 * eigener, weil GANZZAHL_SATZ eine Schreibweise beanstandet: Wer 0 in die
 * Gebindegroesse tippt, hat eine ganze Zahl getippt, nur die falsche.
 */
const AB_1_SATZ = 'Bitte eine ganze Zahl ab 1 eingeben.'
const AB_0_SATZ = 'Bitte eine ganze Zahl ab 0 eingeben.'
const HISTORIE_SATZ = 'Preisänderungen werden angehängt; frühere Stände bleiben erhalten.'
const SK072 =
  'Von diesem Getränk wurde bereits verkauft oder gebucht. Es kann nicht gelöscht, aber deaktiviert werden.'
const SK071 = 'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.'

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeArtikel).mockResolvedValue([])
  vi.mocked(ladeEinkaufspreise).mockResolvedValue(new Map())
  // Spez 3.82: kein Getraenk mit einem Einkauf, aus dem ein Preis je Glas folgt.
  vi.mocked(ladeGlaspreisHerkunft).mockResolvedValue(new Map())
  vi.mocked(ladeStandardverkaufspreise).mockResolvedValue(new Map())
  vi.mocked(ladeKategorien).mockResolvedValue([KAT_BIER, KAT_WEIN])
  vi.mocked(ladePreishistorie).mockResolvedValue([])
  vi.mocked(speichereArtikel).mockResolvedValue({ preisAngehaengt: false })
  vi.mocked(loescheArtikel).mockResolvedValue(undefined)
})

function baue() {
  render(
    <MemoryRouter>
      <Artikel client={CLIENT} />
    </MemoryRouter>,
  )
}

/** Rendert und wartet, bis der erste Ladevorgang durch ist. */
async function baueMitListe(
  artikel: Artikelsatz[],
  verkaufspreise: Map<string, number> = new Map(),
  einkaufspreise: Map<string, number | null> = new Map(),
  glaspreisHerkunft: Map<string, Glaspreisherkunft> = new Map(),
) {
  vi.mocked(ladeArtikel).mockResolvedValue(artikel)
  vi.mocked(ladeStandardverkaufspreise).mockResolvedValue(verkaufspreise)
  vi.mocked(ladeEinkaufspreise).mockResolvedValue(einkaufspreise)
  vi.mocked(ladeGlaspreisHerkunft).mockResolvedValue(glaspreisHerkunft)
  baue()
  await screen.findByRole('table')
}

/**
 * Die Zellen einer Zeile in ihrer Reihenfolge. Absichtlich die ganze Zeile und
 * nicht einzelne Treffer: Nur so faellt auf, wenn Verkaufs- und Einstandspreis
 * vertauscht in den Spalten landen — beide sind Betraege, und einzeln gesucht
 * saehe die Vertauschung genau richtig aus.
 */
function zeilenTexte(bezeichnung: string): string[] {
  const zeile = screen.getByRole('cell', { name: bezeichnung }).closest('tr')
  if (zeile === null) throw new Error(`Keine Tabellenzeile fuer ${bezeichnung} gefunden`)
  return [...zeile.querySelectorAll('td')].map((zelle) => zelle.textContent ?? '')
}

/** Oeffnet das Formular fuer einen vorhandenen Artikel und wartet darauf. */
async function oeffneBearbeiten(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `${name} bearbeiten` }))
  await warteAufFormular()
}

/**
 * Oeffnet das leere Formular, wartet darauf und waehlt die Gruppe „Bier“: Seit
 * Spez 3.104 ist keine vorgewaehlt, und ohne Gruppe speichert nichts. Die
 * Faelle zur Gruppe selbst uebergeben null.
 */
async function oeffneAnlegen(gruppe: string | null = 'k-bier') {
  fireEvent.click(await screen.findByRole('button', { name: 'Getränk anlegen' }))
  await warteAufFormular()
  if (gruppe !== null) {
    fireEvent.change(screen.getByLabelText('Gruppe'), { target: { value: gruppe } })
  }
}

/**
 * Wartet, bis der Dialog WIRKLICH offen ist — auf die Rolle und nicht auf ein
 * Feld darin.
 *
 * Der Unterschied ist kein Geschmack, sondern die Ursache eines Flackerns
 * (gemessen am 05.09.2026 unter Last): Ein <dialog> ohne `open`-Attribut ist
 * in jsdom `display: none`. `getByLabelText` sieht trotzdem hinein — mit einer
 * Probe nachgemessen: Feld 1, Knopf 0, Dialog 0 —, `getByRole` dagegen nicht,
 * denn es haelt sich an den Baum der Barrierefreiheit. Das `open`-Attribut
 * setzt aber erst der Effekt in Dialog.tsx ueber showModal(), und in dieser
 * Maske kommt das Oeffnen aus einem Versprechen (oeffneAendern laedt erst die
 * Preishistorie), also von AUSSERHALB von act(): React malt das Formular, der
 * Effekt kommt hinterher. Wer auf das Feld wartet, ist damit unter Last zu
 * frueh dran, und das naechste getByRole im Test scheitert mit "Unable to
 * find an accessible element" — genau die beiden Ausfaelle, die im
 * Parallellauf auftraten.
 */
async function warteAufFormular() {
  await screen.findByRole('dialog')
}

/**
 * Die erste Kennung hinter aria-describedby. Seit den Erklaerungen an den
 * Feldern steht dort mehr als der Fehlersatz: Der Fehler kommt zuerst, die
 * Erklaerung danach.
 */
function erstesBeschreibendes(feld: HTMLElement): string | undefined {
  return feld.getAttribute('aria-describedby')?.split(' ')[0]
}

/** Die Werte, die beim n-ten Aufruf an speichereArtikel gingen. */
function gespeicherteWerte(n = 0) {
  return vi.mocked(speichereArtikel).mock.calls[n]?.[1]
}

/**
 * Der Text hinter aria-describedby, Kennung fuer Kennung aufgeloest. Auf
 * Modulebene, weil ihn seit Spez 3.78 auch die Faelle zu „Verkauft als“
 * brauchen.
 */
function beschreibung(feld: HTMLElement): string {
  return (feld.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
}

describe('Artikel — die Erklärungen an den Feldern', () => {
  it.each([
    [
      'Nachbestellen ab (Stück)',
      'Fällt der Bestand unter diese Menge, steht das Getränk auf der Einkaufsliste. In Flaschen, nicht in Kästen oder Kartons.',
    ],
    [
      'Auffüllen auf (Stück)',
      'So viel soll nach dem Einkauf da sein. Die Einkaufsliste rechnet die Kästen oder Kartons aus.',
    ],
    [
      'Flaschen je Kasten oder Karton',
      'Wie viele Flaschen in einem Kasten oder Karton sind, zum Beispiel 24.',
    ],
    [
      'Einkaufspreis je Flasche',
      'Was eine Flasche im Einkauf kostet. Daraus rechnet die App den Verdienst.',
    ],
  ])('beschreibt das Feld „%s“ mit seiner Erklärung', async (feld, satz) => {
    baue()
    await oeffneAnlegen()

    expect(beschreibung(screen.getByLabelText(feld))).toContain(satz)
  })
})

describe('Artikel — Leerzustand', () => {
  it('zeigt den Satz und den Knopf zum Anlegen, statt einer leeren Flaeche', async () => {
    baue()

    expect(
      await screen.findByText(
        'Getränke sind die Kacheln an der Kasse: Preis, Bestand und Umsätze hängen an ihnen.',
      ),
    ).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Noch kein Getränk angelegt' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Getränk anlegen' })).toBeDefined()
    // Keine Tabelle mit null Zeilen daneben — der Leerzustand ersetzt sie.
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('sperrt das Anlegen mit einem Satz, solange es keine Kategorie gibt', async () => {
    vi.mocked(ladeKategorien).mockResolvedValue([])
    baue()

    expect(await screen.findByRole('heading', { name: 'Ohne Gruppe kein Getränk' })).toBeDefined()
    expect(
      screen.getByText(
        'Jedes Getränk gehört zu genau einer Gruppe. Bitte zuerst eine Gruppe anlegen.',
      ),
    ).toBeDefined()
    // Ein leeres Auswahlfeld waere die schlechtere Antwort: Das Formular
    // liesse sich ausfuellen und scheiterte erst beim Speichern.
    expect(
      screen.getByRole('button', { name: 'Getränk anlegen' }).hasAttribute('disabled'),
    ).toBe(true)
  })

  it('bietet den Weg zur Kategorienpflege gleich daneben an', async () => {
    // Ruling R36 (dieselbe Regel wie im Leerzustand der Zaehlmaske): Ein
    // Kasten, dessen Satz eine Handlung verlangt ("Bitte zuerst eine
    // Gruppe anlegen"), traegt die Handlung daneben. Ohne den Verweis endet
    // die Maske in einer Sackgasse — der Knopf "Neu" ist gesperrt, und wohin
    // man stattdessen soll, muesste man raten. Eine Rollenfrage braucht der
    // Verweis hier nicht: Diese Seite liegt hinter RequireRolle('verwalter'),
    // wer sie sieht, darf auch Kategorien pflegen.
    vi.mocked(ladeKategorien).mockResolvedValue([])
    baue()

    const verweis = await screen.findByRole('link', { name: 'Zur Gruppenpflege' })
    expect(verweis.getAttribute('href')).toBe('/verwaltung/kategorien')
  })
})

describe('Artikel — Zweck der Seite', () => {
  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    await baueMitListe([PILS])

    expect(screen.getByRole('heading', { level: 2, name: 'Getränke' })).toBeDefined()
    expect(screen.getByText(/Die Getränke mit Preisen, Flaschen je Kasten oder Karton/).textContent)
      .toMatch(/an denen „Knapp“ und die Einkaufsliste hängen\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=artikel#artikel')
  })
})

describe('Artikel — Liste', () => {
  it('traegt weiche Trennzeichen in den langen Koepfen und ausgeschriebene Rollen', async () => {
    // BEIDES IST TRAGEND UND BEIDES UNSICHTBAR, deshalb ein eigener Fall.
    //
    // Die Trennzeichen (U+00AD): Die acht Koepfe sind die Mindestbreite der
    // Tabelle. Ohne sie braucht sie 772 px — mehr als die 736 px, die die
    // Shell mit `max-w-3xl` ueberhaupt hergibt, also laeuft sie auf JEDEM
    // Bildschirm ueber. Mit ihnen sind es 733 px bei 736 und 605 px bei 608
    // (am gebauten CSS gemessen).
    //
    // Die Rollen: Unter der Kartenbreite macht `display: block` aus den Zellen
    // Kaesten und nimmt dem Baum der Barrierefreiheit dabei still die
    // Tabellensemantik. Ausgeschrieben ueberlebt sie das — hier steht, dass
    // sie ausgeschrieben ist.
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))

    expect(screen.getAllByRole('columnheader').map((k) => k.textContent)).toEqual([
      'Bezeich\u00ADnung',
      'Größe',
      'Gruppe',
      'Normaler Preis',
      'Einkaufs\u00ADpreis',
      'Nachbe\u00ADstellen ab (Stück)',
      'Aktiv',
      'Aktionen',
    ])
    expect(screen.getByRole('table').getAttribute('role')).toBe('table')
    // `kartenliste` ist der einzige Aufhaenger der Kartenansicht (index.css,
    // unter 48rem). Faellt die Klasse weg, bleibt am Handy die Tabelle
    // stehen — und niemand merkt es, weil jsdom kein Layout rechnet.
    expect(screen.getByRole('table').classList.contains('kartenliste')).toBe(true)
    // Und ohne data-label traegt in der Kartenansicht keine Zeile mehr ihren
    // Namen: die Beschriftung kommt aus dem Attribut, nicht aus dem Kopf.
    expect(screen.getAllByRole('cell').map((z) => z.getAttribute('data-label'))).toEqual([
      'Bezeichnung',
      'Größe',
      'Gruppe',
      'Normaler Preis',
      'Einkaufspreis',
      'Nachbestellen ab (Stück)',
      'Aktiv',
      'Aktionen',
    ])
  })

  it('zeigt Verkaufs- und Einstandspreis in ihren eigenen Spalten', async () => {
    await baueMitListe(
      [PILS],
      new Map([['a-pils', 350]]),
      new Map([['a-pils', 80]]),
    )

    expect(zeilenTexte('Pils')).toEqual([
      'Pils',
      // Spez 3.79: das Pfand als zweite Zeile in der Zelle „Größe“.
      '0,5 l Pfand nicht eingetragen',
      'Bier',
      formatCent(350),
      formatCent(80),
      '10',
      'Ja',
      'Bearbeiten',
    ])
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })

  it('zeigt Worte fuer einen fehlenden Einstands- und Verkaufspreis (Ruling R18)', async () => {
    // Einstandspreis null heisst UNBEKANNT (F-62); ein fehlender Eintrag in
    // der Verkaufspreis-Map heisst "kein Preisstand". Keines davon ist 0, die
    // 0 waere ein Preis (Freigetraenk). Spezifikation 3.8: Worte statt "—".
    await baueMitListe([RIESLING], new Map(), new Map([['a-riesling', null]]))

    expect(zeilenTexte('Riesling')).toEqual([
      'Riesling',
      '0,2 l Pfand nicht eingetragen',
      'Wein',
      'kein Preis',
      'unbekannt',
      '5',
      'Nein',
      'Bearbeiten',
    ])
  })
})

describe('Artikel — Ladefehler', () => {
  it('zeigt den Satz des AppError und KEINE leere Tabelle', async () => {
    // OHNE SK-Code, und das ist der Punkt: Seit Ruling R25 (b5a16f6) reicht
    // zuAppError einen fertigen AppError unveraendert durch, also auch der
    // zweite Durchlauf in useAsync. Vorher haette dieser Fall den Satz durch
    // "Der Vorgang wurde vom Server abgelehnt." ersetzt bekommen. Zugesichert
    // ist damit genau das, was die Seite leistet: fehler.message und kein
    // eigener Wortlaut.
    vi.mocked(ladeArtikel).mockRejectedValue(
      new AppError('Die Getränke konnten nicht gelesen werden.', {
        klasse: 'dauerhaft',
        code: '42501',
      }),
    )
    baue()

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Die Getränke konnten nicht gelesen werden\./)
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

/**
 * Hier bleibt der SPEICHERWEG DER SEITE: was an die RPC geht, was das
 * Speichern blockiert, dass jedes der beiden Felder seinen eigenen Satz
 * bekommt, und dass ein leeres Feld null bedeutet.
 *
 * Das VERHALTEN DES BAUSTEINS — Zurueckschreiben beim Verlassen und der
 * Meldeweg aus Ruling R33 — wird seit Etappe 5 in
 * src/components/Geldfeld.dom.test.tsx gemessen, wo die Komponente wohnt.
 */
describe('Artikel — das Geldfeld', () => {
  it('gibt 350 an speichereArtikel weiter, wenn „3,50" eingegeben wurde', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.change(screen.getByLabelText('Verkaufspreis'), { target: { value: '3,50' } })
    fireEvent.blur(screen.getByLabelText('Verkaufspreis'))
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    // Cent als Ganzzahl, nicht 3.5 — eine Fliesskommazahl faellt hier auf.
    expect(gespeicherteWerte()?.preisCent).toBe(350)
    expect(Number.isInteger(gespeicherteWerte()?.preisCent)).toBe(true)
  })

  it('blockiert das Speichern bei unlesbarer Eingabe und zeigt den Satz', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.change(screen.getByLabelText('Verkaufspreis'), { target: { value: 'drei fuffzig' } })
    // ABSICHTLICH OHNE blur: Ein Klick auf Speichern loest in jsdom kein
    // Verlassen des Feldes aus. Wer nur beim Verlassen pruefte, schickte die
    // unlesbare Eingabe hier als null weg — also "kein neuer Preisstand",
    // still und ohne Meldung.
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(await screen.findByText(GELD_SATZ)).toBeDefined()
    await waitFor(() => expect(speichereArtikel).not.toHaveBeenCalled())
    // Das Formular bleibt offen und behaelt die Eingabe.
    expect((screen.getByLabelText('Verkaufspreis') as HTMLInputElement).value).toBe('drei fuffzig')
  })

  it('gibt jedem der beiden Geldfelder seinen eigenen Satz', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.change(screen.getByLabelText('Verkaufspreis'), { target: { value: 'viel' } })
    fireEvent.change(screen.getByLabelText('Einkaufspreis je Flasche'), { target: { value: 'wenig' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    // Zwei wortgleiche Saetze — ohne eigene Kennung je Feld waeren sie am
    // Screenreader nicht auseinanderzuhalten.
    const meldungen = await screen.findAllByRole('alert')
    expect(meldungen).toHaveLength(2)

    const verkauf = screen.getByLabelText('Verkaufspreis')
    const einstand = screen.getByLabelText('Einkaufspreis je Flasche')
    const verkaufsId = erstesBeschreibendes(verkauf)
    const einstandsId = erstesBeschreibendes(einstand)
    expect(verkaufsId).not.toBeNull()
    expect(einstandsId).not.toBe(verkaufsId)
    expect(document.getElementById(verkaufsId ?? '')?.textContent).toBe(GELD_SATZ)
    expect(document.getElementById(einstandsId ?? '')?.textContent).toBe(GELD_SATZ)
  })

  it('behandelt ein leeres Feld als null und nicht als 0', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    // null heisst "keinen Preisstand anhaengen" bzw. "Einstandspreis
    // unbekannt". Eine 0 waere ein Preis — das Freigetraenk fuer Helfer.
    expect(gespeicherteWerte()?.preisCent).toBeNull()
    expect(gespeicherteWerte()?.einkaufspreisCent).toBeNull()
  })
})

describe('Artikel — die Zahlenfelder (Befund N6, Rulings R62 und R78)', () => {
  /**
   * Der Befund in einem Satz: `Number.parseInt('1e2', 10)` ist 1. Bis Ruling
   * R99 waren diese Felder <input type="number">, und ein Browser nimmt "1e2"
   * darin als gueltige Eingabe an — die Verwalterin sah "1e2" im Feld,
   * gespeichert wurde 1, und nichts scheiterte dabei.
   *
   * "1e2" BLEIBT DER FALL DIESER FAELLE, obwohl das Feld seit R99 ein
   * Textfeld ist und jeden Text unveraendert durchreicht: Es ist die Eingabe,
   * die durch JEDE eingebaute Pruefung eines Browsers kommt und trotzdem
   * falsch gelesen wurde. Fuer die Zwischeneingabe, die das Zahlenfeld
   * verschluckte, steht der Fall mit "2." am Ende dieses Blocks.
   *
   * KORRIGIERT AM 05.09.2026, mit einer Probe in diesem Projekt nachgemessen:
   * Hier stand, "2.5" sei wegen step="1" nach der eingebauten Formularpruefung
   * ungueltig, und jsdom lasse das Abschicken deshalb gar nicht erst zu. Fuer
   * jsdom 28 stimmt das nicht — `validity.stepMismatch` ist dort immer false,
   * und das Formular wird abgeschickt. Seit Ruling R99 traegt ohnehin kein
   * Feld mehr ein step.
   */
  it('blockiert das Speichern bei „1e2" im Mindestbestand und zeigt den Satz', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.change(screen.getByLabelText('Nachbestellen ab (Stück)'), { target: { value: '1e2' } })
    // ABSICHTLICH OHNE blur, wie beim Geldfeld: Ein Klick auf Speichern loest
    // in jsdom kein Verlassen des Feldes aus, und die Eingabetaste im Feld
    // erst recht nicht. Wer nur beim Verlassen pruefte, schickte hier
    // stillschweigend 100 statt 1 — pardon: 1 statt 100.
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(await screen.findByText(GANZZAHL_SATZ)).toBeDefined()
    await waitFor(() => expect(speichereArtikel).not.toHaveBeenCalled())
    // Ruling R33: Der Knopf ist gesperrt, solange der Satz steht.
    expect(screen.getByRole('button', { name: 'Speichern' }).hasAttribute('disabled')).toBe(true)
    // Und die Eingabe bleibt stehen — wer sich vertippt hat, soll sehen, was
    // er getippt hat.
    expect((screen.getByLabelText('Nachbestellen ab (Stück)') as HTMLInputElement).value).toBe('1e2')
  })

  it('meldet den Satz an seinem Feld und nimmt ihn nach der Korrektur zurueck', async () => {
    baue()
    await oeffneAnlegen()

    const feld = screen.getByLabelText('Flaschen je Kasten oder Karton') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '2.5' } })
    fireEvent.blur(feld)

    // Ruling R33: Ohne Meldeweg endet "Speichern" fuer eine Verwalterin am
    // Screenreader an einem still gesperrten Knopf.
    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toBe(GANZZAHL_SATZ)
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    expect(meldung.getAttribute('id')).not.toBeNull()
    expect(erstesBeschreibendes(feld)).toBe(meldung.getAttribute('id'))

    fireEvent.change(feld, { target: { value: '20' } })

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(feld.getAttribute('aria-invalid')).toBe('false')
    // Die Erklaerung bleibt als Beschreibung stehen, der Fehler geht.
    expect(feld.getAttribute('aria-describedby')).not.toContain(meldung.getAttribute('id') ?? '?')
  })

  it('gibt jedem der drei Zahlenfelder seinen eigenen Satz', async () => {
    baue()
    await oeffneAnlegen()

    // ALLE DREI mit "1e2": Es ist die Eingabe, die durch jede eingebaute
    // Pruefung eines Browsers kommt — als ZAHL ist sie 100, also schrittgenau
    // und ueber jedem Minimum — und trotzdem von Number.parseInt als 1
    // gelesen wurde. Genau das ist Befund N6. Seit Ruling R99 ist das Feld
    // ein Textfeld und reicht jeden Text durch; "2.5" taete es hier also
    // ebenfalls, und der Weg ueber blur (Fall darueber) zeigt den Satz dafuer.
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.change(screen.getByLabelText('Flaschen je Kasten oder Karton'), { target: { value: '1e2' } })
    fireEvent.change(screen.getByLabelText('Nachbestellen ab (Stück)'), { target: { value: '1e2' } })
    fireEvent.change(screen.getByLabelText('Auffüllen auf (Stück)'), { target: { value: '1e2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    // Drei wortgleiche Saetze — ohne eigene Kennung je Feld waeren sie am
    // Screenreader nicht auseinanderzuhalten.
    const meldungen = await screen.findAllByRole('alert')
    expect(meldungen).toHaveLength(3)

    const ids = ['Flaschen je Kasten oder Karton', 'Nachbestellen ab (Stück)', 'Auffüllen auf (Stück)'].map((name) =>
      erstesBeschreibendes(screen.getByLabelText(name)),
    )
    expect(new Set(ids).size).toBe(3)
    for (const id of ids) {
      expect(document.getElementById(id ?? '')?.textContent).toBe(GANZZAHL_SATZ)
    }
  })

  it('laesst eine ganze Zahl unveraendert durch, auch mit fuehrender Null', async () => {
    // Die Gegenprobe: Der strenge Leser darf keine gueltige Eingabe abweisen.
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.change(screen.getByLabelText('Flaschen je Kasten oder Karton'), { target: { value: '007' } })
    fireEvent.change(screen.getByLabelText('Auffüllen auf (Stück)'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte()?.gebindeGroesse).toBe(7)
    expect(gespeicherteWerte()?.zielbestand).toBe(40)
    expect(screen.queryByText(GANZZAHL_SATZ)).toBeNull()
  })

  /**
   * BEFUND #10 (Ruling R99): "2." ist die haeufigste Zwischeneingabe
   * ueberhaupt — wer "2.5" tippen will, tippt sie unterwegs. In einem
   * <input type="number"> ist der WERT dabei die leere Zeichenkette, waehrend
   * im Feld weiter "2." steht (am 05.09.2026 mit einer Probe in diesem
   * Projekt nachgemessen). Die Maske hielt das fuer ein geleertes Feld und
   * nahm ihre Ruecklage: gespeichert wurde Gebindegroesse 1 — ohne Satz, ohne
   * Markierung, ohne dass irgendetwas scheiterte.
   */
  it('blockiert das Speichern bei „2.“ in der Gebindegröße und zeigt den Satz', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    const feld = screen.getByLabelText('Flaschen je Kasten oder Karton') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '2.' } })
    fireEvent.blur(feld)
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    // Zuerst das Schweigen der RPC — und im roten Lauf nennt genau diese
    // Zeile die Zahl, die stattdessen gespeichert wurde.
    expect(gespeicherteWerte()).toBeUndefined()
    await waitFor(() => expect(speichereArtikel).not.toHaveBeenCalled())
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
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    const feld = screen.getByLabelText('Flaschen je Kasten oder Karton') as HTMLInputElement
    fireEvent.change(feld, { target: { value: ' 12 ' } })
    fireEvent.blur(feld)

    // Kein Satz beim Verlassen: Der Leser des Feldes trimmt selbst.
    expect(screen.queryByText(GANZZAHL_SATZ)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte()?.gebindeGroesse).toBe(12)
  })
})

describe('Artikel — die Untergrenze der Zahlenfelder (Ruling R122)', () => {
  /**
   * DER BEFUND: Mit Ruling R99 fielen `min="1"` und `min="0"` an den drei
   * Feldern weg, und `noValidate` nahm dem Browser das Wort. Damit gab es
   * keine Untergrenze mehr, bis die Datenbank sprach: Eine getippte 0 in der
   * Gebindegroesse ging an die RPC und kam als 23514 zurueck — "Die Eingabe
   * ist unzulaessig. Bitte Bezeichnung und Werte pruefen.", im Kasten OBEN,
   * ohne aria-invalid, ohne Satz unter dem Feld und ohne das Feld zu nennen.
   * Genau diesen Ausgang wollte der Kopfkommentar von leseZahlenfeld
   * vermeiden.
   *
   * Ruling R122: Die Grenze lebt im LESER der Seite, mit einem eigenen Satz,
   * den dasselbe `pruefe` beim Verlassen zeigt und `speichern()` beim
   * Absenden. Die Bedingung der Datenbank bleibt das Netz dahinter.
   */
  it('weist eine 0 in der Gebindegröße mit dem Satz „ab 1“ ab', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    const feld = screen.getByLabelText('Flaschen je Kasten oder Karton') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '0' } })
    fireEvent.blur(feld)

    // Der Satz steht UNTER dem Feld, nicht im Kasten oben — mit dem Meldeweg
    // aus Ruling R33.
    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toBe(AB_1_SATZ)
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    expect(erstesBeschreibendes(feld)).toBe(meldung.getAttribute('id'))

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    // Im roten Lauf nennt diese Zeile die Zahl, die an die RPC ging.
    expect(gespeicherteWerte()).toBeUndefined()
    await waitFor(() => expect(speichereArtikel).not.toHaveBeenCalled())
  })

  it('weist eine -1 im Mindestbestand mit dem Satz „ab 0“ ab', async () => {
    // Die zweite Grenze, und zwar mit einem MINUS: leseGanzzahl ist
    // vorzeichenneutral (Ruling R62, die Kategorienmaske braucht das), also
    // kaeme -1 ohne diese Pruefung ungehindert bis zur Bedingung
    // `mindestbestand >= 0`.
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    const feld = screen.getByLabelText('Nachbestellen ab (Stück)') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '-1' } })
    fireEvent.blur(feld)

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toBe(AB_0_SATZ)
    expect(feld.getAttribute('aria-invalid')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(gespeicherteWerte()).toBeUndefined()
    await waitFor(() => expect(speichereArtikel).not.toHaveBeenCalled())
  })

  it('weist eine -1 im Zielbestand mit dem Satz „ab 0“ ab — beim Verlassen und beim Absenden', async () => {
    // DAS DRITTE FELD BRAUCHT SEINEN EIGENEN FALL, weil die Grenze an jedem
    // Feld EINZELN steht: einmal am Feld (`pruefe`, fuer den Satz beim
    // Verlassen) und einmal in speichern() (fuer den Rueckweg vor der RPC).
    // Fuer den Zielbestand war bisher KEINE der beiden gemessen — die 0 in
    // der Gebindegroesse und die -1 im Mindestbestand haengen an anderen
    // Aufrufen. Gemessen und nicht behauptet: `satzZumZahlenfeld(t, 0, 0)` am
    // Zielbestandsfeld auf `(t, 0, -1)` mutiert und dasselbe an
    // `leseZahlenfeld(entwurf.zielbestand, 0, 0)` — vor diesem Fall blieb
    // beides gruen, die zweite Mutation sogar im ganzen Projektlauf.
    //
    // DESHALB ZWEI HAELFTEN: "Speichern" ist gesperrt, solange ein Feldsatz
    // steht — nach dem Verlassen ist der zweite Leser also gar nicht
    // erreichbar. Die zweite Haelfte tippt deshalb weiter (das raeumt den Satz
    // weg, Ruling R33) und geht direkt auf den Knopf, ohne das Feld zu
    // verlassen: genau der Weg, den der Kommentar an speichern() nennt.
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    const feld = screen.getByLabelText('Auffüllen auf (Stück)') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '-1' } })
    fireEvent.blur(feld)

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toBe(AB_0_SATZ)
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    expect(erstesBeschreibendes(feld)).toBe(meldung.getAttribute('id'))

    // Weitergetippt: Der Satz verschwindet, der Knopf ist wieder frei — und
    // der Wert ist immer noch negativ.
    fireEvent.change(feld, { target: { value: '-2' } })
    expect(screen.queryByRole('alert')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect((await screen.findByRole('alert')).textContent).toBe(AB_0_SATZ)
    // Im roten Lauf nennt diese Zeile die Zahl, die an die RPC ging.
    expect(gespeicherteWerte()).toBeUndefined()
    await waitFor(() => expect(speichereArtikel).not.toHaveBeenCalled())
  })

  /**
   * RULING R133: Die ZWEITE Grenzpruefung — die in speichern(), nicht die am
   * Feld — war fuer Gebindegroesse und Mindestbestand ungemessen. Der
   * Zielbestand-Fall darueber misst sie fuer sein Feld; die beiden Faelle
   * DARUEBER (0 in der Gebindegroesse, -1 im Mindestbestand) haengen allein
   * an `pruefe` beim Verlassen. Fiele der Leser in speichern() fuer diese
   * beiden Felder aus, bliebe alles gruen, und eine 0 als Gebindegroesse ginge
   * ueber die Eingabetaste an die RPC.
   *
   * ZWEI HAELFTEN wie beim Zielbestand: "Speichern" ist gesperrt, solange ein
   * Feldsatz steht — nach dem Verlassen ist der zweite Leser gar nicht
   * erreichbar. Die zweite Haelfte tippt deshalb weiter (das raeumt den Satz
   * weg, Ruling R33) und geht direkt auf den Knopf, ohne das Feld zu
   * verlassen.
   *
   * Gemessen und nicht behauptet: `leseZahlenfeld(entwurf.gebindeGroesse, 1,
   * 1)` auf `(…, 1, 0)` mutiert macht den ersten Fall rot, `leseZahlenfeld(
   * entwurf.mindestbestand, 0, 0)` auf `(…, 0, -1)` den zweiten — je einzeln,
   * und die Nachbarn bleiben dabei gruen.
   */
  it('weist eine 0 in der Gebindegroesse auch beim Absenden ab (R133)', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    const feld = screen.getByLabelText('Flaschen je Kasten oder Karton') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '0' } })
    fireEvent.blur(feld)

    expect((await screen.findByRole('alert')).textContent).toBe(AB_1_SATZ)

    // "00" ist eine ANDERE Zeichenkette und dieselbe Zahl: Der Satz
    // verschwindet beim Tippen, der Knopf ist wieder frei — und der Wert ist
    // immer noch unter der Grenze.
    fireEvent.change(feld, { target: { value: '00' } })
    expect(screen.queryByRole('alert')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect((await screen.findByRole('alert')).textContent).toBe(AB_1_SATZ)
    // Im roten Lauf nennt diese Zeile die Zahl, die an die RPC ging.
    expect(gespeicherteWerte()).toBeUndefined()
    await waitFor(() => expect(speichereArtikel).not.toHaveBeenCalled())
  })

  it('weist eine -1 im Mindestbestand auch beim Absenden ab (R133)', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    const feld = screen.getByLabelText('Nachbestellen ab (Stück)') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '-1' } })
    fireEvent.blur(feld)

    expect((await screen.findByRole('alert')).textContent).toBe(AB_0_SATZ)

    fireEvent.change(feld, { target: { value: '-2' } })
    expect(screen.queryByRole('alert')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect((await screen.findByRole('alert')).textContent).toBe(AB_0_SATZ)
    expect(gespeicherteWerte()).toBeUndefined()
    await waitFor(() => expect(speichereArtikel).not.toHaveBeenCalled())
  })

  it('laesst die Zahl AUF der Grenze durch — 1 und 0 sind gueltig', async () => {
    // Die Gegenprobe: `wert < untergrenze`, nicht `<=`. Ohne sie waere die
    // kleinste zulaessige Eingabe jedes Feldes gesperrt.
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.change(screen.getByLabelText('Flaschen je Kasten oder Karton'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Nachbestellen ab (Stück)'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Auffüllen auf (Stück)'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte()?.gebindeGroesse).toBe(1)
    expect(gespeicherteWerte()?.mindestbestand).toBe(0)
    expect(gespeicherteWerte()?.zielbestand).toBe(0)
  })
})

describe('Artikel — die Kennung', () => {
  it('erzeugt die Kennung beim OEFFNEN, sodass zwei Klicks denselben Artikel treffen', async () => {
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      // Kein mockReturnValue: Ein fester Rueckgabewert machte diesen Test
      // mutantenblind (M6) — auch eine Kennung, die beim SPEICHERN entsteht,
      // waere dann zweimal dieselbe.
      vi.mocked(speichereArtikel).mockRejectedValueOnce(
        new AppError('Der Server war kurz nicht erreichbar.', {
          klasse: 'netz',
          code: 'SK900',
        }),
      )
      baue()
      await oeffneAnlegen()

      fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
      fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
      await screen.findByText('Der Server war kurz nicht erreichbar.')

      // Der zweite Versuch — genau der Fall, den die Idempotenz abfaengt.
      fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
      await waitFor(() => expect(speichereArtikel).toHaveBeenCalledTimes(2))

      const erste = gespeicherteWerte(0)?.id
      const zweite = gespeicherteWerte(1)?.id
      expect(typeof erste).toBe('string')
      expect(zweite).toBe(erste)
      // Einmal beim Oeffnen, nicht je Klick auf Speichern.
      expect(spion).toHaveBeenCalledTimes(1)
    } finally {
      // finally, nicht nur am Ende: schlaegt eine Zusicherung fehl, soll der
      // Spion nicht in die folgenden Tests durchsickern.
      spion.mockRestore()
    }
  })

  it('nimmt beim Bearbeiten die Kennung des Artikels und erzeugt keine neue', async () => {
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
      await oeffneBearbeiten('Pils 0,5 l')

      fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

      await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
      expect(gespeicherteWerte()?.id).toBe('a-pils')
      expect(spion).not.toHaveBeenCalled()
    } finally {
      spion.mockRestore()
    }
  })
})

describe('Artikel — Anlegen und Aendern', () => {
  it('schickt beim Anlegen jedes Feld einzeln an die Datenschicht', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.change(screen.getByLabelText('Größe'), { target: { value: '0,5 l' } })
    // NICHT 'k-bier': Das ist kategorien[0] und damit die Vorbelegung — die
    // Zusicherung waere auch dann gruen, wenn die Seite das onChange des
    // Auswahlfeldes gar nicht verarbeitete (M6).
    fireEvent.change(screen.getByLabelText('Gruppe'), { target: { value: 'k-wein' } })
    fireEvent.change(screen.getByLabelText('Flaschen je Kasten oder Karton'), { target: { value: '20' } })
    fireEvent.change(screen.getByLabelText('Nachbestellen ab (Stück)'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Auffüllen auf (Stück)'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Verkaufspreis'), { target: { value: '3,50' } })
    fireEvent.change(screen.getByLabelText('Einkaufspreis je Flasche'), { target: { value: '0,80' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    // Jedes Feld einzeln, nicht toMatchObject: Sonst faellt eine Vertauschung
    // von preisCent und einkaufspreisCent nicht auf.
    expect(gespeicherteWerte()).toEqual({
      // expect.any(String) und nicht der Wert selbst: Der Vergleich eines
      // Wertes mit sich selbst sichert nichts zu. Dass die Kennung stabil
      // ist, prueft der Test in "Artikel — die Kennung".
      id: expect.any(String),
      bezeichnung: 'Pils',
      groesse: '0,5 l',
      kategorieId: 'k-wein',
      gebindeGroesse: 20,
      einkaufspreisCent: 80,
      mindestbestand: 10,
      zielbestand: 40,
      aktiv: true,
      // Der Modus haengt am Entwurf und nicht an einem eigenen Zustand:
      // entwurf.original === null heisst Anlegen. Hier ist das Formular ueber
      // "Getränk anlegen" geoeffnet, also false.
      bearbeitung: false,
      preisCent: 350,
      // Spez 3.78: „Ganze Flasche“ ist die Vorgabe, und das Formular schickt
      // die Wahl ausdruecklich als 1 und nicht als null ("nicht anfassen").
      glaeserJeFlasche: 1,
      // Spez 3.79: In keiner der beiden Pfandgruppen ist etwas gewaehlt, also
      // null/null = "nicht eingetragen" (beim Anlegen bleibt es so).
      pfandFlascheCent: null,
      pfandKastenCent: null,
    })
    // Eine Wahrheit, nicht zwei: die Liste kommt vom Server zurueck.
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))
  })

  it('faellt bei geleerten Zahlenfeldern feldweise zurueck, statt NaN zu schicken', async () => {
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.change(screen.getByLabelText('Flaschen je Kasten oder Karton'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Nachbestellen ab (Stück)'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    // Number.parseInt('') ist NaN. Ohne Ruecklage ginge NaN an die RPC,
    // PostgREST machte daraus einen Fehler, und niemand braechte ihn mit dem
    // geleerten Feld in Verbindung. toBe() faellt bei NaN aus — NaN ist mit
    // nichts gleich, auch nicht mit sich selbst.
    //
    // Ruling R31: DIE RUECKLAGE IST FELDWEISE. Fuer die Bestaende ist 0
    // richtig; fuer die Gebindegroesse waere sie es nicht —
    // artikel_gebinde_groesse_positiv wiese sie mit 23514 ab, und der
    // uebersetzte Satz nennt das Feld nicht.
    expect(gespeicherteWerte()?.gebindeGroesse).toBe(1)
    expect(gespeicherteWerte()?.mindestbestand).toBe(0)
  })

  it('schickt eine leere Groesse als null, nicht als leere Zeichenkette', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Bier vom Fass' } })
    fireEvent.change(screen.getByLabelText('Größe'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte()?.groesse).toBeNull()
  })

  it('belegt die Preisfelder beim Bearbeiten vor und schickt sie unveraendert zurueck', async () => {
    vi.mocked(ladePreishistorie).mockResolvedValue([
      { preisCent: 350, gueltigAb: '2026-09-01T18:00:00+02:00' },
    ])
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    // Vorbelegung mit centAlsDezimal — ohne Eurozeichen, damit das Feld
    // wieder parsbar ist.
    expect((screen.getByLabelText('Verkaufspreis') as HTMLInputElement).value).toBe('3,50')
    expect((screen.getByLabelText('Einkaufspreis je Flasche') as HTMLInputElement).value).toBe('0,80')

    fireEvent.change(screen.getByLabelText('Nachbestellen ab (Stück)'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    // DER GANZE SATZ, nicht eine Teilmenge: einkaufspreisCent === null wuerde
    // einen bekannten Einstandspreis mit "unbekannt" ueberschreiben (F-62).
    // Wer nur den Mindestbestand aendert, darf ihn nicht verlieren.
    expect(gespeicherteWerte()).toEqual({
      id: 'a-pils',
      bezeichnung: 'Pils',
      groesse: '0,5 l',
      kategorieId: 'k-bier',
      gebindeGroesse: 20,
      einkaufspreisCent: 80,
      mindestbestand: 12,
      zielbestand: 40,
      aktiv: true,
      // DIE ANDERE HAELFTE DES MODUS. Das Formular ist ueber "Pils 0,5 l
      // bearbeiten" geoeffnet, entwurf.original ist also gesetzt. Ohne diese
      // Zusicherung liefe der Bearbeitungsfall weiter als Anlegen in die RPC
      // — und ein Artikel, den ein zweites Geraet inzwischen geloescht hat,
      // entstuende beim Speichern still neu.
      bearbeitung: true,
      preisCent: 350,
      // Spez 3.78: Pils ist eine ganze Flasche, und die Wahl im Formular
      // („Ganze Flasche“, vorbelegt) geht als 1 hinaus.
      glaeserJeFlasche: 1,
      // Spez 3.79: Pils hat kein Pfand eingetragen, die Gruppen stehen also
      // ohne Vorauswahl, und null/null heisst "nicht anfassen".
      pfandFlascheCent: null,
      pfandKastenCent: null,
    })
  })

  it('zeigt den Satz des Datenmoduls und laesst die Eingabe stehen, wenn das Speichern scheitert', async () => {
    vi.mocked(speichereArtikel).mockRejectedValue(
      new AppError('Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.', {
        klasse: 'dauerhaft',
        code: '23505',
      }),
    )
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(
      /Ein Getränk mit dieser Bezeichnung und Größe gibt es schon\./,
    )
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Pils')
  })

  it('zeigt nach SK071 den Satz der Datenbank im Speicherkasten, ohne Nachlade-Knopf', async () => {
    // DER FALL, WEGEN DESSEN ES p_bearbeitung GIBT: Ein zweites Geraet hat
    // den Artikel geloescht, waehrend das Formular offen stand.
    //
    // Die Seite verzweigt NICHT ueber den Code (Schichtung): Der Satz kommt
    // als message durch die Datenschicht und landet unveraendert im
    // vorhandenen Speicherfehler-Kasten. Und dort steht kein „Liste neu
    // laden" (Ruling R29/R52) — obwohl der Satz das Neuladen ausdruecklich
    // nennt: Der Knopf raeumte das Formular ab und mit ihm die Kennung. Die
    // Verwalterin schliesst selbst; das kostet einen Klick und keine Eingabe.
    vi.mocked(speichereArtikel).mockRejectedValue(
      new AppError(SK071, { klasse: 'dauerhaft', code: 'SK071' }),
    )
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toContain(SK071)
    expect(screen.queryByRole('button', { name: 'Liste neu laden' })).toBeNull()
    // Und die Vorbedingung dazu, nicht bloss angenommen: Ohne bearbeitung =
    // true haette die RPC diesen Fehler gar nicht geworfen, sondern den
    // Artikel still neu angelegt.
    expect(gespeicherteWerte()?.bearbeitung).toBe(true)
    // Der Entwurf bleibt stehen — der Dialog ist noch da.
    expect(screen.getByLabelText('Bezeichnung')).toBeTruthy()
  })

  it('oeffnet das leere Formular auch ueber „Neu“, wenn die Liste schon gefuellt ist', async () => {
    // Der zweite Oeffnungsweg. Ohne diesen Fall waere jede Zusicherung ueber
    // das Anlegen nur fuer den Knopf im Leerzustand gemessen — und der ist
    // genau der, den eine Verwalterin mit dreissig Artikeln nie sieht.
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))

    fireEvent.click(screen.getByRole('button', { name: 'Neu' }))

    expect(((await screen.findByLabelText('Bezeichnung')) as HTMLInputElement).value).toBe('')
    // Und nicht der Bearbeiten-Dialog: Ein „Neu“, das den letzten Artikel
    // vorbelegt, ueberschriebe ihn beim Speichern.
    expect(screen.queryByRole('button', { name: 'Löschen' })).toBeNull()
  })

  it('waehlt beim Anlegen keine Gruppe vor und bietet nur aktive an (Spez 3.104)', async () => {
    vi.mocked(ladeKategorien).mockResolvedValue([{ ...KAT_BIER, aktiv: false }, KAT_WEIN])
    baue()
    await oeffneAnlegen(null)

    const auswahl = screen.getByLabelText('Gruppe') as HTMLSelectElement
    expect(auswahl.value).toBe('')
    expect([...auswahl.options].map((o) => o.textContent)).toEqual(['bitte wählen', 'Wein'])
  })

  it('speichert ohne Gruppe nicht, sagt es am Feld und springt dorthin', async () => {
    baue()
    await oeffneAnlegen(null)
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(speichereArtikel).not.toHaveBeenCalled()
    const auswahl = screen.getByLabelText('Gruppe')
    const satz = screen.getByText('Bitte eine Gruppe wählen.')
    expect(auswahl.getAttribute('aria-describedby')).toBe(satz.id)
    expect(auswahl.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(auswahl)

    fireEvent.change(auswahl, { target: { value: 'k-wein' } })
    expect(screen.queryByText('Bitte eine Gruppe wählen.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(gespeicherteWerte()?.kategorieId).toBe('k-wein'))
  })

  it('sagt es, wenn es zum Anlegen keine aktive Gruppe gibt', async () => {
    vi.mocked(ladeKategorien).mockResolvedValue([{ ...KAT_BIER, aktiv: false }])
    baue()
    await oeffneAnlegen(null)
    expect(screen.getByText(/Es gibt keine aktive Gruppe\./)).toBeDefined()
  })

  it('zeigt beim Bearbeiten auch die ausgeschaltete Gruppe und keine leere Wahl', async () => {
    vi.mocked(ladeKategorien).mockResolvedValue([{ ...KAT_BIER, aktiv: false }, KAT_WEIN])
    await baueMitListe([PILS])
    await oeffneBearbeiten('Pils 0,5 l')
    const auswahl = screen.getByLabelText('Gruppe') as HTMLSelectElement
    expect(auswahl.value).toBe('k-bier')
    expect([...auswahl.options].map((o) => o.textContent)).toEqual(['Bier', 'Wein'])
  })

  it('haelt „Abbrechen“ und „Speichern“ in der klebenden Reihe, „Löschen“ davor im Formular (Spez 3.105)', async () => {
    await baueMitListe([PILS])
    await oeffneBearbeiten('Pils 0,5 l')
    const reihe = screen.getByRole('button', { name: 'Speichern' }).parentElement!
    expect([...reihe.children].map((k) => k.textContent)).toEqual(['Abbrechen', 'Speichern'])
    const leiste = reihe.closest('[data-dialog-knoepfe]')!
    expect(leiste).not.toBeNull()
    const loeschen = screen.getByRole('button', { name: 'Löschen' })
    expect(leiste.contains(loeschen)).toBe(false)
    expect(loeschen.compareDocumentPosition(leiste) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('sagt ohne Bezeichnung, warum „Speichern“ grau ist, und verbindet den Satz mit dem Feld (Spez 3.105)', async () => {
    await baueMitListe([PILS])
    await oeffneBearbeiten('Pils 0,5 l')
    const satz = 'Bitte eine Bezeichnung eintragen.'
    expect(screen.queryByText(satz)).toBeNull()
    const feld = screen.getByLabelText('Bezeichnung')
    fireEvent.change(feld, { target: { value: ' ' } })
    expect(feld.getAttribute('aria-describedby')).toBe(screen.getByText(satz).id)
  })

  it('schliesst den Dialog, nachdem gespeichert wurde', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    // Ungemessen bliebe sonst der haeufigste Ablauf ueberhaupt: Ein Formular,
    // das nach dem Speichern offen bleibt, laedt zum zweiten Klick ein.
    await waitFor(() => expect(screen.queryByLabelText('Bezeichnung')).toBeNull())
  })

  it('faerbt das Aktiv-Kaestchen mit der Hausfarbe (Befund T3)', async () => {
    // Siehe Lieferanten.dom.test.tsx: ohne `accent-color` zeichnet iOS sein
    // eigenes Blau. Geprueft wird die Klasse, nicht die Farbe.
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    expect(screen.getByLabelText('Aktiv').className).toMatch(/\baccent-primaer\b/)
  })

  it('schaltet einen Artikel ueber das Kaestchen auf inaktiv', async () => {
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    const aktiv = screen.getByLabelText('Aktiv') as HTMLInputElement
    expect(aktiv.checked).toBe(true)
    fireEvent.click(aktiv)
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    // Deaktivieren ist die Alternative, die SK072 nennt — der Weg dorthin
    // muss gemessen sein, nicht nur der Satz, der ihn empfiehlt.
    expect(gespeicherteWerte()?.aktiv).toBe(false)
  })

  it('laesst den Dialog nicht schliessen, solange das Speichern laeuft', async () => {
    let aufloesen: (wert: { preisAngehaengt: boolean }) => void = () => undefined
    vi.mocked(speichereArtikel).mockReturnValue(
      new Promise((erfuellen) => {
        aufloesen = erfuellen
      }),
    )
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    const abbrechen = screen.getByRole('button', { name: 'Abbrechen' })
    await waitFor(() => expect(abbrechen.hasAttribute('disabled')).toBe(true))

    // Und der zweite Weg hinaus: Escape. Ein echter Browser loest auf einem
    // modalen <dialog> zuerst 'cancel' aus — dasselbe Ereignis wie in
    // Dialog.dom.test.tsx, weil jsdom die Taste nicht nachbildet.
    //
    // Gemessen wird, was hier ehrlich messbar ist: dass der Dialog dem
    // Abbruch WIDERSPRICHT (Ruling R30). Ob der Browser dem folgt, kann jsdom
    // nicht zeigen — die Nachruestung in src/test/setupDom.ts schliesst nach
    // 'cancel' ohnehin nicht selbst. Der Test darunter zeigt, was passiert,
    // wenn er NICHT folgt.
    const abbruch = new Event('cancel', { cancelable: true })
    document.querySelector('dialog')?.dispatchEvent(abbruch)
    expect(abbruch.defaultPrevented).toBe(true)

    // Der Dialog steht noch. Waere er weg, ginge der Satz eines gleich
    // scheiternden Speichervorgangs an eine Stelle, die niemand mehr sieht.
    expect(screen.getByLabelText('Bezeichnung')).toBeDefined()

    aufloesen({ preisAngehaengt: false })
    await waitFor(() => expect(screen.queryByLabelText('Bezeichnung')).toBeNull())
  })

  it('laesst nach einem Speicherfehler Entwurf und Kennung stehen, statt Neuladen anzubieten', async () => {
    vi.mocked(speichereArtikel).mockRejectedValueOnce(
      new AppError('Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.', {
        klasse: 'dauerhaft',
        code: '23505',
      }),
    )
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await screen.findByRole('alert')

    // Ruling R29: An DIESEM Kasten darf der Knopf nicht stehen. Er raeumte
    // das Formular ab und mit ihm die beim Oeffnen erzeugte Kennung — der
    // naechste Versuch legte dann einen ZWEITEN Artikel an, statt denselben
    // zu treffen.
    expect(screen.queryByRole('button', { name: 'Liste neu laden' })).toBeNull()
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Pils')

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalledTimes(2))
    expect(gespeicherteWerte(1)?.id).toBe(gespeicherteWerte(0)?.id)
  })

  it('nimmt das Veto nach einem gescheiterten Speichern zurueck — Escape geht wieder', async () => {
    // Die Gegenprobe zum Veto-Fall oben: `schliessbar={!beschaeftigt}` muss
    // auch wieder auf true gehen. Bliebe es stehen, waere das Formular nach
    // einem Fehler nur noch ueber "Abbrechen" zu verlassen.
    vi.mocked(speichereArtikel).mockRejectedValue(
      new AppError('Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.', {
        klasse: 'dauerhaft',
        code: '23505',
      }),
    )
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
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
    await waitFor(() => expect(screen.queryByLabelText('Bezeichnung')).toBeNull())
    // Und der Satz geht mit — formularZuruecksetzen raeumt ihn weg, sonst
    // tauchte er im Kasten auf der Seite wieder auf und spraeche ueber einen
    // Vorgang, den die Verwalterin selbst abgebrochen hat.
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('zeigt den Speicherfehler auf der SEITE, wenn der Browser das Veto uebergeht', async () => {
    // Das Sicherheitsnetz aus Ruling R30: Browser halten das Veto nicht
    // absolut (ein zweites Escape ohne Nutzeraktivierung dazwischen
    // schliesst trotzdem). Dann gibt es den Dialog nicht mehr, in dem der
    // Satz stehen sollte — er gehoert dann auf die Seite. Ohne das waere
    // genau hier wieder ein stiller Pfad.
    let ablehnen: ((grund: unknown) => void) | undefined
    vi.mocked(speichereArtikel).mockReturnValue(
      new Promise((_, zurueckweisen) => {
        ablehnen = zurueckweisen
      }),
    )
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    // So, wie ein Browser wider das Veto schliesst: Das Element ist zu, und
    // 'close' meldet es.
    const dialogElement = document.querySelector('dialog')
    dialogElement?.removeAttribute('open')
    if (dialogElement !== null) fireEvent(dialogElement, new Event('close'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    ablehnen?.(
      new AppError('Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.', {
        klasse: 'dauerhaft',
        code: '23505',
      }),
    )

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(
      /Ein Getränk mit dieser Bezeichnung und Größe gibt es schon\./,
    )
  })
})

describe('Artikel — der Fokus nach dem Speichern (Befund N9, Ruling R61)', () => {
  it('laesst den Fokus auf dem Bearbeiten-Knopf, auch nachdem die Liste nachgeladen ist', async () => {
    // Der Dialog gibt den Fokus beim Schliessen an sein ausloesendes Element
    // zurueck (Ruling R14) — und das Nachladen riss ihn gleich wieder weg:
    // useAsync setzte die Phase auf 'laedt', die Tabelle wurde abgebaut, der
    // Knopf mit ihr, und der Fokus fiel auf <body>.
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))

    const bearbeiten = screen.getByRole('button', { name: 'Pils 0,5 l bearbeiten' })
    // Von Hand fokussieren: fireEvent.click setzt den Fokus NICHT, anders als
    // ein echter Klick. Ohne diese Zeile merkte sich der Dialog <body> als
    // ausloesendes Element, und der Test maesse seine eigene Vorbereitung.
    bearbeiten.focus()
    fireEvent.click(bearbeiten)

    // Auf den OFFENEN Dialog warten und nicht auf das Feld: Das Oeffnen
    // kommt hier aus einem Versprechen, und der getByRole-Aufruf weiter unten
    // faende den Speichern-Knopf sonst unter Last nicht (siehe
    // warteAufFormular oben).
    await warteAufFormular()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), {
      target: { value: 'Pils vom Fass' },
    })

    // Das Nachladen HAENGT, und zwar mit Absicht: Antwortete die Ersetzung
    // sofort, kaeme React gar nicht dazu, die Phase 'laedt' zu zeichnen — der
    // Zustandswechsel aus dem Effekt und die Antwort aus dem Mikrotask lagen
    // dann in demselben Durchlauf, die Tabelle bliebe auch ohne R61 stehen,
    // und dieser Fall waere schon vor der Aenderung gruen gewesen. Gemessen
    // am 05.09.2026 mit genau dieser Fassung.
    let loeseZweiten: (liste: Artikelsatz[]) => void = () => {}
    vi.mocked(ladeArtikel).mockReturnValue(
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
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))

    expect(document.activeElement).toBe(bearbeiten)
    // Der Mechanismus dahinter: Die Liste steht noch, statt hinter einem
    // <Warten/> abgebaut zu sein.
    expect(screen.getByRole('table')).toBeDefined()

    // Die zweite Antwort traegt die NEUE Bezeichnung. Nur daran ist zu
    // erkennen, dass wirklich die nachgeladene Liste dasteht — ohne den
    // Unterschied waere die Zusicherung unten schon vor dem Nachladen wahr.
    loeseZweiten([{ ...PILS, bezeichnung: 'Pils vom Fass' }])
    await screen.findByRole('button', { name: 'Pils vom Fass 0,5 l bearbeiten' })
    // DERSELBE Knoten, nicht bloss irgendein Knopf mit dem richtigen Namen:
    // Baut React die Zeile ab und neu auf, ist der Fokus weg, auch wenn am
    // Bildschirm gleich wieder etwas Gleichnamiges steht.
    expect(document.activeElement).toBe(bearbeiten)
  })

  it('oeffnet waehrend des Nachladens kein Formular aus der alten Zeile (Ruling R100)', async () => {
    // BEFUND #1, RULING R100 — derselbe Augenblick wie im Fall darueber, nur
    // eine Frage weiter: Der Fokus ist zurueck auf dem Bearbeiten-Knopf
    // (Ruling R14), der Dialog ist zu, und die Liste laedt nach. Die Wache
    // `arbeitet` kannte bisher nur `beschaeftigt` und `oeffnet`; in diesem
    // Fenster ging ein zweites Formular auf, und zwar aus der VERALTETEN
    // Zeile. Ein Speichern daraus schriebe den alten Stand still zurueck —
    // artikel_speichern hat keine Versionspruefung. Im Handabnahme-Protokoll
    // vom 05.09. ist das Fenster 87 ms breit.
    //
    // KEIN user-event fuer die Eingabetaste: Das Paket ist nicht installiert
    // (package.json). Der Knopf traegt hier ohnehin den Fokus, und ein Klick
    // laeuft durch denselben Handler wie Enter auf ihm.
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))

    const bearbeiten = screen.getByRole('button', { name: 'Pils 0,5 l bearbeiten' })
    // Von Hand fokussieren, wie im Fall darueber: fireEvent.click setzt den
    // Fokus NICHT, und der Dialog merkte sich sonst <body>.
    bearbeiten.focus()
    fireEvent.click(bearbeiten)
    await warteAufFormular()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), {
      target: { value: 'Pils vom Fass' },
    })

    // Das Nachladen bleibt in der HAND DES TESTS. Antwortete die Ersetzung
    // sofort, waere das Fenster schon wieder zu, bevor die erste Zusicherung
    // es ansieht — der Fall waere gruen, ohne irgendetwas zu messen.
    let loeseZweiten: (liste: Artikelsatz[]) => void = () => {}
    vi.mocked(ladeArtikel).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    const speichern = screen.getByRole('button', { name: 'Speichern' })
    // Der Fokus wandert IN den Dialog, wie es die Fokusfalle eines Browsers
    // taete — sonst maesse die Zusicherung unten ihre eigene Vorbereitung.
    speichern.focus()
    fireEvent.click(speichern)
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))

    expect(document.activeElement).toBe(bearbeiten)
    // Angesagt ist der Zustand auch: Eine stille Wache waere ein stiller
    // Rueckweg (CLAUDE.md).
    expect(bearbeiten.getAttribute('aria-busy')).toBe('true')

    fireEvent.click(bearbeiten)
    // DIE SYNCHRONE ZUSICHERUNG, und sie traegt den Befund: In dieser Maske
    // laedt oeffneAendern erst die Preishistorie, das Formular geht also
    // ERST SPAETER auf — ein queryByRole('dialog') direkt nach dem Klick
    // waere auch ohne Wache null. Bleibt der Zaehler bei 1, ist der Klick
    // schon in der Wache gestorben; ohne sie stuende hier 2, und gleich
    // darauf das Formular mit „Pils".
    expect(ladePreishistorie).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()

    // DIE ZWEITE WACHE, an ihrer eigenen Stelle: `arbeitet` ist dieselbe
    // Konstante, steht aber in oeffneAnlegen noch einmal, und das aria-busy
    // an „Neu" ist ein drittes Vorkommen. Ohne diese Zusicherungen bliebe ein
    // Rueckbau an einer davon gruen.
    //
    // EINE LOESCHWACHE GIBT ES HIER NICHT, anders als in der Kategorien- und
    // der Lieferantenmaske: Diese Maske hat keinen Loeschen-Knopf in der
    // Zeile. frageVorLoeschen liest `entwurf.original` und ist nur aus dem
    // offenen Formular erreichbar.
    const neu = screen.getByRole('button', { name: 'Neu' })
    fireEvent.click(neu)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(neu.getAttribute('aria-busy')).toBe('true')

    // Die Liste kommt an: Der Knopf traegt die NEUE Bezeichnung — nur daran
    // ist zu erkennen, dass die nachgeladene Liste dasteht — und jetzt
    // oeffnet er ein Formular mit dem neuen Wert.
    loeseZweiten([{ ...PILS, bezeichnung: 'Pils vom Fass' }])
    const nachher = await screen.findByRole('button', { name: 'Pils vom Fass 0,5 l bearbeiten' })
    expect(nachher.hasAttribute('aria-busy')).toBe(false)
    expect(neu.hasAttribute('aria-busy')).toBe(false)
    fireEvent.click(nachher)
    await warteAufFormular()
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Pils vom Fass')
  })

  it('haelt „Neu“ waehrend des Nachladens frei und laesst den Fokus darauf', async () => {
    // Der zweite Weg: angelegt wird ueber „Neu“, und dorthin gibt der Dialog
    // den Fokus zurueck. Ruling R72 zieht die Grenze — „Neu“ bleibt hier von
    // SELBST frei, weil `kannAnlegen` an phase === 'bereit' haengt und die
    // Phase nach R61 beim Nachladen 'bereit' bleibt.
    //
    // WELCHE DER BEIDEN ZUSICHERUNGEN DEN BEFUND TRAEGT: die auf `disabled`.
    // jsdom nimmt einem Knopf beim Sperren den Fokus NICHT (gemessen am
    // 05.09.2026 mit einer Probe) — anders als ein Browser, der genau das
    // tut (Focus-Fixup, siehe der Kommentar zu Ruling R46 weiter unten).
    // `document.activeElement` allein waere hier also auch mit dem alten
    // Verhalten gruen, weil „Neu“ ausserhalb der Tabelle steht und beim
    // Nachladen nur gesperrt, nicht abgebaut wurde. Gemessen wird deshalb
    // beides: dass der Knopf frei BLEIBT und dass der Fokus auf ihm liegt.
    //
    // „FREI" HEISST SEIT RULING R100 NUR NOCH „NICHT GESPERRT": Aufgehen tut
    // in diesem Fenster nichts mehr, dafuer sorgt die Wache — gemessen im
    // Fall „oeffnet waehrend des Nachladens kein Formular aus der alten
    // Zeile" weiter oben. Dieser Fall hier deckt weiterhin den Fokus und das
    // fehlende `disabled`, und das bleibt richtig: Ein gesperrter Knopf
    // verloere den Fokus, ein beschaeftigter behaelt ihn.
    const RADLER: Artikelsatz = {
      id: 'a-radler',
      bezeichnung: 'Radler',
      groesse: null,
      kategorieId: 'k-bier',
      kategorieName: 'Bier',
      gebindeGroesse: 20,
      mindestbestand: 0,
      zielbestand: 0,
      aktiv: true,
      glaeserJeFlasche: 1,
      pfandFlascheCent: null,
      pfandKastenCent: null,
    }

    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))

    const neu = screen.getByRole('button', { name: 'Neu' })
    neu.focus()
    fireEvent.click(neu)
    fireEvent.change(await screen.findByLabelText('Bezeichnung'), { target: { value: 'Radler' } })
    fireEvent.change(screen.getByLabelText('Gruppe'), { target: { value: 'k-bier' } })

    // Der zweite Ladevorgang haengt — genau der Augenblick, um den es geht.
    let loeseZweiten: (liste: Artikelsatz[]) => void = () => {}
    vi.mocked(ladeArtikel).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    const speichern = screen.getByRole('button', { name: 'Speichern' })
    // Der Fokus wandert IN den Dialog, wie oben. Hier traegt er zusaetzlich
    // die Frage, die der Auftrag ausdruecklich stellt: Fallen `beschaeftigt`
    // und das Schliessen des Dialogs im SELBEN Render? Beim Ausbauen des
    // Dialogs faellt der Fokus auf <body>, danach ruft dessen Aufraeumfunktion
    // `.focus()` auf „Neu" — und `focus()` ist in jsdom auf einem gesperrten
    // Knopf ein No-op. Faellt `speichert` erst in einem spaeteren Render,
    // bliebe der Fokus also auf <body>. Dass die Zusicherung unten haelt, ist
    // die Antwort: ja, derselbe Render.
    speichern.focus()
    fireEvent.click(speichern)
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))

    expect(neu.hasAttribute('disabled')).toBe(false)
    expect(document.activeElement).toBe(neu)

    // Und nach der Ankunft der neuen Liste ebenso.
    loeseZweiten([PILS, RADLER])
    await screen.findByRole('button', { name: 'Radler bearbeiten' })
    expect(neu.hasAttribute('disabled')).toBe(false)
    expect(document.activeElement).toBe(neu)
  })
})

describe('Artikel — die Rueckmeldung beim Nachladen (Ruling R85)', () => {
  it('meldet das Nachladen hoeflich, ohne die Liste abzubauen', async () => {
    // Seit Ruling R61 bleibt die Liste beim Nachladen stehen — und genau
    // deshalb sah man dem Bildschirm sekundenlang gar nichts mehr an: kein
    // <Warten/>, keine Aenderung, nichts. Eine Handlung ohne sichtbare Folge
    // ist aus Nutzersicht stilles Scheitern.
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    let loeseZweiten: (liste: Artikelsatz[]) => void = () => {}
    vi.mocked(ladeArtikel).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))

    // Hoeflich angesagt (Ruling R37/R40): role="status" wartet auf die
    // naechste Pause des Screenreaders. Ein 'alert' waere hier falsch — es
    // ist nichts schiefgegangen, und es unterbraeche bei jedem Speichern.
    const status = screen.getByText('Die Liste wird neu geladen …')
    expect(status.closest('[role="status"]')).not.toBeNull()
    // Und die Liste steht weiter, mit ihren Zeilen.
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole('cell', { name: 'Pils' })).toBeDefined()

    loeseZweiten([RIESLING])
    await waitFor(() => expect(screen.queryByText('Die Liste wird neu geladen …')).toBeNull())
    expect(screen.getByRole('table').getAttribute('aria-busy')).not.toBe('true')
    expect(screen.getByRole('cell', { name: 'Riesling' })).toBeDefined()
  })
})

describe('Artikel — Ladezustand und Wiederholen', () => {
  it('sagt waehrend des Ladens, worauf gewartet wird', async () => {
    // Eine leere Flaeche waehrend des Ladens ist laut CLAUDE.md ein Fehler:
    // Niemand kann sie von "nichts gefunden" oder "kaputt" unterscheiden.
    vi.mocked(ladeArtikel).mockReturnValue(new Promise(() => undefined))
    baue()

    expect(await screen.findByText('Die Getränke werden geladen …')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })

  it('sperrt „Neu“, solange die Liste laedt', async () => {
    // Ein Knopf, der sich druecken laesst und wortlos nichts tut, ist
    // schlimmer als einer, der sichtbar gesperrt ist: Ohne Kategorien kann
    // oeffneAnlegen kein Formular bauen.
    vi.mocked(ladeArtikel).mockReturnValue(new Promise(() => undefined))
    baue()

    const neu = await screen.findByRole('button', { name: 'Neu' })
    expect(neu.hasAttribute('disabled')).toBe(true)
  })

  it('macht die Bearbeiten-Knoepfe waehrend des Oeffnens BESCHAEFTIGT statt gesperrt (Ruling R46)', async () => {
    // Ruling R35 verlangt, dass ein zweiter Klick waehrend des Ladens
    // wirkungslos bleibt: Sonst schickten zwei schnelle Klicks zwei
    // Ladevorgaenge los, und welcher Artikel im Formular landet, entschiede
    // die Reihenfolge der Antworten.
    //
    // Erreicht wird das seit Ruling R46 aber NICHT mehr ueber `disabled`.
    // Grund: Sperrt der Browser den gerade geklickten Knopf, nimmt er ihm im
    // selben Zug den Fokus (Focus-Fixup) — und zwar BEVOR der Dialog beim
    // Oeffnen `document.activeElement` liest, um sich das ausloesende Element
    // zu merken. Die Fokusrueckgabe beim Schliessen (Ruling R14) landete dann
    // auf <body>: Die Verwalterin, die mit der Tastatur arbeitet, stuende
    // nach dem Schliessen wieder am Anfang der Seite. jsdom bildet dieses
    // Fixup nicht ab; messbar ist hier deshalb die GESTALT der Loesung —
    // nicht gesperrt, aria-busy, und ein zweiter Klick ohne Wirkung.
    vi.mocked(ladePreishistorie).mockReturnValue(new Promise(() => undefined))
    await baueMitListe([PILS, RIESLING], new Map(), new Map())

    fireEvent.click(screen.getByRole('button', { name: 'Pils 0,5 l bearbeiten' }))

    const zweiter = screen.getByRole('button', { name: 'Riesling 0,2 l bearbeiten' })
    await waitFor(() => expect(zweiter.getAttribute('aria-busy')).toBe('true'))
    // NICHT gesperrt — das ist der Kern von R46 und die Bedingung dafuer,
    // dass der geklickte Knopf seinen Fokus behaelt.
    expect(zweiter.hasAttribute('disabled')).toBe(false)
    expect(
      screen.getByRole('button', { name: 'Pils 0,5 l bearbeiten' }).hasAttribute('disabled'),
    ).toBe(false)

    // Und trotzdem folgenlos: Die Wache in oeffneAendern faengt den zweiten
    // Klick ab. Ohne sie stuende hier 2 — genau der Wettlauf aus R35.
    fireEvent.click(zweiter)
    expect(ladePreishistorie).toHaveBeenCalledTimes(1)

    // UMGESTELLT MIT RULING R72: Frueher stand hier, „Neu" duerfe gesperrt
    // bleiben, weil an ihm keine Fokusrueckgabe haengt. Das stimmt fuer
    // DIESEN Ablauf und ist als Regel trotzdem falsch: Angelegt wird auch
    // ueber „Neu", und dann ist er sehr wohl der ausloesende Knopf, dem der
    // Dialog beim Schliessen den Fokus zurueckgibt (Ruling R14) — ein
    // `disabled` im laufenden Vorgang naehme ihn ihm wieder. Er traegt
    // deshalb dieselbe Marke wie die Bearbeiten-Knoepfe; `disabled` bleibt
    // ihm allein fuer die strukturellen Gruende (keine Kategorie, Liste nicht
    // bereit).
    const neu = screen.getByRole('button', { name: 'Neu' })
    expect(neu.getAttribute('aria-busy')).toBe('true')
    expect(neu.hasAttribute('disabled')).toBe(false)
    // Und folgenlos ist der Klick trotzdem — die Wache in oeffneAnlegen.
    fireEvent.click(neu)
    expect(screen.queryByLabelText('Bezeichnung')).toBeNull()
  })

  it('nimmt aria-busy wieder zurueck, wenn das Formular offen ist', async () => {
    // Die Gegenprobe: Ein aria-busy, das haengen bliebe, meldete einem
    // Screenreader dauerhaft eine Arbeit, die laengst getan ist.
    await baueMitListe([PILS, RIESLING], new Map(), new Map())

    fireEvent.click(screen.getByRole('button', { name: 'Pils 0,5 l bearbeiten' }))
    await screen.findByRole('dialog')

    expect(
      screen.getByRole('button', { name: 'Riesling 0,2 l bearbeiten' }).hasAttribute('aria-busy'),
    ).toBe(false)
  })

  it('gibt die Knoepfe wieder frei, wenn das Oeffnen scheitert', async () => {
    // Die Gegenprobe zum Fall darueber, und der einzige Nachweis fuer das
    // `finally` in oeffneAendern: Waere setOeffnet(false) nur im try-Zweig,
    // bliebe die ganze Liste nach einem Netzfehler dauerhaft stumm — eine
    // Maske, die sich selbst aussperrt, ohne dass etwas sichtbar scheitert.
    vi.mocked(ladePreishistorie).mockRejectedValue(
      new AppError('Die Preise konnten nicht gelesen werden.', { klasse: 'netz' }),
    )
    await baueMitListe([PILS, RIESLING], new Map(), new Map())

    fireEvent.click(screen.getByRole('button', { name: 'Pils 0,5 l bearbeiten' }))
    await screen.findByRole('alert')

    expect(
      screen.getByRole('button', { name: 'Pils 0,5 l bearbeiten' }).hasAttribute('disabled'),
    ).toBe(false)
    expect(
      screen.getByRole('button', { name: 'Riesling 0,2 l bearbeiten' }).hasAttribute('disabled'),
    ).toBe(false)
    expect(screen.getByRole('button', { name: 'Neu' }).hasAttribute('disabled')).toBe(false)
  })

  it('laedt nach einem Ladefehler auf Knopfdruck erneut', async () => {
    vi.mocked(ladeArtikel).mockRejectedValue(
      new AppError('Die Getränke konnten nicht gelesen werden.', { klasse: 'netz' }),
    )
    baue()
    await screen.findByRole('alert')

    vi.mocked(ladeArtikel).mockResolvedValue([PILS])
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    expect(await screen.findByRole('table')).toBeDefined()
    expect(ladeArtikel).toHaveBeenCalledTimes(2)
    // Der Kasten geht mit — sonst behauptete er eine Stoerung, die vorbei ist.
    expect(screen.queryByRole('alert')).toBeNull()
  })

})

describe('Artikel — die Fehlerkaesten mit „Liste neu laden“', () => {
  it('bietet den Knopf am Loeschfehler an und raeumt den Kasten damit weg', async () => {
    vi.mocked(loescheArtikel).mockRejectedValue(
      new AppError('Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.', {
        klasse: 'dauerhaft',
        code: 'SK071',
      }),
    )
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    // Eine Aenderung, die den Entwurf von dem unterscheidet, was ein
    // frisches Formular zeigen wuerde — sonst saehe "Entwurf erhalten"
    // genauso aus wie "Formular neu aufgebaut".
    fireEvent.change(screen.getByLabelText('Bezeichnung'), {
      target: { value: 'Pils vom Fass' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByText('Getränk „Pils 0,5 l“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Bitte die Liste neu laden\./)

    // Ein Satz, der etwas verlangt, ohne die Aktion daneben, ist eine
    // Aufgabe an den Leser statt einer Hilfe.
    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))

    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))
    // Und der Kasten geht mit: Ein Satz, der nach dem Neuladen stehen bleibt,
    // behauptet einen Fehler, den es nicht mehr gibt.
    await waitFor(() => expect(screen.queryByText(/Bitte die Liste neu laden/)).toBeNull())
    // Ruling R32: DERSELBE ENTWURF steht noch, nicht bloss irgendein
    // Formular. Nach SK072 liegt die Alternative, die der Satz nennt, im
    // selben Formular — das Kaestchen "Aktiv". Wer den Entwurf hier
    // wegraeumte, naehme der Verwalterin genau den empfohlenen Weg.
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe(
      'Pils vom Fass',
    )
    expect(screen.getByLabelText('Aktiv')).toBeDefined()

    // Und was in den Entwurf getippt wurde, geht auch an die RPC. Der
    // NACHWEIS dafuer, dass das Formular nicht neu gebaut wurde, ist die
    // zweite Zeile: 'Pils vom Fass' steht in keinem Datensatz, sondern nur im
    // Entwurf von oben. Die Kennung darueber taugt dafuer NICHT — sie ist
    // beim Bearbeiten die des Artikels und waere nach einem Neuaufbau ueber
    // oeffneAendern dieselbe. Sie steht trotzdem da, weil sie die andere
    // Halbe zusichert: dass gespeichert wird, was hier bearbeitet wurde.
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte(0)?.id).toBe('a-pils')
    expect(gespeicherteWerte(0)?.bezeichnung).toBe('Pils vom Fass')
  })

  it('behaelt die Kategorienauswahl, waehrend die Liste hinter dem offenen Formular neu laedt', async () => {
    // Ruling R32 macht diesen Zustand ueberhaupt erst erreichbar: Formular
    // offen, Liste im Nachladen.
    //
    // SEIT RULING R61 misst dieser Fall etwas anderes als frueher. Damals war
    // die Phase waehrend des Nachladens 'laedt', `zustand.daten` also null,
    // und ohne die Ruecklage `letzteKategorien` haette das Auswahlfeld hier
    // NULL Optionen gehabt. Heute bleibt die Phase 'bereit' mit den alten
    // Daten — die Auswahl steht aus sich selbst heraus, und die Tabelle
    // dahinter steht mit ihr (die Zusicherung darauf ist unten neu). Die
    // Ruecklage traegt seitdem allein den Fehlerzweig; gemessen wird der im
    // Fall darunter ("… wenn der Reload SCHEITERT"), wo `daten` wirklich
    // null wird und das "Erneut versuchen" der Seite hinter dem modalen
    // Dialog liegt.
    vi.mocked(loescheArtikel).mockRejectedValue(
      new AppError('Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.', {
        klasse: 'dauerhaft',
        code: 'SK071',
      }),
    )
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByText('Getränk „Pils 0,5 l“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
    await screen.findByRole('alert')

    // Der zweite Ladevorgang bleibt haengen — genau der Augenblick, um den
    // es geht.
    vi.mocked(ladeArtikel).mockReturnValue(new Promise(() => undefined))
    vi.mocked(ladeKategorien).mockReturnValue(new Promise(() => undefined))
    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))

    const auswahl = screen.getByLabelText('Gruppe') as HTMLSelectElement
    expect(auswahl.options).toHaveLength(2)
    expect(auswahl.value).toBe('k-bier')
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Pils')
    // Und die Liste dahinter steht (Ruling R61) — sie wurde frueher abgebaut,
    // und mit ihr fiel der Fokus auf <body> (Befund N9).
    expect(screen.getByRole('table')).toBeDefined()
  })

  it('behaelt die Kategorienauswahl auch, wenn der Reload SCHEITERT', async () => {
    // Der Zweig, den der Fall darueber offen laesst — und der schlimmere: Bei
    // Phase 'fehler' bleibt `kategorien` dauerhaft auf der Ruecklage stehen,
    // es kommt kein zweiter Ladevorgang mehr, der sie ersetzt. Ohne
    // letzteKategorien haette das Auswahlfeld dann NULL Optionen, und zwar
    // fuer immer: Das "Erneut versuchen" der Seite liegt hinter dem modalen
    // Dialog, und der Dialog liesse sich nur noch schliessen und verwerfen.
    // Ein Formular mit leerem Pflichtfeld, das man nicht mehr fuellen kann,
    // waere genau die Sackgasse, die CLAUDE.md verbietet.
    vi.mocked(loescheArtikel).mockRejectedValue(
      new AppError('Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.', {
        klasse: 'dauerhaft',
        code: 'SK071',
      }),
    )
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByText('Getränk „Pils 0,5 l“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
    await screen.findByRole('alert')

    // Diesmal scheitert der zweite Ladevorgang.
    vi.mocked(ladeArtikel).mockRejectedValue(
      new AppError('Die Getränke konnten nicht gelesen werden.', { klasse: 'netz' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))

    const auswahl = screen.getByLabelText('Gruppe') as HTMLSelectElement
    await waitFor(() => expect(auswahl.options).toHaveLength(2))
    expect(auswahl.value).toBe('k-bier')
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Pils')
  })

  it('verliert die Auffrischung nach dem Speichern nicht, wenn schon ein Nachladen laeuft (Ruling R127)', async () => {
    // DER BEFUND (WICHTIG 3/6 der Nachlese 2, Befundklasse #1: still falsche
    // Daten). Die Wache aus Ruling R102 verwarf jedes `neuLaden()` waehrend
    // eines laufenden Durchlaufs — auch das nach einem GEGLUECKTEN Schreiben.
    // Erreichbar ist das genau auf dem Weg, den der Docblock ueber
    // `listeNeuLadenImDialog` selbst empfiehlt: Loeschen scheitert mit SK072
    // ("... kann nicht geloescht, aber deaktiviert werden"), der Knopf im
    // Loeschfehler startet ein Nachladen und laesst den Entwurf stehen, die
    // Verwalterin nimmt den Haken "Aktiv" weg und speichert. Der Speichern-
    // Knopf haengt nur an `beschaeftigt` (speichert || loescht) und kennt
    // `laedtNach` nicht, der Weg steht also offen.
    //
    // Vor R127 kam danach nur die Antwort des VOR dem Speichern abgeschickten
    // Durchlaufs zurueck: Die Liste zeigte die alte, noch aktive Zeile,
    // und ein Bearbeiten daraus schriebe den alten Stand still zurueck.
    vi.mocked(loescheArtikel).mockRejectedValue(
      new AppError(SK072, { klasse: 'dauerhaft', code: 'SK072' }),
    )
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByText('Getränk „Pils 0,5 l“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
    await screen.findByRole('alert')

    // Der zweite Ladevorgang bleibt in der Hand des Tests — er ist der
    // Durchlauf, der beim Speichern noch laeuft. Der dritte ist das
    // Nachholen, um das es geht.
    let loeseZweiten: (artikel: Artikelsatz[]) => void = () => {}
    let loeseDritten: (artikel: Artikelsatz[]) => void = () => {}
    vi.mocked(ladeArtikel)
      .mockReturnValueOnce(
        new Promise((aufloesen) => {
          loeseZweiten = aufloesen
        }),
      )
      .mockReturnValueOnce(
        new Promise((aufloesen) => {
          loeseDritten = aufloesen
        }),
      )
    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))

    // Der Weg, den SK072 empfiehlt: deaktivieren statt loeschen.
    fireEvent.click(screen.getByLabelText('Aktiv'))
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    // ERST wenn das Schreiben wirklich hinaus ist, wird das gehaltene
    // Nachladen aufgeloest. Ohne diese Zeile waere ein rotes "got 2" unten
    // auch durch einen gesperrten Speichern-Knopf erklaerbar.
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalledTimes(1))
    expect(gespeicherteWerte(0)?.aktiv).toBe(false)

    // Jetzt kommt der ALTE Stand zurueck — die Zeile steht wieder auf "Ja".
    //
    // MIT EINER EIGENEN BEZEICHNUNG, und das ist der Punkt der Zeile: Die
    // Liste zeigt schon vor dieser Antwort "Ja" (sie steht seit dem Aufbau
    // da), ein Warten auf "Ja" allein waere also leer erfuellt und ginge auch
    // dann durch, wenn die zweite Antwort nie ankaeme. "Pils alt" kann nur aus
    // GENAU dieser Antwort stammen.
    loeseZweiten([{ ...PILS, bezeichnung: 'Pils alt' }])
    await waitFor(() => expect(zeilenTexte('Pils alt')[6]).toBe('Ja'))

    // Und genau hier entscheidet sich der Befund: Das `neuLaden()` aus dem
    // geglueckten Speichern war nicht verloren, sondern nachgeholt.
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(3))

    loeseDritten([{ ...PILS, aktiv: false }])
    await waitFor(() => expect(zeilenTexte('Pils')[6]).toBe('Nein'))
  })

  it('zeigt den Loeschfehler auf der SEITE, wenn der Browser das Veto uebergeht', async () => {
    // Dieselbe Luecke wie beim Speichern (Ruling R30), nur ueber die
    // Rueckfrage: Sind beide Dialoge weg, waehrend das Loeschen noch laeuft,
    // faende der Satz sonst kein Element mehr, das ihn zeigt.
    let ablehnen: ((grund: unknown) => void) | undefined
    vi.mocked(loescheArtikel).mockReturnValue(
      new Promise((_, zurueckweisen) => {
        ablehnen = zurueckweisen
      }),
    )
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByText('Getränk „Pils 0,5 l“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))

    // Von hinten nach vorn: erst die Rueckfrage, dann das Formular. Andersrum
    // haette React den zweiten Knoten samt Hoerer schon ausgehaengt.
    for (const dialogElement of [...document.querySelectorAll('dialog')].reverse()) {
      dialogElement.removeAttribute('open')
      fireEvent(dialogElement, new Event('close'))
    }
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    ablehnen?.(new AppError(SK072, { klasse: 'dauerhaft', code: 'SK072' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/bereits verkauft oder gebucht/)
  })

  it('zeigt einen Satz, wenn die Preishistorie nicht geladen werden kann, und raeumt ihn beim Neuladen weg', async () => {
    vi.mocked(ladePreishistorie).mockRejectedValue(
      new AppError('Die Preise konnten nicht gelesen werden.', { klasse: 'netz' }),
    )
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))

    fireEvent.click(screen.getByRole('button', { name: 'Pils 0,5 l bearbeiten' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Die Preise konnten nicht gelesen werden\./)
    // KEIN halb gefuelltes Formular: Ohne Historie waere das Preisfeld leer,
    // und ein Speichern schriebe still "keinen neuen Preisstand".
    expect(screen.queryByLabelText('Bezeichnung')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))

    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.queryByText(/Die Preise konnten nicht gelesen werden/)).toBeNull(),
    )
  })

})

describe('Artikel — die Preishistorie', () => {
  it('zeigt zwei Staende mit Betrag und Datum, den aktuellen zuoberst', async () => {
    vi.mocked(ladePreishistorie).mockResolvedValue([
      { preisCent: 350, gueltigAb: '2026-09-01T18:00:00+02:00' },
      { preisCent: 300, gueltigAb: '2026-01-15T09:00:00+01:00' },
    ])
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    expect(screen.getByText(HISTORIE_SATZ)).toBeDefined()
    // Die Historie haengt am EINZELNEN Artikel — sonst zeigte der Dialog die
    // Preise eines anderen, und zwar ohne dass irgendetwas scheiterte.
    expect(ladePreishistorie).toHaveBeenCalledWith(CLIENT, 'a-pils')

    const staende = screen.getAllByRole('listitem')
    expect(staende).toHaveLength(2)
    // Reihenfolge wie geliefert: absteigend, der aktuelle zuoberst.
    expect(staende[0]?.textContent).toContain(formatCent(350))
    expect(staende[0]?.textContent).toContain('01.09.2026')
    expect(staende[1]?.textContent).toContain(formatCent(300))
    expect(staende[1]?.textContent).toContain('15.01.2026')
  })

  it('laesst die Liste bei genau einem Stand weg, behaelt aber den Satz', async () => {
    vi.mocked(ladePreishistorie).mockResolvedValue([
      { preisCent: 350, gueltigAb: '2026-09-01T18:00:00+02:00' },
    ])
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    // Eine Historie aus einem Eintrag ist keine Historie — sie wiederholte
    // nur, was im Feld darueber schon steht.
    expect(screen.queryByRole('list')).toBeNull()
    // Der Satz bleibt: Er sagt zu, was beim Speichern eines GEAENDERTEN
    // Preises passiert, und das gilt unabhaengig von der Zahl der Staende.
    expect(screen.getByText(HISTORIE_SATZ)).toBeDefined()
  })
})

describe('Artikel — Loeschen', () => {
  it('fragt mit Bezeichnung und Groesse zurueck, bevor irgendetwas geloescht wird', async () => {
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    expect(await screen.findByText('Getränk „Pils 0,5 l“ wirklich löschen?')).toBeDefined()
    expect(screen.getByText('Das geht nur, solange nie daraus verkauft wurde.')).toBeDefined()
    expect(loescheArtikel).not.toHaveBeenCalled()
  })

  it('schreibt "keine Angabe" in die Zelle Groesse, wenn es keine gibt (Spezifikation 3.8)', async () => {
    await baueMitListe([{ ...PILS, groesse: null }])

    expect(zeilenTexte('Pils')[1]).toBe('keine Angabe Pfand nicht eingetragen')
  })

  it('nennt in der Rueckfrage nur die Bezeichnung, wenn es keine Groesse gibt', async () => {
    await baueMitListe([{ ...PILS, groesse: null }])
    await oeffneBearbeiten('Pils')

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    expect(await screen.findByText('Getränk „Pils“ wirklich löschen?')).toBeDefined()
  })

  // Ohne diesen Fall waere "vor der Rueckfrage wird nichts geloescht" auch
  // dann gruen, wenn die Maske ueberhaupt nie loeschen wuerde.
  it('loescht nach Bestaetigung und laedt die Liste neu', async () => {
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByText('Getränk „Pils 0,5 l“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))

    await waitFor(() => expect(loescheArtikel).toHaveBeenCalledWith(CLIENT, 'a-pils'))
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))
  })

  it('zeigt nach SK072 den Satz der Datenbank unveraendert, und der Artikel bleibt in der Liste', async () => {
    vi.mocked(loescheArtikel).mockRejectedValue(
      new AppError(SK072, { klasse: 'dauerhaft', code: 'SK072' }),
    )
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByText('Getränk „Pils 0,5 l“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))

    // Unveraendert: Der Satz nennt die Alternative bereits selbst.
    expect(await screen.findByText(SK072)).toBeDefined()
    // Der Artikel steht noch da — geloescht wurde ja nichts.
    expect(screen.getByRole('cell', { name: 'Pils' })).toBeDefined()
    expect(ladeArtikel).toHaveBeenCalledTimes(1)
    // Das Formular bleibt offen: Die Alternative aus dem Satz ist das Feld
    // "Aktiv" direkt darin.
    expect(screen.getByLabelText('Aktiv')).toBeDefined()
  })
})

describe('Artikel — Sperren waehrend laufender Arbeit (Befund N4, Rulings R63, R72 und R79)', () => {
  /**
   * DER BEFUND: Waehrend ein Speichern lief, trugen die Bearbeiten-Knoepfe nur
   * `aria-busy={oeffnet}` — waehrend `beschaeftigt` also gar nichts —, und die
   * Wache in oeffneAendern fragte ebenfalls nur nach `oeffnet`. Ein Browser
   * darf das Veto des Dialogs uebergehen (Close-Watcher: ein zweites Escape
   * ohne Nutzeraktivierung dazwischen, siehe Dialog.tsx:28-30); dann steht die
   * Liste offen da, waehrend As Aufruf noch laeuft. Wer jetzt B oeffnet,
   * bekommt As spaetes Ergebnis in Bs Formular: bei Erfolg raeumt
   * formularZuruecksetzen Bs Eingaben weg, bei Fehler steht As Satz ueber Bs
   * Formular.
   *
   * jsdom setzt die Sperrwirkung eines modalen Dialogs nicht um (siehe
   * src/test/setupDom.ts). Die Liste hinter dem offenen Formular ist hier also
   * anklickbar — genau wie im Browser, nachdem der Close-Watcher den Dialog
   * weggeraeumt hat. Das macht die Wache ehrlich messbar.
   */
  async function speichereMitHaengendemAufruf() {
    let aufloesen: (wert: { preisAngehaengt: boolean }) => void = () => undefined
    vi.mocked(speichereArtikel).mockReturnValue(
      new Promise((erfuellen) => {
        aufloesen = erfuellen
      }),
    )
    await baueMitListe([PILS, RIESLING], new Map(), new Map())
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    return { aufloesen: () => aufloesen({ preisAngehaengt: false }) }
  }

  it('meldet Bearbeiten und „Neu“ als beschaeftigt, ohne sie zu sperren', async () => {
    await speichereMitHaengendemAufruf()

    for (const name of ['Neu', 'Riesling 0,2 l bearbeiten']) {
      const knopf = screen.getByRole('button', { name })
      expect(knopf.getAttribute('aria-busy')).toBe('true')
      // NICHT gesperrt (Ruling R72): Ein Knopf, der waehrend eines Speicherns
      // `disabled` wird, verliert im Browser im selben Zug den Fokus
      // (Focus-Fixup) — genau den, den Ruling R14 ihm gerade zurueckgegeben
      // hat. „Neu" bleibt `disabled` nur aus strukturellen Gruenden: keine
      // Kategorie, Liste nicht bereit.
      expect(knopf.hasAttribute('disabled')).toBe(false)
    }
  })

  it('laesst einen Klick auf Bearbeiten und „Neu“ folgenlos, solange gespeichert wird', async () => {
    await speichereMitHaengendemAufruf()

    fireEvent.click(screen.getByRole('button', { name: 'Riesling 0,2 l bearbeiten' }))
    // Kein zweiter Ladevorgang der Historie — die Wache in oeffneAendern
    // faengt den Klick ab, noch bevor irgendetwas hinausgeht.
    expect(ladePreishistorie).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Pils')

    fireEvent.click(screen.getByRole('button', { name: 'Neu' }))
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Pils')
  })

  it('haelt auch den Weg, auf dem der Close-Watcher den Dialog schon weggeraeumt hat', async () => {
    // DER ABLAUF AUS BEFUND N4, Schritt fuer Schritt und auf dem Weg, den es
    // im Browser wirklich gibt: Das Speichern von A laeuft, ein Browser
    // uebergeht das Veto des Dialogs (zweites Escape ohne Nutzeraktivierung —
    // die Regel, die Dialog.tsx im Kopfkommentar selbst beschreibt), und die
    // Liste steht offen da. Vorher liess sich hier Bs Formular oeffnen, und As
    // Ergebnis landete darin.
    const { aufloesen } = await speichereMitHaengendemAufruf()

    // So, wie ein Browser wider das Veto schliesst: Das Element ist zu, und
    // 'close' meldet es.
    const dialogElement = document.querySelector('dialog')
    dialogElement?.removeAttribute('open')
    if (dialogElement !== null) fireEvent(dialogElement, new Event('close'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const zweiter = screen.getByRole('button', { name: 'Riesling 0,2 l bearbeiten' })
    expect(zweiter.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(zweiter)
    // Kein zweiter Ladevorgang der Historie: Die Wache faengt den Klick ab.
    expect(ladePreishistorie).toHaveBeenCalledTimes(1)

    aufloesen()
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))
    // Kein Formular, kein Fehlersatz — nur die einmal nachgeladene Liste.
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('meldet die Knoepfe auch waehrend eines laufenden Loeschens als beschaeftigt', async () => {
    // `beschaeftigt` ist speichert ODER loescht. Ohne diesen Fall waere nur
    // die eine Haelfte gemessen — die Kategorien- und die Lieferantenmaske
    // haben ihn je schon, diese Maske fehlte.
    vi.mocked(loescheArtikel).mockReturnValue(new Promise(() => undefined))
    await baueMitListe([PILS, RIESLING], new Map(), new Map())
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByText('Getränk „Pils 0,5 l“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
    await waitFor(() => expect(loescheArtikel).toHaveBeenCalled())

    for (const name of ['Neu', 'Riesling 0,2 l bearbeiten']) {
      const knopf = screen.getByRole('button', { name })
      expect(knopf.getAttribute('aria-busy')).toBe('true')
      expect(knopf.hasAttribute('disabled')).toBe(false)
    }

    // Und folgenlos: Die Wache in oeffneAendern faengt den Klick ab. Ohne sie
    // stuende hier 2 — und das spaete Ergebnis des Loeschens raeumte danach
    // das frisch geoeffnete Formular weg.
    fireEvent.click(screen.getByRole('button', { name: 'Riesling 0,2 l bearbeiten' }))
    expect(ladePreishistorie).toHaveBeenCalledTimes(1)
  })

  it('gibt die Knoepfe wieder frei, sobald das Speichern durch ist', async () => {
    // Die Gegenprobe: Ein aria-busy, das haengen bliebe, meldete einem
    // Screenreader dauerhaft eine Arbeit, die laengst getan ist.
    //
    // ZWEI ZUSTANDSWECHSEL, NICHT EINER (Ruling R119) — die Begruendung steht
    // ausgeschrieben im gleichnamigen Fall von Kategorien.dom.test.tsx: Mit
    // dem geschlossenen Dialog faellt `speichert`, im selben Zug stoesst der
    // Effekt das Nachladen an, und seit Ruling R100 haengt aria-busy auch
    // daran. Das Nachladen bleibt deshalb in der Hand des Tests — und die
    // Ersetzung wird NACH dem Helfer gesetzt, weil baueMitListe darin die
    // Listenmock belegt.
    const { aufloesen } = await speichereMitHaengendemAufruf()

    let loeseNachladen: (liste: Artikelsatz[]) => void = () => {}
    vi.mocked(ladeArtikel).mockReturnValue(
      new Promise((erfuellen) => {
        loeseNachladen = erfuellen
      }),
    )

    aufloesen()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const NAMEN = ['Neu', 'Riesling 0,2 l bearbeiten']

    // Der ZWISCHENZUSTAND: Speichern durch, Nachladen laeuft.
    for (const name of NAMEN) {
      await waitFor(() =>
        expect(screen.getByRole('button', { name }).getAttribute('aria-busy')).toBe('true'),
      )
    }

    loeseNachladen([PILS, RIESLING])
    for (const name of NAMEN) {
      await waitFor(() =>
        expect(screen.getByRole('button', { name }).hasAttribute('aria-busy')).toBe(false),
      )
    }
  })

  /**
   * DER VERGLEICH DER OEFFNUNGSKENNUNG (Ruling R79) — das Sicherheitsnetz
   * hinter der Wache.
   *
   * Erreichbar ist er hier ueber den einzigen Weg, den die Wache offen laesst,
   * weil er zum Zeitpunkt des Klicks gar nichts Laufendes vorfindet:
   * oeffneAendern LAEDT ERST DIE HISTORIE (async), und waehrend dieses Ladens
   * darf gespeichert werden — „Speichern" haengt an `beschaeftigt`, nicht an
   * `oeffnet`. Trifft die Historie von B ein, waehrend As Speichern noch
   * fliegt, steht Bs Entwurf im Formular und As Ergebnis kommt hinterher.
   *
   * WAS DAS UEBER DEN BROWSER NICHT SAGT (Ruling R89): Der Klick auf „Riesling
   * bearbeiten" geht hier nur deshalb durch, weil jsdom die Sperrwirkung des
   * modalen Dialogs nicht nachbildet (src/test/setupDom.ts sagt das dort
   * selbst). Im Browser ist die Liste hinter dem offenen Dialog inert, und
   * raeumt der Close-Watcher den Dialog weg, faengt die Wache `arbeitet` das
   * erneute Oeffnen ab. Der Vergleich ist damit in ALLEN vier Masken-Stellen
   * ein Netz hinter der Wache; gemessen wird der Mechanismus hier, weil es die
   * einzige Stelle ist, an der er sich ueberhaupt ausloesen laesst.
   */
  async function bOeffnetWaehrendASpeichert() {
    await baueMitListe([PILS, RIESLING], new Map(), new Map())
    await oeffneBearbeiten('Pils 0,5 l')

    // Bs Historie haengt: Der Klick auf „Riesling bearbeiten" geht durch die
    // Wache (nichts laeuft), das Formular von A bleibt solange stehen.
    let loeseHistorieB: (staende: never[]) => void = () => undefined
    vi.mocked(ladePreishistorie).mockReturnValue(
      new Promise((aufloesen) => {
        loeseHistorieB = aufloesen
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Riesling 0,2 l bearbeiten' }))
    await waitFor(() => expect(ladePreishistorie).toHaveBeenCalledTimes(2))

    // Jetzt As Speichern — es haelt die Oeffnungskennung von A fest.
    let entscheide: {
      aufloesen: (wert: { preisAngehaengt: boolean }) => void
      ablehnen: (grund: unknown) => void
    } = { aufloesen: () => undefined, ablehnen: () => undefined }
    vi.mocked(speichereArtikel).mockReturnValue(
      new Promise((aufloesen, ablehnen) => {
        entscheide = { aufloesen, ablehnen }
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())

    // Bs Formular kommt an — und mit ihm eine NEUE Oeffnungskennung.
    loeseHistorieB([])
    await waitFor(() =>
      expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Riesling'),
    )
    return entscheide
  }

  it('verwirft den ERFOLG von A, wenn inzwischen Bs Formular offen steht', async () => {
    const { aufloesen } = await bOeffnetWaehrendASpeichert()

    aufloesen({ preisAngehaengt: false })
    // Auf die Wirkung des aufgeloesten Versprechens warten: Ohne die Wartezeit
    // maesse der Test den Zustand VOR dem Ergebnis und waere auch ohne den
    // Vergleich gruen.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Speichern' }).hasAttribute('disabled')).toBe(
        false,
      ),
    )

    // Bs Entwurf ist unangetastet: kein formularZuruecksetzen.
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Riesling')
    // Und kein neuLaden — die Liste gehoert jetzt zu Bs Formular. As Erfolg
    // wird beim naechsten Nachladen sichtbar.
    expect(ladeArtikel).toHaveBeenCalledTimes(1)
  })

  it('verwirft den FEHLER von A, statt ihn ueber Bs Formular zu stellen', async () => {
    const { ablehnen } = await bOeffnetWaehrendASpeichert()

    // RULING R101: VERWORFEN HEISST NICHT VERSCHWIEGEN. Der Rueckweg im catch
    // warf den Fehler bisher weg, ohne dass irgendwo etwas davon stand — ein
    // stilles Scheitern, das CLAUDE.md ausdruecklich verbietet. Ein `warn` und
    // kein `error`: Das Ergebnis war nicht falsch, es kam nur zu spaet.
    //
    // Die Ersetzung ist keine Bequemlichkeit, sondern gehoert zur Zusicherung:
    // Ohne sie stuende der Satz mitten in der Testausgabe, und die
    // Selbstpruefung „Ausgabe ohne Rauschen" waere nicht mehr zu halten.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    // Der Fehler steht in einer Konstante, weil die Zusicherung unten ihn
    // WIEDERFINDEN muss: Ohne das zweite Argument waere die Warnung eine
    // Zeile ohne Inhalt, und niemand koennte aus der Konsole ablesen, WAS
    // gescheitert ist (Ruling R101 verlangt Satz UND Fehlerobjekt).
    const fehlerVonA = new AppError(
      'Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.',
      { klasse: 'dauerhaft', code: '23505' },
    )
    ablehnen(fehlerVonA)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Speichern' }).hasAttribute('disabled')).toBe(
        false,
      ),
    )

    // Der Satz spraeche ueber den ALTEN Artikel und stuende ueber dem neuen
    // Formular — schlimmer als kein Satz.
    expect(screen.queryByRole('alert')).toBeNull()
    expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Riesling')
    // Gewartet wird oben auf das `finally` — der `catch` ist an dieser Stelle
    // also sicher durch, und genau einmal.
    expect(warn).toHaveBeenCalledOnce()
    expect(warn).toHaveBeenCalledWith(
      'Speichern eines inzwischen geschlossenen Formulars ist gescheitert; Ergebnis verworfen.',
      fehlerVonA,
    )
    warn.mockRestore()
  })
})

describe('Artikel — ein neues Formular kommt ohne die Fehler des alten (Fixrunde 1)', () => {
  /**
   * DIE LUECKE: `oeffneAendern` raeumt die Fehlerzustaende beim KLICK auf
   * (`fehlerZuruecksetzen`), setzt den Entwurf aber erst NACH dem Laden der
   * Preishistorie. Was zwischen Klick und Ankunft entsteht — und es entsteht
   * einiges, weil das Formular von A die ganze Zeit bedienbar bleibt —, steht
   * danach im Formular von B.
   *
   * Kein Wettlauf zweier Antworten, sondern ein deterministischer Ablauf: Der
   * Klick auf „… bearbeiten" von B geht durch die Wache, weil in diesem
   * Augenblick nichts laeuft; erst danach faengt die Verwalterin in A etwas
   * an. Beide Faelle unten gehen genau diesen Weg.
   */
  async function bsHistorieHaengt() {
    await baueMitListe([PILS, RIESLING], new Map(), new Map())
    await oeffneBearbeiten('Pils 0,5 l')

    let loeseHistorieB: (staende: never[]) => void = () => undefined
    vi.mocked(ladePreishistorie).mockReturnValue(
      new Promise((aufloesen) => {
        loeseHistorieB = aufloesen
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Riesling 0,2 l bearbeiten' }))
    await waitFor(() => expect(ladePreishistorie).toHaveBeenCalledTimes(2))
    return { loeseHistorieB: () => loeseHistorieB([]) }
  }

  /** Wartet, bis Bs Entwurf wirklich im Formular steht. */
  async function warteAufB() {
    await waitFor(() =>
      expect((screen.getByLabelText('Bezeichnung') as HTMLInputElement).value).toBe('Riesling'),
    )
  }

  it('traegt keinen Feldfehler von A in Bs Formular', async () => {
    // Der synchrone Weg: `speichern()` liest alle Felder, setzt den Satz und
    // kehrt zurueck, BEVOR es ueberhaupt etwas abschickt. Der Fehler entsteht
    // also sicher zwischen Klick und Ankunft — ohne jedes Zeitspiel.
    const { loeseHistorieB } = await bsHistorieHaengt()

    fireEvent.change(screen.getByLabelText('Nachbestellen ab (Stück)'), { target: { value: '1e2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(await screen.findByText(GANZZAHL_SATZ)).toBeDefined()
    expect(speichereArtikel).not.toHaveBeenCalled()

    loeseHistorieB()
    await warteAufB()

    // Bs Mindestbestand ist 5 und damit tadellos. Ohne das zweite Aufraeumen
    // truege er den Satz und die Markierung von As Tippfehler, und „Speichern"
    // waere fuer einen gueltigen Entwurf gesperrt.
    expect(screen.queryByText(GANZZAHL_SATZ)).toBeNull()
    expect(screen.getByLabelText('Nachbestellen ab (Stück)').getAttribute('aria-invalid')).toBe('false')
    expect(screen.getByRole('button', { name: 'Speichern' }).hasAttribute('disabled')).toBe(false)
  })

  it('traegt den Satz zur halben Pfandwahl von A nicht in Bs Formular (Spez 3.79)', async () => {
    // Derselbe synchrone Weg wie oben, mit dem Feldfehler, den 3.79 dazubringt:
    // In A ist nur das Flaschenpfand gewaehlt, Speichern setzt den Satz.
    const { loeseHistorieB } = await bsHistorieHaengt()
    const HALB =
      'Bitte bei „Pfand je Flasche“ und bei „Pfand je Kasten oder Karton“ je eine Angabe wählen.'

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Pfand je Flasche' })).getByRole('radio', {
        name: 'Kein Pfand',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    expect((await screen.findByRole('alert')).textContent).toBe(HALB)
    expect(speichereArtikel).not.toHaveBeenCalled()

    loeseHistorieB()
    await warteAufB()

    expect(screen.queryByText(HALB)).toBeNull()
    expect(screen.getByRole('button', { name: 'Speichern' }).hasAttribute('disabled')).toBe(false)
  })

  it('traegt keinen Speicherfehler von A in Bs Formular', async () => {
    // Der asynchrone Weg derselben Wurzel: As Speichern scheitert, WAEHREND
    // Bs Historie noch unterwegs ist. Der Vergleich aus Ruling R79 greift
    // dabei nicht — und er soll es auch nicht: Die Oeffnungskennung ist zu
    // diesem Zeitpunkt noch die von A, der Satz gehoert also in As Formular.
    // Erst Bs Ankunft muss ihn wegraeumen.
    const { loeseHistorieB } = await bsHistorieHaengt()

    vi.mocked(speichereArtikel).mockRejectedValueOnce(
      new AppError('Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.', {
        klasse: 'dauerhaft',
        code: '23505',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/gibt es schon\./)

    loeseHistorieB()
    await warteAufB()

    // Ein Satz ueber „Pils", der ueber dem Formular von „Riesling" steht,
    // waere genau das Symptom aus Befund N4 — nur ohne Wettlauf.
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('Artikel — die Rueckfrage vor dem Loeschen (Spezifikation 3.7)', () => {
  const TITEL = 'Getränk „Pils 0,5 l“ wirklich löschen?'

  async function oeffneRueckfrage() {
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    return screen.findByRole('dialog', { name: TITEL })
  }

  it('stellt „Abbrechen“ an die erste Stelle', async () => {
    // showModal() fokussiert das erste fokussierbare Element; jsdom baut das
    // nicht nach. Geprueft wird deshalb die Reihenfolge, der Browser den Fokus.
    const dialog = await oeffneRueckfrage()
    const knoepfe = within(dialog).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', 'Endgültig löschen'])
  })

  it('nennt die Folge und den Endgueltig-Satz, und nur hier ist der Knopf rot', async () => {
    const dialog = await oeffneRueckfrage()
    expect(
      within(dialog).getByText('Das geht nur, solange nie daraus verkauft wurde.'),
    ).toBeDefined()
    expect(within(dialog).getByText('Das lässt sich nicht rückgängig machen.')).toBeDefined()
    expect(within(dialog).getByRole('button', { name: 'Endgültig löschen' }).className).toContain(
      'bg-gefahr',
    )
  })

  it('ruft beim Abbrechen nichts und beim Bestaetigen genau einmal', async () => {
    const dialog = await oeffneRueckfrage()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: TITEL })).toBeNull())
    expect(loescheArtikel).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    const zweiter = await screen.findByRole('dialog', { name: TITEL })
    fireEvent.click(within(zweiter).getByRole('button', { name: 'Endgültig löschen' }))
    await waitFor(() => expect(ladeArtikel).toHaveBeenCalledTimes(2))
    expect(loescheArtikel).toHaveBeenCalledTimes(1)
  })

  it('fuehrt „Löschen“ im Formular als Nebenknopf mit Symbol, nicht rot', async () => {
    // Rot ist erst die Bestaetigung (Spezifikation 3.7): Der Knopf im
    // Formular oeffnet nur die Rueckfrage.
    await baueMitListe([PILS], new Map([['a-pils', 350]]), new Map([['a-pils', 80]]))
    await oeffneBearbeiten('Pils 0,5 l')
    const loeschen = screen.getByRole('button', { name: 'Löschen' })
    expect(loeschen.className).not.toContain('bg-gefahr')
    expect(loeschen.querySelector('svg')?.getAttribute('data-symbol')).toBe('loeschen')
    expect(
      screen
        .getByRole('button', { name: 'Pils 0,5 l bearbeiten' })
        .querySelector('svg')
        ?.getAttribute('data-symbol'),
    ).toBe('bearbeiten')
  })
})

describe('Artikel — Eingabetaste (Spezifikation 3.50)', () => {
  it('Enter springt ins nächste Feld und trägt die Hinweise', async () => {
    baue()
    await oeffneAnlegen()

    const bezeichnung = screen.getByLabelText('Bezeichnung')
    bezeichnung.focus()
    expect(fireEvent.keyDown(bezeichnung, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(screen.getByLabelText('Größe'))
    expect(speichereArtikel).not.toHaveBeenCalled()

    // Alle Textfelder in Reihenfolge: nur das letzte schickt ab.
    const felder = screen.getAllByRole('textbox')
    expect(felder.map((f) => f.getAttribute('enterkeyhint'))).toEqual([
      'next', 'next', 'next', 'next', 'next', 'next', 'go',
    ])
    expect(felder[6]).toBe(screen.getByLabelText('Einkaufspreis je Flasche'))
  })

  it('Enter im letzten Feld wird nicht verhindert', async () => {
    // Im <form> schickt der Browser selbst ab; die Wache in speichern()
    // entscheidet, nicht der Handler.
    baue()
    await oeffneAnlegen()

    const letztes = screen.getByLabelText('Einkaufspreis je Flasche')
    letztes.focus()
    expect(fireEvent.keyDown(letztes, { key: 'Enter' })).toBe(true)
    expect(document.activeElement).toBe(letztes)
  })
})

/**
 * Spez 3.78: Ein Getraenk wird als ganze Flasche verkauft (Bier) oder aus der
 * Flasche eingeschenkt (Goldkrone: 16 Doppelte aus 0,7 l). Gemessen wird,
 * was die Seite daraus macht: welches Feld dasteht, was die Erklaerungen
 * sagen, und was an speichereArtikel geht. Den Satz fuer ein eingeschenktes
 * Getraenk mit Kasten schickt artikel_speichern selbst (SK158); dass die
 * Datenschicht ihn unveraendert durchreicht, misst src/data/artikel.test.ts,
 * hier steht nur, dass die Seite ihn wortgleich zeigt.
 *
 * Der Satz zur Umstellung steht nur beim Bearbeiten und nur, wenn die Wahl
 * vom gespeicherten Getraenk abweicht, in beiden Richtungen: unter
 * „Gläser je Flasche“ beim Wechsel auf eingeschenkt oder bei einer anderen
 * Zahl, unter „Flaschen je Kasten oder Karton“ beim Wechsel zurueck.
 */
describe('Artikel — Verkauft als (Spezifikation 3.78)', () => {
  /** Ein eingeschenktes Getraenk, wie es gespeichert steht: Kasten 1. */
  const GOLDKRONE: Artikelsatz = {
    id: 'a-goldkrone',
    bezeichnung: 'Goldkrone',
    groesse: '4 cl',
    kategorieId: 'k-wein',
    kategorieName: 'Wein',
    gebindeGroesse: 1,
    mindestbestand: 16,
    zielbestand: 48,
    aktiv: true,
    glaeserJeFlasche: 16,
    pfandFlascheCent: null,
    pfandKastenCent: null,
  }

  const BEREICH_SATZ = 'Bitte eine ganze Zahl von 2 bis 1000 eingeben.'
  const GLAESER_ERKLAERUNG =
    'Wie viele Gläser aus einer Flasche kommen, zum Beispiel 16 Doppelte aus 0,7 l.'
  const KASTEN_ERKLAERUNG = 'Wie viele Flaschen in einem Kasten oder Karton sind, zum Beispiel 24.'
  // Seit Spez 3.82 ohne „Einkaufspreis“: Den Preis je Glas rechnet die
  // Datenbank aus dem Einkauf, und beim Zurueck auf „Ganze Flasche“ steht
  // der Flaschenpreis im Feld.
  const UMSTELLUNG_SATZ =
    'Gilt ab dem nächsten Einkauf. Bestand, „Nachbestellen ab“ und „Auffüllen auf“ werden nicht umgerechnet; nach einer Umstellung bitte nachzählen und die Werte prüfen.'
  const UMSTELLUNG = /Gilt ab dem nächsten Einkauf/

  // Spez 3.82: die Anzeige „Einkaufspreis je Glas“.
  const GLASPREIS_KOMMT_SATZ =
    'Kommt mit dem nächsten Einkauf: Flaschenpreis geteilt durch die Gläser je Flasche.'
  const GLASPREIS_FRUEHER_SATZ =
    'Bisheriger Preis. Ab dem nächsten Einkauf gilt: Flaschenpreis geteilt durch die Gläser je Flasche.'
  /** Goldkrone aus dem Einkauf vom 04.12.2026: 9,90 je Flasche. */
  const HERKUNFT_990: Glaspreisherkunft = { flaschenpreisCent: 990, lieferdatum: '2026-12-04' }

  function glaspreisAnzeige(): HTMLElement {
    return screen.getByRole('group', { name: 'Einkaufspreis je Glas' })
  }

  /** Der Satz unter dem Betrag, ueber aria-describedby wie ein Screenreader ihn liest. */
  function glaspreisSatz(): string {
    const id = glaspreisAnzeige().getAttribute('aria-describedby') ?? ''
    return document.getElementById(id)?.textContent ?? ''
  }

  /** Der ganze Text der Anzeige ohne Namen und Satz: der Betrag oder nichts. */
  function glaspreisBetrag(): string {
    const anzeige = glaspreisAnzeige()
    const titel = anzeige.getAttribute('aria-labelledby') ?? ''
    const satz = anzeige.getAttribute('aria-describedby') ?? ''
    return [...anzeige.children]
      .filter((k) => k.id !== titel && k.id !== satz)
      .map((k) => k.textContent ?? '')
      .join('')
  }

  function radio(name: 'Ganze Flasche' | 'Aus der Flasche eingeschenkt'): HTMLInputElement {
    const gruppe = screen.getByRole('group', { name: 'Verkauft als' })
    return within(gruppe).getByRole('radio', { name }) as HTMLInputElement
  }

  function feldwert(beschriftung: string): string {
    return (screen.getByLabelText(beschriftung) as HTMLInputElement).value
  }

  function speichernKnopf(): HTMLButtonElement {
    return screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement
  }

  it('bietet beim Anlegen „Ganze Flasche“ als Vorgabe an, mit dem Feld für den Kasten', async () => {
    baue()
    await oeffneAnlegen()

    expect(radio('Ganze Flasche').checked).toBe(true)
    expect(radio('Aus der Flasche eingeschenkt').checked).toBe(false)
    expect(screen.getByLabelText('Flaschen je Kasten oder Karton')).toBeDefined()
    expect(screen.queryByLabelText('Gläser je Flasche')).toBeNull()
    expect(screen.getByLabelText('Einkaufspreis je Flasche')).toBeDefined()
    // Beim Anlegen gibt es keinen Bestand, also nichts umzustellen.
    expect(beschreibung(screen.getByLabelText('Flaschen je Kasten oder Karton'))).toBe(
      KASTEN_ERKLAERUNG,
    )
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()
  })

  it('zeigt beim Anlegen keinen Satz zur Umstellung, in keiner Richtung', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.click(radio('Aus der Flasche eingeschenkt'))
    fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })
    expect(beschreibung(screen.getByLabelText('Gläser je Flasche'))).toBe(GLAESER_ERKLAERUNG)
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()

    fireEvent.click(radio('Ganze Flasche'))
    expect(beschreibung(screen.getByLabelText('Flaschen je Kasten oder Karton'))).toBe(
      KASTEN_ERKLAERUNG,
    )
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()
  })

  it('tauscht beim Umschalten das Kastenfeld gegen „Gläser je Flasche“ und sagt alles in Gläsern', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.click(radio('Aus der Flasche eingeschenkt'))

    expect(radio('Aus der Flasche eingeschenkt').checked).toBe(true)
    expect(screen.queryByLabelText('Flaschen je Kasten oder Karton')).toBeNull()
    const glaeser = screen.getByLabelText('Gläser je Flasche')
    // Beim Anlegen gibt es nichts umzustellen: nur die Erklaerung, nicht der
    // Satz zum Bestand.
    expect(beschreibung(glaeser)).toBe(GLAESER_ERKLAERUNG)
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()

    // Spez 3.82: kein Feld fuer den Einkaufspreis, nur die Anzeige. Beim
    // Anlegen gibt es keinen Einkauf, also keinen Preis.
    expect(screen.queryByLabelText('Einkaufspreis je Flasche')).toBeNull()
    expect(screen.queryByRole('textbox', { name: /Einkaufspreis/ })).toBeNull()
    expect(glaspreisBetrag()).toBe('noch keiner')
    expect(glaspreisSatz()).toBe(GLASPREIS_KOMMT_SATZ)
    fireEvent.change(glaeser, { target: { value: '16' } })
    expect(glaspreisSatz()).toBe(GLASPREIS_KOMMT_SATZ)

    expect(beschreibung(screen.getByLabelText('Nachbestellen ab (Stück)'))).toBe(
      'Fällt der Bestand unter diese Menge, steht das Getränk auf der Einkaufsliste. In Gläsern, nicht in Flaschen.',
    )
    expect(beschreibung(screen.getByLabelText('Auffüllen auf (Stück)'))).toBe(
      'So viel soll nach dem Einkauf da sein. In Gläsern, nicht in Flaschen. Die Einkaufsliste rechnet die Flaschen aus.',
    )
  })

  it('lässt einen unlesbaren Text im versteckten Feld „Einkaufspreis je Flasche“ das Speichern nicht sperren (Spez 3.82)', async () => {
    // Das Feld steht bei eingeschenkt nicht da, also gilt sein Satz nicht:
    // Er sperrte „Speichern“ ohne sichtbaren Grund.
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Goldkrone' } })
    const flasche = screen.getByLabelText('Einkaufspreis je Flasche')
    fireEvent.change(flasche, { target: { value: 'wenig' } })
    fireEvent.blur(flasche)
    expect(screen.getByRole('alert').textContent).toBe(GELD_SATZ)
    expect(speichernKnopf().disabled).toBe(true)

    fireEvent.click(radio('Aus der Flasche eingeschenkt'))
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })
    expect(speichernKnopf().disabled).toBe(false)
    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte()?.einkaufspreisCent).toBeNull()
  })

  it('speichert ein eingeschenktes Getränk mit 16 Gläsern und dem Kasten 1', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Goldkrone' } })
    fireEvent.change(screen.getByLabelText('Größe'), { target: { value: '4 cl' } })
    // Erst einen Kasten eintragen und DANN umschalten: Gespeichert wird
    // trotzdem 1, denn ein eingeschenktes Getraenk hat keinen Kasten
    // (artikel_eingeschenkt_ohne_kasten).
    fireEvent.change(screen.getByLabelText('Flaschen je Kasten oder Karton'), { target: { value: '20' } })
    fireEvent.click(radio('Aus der Flasche eingeschenkt'))
    fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })
    fireEvent.change(screen.getByLabelText('Nachbestellen ab (Stück)'), { target: { value: '16' } })
    fireEvent.change(screen.getByLabelText('Auffüllen auf (Stück)'), { target: { value: '48' } })
    fireEvent.change(screen.getByLabelText('Verkaufspreis'), { target: { value: '2,50' } })
    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    // Spez 3.82: Den Einkaufspreis schickt die Seite bei eingeschenkt als
    // null; artikel_speichern ignoriert ihn dort und rechnet aus dem Einkauf.
    expect(gespeicherteWerte()).toEqual({
      id: expect.any(String),
      bezeichnung: 'Goldkrone',
      groesse: '4 cl',
      kategorieId: 'k-bier',
      gebindeGroesse: 1,
      einkaufspreisCent: null,
      mindestbestand: 16,
      zielbestand: 48,
      aktiv: true,
      bearbeitung: false,
      preisCent: 250,
      glaeserJeFlasche: 16,
      pfandFlascheCent: null,
      pfandKastenCent: null,
    })
  })

  it('verlangt eine Zahl von 2 bis 1000 bei „Gläser je Flasche“, beim Verlassen und beim Absenden', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Goldkrone' } })
    fireEvent.click(radio('Aus der Flasche eingeschenkt'))
    const glaeser = screen.getByLabelText('Gläser je Flasche')

    // LEER IST HIER KEINE AUSLASSUNG, sondern eine fehlende Angabe: Anders
    // als beim Kasten gibt es keine Ruecklage, denn 1 hiesse „ganze Flasche“.
    fireEvent.blur(glaeser)
    expect(screen.getByRole('alert').textContent).toBe(BEREICH_SATZ)
    expect(glaeser.getAttribute('aria-invalid')).toBe('true')
    expect(speichernKnopf().disabled).toBe(true)

    // Beim Tippen geht der Satz, beim Absenden kommt er wieder, wenn die
    // Zahl ausserhalb liegt.
    fireEvent.change(glaeser, { target: { value: '1' } })
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(speichernKnopf())
    expect((await screen.findByRole('alert')).textContent).toBe(BEREICH_SATZ)

    fireEvent.change(glaeser, { target: { value: '1001' } })
    fireEvent.blur(glaeser)
    expect(screen.getByRole('alert').textContent).toBe(BEREICH_SATZ)
    expect(speichereArtikel).not.toHaveBeenCalled()

    fireEvent.change(glaeser, { target: { value: '1000' } })
    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte()?.glaeserJeFlasche).toBe(1000)
  })

  it('weist ein leeres Feld „Gläser je Flasche“ auch beim Absenden ohne vorheriges Verlassen ab', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Goldkrone' } })
    fireEvent.click(radio('Aus der Flasche eingeschenkt'))

    fireEvent.click(speichernKnopf())

    expect((await screen.findByRole('alert')).textContent).toBe(BEREICH_SATZ)
    expect(speichereArtikel).not.toHaveBeenCalled()
  })

  it('nimmt den Satz des verschwundenen Feldes beim Umschalten mit', async () => {
    // Ohne das bliebe „Speichern“ gesperrt, und der Satz, der es erklaert,
    // stuende unter einem Feld, das es nicht mehr gibt.
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Goldkrone' } })

    const kasten = screen.getByLabelText('Flaschen je Kasten oder Karton')
    fireEvent.change(kasten, { target: { value: '0' } })
    fireEvent.blur(kasten)
    expect(screen.getByRole('alert').textContent).toBe(AB_1_SATZ)
    expect(speichernKnopf().disabled).toBe(true)

    fireEvent.click(radio('Aus der Flasche eingeschenkt'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(speichernKnopf().disabled).toBe(false)

    // Und andersherum: der Satz zu „Gläser je Flasche“ geht beim Zurueck.
    fireEvent.blur(screen.getByLabelText('Gläser je Flasche'))
    expect(screen.getByRole('alert').textContent).toBe(BEREICH_SATZ)
    fireEvent.click(radio('Ganze Flasche'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(speichernKnopf().disabled).toBe(false)
  })

  it('belegt beim Bearbeiten eines eingeschenkten Getränks alles vor, ohne Satz zur Umstellung, solange nichts umgestellt ist', async () => {
    await baueMitListe(
      [GOLDKRONE],
      new Map(),
      new Map([['a-goldkrone', 62]]),
      new Map([['a-goldkrone', HERKUNFT_990]]),
    )
    await oeffneBearbeiten('Goldkrone 4 cl')

    expect(radio('Aus der Flasche eingeschenkt').checked).toBe(true)
    expect(feldwert('Gläser je Flasche')).toBe('16')
    expect(screen.queryByLabelText('Flaschen je Kasten oder Karton')).toBeNull()
    // Spez 3.82: der Preis je Glas als Anzeige mit seiner Herkunft, kein Feld.
    expect(screen.queryByRole('textbox', { name: /Einkaufspreis/ })).toBeNull()
    expect(glaspreisBetrag()).toBe(formatCent(62))
    expect(glaspreisSatz()).toBe(
      `${formatCent(990)} je Flasche geteilt durch 16 Gläser, aus dem Einkauf vom 04.12.2026.`,
    )
    // Form und Zahl wie gespeichert: nichts umgestellt, also nur die
    // Erklaerung.
    expect(beschreibung(screen.getByLabelText('Gläser je Flasche'))).toBe(GLAESER_ERKLAERUNG)
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()

    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte()).toEqual({
      id: 'a-goldkrone',
      bezeichnung: 'Goldkrone',
      groesse: '4 cl',
      kategorieId: 'k-wein',
      gebindeGroesse: 1,
      einkaufspreisCent: null,
      mindestbestand: 16,
      zielbestand: 48,
      aktiv: true,
      bearbeitung: true,
      preisCent: null,
      glaeserJeFlasche: 16,
      pfandFlascheCent: null,
      pfandKastenCent: null,
    })
  })

  it('stellt ein eingeschenktes Getränk auf „Ganze Flasche“ zurück und speichert 1', async () => {
    await baueMitListe([GOLDKRONE])
    await oeffneBearbeiten('Goldkrone 4 cl')

    fireEvent.click(radio('Ganze Flasche'))

    expect(screen.queryByLabelText('Gläser je Flasche')).toBeNull()
    // Der gespeicherte Kasten eines eingeschenkten Getraenks ist 1.
    expect(feldwert('Flaschen je Kasten oder Karton')).toBe('1')
    expect(screen.getByLabelText('Einkaufspreis je Flasche')).toBeDefined()
    // Die Rueckrichtung: Aus Glaesern werden Flaschen, also steht der Satz
    // zur Umstellung jetzt unter dem Kastenfeld, ueber aria-describedby
    // angebunden. Ein Hinweis, kein Fehler: kein alert, „Speichern“ frei.
    expect(beschreibung(screen.getByLabelText('Flaschen je Kasten oder Karton'))).toBe(
      `${KASTEN_ERKLAERUNG} ${UMSTELLUNG_SATZ}`,
    )
    expect(screen.getAllByText(UMSTELLUNG_SATZ)).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(speichernKnopf().disabled).toBe(false)

    // Zurueck auf die gespeicherte Form: Der Satz geht wieder.
    fireEvent.click(radio('Aus der Flasche eingeschenkt'))
    expect(beschreibung(screen.getByLabelText('Gläser je Flasche'))).toBe(GLAESER_ERKLAERUNG)
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()
    fireEvent.click(radio('Ganze Flasche'))

    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte()?.glaeserJeFlasche).toBe(1)
    expect(gespeicherteWerte()?.gebindeGroesse).toBe(1)
  })

  it('zeigt den Satz zur Umstellung auch beim Umschalten eines Bieres und behält den Kasten für den Rückweg', async () => {
    await baueMitListe([PILS])
    await oeffneBearbeiten('Pils 0,5 l')

    expect(radio('Ganze Flasche').checked).toBe(true)
    fireEvent.click(radio('Aus der Flasche eingeschenkt'))
    // Beim Bearbeiten ist der Bestand schon da, also steht der Satz.
    expect(beschreibung(screen.getByLabelText('Gläser je Flasche'))).toBe(
      `${GLAESER_ERKLAERUNG} ${UMSTELLUNG_SATZ}`,
    )
    // Das Feld beginnt leer: Pils hatte keine Zahl Glaeser.
    expect(feldwert('Gläser je Flasche')).toBe('')

    // Auch mit einer Zahl im Feld bleibt der Satz: Die Form weicht ab.
    fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })
    expect(beschreibung(screen.getByLabelText('Gläser je Flasche'))).toBe(
      `${GLAESER_ERKLAERUNG} ${UMSTELLUNG_SATZ}`,
    )

    // Wer sich verklickt, findet beim Zurueck seinen Kasten wieder, und der
    // Satz geht: Die 16 im versteckten Feld ist keine Umstellung.
    fireEvent.click(radio('Ganze Flasche'))
    expect(feldwert('Flaschen je Kasten oder Karton')).toBe('20')
    expect(beschreibung(screen.getByLabelText('Flaschen je Kasten oder Karton'))).toBe(
      KASTEN_ERKLAERUNG,
    )
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()

    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeicherteWerte()?.gebindeGroesse).toBe(20)
    expect(gespeicherteWerte()?.glaeserJeFlasche).toBe(1)
  })

  it('zeigt den Satz zur Umstellung bei einer anderen Zahl Gläser und nimmt ihn bei der gespeicherten zurück', async () => {
    await baueMitListe([GOLDKRONE])
    await oeffneBearbeiten('Goldkrone 4 cl')
    const glaeser = screen.getByLabelText('Gläser je Flasche')

    fireEvent.change(glaeser, { target: { value: '20' } })
    expect(beschreibung(glaeser)).toBe(`${GLAESER_ERKLAERUNG} ${UMSTELLUNG_SATZ}`)
    expect(speichernKnopf().disabled).toBe(false)

    // Verglichen wird die Zahl, nicht der Text: „016“ und „ 16 “ sind die
    // gespeicherten 16.
    fireEvent.change(glaeser, { target: { value: '016' } })
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()
    fireEvent.change(glaeser, { target: { value: ' 16 ' } })
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()

    // Ein leeres oder unzulaessiges Feld traegt keine Zahl, die abweichen
    // koennte; was daran fehlt, sagt der Satz des Feldes beim Verlassen.
    fireEvent.change(glaeser, { target: { value: '' } })
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()
    fireEvent.change(glaeser, { target: { value: '1' } })
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()

    fireEvent.change(glaeser, { target: { value: '16' } })
    expect(beschreibung(glaeser)).toBe(GLAESER_ERKLAERUNG)
  })

  it('zeigt keinen Satz zur Umstellung, wenn bei einer ganzen Flasche nur der Kasten wechselt', async () => {
    // Der Kasten aendert nicht, was ein Stueck ist: Bestand und Mengen
    // zaehlen weiter in Flaschen.
    await baueMitListe([PILS])
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.change(screen.getByLabelText('Flaschen je Kasten oder Karton'), {
      target: { value: '24' },
    })

    expect(beschreibung(screen.getByLabelText('Flaschen je Kasten oder Karton'))).toBe(
      KASTEN_ERKLAERUNG,
    )
    expect(screen.queryByText(UMSTELLUNG)).toBeNull()
  })

  it('zeigt den SK158-Satz der Datenbank unverändert wie jeden Speicherfehler', async () => {
    // Der Satz, wie artikel_speichern ihn schickt
    // (20261207100100_glaeser_je_flasche_funktionen.sql). Gebaut ueber
    // zuAppError wie in speichereArtikel, damit der Weg derselbe ist wie in
    // der Datenschicht: SK-Code, also der Satz unveraendert.
    const SK158_KASTEN =
      'Ein Getränk, das aus der Flasche eingeschenkt wird, hat keinen Kasten oder Karton. Bitte bei „Flaschen je Kasten oder Karton“ 1 eintragen.'
    vi.mocked(speichereArtikel).mockRejectedValue(
      zuAppError({ message: SK158_KASTEN, code: 'SK158' }, 400),
    )
    await baueMitListe([GOLDKRONE])
    await oeffneBearbeiten('Goldkrone 4 cl')

    fireEvent.click(speichernKnopf())

    const kasten = await screen.findByRole('heading', { name: 'Das Getränk wurde nicht gespeichert' })
    expect(kasten).toBeDefined()
    // Wortgleich, ganzer Text eines Elements: kein Ersatztext, keine Kuerzung.
    expect(screen.getByText(SK158_KASTEN)).toBeDefined()
    expect(screen.queryByText('Der Vorgang wurde vom Server abgelehnt.')).toBeNull()
    // Der Entwurf bleibt stehen, samt Wahl und Zahl.
    expect(radio('Aus der Flasche eingeschenkt').checked).toBe(true)
    expect(feldwert('Gläser je Flasche')).toBe('16')
  })

  it('nennt in der Liste bei eingeschenkten Getränken die Gläser je Flasche hinter der Größe', async () => {
    const KORN: Artikelsatz = { ...GOLDKRONE, id: 'a-korn', bezeichnung: 'Korn', groesse: null }
    await baueMitListe([PILS, GOLDKRONE, KORN])

    // Die zweite Zeile ist das Pfand (Spez 3.79); hier ist keins eingetragen.
    expect(zeilenTexte('Goldkrone')[1]).toBe('4 cl · 16 Gläser je Flasche Pfand nicht eingetragen')
    // Ohne Groesse nur die Glaeser, nicht „keine Angabe · …“.
    expect(zeilenTexte('Korn')[1]).toBe('16 Gläser je Flasche Pfand nicht eingetragen')
    // Eine ganze Flasche bleibt, wie sie war.
    expect(zeilenTexte('Pils')[1]).toBe('0,5 l Pfand nicht eingetragen')
  })

  it('Enter überspringt die Auswahl und springt von „Größe“ in „Gläser je Flasche“ (Spezifikation 3.50)', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.click(radio('Aus der Flasche eingeschenkt'))

    const groesse = screen.getByLabelText('Größe')
    groesse.focus()
    expect(fireEvent.keyDown(groesse, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(screen.getByLabelText('Gläser je Flasche'))

    // Spez 3.82: sechs Textfelder, denn der Einkaufspreis je Glas ist kein
    // Feld mehr. Das letzte ist der Verkaufspreis, und nur er schickt ab.
    const felder = screen.getAllByRole('textbox')
    expect(felder.map((f) => f.getAttribute('enterkeyhint'))).toEqual([
      'next', 'next', 'next', 'next', 'next', 'go',
    ])
    const verkaufspreis = screen.getByLabelText('Verkaufspreis')
    expect(felder[5]).toBe(verkaufspreis)
    verkaufspreis.focus()
    expect(fireEvent.keyDown(verkaufspreis, { key: 'Enter' })).toBe(true)
    expect(document.activeElement).toBe(verkaufspreis)

    // Zurueck auf „Ganze Flasche“: wieder sieben, der Einkaufspreis je
    // Flasche zuletzt.
    fireEvent.click(radio('Ganze Flasche'))
    const zurueck = screen.getAllByRole('textbox')
    expect(zurueck.map((f) => f.getAttribute('enterkeyhint'))).toEqual([
      'next', 'next', 'next', 'next', 'next', 'next', 'go',
    ])
    expect(zurueck[6]).toBe(screen.getByLabelText('Einkaufspreis je Flasche'))
  })

  describe('der Einkaufspreis je Glas (Spezifikation 3.82)', () => {
    /** Ganze Flasche, Kasten 16, 62 Cent: die bis 3.82 angenommene Goldkrone in prod. */
    const GOLDKRONE_PROD: Artikelsatz = {
      ...GOLDKRONE,
      id: 'a-goldkrone-prod',
      bezeichnung: 'Goldkrone alt',
      gebindeGroesse: 16,
      glaeserJeFlasche: 1,
    }

    it('nennt bei einer anderen Zahl Gläser, wie beim Speichern neu gerechnet wird, ohne selbst zu rechnen', async () => {
      await baueMitListe(
        [GOLDKRONE],
        new Map(),
        new Map([['a-goldkrone', 62]]),
        new Map([['a-goldkrone', HERKUNFT_990]]),
      )
      await oeffneBearbeiten('Goldkrone 4 cl')

      fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '20' } })

      expect(glaspreisSatz()).toBe(
        `Beim Speichern neu gerechnet: ${formatCent(990)} je Flasche geteilt durch 20 Gläser.`,
      )
      // Kein Betrag: Die 62 gelten nach dem Speichern nicht mehr, und 49,5
      // rechnet die Datenbank, nicht der Browser.
      expect(glaspreisBetrag()).toBe('')

      // Ein unzulaessiges Feld traegt keine Zahl: wieder die gespeicherte.
      fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '' } })
      expect(glaspreisBetrag()).toBe(formatCent(62))

      fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '20' } })
      fireEvent.click(speichernKnopf())
      await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
      expect(gespeicherteWerte()?.glaeserJeFlasche).toBe(20)
      expect(gespeicherteWerte()?.einkaufspreisCent).toBeNull()
    })

    it('sagt „Bisheriger Preis“, wenn ein Preis gespeichert ist, aber kein Einkauf, aus dem er folgt', async () => {
      await baueMitListe([GOLDKRONE], new Map(), new Map([['a-goldkrone', 75]]))
      await oeffneBearbeiten('Goldkrone 4 cl')

      expect(glaspreisBetrag()).toBe(formatCent(75))
      expect(glaspreisSatz()).toBe(GLASPREIS_FRUEHER_SATZ)

      // Auch bei einer anderen Zahl: Ohne Flaschenpreis rechnet die
      // Datenbank nichts um, und der Preis bleibt bis zum naechsten Einkauf.
      fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '20' } })
      expect(glaspreisBetrag()).toBe(formatCent(75))
      expect(glaspreisSatz()).toBe(GLASPREIS_FRUEHER_SATZ)
    })

    it('sagt „noch keiner“, wenn ein eingeschenktes Getränk weder Preis noch Einkauf hat', async () => {
      await baueMitListe([GOLDKRONE])
      await oeffneBearbeiten('Goldkrone 4 cl')

      expect(glaspreisBetrag()).toBe('noch keiner')
      expect(glaspreisSatz()).toBe(GLASPREIS_KOMMT_SATZ)
    })

    it('lässt bei der Umstellung von Kasten 16 auf 16 Gläser ohne Einkauf keinen Preis stehen', async () => {
      // Bis 20261209100200 blieben hier die 62 („alter Kasten = neue
      // Glaeser“). Gestrichen am 09.12.2026: Ohne Einkauf mit eindeutigem
      // Flaschenpreis speichert artikel_speichern NULL, und die Anzeige sagt
      // das, gleich welche Zahl Glaeser im Feld steht.
      await baueMitListe([GOLDKRONE_PROD], new Map(), new Map([['a-goldkrone-prod', 62]]))
      await oeffneBearbeiten('Goldkrone alt 4 cl')

      fireEvent.click(radio('Aus der Flasche eingeschenkt'))
      expect(glaspreisBetrag()).toBe('noch keiner')
      expect(glaspreisSatz()).toBe(GLASPREIS_KOMMT_SATZ)

      for (const zahl of ['16', '20']) {
        fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: zahl } })
        expect(glaspreisBetrag()).toBe('noch keiner')
        expect(glaspreisSatz()).toBe(GLASPREIS_KOMMT_SATZ)
      }
      expect(screen.queryByText(/Bleibt stehen/)).toBeNull()

      fireEvent.click(speichernKnopf())
      await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
      expect(gespeicherteWerte()?.glaeserJeFlasche).toBe(20)
      expect(gespeicherteWerte()?.einkaufspreisCent).toBeNull()
    })

    it('nennt bei der Umstellung einer ganzen Flasche mit Flascheneinkauf die Neuberechnung', async () => {
      // Seit 20261209100200 ist auch ein Einkauf als ganze Flasche mit
      // Flaschen je Einheit 1 eine Quelle, und glaspreis_herkunft liefert
      // dafuer eine Zeile: eine Flasche zu 12,00, gekauft, als der Likoer noch
      // eine ganze Flasche war.
      const LIKOER: Artikelsatz = { ...GOLDKRONE_PROD, id: 'a-likoer', bezeichnung: 'Likör', gebindeGroesse: 1 }
      const HERKUNFT_1200: Glaspreisherkunft = { flaschenpreisCent: 1200, lieferdatum: '2026-11-29' }
      await baueMitListe(
        [LIKOER],
        new Map(),
        new Map([['a-likoer', 1200]]),
        new Map([['a-likoer', HERKUNFT_1200]]),
      )
      await oeffneBearbeiten('Likör 4 cl')
      expect(feldwert('Einkaufspreis je Flasche')).toBe('12,00')

      fireEvent.click(radio('Aus der Flasche eingeschenkt'))
      // Noch keine Zahl Glaeser: Wie geteilt wird, steht noch nicht fest.
      expect(glaspreisBetrag()).toBe('noch keiner')
      expect(glaspreisSatz()).toBe(GLASPREIS_KOMMT_SATZ)

      fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })
      expect(glaspreisSatz()).toBe(
        `Beim Speichern neu gerechnet: ${formatCent(1200)} je Flasche geteilt durch 16 Gläser.`,
      )
      // Kein Betrag: 75 rechnet die Datenbank, nicht der Browser.
      expect(glaspreisBetrag()).toBe('')

      fireEvent.click(speichernKnopf())
      await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
      expect(gespeicherteWerte()?.glaeserJeFlasche).toBe(16)
      expect(gespeicherteWerte()?.einkaufspreisCent).toBeNull()
    })

    it('sagt „noch keiner“ bei der Umstellung einer Flasche, deren Preis ein Flaschenpreis war', async () => {
      // Ohne Einkauf: Die gespeicherte Zahl war der Preis einer Flasche.
      const LIKOER: Artikelsatz = { ...GOLDKRONE_PROD, id: 'a-likoer', bezeichnung: 'Likör', gebindeGroesse: 1 }
      await baueMitListe([LIKOER], new Map(), new Map([['a-likoer', 990]]))
      await oeffneBearbeiten('Likör 4 cl')

      fireEvent.click(radio('Aus der Flasche eingeschenkt'))
      fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })

      expect(glaspreisBetrag()).toBe('noch keiner')
      expect(glaspreisSatz()).toBe(GLASPREIS_KOMMT_SATZ)
    })

    it('nennt bei einer ganzen Flasche mit einer Herkunft, die nicht ihr Flaschenpreis ist, nach dem Umstellen die Neuberechnung', async () => {
      // Die Herkunft (9,90 vom 04.12.) weicht vom gespeicherten Flaschenpreis
      // 12,00 ab, etwa weil der von Hand geaendert wurde. Nach dem Umstellen
      // rechnet artikel_speichern aus der Herkunft, nicht aus 12,00.
      const LIKOER: Artikelsatz = { ...GOLDKRONE_PROD, id: 'a-likoer', bezeichnung: 'Likör', gebindeGroesse: 1 }
      await baueMitListe(
        [LIKOER],
        new Map(),
        new Map([['a-likoer', 1200]]),
        new Map([['a-likoer', HERKUNFT_990]]),
      )
      await oeffneBearbeiten('Likör 4 cl')
      // Bei einer ganzen Flasche traegt das Feld den gespeicherten Flaschenpreis.
      expect(feldwert('Einkaufspreis je Flasche')).toBe('12,00')

      fireEvent.click(radio('Aus der Flasche eingeschenkt'))
      fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '20' } })

      expect(glaspreisSatz()).toBe(
        `Beim Speichern neu gerechnet: ${formatCent(990)} je Flasche geteilt durch 20 Gläser.`,
      )
      expect(glaspreisBetrag()).toBe('')

      fireEvent.click(speichernKnopf())
      await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
      expect(gespeicherteWerte()?.glaeserJeFlasche).toBe(20)
      expect(gespeicherteWerte()?.einkaufspreisCent).toBeNull()
    })

    it('belegt beim Zurück auf „Ganze Flasche“ den Einkaufspreis je Flasche mit dem Flaschenpreis, nie mit dem Preis je Glas', async () => {
      await baueMitListe(
        [GOLDKRONE],
        new Map(),
        new Map([['a-goldkrone', 62]]),
        new Map([['a-goldkrone', HERKUNFT_990]]),
      )
      await oeffneBearbeiten('Goldkrone 4 cl')

      fireEvent.click(radio('Ganze Flasche'))

      expect(feldwert('Einkaufspreis je Flasche')).toBe('9,90')
      fireEvent.click(speichernKnopf())
      await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
      // Bei einer ganzen Flasche geht der Feldwert hinaus, wie bisher.
      expect(gespeicherteWerte()?.einkaufspreisCent).toBe(990)
      expect(gespeicherteWerte()?.glaeserJeFlasche).toBe(1)
    })

    it('lässt den Einkaufspreis je Flasche leer, wenn es keinen Einkauf mit Flaschenpreis gibt', async () => {
      await baueMitListe([GOLDKRONE], new Map(), new Map([['a-goldkrone', 62]]))
      await oeffneBearbeiten('Goldkrone 4 cl')

      fireEvent.click(radio('Ganze Flasche'))

      expect(feldwert('Einkaufspreis je Flasche')).toBe('')
    })

    it('schickt bei einem Bier, das auf eingeschenkt umgestellt wird, seinen Flaschenpreis nicht mit', async () => {
      await baueMitListe([PILS], new Map(), new Map([['a-pils', 80]]))
      await oeffneBearbeiten('Pils 0,5 l')
      expect(feldwert('Einkaufspreis je Flasche')).toBe('0,80')

      fireEvent.click(radio('Aus der Flasche eingeschenkt'))
      fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })
      fireEvent.click(speichernKnopf())

      await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
      expect(gespeicherteWerte()?.einkaufspreisCent).toBeNull()
      expect(gespeicherteWerte()?.glaeserJeFlasche).toBe(16)
    })
  })
})

/**
 * Spez 3.79: Am Getraenk steht, welches Pfand es traegt, je Flasche (0, 8, 15
 * oder 25 Cent) und je Kasten oder Karton (0 oder 150 Cent). Beide gewaehlt
 * oder keins: null heisst "nicht eingetragen" und bei artikel_speichern
 * "nicht anfassen", 0 heisst "kein Pfand". Die beiden duerfen nie ineinander
 * uebergehen, deshalb stehen hier Faelle mit 0 neben Faellen mit null.
 *
 * Die Optionsnamen kommen ueber formatCent, nie als Literal (U+00A0, U+202F).
 * Jede Suche nach einem Radio geht ueber within(Gruppe): „Kein Pfand“ steht in
 * beiden Gruppen.
 */
describe('Artikel — Pfand am Getränk (Spezifikation 3.79)', () => {
  const FLASCHE = 'Pfand je Flasche'
  const KASTEN = 'Pfand je Kasten oder Karton'
  const NICHT_EINGETRAGEN = 'Noch nicht eingetragen.'
  const KARTON_SATZ = 'Ein Karton oder eine Steige hat kein Pfand.'
  const HALB_SATZ =
    'Bitte bei „Pfand je Flasche“ und bei „Pfand je Kasten oder Karton“ je eine Angabe wählen.'

  type Gruppe = typeof FLASCHE | typeof KASTEN

  function gruppe(name: Gruppe): HTMLElement {
    return screen.getByRole('group', { name })
  }

  function pfandRadio(name: Gruppe, option: string): HTMLInputElement {
    return within(gruppe(name)).getByRole('radio', { name: option }) as HTMLInputElement
  }

  /** Die Optionen einer Gruppe in ihrer Reihenfolge, mit dem Haken. */
  function optionen(name: Gruppe): [string, boolean][] {
    return within(gruppe(name))
      .getAllByRole('radio')
      .map((r) => [r.closest('label')?.textContent ?? '', (r as HTMLInputElement).checked])
  }

  function verkauftAls(name: 'Ganze Flasche' | 'Aus der Flasche eingeschenkt'): HTMLInputElement {
    return within(screen.getByRole('group', { name: 'Verkauft als' })).getByRole('radio', {
      name,
    }) as HTMLInputElement
  }

  function speichernKnopf(): HTMLButtonElement {
    return screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement
  }

  /** Was beim ersten Aufruf an speichereArtikel als Pfand hinausging. */
  function gespeichertesPfand() {
    const werte = gespeicherteWerte()
    return [werte?.pfandFlascheCent, werte?.pfandKastenCent]
  }

  it('bietet beim Anlegen beide Gruppen ohne Vorauswahl an und sagt, dass noch nichts eingetragen ist', async () => {
    baue()
    await oeffneAnlegen()

    expect(optionen(FLASCHE)).toEqual([
      ['Kein Pfand', false],
      [formatCent(8), false],
      [formatCent(15), false],
      [formatCent(25), false],
    ])
    expect(optionen(KASTEN)).toEqual([
      ['Kein Pfand', false],
      [formatCent(150), false],
    ])
    // Ein Satz, an beiden Gruppen angebunden; an der Kastengruppe dazu die
    // Erklaerung zu Karton und Steige.
    expect(screen.getAllByText(NICHT_EINGETRAGEN)).toHaveLength(1)
    expect(beschreibung(gruppe(FLASCHE))).toBe(NICHT_EINGETRAGEN)
    expect(beschreibung(gruppe(KASTEN))).toBe(`${NICHT_EINGETRAGEN} ${KARTON_SATZ}`)
    // Ein Hinweis, kein Fehler: kein alert, „Speichern“ frei, sobald eine
    // Bezeichnung dasteht (ohne sie ist der Knopf ohnehin gesperrt).
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    expect(speichernKnopf().disabled).toBe(false)
    // „Nicht eingetragen“ ist keine waehlbare Option: Zurueck dorthin fuehrt
    // kein Weg, denn null hiesse beim Speichern "nicht anfassen".
    expect(screen.queryByRole('radio', { name: /eingetragen/ })).toBeNull()
  })

  it('nimmt den Satz „Noch nicht eingetragen.“ bei der ersten Wahl weg, in jeder der beiden Gruppen', async () => {
    baue()
    await oeffneAnlegen()

    fireEvent.click(pfandRadio(KASTEN, formatCent(150)))
    expect(screen.queryByText(NICHT_EINGETRAGEN)).toBeNull()
    expect(beschreibung(gruppe(FLASCHE))).toBe('')
    expect(beschreibung(gruppe(KASTEN))).toBe(KARTON_SATZ)
  })

  it('haelt die beiden Gruppen auseinander: „Kein Pfand“ in der einen hebt die andere nicht auf', async () => {
    // Ein gemeinsames name-Attribut machte aus beiden EINE Gruppe, und die
    // zweite Wahl loeschte die erste.
    baue()
    await oeffneAnlegen()

    fireEvent.click(pfandRadio(FLASCHE, 'Kein Pfand'))
    fireEvent.click(pfandRadio(KASTEN, 'Kein Pfand'))

    expect(pfandRadio(FLASCHE, 'Kein Pfand').checked).toBe(true)
    expect(pfandRadio(KASTEN, 'Kein Pfand').checked).toBe(true)
  })

  it('speichert ein Bier mit 0,08 je Flasche und 1,50 je Kasten oder Karton', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })

    fireEvent.click(pfandRadio(FLASCHE, formatCent(8)))
    fireEvent.click(pfandRadio(KASTEN, formatCent(150)))
    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([8, 150])
  })

  it('speichert „Kein Pfand“ in beiden Gruppen als 0 und 0, nicht als null', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Sekt' } })

    fireEvent.click(pfandRadio(FLASCHE, 'Kein Pfand'))
    fireEvent.click(pfandRadio(KASTEN, 'Kein Pfand'))
    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([0, 0])
  })

  it('sperrt das Speichern mit einem Satz, solange nur das Flaschenpfand gewählt ist, auch bei „Kein Pfand“', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Sekt' } })

    // 0 ist eine Wahl: Auch „Kein Pfand“ allein ist eine halbe.
    fireEvent.click(pfandRadio(FLASCHE, 'Kein Pfand'))
    fireEvent.click(speichernKnopf())

    expect((await screen.findByRole('alert')).textContent).toBe(HALB_SATZ)
    expect(speichereArtikel).not.toHaveBeenCalled()
    expect(speichernKnopf().disabled).toBe(true)
    // Der Satz haengt an beiden Gruppen, vor allem anderen.
    expect(beschreibung(gruppe(FLASCHE))).toBe(HALB_SATZ)
    expect(beschreibung(gruppe(KASTEN))).toBe(`${HALB_SATZ} ${KARTON_SATZ}`)

    // Die fehlende Angabe nimmt den Satz weg und gibt „Speichern“ frei.
    fireEvent.click(pfandRadio(KASTEN, 'Kein Pfand'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(speichernKnopf().disabled).toBe(false)

    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([0, 0])
  })

  it('sperrt auch, wenn nur das Pfand je Kasten oder Karton gewählt ist', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })

    fireEvent.click(pfandRadio(KASTEN, formatCent(150)))
    fireEvent.click(speichernKnopf())

    expect((await screen.findByRole('alert')).textContent).toBe(HALB_SATZ)
    expect(speichereArtikel).not.toHaveBeenCalled()

    fireEvent.click(pfandRadio(FLASCHE, formatCent(8)))
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([8, 150])
  })

  it('belegt beim Bearbeiten das gespeicherte Pfand vor und schickt es unverändert zurück', async () => {
    await baueMitListe([{ ...PILS, pfandFlascheCent: 8, pfandKastenCent: 150 }])
    await oeffneBearbeiten('Pils 0,5 l')

    expect(optionen(FLASCHE)).toEqual([
      ['Kein Pfand', false],
      [formatCent(8), true],
      [formatCent(15), false],
      [formatCent(25), false],
    ])
    expect(optionen(KASTEN)).toEqual([
      ['Kein Pfand', false],
      [formatCent(150), true],
    ])
    expect(screen.queryByText(NICHT_EINGETRAGEN)).toBeNull()

    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([8, 150])
  })

  it('schickt beim Bearbeiten die geänderte Wahl', async () => {
    await baueMitListe([{ ...PILS, pfandFlascheCent: 8, pfandKastenCent: 150 }])
    await oeffneBearbeiten('Pils 0,5 l')

    fireEvent.click(pfandRadio(FLASCHE, formatCent(25)))
    fireEvent.click(pfandRadio(KASTEN, 'Kein Pfand'))
    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([25, 0])
  })

  it('belegt „Kein Pfand“ (0 und 0) beim Bearbeiten als Wahl vor und nicht als „nicht eingetragen“', async () => {
    await baueMitListe([{ ...PILS, pfandFlascheCent: 0, pfandKastenCent: 0 }])
    await oeffneBearbeiten('Pils 0,5 l')

    expect(pfandRadio(FLASCHE, 'Kein Pfand').checked).toBe(true)
    expect(pfandRadio(KASTEN, 'Kein Pfand').checked).toBe(true)
    expect(screen.queryByText(NICHT_EINGETRAGEN)).toBeNull()

    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([0, 0])
  })

  it('lässt ein Getränk ohne eingetragenes Pfand beim Bearbeiten ohne Vorauswahl und schickt null und null', async () => {
    await baueMitListe([PILS])
    await oeffneBearbeiten('Pils 0,5 l')

    expect(optionen(FLASCHE).every(([, angehakt]) => !angehakt)).toBe(true)
    expect(optionen(KASTEN).every(([, angehakt]) => !angehakt)).toBe(true)
    expect(screen.getByText(NICHT_EINGETRAGEN)).toBeDefined()

    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([null, null])
  })

  it('zeigt bei einem eingeschenkten Getränk nur das Flaschenpfand und speichert den Kasten als 0', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Goldkrone' } })
    fireEvent.click(verkauftAls('Aus der Flasche eingeschenkt'))
    fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })

    // Wie „Flaschen je Kasten oder Karton“ entfaellt die Kastengruppe.
    expect(screen.queryByRole('group', { name: KASTEN })).toBeNull()
    expect(screen.queryByText(KARTON_SATZ)).toBeNull()
    expect(beschreibung(gruppe(FLASCHE))).toBe(NICHT_EINGETRAGEN)

    fireEvent.click(pfandRadio(FLASCHE, formatCent(15)))
    expect(screen.queryByText(NICHT_EINGETRAGEN)).toBeNull()
    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    // Das Pfand gilt je Flasche, nie je Glas: 15, nicht 15 mal 16.
    expect(gespeichertesPfand()).toEqual([15, 0])
  })

  it('speichert ein eingeschenktes Getränk mit „Kein Pfand“ als 0 und 0', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Goldkrone' } })
    fireEvent.click(verkauftAls('Aus der Flasche eingeschenkt'))
    fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })

    fireEvent.click(pfandRadio(FLASCHE, 'Kein Pfand'))
    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([0, 0])
  })

  it('schickt bei einem eingeschenkten Getränk ohne Flaschenpfand null und null, auch wenn vorher ein Kastenpfand gewählt war', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Goldkrone' } })

    fireEvent.click(pfandRadio(KASTEN, formatCent(150)))
    fireEvent.click(verkauftAls('Aus der Flasche eingeschenkt'))
    fireEvent.change(screen.getByLabelText('Gläser je Flasche'), { target: { value: '16' } })

    // Die versteckte Kastenwahl zaehlt nicht: Fuer das, was hinausgeht, ist
    // noch nichts eingetragen, und genau das sagt der Satz.
    expect(beschreibung(gruppe(FLASCHE))).toBe(NICHT_EINGETRAGEN)
    fireEvent.click(speichernKnopf())

    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([null, null])
  })

  it('räumt den Satz zur halben Wahl beim Umschalten auf eingeschenkt weg und findet die Kastenwahl beim Zurück wieder', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Goldkrone' } })

    fireEvent.click(pfandRadio(KASTEN, formatCent(150)))
    fireEvent.click(speichernKnopf())
    expect((await screen.findByRole('alert')).textContent).toBe(HALB_SATZ)
    expect(speichernKnopf().disabled).toBe(true)

    // Ohne die Kastengruppe gibt es keine halbe Wahl; bliebe der Satz,
    // waere „Speichern“ ohne sichtbaren Grund gesperrt.
    fireEvent.click(verkauftAls('Aus der Flasche eingeschenkt'))
    expect(screen.queryByText(HALB_SATZ)).toBeNull()
    expect(speichernKnopf().disabled).toBe(false)

    // Wer sich verklickt, findet beim Zurueck seine Wahl wieder.
    fireEvent.click(verkauftAls('Ganze Flasche'))
    expect(pfandRadio(KASTEN, formatCent(150)).checked).toBe(true)
    expect(screen.queryByText(HALB_SATZ)).toBeNull()
  })

  it('nimmt den Satz zur halben Wahl nicht ins nächste Formular mit', async () => {
    baue()
    await oeffneAnlegen()
    fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
    fireEvent.click(pfandRadio(FLASCHE, formatCent(8)))
    fireEvent.click(speichernKnopf())
    expect((await screen.findByRole('alert')).textContent).toBe(HALB_SATZ)

    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await oeffneAnlegen()

    expect(screen.queryByText(HALB_SATZ)).toBeNull()
    expect(optionen(FLASCHE).every(([, angehakt]) => !angehakt)).toBe(true)
    expect(screen.getByText(NICHT_EINGETRAGEN)).toBeDefined()
  })

  it('belegt bei einem eingeschenkten Getränk das gespeicherte Flaschenpfand vor', async () => {
    const GOLDKRONE: Artikelsatz = {
      ...PILS,
      id: 'a-goldkrone',
      bezeichnung: 'Goldkrone',
      groesse: '4 cl',
      gebindeGroesse: 1,
      glaeserJeFlasche: 16,
      pfandFlascheCent: 15,
      pfandKastenCent: 0,
    }
    await baueMitListe([GOLDKRONE])
    await oeffneBearbeiten('Goldkrone 4 cl')

    expect(pfandRadio(FLASCHE, formatCent(15)).checked).toBe(true)
    expect(screen.queryByRole('group', { name: KASTEN })).toBeNull()

    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([15, 0])
  })

  /**
   * Ein gespeichertes eingeschenktes Getraenk mit Flaschenpfand. Die 0 beim
   * Kasten hat niemand gewaehlt: lesePfand schickt sie bei eingeschenkt mit
   * jedem Flaschenpfand mit.
   */
  const GOLDKRONE_MIT_PFAND: Artikelsatz = {
    ...PILS,
    id: 'a-goldkrone',
    bezeichnung: 'Goldkrone',
    groesse: '4 cl',
    gebindeGroesse: 1,
    glaeserJeFlasche: 16,
    pfandFlascheCent: 15,
    pfandKastenCent: 0,
  }

  it('wählt beim Umstellen eines gespeicherten eingeschenkten Getränks auf „Ganze Flasche“ beim Kasten nichts vor und verlangt eine Wahl', async () => {
    await baueMitListe([GOLDKRONE_MIT_PFAND])
    await oeffneBearbeiten('Goldkrone 4 cl')

    fireEvent.click(verkauftAls('Ganze Flasche'))

    // Vorgewaehlt ginge die stille 0 ohne Hinsehen als „Kein Pfand“ durch,
    // und das Getraenk hat jetzt einen Kasten.
    expect(optionen(KASTEN)).toEqual([
      ['Kein Pfand', false],
      [formatCent(150), false],
    ])
    expect(pfandRadio(FLASCHE, formatCent(15)).checked).toBe(true)
    // ENTSCHIEDEN: „Noch nicht eingetragen.“ steht hier NICHT. Das
    // Flaschenpfand ist eingetragen, und der Satz sagte, es fehle alles. Was
    // fehlt, sagt beim Speichern der Satz zur halben Wahl, wie bei jeder
    // halben Wahl erst dann und nicht vorher.
    expect(screen.queryByText(NICHT_EINGETRAGEN)).toBeNull()
    expect(beschreibung(gruppe(KASTEN))).toBe(KARTON_SATZ)
    expect(screen.queryByRole('alert')).toBeNull()

    fireEvent.click(speichernKnopf())
    expect((await screen.findByRole('alert')).textContent).toBe(HALB_SATZ)
    expect(speichereArtikel).not.toHaveBeenCalled()

    fireEvent.click(pfandRadio(KASTEN, formatCent(150)))
    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(gespeichertesPfand()).toEqual([15, 150])
  })

  it('behält beim Bearbeiten eines eingeschenkten Getränks die eigene Kastenwahl über den Rückweg, auch „Kein Pfand“', async () => {
    await baueMitListe([GOLDKRONE_MIT_PFAND])
    await oeffneBearbeiten('Goldkrone 4 cl')

    fireEvent.click(verkauftAls('Ganze Flasche'))
    fireEvent.click(pfandRadio(KASTEN, 'Kein Pfand'))
    // Verklickt, hin und zurueck. Die gewaehlte 0 gleicht der gespeicherten
    // und ist trotzdem eine Wahl: Sie bleibt, und ohne Satz geht sie hinaus.
    fireEvent.click(verkauftAls('Aus der Flasche eingeschenkt'))
    fireEvent.click(verkauftAls('Ganze Flasche'))
    expect(pfandRadio(KASTEN, 'Kein Pfand').checked).toBe(true)

    fireEvent.click(speichernKnopf())
    await waitFor(() => expect(speichereArtikel).toHaveBeenCalled())
    expect(screen.queryByText(HALB_SATZ)).toBeNull()
    expect(gespeichertesPfand()).toEqual([15, 0])
  })

  describe('in der Liste', () => {
    const GETRAENKE: Artikelsatz[] = [
      { ...PILS, id: 'a-1', bezeichnung: 'Pils', pfandFlascheCent: 8, pfandKastenCent: 150 },
      { ...PILS, id: 'a-2', bezeichnung: 'Sekt', groesse: '0,75 l', pfandFlascheCent: 25, pfandKastenCent: 0 },
      { ...PILS, id: 'a-3', bezeichnung: 'Saft', pfandFlascheCent: 0, pfandKastenCent: 150 },
      { ...PILS, id: 'a-4', bezeichnung: 'Korn', groesse: null, pfandFlascheCent: 0, pfandKastenCent: 0 },
      { ...PILS, id: 'a-5', bezeichnung: 'Cola', pfandFlascheCent: null, pfandKastenCent: null },
    ]

    it.each([
      ['Pils', `0,5 l Pfand ${formatCent(8)} je Flasche, ${formatCent(150)} je Kasten oder Karton`],
      ['Sekt', `0,75 l Pfand ${formatCent(25)} je Flasche`],
      ['Saft', `0,5 l Pfand ${formatCent(150)} je Kasten oder Karton`],
      ['Korn', 'keine Angabe kein Pfand'],
      ['Cola', '0,5 l Pfand nicht eingetragen'],
    ])('nennt bei „%s“ das Pfand als zweite Zeile unter der Größe', async (name, erwartet) => {
      await baueMitListe(GETRAENKE)

      expect(zeilenTexte(name)[1]).toBe(erwartet)
    })

    it('fasst Größe und Pfand in EIN Element, damit die Kartenform sie nicht auseinanderzieht', async () => {
      // Unter 48rem ist die Zelle `display: flex; justify-content:
      // space-between` (index.css): Zwei Kinder stuenden an den beiden
      // Raendern. Gemessen wird die Struktur, weil jsdom kein Layout rechnet.
      await baueMitListe(GETRAENKE)

      for (const name of ['Pils', 'Sekt', 'Saft', 'Korn', 'Cola']) {
        const zeile = screen.getByRole('cell', { name }).closest('tr')
        const zelle = zeile?.querySelectorAll('td')[1]
        expect(zelle?.getAttribute('data-label')).toBe('Größe')
        expect(zelle?.childNodes).toHaveLength(1)
        expect(zelle?.firstElementChild?.children).toHaveLength(2)
      }
    })

    it('trennt die Pfandzeile in der Tabelle nach Silben und zeigt sie am Telefon erst nach dem Aufklappen', async () => {
      // BEIDES TRAGEND UND IN JSDOM UNSICHTBAR, wie `kartenliste` oben.
      // Ohne `md:hyphens-auto` verbreitert „eingetragen“ (79 px in text-sm)
      // die Spalte „Größe“: gemessen am 08.12.2026 bei 768 px 758,4 statt
      // 737,9 px Mindestbreite, also Ueberlauf bei 736 px Inhalt.
      await baueMitListe(GETRAENKE)

      const zelle = screen.getByRole('cell', { name: 'Cola' }).closest('tr')?.querySelectorAll('td')[1]
      const huelle = zelle?.firstElementChild
      expect(huelle?.children[1]?.classList.contains('md:hyphens-auto')).toBe(true)
      expect(huelle?.children[1]?.classList.contains('nur-offen')).toBe(true)
    })

    it('zeigt am Telefon je Zeile Name, Größe und Preis und klappt den Rest auf (Spez 3.99)', async () => {
      await baueMitListe(GETRAENKE)
      pruefeZeilenschalter(GETRAENKE.length)
      expect(telefonrollen(screen.getByRole('cell', { name: 'Cola' }).closest('tr'))).toEqual([
        'Bezeichnung', 'Größe unter', 'Gruppe mehr', 'Normaler Preis wert', 'Einkaufspreis mehr',
        'Nachbestellen ab (Stück) mehr', 'Aktiv mehr', 'Aktionen',
      ])
    })

    it('zeigt „Aktiv: Nein“ am Telefon auch zugeklappt (Spez 3.99)', async () => {
      await baueMitListe([RIESLING])
      expect(telefonrollen(screen.getByRole('cell', { name: 'Riesling' }).closest('tr'))).toContain('Aktiv unter benannt')
    })

    it('stellt die Auswahlpunkte am Telefon in Schaltflächen und Größe neben Gruppe (Spez 3.99)', async () => {
      baue()
      await oeffneAnlegen()
      const punkte = screen.getAllByRole('radio')
      // Verkauft als 2, Pfand je Flasche und je Kasten mit allen Betraegen.
      expect(punkte.length).toBeGreaterThan(6)
      for (const punkt of punkte) {
        const flaeche = punkt.closest('label')!
        expect(flaeche.classList.contains('max-md:border')).toBe(true)
        expect(flaeche.parentElement!.classList.contains('max-md:flex-row')).toBe(true)
      }
      const paar = screen.getByLabelText('Größe').closest('label')!.parentElement!
      expect(paar.classList.contains('max-md:flex-row')).toBe(true)
      expect(paar.contains(screen.getByRole('combobox', { name: 'Gruppe' }))).toBe(true)
    })
  })
})
