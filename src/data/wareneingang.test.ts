import type { BuchenAuftrag } from './wareneingang'
import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { bucheWareneingang, ladeBestellvorschlag, ladeEinkaufBeleg, ladeLieferungen } from './wareneingang'
import { AppError } from '../lib/errors'

// Die Spaltenliste als Kopie, damit ein select('*') im Modul sofort auffaellt.
const LIEFERUNG_SPALTEN =
  'id,lieferant_id,lieferdatum,summe_cent,lieferant(name),wareneingang_position(id)'

// Die Kette UNTER Artikelfilter, ebenfalls als Kopie und BEWUSST ausgeschrieben
// statt per .replace() aus der Zeile darueber abgeleitet: Eine Ableitung wuerde
// den Umbau des Moduls nachbauen und mit ihm gemeinsam brechen.
const LIEFERUNG_SPALTEN_GEFILTERT =
  'id,lieferant_id,lieferdatum,summe_cent,lieferant(name),' +
  'wareneingang_position!inner(id,artikel_id)'

// Die zehn Spalten der Sicht als Kopie. einkaufspreis_cent steht bewusst nicht
// darin — die Rolle benutzer darf die Spalte nicht lesen.
const VORSCHLAG_SPALTEN =
  'artikel_id,bezeichnung,groesse,bestand,mindestbestand,zielbestand,' +
  'gebinde_groesse,stammdaten_gepflegt,bestellmenge_gebinde,glaeser_je_flasche'

interface Protokoll {
  tabelle?: string
  selectSpalten?: string
  eqAufrufe: [string, unknown][]
  gteAufrufe: [string, unknown][]
  lteAufrufe: [string, unknown][]
  // Die Ordnung wird MITGESCHRIEBEN. Der Zweitschluessel ist genau die Sorte
  // Zeile, die beim naechsten Umbau kommentarlos wegfaellt.
  orderAufrufe: [string, unknown][]
  rpcName?: string
  rpcArgs?: Record<string, unknown>
}

// as unknown as Kassenclient ist die einzige Zusicherung: ein strukturell
// passender Ersatztyp triebe TypeScript in TS2589.
function fakeClient(antwort: { data: unknown; error: unknown; status?: number }) {
  const protokoll: Protokoll = {
    eqAufrufe: [], gteAufrufe: [], lteAufrufe: [], orderAufrufe: [],
  }
  const kette = {
    select(spalten: string) { protokoll.selectSpalten = spalten; return kette },
    eq(spalte: string, wert: unknown) { protokoll.eqAufrufe.push([spalte, wert]); return kette },
    gte(spalte: string, wert: unknown) { protokoll.gteAufrufe.push([spalte, wert]); return kette },
    lte(spalte: string, wert: unknown) { protokoll.lteAufrufe.push([spalte, wert]); return kette },
    order(spalte: string, opts: unknown) { protokoll.orderAufrufe.push([spalte, opts]); return kette },
    then(aufloesen: (a: unknown) => void) { aufloesen(antwort) },
  }
  const client = {
    from(tabelle: string) { protokoll.tabelle = tabelle; return kette },
    rpc(name: string, args: Record<string, unknown>) {
      protokoll.rpcName = name
      protokoll.rpcArgs = args
      return { then(aufloesen: (a: unknown) => void) { aufloesen(antwort) } }
    },
  }
  return { client: client as unknown as Kassenclient, protokoll }
}

describe('bucheWareneingang', () => {
  const auftrag: BuchenAuftrag = {
    wareneingangId: 'w1',
    leergutCent: null,
    lieferantId: 'l1',
    lieferdatum: '2026-09-10',
    // Bewusst 'tresor': Ein in der Datenschicht fest verdrahtetes 'kasse'
    // fiele sonst nicht auf; die Wahl trifft die Seite (Pflichtgruppe
    // „Bezahlt aus“, Spez 3.79).
    bezahltAus: 'tresor',
    positionen: [
      { artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1000, gebindeGroesse: null, pfandCent: null, artikelnummern: [] },
    ],
  }

  it('ruft die RPC mit snake_case — auch INNERHALB des Positions-Arrays', async () => {
    const { client, protokoll } = fakeClient({
      data: { wareneingang_id: 'w1', bereits_gebucht: false, summe_cent: 2000, positionen: 1 },
      error: null,
    })
    await bucheWareneingang(client, auftrag)
    expect(protokoll.rpcName).toBe('wareneingang_buchen')
    expect(protokoll.rpcArgs).toEqual({
      p_wareneingang_id: 'w1',
      p_lieferant_id: 'l1',
      p_lieferdatum: '2026-09-10',
      p_positionen: [{ artikel_id: 'a1', anzahl_gebinde: 2, preis_je_gebinde_cent: 1000 }],
      p_leergut_cent: null,
      p_bezahlt_aus: 'tresor',
    })
    // Kein JSON-null: die Datenbank lehnt es mit SK042 ab, der Schluessel muss fehlen.
    const erste = (protokoll.rpcArgs!.p_positionen as object[])[0]!
    expect('gebinde_groesse' in erste).toBe(false)
  })

  it('schickt die Packungsgroesse als Zahl, wenn sie gesetzt ist', async () => {
    const { client, protokoll } = fakeClient({
      data: { wareneingang_id: 'w1', bereits_gebucht: false, summe_cent: 2000, positionen: 2 },
      error: null,
    })
    await bucheWareneingang(client, {
      ...auftrag,
      positionen: [
        { artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1000, gebindeGroesse: 6, pfandCent: null, artikelnummern: [] },
        { artikelId: 'a2', anzahlGebinde: 1, preisJeGebindeCent: 50, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
      ],
    })
    expect(protokoll.rpcArgs?.p_positionen).toEqual([
      { artikel_id: 'a1', anzahl_gebinde: 2, preis_je_gebinde_cent: 1000, gebinde_groesse: 6 },
      { artikel_id: 'a2', anzahl_gebinde: 1, preis_je_gebinde_cent: 50, gebinde_groesse: 1 },
    ])
  })

  it('schickt Pfand, Nummern und Leergut nur, wenn sie eingetragen sind (Spez 3.31)', async () => {
    const { client, protokoll } = fakeClient({
      data: { wareneingang_id: 'w1', bereits_gebucht: false, summe_cent: 2050, positionen: 2 },
      error: null,
    })
    await bucheWareneingang(client, {
      ...auftrag,
      leergutCent: 330,
      positionen: [
        { artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1000, gebindeGroesse: null, pfandCent: 660, artikelnummern: ['24224'] },
        { artikelId: 'a2', anzahlGebinde: 1, preisJeGebindeCent: 50, gebindeGroesse: null, pfandCent: 0, artikelnummern: [] },
      ],
    })
    expect(protokoll.rpcArgs?.p_leergut_cent).toBe(330)
    expect(protokoll.rpcArgs?.p_positionen).toEqual([
      { artikel_id: 'a1', anzahl_gebinde: 2, preis_je_gebinde_cent: 1000, pfand_cent: 660, artikelnummern: ['24224'] },
      { artikel_id: 'a2', anzahl_gebinde: 1, preis_je_gebinde_cent: 50, pfand_cent: 0 },
    ])
  })

  it('faltet die Antwort nach camelCase', async () => {
    const { client } = fakeClient({
      data: { wareneingang_id: 'w1', bereits_gebucht: true, summe_cent: 2000, positionen: 3 },
      error: null,
    })
    await expect(bucheWareneingang(client, auftrag)).resolves.toEqual({
      wareneingangId: 'w1', bereitsGebucht: true, summeCent: 2000, positionen: 3,
    })
  })

  it('macht aus einem leeren Lieferdatum null — sonst kaeme ein englisches 22007', async () => {
    const { client, protokoll } = fakeClient({
      data: { wareneingang_id: 'w1', bereits_gebucht: false, summe_cent: 0, positionen: 1 },
      error: null,
    })
    await bucheWareneingang(client, { ...auftrag, lieferdatum: '' })
    expect(protokoll.rpcArgs?.p_lieferdatum).toBeNull()
  })

  it('reicht den deutschen Satz der Datenbank unveraendert durch', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: 'SK044', message: 'Das Geschäft ist unbekannt oder nicht mehr aktiv. Bitte ein anderes wählen.' },
      status: 400,
    })
    await expect(bucheWareneingang(client, auftrag)).rejects.toThrow(
      'Das Geschäft ist unbekannt oder nicht mehr aktiv. Bitte ein anderes wählen.')
  })

  it('schickt „Bezahlt aus“ unveraendert als p_bezahlt_aus, auch die Kasse (Spez 3.79)', async () => {
    const { client, protokoll } = fakeClient({
      data: { wareneingang_id: 'w1', bereits_gebucht: false, summe_cent: 2000, positionen: 1 },
      error: null,
    })
    await bucheWareneingang(client, { ...auftrag, bezahltAus: 'kasse' })
    expect(protokoll.rpcArgs?.p_bezahlt_aus).toBe('kasse')
  })

  it('reicht SK159 mit dem Satz der Datenbank unveraendert durch (Spez 3.79)', async () => {
    // Eine Seite mit altem App-Stand schickt kein p_bezahlt_aus; die Datenbank
    // antwortet dann mit SK159. Der Satz geht ohne Uebersetzung an den Tresen.
    const satz = 'Bitte wählen, ob der Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. '
      + 'Fehlt die Auswahl, bitte die Seite neu laden.'
    const { client } = fakeClient({ data: null, error: { code: 'SK159', message: satz }, status: 400 })
    const fehler = await bucheWareneingang(client, auftrag).catch((f: unknown) => f)
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(satz)
    expect((fehler as AppError).code).toBe('SK159')
  })
})

describe('ladeLieferungen', () => {
  it('fragt die ausgeschriebene Spaltenliste ab, nie select(*)', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, {})
    expect(protokoll.tabelle).toBe('wareneingang')
    expect(protokoll.selectSpalten).toBe(LIEFERUNG_SPALTEN)
  })

  it('setzt ohne Filter KEINEN Filter — die Abwesenheit ist die Zusicherung', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, {})
    expect(protokoll.eqAufrufe).toEqual([])
    expect(protokoll.gteAufrufe).toEqual([])
    expect(protokoll.lteAufrufe).toEqual([])
  })

  it('setzt Zeitraum, Lieferant und Artikel je einzeln (F-23)', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, {
      vonDatum: '2026-09-01', bisDatum: '2026-09-30',
      lieferantId: 'l1', artikelId: 'a1',
    })
    expect(protokoll.gteAufrufe).toEqual([['lieferdatum', '2026-09-01']])
    expect(protokoll.lteAufrufe).toEqual([['lieferdatum', '2026-09-30']])
    expect(protokoll.eqAufrufe).toEqual([
      ['lieferant_id', 'l1'],
      ['wareneingang_position.artikel_id', 'a1'],
    ])
    // DER UMBAU AUF !inner, und er ist die stillste Stelle des Moduls: Ohne
    // !inner filtert die Einbettung nichts weg — PostgREST liefert dann jede
    // Lieferung des Zeitraums, nur mit leerem Positions-Array. Die Liste saehe
    // vollstaendig aus und zeigte ueberall "0 Positionen". Kein Fehler, keine
    // Meldung, nur falsche Zahlen. Bricht die Zielzeichenkette des .replace(),
    // faellt genau diese Zusicherung.
    expect(protokoll.selectSpalten).toBe(LIEFERUNG_SPALTEN_GEFILTERT)
  })

  it('laesst eine leere Grenze WEG statt sie leer zu uebergeben', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, { vonDatum: '', bisDatum: '2026-09-30' })
    expect(protokoll.gteAufrufe).toEqual([])
    expect(protokoll.lteAufrufe).toEqual([['lieferdatum', '2026-09-30']])

    // Die andere Grenze einzeln, mit EIGENEM Ersatz: das Protokoll sammelt
    // ueber Aufrufe hinweg, ein zweiter Aufruf auf demselben Client haengte
    // seine Eintraege an die vorhandenen. Beide Grenzen normalisieren, aber
    // nur eine davon gemessen — das ist die Haelfte der Zusicherung.
    const { client: clientBis, protokoll: protokollBis } = fakeClient({ data: [], error: null })
    await ladeLieferungen(clientBis, { vonDatum: '2026-09-01', bisDatum: '' })
    expect(protokollBis.gteAufrufe).toEqual([['lieferdatum', '2026-09-01']])
    expect(protokollBis.lteAufrufe).toEqual([])
  })

  it('faltet die Rohzeile und zaehlt die Positionen', async () => {
    const { client } = fakeClient({
      data: [{
        id: 'w1', lieferant_id: 'l1', lieferdatum: '2026-09-10', summe_cent: 2400,
        lieferant: { name: 'Getränke Müller' },
        wareneingang_position: [{ id: 'p1' }, { id: 'p2' }],
      }],
      error: null,
    })
    await expect(ladeLieferungen(client, {})).resolves.toEqual([{
      id: 'w1', lieferantId: 'l1', lieferantName: 'Getränke Müller',
      lieferdatum: '2026-09-10', summeCent: 2400, positionen: 2,
    }])
  })

  it('nennt einen fehlenden Lieferantennamen beim Namen statt abzustuerzen', async () => {
    const { client } = fakeClient({
      data: [{
        id: 'w1', lieferant_id: 'l1', lieferdatum: '2026-09-10', summe_cent: 2400,
        lieferant: null, wareneingang_position: [],
      }],
      error: null,
    })
    const [zeile] = await ladeLieferungen(client, {})
    expect(zeile?.lieferantName).toBe('Unbekanntes Geschäft')
  })

  it('ordnet ZWEISTUFIG — ohne Zweitschluessel keine totale Ordnung', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, {})
    expect(protokoll.orderAufrufe).toEqual([
      ['lieferdatum', { ascending: false }],
      ['id', { ascending: true }],
    ])
  })

  it('eine leere Antwort ist ein gueltiger Zustand, kein Fehler', async () => {
    const { client } = fakeClient({ data: [], error: null })
    await expect(ladeLieferungen(client, {})).resolves.toEqual([])
  })

  /**
   * DAS GEGENSTUECK ZUM TEST DARUEBER, und ohne es ist jener gefaehrlich:
   * Entfiele der Wurf, machte `(data ?? [])` aus einem Serverfehler eine leere
   * Liste — der Leerzustand zeigte "keine Lieferungen" statt einer Stoerung.
   *
   * DER STATUS IST DER TRAEGER DER KLASSIFIKATION. 57014 ist ein
   * Nicht-SK-Code, also der einzige unterscheidende Fall: MIT Status 503 greift
   * istStoerung() und die Klasse ist 'netz'; OHNE zweites Argument schaltet der
   * gesetzte code die Wortlautpruefung ab (src/lib/errors.ts:81-98) und die
   * Klasse fiele auf 'dauerhaft'. 'netz' ist erneut versuchbar, 'dauerhaft'
   * wird als endgueltig angezeigt — die Verwechslung ist N-05, nicht Kosmetik.
   */
  it('wirft bei einem Serverfehler und reicht den Status an zuAppError weiter', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: '57014', message: 'canceling statement due to statement timeout' },
      status: 503,
    })

    const fehler = await ladeLieferungen(client, {}).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('netz')
    expect((fehler as AppError).status).toBe(503)
    // Positiv statt "nicht der andere Satz": TEXT.netz aus src/lib/errors.ts.
    // Ein 57014 traegt kein SK-Praefix, sein englischer Wortlaut wird deshalb
    // nicht angezeigt.
    expect((fehler as AppError).message).toBe(
      'Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.')
  })
})

describe('ladeBestellvorschlag', () => {
  it('liest die Sicht mit ausgeschriebener Spaltenliste', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeBestellvorschlag(client)
    expect(protokoll.tabelle).toBe('v_bestellvorschlag')
    // toBe statt zweier not.toContain: Eine Zusicherung, die nur ZWEI falsche
    // Werte ausschliesst, laesst unendlich viele andere zu — eine entfallene
    // Spalte kaeme am Tresen als undefined an und bliebe hier gruen.
    expect(protokoll.selectSpalten).toBe(VORSCHLAG_SPALTEN)
    expect(protokoll.orderAufrufe).toEqual([['bezeichnung', { ascending: true }]])
  })

  it('faltet alle zehn Spalten und laesst die fehlende Bestellmenge null', async () => {
    const { client } = fakeClient({
      data: [{
        artikel_id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 10,
        mindestbestand: 50, zielbestand: 0, gebinde_groesse: 24,
        stammdaten_gepflegt: false, bestellmenge_gebinde: null, glaeser_je_flasche: 1,
      }, {
        // Spez 3.78: ein eingeschenktes Getraenk. Die Sicht zaehlt die
        // Bestellmenge dann in Flaschen; die Datenschicht reicht sie und die
        // Glaeser je Flasche unveraendert durch.
        artikel_id: 'a2', bezeichnung: 'Goldkrone', groesse: '0,7 l', bestand: 5,
        mindestbestand: 16, zielbestand: 32, gebinde_groesse: 1,
        stammdaten_gepflegt: true, bestellmenge_gebinde: 2, glaeser_je_flasche: 16,
      }],
      error: null,
    })
    // toEqual ueber das VOLLE Objekt: Zehn Felder werden von snake_case nach
    // camelCase umgehaengt, und eine vertauschte Zuordnung (bestand <->
    // mindestbestand) waere an zwei Einzelpruefungen vorbeigelaufen. Die
    // Werte sind deshalb paarweise verschieden gewaehlt.
    await expect(ladeBestellvorschlag(client)).resolves.toEqual([{
      artikelId: 'a1',
      bezeichnung: 'Pils',
      groesse: '0,5 l',
      bestand: 10,
      mindestbestand: 50,
      zielbestand: 0,
      gebindeGroesse: 24,
      stammdatenGepflegt: false,
      // null heisst "nicht berechenbar" und darf nicht zu 0 werden — 0 hiesse
      // "nichts bestellen".
      bestellmengeGebinde: null,
      glaeserJeFlasche: 1,
    }, {
      artikelId: 'a2',
      bezeichnung: 'Goldkrone',
      groesse: '0,7 l',
      bestand: 5,
      mindestbestand: 16,
      zielbestand: 32,
      gebindeGroesse: 1,
      stammdatenGepflegt: true,
      bestellmengeGebinde: 2,
      glaeserJeFlasche: 16,
    }])
  })

  /** Wie bei ladeLieferungen: ohne Wurf wuerde ein Fehler zur leeren Liste. */
  it('wirft bei einem Serverfehler und reicht den Status an zuAppError weiter', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: '57014', message: 'canceling statement due to statement timeout' },
      status: 503,
    })

    const fehler = await ladeBestellvorschlag(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('netz')
    expect((fehler as AppError).status).toBe(503)
  })
})

describe('ladeEinkaufBeleg (Spez 3.31)', () => {
  const ID = '99999999-9999-4999-8999-000000000952'

  it('ruft einkauf_beleg und faltet die Antwort nach camelCase', async () => {
    const { client, protokoll } = fakeClient({
      data: {
        id: ID, lieferdatum: '2026-11-28', erfasst_am: '2026-11-28T15:00:00+00:00', geschaeft: 'Getränkehaus',
        person: 'Brian', ware_cent: 3300, pfand_cent: 660, pfand_unvollstaendig: true, leergut_cent: null,
        bezahlt_aus: 'tresor',
        positionen: [{
          artikel_id: 'a1', bezeichnung: 'Radler', groesse: '0,5 l', anzahl_gebinde: 2, gebinde_groesse: 20,
          preis_je_gebinde_cent: 1000, preis_je_flasche_cent: 50, glaeser_je_flasche: 1,
          preis_je_stueck_cent: 50, pfand_cent: 660, artikelnummern: null,
        }, {
          // Spez 3.78: eingeschenkt, 16 Glaeser je Flasche. Preis je Flasche
          // und je Stueck (Glas) unterscheiden sich; beide rechnet die
          // Datenbank, die Datenschicht reicht sie nur durch.
          artikel_id: 'a2', bezeichnung: 'Goldkrone', groesse: '0,7 l', anzahl_gebinde: 2, gebinde_groesse: 1,
          preis_je_gebinde_cent: 960, preis_je_flasche_cent: 960, glaeser_je_flasche: 16,
          preis_je_stueck_cent: 60, pfand_cent: null, artikelnummern: ['4711'],
        }],
      },
      error: null,
    })
    const beleg = await ladeEinkaufBeleg(client, ID)
    expect(protokoll.rpcName).toBe('einkauf_beleg')
    expect(protokoll.rpcArgs).toEqual({ p_wareneingang_id: ID })
    expect(beleg).toEqual({
      id: ID, lieferdatum: '2026-11-28', erfasstAm: '2026-11-28T15:00:00+00:00', geschaeft: 'Getränkehaus',
      person: 'Brian', wareCent: 3300, pfandCent: 660, pfandUnvollstaendig: true, leergutCent: null,
      bezahltAus: 'tresor',
      positionen: [{
        artikelId: 'a1', bezeichnung: 'Radler', groesse: '0,5 l', anzahlGebinde: 2, gebindeGroesse: 20,
        preisJeGebindeCent: 1000, preisJeFlascheCent: 50, glaeserJeFlasche: 1, preisJeStueckCent: 50,
        pfandCent: 660, artikelnummern: [],
      }, {
        artikelId: 'a2', bezeichnung: 'Goldkrone', groesse: '0,7 l', anzahlGebinde: 2, gebindeGroesse: 1,
        preisJeGebindeCent: 960, preisJeFlascheCent: 960, glaeserJeFlasche: 16, preisJeStueckCent: 60,
        pfandCent: null, artikelnummern: ['4711'],
      }],
    })
  })

  // Spez 3.79: drei Zustaende, und null ("nicht eingetragen", Einkauf von vor
  // 3.79) bleibt null, statt still zu einer der beiden Quellen zu werden.
  it.each([
    ['kasse', 'kasse'],
    ['tresor', 'tresor'],
    [null, null],
  ] as const)('reicht bezahlt_aus %s als bezahltAus %s durch', async (roh, erwartet) => {
    const { client } = fakeClient({
      data: {
        id: ID, lieferdatum: '2026-12-08', erfasst_am: '2026-12-08T15:00:00+00:00', geschaeft: 'Getränkehaus',
        person: 'Brian', ware_cent: 1000, pfand_cent: null, pfand_unvollstaendig: false, leergut_cent: null,
        bezahlt_aus: roh, positionen: [],
      },
      error: null,
    })
    const beleg = await ladeEinkaufBeleg(client, ID)
    expect(beleg?.bezahltAus).toBe(erwartet)
  })

  it('gibt null fuer eine unbekannte Kennung', async () => {
    const { client } = fakeClient({ data: null, error: null })
    await expect(ladeEinkaufBeleg(client, ID)).resolves.toBeNull()
  })

  it('schickt eine Kennung, die keine uuid ist, gar nicht erst hinaus', async () => {
    const { client, protokoll } = fakeClient({ data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid' } })
    await expect(ladeEinkaufBeleg(client, 'abc')).resolves.toBeNull()
    expect(protokoll.rpcName).toBeUndefined()
  })

  it('reicht den Satz der Datenbank durch', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: 'SK002', message: 'Für das Einsehen von Einkäufen fehlt Ihnen die Berechtigung.' },
      status: 400,
    })
    await expect(ladeEinkaufBeleg(client, ID)).rejects.toThrow('Für das Einsehen von Einkäufen fehlt Ihnen die Berechtigung.')
  })
})
