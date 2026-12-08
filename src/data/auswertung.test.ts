import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import {
  ladeAuswertungArtikel, ladeGegenzeichnungsanteil, ladeVerspaeteteBons,
  ladeMonatsabschluesse, ladeMonatsabschluss, erzeugeMonatsabschluss, zaehleWartendeAbrechnungen,
} from './auswertung'
import type { MonatsberichtDaten, WochenEinkauf, WochenEinkaufSummen } from '../auswertung/typen'
import type { MonatsberichtEinkaufBetraege, MonatsberichtEinkaufSummen } from '../lib/monatsbericht'
import type { Kassenclient } from '../lib/supabase'

function clientMitRpc(antwort: { data: unknown; error: unknown; status: number }) {
  return { rpc: vi.fn().mockResolvedValue(antwort) } as unknown as Kassenclient
}

/**
 * EINE GEFUELLTE ZEILE JE UNTERLISTE. Die drei eingebetteten Mapper in
 * berichtDatenAusRoh (wareneingaenge, kassenabschluesse, bestandsveraenderung)
 * bilden zusammen sechzehn Felder ab und liefen bis hierher in keinem einzigen
 * Test ueber eine gefuellte Zeile — ein vertauschtes soll_cent/ist_cent oder
 * ein falscher Schluessel gegenueber dem SQL waere unsichtbar geblieben,
 * obwohl genau diese Felder MonatsabschlussDetail rendert. Die beiden null-
 * Werte (artikel_groesse in umsatz_artikel, rohertrag_cent in
 * rangliste_artikel) pinnen ausserdem die Durchreichung von NULL: An beiden
 * Stellen liefert das SQL wirklich NULL, und ein `?? 0` waere eine erfundene
 * Zahl.
 */
const BERICHT_ROH = {
  schema_version: 1,
  monat: '2026-08',
  zeitraum_von: '2026-08-01T00:00:00+02:00',
  zeitraum_bis: '2026-09-01T00:00:00+02:00',
  umsatz_gesamt_cent: 700,
  rohertrag_gesamt_cent: 400,
  rohertrag_gesamt_unvollstaendig: false,
  umsatz_artikel: [{
    artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: null,
    preisliste_id: 'p1', preisliste_bezeichnung: 'Normale Preise', preisliste_ist_standard: true,
    menge: 2, umsatz_cent: 700, rohertrag_cent: 400, rohertrag_unvollstaendig: false,
  }],
  rangliste_artikel: [{
    artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: '0,5 l',
    menge: 2, umsatz_cent: 700, rohertrag_cent: null, rohertrag_unvollstaendig: true,
  }],
  wareneingaenge: [{
    wareneingang_id: 'w1', lieferant_bezeichnung: 'Getränke Meier',
    lieferdatum: '2026-08-15', summe_cent: 2000,
  }],
  kassenabschluesse: [{
    kassenabschluss_id: 'k1',
    zeitraum_von: '2026-08-15T18:00:00+02:00',
    zeitraum_bis: '2026-08-15T23:00:00+02:00',
    soll_cent: 5750, ist_cent: 5700, differenz_cent: -50, uebergabe_cent: 700,
    korrigiert: true, gegengezeichnet: false,
  }],
  uebergabe_summe_cent: 700,
  bestandsveraenderung: [{ artikel_id: 'a1', artikel_bezeichnung: 'Pils', menge_veraendert: 20 }],
  hinweise: ['Ein Hinweis.'],
}

/** Dasselbe in der Domaenenform — Schluessel fuer Schluessel gegen das
 *  jsonb_build_object der Migration geprueft. */
const BERICHT_DOMAENE: MonatsberichtDaten = {
  schemaVersion: 1,
  monat: '2026-08',
  zeitraumVon: '2026-08-01T00:00:00+02:00',
  zeitraumBis: '2026-09-01T00:00:00+02:00',
  umsatzGesamtCent: 700,
  rohertragGesamtCent: 400,
  rohertragGesamtUnvollstaendig: false,
  umsatzArtikel: [{
    artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: null,
    preislisteId: 'p1', preislisteBezeichnung: 'Normale Preise', preislisteIstStandard: true,
    menge: 2, umsatzCent: 700, rohertragCent: 400, rohertragUnvollstaendig: false,
  }],
  ranglisteArtikel: [{
    artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
    menge: 2, umsatzCent: 700, rohertragCent: null, rohertragUnvollstaendig: true,
  }],
  wareneingaenge: [{
    wareneingangId: 'w1', lieferantBezeichnung: 'Getränke Meier',
    lieferdatum: '2026-08-15', summeCent: 2000,
    // Fassung 1 hat Pfand und Co. nie festgehalten: null, nicht "nicht eingetragen".
    betraege: null,
  }],
  // Erst Fassung 5 kennt die Summen und „Entnommen · Einkauf“ (Spez 3.80).
  einkaeufeSummen: null,
  entnahmenEinkaufCent: null,
  kassenabschluesse: [{
    kassenabschlussId: 'k1',
    zeitraumVon: '2026-08-15T18:00:00+02:00',
    zeitraumBis: '2026-08-15T23:00:00+02:00',
    sollCent: 5750, istCent: 5700, differenzCent: -50, uebergabeCent: 700,
    korrigiert: true, gegengezeichnet: false,
    // Fassung 1 kennt keinen Anlass: null, nie ein erfundener Wert.
    anlassArt: null, anlassNotiz: null,
  }],
  uebergabeSummeCent: 700,
  uebergabeAbschlussCent: 700,
  uebergabeZwischenCent: 0,
  zwischenuebergaben: [],
  pauschaleSummeCent: null, pauschalen: [],
  bestandsveraenderung: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', mengeVeraendert: 20 }],
  hinweise: ['Ein Hinweis.'],
}

/**
 * Fassung 5 (Spez 3.80): ein Einkauf mit Pfand-Luecke aus dem Tresor, die
 * Summen mit null und eine gebuchte Entnahme mit Zweck "Einkauf".
 */
const BERICHT_ROH_V5 = {
  ...BERICHT_ROH,
  schema_version: 5,
  uebergabe_abschluss_cent: 700, uebergabe_zwischen_cent: 0, zwischenuebergaben: [],
  pauschale_summe_cent: 0, pauschalen: [],
  wareneingaenge: [{
    wareneingang_id: 'w1', lieferant_bezeichnung: 'Getränke Meier', lieferdatum: '2026-08-15', summe_cent: 2000,
    pfand_cent: 330, pfand_unvollstaendig: true, leergut_cent: null, bezahlt_cent: null, bezahlt_aus: 'tresor',
  }],
  einkaeufe_summen: {
    anzahl: 1, ware_cent: 2000, pfand_cent: null, pfand_unvollstaendig: 1, leergut_cent: null, leergut_fehlt: 1,
    bezahlt_cent: null, bezahlt_unbekannt: 1, bezahlt_kasse_cent: 0, bezahlt_tresor_cent: null, ohne_bezahlt_aus: 0,
  },
  entnahmen_einkauf_cent: 1500,
}

const ZEILE_ROH = {
  id: 'm1', monat: '2026-08', version: 1, nutzer_id: 'n1', begruendung: null,
  erstellt_am: '2026-09-01T08:00:00+02:00',
  bericht_daten: BERICHT_ROH,
}

describe('ladeAuswertungArtikel', () => {
  it('haengt Europe/Berlin an von/bis an und ordnet beide Ergebnismengen zu', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({
        data: [{
          artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: '0,5 l',
          preisliste_id: 'p1', preisliste_bezeichnung: 'Normale Preise', preisliste_ist_standard: true,
          menge: 4, umsatz_cent: 1250, rohertrag_cent: 930, rohertrag_unvollstaendig: false,
        }],
        error: null, status: 200,
      })
      .mockResolvedValueOnce({
        data: [{
          artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: '0,5 l',
          menge: 4, umsatz_cent: 1250, rohertrag_cent: 930, rohertrag_unvollstaendig: false,
        }],
        error: null, status: 200,
      })
    const client = { rpc } as unknown as Kassenclient

    const ergebnis = await ladeAuswertungArtikel(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })

    expect(rpc).toHaveBeenNthCalledWith(1, 'auswertung_artikel_je_preisliste', {
      p_von: '2026-09-05T00:00 Europe/Berlin', p_bis: '2026-09-06T00:00 Europe/Berlin',
    })
    expect(ergebnis.jePreisliste).toEqual([{
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
      preislisteId: 'p1', preislisteBezeichnung: 'Normale Preise', preislisteIstStandard: true,
      menge: 4, umsatzCent: 1250, rohertragCent: 930, rohertragUnvollstaendig: false,
    }])
    expect(ergebnis.jeArtikel).toEqual([{
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
      menge: 4, umsatzCent: 1250, rohertragCent: 930, rohertragUnvollstaendig: false,
    }])
  })

  it('wirft einen AppError mit dem deutschen SK100-Satz unveraendert', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null, error: { message: 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.', code: 'SK100' }, status: 400,
    })
    const client = { rpc } as unknown as Kassenclient

    await expect(
      ladeAuswertungArtikel(client, { von: '2026-09-06T00:00', bis: '2026-09-05T00:00' }),
    ).rejects.toMatchObject({ message: 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.' })
  })
})

describe('ladeGegenzeichnungsanteil', () => {
  it('liefert 0/0 statt eines Fehlers bei leerem Ergebnis', async () => {
    const client = clientMitRpc({ data: [], error: null, status: 200 })
    const ergebnis = await ladeGegenzeichnungsanteil(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis).toEqual({ anzahlGesamt: 0, anzahlGegengezeichnet: 0 })
  })

  it('ordnet gesamt und gegengezeichnet der richtigen Spalte zu', async () => {
    // Der Cast laeuft ueber `unknown`: Ein vertauschtes Paar besteht den
    // 0/0-Test oben und kehrte den F-68-Anteil am Bildschirm still um (aus
    // "1 von 2" wuerde "2 von 1"). Zwei verschiedene Zahlen sind deshalb
    // Bedingung, nicht Ausschmueckung.
    const client = clientMitRpc({
      data: [{ anzahl_gesamt: 2, anzahl_gegengezeichnet: 1 }], error: null, status: 200,
    })
    const ergebnis = await ladeGegenzeichnungsanteil(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis).toEqual({ anzahlGesamt: 2, anzahlGegengezeichnet: 1 })
  })

  it('macht aus einem leeren Zeitraumfeld null statt " Europe/Berlin"', async () => {
    // Ohne diese Umsetzung castet PostgREST ' Europe/Berlin' gegen timestamptz
    // und antwortet mit einem englischen 22007 — statt des deutschen
    // SK100-Satzes, den die Funktion fuer NULL bereithaelt.
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null, status: 200 })
    const client = { rpc } as unknown as Kassenclient

    await ladeGegenzeichnungsanteil(client, { von: '', bis: '2026-09-06T00:00' })

    expect(rpc).toHaveBeenCalledWith('auswertung_gegenzeichnung', {
      p_von: null, p_bis: '2026-09-06T00:00 Europe/Berlin',
    })
  })
})

describe('ladeVerspaeteteBons', () => {
  it('bildet alle neun Felder der Zeile ab und wandelt das interval-Feld in Minuten', async () => {
    // Die ganze Zeile mit toEqual und nicht zwei Einzelzugriffe: Der Cast
    // laeuft ueber `unknown`, ein vertauschtes kassiert_am/empfangen_am (oder
    // nummer/jahr) liefe sonst unbemerkt durch und stuende am Bildschirm.
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-05T20:45:00+02:00', verzug: '00:45:00', nachtraeglich: true,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis[0]).toEqual({
      bonId: 'b1',
      nummer: 9001,
      jahr: 2026,
      kassiertAm: '2026-09-05T20:00:00+02:00',
      empfangenAm: '2026-09-05T20:45:00+02:00',
      verzugMinuten: 45,
      nachtraeglich: true,
      nutzerId: 'n1',
      anzeigename: 'Anna Tresen',
    })
  })

  it('schneidet Sekunden ab, statt zu runden', async () => {
    // 30:20 steht als "30 Minuten Verzug" in einer Liste, die nur Bons mit
    // MEHR als 30 Minuten zeigt — richtig, aber nur, solange die Regel
    // irgendwo steht. Hier steht sie.
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-05T20:30:20+02:00', verzug: '00:30:20', nachtraeglich: false,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(30)
  })

  it('rechnet einen Tagesanteil im interval-Text in Minuten um', async () => {
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-06T20:45:00+02:00', verzug: '1 day 00:45:00', nachtraeglich: false,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-07T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(1485)
  })

  it('rechnet ein reines Tage-interval ohne Uhrzeitanteil in Minuten um', async () => {
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-07T20:00:00+02:00', verzug: '2 days', nachtraeglich: false,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-08T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(2880)
  })

  it('ignoriert Sekundenbruchteile, wie sie aus device-ms minus Server-mikrosekunden entstehen', async () => {
    // kassiert_am kommt vom Geraet (toISOString(), Millisekunden), empfangen_am
    // von now() (Mikrosekunden) — die Differenz traegt praktisch immer einen
    // Sekundenbruchteil. Ohne diesen Fall waere jede echte Zeile betroffen.
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00.412+02:00',
        empfangen_am: '2026-09-05T20:45:12.345678+02:00', verzug: '00:45:12.345678', nachtraeglich: false,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(45)
  })

  it('meldet ein unbekanntes interval-Format ueber console.warn und zeigt die Zeile trotzdem', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-05T20:45:00+02:00', verzug: 'unerwartet', nachtraeglich: false,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(0)
    expect(ergebnis[0]?.bonId).toBe('b1')
    expect(warnSpy).toHaveBeenCalled()
    warnSpy.mockRestore()
  })
})

describe('ladeMonatsabschluesse', () => {
  it('wandelt bericht_daten samt aller fuenf Unterlisten in camelCase', async () => {
    const from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({ data: [ZEILE_ROH], error: null, status: 200 }),
        }),
      }),
    })
    const client = { from } as unknown as Kassenclient

    const ergebnis = await ladeMonatsabschluesse(client)

    // toEqual auf den GANZEN Bericht: Ein fehlender oder zusaetzlicher
    // Schluessel faellt damit auf, ein Einzelzugriff je Feld liesse ihn durch.
    expect(ergebnis[0]?.berichtDaten).toEqual(BERICHT_DOMAENE)
    expect(ergebnis[0]?.begruendung).toBeNull()
    expect(ergebnis[0]?.erstelltAm).toBe('2026-09-01T08:00:00+02:00')
  })
})

describe('ladeMonatsabschluss', () => {
  function clientMitEiner(antwort: { data: unknown; error: unknown; status: number }) {
    const maybeSingle = vi.fn().mockResolvedValue(antwort)
    const eq = vi.fn().mockReturnValue({ maybeSingle })
    const select = vi.fn().mockReturnValue({ eq })
    const from = vi.fn().mockReturnValue({ select })
    return { client: { from } as unknown as Kassenclient, eq }
  }

  it('bildet die gefundene Zeile auf die Domaenenform ab', async () => {
    const { client, eq } = clientMitEiner({ data: ZEILE_ROH, error: null, status: 200 })

    const ergebnis = await ladeMonatsabschluss(client, 'm1')

    expect(eq).toHaveBeenCalledWith('id', 'm1')
    expect(ergebnis?.version).toBe(1)
    expect(ergebnis?.berichtDaten).toEqual(BERICHT_DOMAENE)
  })

  it('liefert null, wenn maybeSingle nichts findet — an diesem Zweig haengt der Satz „Diesen Monatsabschluss gibt es nicht“', async () => {
    const { client } = clientMitEiner({ data: null, error: null, status: 200 })

    const ergebnis = await ladeMonatsabschluss(client, 'unbekannt')

    expect(ergebnis).toBeNull()
  })

  it('traegt bei Fassung 4 die Pauschalen bis in den Monatsabschluss (Spez 3.52)', async () => {
    const { client } = clientMitEiner({
      data: {
        ...ZEILE_ROH,
        bericht_daten: {
          ...BERICHT_ROH,
          schema_version: 4,
          uebergabe_abschluss_cent: 700,
          uebergabe_zwischen_cent: 0,
          zwischenuebergaben: [],
          pauschale_summe_cent: 7000,
          pauschalen: [{
            bargeld_bewegung_id: 'p-1', gebucht_am: '2026-08-20T19:00:00+02:00',
            feier_am: '2026-09-05T18:00:00+02:00', betrag_cent: 7000, person: 'Anna', kommentar: 'Geburtstag Jana',
          }],
        },
      },
      error: null,
      status: 200,
    })

    const ergebnis = await ladeMonatsabschluss(client, 'm1')

    expect(ergebnis?.berichtDaten.pauschaleSummeCent).toBe(7000)
    expect(ergebnis?.berichtDaten.pauschalen).toEqual([{
      bargeldBewegungId: 'p-1', gebuchtAm: '2026-08-20T19:00:00+02:00',
      feierAm: '2026-09-05T18:00:00+02:00', betragCent: 7000, person: 'Anna', kommentar: 'Geburtstag Jana',
    }])
  })

  it('traegt bei Fassung 5 Pfand, Leergut, Bezahlt, Bezahlt aus, Summen und „Entnommen · Einkauf“ bis in den Monatsabschluss (Spez 3.80)', async () => {
    const { client } = clientMitEiner({ data: { ...ZEILE_ROH, bericht_daten: BERICHT_ROH_V5 }, error: null, status: 200 })

    const ergebnis = await ladeMonatsabschluss(client, 'm1')

    expect(ergebnis?.berichtDaten.wareneingaenge).toEqual([{
      wareneingangId: 'w1', lieferantBezeichnung: 'Getränke Meier', lieferdatum: '2026-08-15', summeCent: 2000,
      betraege: { pfandCent: 330, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: 'tresor' },
    }])
    expect(ergebnis?.berichtDaten.einkaeufeSummen).toEqual({
      anzahl: 1, wareCent: 2000, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: null, leergutFehlt: 1,
      bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: 0, bezahltTresorCent: null, ohneBezahltAus: 0,
    })
    expect(ergebnis?.berichtDaten.entnahmenEinkaufCent).toBe(1500)
  })

  it('stuerzt bei einer Fassung 5 ohne einkaeufe_summen nicht ab: Summen null, Hinweis in der Konsole', async () => {
    // laut Datenbank unmoeglich; die Seite ruft die Abbildung ohne try.
    const { einkaeufe_summen: _ohne, ...ohneSummen } = BERICHT_ROH_V5
    const { client } = clientMitEiner({ data: { ...ZEILE_ROH, bericht_daten: ohneSummen }, error: null, status: 200 })
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const ergebnis = await ladeMonatsabschluss(client, 'm1')

      expect(ergebnis?.berichtDaten.einkaeufeSummen).toBeNull()
      expect(ergebnis?.berichtDaten.entnahmenEinkaufCent).toBe(1500)
      expect(ergebnis?.berichtDaten.wareneingaenge[0]?.betraege?.pfandCent).toBe(330)
      expect(warnSpy).toHaveBeenCalledTimes(1)
    } finally {
      warnSpy.mockRestore()
    }
  })

  // Die Versionsweichen (F-57, Ergaenzung 3.10, Spez 3.80) pruefen die Faelle
  // in src/lib/monatsbericht.test.ts, wo die Abbildung seit Spez 3.23 liegt;
  // hier bleibt der Leseweg, und BERICHT_ROH (schema_version 1) misst, dass
  // eine gespeicherte Fassung 1 weiter rendert.
})

describe('Monatsbericht und Wochenuebersicht teilen die Form der Einkaufszahlen (Spez 3.80)', () => {
  it('sind Feld fuer Feld gleich, damit die Bausteine der Woche auch den Monat lesen', () => {
    // Reine Typpruefung: tsc -b misst sie, Vitest laeuft nur hindurch.
    expectTypeOf<MonatsberichtEinkaufSummen>().toEqualTypeOf<WochenEinkaufSummen>()
    expectTypeOf<MonatsberichtEinkaufBetraege>().toEqualTypeOf<
      Pick<WochenEinkauf, 'pfandCent' | 'pfandUnvollstaendig' | 'leergutCent' | 'bezahltCent' | 'bezahltAus'>
    >()
  })
})

describe('erzeugeMonatsabschluss', () => {
  it('sendet die vom Aufrufer vergebene Kennung unveraendert und liest bereitsGebucht', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        schema_version: 1, monat: '2026-08',
        zeitraum_von: '2026-08-01T00:00:00+02:00', zeitraum_bis: '2026-09-01T00:00:00+02:00',
        umsatz_gesamt_cent: 700, rohertrag_gesamt_cent: 400, rohertrag_gesamt_unvollstaendig: false,
        umsatz_artikel: [], rangliste_artikel: [], wareneingaenge: [],
        kassenabschluesse: [], uebergabe_summe_cent: 700, bestandsveraenderung: [],
        hinweise: [], bereits_gebucht: true,
      },
      error: null, status: 200,
    })
    const client = { rpc } as unknown as Kassenclient

    const ergebnis = await erzeugeMonatsabschluss(client, { id: 'vorgang-1', monat: '2026-08' })

    expect(rpc).toHaveBeenCalledWith('monatsabschluss_buchen', {
      p_monatsabschluss_id: 'vorgang-1', p_monat: '2026-08', p_begruendung: null,
    })
    expect(ergebnis.bereitsGebucht).toBe(true)
    expect(ergebnis.berichtDaten.uebergabeSummeCent).toBe(700)
  })
})

describe('zaehleWartendeAbrechnungen', () => {
  it('ruft die RPC mit dem Monat und gibt die Zahl zurueck', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 2, error: null, status: 200 })
    const client = { rpc } as unknown as Kassenclient

    const anzahl = await zaehleWartendeAbrechnungen(client, '2026-10')

    expect(rpc).toHaveBeenCalledWith('abrechnungen_wartend_im_monat', { p_monat: '2026-10' })
    expect(anzahl).toBe(2)
  })

  it('reicht den Satz eines Fehlers unveraendert durch', async () => {
    const satz = 'Für das Erzeugen einer Monatsabrechnung fehlt Ihnen die Berechtigung.'
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: satz, code: 'SK002' }, status: 403 })
    const client = { rpc } as unknown as Kassenclient

    await expect(zaehleWartendeAbrechnungen(client, '2026-10')).rejects.toThrow(satz)
  })
})
