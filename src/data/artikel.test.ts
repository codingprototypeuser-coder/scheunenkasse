import { describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import {
  ladeArtikel,
  ladeEinArtikel,
  ladeEinkaufspreise,
  ladeGlaspreisHerkunft,
  ladePreishistorie,
  ladeStandardverkaufspreise,
  ladeVerkaufspreise,
  loescheArtikel,
  speichereArtikel,
} from './artikel'
import { AppError } from '../lib/errors'

const ARTIKEL_ID = '55555555-5555-4555-8555-555555555555'
const KATEGORIE_ID = '66666666-6666-4666-8666-666666666666'

const ARTIKEL_ZEILE = {
  id: ARTIKEL_ID,
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  kategorie_id: KATEGORIE_ID,
  gebinde_groesse: 20,
  mindestbestand: 10,
  zielbestand: 40,
  aktiv: true,
  glaeser_je_flasche: 1,
  // Spez 3.79: zwei verschiedene Betraege, damit ein vertauschtes Paar auffiele.
  pfand_flasche_cent: 8,
  pfand_kasten_cent: 150,
  kategorie: { bezeichnung: 'Bier' },
}

/**
 * Die ZWEITE Zeile, und sie ist kein Beiwerk: Mit nur einer Zeile im Ergebnis
 * ueberleben `.slice(0, 1)` und `.reverse()` in ladeArtikel unbemerkt — ein
 * einelementiges Feld sieht umgedreht wie sich selbst aus. Sie steht in der
 * Reihenfolge, in der die Datenbank sie liefert (alphabetisch: Pils vor
 * Riesling), und traegt durchweg ANDERE Werte, damit auch ein vertauschtes
 * Feldpaar in zuArtikel auffiele. Ein eingeschenktes Getraenk (Spez 3.78:
 * 16 Glaeser, also Flaschen je Kasten 1), damit eine fest verdrahtete 1 bei
 * glaeserJeFlasche auffiele.
 */
const ZWEITE_ARTIKEL_ZEILE = {
  id: '55555555-5555-4555-8555-555555555556',
  bezeichnung: 'Riesling',
  groesse: null,
  kategorie_id: '66666666-6666-4666-8666-666666666667',
  gebinde_groesse: 1,
  mindestbestand: 4,
  zielbestand: 12,
  aktiv: false,
  glaeser_je_flasche: 16,
  // Spez 3.79: "nicht eingetragen" muss als null ankommen, nie als 0.
  pfand_flasche_cent: null,
  pfand_kasten_cent: null,
  kategorie: { bezeichnung: 'Wein' },
}

/** Exakte Spaltenliste aus dem Auftrag — ein select('*') faellt hier sofort auf. */
const SPALTEN =
  'id,bezeichnung,groesse,kategorie_id,gebinde_groesse,mindestbestand,zielbestand,aktiv,glaeser_je_flasche,pfand_flasche_cent,pfand_kasten_cent,kategorie(bezeichnung)'

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/**
 * Aufzeichnender Ersatz fuer den Supabase-Client, im Aufbau wie
 * src/data/kategorie.test.ts. Zusaetzlich zu from()/select()/eq()/order()
 * zeichnet er rpc(fn, args) auf — artikel.ts spricht fuer drei seiner fuenf
 * Funktionen ausschliesslich ueber RPC, nicht ueber PostgREST-Tabellenzugriff
 * (siehe Kopfkommentar von artikel.ts: einkaufspreis_cent traegt kein
 * Leserecht, und Anlegen/Aendern/Loeschen laufen durch security-definer-
 * Funktionen).
 */
function fakeClient(antwort: Antwort) {
  const protokoll: {
    tabelle?: string
    selectSpalten?: string
    eqAufrufe: Array<[string, unknown]>
    orderAufrufe: Array<[string, { ascending?: boolean } | undefined]>
    rpcName?: string
    rpcArgs?: unknown
  } = { eqAufrufe: [], orderAufrufe: [] }

  function bauer() {
    const objekt = {
      eq(spalte: string, wert: unknown) {
        protokoll.eqAufrufe.push([spalte, wert])
        return objekt
      },
      order(spalte: string, optionen?: { ascending?: boolean }) {
        protokoll.orderAufrufe.push([spalte, optionen])
        return objekt
      },
      single() {
        return objekt
      },
      then(resolve: (wert: Antwort) => unknown, reject: (grund: unknown) => unknown) {
        return Promise.resolve(antwort).then(resolve, reject)
      },
    }
    return objekt
  }

  const client = {
    from(tabelle: string) {
      protokoll.tabelle = tabelle
      return {
        select(spalten: string) {
          protokoll.selectSpalten = spalten
          return bauer()
        },
      }
    },
    rpc(fn: string, args?: unknown) {
      protokoll.rpcName = fn
      protokoll.rpcArgs = args
      return Promise.resolve(antwort)
    },
  }

  // Die einzige Zusicherung im gesamten Testlauf, wie in nutzerProfil.test.ts
  // begruendet: ein strukturell passender Ersatztyp fuer PostgrestFilterBuilder
  // triebe TypeScript in TS2589.
  return { client: client as unknown as Kassenclient, protokoll }
}

describe('ladeEinArtikel', () => {
  it('liest genau einen Artikel mit derselben Spaltenliste wie ladeArtikel', async () => {
    const { client, protokoll } = fakeClient({ data: ARTIKEL_ZEILE, error: null, status: 200 })

    const ergebnis = await ladeEinArtikel(client, 'g1')

    expect(ergebnis).toEqual({
      id: ARTIKEL_ID,
      bezeichnung: 'Pils',
      groesse: '0,5 l',
      kategorieId: KATEGORIE_ID,
      kategorieName: 'Bier',
      gebindeGroesse: 20,
      mindestbestand: 10,
      zielbestand: 40,
      aktiv: true,
      glaeserJeFlasche: 1,
      pfandFlascheCent: 8,
      pfandKastenCent: 150,
    })
    expect(protokoll.tabelle).toBe('artikel')
    expect(protokoll.selectSpalten).toBe(SPALTEN)
    expect(protokoll.selectSpalten).not.toMatch(/einkaufspreis/)
    expect(protokoll.eqAufrufe).toEqual([['id', 'g1']])
  })

  it('uebersetzt PGRST116 in "Dieses Getränk gibt es nicht mehr."', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'JSON object requested, multiple (or no) rows returned',
        details: 'The result contains 0 rows',
        code: 'PGRST116',
      },
      status: 406,
    })

    const fehler = await ladeEinArtikel(client, 'g1').catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Dieses Getränk gibt es nicht mehr. Bitte die Seite neu laden.',
    )
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    expect((fehler as AppError).code).toBe('PGRST116')
  })

  it('reicht jeden anderen Fehler als AppError durch', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table artikel', code: '42501' },
      status: 403,
    })

    const fehler = await ladeEinArtikel(client, 'g1').catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).not.toMatch(/gibt es nicht mehr/)
  })
})

describe('ladeArtikel', () => {
  it('liefert Artikel in Domaenenform und faltet die Kategorie-Einbettung zu kategorieName', async () => {
    const { client, protokoll } = fakeClient({
      data: [ARTIKEL_ZEILE, ZWEITE_ARTIKEL_ZEILE],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeArtikel(client)

    // ZWEI Zeilen, und die Reihenfolge steht fest: toEqual auf einem Feld
    // vergleicht der Reihe nach, ein `.reverse()` oder `.slice(0, 1)` in der
    // Funktion faellt damit auf.
    expect(ergebnis).toEqual([
      {
        id: ARTIKEL_ID,
        bezeichnung: 'Pils',
        groesse: '0,5 l',
        kategorieId: KATEGORIE_ID,
        kategorieName: 'Bier',
        gebindeGroesse: 20,
        mindestbestand: 10,
        zielbestand: 40,
        aktiv: true,
        glaeserJeFlasche: 1,
        pfandFlascheCent: 8,
        pfandKastenCent: 150,
      },
      {
        id: ZWEITE_ARTIKEL_ZEILE.id,
        bezeichnung: 'Riesling',
        groesse: null,
        kategorieId: ZWEITE_ARTIKEL_ZEILE.kategorie_id,
        kategorieName: 'Wein',
        gebindeGroesse: 1,
        mindestbestand: 4,
        zielbestand: 12,
        aktiv: false,
        glaeserJeFlasche: 16,
        pfandFlascheCent: null,
        pfandKastenCent: null,
      },
    ])

    expect(protokoll.tabelle).toBe('artikel')
    // Die Falle aus dem Nachtrag: einkaufspreis_cent darf hier NIRGENDS
    // auftauchen, auch nicht in der Spaltenliste — sonst 42501, auch fuer
    // eine Verwalterin.
    expect(protokoll.selectSpalten).toBe(SPALTEN)
    expect(protokoll.selectSpalten).not.toMatch(/einkaufspreis/)
    expect(protokoll.orderAufrufe).toEqual([['bezeichnung', undefined]])
  })

  it('ergibt einen leeren Kategorienamen statt eines Absturzes, wenn die Einbettung fehlt', async () => {
    const { client } = fakeClient({
      data: [{ ...ARTIKEL_ZEILE, kategorie: null }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeArtikel(client)

    expect(ergebnis[0]?.kategorieName).toBe('')
  })

  it('haelt kein Pfand (0) und nicht eingetragen (null) auseinander (Spez 3.79)', async () => {
    const { client } = fakeClient({
      data: [
        { ...ARTIKEL_ZEILE, pfand_flasche_cent: 0, pfand_kasten_cent: 0 },
        { ...ZWEITE_ARTIKEL_ZEILE, pfand_flasche_cent: null, pfand_kasten_cent: null },
      ],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeArtikel(client)

    // toBe statt toBeFalsy: Ein `?? 0` oder `|| null` in zuArtikel machte
    // aus dem einen das andere, und beide sind falsy.
    expect(ergebnis[0]?.pfandFlascheCent).toBe(0)
    expect(ergebnis[0]?.pfandKastenCent).toBe(0)
    expect(ergebnis[1]?.pfandFlascheCent).toBeNull()
    expect(ergebnis[1]?.pfandKastenCent).toBeNull()
  })

  it('liefert eine leere Liste ohne zu werfen, wenn kein Artikel existiert', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    await expect(ladeArtikel(client)).resolves.toEqual([])
  })

  it('wirft einen AppError bei einem unerwarteten Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table artikel', code: '42501' },
      status: 403,
    })

    const fehler = await ladeArtikel(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladeArtikel(client).catch((f: unknown) => f)

    // DER FALL, DER DEN STATUS TRAEGT (Muster aus bestand.test.ts:330-346):
    // Ohne zweites Argument entscheidet klassifiziere() nur am Wortlaut, und
    // ein gesetzter code ('PGRST301') fuehrt dort zu 'dauerhaft'
    // (src/lib/errors.ts:78-96). 'auth' ist erneut versuchbar, 'dauerhaft'
    // wird als endgueltig angezeigt (N-05) — und am Bildschirm
    // stuende der falsche Satz. Jede der sechs Aufrufstellen dieser Datei hat
    // deshalb ihren eigenen Fall.
    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
    expect((fehler as AppError).message).toBe(
      'Die Anmeldung ist abgelaufen. Bitte kurz warten oder neu anmelden.',
    )
  })
})

describe('ladeEinkaufspreise', () => {
  it('uebersetzt die RPC-Zeilen in eine Map und unterscheidet unbekannt (null) von kostenlos (0)', async () => {
    const { client, protokoll } = fakeClient({
      data: [
        { artikel_id: 'a1', einkaufspreis_cent: 150 },
        { artikel_id: 'a2', einkaufspreis_cent: null },
        { artikel_id: 'a3', einkaufspreis_cent: 0 },
      ],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeEinkaufspreise(client)

    // Kein reines Durchreichen (M6): null bleibt null (unbekannt), 0 bleibt 0
    // (kostenlos) — wer eines fuer das andere haelt, haengt den Rohertrag
    // (F-62) am Vollpreis.
    expect(ergebnis.get('a1')).toBe(150)
    expect(ergebnis.get('a2')).toBeNull()
    expect(ergebnis.get('a3')).toBe(0)
    expect(ergebnis.size).toBe(3)

    expect(protokoll.rpcName).toBe('einkaufspreise')
    expect(protokoll.rpcArgs).toBeUndefined()
  })

  it('liefert eine leere Map ohne zu werfen, wenn kein Artikel existiert', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    const ergebnis = await ladeEinkaufspreise(client)

    expect(ergebnis.size).toBe(0)
  })

  it('reicht SK002 unveraendert weiter, statt sie fuer einen Benutzer zu verschlucken', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'Einkaufspreise sind Verwaltersache.', code: 'SK002' },
      status: 400,
    })

    const fehler = await ladeEinkaufspreise(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe('Einkaufspreise sind Verwaltersache.')
    expect((fehler as AppError).code).toBe('SK002')
  })

  it('wirft einen AppError bei einem unerwarteten Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for function einkaufspreise', code: '42501' },
      status: 403,
    })

    const fehler = await ladeEinkaufspreise(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    // Positiv statt "nicht der SK002-Satz": TEXT.dauerhaft aus
    // src/lib/errors.ts:55. Eine Zusicherung, die nur EINEN falschen Wert
    // ausschliesst, laesst unendlich viele andere zu (Muster aus
    // bestand.test.ts).
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladeEinkaufspreise(client).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

/**
 * Spez 3.82: Flaschenpreis und Einkaufstag, aus denen der Preis je Glas
 * folgt. Zwei Zeilen mit verschiedenen Werten, damit ein vertauschtes Paar
 * oder eine fest verdrahtete Zeile auffiele.
 */
describe('ladeGlaspreisHerkunft', () => {
  it('uebersetzt die RPC-Zeilen in eine Map je Getränk', async () => {
    const { client, protokoll } = fakeClient({
      data: [
        { artikel_id: 'a1', flaschenpreis_cent: 990, lieferdatum: '2026-12-04' },
        { artikel_id: 'a2', flaschenpreis_cent: 999, lieferdatum: '2026-11-21' },
      ],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeGlaspreisHerkunft(client)

    expect(ergebnis.get('a1')).toEqual({ flaschenpreisCent: 990, lieferdatum: '2026-12-04' })
    expect(ergebnis.get('a2')).toEqual({ flaschenpreisCent: 999, lieferdatum: '2026-11-21' })
    expect(ergebnis.size).toBe(2)
    expect(protokoll.rpcName).toBe('glaspreis_herkunft')
    expect(protokoll.rpcArgs).toBeUndefined()
  })

  it('liefert eine leere Map, wenn kein Getränk eingeschenkt eingekauft wurde', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    expect((await ladeGlaspreisHerkunft(client)).size).toBe(0)
  })

  it('reicht SK002 unveraendert weiter, statt eine leere Map zu liefern', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'Einkaufspreise sind Verwaltersache.', code: 'SK002' },
      status: 400,
    })

    const fehler = await ladeGlaspreisHerkunft(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe('Einkaufspreise sind Verwaltersache.')
    expect((fehler as AppError).code).toBe('SK002')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladeGlaspreisHerkunft(client).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

describe('ladePreishistorie', () => {
  it('liefert die Preisstaende der STANDARDLISTE und uebernimmt das eingebettete ist_standard nicht in die Domaenenform', async () => {
    const { client, protokoll } = fakeClient({
      data: [
        {
          preis_cent: 350,
          gueltig_ab: '2026-09-01T18:00:00+02:00',
          preisliste: { ist_standard: true },
        },
        {
          preis_cent: 300,
          gueltig_ab: '2026-01-01T00:00:00+01:00',
          preisliste: { ist_standard: true },
        },
      ],
      error: null,
      status: 200,
    })

    const ergebnis = await ladePreishistorie(client, ARTIKEL_ID)

    // toEqual allein wuerde ein zusaetzliches Feld auf dem Domaenenobjekt
    // nicht durchlassen (siehe kategorie.test.ts) — ist_standard darf hier
    // also gar nicht erst auftauchen.
    expect(ergebnis).toEqual([
      { preisCent: 350, gueltigAb: '2026-09-01T18:00:00+02:00' },
      { preisCent: 300, gueltigAb: '2026-01-01T00:00:00+01:00' },
    ])

    expect(protokoll.tabelle).toBe('preisliste_position')
    // Ruling R16: gefiltert auf die Standardliste, ueber eine eingebettete
    // preisliste mit !inner — ohne !inner wuerde das eq() auf
    // preisliste.ist_standard nichts ausfiltern.
    expect(protokoll.selectSpalten).toBe('preis_cent, gueltig_ab, preisliste!inner(ist_standard)')
    expect(protokoll.eqAufrufe).toEqual([
      ['artikel_id', ARTIKEL_ID],
      ['preisliste.ist_standard', true],
    ])
    // Der aktuelle Stand zuoberst (Aufgabe 15 zeigt ihn absteigend) — die
    // Sortierung gehoert in die Datenschicht, wie bei ladeKategorien.
    expect(protokoll.orderAufrufe).toEqual([['gueltig_ab', { ascending: false }]])
  })

  it('wirft laut statt zu filtern, wenn ein Eintrag ohne Preis ankommt', async () => {
    // Auf der Standardliste verbietet der Trigger NULL (SK145). Kommt es doch,
    // darf der aeltere Preis nicht still als aktueller nach oben rutschen.
    const { client } = fakeClient({
      data: [
        { preis_cent: null, gueltig_ab: '2026-12-01T18:00:00+01:00', preisliste: { ist_standard: true } },
        { preis_cent: 300, gueltig_ab: '2026-01-01T00:00:00+01:00', preisliste: { ist_standard: true } },
      ],
      error: null,
      status: 200,
    })

    const fehler = await ladePreishistorie(client, ARTIKEL_ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Einer der Preisstände dieses Getränks hat keinen Preis. Bitte an die Kassenleitung wenden.',
    )
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('liefert eine leere Liste ohne zu werfen, wenn kein Preisstand existiert', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    await expect(ladePreishistorie(client, ARTIKEL_ID)).resolves.toEqual([])
  })

  it('wirft einen AppError bei einem unerwarteten Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table preisliste_position', code: '42501' },
      status: 403,
    })

    const fehler = await ladePreishistorie(client, ARTIKEL_ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladePreishistorie(client, ARTIKEL_ID).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

describe('ladeVerkaufspreise', () => {
  it('ruft die RPC aktuelle_verkaufspreise auf, nicht mehr die Standardlisten-Abfrage', async () => {
    const { client, protokoll } = fakeClient({
      data: [
        { artikel_id: 'a1', preis_cent: 350 },
        { artikel_id: 'a2', preis_cent: 120 },
      ],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeVerkaufspreise(client)

    expect(protokoll.rpcName).toBe('aktuelle_verkaufspreise')
    expect(ergebnis.get('a1')).toBe(350)
    expect(ergebnis.get('a2')).toBe(120)
    expect(ergebnis.size).toBe(2)
  })

  it('laesst Artikel ohne Stand aus der Map, statt sie auf 0 zu setzen', async () => {
    const { client } = fakeClient({
      data: [{ artikel_id: 'a1', preis_cent: 350 }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeVerkaufspreise(client)

    // Kein Eintrag heisst "kein Preis" und wird in der Liste zu "—". Eine 0
    // waere ein Preis (das Freigetraenk), siehe Betrag.tsx.
    expect(ergebnis.has('a2')).toBe(false)
    expect(ergebnis.get('a2')).toBeUndefined()
  })

  it('nimmt einen Stand mit preis_cent 0 in die Map auf — eine 0 IST ein Preis', async () => {
    // Das Freigetraenk fuer Helfer: `if (zeile.preis_cent)` oder ein `??`
    // liesse die Zeile aus, und die Liste zeigte "—" statt des Betrags null.
    const { client } = fakeClient({
      data: [{ artikel_id: 'a1', preis_cent: 0 }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeVerkaufspreise(client)

    expect(ergebnis.has('a1')).toBe(true)
    expect(ergebnis.get('a1')).toBe(0)
  })

  it('liefert eine leere Map ohne zu werfen, wenn die RPC keine Zeilen liefert', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    const ergebnis = await ladeVerkaufspreise(client)

    expect(ergebnis.size).toBe(0)
  })

  it('wirft einen AppError bei einem unerwarteten Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for function aktuelle_verkaufspreise', code: '42501' },
      status: 403,
    })

    const fehler = await ladeVerkaufspreise(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladeVerkaufspreise(client).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

describe('ladeStandardverkaufspreise', () => {
  it('ruft die RPC standardlisten_verkaufspreise auf', async () => {
    const { client, protokoll } = fakeClient({
      data: [
        { artikel_id: 'a1', preis_cent: 350 },
        { artikel_id: 'a2', preis_cent: 120 },
      ],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeStandardverkaufspreise(client)

    expect(protokoll.rpcName).toBe('standardlisten_verkaufspreise')
    expect(ergebnis.get('a1')).toBe(350)
    expect(ergebnis.get('a2')).toBe(120)
    expect(ergebnis.size).toBe(2)
  })

  it('laesst Artikel ohne Stand aus der Map, statt sie auf 0 zu setzen', async () => {
    const { client } = fakeClient({
      data: [{ artikel_id: 'a1', preis_cent: 350 }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeStandardverkaufspreise(client)

    expect(ergebnis.has('a2')).toBe(false)
    expect(ergebnis.get('a2')).toBeUndefined()
  })

  it('nimmt einen Stand mit preis_cent 0 in die Map auf — eine 0 IST ein Preis', async () => {
    const { client } = fakeClient({
      data: [{ artikel_id: 'a1', preis_cent: 0 }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeStandardverkaufspreise(client)

    expect(ergebnis.has('a1')).toBe(true)
    expect(ergebnis.get('a1')).toBe(0)
  })

  it('liefert eine leere Map ohne zu werfen, wenn die RPC keine Zeilen liefert', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    const ergebnis = await ladeStandardverkaufspreise(client)

    expect(ergebnis.size).toBe(0)
  })

  it('wirft einen AppError bei einem unerwarteten Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for function standardlisten_verkaufspreise', code: '42501' },
      status: 403,
    })

    const fehler = await ladeStandardverkaufspreise(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladeStandardverkaufspreise(client).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

describe('speichereArtikel', () => {
  const EINGABE_VOLLSTAENDIG = {
    id: ARTIKEL_ID,
    bezeichnung: 'Pils',
    groesse: '0,5 l',
    kategorieId: KATEGORIE_ID,
    gebindeGroesse: 24,
    einkaufspreisCent: 80,
    mindestbestand: 5,
    zielbestand: 20,
    aktiv: false,
    preisCent: 350,
    // Bewusst nicht 1: Eine fest verdrahtete 1 oder ein vergessenes Feld
    // fiele sonst nicht auf.
    glaeserJeFlasche: 16,
    // Spez 3.79: zwei verschiedene erlaubte Betraege, damit ein vertauschtes
    // Paar oder ein fest verdrahteter Wert auffiele.
    pfandFlascheCent: 25,
    pfandKastenCent: 150,
    // Pflichtfeld ohne Vorgabe: Jeder Aufrufer sagt, was er tut. Die Vorlage
    // hier ist der Anlegefall; der Bearbeitungsfall setzt sie ausdruecklich
    // um (eigener Test weiter unten).
    bearbeitung: false,
  }

  it('ordnet jedes Feld einzeln dem passenden RPC-Parameter zu', async () => {
    const { client, protokoll } = fakeClient({
      data: { artikel_id: ARTIKEL_ID, preis_angehaengt: true },
      error: null,
      status: 200,
    })

    await speichereArtikel(client, EINGABE_VOLLSTAENDIG)

    expect(protokoll.rpcName).toBe('artikel_speichern')
    // Kein toMatchObject: jedes Feld einzeln und vollstaendig, sonst faellt
    // eine Vertauschung von preisCent und einkaufspreisCent (beide number,
    // beide an benachbarter Stelle im Formular) nicht auf.
    expect(protokoll.rpcArgs).toEqual({
      p_artikel_id: ARTIKEL_ID,
      p_bezeichnung: 'Pils',
      p_kategorie_id: KATEGORIE_ID,
      p_groesse: '0,5 l',
      p_gebinde_groesse: 24,
      p_einkaufspreis_cent: 80,
      p_mindestbestand: 5,
      p_zielbestand: 20,
      p_aktiv: false,
      p_preis_cent: 350,
      p_glaeser_je_flasche: 16,
      p_pfand_flasche_cent: 25,
      p_pfand_kasten_cent: 150,
      p_bearbeitung: false,
    })
  })

  it('schickt kein Pfand als 0 und nicht als null (Spez 3.79)', async () => {
    const { client, protokoll } = fakeClient({
      data: { artikel_id: ARTIKEL_ID, preis_angehaengt: false },
      error: null,
      status: 200,
    })

    await speichereArtikel(client, { ...EINGABE_VOLLSTAENDIG, pfandFlascheCent: 0, pfandKastenCent: 0 })

    // 0 heisst "kein Pfand", null hiesse "nicht anfassen": Ein `|| null`
    // liesse ein gespeichertes Pfand still stehen.
    const args = protokoll.rpcArgs as Record<string, unknown>
    expect(args.p_pfand_flasche_cent).toBe(0)
    expect(args.p_pfand_kasten_cent).toBe(0)
  })

  it('meldet den Bearbeitungsmodus als p_bearbeitung: true weiter', async () => {
    const { client, protokoll } = fakeClient({
      data: { artikel_id: ARTIKEL_ID, preis_angehaengt: false },
      error: null,
      status: 200,
    })

    await speichereArtikel(client, { ...EINGABE_VOLLSTAENDIG, bearbeitung: true })

    // Der Unterschied zwischen den beiden Modi ist in der Datenbank teuer:
    // p_bearbeitung => false auf einem inzwischen geloeschten Artikel legt ihn
    // still neu an. Eine Datenschicht, die das Feld verschluckt oder fest auf
    // false setzt, waere von aussen nicht zu unterscheiden — deshalb je ein
    // eigener Test fuer beide Werte.
    expect((protokoll.rpcArgs as Record<string, unknown>).p_bearbeitung).toBe(true)
  })

  it('schickt fuer Groesse, Einkaufspreis, Preis, Glaeser je Flasche und beide Pfandfelder ausdruecklich null statt die Felder wegzulassen', async () => {
    const { client, protokoll } = fakeClient({
      data: { artikel_id: ARTIKEL_ID, preis_angehaengt: false },
      error: null,
      status: 200,
    })

    await speichereArtikel(client, {
      ...EINGABE_VOLLSTAENDIG,
      groesse: null,
      einkaufspreisCent: null,
      preisCent: null,
      glaeserJeFlasche: null,
      pfandFlascheCent: null,
      pfandKastenCent: null,
    })

    const args = protokoll.rpcArgs as Record<string, unknown>
    // hasOwnProperty statt nur toEqual: toEqual haette ein weggelassenes
    // (undefined) Feld nicht von einem ausdruecklich auf null gesetzten
    // unterschieden, wenn die Erwartung selbst kein Objektliteral waere. Die
    // ausdrueckliche Pruefung macht die Zusicherung robust gegen genau die
    // Bequemlichkeitsaenderung, vor der der Auftrag warnt: eine
    // "Optimierung", die null in undefined uebersetzt und beim Uebertragen
    // stillschweigend verschwinden laesst — bei p_einkaufspreis_cent waere
    // das der stille Verlust eines vorhandenen Einstandspreises.
    // p_glaeser_je_flasche => null heisst "nicht anfassen" (Spez 3.78). Auch
    // er geht ausdruecklich hinaus: der volle Satz, nie eine Teilmenge
    // (Kopfkommentar von speichereArtikel). Ebenso die beiden Pfandfelder
    // (Spez 3.79), null heisst auch dort "nicht anfassen".
    for (const feld of [
      'p_groesse', 'p_einkaufspreis_cent', 'p_preis_cent', 'p_glaeser_je_flasche',
      'p_pfand_flasche_cent', 'p_pfand_kasten_cent',
    ]) {
      expect(Object.prototype.hasOwnProperty.call(args, feld)).toBe(true)
      expect(args[feld]).toBeNull()
    }
    expect(protokoll.rpcArgs).toEqual({
      p_artikel_id: ARTIKEL_ID,
      p_bezeichnung: 'Pils',
      p_kategorie_id: KATEGORIE_ID,
      p_groesse: null,
      p_gebinde_groesse: 24,
      p_einkaufspreis_cent: null,
      p_mindestbestand: 5,
      p_zielbestand: 20,
      p_aktiv: false,
      p_preis_cent: null,
      p_glaeser_je_flasche: null,
      p_pfand_flasche_cent: null,
      p_pfand_kasten_cent: null,
      p_bearbeitung: false,
    })
  })

  it('reicht preis_angehaengt=true unveraendert durch', async () => {
    const { client } = fakeClient({
      data: { artikel_id: ARTIKEL_ID, preis_angehaengt: true },
      error: null,
      status: 200,
    })

    await expect(speichereArtikel(client, EINGABE_VOLLSTAENDIG)).resolves.toEqual({
      preisAngehaengt: true,
    })
  })

  it('reicht preis_angehaengt=false unveraendert durch', async () => {
    const { client } = fakeClient({
      data: { artikel_id: ARTIKEL_ID, preis_angehaengt: false },
      error: null,
      status: 200,
    })

    await expect(speichereArtikel(client, EINGABE_VOLLSTAENDIG)).resolves.toEqual({
      preisAngehaengt: false,
    })
  })

  it('erzeugt selbst keine Kennung', async () => {
    const spion = vi.spyOn(crypto, 'randomUUID')
    const { client } = fakeClient({
      data: { artikel_id: ARTIKEL_ID, preis_angehaengt: false },
      error: null,
      status: 200,
    })

    try {
      await speichereArtikel(client, EINGABE_VOLLSTAENDIG)

      expect(spion).not.toHaveBeenCalled()
    } finally {
      // finally, nicht nur am Ende: schlaegt die Zusicherung fehl, soll der
      // Spion trotzdem nicht in die folgenden Tests dieser Datei durchsickern.
      spion.mockRestore()
    }
  })

  it('uebersetzt 23503 in "Diese Gruppe gibt es nicht mehr. Bitte die Liste neu laden und eine andere wählen." (Ruling R15)', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message:
          'insert or update on table "artikel" violates foreign key constraint "artikel_kategorie_id_fkey"',
        details: 'Key (kategorie_id)=(...) is not present in table "kategorie".',
        code: '23503',
      },
      status: 409,
    })

    const fehler = await speichereArtikel(client, EINGABE_VOLLSTAENDIG).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Diese Gruppe gibt es nicht mehr. Bitte die Liste neu laden und eine andere wählen.',
    )
    // Der technische Text geht nicht verloren, siehe kategorie.test.ts.
    expect((fehler as AppError).ursache).toMatch(/kategorie/)
    // KEINE Gegenprobe auf die beiden anderen Saetze mehr: Das toBe oben
    // schliesst sie bereits aus, und eine Zusicherung, die nur bestimmte
    // falsche Werte benennt, laesst unendlich viele andere zu.
  })

  it('uebersetzt 23505 in "Ein Getränk mit dieser Bezeichnung und Größe gibt es schon." (Ruling R15)', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message:
          'duplicate key value violates unique constraint "artikel_bezeichnung_groesse_eindeutig"',
        details: 'Key (btrim(lower(bezeichnung)), coalesce(...))=(pils, 0,5 l) already exists.',
        code: '23505',
      },
      status: 409,
    })

    const fehler = await speichereArtikel(client, EINGABE_VOLLSTAENDIG).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.',
    )
  })

  it('uebersetzt 23514 in "Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen." (Ruling R15)', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message:
          'new row for relation "artikel" violates check constraint "artikel_bezeichnung_gefuellt"',
        code: '23514',
      },
      status: 400,
    })

    const fehler = await speichereArtikel(client, {
      ...EINGABE_VOLLSTAENDIG,
      bezeichnung: '',
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen.',
    )
  })

  // Spez 3.78: Auch die beiden neuen Bedingungen behalten den allgemeinen
  // Satz. Ihr Name steht nur in der englischen Meldung, und der Client
  // verzweigt ausschliesslich ueber den Code (Kopf von src/lib/errors.ts).
  // Den Satz fuer den Tresen liefert artikel_speichern selbst als SK158
  // (naechster Test); die Bedingungen sind nur noch das Netz dahinter. Der
  // Test haelt fest, dass niemand die Verzweigung ueber den Namen
  // zurueckholt. Die drei Pfandbedingungen aus Spez 3.79 haben keinen
  // eigenen SK-Code (Entwurf 2026-12-07) und bekommen denselben Satz.
  it.each([
    'artikel_glaeser_je_flasche_bereich', 'artikel_eingeschenkt_ohne_kasten',
    'artikel_pfand_flasche_betrag', 'artikel_pfand_kasten_betrag', 'artikel_pfand_beide',
  ])(
    'gibt 23514 aus %s den allgemeinen Satz, ohne den Namen in der Meldung auszuwerten',
    async (bedingung) => {
      const { client } = fakeClient({
        data: null,
        error: {
          message: `new row for relation "artikel" violates check constraint "${bedingung}"`,
          details: 'Failing row contains (...).',
          code: '23514',
        },
        status: 400,
      })

      const fehler = await speichereArtikel(client, EINGABE_VOLLSTAENDIG).catch((f: unknown) => f)

      expect(fehler).toBeInstanceOf(AppError)
      expect((fehler as AppError).message).toBe(
        'Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen.',
      )
      // Klasse und Code bleiben, der technische Text auch (fehlerMitSatz):
      // Wer den Fehler sucht, findet den Namen der Bedingung in ursache.
      expect((fehler as AppError).code).toBe('23514')
      expect((fehler as AppError).klasse).toBe('dauerhaft')
      expect((fehler as AppError).ursache).toMatch(bedingung)
    },
  )

  // Spez 3.78: SK158 traegt zwei Saetze unter einem Code. Beide kommen
  // wortgleich an, wie die Datenbank sie schickt
  // (20261207100100_glaeser_je_flasche_funktionen.sql, artikel_speichern):
  // keine Auswahl, keine Uebersetzung, kein Ersatztext.
  it.each([
    'Bitte bei „Gläser je Flasche“ eine ganze Zahl von 1 bis 1000 eintragen.',
    'Ein Getränk, das aus der Flasche eingeschenkt wird, hat keinen Kasten oder Karton. Bitte bei „Flaschen je Kasten oder Karton“ 1 eintragen.',
  ])('reicht SK158 mit dem Satz der Datenbank unveraendert weiter: %s', async (satz) => {
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK158' },
      status: 400,
    })

    const fehler = await speichereArtikel(client, EINGABE_VOLLSTAENDIG).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(satz)
    expect((fehler as AppError).code).toBe('SK158')
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('reicht SK020 (keine Standardpreisliste) unveraendert weiter', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message:
          'Es ist keine Liste „Normale Preise“ hinterlegt. Ohne sie kann kein Preis gesetzt werden.',
        code: 'SK020',
      },
      status: 400,
    })

    const fehler = await speichereArtikel(client, EINGABE_VOLLSTAENDIG).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Es ist keine Liste „Normale Preise“ hinterlegt. Ohne sie kann kein Preis gesetzt werden.',
    )
    expect((fehler as AppError).code).toBe('SK020')
  })

  it('wirft einen AppError bei einem unerwarteten Fehler, ohne einen der uebersetzten Saetze zu zeigen', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for function artikel_speichern', code: '42501' },
      status: 403,
    })

    const fehler = await speichereArtikel(client, EINGABE_VOLLSTAENDIG).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    // Positiv und damit schaerfer als drei Gegenproben: TEXT.dauerhaft aus
    // src/lib/errors.ts:55 ist der EINZIGE zulaessige Satz hier. Eine zu weit
    // gefasste Bedingung ("jeder Fehler wird auf 23505 abgebildet") faellt
    // damit ebenso auf wie ein vierter, neu erfundener Wortlaut.
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await speichereArtikel(client, EINGABE_VOLLSTAENDIG).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

describe('loescheArtikel', () => {
  it('ruft artikel_loeschen mit der Kennung auf und wirft nicht bei Erfolg', async () => {
    const { client, protokoll } = fakeClient({
      data: { artikel_id: ARTIKEL_ID, geloescht: true },
      error: null,
      status: 200,
    })

    await expect(loescheArtikel(client, ARTIKEL_ID)).resolves.toBeUndefined()

    expect(protokoll.rpcName).toBe('artikel_loeschen')
    expect(protokoll.rpcArgs).toEqual({ p_artikel_id: ARTIKEL_ID })
  })

  it('reicht SK072 unveraendert weiter (bereits verkauft oder gebucht)', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message:
          'Von diesem Getränk wurde bereits verkauft oder gebucht. Es kann nicht gelöscht, aber deaktiviert werden.',
        code: 'SK072',
      },
      status: 400,
    })

    const fehler = await loescheArtikel(client, ARTIKEL_ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Von diesem Getränk wurde bereits verkauft oder gebucht. Es kann nicht gelöscht, aber deaktiviert werden.',
    )
    expect((fehler as AppError).code).toBe('SK072')
  })

  it('reicht SK071 unveraendert weiter (Artikel unbekannt)', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.',
        code: 'SK071',
      },
      status: 400,
    })

    const fehler = await loescheArtikel(client, ARTIKEL_ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.',
    )
    expect((fehler as AppError).code).toBe('SK071')
  })

  it('wirft einen AppError bei einem unerwarteten Fehler, ohne den SK072-Wortlaut zu zeigen', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for function artikel_loeschen', code: '42501' },
      status: 403,
    })

    const fehler = await loescheArtikel(client, ARTIKEL_ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    // Positiv statt "nicht der SK072-Satz": TEXT.dauerhaft aus
    // src/lib/errors.ts:55.
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await loescheArtikel(client, ARTIKEL_ID).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})
