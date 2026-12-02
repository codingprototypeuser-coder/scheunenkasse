import assert from 'node:assert/strict'
import {
  APP_URL_FEHLT, DEV_NICHT_FREIGEGEBEN, INHALT_UNLESBAR, POSTFACH_FEHLT, mailinhalt,
} from '../../../src/lib/mailinhalt.ts'
import type { AbgeholteMail, Blatt } from '../../../src/lib/mailinhalt.ts'
import { APP_URL, MAIL_ABRECHNUNG, MAIL_ADRESSE_BESTAETIGEN, MAIL_MONAT, MAIL_TEST } from '../../../src/lib/mailinhalt.fixtures.ts'
import type { Umgebung } from './anfrage.ts'
import { versende } from './versand.ts'
import type { Abhaengigkeiten, Ergebnis } from './versand.ts'

const SMTP = { host: 'smtp.example.org', port: 465, benutzer: 'kasse@example.org', passwort: 'pw', absender: 'kasse@example.org' }
const PROD: Umgebung = { istProd: true, positivliste: new Set(), appUrl: APP_URL, smtp: SMTP }
const DEV_OHNE_LISTE: Umgebung = { istProd: false, positivliste: new Set(), appUrl: APP_URL, smtp: SMTP }

type Gesendet = Parameters<Abhaengigkeiten['sende']>[0]

interface Protokoll {
  abgeholt: number[]
  quittiert: { id: string; ergebnis: Ergebnis; fehler: string | null }[]
  gesendet: Gesendet[]
  blaetter: Blatt[]
  konsole: string[]
}

const PDF_BYTES = new Uint8Array([37, 80, 68, 70])

/** Attrappen, die jeden Aufruf protokollieren. `runden` liefert abholen der Reihe nach. */
function attrappe(
  runden: AbgeholteMail[][],
  anders: Partial<Abhaengigkeiten> = {},
): { a: Abhaengigkeiten; p: Protokoll } {
  const p: Protokoll = { abgeholt: [], quittiert: [], gesendet: [], blaetter: [], konsole: [] }
  let runde = 0
  const a: Abhaengigkeiten = {
    abholen: (anzahl) => {
      p.abgeholt.push(anzahl)
      return Promise.resolve(runden[runde++] ?? [])
    },
    quittieren: (id, ergebnis, fehler) => {
      p.quittiert.push({ id, ergebnis, fehler })
      return Promise.resolve()
    },
    sende: (mail) => {
      p.gesendet.push(mail)
      return Promise.resolve()
    },
    pdf: (blatt) => {
      p.blaetter.push(blatt)
      return Promise.resolve(PDF_BYTES)
    },
    umgebung: PROD,
    frist: Number.MAX_SAFE_INTEGER,
    ...anders,
  }
  return { a, p }
}

/** Faengt jede Konsolenausgabe waehrend `lauf` ab. */
async function mitKonsole<T>(p: Protokoll, lauf: () => Promise<T>): Promise<T> {
  const namen = ['log', 'info', 'debug', 'warn', 'error'] as const
  const vorher = namen.map((n) => console[n])
  for (const n of namen) {
    console[n] = (...teile: unknown[]) => {
      p.konsole.push(`${n}: ${teile.map((t) => typeof t === 'string' ? t : JSON.stringify(t) ?? String(t)).join(' ')}`)
    }
  }
  try {
    return await lauf()
  } finally {
    namen.forEach((n, i) => { console[n] = vorher[i]! })
  }
}

function zeile(nr: number, adresse = `person${String(nr)}@example.org`): AbgeholteMail {
  return { ...MAIL_TEST, id: `id-${String(nr)}`, adresse }
}

Deno.test('dev ohne Liste verwirft', async () => {
  const { a, p } = attrappe([[MAIL_ABRECHNUNG, MAIL_TEST]], { umgebung: DEV_OHNE_LISTE })
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [
    { id: MAIL_ABRECHNUNG.id, ergebnis: 'verworfen', fehler: DEV_NICHT_FREIGEGEBEN },
    { id: MAIL_TEST.id, ergebnis: 'verworfen', fehler: DEV_NICHT_FREIGEGEBEN },
  ])
  assert.equal(p.gesendet.length, 0)
  assert.equal(p.blaetter.length, 0)
  assert.deepEqual(zahl, { versendet: 0, gescheitert: 0, verworfen: 2 })
})

Deno.test('dev mit Liste sendet nur gelistete', async () => {
  const umgebung: Umgebung = { ...DEV_OHNE_LISTE, positivliste: new Set(['verwalter@example.org']) }
  const gelistet = { ...MAIL_TEST, id: 'id-gelistet', adresse: ' Verwalter@Example.ORG ' }
  const fremd = { ...MAIL_TEST, id: 'id-fremd', adresse: 'admin@example.org' }
  const { a, p } = attrappe([[gelistet, fremd]], { umgebung })
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.gesendet.map((g) => g.an), [' Verwalter@Example.ORG '])
  assert.deepEqual(p.quittiert, [
    { id: 'id-gelistet', ergebnis: 'versendet', fehler: null },
    { id: 'id-fremd', ergebnis: 'verworfen', fehler: DEV_NICHT_FREIGEGEBEN },
  ])
  assert.deepEqual(zahl, { versendet: 1, gescheitert: 0, verworfen: 1 })
})

Deno.test('ohne Postfach Fehler, nicht verworfen', async () => {
  const { a, p } = attrappe([[MAIL_ABRECHNUNG, MAIL_TEST]], { umgebung: { ...PROD, smtp: null } })
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [
    { id: MAIL_ABRECHNUNG.id, ergebnis: 'fehler', fehler: POSTFACH_FEHLT },
    { id: MAIL_TEST.id, ergebnis: 'fehler', fehler: POSTFACH_FEHLT },
  ])
  assert.equal(p.gesendet.length, 0)
  assert.equal(p.blaetter.length, 0)
  assert.deepEqual(zahl, { versendet: 0, gescheitert: 2, verworfen: 0 })
})

Deno.test('ohne Postfach in dev: gelistete scheitern, fremde werden verworfen', async () => {
  const umgebung: Umgebung = { ...DEV_OHNE_LISTE, smtp: null, positivliste: new Set(['person1@example.org']) }
  const { a, p } = attrappe([[zeile(1), zeile(2)]], { umgebung })
  await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [
    { id: 'id-1', ergebnis: 'fehler', fehler: POSTFACH_FEHLT },
    { id: 'id-2', ergebnis: 'verworfen', fehler: DEV_NICHT_FREIGEGEBEN },
  ])
})

Deno.test('Erfolg quittiert versendet', async () => {
  const { a, p } = attrappe([[MAIL_ABRECHNUNG, MAIL_MONAT, MAIL_TEST]])
  const zahl = await mitKonsole(p, () => versende(a))
  const erwartet = [MAIL_ABRECHNUNG, MAIL_MONAT, MAIL_TEST].map((m) => mailinhalt(m, APP_URL))
  assert.deepEqual(p.gesendet, [
    { an: MAIL_ABRECHNUNG.adresse, betreff: erwartet[0]!.betreff, text: erwartet[0]!.text, anhang: { dateiname: 'Abrechnung-2026-11-27.pdf', inhalt: PDF_BYTES } },
    { an: MAIL_MONAT.adresse, betreff: erwartet[1]!.betreff, text: erwartet[1]!.text, anhang: { dateiname: 'Monatsabrechnung-2026-11.pdf', inhalt: PDF_BYTES } },
    { an: MAIL_TEST.adresse, betreff: erwartet[2]!.betreff, text: erwartet[2]!.text, anhang: null },
  ])
  // Das PDF entsteht aus dem Blatt von mailinhalt, die Testmail hat keins.
  assert.deepEqual(p.blaetter, [erwartet[0]!.anhang!.blatt, erwartet[1]!.anhang!.blatt])
  assert.equal(p.gesendet[0]!.anhang!.inhalt, PDF_BYTES)
  assert.deepEqual(p.quittiert.map((q) => [q.id, q.ergebnis, q.fehler]), [
    [MAIL_ABRECHNUNG.id, 'versendet', null],
    [MAIL_MONAT.id, 'versendet', null],
    [MAIL_TEST.id, 'versendet', null],
  ])
  assert.deepEqual(zahl, { versendet: 3, gescheitert: 0, verworfen: 0 })
  assert.deepEqual(p.konsole, [])
})

Deno.test('der Link kommt aus MAIL_APP_URL', async () => {
  const { a, p } = attrappe([[MAIL_TEST]], { umgebung: { ...PROD, appUrl: null } })
  await versende(a)
  assert.equal(p.gesendet[0]!.text, mailinhalt(MAIL_TEST, null).text)
  assert.ok(!p.gesendet[0]!.text.includes(APP_URL))
})

Deno.test('SMTP-Fehler quittiert mit versandfehlerSatz', async () => {
  const { a, p } = attrappe([[MAIL_ABRECHNUNG, MAIL_TEST]], {
    sende: (mail) => {
      if (mail.anhang !== null) {
        return Promise.reject({ responseCode: 535, message: 'secret-pw-im-text' })
      }
      p.gesendet.push(mail)
      return Promise.resolve()
    },
  })
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert[0], { id: MAIL_ABRECHNUNG.id, ergebnis: 'fehler', fehler: 'Das Postfach hat die Anmeldung abgelehnt.' })
  assert.ok(!JSON.stringify(p.quittiert).includes('secret-pw-im-text'))
  assert.ok(!p.konsole.join('\n').includes('secret-pw-im-text'))
  // Die naechste Zeile geht trotzdem raus.
  assert.deepEqual(p.quittiert[1], { id: MAIL_TEST.id, ergebnis: 'versendet', fehler: null })
  assert.deepEqual(zahl, { versendet: 1, gescheitert: 1, verworfen: 0 })
})

Deno.test('unlesbare Daten sind ein Fehlversuch, nicht verworfen (FR-I1)', async () => {
  // Als fehler bleibt die Zeile offen: Nach fuenf Versuchen zaehlt sie im
  // Hinweis, und nach einem Redeploy holt „Erneut versuchen“ sie zurueck
  // (nur Mails ohne Code, 3.66).
  const kaputt = { ...MAIL_ABRECHNUNG, id: 'id-kaputt', daten: { abrechnung: {} } }
  const { a, p } = attrappe([[kaputt, MAIL_TEST]])
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [
    { id: 'id-kaputt', ergebnis: 'fehler', fehler: INHALT_UNLESBAR },
    { id: MAIL_TEST.id, ergebnis: 'versendet', fehler: null },
  ])
  assert.deepEqual(zahl, { versendet: 1, gescheitert: 1, verworfen: 0 })
  assert.equal(INHALT_UNLESBAR, 'Die Daten dieser Mail passen nicht zur Versandfunktion.')
  assert.ok(p.konsole.some((z) => z.startsWith('error: ') && z.includes('id-kaputt')))
})

Deno.test('Bestaetigung ohne MAIL_APP_URL: Fehlversuch mit eigenem Satz, nicht INHALT_UNLESBAR (3.67)', async () => {
  const { a, p } = attrappe([[MAIL_ADRESSE_BESTAETIGEN, MAIL_TEST]], { umgebung: { ...PROD, appUrl: null } })
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [
    { id: MAIL_ADRESSE_BESTAETIGEN.id, ergebnis: 'fehler', fehler: APP_URL_FEHLT },
    { id: MAIL_TEST.id, ergebnis: 'versendet', fehler: null },
  ])
  assert.equal(p.gesendet.length, 1)
  assert.deepEqual(zahl, { versendet: 1, gescheitert: 1, verworfen: 0 })
  assert.equal(APP_URL_FEHLT, 'Für diese Mail fehlt die Adresse der App (MAIL_APP_URL).')
})

Deno.test('ein unbekannter Entnahmezweck geht hinaus, mit dem Rohwert im PDF (FR-I1)', async () => {
  const roh = MAIL_ABRECHNUNG.daten as { abrechnung: unknown; geldeintraege: Record<string, unknown>[] }
  const neu = {
    ...MAIL_ABRECHNUNG,
    id: 'id-neuer-zweck',
    daten: { ...roh, geldeintraege: [{ ...roh.geldeintraege[0], zweck: 'getraenke' }] },
  }
  const { a, p } = attrappe([[neu]])
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [{ id: 'id-neuer-zweck', ergebnis: 'versendet', fehler: null }])
  assert.deepEqual(zahl, { versendet: 1, gescheitert: 0, verworfen: 0 })
  assert.ok(JSON.stringify(p.blaetter[0]).includes('Geld entnommen · getraenke'))
})

Deno.test('eine Zeile ohne Kennung haelt den Lauf nicht an', async () => {
  const { a, p } = attrappe([[null as unknown as AbgeholteMail, MAIL_TEST]])
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [{ id: MAIL_TEST.id, ergebnis: 'versendet', fehler: null }])
  assert.deepEqual(zahl, { versendet: 1, gescheitert: 1, verworfen: 0 })
  assert.ok(p.konsole.includes('error: mail-versand: row without id'))
})

Deno.test('ein anderer Fehler aus mailinhalt ist ebenso ein Fehlversuch und haelt den Lauf nicht an', async () => {
  // Ein Getter, der einen rohen TypeError wirft: kein MailinhaltFehler.
  const kaputt = {
    ...MAIL_TEST,
    id: 'id-typeerror',
    get daten(): unknown {
      throw new TypeError('typeerror-geheim')
    },
  }
  const { a, p } = attrappe([[kaputt, MAIL_ABRECHNUNG]])
  await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [
    { id: 'id-typeerror', ergebnis: 'fehler', fehler: INHALT_UNLESBAR },
    { id: MAIL_ABRECHNUNG.id, ergebnis: 'versendet', fehler: null },
  ])
  assert.equal(p.gesendet.length, 1)
  assert.ok(!p.konsole.join('\n').includes('typeerror-geheim'))
})

Deno.test('ein PDF-Fehler quittiert fehler und haelt den Lauf nicht an', async () => {
  let erstes = true
  const { a, p } = attrappe([[MAIL_ABRECHNUNG, MAIL_MONAT]], {
    pdf: () => {
      if (erstes) {
        erstes = false
        return Promise.reject(new Error('pdf-geheim'))
      }
      return Promise.resolve(PDF_BYTES)
    },
  })
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [
    { id: MAIL_ABRECHNUNG.id, ergebnis: 'fehler', fehler: 'Der Versand ist gescheitert.' },
    { id: MAIL_MONAT.id, ergebnis: 'versendet', fehler: null },
  ])
  assert.deepEqual(zahl, { versendet: 1, gescheitert: 1, verworfen: 0 })
  assert.ok(!p.konsole.join('\n').includes('pdf-geheim'))
})

Deno.test('eine Zeile, die vor jeder Pruefung wirft, wird quittiert und haelt den Lauf nicht an', async () => {
  const umgebung: Umgebung = { ...DEV_OHNE_LISTE, positivliste: new Set(['person2@example.org']) }
  const ohneAdresse = { ...zeile(1), adresse: null as unknown as string }
  const { a, p } = attrappe([[ohneAdresse, zeile(2)]], { umgebung })
  const zahl = await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.quittiert, [
    { id: 'id-1', ergebnis: 'fehler', fehler: 'Der Versand ist gescheitert.' },
    { id: 'id-2', ergebnis: 'versendet', fehler: null },
  ])
  assert.deepEqual(zahl, { versendet: 1, gescheitert: 1, verworfen: 0 })
  assert.deepEqual(p.konsole, ['error: mail-versand: row failed id-1'])
})

Deno.test('holt höchstens drei Runden zu je 10', async () => {
  const voll = (r: number) => Array.from({ length: 10 }, (_, i) => zeile(r * 10 + i))
  const { a, p } = attrappe([voll(0), voll(1), voll(2), voll(3)])
  const zahl = await versende(a)
  assert.deepEqual(p.abgeholt, [10, 10, 10])
  assert.equal(p.quittiert.length, 30)
  assert.deepEqual(zahl, { versendet: 30, gescheitert: 0, verworfen: 0 })
})

Deno.test('eine kurze Runde beendet den Lauf', async () => {
  const { a, p } = attrappe([[zeile(1), zeile(2)], [zeile(3)]])
  await versende(a)
  assert.deepEqual(p.abgeholt, [10])
  assert.equal(p.quittiert.length, 2)
})

Deno.test('beginnt nach der Frist keine neue Runde', async () => {
  const frist = 1_000_000
  let zeit = frist - 50_000
  const voll = Array.from({ length: 10 }, (_, i) => zeile(i))
  const { a, p } = attrappe([voll, voll, voll], {
    frist,
    jetzt: () => zeit,
  })
  const abholen = a.abholen
  a.abholen = async (anzahl) => {
    const z = await abholen(anzahl)
    zeit = frist + 1
    return z
  }
  await versende(a)
  assert.deepEqual(p.abgeholt, [10])
  // Die schon abgeholten Zeilen werden trotzdem fertig quittiert.
  assert.equal(p.quittiert.length, 10)
  assert.ok(p.quittiert.every((q) => q.ergebnis === 'versendet'))
})

Deno.test('ein Quittierfehler bricht den Lauf nicht ab', async () => {
  const { a, p } = attrappe([[zeile(1), zeile(2)]], {
    quittieren: (id, ergebnis, fehler) => {
      if (id === 'id-1') return Promise.reject(new Error('quittier-geheim'))
      p.quittiert.push({ id, ergebnis, fehler })
      return Promise.resolve()
    },
  })
  await mitKonsole(p, () => versende(a))
  assert.deepEqual(p.gesendet.map((g) => g.an), ['person1@example.org', 'person2@example.org'])
  assert.deepEqual(p.quittiert, [{ id: 'id-2', ergebnis: 'versendet', fehler: null }])
  assert.ok(p.konsole.some((z) => z.startsWith('error: ') && z.includes('id-1')))
  assert.ok(!p.konsole.join('\n').includes('quittier-geheim'))
})

Deno.test('ein Fehler beim Abholen wirft', async () => {
  const { a, p } = attrappe([], { abholen: () => Promise.reject(new Error('rpc-kaputt')) })
  await assert.rejects(mitKonsole(p, () => versende(a)), /rpc-kaputt/)
  assert.equal(p.quittiert.length, 0)
})

Deno.test('die Konsole nennt nur Kennungen, nie Adresse, Betreff oder Fehlertext', async () => {
  let n = 0
  const zeilen = [
    { ...MAIL_ABRECHNUNG, id: 'id-a', adresse: 'geheim-a@example.org' },
    { ...MAIL_MONAT, id: 'id-b', adresse: 'geheim-b@example.org' },
    { ...MAIL_ABRECHNUNG, id: 'id-c', adresse: 'geheim-c@example.org', daten: {} },
    { ...MAIL_TEST, id: 'id-d', adresse: 'geheim-d@example.org' },
  ]
  const { a, p } = attrappe([zeilen], {
    sende: () => {
      n++
      return n === 1 ? Promise.reject({ code: 'EAUTH', message: 'marke-smtp', response: 'marke-antwort' }) : Promise.resolve()
    },
    pdf: (blatt) => blatt.titel.startsWith('Monats') ? Promise.reject(new Error('marke-pdf')) : Promise.resolve(PDF_BYTES),
    quittieren: (id) => id === 'id-d' ? Promise.reject(new Error('marke-quittieren')) : Promise.resolve(),
  })
  await mitKonsole(p, () => versende(a))
  assert.ok(p.konsole.length > 0)
  const alles = p.konsole.join('\n')
  const betreffe = zeilen.flatMap((z) => {
    try {
      return [mailinhalt(z, APP_URL).betreff]
    } catch {
      return []
    }
  })
  for (const verboten of [...zeilen.map((z) => z.adresse), ...betreffe, 'marke-smtp', 'marke-antwort', 'marke-pdf', 'marke-quittieren']) {
    assert.ok(!alles.includes(verboten), `Konsole enthaelt ${verboten}`)
  }
  for (const z of p.konsole) {
    assert.match(z, /^(warn|error): mail-versand: [a-z ]+ id-[a-d]$/)
  }
})
