import { describe, expect, it } from 'vitest'
import type { Einheit } from '../typen'
import { FIXTUREN } from './fixtures'
import { leseZettel } from './lesen'
import {
  leergutCent,
  merkAuftrag,
  offenSatz,
  SAMMEL_SATZ,
  sammelName,
  ohneListe,
  pfandOhneZeile,
  pruefReducer,
  restware,
  sammelAngebot,
  sperrgruende,
  startZustand,
  uebernahmeZeilen,
  vomZettelUebernommen,
  zeilenStatus,
} from './pruefen'
import type { PruefAktion, PruefZustand } from './pruefen'
import type { GelesenerZettel, GemerkteZuordnung, ZettelGetraenk, ZettelLieferant, ZettelPosten } from './typen'
import { SPERRSATZ, uebernimm } from './uebernahme'
import type { Uebernahme, UebernahmeSperre } from './uebernahme'
import { leseZettelMitVorlagen } from './wahl'

// Die Saetze stehen hier woertlich (Global Constraints), nicht aus pruefen.ts
// importiert: Der Test soll merken, wenn sich ein Bildschirmsatz verschiebt.
const S_LIEFERANT = 'Bitte ein Geschäft wählen.'
const S_OFFEN = 'Bitte jede nicht zugeordnete Zeile einem Getränk zuordnen oder weglassen.'
const S_ANZAHL = 'Bitte in jeder erkannten Zeile die Anzahl als ganze Zahl eintragen.'
const S_PREIS = 'Bitte in jeder erkannten Zeile den Preis eintragen.'
const S_PACKUNG = 'Bitte bei jeder Packung die Flaschen je Packung als ganze Zahl eintragen.'
const H_LADEN = 'Gemerkt wird diesmal nichts, weil die gemerkten Zuordnungen nicht geladen werden konnten.'
const H_KONFLIKT = 'Zwei Zeilen mit gleichem Text sind verschieden zugeordnet und werden deshalb nicht gemerkt.'

// g1 aktiv mit Kastengroesse 24, g2 aktiv mit Kastengroesse 1, g9 inaktiv.
const G1: ZettelGetraenk = { id: 'g1', bezeichnung: 'Pils', groesse: '0,5 l', gebindeGroesse: 24, aktiv: true, glaeserJeFlasche: 1 }
const G2: ZettelGetraenk = { id: 'g2', bezeichnung: 'Mineralwasser still', groesse: '1,5 l', gebindeGroesse: 1, aktiv: true, glaeserJeFlasche: 1 }
const G9: ZettelGetraenk = { id: 'g9', bezeichnung: 'Alte Brause', groesse: null, gebindeGroesse: 12, aktiv: false, glaeserJeFlasche: 1 }
const GETRAENKE: readonly ZettelGetraenk[] = [G1, G2, G9]
const KASTENGROESSEN = new Map(GETRAENKE.map((g) => [g.id, g.gebindeGroesse]))

const KASTEN: Einheit = { art: 'kasten' }
const FLASCHE: Einheit = { art: 'flasche' }
const packung = (groesse: number | null): Einheit => ({ art: 'packung', groesse })

const zettel = (...zeilen: string[]): GelesenerZettel => leseZettel(zeilen.join('\n'))

const LIDL = leseZettel(FIXTUREN['lidl-2018'])
const LIDL_SCHLUESSEL = ['milchmischgetrank', 'biohaferdrink', 'jacobskrankraftig', 'mineralwasserstill']
// Ruling 9: Wasser ist der zweite Warenposten (Index 1), traegt aber nr 2.
const MIT_COUPON = zettel('EUR', 'Cola 0,99', 'Pfand 0,25', 'Wasser 0,49', 'Coupon -0,50', 'Summe 1,23')
const COLA_RABATT = zettel('EUR', 'Cola 2,97', '3 x 0,99', 'Rabatt -0,25', 'Summe 2,72')
const ZWEIMAL_COLA = zettel('EUR', 'Cola 0,99', 'Cola 0,99', 'Summe 1,98')

const gemerkt = (schluessel: string, artikelId: string | null, gebindeGroesse: number | null): GemerkteZuordnung => ({
  schluessel,
  zetteltext: schluessel,
  artikelId,
  gebindeGroesse,
  geaendertAm: '2026-11-20T10:00:00+01:00',
  geaendertVon: 'Anna',
})

const anwenden = (
  lieferantId: string,
  zuordnungen: GemerkteZuordnung[],
  schluessel: (string | null)[] = LIDL_SCHLUESSEL,
): PruefAktion => ({ art: 'zuordnungenAnwenden', lieferantId, antwort: { schluessel, zuordnungen }, getraenke: GETRAENKE })

const waehle = (nr: number, artikelId: string, einheitVorgabe: Einheit = KASTEN, eingeschenkt = false): PruefAktion => ({
  art: 'getraenkWaehlen',
  nr,
  artikelId,
  einheitVorgabe,
  eingeschenkt,
})

const start = (z: GelesenerZettel = LIDL, lieferantId = 'l1'): PruefZustand =>
  startZustand(z, { lieferantId, lieferdatum: '2026-11-26' }, [])

const fuehreAus = (zustand: PruefZustand, ...aktionen: PruefAktion[]): PruefZustand => aktionen.reduce(pruefReducer, zustand)

const mitSperren = (sperren: UebernahmeSperre[]): Uebernahme => ({
  positionen: [],
  texte: {},
  naechsteZeile: 1,
  zusammenfassungen: [],
  sperren,
  zeilenVomZettel: 0,
  uebernommenCent: 0,
  uebernommenPfandCent: 0,
})
const OHNE_SPERRE = mitSperren([])

const LEERES_FORMULAR = { positionen: [], texte: {}, naechsteZeile: 1 }

describe('startZustand', () => {
  it('lidl-2018: Datum vom Zettel, je Warenposten eine Wahl mit Anzahl und Preis aus der Menge', () => {
    const z = startZustand(LIDL, { lieferantId: '', lieferdatum: '2026-11-26' }, [])
    expect(z.lieferantId).toBe('')
    expect(z.lieferantAusKopf).toBe(false)
    expect(z.lieferdatum).toBe('2018-02-16')
    expect(z.datumVomZettel).toBe(true)
    expect(z.zuordnungen).toBeNull()
    expect(z.vonHandGeaendert).toBe(false)
    expect(z.zeilen.map((w) => w.nr)).toEqual([0, 1, 2, 3])
    expect([z.zeilen[2]?.anzahlText, z.zeilen[2]?.preisText]).toEqual(['2', '3,99'])
    expect(z.zeilen[0]).toEqual({
      nr: 0,
      schluessel: null,
      artikelId: null,
      weggelassen: false,
      herkunft: null,
      einheit: KASTEN,
      einheitVonHand: false,
      anzahlText: '1',
      preisText: '0,49',
      preisFehler: null,
      packungText: '',
      merken: true,
      korrekturAngenommen: false,
      korrektur: null,
      packungsvorschlag: null,
      sammelWeggelassen: false,
    })
  })

  const HOFFMANN: ZettelLieferant[] = [{ id: 'l1', name: 'Hoffmann', aktiv: true }]

  it('der Lieferant aus dem Formular geht dem Kopf vor', () => {
    const z = startZustand(leseZettel(FIXTUREN['hoffmann-rechts']), { lieferantId: 'l9', lieferdatum: '2026-11-26' }, HOFFMANN)
    expect(z.lieferantId).toBe('l9')
    expect(z.lieferantAusKopf).toBe(false)
  })

  describe('mit Vorlage (E-P5)', () => {
    const HAUS: ZettelLieferant = { id: 'l3', name: 'Getränkehaus Friesack', aktiv: true }
    const LAND: ZettelLieferant = { id: 'l4', name: 'Getränkeland Friesack', aktiv: true }
    const start = (fixture: keyof typeof FIXTUREN, ls: ZettelLieferant[], lieferantId = '') =>
      startZustand(leseZettelMitVorlagen(FIXTUREN[fixture]), { lieferantId, lieferdatum: '2026-11-26' }, ls)

    it('waehlt den Lieferanten der Vorlage', () => {
      const z = start('getraenkehaus-app-1050', [HAUS, LAND])
      expect(z.lieferantId).toBe('l3')
      expect(z.lieferantAusKopf).toBe(true)
    })

    it.each([
      ['getraenkehaus-sauber', [LAND]],
      ['getraenkeland-sauber', [HAUS]],
      ['getraenkehaus-app-1050', [{ id: 'l1', name: 'Getränke Müller', aktiv: true }]],
    ] as const)('%s: kein Vorschlag aus dem Kopf, wenn kein Lieferant zur Vorlage passt', (fixture, ls) => {
      const z = start(fixture, [...ls])
      expect(z.lieferantId).toBe('')
      expect(z.lieferantAusKopf).toBe(false)
    })

    it('erkannte Vorlage, aber allgemeines Ergebnis gewaehlt: kein Kopfvorschlag (I-1)', () => {
      const z = start('getraenkehaus-sauber', [LAND])
      expect(z.lieferantId).toBe('')
      expect(z.lieferantAusKopf).toBe(false)
      const allgemein = { ...leseZettelMitVorlagen(FIXTUREN['getraenkehaus-sauber']), vorlage: null, geschaeft: 'getraenkehaus-friesack' }
      expect(startZustand(allgemein, { lieferantId: '', lieferdatum: '2026-11-26' }, [LAND]).lieferantId).toBe('')
      expect(startZustand(allgemein, { lieferantId: '', lieferdatum: '2026-11-26' }, [HAUS, LAND]).lieferantId).toBe('l3')
    })

    it('ohne Vorlage gilt der Kopfvorschlag wie bisher', () => {
      expect(start('lidl-2018', [{ id: 'l7', name: 'Heegermühlerstr. 1', aktiv: true }]).lieferantId).toBe('l7')
    })

    it('der Lieferant aus dem Formular geht der Vorlage vor', () => {
      expect(start('getraenkehaus-app-1050', [HAUS, LAND], 'l9').lieferantId).toBe('l9')
    })
  })

  it('hoffmann-rechts: Lieferant aus dem Kopf, Datum aus dem Formular', () => {
    const z = startZustand(leseZettel(FIXTUREN['hoffmann-rechts']), { lieferantId: '', lieferdatum: '2026-11-26' }, HOFFMANN)
    expect(z.lieferantId).toBe('l1')
    expect(z.lieferantAusKopf).toBe(true)
    expect(z.lieferdatum).toBe('2026-11-26')
    expect(z.datumVomZettel).toBe(false)
  })

  it('hoffmann-links: die Korrektur aus der Mengenzeile reist in der Wahl mit', () => {
    const z = start(leseZettel(FIXTUREN['hoffmann-links']))
    expect(z.zeilen[0]).toMatchObject({
      anzahlText: '1',
      preisText: '50,95',
      korrektur: { betragCent: 5995, anzahl: 5, einzelCent: 1199 },
    })
  })
})

describe('zuordnungenAnwenden', () => {
  const ANTWORT_LIDL = [gemerkt('milchmischgetrank', null, null), gemerkt('mineralwasserstill', 'g2', 1)]

  it('eine Antwort fuer einen anderen Lieferanten gibt denselben Zustand zurueck (Review Focus 5)', () => {
    const zustand = start(LIDL, 'l2')
    expect(pruefReducer(zustand, anwenden('l1', ANTWORT_LIDL))).toBe(zustand)
  })

  it('setzt Schluessel, weggelassen und Getraenk aus den gemerkten Zuordnungen', () => {
    const z = fuehreAus(start(), anwenden('l1', ANTWORT_LIDL))
    expect(z.zeilen.map((w) => w.schluessel)).toEqual(LIDL_SCHLUESSEL)
    expect(z.zeilen[0]).toMatchObject({ weggelassen: true, artikelId: null, herkunft: 'gemerkt' })
    expect(z.zeilen[3]).toMatchObject({ artikelId: 'g2', einheit: FLASCHE, herkunft: 'gemerkt', weggelassen: false })
    expect(z.zeilen.map(zeilenStatus)).toEqual(['weggelassen', 'offen', 'offen', 'erkannt'])
    expect(z.zuordnungen).toEqual({ lieferantId: 'l1', antwort: { schluessel: LIDL_SCHLUESSEL, zuordnungen: ANTWORT_LIDL } })
  })

  it('eine Wahl von Hand bleibt stehen', () => {
    const z = fuehreAus(start(), waehle(3, 'g1'), anwenden('l1', ANTWORT_LIDL))
    expect(z.zeilen[3]).toMatchObject({ artikelId: 'g1', einheit: KASTEN, herkunft: 'hand', schluessel: 'mineralwasserstill' })
  })

  it('ein inaktives oder unbekanntes Getraenk bleibt offen', () => {
    const z = fuehreAus(start(), anwenden('l1', [gemerkt('mineralwasserstill', 'g9', 1), gemerkt('biohaferdrink', 'g404', null)]))
    expect(z.zeilen[3]).toMatchObject({ artikelId: null, weggelassen: false, herkunft: null })
    expect(z.zeilen[1]).toMatchObject({ artikelId: null, weggelassen: false, herkunft: null })
    expect(z.zeilen.map(zeilenStatus)).toEqual(['offen', 'offen', 'offen', 'offen'])
  })

  it('eine Einheit von Hand bleibt, das Getraenk kommt trotzdem', () => {
    const z = fuehreAus(start(), { art: 'einheitSetzen', nr: 3, einheit: packung(6) }, anwenden('l1', ANTWORT_LIDL))
    expect(z.zeilen[3]).toMatchObject({ artikelId: 'g2', einheit: packung(6), einheitVonHand: true, herkunft: 'gemerkt' })
  })

  it('eine gemerkte Packung setzt auch den Packungstext (Ruling 3)', () => {
    const z = fuehreAus(start(), anwenden('l1', [gemerkt('jacobskrankraftig', 'g1', 6)]))
    expect(z.zeilen[2]).toMatchObject({ artikelId: 'g1', einheit: packung(6), packungText: '6' })
  })

  it('eine zweite Antwort desselben Lieferanten rechnet neu, statt aufzuhaeufen', () => {
    const einmal = fuehreAus(start(), anwenden('l1', ANTWORT_LIDL))
    expect(pruefReducer(einmal, anwenden('l1', ANTWORT_LIDL))).toEqual(einmal)
    const danach = pruefReducer(einmal, anwenden('l1', [gemerkt('milchmischgetrank', null, null)]))
    expect(danach.zeilen[3]).toMatchObject({ artikelId: null, herkunft: null })
    expect(zeilenStatus(danach.zeilen[3] ?? fehlt())).toBe('offen')
  })

  it('aendert vonHandGeaendert nicht (Ruling 11)', () => {
    expect(fuehreAus(start(), anwenden('l1', ANTWORT_LIDL)).vonHandGeaendert).toBe(false)
  })

  // Spez 3.78: Ein Kasten, gemerkt, als Goldkrone noch 6 Flaschen je Karton
  // hatte, waere seit der Umstellung auf eingeschenkt (Kasten 1) still eine
  // Flasche: 16 statt 96 Glaeser zum Kartonpreis je Flasche. Die Zeile nimmt
  // dort die Vorgabe aus ihrem Text; „Merken“ schreibt die Packung darueber.
  describe('gemerkter Kasten an einem eingeschenkten Getraenk (Spez 3.78)', () => {
    const GK: ZettelGetraenk = { id: 'gk', bezeichnung: 'Goldkrone', groesse: '0,7 l', gebindeGroesse: 1, aktiv: true, glaeserJeFlasche: 16 }
    const MIT_GK: readonly ZettelGetraenk[] = [...GETRAENKE, GK]
    const ZWEI_ZEILEN = zettel('EUR', 'Goldkrone 6er Karton 59,94', 'Goldkrone 0,7l 9,99', 'Summe 69,93')
    const mitGk = (zuordnungen: GemerkteZuordnung[]): PruefAktion => ({
      art: 'zuordnungenAnwenden',
      lieferantId: 'l1',
      antwort: { schluessel: ['karton', 'flasche'], zuordnungen },
      getraenke: MIT_GK,
    })

    it('faellt auf den Zeilentext zurueck: Packung 6 beim Karton, sonst Flasche', () => {
      const z = fuehreAus(start(ZWEI_ZEILEN), mitGk([gemerkt('karton', 'gk', null), gemerkt('flasche', 'gk', null)]))
      expect(z.zeilen[0]).toMatchObject({ artikelId: 'gk', herkunft: 'gemerkt', einheit: packung(6), packungText: '6', einheitVonHand: false })
      expect(z.zeilen[1]).toMatchObject({ artikelId: 'gk', herkunft: 'gemerkt', einheit: FLASCHE })
      expect(merkAuftrag(z, ZWEI_ZEILEN, MIT_GK, false).auftrag?.merken).toEqual([
        { zetteltext: 'Goldkrone 6er Karton', artikelId: 'gk', gebindeGroesse: 6 },
      ])
    })

    it('eine gemerkte Packung bleibt die gemerkte Packung', () => {
      const z = fuehreAus(start(ZWEI_ZEILEN), mitGk([gemerkt('karton', 'gk', 4)]))
      expect(z.zeilen[0]).toMatchObject({ artikelId: 'gk', einheit: packung(4), packungText: '4' })
    })

    it('an einem ganzen Getraenk bleibt der gemerkte Kasten Kasten', () => {
      const z = fuehreAus(start(ZWEI_ZEILEN), mitGk([gemerkt('karton', 'g1', null)]))
      expect(z.zeilen[0]).toMatchObject({ artikelId: 'g1', einheit: KASTEN })
    })
  })

  it('ordnet Schluessel nach Position und Aktionen nach nr (Wasser: Index 1, nr 2)', () => {
    const z = fuehreAus(start(MIT_COUPON), anwenden('l1', [gemerkt('wasser', 'g2', 1)], ['cola', 'wasser']))
    expect(z.zeilen.map((w) => [w.nr, w.schluessel, w.artikelId])).toEqual([[0, 'cola', null], [2, 'wasser', 'g2']])
    const weg = pruefReducer(z, { art: 'weglassen', nr: 2 })
    expect(weg.zeilen.map(zeilenStatus)).toEqual(['offen', 'weggelassen'])
  })
})

// Spez 3.78: Ein Kasten von Hand weicht beim Wechsel auf ein eingeschenktes
// Getraenk der Vorgabe aus dem Zeilentext, wie ein gemerkter Kasten. Sonst
// erschiene er als „Flaschen“ mit denselben Zahlen (16 statt 96 Glaeser), und
// die Wahl der Einheit fehlt dort. Flasche und Packung von Hand bleiben.
describe('getraenkWaehlen auf ein eingeschenktes Getraenk (Spez 3.78)', () => {
  const KARTON = zettel('EUR', 'Goldkrone 6er Karton 59,94', 'Summe 59,94')
  const nr = start(KARTON).zeilen[0]?.nr ?? fehlt()
  const nachHand = (einheit: Einheit) =>
    fuehreAus(start(KARTON), waehle(nr, 'g1'), { art: 'einheitSetzen', nr, einheit })

  it('ein Kasten von Hand nimmt die Vorgabe aus dem Zeilentext', () => {
    const z = pruefReducer(nachHand(KASTEN), waehle(nr, 'gk', packung(6), true))
    expect(z.zeilen[0]).toMatchObject({ artikelId: 'gk', einheit: packung(6), packungText: '6', einheitVonHand: false, herkunft: 'hand' })
  })

  it('eine Packung oder Flasche von Hand bleibt', () => {
    expect(pruefReducer(nachHand(packung(4)), waehle(nr, 'gk', packung(6), true)).zeilen[0]).toMatchObject({
      einheit: packung(4),
      einheitVonHand: true,
    })
    expect(pruefReducer(nachHand(FLASCHE), waehle(nr, 'gk', packung(6), true)).zeilen[0]).toMatchObject({
      einheit: FLASCHE,
      einheitVonHand: true,
    })
  })

  it('beim Wechsel auf ein ganzes Getraenk bleibt der Kasten von Hand', () => {
    expect(pruefReducer(nachHand(KASTEN), waehle(nr, 'g2', FLASCHE, false)).zeilen[0]).toMatchObject({
      artikelId: 'g2',
      einheit: KASTEN,
      einheitVonHand: true,
    })
  })
})

describe('lieferantWaehlen', () => {
  it('wirft gemerkte Wahlen zurueck auf Offen und behaelt die von Hand', () => {
    const vorher = fuehreAus(
      start(),
      anwenden('l1', [gemerkt('milchmischgetrank', null, null), gemerkt('mineralwasserstill', 'g2', 1)]),
      waehle(1, 'g1'),
    )
    const z = pruefReducer(vorher, { art: 'lieferantWaehlen', lieferantId: 'l2' })
    expect(z.lieferantId).toBe('l2')
    expect(z.zuordnungen).toBeNull()
    expect(z.zeilen.map(zeilenStatus)).toEqual(['offen', 'erkannt', 'offen', 'offen'])
    expect(z.zeilen[0]).toMatchObject({ artikelId: null, weggelassen: false, herkunft: null })
    expect(z.zeilen[3]).toMatchObject({ artikelId: null, weggelassen: false, herkunft: null })
    expect(z.zeilen[1]).toMatchObject({ artikelId: 'g1', herkunft: 'hand' })
    expect(z.vonHandGeaendert).toBe(true)
  })

  it('Endabnahme F5: ein bei A abgewaehltes „Merken“ steht nach dem Wechsel zu B wieder vorgewaehlt', () => {
    const beiA = fuehreAus(start(), anwenden('l1', [gemerkt('mineralwasserstill', 'g2', 1)]), { art: 'merkenUmschalten', nr: 3 })
    expect(beiA.zeilen[3]).toMatchObject({ artikelId: 'g2', herkunft: 'gemerkt', merken: false })
    const beiB = fuehreAus(
      beiA,
      { art: 'lieferantWaehlen', lieferantId: 'l2' },
      anwenden('l2', [gemerkt('mineralwasserstill', 'g2', 1)]),
    )
    expect(beiB.zeilen[3]).toMatchObject({ artikelId: 'g2', herkunft: 'gemerkt', merken: true })
  })

  it('derselbe Lieferant gibt denselben Zustand zurueck (Ruling 4)', () => {
    const zustand = fuehreAus(start(), anwenden('l1', []))
    expect(pruefReducer(zustand, { art: 'lieferantWaehlen', lieferantId: 'l1' })).toBe(zustand)
  })

  it('nimmt „aus dem Kopf“ zurueck (Ruling 4)', () => {
    const kopf = startZustand(
      leseZettel(FIXTUREN['hoffmann-rechts']),
      { lieferantId: '', lieferdatum: '2026-11-26' },
      [{ id: 'l1', name: 'Hoffmann', aktiv: true }],
    )
    expect(pruefReducer(kopf, { art: 'lieferantWaehlen', lieferantId: 'l2' }).lieferantAusKopf).toBe(false)
  })

  it('A, dann B gewaehlt: B wird angewendet, die spaetere Antwort fuer A nicht (Review Focus 5)', () => {
    const z = fuehreAus(
      start(LIDL, ''),
      { art: 'lieferantWaehlen', lieferantId: 'l1' },
      { art: 'lieferantWaehlen', lieferantId: 'l2' },
      anwenden('l2', [gemerkt('mineralwasserstill', 'g2', 1)]),
      anwenden('l1', [gemerkt('mineralwasserstill', 'g1', null)]),
    )
    expect(z.zeilen[3]).toMatchObject({ artikelId: 'g2', herkunft: 'gemerkt' })
    expect(z.zuordnungen?.lieferantId).toBe('l2')
  })
})

describe('Sammel-Weglassen, spaeter neu bewertet (Task-16-Ruling 11)', () => {
  const G2_WASSER = gemerkt('mineralwasserstill', 'g2', 1)

  it('Weg 1: ohne Lieferant weggelassen, dann l1 gewaehlt; die Antwort wendet das gespeicherte Getraenk an', () => {
    const z = fuehreAus(
      start(LIDL, ''),
      { art: 'offeneWeglassen' },
      { art: 'lieferantWaehlen', lieferantId: 'l1' },
      anwenden('l1', [G2_WASSER]),
    )
    expect(z.zeilen.map(zeilenStatus)).toEqual(['weggelassen', 'weggelassen', 'weggelassen', 'erkannt'])
    expect(z.zeilen[3]).toMatchObject({ artikelId: 'g2', einheit: FLASCHE, herkunft: 'gemerkt', sammelWeggelassen: false })
    expect(z.zeilen[0]).toMatchObject({ weggelassen: true, herkunft: null, sammelWeggelassen: true })
    // Gemerkt wird das Weglassen der drei uebrigen, die gespeicherte Zuordnung bleibt unberuehrt.
    expect(merkAuftrag(z, LIDL, GETRAENKE, false).auftrag).toEqual({
      merken: [
        { zetteltext: 'Milchmischgetränk', artikelId: null, gebindeGroesse: null },
        { zetteltext: 'Bio Haferdrink', artikelId: null, gebindeGroesse: null },
        { zetteltext: 'Jacobs Krän. Kräftig', artikelId: null, gebindeGroesse: null },
      ],
      vergessen: [],
    })
  })

  it('Weg 1: ein gespeichertes „immer weglassen“ wird zu „gemerkt“', () => {
    const z = fuehreAus(
      start(LIDL, ''),
      { art: 'offeneWeglassen' },
      { art: 'lieferantWaehlen', lieferantId: 'l1' },
      anwenden('l1', [gemerkt('milchmischgetrank', null, null)]),
    )
    expect(z.zeilen[0]).toMatchObject({ weggelassen: true, artikelId: null, herkunft: 'gemerkt', sammelWeggelassen: false })
  })

  it('Weg 2: bei A weggelassen, Wechsel zu B; die Antwort von B wird angewendet', () => {
    const gewechselt = fuehreAus(start(LIDL, 'l1'), { art: 'offeneWeglassen' }, { art: 'lieferantWaehlen', lieferantId: 'l2' })
    // Der Wechsel laesst die Sammel-Zeilen weggelassen; bewertet werden sie von der Antwort.
    expect(gewechselt.zeilen.map(zeilenStatus)).toEqual(['weggelassen', 'weggelassen', 'weggelassen', 'weggelassen'])
    const z = pruefReducer(gewechselt, anwenden('l2', [G2_WASSER]))
    expect(z.zeilen[3]).toMatchObject({ artikelId: 'g2', herkunft: 'gemerkt', sammelWeggelassen: false })
    expect(z.zeilen.map(zeilenStatus)).toEqual(['weggelassen', 'weggelassen', 'weggelassen', 'erkannt'])
  })

  it('ohne Treffer oder mit inaktivem Getraenk bleibt die Zeile weggelassen, nicht offen', () => {
    const z = fuehreAus(
      start(LIDL, ''),
      { art: 'offeneWeglassen' },
      { art: 'lieferantWaehlen', lieferantId: 'l1' },
      anwenden('l1', [gemerkt('mineralwasserstill', 'g9', 1)]),
    )
    expect(z.zeilen.map(zeilenStatus)).toEqual(['weggelassen', 'weggelassen', 'weggelassen', 'weggelassen'])
    expect(z.zeilen[3]).toMatchObject({ sammelWeggelassen: true, herkunft: null, schluessel: 'mineralwasserstill' })
  })

  it('„Weggelassene wieder aufnehmen“ macht nur die Sammel-Zeilen offen, nicht die gemerkten (Spez 3.39)', () => {
    const z = fuehreAus(
      start(LIDL, ''),
      { art: 'offeneWeglassen' },
      { art: 'lieferantWaehlen', lieferantId: 'l1' },
      anwenden('l1', [gemerkt('milchmischgetrank', null, null)]),
      { art: 'weggelasseneAufnehmen' },
    )
    expect(z.zeilen.map(zeilenStatus)).toEqual(['weggelassen', 'offen', 'offen', 'offen'])
    expect(z.zeilen[0]).toMatchObject({ herkunft: 'gemerkt' })
    expect(z.zeilen.some((wahl) => wahl.sammelWeggelassen)).toBe(false)
    expect(z.vonHandGeaendert).toBe(true)
  })

  it('„Merken“ an einer Sammel-Zeile macht sie zur Wahl von Hand; der Rückweg holt sie nicht (Spez 3.39)', () => {
    const anfang = start(LIDL, '')
    const nr = anfang.zeilen[0]!.nr
    const z = fuehreAus(anfang, { art: 'offeneWeglassen' }, { art: 'merkenUmschalten', nr }, { art: 'weggelasseneAufnehmen' })
    expect(z.zeilen.map(zeilenStatus)).toEqual(['weggelassen', 'offen', 'offen', 'offen'])
    expect(z.zeilen[0]).toMatchObject({ merken: false, herkunft: 'hand', sammelWeggelassen: false })
    // Ein zweites Sammel-Weglassen laesst die Abwahl stehen: gelernt wird fuer sie nichts.
    const wieder = pruefReducer(z, { art: 'offeneWeglassen' })
    expect(wieder.zeilen[0]).toMatchObject({ merken: false })
  })

  it('sammelAngebot: ab zwei offenen weglassen, dann der Rückweg, sonst nichts (Spez 3.39, 3.48)', () => {
    const anfang = start(LIDL, '')
    expect(sammelAngebot(anfang)).toBe('weglassen')
    const alle = pruefReducer(anfang, { art: 'offeneWeglassen' })
    expect(sammelAngebot(alle)).toBe('aufnehmen')
    // Eine offene Zeile allein bekommt keinen Sammelknopf (Spez 3.48); der Rueckweg bleibt.
    const eine = pruefReducer(alle, { art: 'wiederAufnehmen', nr: alle.zeilen[0]!.nr })
    expect(sammelAngebot(eine)).toBe('aufnehmen')
    expect(sammelAngebot(pruefReducer(eine, { art: 'wiederAufnehmen', nr: alle.zeilen[1]!.nr }))).toBe('weglassen')
    // Ohne Sammel-Zeilen und mit nur einer offenen: gar kein Knopf.
    const bisAufEine = anfang.zeilen.slice(1).reduce((z, wahl) => pruefReducer(z, { art: 'weglassen', nr: wahl.nr }), anfang)
    expect(sammelAngebot(bisAufEine)).toBeNull()
    const vonHand = alle.zeilen.reduce((z, wahl) => pruefReducer(z, { art: 'weglassen', nr: wahl.nr }), anfang)
    expect(sammelAngebot(vonHand)).toBeNull()
  })

  it('eine Einzelaktion macht die Zeile „von Hand“; danach wendet keine Antwort mehr an', () => {
    const z = fuehreAus(
      start(LIDL, ''),
      { art: 'offeneWeglassen' },
      { art: 'wiederAufnehmen', nr: 3 },
      { art: 'weglassen', nr: 3 },
      { art: 'lieferantWaehlen', lieferantId: 'l1' },
      anwenden('l1', [G2_WASSER]),
    )
    expect(z.zeilen[3]).toMatchObject({ weggelassen: true, artikelId: null, herkunft: 'hand', sammelWeggelassen: false })
    // „Weglassen“ direkt auf der Sammel-Zeile ist ebenfalls eine Wahl von Hand.
    const weg = fuehreAus(start(LIDL, ''), { art: 'offeneWeglassen' }, { art: 'weglassen', nr: 3 })
    expect(weg.zeilen[3]).toMatchObject({ weggelassen: true, herkunft: 'hand', sammelWeggelassen: false })
    const gewaehlt = fuehreAus(start(LIDL, ''), { art: 'offeneWeglassen' }, waehle(3, 'g1'))
    expect(gewaehlt.zeilen[3]).toMatchObject({ artikelId: 'g1', weggelassen: false, herkunft: 'hand', sammelWeggelassen: false })
  })
})

describe('weitere Aktionen', () => {
  it('lieferdatumSetzen nimmt „vom Zettel“ zurueck; dasselbe Datum aendert nichts', () => {
    const zustand = start()
    const z = pruefReducer(zustand, { art: 'lieferdatumSetzen', datum: '2018-02-17' })
    expect([z.lieferdatum, z.datumVomZettel, z.vonHandGeaendert]).toEqual(['2018-02-17', false, true])
    expect(pruefReducer(zustand, { art: 'lieferdatumSetzen', datum: '2018-02-16' })).toBe(zustand)
  })

  it('getraenkWaehlen: von Hand, Einheit aus der Vorgabe, eine Packung auch im Packungstext', () => {
    const z = fuehreAus(start(), waehle(2, 'g1', packung(20)))
    expect(z.zeilen[2]).toMatchObject({ artikelId: 'g1', herkunft: 'hand', einheit: packung(20), packungText: '20', einheitVonHand: false })
  })

  it('getraenkWaehlen behaelt eine Einheit von Hand', () => {
    const z = fuehreAus(start(), { art: 'einheitSetzen', nr: 2, einheit: FLASCHE }, waehle(2, 'g1', KASTEN))
    expect(z.zeilen[2]).toMatchObject({ artikelId: 'g1', einheit: FLASCHE, einheitVonHand: true })
  })

  it('getraenkWaehlen auf einer weggelassenen Zeile nimmt sie wieder auf', () => {
    const z = fuehreAus(start(), { art: 'weglassen', nr: 0 }, waehle(0, 'g1'))
    expect(zeilenStatus(z.zeilen[0] ?? fehlt())).toBe('erkannt')
  })

  it('weglassen behaelt das Getraenk, wiederAufnehmen macht die Zeile wieder „Erkannt“ (Ruling 2)', () => {
    const weg = fuehreAus(start(), waehle(3, 'g2', FLASCHE), { art: 'weglassen', nr: 3 })
    expect(weg.zeilen[3]).toMatchObject({ artikelId: 'g2', weggelassen: true, herkunft: 'hand' })
    const wieder = pruefReducer(weg, { art: 'wiederAufnehmen', nr: 3 })
    expect(wieder.zeilen[3]).toMatchObject({ artikelId: 'g2', weggelassen: false, herkunft: 'hand' })
    expect(zeilenStatus(wieder.zeilen[3] ?? fehlt())).toBe('erkannt')
  })

  it('weglassen und wiederAufnehmen setzen „von Hand“, auch auf einer gemerkten Zeile (Ruling 2)', () => {
    const gemerktWeg = fuehreAus(start(), anwenden('l1', [gemerkt('milchmischgetrank', null, null), gemerkt('mineralwasserstill', 'g2', 1)]))
    const wieder = pruefReducer(gemerktWeg, { art: 'wiederAufnehmen', nr: 0 })
    expect(wieder.zeilen[0]).toMatchObject({ artikelId: null, weggelassen: false, herkunft: 'hand' })
    expect(zeilenStatus(wieder.zeilen[0] ?? fehlt())).toBe('offen')
    const weg = pruefReducer(gemerktWeg, { art: 'weglassen', nr: 3 })
    expect(weg.zeilen[3]).toMatchObject({ artikelId: 'g2', weggelassen: true, herkunft: 'hand' })
  })

  it('offeneWeglassen laesst alle offenen weg und laesst erkannte stehen', () => {
    const vorher = fuehreAus(start(), waehle(1, 'g1'))
    const z = pruefReducer(vorher, { art: 'offeneWeglassen' })
    expect(z.zeilen.map(zeilenStatus)).toEqual(['weggelassen', 'erkannt', 'weggelassen', 'weggelassen'])
    expect(z.zeilen[1]).toBe(vorher.zeilen[1])
    expect(z.zeilen[0]).toMatchObject({ herkunft: null, sammelWeggelassen: true })
    expect(z.vonHandGeaendert).toBe(true)
    expect(pruefReducer(z, { art: 'offeneWeglassen' })).toBe(z)
  })

  it('einheitSetzen: von Hand; eine Packung mit Groesse setzt den Packungstext, ohne Groesse bleibt er', () => {
    const z = fuehreAus(start(), waehle(2, 'g1'), { art: 'einheitSetzen', nr: 2, einheit: packung(12) })
    expect(z.zeilen[2]).toMatchObject({ einheit: packung(12), packungText: '12', einheitVonHand: true })
    const getippt = fuehreAus(z, { art: 'packungText', nr: 2, text: 'x' }, { art: 'einheitSetzen', nr: 2, einheit: FLASCHE })
    expect(getippt.zeilen[2]).toMatchObject({ einheit: FLASCHE, packungText: 'x' })
    const zurueck = pruefReducer(getippt, { art: 'einheitSetzen', nr: 2, einheit: packung(null) })
    expect(zurueck.zeilen[2]).toMatchObject({ einheit: packung(null), packungText: 'x' })
  })

  it('packungText liest die Groesse getrimmt und zaehlt als Einheit von Hand; ohne Packung nur der Text', () => {
    const z = fuehreAus(start(), waehle(2, 'g1', packung(20)), { art: 'packungText', nr: 2, text: ' 8 ' })
    expect(z.zeilen[2]).toMatchObject({ einheit: packung(8), packungText: ' 8 ', einheitVonHand: true })
    expect(pruefReducer(z, { art: 'packungText', nr: 2, text: '8x' }).zeilen[2]?.einheit).toEqual(packung(null))
    const kasten = fuehreAus(start(), waehle(1, 'g1'), { art: 'packungText', nr: 1, text: '6' })
    expect(kasten.zeilen[1]).toMatchObject({ einheit: KASTEN, packungText: '6', einheitVonHand: false })
  })

  it('anzahlText, preisText, preisFehler und merkenUmschalten', () => {
    const z = fuehreAus(
      start(),
      { art: 'anzahlText', nr: 1, text: '4' },
      { art: 'preisText', nr: 1, text: '1,2x' },
      { art: 'preisFehler', nr: 1, satz: 'Bitte einen Betrag wie 3,50 eingeben.' },
      { art: 'merkenUmschalten', nr: 1 },
    )
    expect(z.zeilen[1]).toMatchObject({
      anzahlText: '4',
      preisText: '1,2x',
      preisFehler: 'Bitte einen Betrag wie 3,50 eingeben.',
      merken: false,
    })
    expect(pruefReducer(z, { art: 'merkenUmschalten', nr: 1 }).zeilen[1]?.merken).toBe(true)
  })

  it('korrekturAnnehmen setzt Anzahl und Preis aus der Mengenzeile', () => {
    const z = fuehreAus(
      start(leseZettel(FIXTUREN['hoffmann-links'])),
      { art: 'preisFehler', nr: 0, satz: 'Bitte einen Betrag wie 3,50 eingeben.' },
      { art: 'korrekturAnnehmen', nr: 0 },
    )
    expect(z.zeilen[0]).toMatchObject({ anzahlText: '5', preisText: '11,99', preisFehler: null, korrekturAngenommen: true })
  })

  it('vonHandGeaendert: nach anzahlText true, eine Aktion ohne Wirkung gibt denselben Zustand (Ruling 11)', () => {
    const zustand = fuehreAus(start(), anwenden('l1', []))
    expect(pruefReducer(zustand, { art: 'anzahlText', nr: 0, text: '2' }).vonHandGeaendert).toBe(true)
    expect(pruefReducer(zustand, { art: 'preisFehler', nr: 0, satz: null })).toBe(zustand)
    expect(pruefReducer(zustand, { art: 'anzahlText', nr: 0, text: '1' })).toBe(zustand)
  })

  it('eine unbekannte Zeile oder eine Korrektur ohne Mengenzeile ist ein Programmierfehler', () => {
    expect(() => pruefReducer(start(), { art: 'weglassen', nr: 4 })).toThrow('zeile unbekannt: 4')
    expect(() => pruefReducer(start(), { art: 'korrekturAnnehmen', nr: 0 })).toThrow('korrektur fehlt: 0')
  })
})

describe('sperrgruende', () => {
  it('ohne Lieferant und mit offener Zeile', () => {
    expect(sperrgruende(start(LIDL, ''), OHNE_SPERRE)).toEqual([S_LIEFERANT, S_OFFEN])
  })

  it('Packung ohne Groesse', () => {
    const z = fuehreAus(start(), { art: 'offeneWeglassen' }, waehle(2, 'g1', packung(null)))
    expect(sperrgruende(z, OHNE_SPERRE)).toEqual([S_PACKUNG])
    expect(uebernahmeZeilen(z, LIDL)).toEqual([])
  })

  it('eine Uebernahmesperre steht mit ihrem Satz am Ende', () => {
    const z = fuehreAus(start(), { art: 'offeneWeglassen' })
    expect(sperrgruende(z, mitSperren(['flaschen']))).toEqual([SPERRSATZ.flaschen])
    expect(SPERRSATZ.flaschen).toBe('Zusammengefasst ergäbe ein Getränk mehr als 9999 Flaschen. Bitte den Einkauf aufteilen.')
  })

  it('Reihenfolge: Lieferant, offen, Packung, Anzahl, Preis, dann die Uebernahmesperren (Ruling 7)', () => {
    const z = fuehreAus(
      start(LIDL, ''),
      waehle(1, 'g1', packung(null)),
      waehle(2, 'g1'),
      { art: 'anzahlText', nr: 2, text: 'x' },
      waehle(3, 'g2', FLASCHE),
      { art: 'preisText', nr: 3, text: '' },
    )
    expect(sperrgruende(z, mitSperren(['flaschen', 'hoechstpreis']))).toEqual([
      S_LIEFERANT,
      S_OFFEN,
      S_PACKUNG,
      S_ANZAHL,
      S_PREIS,
      SPERRSATZ.flaschen,
      SPERRSATZ.hoechstpreis,
    ])
  })

  it('je Zeile nur die erste Luecke, wie in „Einkauf erfassen“', () => {
    const z = fuehreAus(start(), { art: 'offeneWeglassen' }, waehle(2, 'g1', packung(null)), { art: 'anzahlText', nr: 2, text: 'x' })
    expect(sperrgruende(z, OHNE_SPERRE)).toEqual([S_PACKUNG])
  })

  it('alles weggelassen und ein Lieferant: nichts sperrt', () => {
    expect(sperrgruende(fuehreAus(start(), { art: 'offeneWeglassen' }), OHNE_SPERRE)).toEqual([])
  })

  it('Anzahl „x“: die Zeile fehlt in der Uebernahme, der Sperrgrund steht da (Ruling 5)', () => {
    const z = fuehreAus(start(), { art: 'offeneWeglassen' }, waehle(3, 'g2', FLASCHE), { art: 'anzahlText', nr: 3, text: 'x' })
    expect(uebernahmeZeilen(z, LIDL)).toEqual([])
    expect(sperrgruende(z, OHNE_SPERRE)).toEqual([S_ANZAHL])
  })

  it.each([
    ['Anzahl „0“', { art: 'anzahlText', nr: 3, text: '0' }, S_ANZAHL],
    ['Anzahl „-2“', { art: 'anzahlText', nr: 3, text: '-2' }, S_ANZAHL],
    ['Preis „-0,89“', { art: 'preisText', nr: 3, text: '-0,89' }, S_PREIS],
    ['Preis leer', { art: 'preisText', nr: 3, text: '  ' }, S_PREIS],
    ['Packung „0“', { art: 'einheitSetzen', nr: 3, einheit: packung(0) }, S_PACKUNG],
  ] satisfies [string, PruefAktion, string][])('%s: unter der Untergrenze fehlt die Zeile und sperrt (Ruling 13)', (_, aktion, satz) => {
    const z = fuehreAus(start(), { art: 'offeneWeglassen' }, waehle(3, 'g2', FLASCHE), aktion)
    expect(uebernahmeZeilen(z, LIDL)).toEqual([])
    expect(sperrgruende(z, OHNE_SPERRE)).toEqual([satz])
    expect(() => uebernimm(LEERES_FORMULAR, uebernahmeZeilen(z, LIDL), KASTENGROESSEN)).not.toThrow()
  })
})

describe('uebernahmeZeilen', () => {
  it('Cola mit Mengenzeile und Zeilenrabatt, auf g1 als Flaschen', () => {
    const z = fuehreAus(start(COLA_RABATT), waehle(0, 'g1', FLASCHE))
    expect(uebernahmeZeilen(z, COLA_RABATT)).toEqual([{ artikelId: 'g1', einheit: FLASCHE, anzahl: 3, preisCent: 99, rabattCent: 25, pfandCent: 0, artikelnummer: null }])
  })

  it('weggelassene und offene Zeilen fehlen, eine Packung behaelt ihre Groesse', () => {
    const z = fuehreAus(start(), { art: 'weglassen', nr: 0 }, waehle(2, 'g1', packung(6)), waehle(3, 'g2', FLASCHE))
    expect(uebernahmeZeilen(z, LIDL)).toEqual([
      { artikelId: 'g1', einheit: packung(6), anzahl: 2, preisCent: 399, rabattCent: 0, pfandCent: 0, artikelnummer: null },
      { artikelId: 'g2', einheit: FLASCHE, anzahl: 2, preisCent: 19, rabattCent: 0, pfandCent: 50, artikelnummer: null },
    ])
  })

  it('eine angenommene Korrektur geht mit Anzahl und Einzelpreis hinaus', () => {
    const links = leseZettel(FIXTUREN['hoffmann-links'])
    const z = fuehreAus(start(links), waehle(0, 'g1'), { art: 'korrekturAnnehmen', nr: 0 })
    expect(uebernahmeZeilen(z, links)).toEqual([{ artikelId: 'g1', einheit: KASTEN, anzahl: 5, preisCent: 1199, rabattCent: 0, pfandCent: 1550, artikelnummer: '139812' }])
  })

  it('der Preis „-0,00“ geht als 0 hinaus, nicht als negative Null', () => {
    const z = fuehreAus(start(), waehle(3, 'g2', FLASCHE), { art: 'preisText', nr: 3, text: '-0,00' })
    const preis = uebernahmeZeilen(z, LIDL)[0]?.preisCent
    expect(Object.is(preis, 0)).toBe(true)
  })
})

describe('merkAuftrag', () => {
  it('Ladefehler: nichts gemerkt, mit Hinweis (Ruling 1)', () => {
    expect(merkAuftrag(start(), LIDL, GETRAENKE, true)).toEqual({ auftrag: null, hinweise: [H_LADEN] })
  })

  it('zuordnungen null ohne Ladefehler: nichts gemerkt, kein Hinweis (Ruling 1)', () => {
    const z = fuehreAus(start(), waehle(0, 'g1'))
    expect(merkAuftrag(z, LIDL, GETRAENKE, false)).toEqual({ auftrag: null, hinweise: [] })
  })

  it('von Hand: Getraenk als Kasten, weggelassen, Flaschen; offene Zeilen fehlen', () => {
    const z = fuehreAus(
      start(),
      anwenden('l1', []),
      waehle(0, 'g1', KASTEN),
      { art: 'weglassen', nr: 1 },
      waehle(3, 'g2', FLASCHE),
    )
    expect(merkAuftrag(z, LIDL, GETRAENKE, false)).toEqual({
      auftrag: {
        merken: [
          { zetteltext: 'Milchmischgetränk', artikelId: 'g1', gebindeGroesse: null },
          { zetteltext: 'Bio Haferdrink', artikelId: null, gebindeGroesse: null },
          { zetteltext: 'Mineralwasser still', artikelId: 'g2', gebindeGroesse: 1 },
        ],
        vergessen: [],
      },
      hinweise: [],
    })
  })

  it('weggelassen mit Getraenk wird als weggelassen gemerkt (Ruling 2)', () => {
    const z = fuehreAus(start(), anwenden('l1', []), { art: 'offeneWeglassen' }, waehle(0, 'g1'), { art: 'weglassen', nr: 0 })
    expect(merkAuftrag(z, LIDL, GETRAENKE, false).auftrag?.merken[0]).toEqual({
      zetteltext: 'Milchmischgetränk',
      artikelId: null,
      gebindeGroesse: null,
    })
  })

  it('gemerkt und unveraendert fehlt; gemerkt ohne Haekchen kommt nach vergessen', () => {
    const z = fuehreAus(
      start(),
      anwenden('l1', [gemerkt('milchmischgetrank', null, null), gemerkt('mineralwasserstill', 'g2', 1)]),
      { art: 'merkenUmschalten', nr: 0 },
    )
    expect(merkAuftrag(z, LIDL, GETRAENKE, false)).toEqual({
      auftrag: { merken: [], vergessen: ['Milchmischgetränk'] },
      hinweise: [],
    })
  })

  it('gemerkt als Kasten auf Kastengroesse 1 bleibt unveraendert (gleiche sichtbare Einheit)', () => {
    const z = fuehreAus(start(), anwenden('l1', [gemerkt('mineralwasserstill', 'g2', null)]))
    expect(z.zeilen[3]).toMatchObject({ artikelId: 'g2', einheit: KASTEN })
    expect(merkAuftrag(z, LIDL, GETRAENKE, false)).toEqual({ auftrag: null, hinweise: [] })
  })

  it('eine geaenderte Einheit wird gemerkt', () => {
    const z = fuehreAus(start(), anwenden('l1', [gemerkt('jacobskrankraftig', 'g1', null)]), {
      art: 'einheitSetzen',
      nr: 2,
      einheit: FLASCHE,
    })
    expect(merkAuftrag(z, LIDL, GETRAENKE, false).auftrag?.merken).toEqual([
      { zetteltext: 'Jacobs Krän. Kräftig', artikelId: 'g1', gebindeGroesse: 1 },
    ])
  })

  it('zwei Zeilen mit gleichem Schluessel und gleicher Wahl ergeben einen Eintrag', () => {
    const z = fuehreAus(start(ZWEIMAL_COLA), anwenden('l1', [], ['cola', 'cola']), waehle(0, 'g1'), waehle(1, 'g1'))
    expect(merkAuftrag(z, ZWEIMAL_COLA, GETRAENKE, false)).toEqual({
      auftrag: { merken: [{ zetteltext: 'Cola', artikelId: 'g1', gebindeGroesse: null }], vergessen: [] },
      hinweise: [],
    })
  })

  it('gleicher Schluessel, g1 gegen weggelassen: kein Eintrag und der Konflikt-Hinweis', () => {
    const z = fuehreAus(start(ZWEIMAL_COLA), anwenden('l1', [], ['cola', 'cola']), waehle(0, 'g1'), { art: 'weglassen', nr: 1 })
    expect(merkAuftrag(z, ZWEIMAL_COLA, GETRAENKE, false)).toEqual({ auftrag: null, hinweise: [H_KONFLIKT] })
  })

  it('gleicher Schluessel, einmal geaendert und einmal ohne Haekchen: weder merken noch vergessen (Ruling 6)', () => {
    const z = fuehreAus(
      start(ZWEIMAL_COLA),
      anwenden('l1', [gemerkt('cola', 'g1', null)], ['cola', 'cola']),
      { art: 'einheitSetzen', nr: 0, einheit: FLASCHE },
      { art: 'merkenUmschalten', nr: 1 },
    )
    expect(merkAuftrag(z, ZWEIMAL_COLA, GETRAENKE, false)).toEqual({ auftrag: null, hinweise: [H_KONFLIKT] })
  })

  it('gespeichert g1, eine Zeile bleibt g1, die andere wird g2: Konflikt statt g2 merken', () => {
    const z = fuehreAus(
      start(ZWEIMAL_COLA),
      anwenden('l1', [gemerkt('cola', 'g1', null)], ['cola', 'cola']),
      waehle(1, 'g2', FLASCHE),
    )
    expect(merkAuftrag(z, ZWEIMAL_COLA, GETRAENKE, false)).toEqual({ auftrag: null, hinweise: [H_KONFLIKT] })
  })

  it('gleicher Schluessel, einmal unveraendert mit Haekchen und einmal ohne: weder vergessen noch merken', () => {
    const z = fuehreAus(
      start(ZWEIMAL_COLA),
      anwenden('l1', [gemerkt('cola', 'g1', null)], ['cola', 'cola']),
      { art: 'merkenUmschalten', nr: 1 },
    )
    expect(merkAuftrag(z, ZWEIMAL_COLA, GETRAENKE, false)).toEqual({ auftrag: null, hinweise: [H_KONFLIKT] })
  })

  it('beide ohne Haekchen: der Schluessel steht einmal in vergessen', () => {
    const z = fuehreAus(
      start(ZWEIMAL_COLA),
      anwenden('l1', [gemerkt('cola', 'g1', null)], ['cola', 'cola']),
      { art: 'merkenUmschalten', nr: 0 },
      { art: 'merkenUmschalten', nr: 1 },
    )
    expect(merkAuftrag(z, ZWEIMAL_COLA, GETRAENKE, false)).toEqual({ auftrag: { merken: [], vergessen: ['Cola'] }, hinweise: [] })
  })

  it('ohne Schluessel, als Packung ohne Groesse oder offen wird nichts gemerkt', () => {
    const z = fuehreAus(
      start(),
      anwenden('l1', [gemerkt('mineralwasserstill', 'g9', 1)], [null, 'biohaferdrink', 'jacobskrankraftig', 'mineralwasserstill']),
      waehle(0, 'g1'),
      waehle(1, 'g1', packung(null)),
      { art: 'merkenUmschalten', nr: 3 },
    )
    expect(zeilenStatus(z.zeilen[3] ?? fehlt())).toBe('offen')
    expect(merkAuftrag(z, LIDL, GETRAENKE, false)).toEqual({ auftrag: null, hinweise: [] })
  })

  it('nichts zu tun: kein Auftrag, kein Hinweis', () => {
    const z = fuehreAus(start(), anwenden('l1', [gemerkt('milchmischgetrank', null, null), gemerkt('mineralwasserstill', 'g2', 1)]))
    expect(merkAuftrag(z, LIDL, GETRAENKE, false)).toEqual({ auftrag: null, hinweise: [] })
  })
})

describe('ohneListe', () => {
  it('lidl-2018 ohne Weggelassene', () => {
    expect(ohneListe(LIDL, start())).toBe('nicht zugeordnetes Pfand')
  })

  it('mit einer Weggelassenen', () => {
    expect(ohneListe(LIDL, fuehreAus(start(), { art: 'weglassen', nr: 1 }))).toBe('nicht zugeordnetes Pfand und weggelassene Zeilen')
  })

  it('mit Zettelrabatt und weggelassenem Wasser', () => {
    const z = fuehreAus(start(MIT_COUPON), { art: 'weglassen', nr: 2 })
    expect(ohneListe(MIT_COUPON, z)).toBe('nicht zugeordnetes Pfand, Rabatt auf den ganzen Kassenzettel und weggelassene Zeilen')
  })

  it('ohne alles, auch mit Zeilenrabatt', () => {
    const nurCola = zettel('EUR', 'Cola 0,99', 'Summe 0,99')
    expect(ohneListe(nurCola, start(nurCola))).toBe('')
    expect(ohneListe(COLA_RABATT, start(COLA_RABATT))).toBe('')
  })
})

describe('restware (Spezifikation 3.26)', () => {
  it('lidl-2018 ganz offen: alle vier Warenzeilen, ohne Pfand', () => {
    // Summe 10,54, davon 0,50 Pfand.
    expect(restware(start(), LIDL)).toEqual({ cent: 1004, zeilen: 4, offen: 4 })
  })

  it('weggelassene fehlen, erkannte vollstaendige auch', () => {
    const nurCola = zettel('EUR', 'Cola 0,99', 'Wasser 0,49', 'Summe 1,48')
    const z = fuehreAus(start(nurCola), waehle(0, 'g1', FLASCHE), { art: 'weglassen', nr: 1 })
    expect(restware(z, nurCola)).toEqual({ cent: 0, zeilen: 0, offen: 0 })
  })

  it('eine erkannte, aber unvollstaendige Zeile zaehlt mit, nur nicht als offen', () => {
    const nurCola = zettel('EUR', 'Cola 0,99', 'Summe 0,99')
    const z = fuehreAus(start(nurCola), waehle(0, 'g1', FLASCHE), { art: 'preisText', nr: 0, text: '' })
    expect(restware(z, nurCola)).toEqual({ cent: 99, zeilen: 1, offen: 0 })
  })

  it('zieht den Zeilenrabatt ab, den Zettelrabatt nicht', () => {
    expect(restware(start(COLA_RABATT), COLA_RABATT)).toEqual({ cent: 272, zeilen: 1, offen: 1 })
    // Cola 0,99 und Wasser 0,49 offen; Pfand 0,25 und Coupon -0,50 bleiben draussen.
    expect(restware(start(MIT_COUPON), MIT_COUPON)).toEqual({ cent: 148, zeilen: 2, offen: 2 })
  })
})

describe('offenSatz', () => {
  it('Einzahl, Mehrzahl, nichts', () => {
    expect(offenSatz(0)).toBe('')
    expect(offenSatz(1)).toBe('1 Zeile ist noch keinem Getränk zugeordnet.')
    expect(offenSatz(4)).toBe('4 Zeilen sind noch keinem Getränk zugeordnet.')
  })
})

// Endabnahme F1 (A-I1, B-M8): Eine Mengenzeile wird nur Menge, wenn ihre
// Rechnung GENAU aufgeht. Mit einem Cent Spielraum stimmte die Probe, und
// uebernommen wurde trotzdem ein Cent weniger, ohne Satz. Gemessen wird ueber
// die ganze Kette, wie die Seite sie faehrt.
describe('die Kette leseZettel, startZustand, uebernimm (Endabnahme F1)', () => {
  /** Jede Warenzeile auf g2 als Flaschen, keine Korrektur angenommen. */
  const uebernommenCent = (z: GelesenerZettel): number => {
    const wahlen = z.posten.filter((p) => p.art === 'ware').map((p) => waehle(p.nr, 'g2', FLASCHE))
    const zustand = fuehreAus(start(z), ...wahlen)
    return uebernimm(LEERES_FORMULAR, uebernahmeZeilen(zustand, z), KASTENGROESSEN).uebernommenCent
  }
  const warensumme = (z: GelesenerZettel): number =>
    z.posten.filter((p) => p.art === 'ware').reduce((summe, p) => summe + p.betragCent, 0)

  it('eine Mengenzeile unter dem Posten, die um 1 Cent abweicht, wird Korrektur mit Marke', () => {
    const z = zettel('Cola 1,5l 1,00 A', '3 x 0,33', 'Wasser 0,49 A', 'SUMME 1,49')
    expect(z.posten[0]).toMatchObject({
      text: 'Cola 1,5l',
      menge: null,
      korrektur: { betragCent: 99, anzahl: 3, einzelCent: 33 },
      marken: ['menge_passt_nicht'],
    })
    expect(uebernommenCent(z)).toBe(149)
    expect(uebernommenCent(z)).toBe(warensumme(z))
  })

  it('ebenso eine Mengenzeile ueber dem Posten', () => {
    const z = zettel('EUR', 'Wasser 0,38 A', '3 x 0,33', 'Cola 1,00 A', 'Summe 1,38')
    expect(z.posten.map((p) => p.menge)).toEqual([null, null])
    expect(z.posten.some((p) => p.marken.includes('menge_passt_nicht'))).toBe(true)
    expect(uebernommenCent(z)).toBe(138)
    expect(uebernommenCent(z)).toBe(warensumme(z))
  })

  it('an allen Fixtures ist das Uebernommene ohne angenommene Korrektur die Summe der Warenbetraege', () => {
    for (const text of Object.values(FIXTUREN)) {
      for (const z of [leseZettel(text), leseZettelMitVorlagen(text)]) {
        expect(uebernommenCent(z)).toBe(warensumme(z))
      }
    }
  })
})

/** Fuer `?? fehlt()` an Indexzugriffen: Eine fehlende Zeile ist ein Testfehler. */
function fehlt(): never {
  throw new Error('zeile fehlt im test')
}

describe('Pfand, Leergut und Nummer (Spez 3.31)', () => {
  // Wasser mit Pfand darunter, eine Leergutrueckgabe ohne Ware, eine Ware mit
  // Nummer vorn. Die Summe stimmt: 0,49 + 0,25 - 0,75 + 1,99 = 1,98.
  const MIT_LEERGUT = zettel('EUR', 'Wasser 0,49', 'Pfand 0,25', 'Leergut -0,75', '4711234 Cola 1,99', 'Summe 1,98')

  it('gibt einer Zeile ihr Pfand und ihre Nummer mit', () => {
    const z = fuehreAus(start(MIT_LEERGUT), waehle(0, 'g2', FLASCHE), waehle(3, 'g1', FLASCHE))
    expect(uebernahmeZeilen(z, MIT_LEERGUT)).toEqual([
      { artikelId: 'g2', einheit: FLASCHE, anzahl: 1, preisCent: 49, rabattCent: 0, pfandCent: 25, artikelnummer: null },
      { artikelId: 'g1', einheit: FLASCHE, anzahl: 1, preisCent: 199, rabattCent: 0, pfandCent: 0, artikelnummer: '4711234' },
    ])
  })

  it('zaehlt negatives Pfand als Leergut, ohne Vorzeichen', () => {
    expect(leergutCent(MIT_LEERGUT)).toBe(75)
    expect(leergutCent(COLA_RABATT)).toBe(0)
  })

  it('nennt Pfand, das keine uebernommene Zeile findet, und sonst nicht', () => {
    const offen = start(MIT_LEERGUT)
    expect(pfandOhneZeile(offen, MIT_LEERGUT)).toBe(true)
    expect(ohneListe(MIT_LEERGUT, offen)).toBe('nicht zugeordnetes Pfand')

    const erkannt = fuehreAus(offen, waehle(0, 'g2', FLASCHE), waehle(3, 'g1', FLASCHE))
    expect(pfandOhneZeile(erkannt, MIT_LEERGUT)).toBe(false)
    // Das Leergut gehoert zum ganzen Einkauf und geht immer mit.
    expect(ohneListe(MIT_LEERGUT, erkannt)).toBe('')

    const weggelassen = fuehreAus(erkannt, { art: 'weglassen', nr: 0 })
    expect(pfandOhneZeile(weggelassen, MIT_LEERGUT)).toBe(true)
  })
})

describe('vomZettelUebernommen (Spez 3.42)', () => {
  // Eine Ware 2 x 1,55 = 3,10, sicher gelesen; ohne Menge 1 x Betrag.
  const ware = (teil: Partial<ZettelPosten> = {}): ZettelPosten => ({
    nr: 0, text: 'Carlsberg AF 0 0% 0.5', roh: 'Carlsberg AF 0 0% 0.5', art: 'ware', betragCent: 310,
    menge: { anzahl: 2, einzelCent: 155, abgeleitet: false }, korrektur: null, gehoertZu: null,
    packungsvorschlag: null, marken: [], artikelnummer: '24224', ...teil,
  })
  const zettelMit = (posten: ZettelPosten): GelesenerZettel => ({
    kopf: [], posten: [posten], nichtZugeordnet: [], summeCent: posten.betragCent, summeQuelle: 'summenzeile',
    davon: { wareCent: null, pfandCent: null }, datum: null, vorlage: null, geschaeft: null,
  })
  /** Die eine Zeile, gemerkt auf g1 (Pils) wie nach der Antwort der Zuordnungen. */
  const gemerkteZeile = (posten: ZettelPosten, ...danach: PruefAktion[]) => {
    const z = fuehreAus(
      start(zettelMit(posten)),
      anwenden('l1', [gemerkt('carlsberg', 'g1', 1)], ['carlsberg']),
      ...danach,
    )
    return z.zeilen[0]!
  }

  it('wahr bei gemerktem Getraenk, sicher gelesen und Werten vom Bon', () => {
    expect(vomZettelUebernommen(gemerkteZeile(ware()), ware())).toBe(true)
  })

  it('wahr auch ohne Menge: 1 x Betrag ist der Wert vom Bon', () => {
    const p = ware({ menge: null })
    expect(vomZettelUebernommen(gemerkteZeile(p), p)).toBe(true)
  })

  it('falsch bei einem von Hand gewaehlten Getraenk', () => {
    const z = fuehreAus(start(zettelMit(ware())), anwenden('l1', [], [null]), waehle(0, 'g1', { art: 'flasche' }))
    expect(z.zeilen[0]!.herkunft).toBe('hand')
    expect(vomZettelUebernommen(z.zeilen[0]!, ware())).toBe(false)
  })

  it('falsch ohne Getraenk und bei weggelassener Zeile', () => {
    const offen = fuehreAus(start(zettelMit(ware())), anwenden('l1', [], [null])).zeilen[0]!
    expect(vomZettelUebernommen(offen, ware())).toBe(false)
    const weg = gemerkteZeile(ware(), { art: 'weglassen', nr: 0 })
    expect(vomZettelUebernommen(weg, ware())).toBe(false)
    const immerWeg = fuehreAus(start(zettelMit(ware())), anwenden('l1', [gemerkt('carlsberg', null, null)], ['carlsberg'])).zeilen[0]!
    expect(vomZettelUebernommen(immerWeg, ware())).toBe(false)
  })

  it('kein Haken mit Lesemarke', () => {
    for (const marke of ['ki_unsicher', 'menge_passt_nicht', 'posten_passt_nicht'] as const) {
      const p = ware({ marken: [marke] })
      expect(vomZettelUebernommen(gemerkteZeile(p), p), marke).toBe(false)
    }
  })

  it('falsch nach einer Einheit von Hand', () => {
    const z = gemerkteZeile(ware(), { art: 'einheitSetzen', nr: 0, einheit: { art: 'kasten' } })
    expect(vomZettelUebernommen(z, ware())).toBe(false)
  })

  it('Haken folgt den Feldern: geaendert weg, zurueckgeaendert wieder da', () => {
    const p = ware()
    expect(vomZettelUebernommen(gemerkteZeile(p, { art: 'anzahlText', nr: 0, text: '3' }), p)).toBe(false)
    expect(vomZettelUebernommen(gemerkteZeile(p, { art: 'anzahlText', nr: 0, text: '3' }, { art: 'anzahlText', nr: 0, text: '2' }), p)).toBe(true)
    expect(vomZettelUebernommen(gemerkteZeile(p, { art: 'preisText', nr: 0, text: '1,65' }), p)).toBe(false)
    expect(vomZettelUebernommen(gemerkteZeile(p, { art: 'preisText', nr: 0, text: '1.55' }), p)).toBe(true)
    expect(vomZettelUebernommen(gemerkteZeile(p, { art: 'anzahlText', nr: 0, text: '' }), p)).toBe(false)
  })
})

describe('sammelName und SAMMEL_SATZ (Spez 3.47)', () => {
  it('nennt Anzahl und was den Zeilen fehlt, in Einzahl und Mehrzahl', () => {
    expect(sammelName('weglassen', 1)).toBe('1 nicht zugeordnete Zeile weglassen')
    expect(sammelName('weglassen', 3)).toBe('3 nicht zugeordnete Zeilen weglassen')
    expect(sammelName('aufnehmen', 0)).toBe('Weggelassene zurückholen')
    expect(sammelName('aufnehmen', 2)).toBe('Weggelassene zurückholen')
  })

  it('sagt, wohin weggelassene Zeilen gehen', () => {
    expect(SAMMEL_SATZ).toBe('Weggelassene Zeilen kommen nicht in den Einkauf, etwa Lebensmittel oder Tüten.')
  })
})
