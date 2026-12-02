import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { AppError } from '../lib/errors'
import {
  ladeNutzer,
  ladeRuecksetzcode,
  legeNutzerAn,
  schickeStartcode,
  sendeBestaetigung,
  sendeTestmail,
  setzeAktiv,
  setzeKontakt,
  setzeMails,
  setzeRolle,
  versucheMailsErneut,
  ladeMailStoerungen,
} from './nutzerVerwaltung'

interface Antwort { data: unknown; error: unknown; status: number }

/** Aufzeichnender Ersatz fuer client.rpc(name, args). */
function fakeClient(antwort: Antwort) {
  const protokoll: { rpcName?: string; rpcArgs?: unknown } = {}
  const client = {
    rpc(name: string, args?: unknown) {
      protokoll.rpcName = name
      protokoll.rpcArgs = args
      return Promise.resolve(antwort)
    },
  } as unknown as Kassenclient
  return { client, protokoll }
}

const ROH = {
  id: 'p-bernd',
  anzeigename: 'Bernd',
  anmeldename: 'bernd123',
  email: null,
  rolle: 'verwalter',
  aktiv: true,
  konto_vorhanden: true,
  letzte_anmeldung: '2026-09-14T18:00:00+00:00',
  ist_ich: false,
  mails_empfangen: false,
  mail_letzte: null,
}

const ZEILE = {
  id: 'p-bernd',
  anzeigename: 'Bernd',
  anmeldename: 'bernd123',
  email: null,
  rolle: 'verwalter',
  aktiv: true,
  kontoVorhanden: true,
  letzteAnmeldung: '2026-09-14T18:00:00+00:00',
  istIch: false,
  mailsEmpfangen: false,
  mailLetzte: null,
  emailBestaetigt: false,
  hatPasswort: false,
}

describe('ladeNutzer', () => {
  it('ruft nutzer_liste und uebersetzt snake_case in die Domaenenform', async () => {
    const { client, protokoll } = fakeClient({ data: [ROH], error: null, status: 200 })

    expect(await ladeNutzer(client)).toEqual([ZEILE])
    expect(protokoll.rpcName).toBe('nutzer_liste')
  })

  it('liefert eine leere Liste fuer null — nie undefined, damit .map nicht faellt', async () => {
    const { client } = fakeClient({ data: null, error: null, status: 200 })
    expect(await ladeNutzer(client)).toEqual([])
  })

  it('wirft den Satz des Servers als AppError', async () => {
    const { client } = fakeClient({
      data: null, status: 400,
      error: { code: 'SK002', message: 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.' },
    })

    await expect(ladeNutzer(client)).rejects.toMatchObject({
      name: 'AppError', code: 'SK002',
      message: 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.',
    })
  })
})

describe('setzeRolle', () => {
  it('ruft nutzer_rolle_setzen mit p_profil_id und p_rolle und gibt die Zeile zurueck', async () => {
    const { client, protokoll } = fakeClient({ data: ROH, error: null, status: 200 })

    expect(await setzeRolle(client, 'p-bernd', 'verwalter')).toEqual(ZEILE)
    expect(protokoll.rpcName).toBe('nutzer_rolle_setzen')
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd', p_rolle: 'verwalter' })
  })
})

describe('setzeAktiv', () => {
  it('ruft nutzer_aktiv_setzen mit p_profil_id und p_aktiv', async () => {
    const { client, protokoll } = fakeClient({ data: { ...ROH, aktiv: false }, error: null, status: 200 })

    expect((await setzeAktiv(client, 'p-bernd', false)).aktiv).toBe(false)
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd', p_aktiv: false })
  })

  it('reicht SK108 als AppError durch', async () => {
    const { client } = fakeClient({
      data: null, status: 400,
      error: { code: 'SK108', message: 'Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.' },
    })
    await expect(setzeAktiv(client, 'p-x', false)).rejects.toBeInstanceOf(AppError)
  })
})

describe('setzeKontakt', () => {
  it('ruft nutzer_kontakt_setzen mit allen drei Parametern, E-Mail null erlaubt', async () => {
    const { client, protokoll } = fakeClient({ data: ROH, error: null, status: 200 })

    await setzeKontakt(client, 'p-bernd', 'Bernd', null)
    expect(protokoll.rpcName).toBe('nutzer_kontakt_setzen')
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd', p_anzeigename: 'Bernd', p_email: null })
  })
})


describe('ladeRuecksetzcode', () => {
  it('ruft nutzer_ruecksetzcode und uebersetzt die Schluessel', async () => {
    const { client, protokoll } = fakeClient({
      data: {
        code: '24681357',
        angefordert_am: '2026-09-15T21:00:00+00:00',
        gueltig_bis: '2026-09-15T22:00:00+00:00',
        zuvor_gelesen_von: 'Bernd',
        zuvor_gelesen_am: '2026-09-15T21:05:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await ladeRuecksetzcode(client, 'p-bernd')
    expect(protokoll.rpcName).toBe('nutzer_ruecksetzcode')
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd' })
    expect(ergebnis).toEqual({
      code: '24681357',
      angefordertAm: '2026-09-15T21:00:00+00:00',
      gueltigBis: '2026-09-15T22:00:00+00:00',
      zuvorGelesenVon: 'Bernd',
      zuvorGelesenAm: '2026-09-15T21:05:00+00:00',
    })
  })

  it('reicht code = null durch, statt daraus einen Fehler zu machen', async () => {
    const { client } = fakeClient({
      data: { code: null, angefordert_am: null, gueltig_bis: null, zuvor_gelesen_von: null, zuvor_gelesen_am: null },
      error: null,
      status: 200,
    })

    // Vor der ersten Anforderung liegt nichts vor — das ist der Normalfall,
    // an dem die Oberflaeche erkennt, dass sie anfordern muss.
    await expect(ladeRuecksetzcode(client, 'p-bernd')).resolves.toEqual({
      code: null, angefordertAm: null, gueltigBis: null, zuvorGelesenVon: null, zuvorGelesenAm: null,
    })
  })

  it('reicht SK114 als AppError durch', async () => {
    const { client } = fakeClient({
      data: null, status: 400,
      error: { code: 'SK114', message: 'Für ein deaktiviertes Konto lässt sich kein Rücksetzcode erzeugen.' },
    })
    await expect(ladeRuecksetzcode(client, 'p-x')).rejects.toBeInstanceOf(AppError)
  })
})

describe('legeNutzerAn', () => {
  it('ruft nutzer_anlegen mit den vier Feldern und uebersetzt die Antwort', async () => {
    const { client, protokoll } = fakeClient({ data: ROH, error: null, status: 200 })

    const zeile = await legeNutzerAn(client, {
      anmeldename: 'bernd123',
      anzeigename: 'Bernd',
      rolle: 'verwalter',
      email: null,
    })

    expect(zeile).toEqual(ZEILE)
    expect(protokoll.rpcName).toBe('nutzer_anlegen')
    expect(protokoll.rpcArgs).toEqual({
      p_anmeldename: 'bernd123',
      p_anzeigename: 'Bernd',
      p_rolle: 'verwalter',
      p_email: null,
    })
  })

  it('reicht den Satz der Datenbank unveraendert durch — SK115 ist am Tresen lesbar', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: 'SK115', message: 'Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.' },
      status: 400,
    })

    await expect(
      legeNutzerAn(client, { anmeldename: 'bernd123', anzeigename: 'Bernd', rolle: 'benutzer', email: null }),
    ).rejects.toThrow(AppError)
    await expect(
      legeNutzerAn(client, { anmeldename: 'bernd123', anzeigename: 'Bernd', rolle: 'benutzer', email: null }),
    ).rejects.toThrow('Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.')
  })

  it('reicht SK002 durch, wenn der Aufrufer kein Admin ist', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: 'SK002', message: 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.' },
      status: 400,
    })

    await expect(
      legeNutzerAn(client, { anmeldename: 'bernd123', anzeigename: 'Bernd', rolle: 'benutzer', email: null }),
    ).rejects.toMatchObject({
      name: 'AppError', code: 'SK002',
      message: 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.',
    })
  })
})

describe('Mails in der Zeile (Spezifikation 3.23)', () => {
  it('bildet mails_empfangen und mail_letzte ab', async () => {
    const { client } = fakeClient({
      data: [{
        ...ROH,
        mails_empfangen: true,
        mail_letzte: { zustand: 'gescheitert', am: '2026-11-27T22:10:00+00:00', fehler: 'Das Postfach ist noch nicht eingerichtet.' },
      }],
      error: null,
      status: 200,
    })

    const [zeile] = await ladeNutzer(client)
    expect(zeile?.mailsEmpfangen).toBe(true)
    expect(zeile?.mailLetzte).toEqual({
      zustand: 'gescheitert', am: '2026-11-27T22:10:00+00:00', fehler: 'Das Postfach ist noch nicht eingerichtet.',
    })
  })

  it('vertraegt eine Zeile ohne beide Schluessel (Datenbank vor der Migration)', async () => {
    // Neue App gegen alte Datenbank: Zwischen Deploy und Migration fehlen
    // die Schluessel ganz. Dann gilt aus und keine Mail, nicht undefined.
    const { mails_empfangen: _m, mail_letzte: _l, ...alt } = ROH
    const { client } = fakeClient({ data: [alt], error: null, status: 200 })

    const [zeile] = await ladeNutzer(client)
    expect(zeile?.mailsEmpfangen).toBe(false)
    expect(zeile?.mailLetzte).toBeNull()
    expect(zeile).toEqual(ZEILE)
  })
})

describe('setzeMails', () => {
  it('ruft nutzer_mails_setzen mit p_profil_id und p_an und gibt die Zeile zurueck', async () => {
    const { client, protokoll } = fakeClient({ data: { ...ROH, mails_empfangen: true }, error: null, status: 200 })

    expect((await setzeMails(client, 'p-bernd', true)).mailsEmpfangen).toBe(true)
    expect(protokoll.rpcName).toBe('nutzer_mails_setzen')
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd', p_an: true })
  })

  const SAETZE = [
    { code: 'SK131', message: 'Ohne E-Mail-Adresse gehen keine Mails. Bitte zuerst bei „Bearbeiten“ eine E-Mail-Adresse eintragen.' },
    { code: 'SK132', message: 'Mails gehen nur an Verwalter und Admins.' },
    { code: 'SK132', message: 'Ein deaktiviertes Konto bekommt keine Mails.' },
  ]
  for (const satz of SAETZE) {
    it(`reicht ${satz.code} unveraendert durch: ${satz.message}`, async () => {
      const { client } = fakeClient({ data: null, status: 400, error: satz })
      await expect(setzeMails(client, 'p-bernd', true)).rejects.toMatchObject({
        name: 'AppError', code: satz.code, message: satz.message,
      })
    })
  }
})

describe('sendeTestmail', () => {
  it('ruft mail_testmail_senden mit p_profil_id und p_kennung', async () => {
    const { client, protokoll } = fakeClient({ data: { bereits_angelegt: false }, error: null, status: 200 })

    expect(await sendeTestmail(client, 'p-bernd', 'k-1')).toEqual({ bereitsAngelegt: false })
    expect(protokoll.rpcName).toBe('mail_testmail_senden')
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd', p_kennung: 'k-1' })
  })

  it('meldet einen Klick, der schon angekommen war', async () => {
    const { client } = fakeClient({ data: { bereits_angelegt: true }, error: null, status: 200 })
    expect(await sendeTestmail(client, 'p-bernd', 'k-1')).toEqual({ bereitsAngelegt: true })
  })

  const SAETZE = [
    { code: 'SK133', message: 'Eine Testmail geht nur an Personen, bei denen „E-Mails empfangen“ eingeschaltet ist.' },
    { code: 'SK134', message: 'Eine Testmail geht höchstens einmal in der Minute. Bitte kurz warten.' },
  ]
  for (const satz of SAETZE) {
    it(`reicht ${satz.code} unveraendert durch`, async () => {
      const { client } = fakeClient({ data: null, status: 400, error: satz })
      await expect(sendeTestmail(client, 'p-bernd', 'k-1')).rejects.toMatchObject({
        name: 'AppError', code: satz.code, message: satz.message,
      })
    })
  }
})

describe('versucheMailsErneut und ladeMailStoerungen', () => {
  it('ruft mails_erneut_versuchen ohne Argumente und gibt die Zahl zurueck', async () => {
    const { client, protokoll } = fakeClient({ data: 2, error: null, status: 200 })

    expect(await versucheMailsErneut(client)).toBe(2)
    expect(protokoll.rpcName).toBe('mails_erneut_versuchen')
    expect(protokoll.rpcArgs).toBeUndefined()
  })

  it('ruft mail_stoerungen ohne Argumente und uebersetzt Zahl und Signal', async () => {
    const { client, protokoll } = fakeClient({ data: { gescheitert: 3, versand_steht: true }, error: null, status: 200 })

    expect(await ladeMailStoerungen(client)).toEqual({ gescheitert: 3, versandSteht: true })
    expect(protokoll.rpcName).toBe('mail_stoerungen')
    expect(protokoll.rpcArgs).toBeUndefined()
  })

  it('vertraegt eine Datenbank vor 20261127120200, die nur die Zahl liefert', async () => {
    const { client } = fakeClient({ data: 3, error: null, status: 200 })

    expect(await ladeMailStoerungen(client)).toEqual({ gescheitert: 3, versandSteht: false })
  })

  it('reicht SK002 durch', async () => {
    const { client } = fakeClient({
      data: null, status: 400,
      error: { code: 'SK002', message: 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.' },
    })
    await expect(ladeMailStoerungen(client)).rejects.toMatchObject({ code: 'SK002' })
  })
})

describe('Adresse und Passwort in der Zeile (Spezifikation 3.66)', () => {
  it('bildet email_bestaetigt und hat_passwort ab', async () => {
    const { client } = fakeClient({
      data: [{ ...ROH, email: 'bernd@example.org', email_bestaetigt: true, hat_passwort: true }],
      error: null,
      status: 200,
    })

    const [zeile] = await ladeNutzer(client)
    expect(zeile?.emailBestaetigt).toBe(true)
    expect(zeile?.hatPasswort).toBe(true)
  })

  it('setzt beide auf false, wenn die Schluessel fehlen (Datenbank vor der Migration)', async () => {
    // ROH traegt keinen der beiden Schluessel.
    const { client } = fakeClient({ data: [ROH], error: null, status: 200 })

    const [zeile] = await ladeNutzer(client)
    expect(zeile?.emailBestaetigt).toBe(false)
    expect(zeile?.hatPasswort).toBe(false)
  })
})

describe('schickeStartcode', () => {
  it('ruft nutzer_startcode_schicken mit p_profil_id und gibt die Zeile zurueck', async () => {
    const { client, protokoll } = fakeClient({ data: ROH, error: null, status: 200 })

    expect(await schickeStartcode(client, 'p-bernd')).toEqual(ZEILE)
    expect(protokoll.rpcName).toBe('nutzer_startcode_schicken')
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd' })
  })

  it('reicht SK149 unveraendert durch', async () => {
    const satz = { code: 'SK149', message: 'Dieses Konto hat inzwischen ein Passwort. Die Liste ist neu geladen, bitte noch einmal zurücksetzen.' }
    const { client } = fakeClient({ data: null, status: 400, error: satz })
    await expect(schickeStartcode(client, 'p-bernd')).rejects.toMatchObject({
      name: 'AppError', code: 'SK149', message: satz.message,
    })
  })
})

describe('sendeBestaetigung', () => {
  it('ruft adresse_bestaetigung_senden mit p_profil_id und gibt die Zeile zurueck', async () => {
    const { client, protokoll } = fakeClient({ data: ROH, error: null, status: 200 })

    expect(await sendeBestaetigung(client, 'p-bernd')).toEqual(ZEILE)
    expect(protokoll.rpcName).toBe('adresse_bestaetigung_senden')
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd' })
  })

  it('reicht SK151 unveraendert durch', async () => {
    const satz = { code: 'SK151', message: 'Eine Bestätigung ist gerade erst hinausgegangen. Bitte eine Minute warten.' }
    const { client } = fakeClient({ data: null, status: 400, error: satz })
    await expect(sendeBestaetigung(client, 'p-bernd')).rejects.toMatchObject({
      name: 'AppError', code: 'SK151', message: satz.message,
    })
  })
})
