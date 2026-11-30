// Testet scripts/ki-konfig.mjs mit node:test (`npm run test:tools`).
// fetch ist ersetzt und der Schluessel liegt in einer Temp-Datei; es geht
// nichts ins Netz, und die echte Schluesseldatei wird nie gelesen.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  BEKANNTE_MODELLE, SCHLUESSEL_DATEI, bewerte, hauptlauf, leseSchluessel, modellAusArgs, pruefeSchluessel, secretsFuer, zeige,
} from './ki-konfig.mjs'

const SCHLUESSEL = 'sk-ant-api03-GEHEIM_test-123'
const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'ki-konfig-'))
after(() => fs.rmSync(ordner, { recursive: true, force: true }))

/** Eine Schluesseldatei im Temp-Ordner. */
function datei(inhalt, modus = 0o600) {
  const d = path.join(ordner, `key-${Math.random().toString(36).slice(2)}`)
  fs.writeFileSync(d, inhalt, { mode: modus })
  fs.chmodSync(d, modus)
  return d
}

/** Faengt alles ab, was auf die Konsole geht. */
async function ausgabeVon(f) {
  const zeilen = []
  const alt = {}
  for (const k of ['log', 'info', 'warn', 'error']) {
    alt[k] = console[k]
    console[k] = (...a) => zeilen.push(a.join(' '))
  }
  try {
    const wert = await f()
    return { wert, text: zeilen.join('\n') }
  } finally {
    Object.assign(console, alt)
  }
}

/**
 * Ersetzt fetch: protokolliert jeden Aufruf und antwortet aus `antworten`
 * (Funktion von {methode, pfad, rumpf}). Der Token ist ein Platzhalter.
 */
async function mitFetch(antworten, lauf) {
  const aufrufe = []
  const altFetch = globalThis.fetch
  const altToken = process.env.SUPABASE_ACCESS_TOKEN
  globalThis.fetch = async (url, init = {}) => {
    const pfad = new URL(url).pathname.replace(/^\/v1\/projects\/[^/]+/, '')
    const aufruf = { url: String(url), methode: init.method, pfad, rumpf: init.body === undefined ? undefined : JSON.parse(init.body), kopf: init.headers }
    aufrufe.push(aufruf)
    return antworten(aufruf)
  }
  process.env.SUPABASE_ACCESS_TOKEN = 'platzhalter'
  try {
    return { ...(await ausgabeVon(lauf)), aufrufe }
  } finally {
    globalThis.fetch = altFetch
    if (altToken === undefined) delete process.env.SUPABASE_ACCESS_TOKEN
    else process.env.SUPABASE_ACCESS_TOKEN = altToken
  }
}

/** Ein Projekt, das POST /secrets speichert und GET /secrets mit Pruefsummen beantwortet. */
function projekt(vorher = []) {
  const stand = new Map(vorher.map((s) => [s.name, s.value]))
  return ({ methode, pfad, rumpf }) => {
    if (pfad === '/secrets' && methode === 'POST') {
      for (const s of rumpf) stand.set(s.name, s.value)
      return new Response('', { status: 201 })
    }
    if (pfad === '/secrets' && methode === 'GET') {
      const liste = [{ name: 'SUPABASE_URL', value: sha('x') }, ...[...stand].map(([name, value]) => ({ name, value: sha(value) }))]
      return new Response(JSON.stringify(liste), { status: 200 })
    }
    return new Response('nicht erwartet', { status: 404, statusText: 'Not Found' })
  }
}

test('pruefeSchluessel: Form sk-ant-, kein Leerraum, nie mit dem Wert in der Meldung', () => {
  assert.equal(pruefeSchluessel(SCHLUESSEL), null)
  for (const schlecht of ['', 'sk-ant-a b', 'sk-ant-a\nb', 'sk-proj-abc', 'GEHEIM', 'sk-ant-', 'SK-ANT-abc']) {
    const satz = pruefeSchluessel(schlecht)
    assert.notEqual(satz, null, JSON.stringify(schlecht))
    // 'sk-ant-' steht als Hinweis auf die Form im Satz; jeder laengere Wert nie.
    if (schlecht.length > 'sk-ant-'.length) assert.equal(satz.includes(schlecht), false, 'Wert in der Meldung')
  }
  assert.match(pruefeSchluessel(null), /leer/)
})

test('leseSchluessel: trimmt den Zeilenumbruch von pbpaste', () => {
  assert.deepEqual(leseSchluessel(datei(`${SCHLUESSEL}\n`)), { schluessel: SCHLUESSEL, warnung: null, fehler: null })
})

test('leseSchluessel: fehlende Datei, leere Datei, Unsinn', () => {
  assert.match(leseSchluessel(path.join(ordner, 'gibt-es-nicht')).fehler, /fehlt/)
  assert.match(leseSchluessel(datei('  \n')).fehler, /leer/)
  assert.match(leseSchluessel(datei('kein schluessel')).fehler, /Leerraum/)
  assert.match(leseSchluessel(datei('{"key":"x"}')).fehler, /nicht wie ein Anthropic-Schlüssel/)
})

test('leseSchluessel: warnt bei einer Datei, die andere lesen koennen', () => {
  const g = leseSchluessel(datei(SCHLUESSEL, 0o644))
  assert.equal(g.schluessel, SCHLUESSEL)
  assert.match(g.warnung, /644/)
  assert.equal(g.warnung.includes(SCHLUESSEL), false)
})

test('die Vorgabe der Schluesseldatei ist relativ wie in db-query.mjs', () => {
  assert.equal(SCHLUESSEL_DATEI, 'ae_localdocs/anthropic-key')
  assert.equal(path.isAbsolute(SCHLUESSEL_DATEI), false)
})

test('modellAusArgs: optional, nur bekannte Modelle, nur in der Form mit =', () => {
  assert.deepEqual(modellAusArgs(['dev']), { modell: null, fehler: null })
  assert.deepEqual(modellAusArgs(['dev', '--modell=claude-haiku-5-5']), { modell: 'claude-haiku-5-5', fehler: null })
  for (const falsch of ['gpt-5', '', 'claude-sonnet-5.5', 'claude-haiku-4-5', 'claude-opus-5-5']) {
    assert.match(modellAusArgs(['dev', `--modell=${falsch}`]).fehler, /kein bekanntes Modell/, falsch)
  }
  assert.match(modellAusArgs(['dev', '--modell=claude-haiku-5-5', '--modell=claude-sonnet-5-5']).fehler, /mehrfach/)
  assert.match(modellAusArgs(['dev', '--setzen', '--modell', 'claude-haiku-5-5']).fehler, /--modell=NAME/)
})

test('die Modellliste ist dieselbe wie KI_MODELLE im Vertrag src/lib/kassenzettelki.ts', () => {
  const vertrag = fs.readFileSync(new URL('../src/lib/kassenzettelki.ts', import.meta.url), 'utf8')
  const liste = BEKANNTE_MODELLE.map((m) => `'${m}'`).join(', ')
  assert.ok(vertrag.includes(`export const KI_MODELLE: readonly string[] = [${liste}]`))
})

test('secretsFuer: Schluessel immer, KI_MODELL nur auf Wunsch', () => {
  assert.deepEqual(secretsFuer('k', null), [{ name: 'ANTHROPIC_API_KEY', value: 'k' }])
  assert.deepEqual(secretsFuer('k', 'claude-haiku-5-5'), [
    { name: 'ANTHROPIC_API_KEY', value: 'k' },
    { name: 'KI_MODELL', value: 'claude-haiku-5-5' },
  ])
})

test('zeige nennt Namen, nie den Schluessel', async () => {
  const { text } = await ausgabeVon(() => zeige(secretsFuer(SCHLUESSEL, 'claude-haiku-5-5')))
  assert.equal(text.includes(SCHLUESSEL), false)
  assert.match(text, /ANTHROPIC_API_KEY/)
  assert.match(text, /KI_MODELL = claude-haiku-5-5/)
})

const s = (name, wert) => ({ name, value: sha(wert) })
const zustand = (b, name) => b.zeilen.find((z) => z.name === name)?.zustand

test('bewerte: gleicher Schluessel, kein Modell ist vollstaendig', () => {
  const b = bewerte([s('ANTHROPIC_API_KEY', SCHLUESSEL)], { schluesselDigest: sha(SCHLUESSEL), modell: null })
  assert.equal(b.vollstaendig, true)
  assert.equal(zustand(b, 'KI_MODELL'), 'fehlt (Vorgabe claude-sonnet-5-5)')
})

test('bewerte: anderer Schluessel weicht ab, fehlender fehlt', () => {
  assert.equal(zustand(bewerte([s('ANTHROPIC_API_KEY', 'anders')], { schluesselDigest: sha(SCHLUESSEL), modell: null }), 'ANTHROPIC_API_KEY'), 'weicht ab')
  const fehlt = bewerte([], { schluesselDigest: sha(SCHLUESSEL), modell: null })
  assert.equal(zustand(fehlt, 'ANTHROPIC_API_KEY'), 'fehlt')
  assert.equal(fehlt.vollstaendig, false)
})

test('bewerte: ohne lokale Datei zaehlt nur, dass ein Schluessel gesetzt ist', () => {
  assert.equal(bewerte([s('ANTHROPIC_API_KEY', 'irgendeiner')], { schluesselDigest: null, modell: null }).vollstaendig, true)
})

test('bewerte: erkennt bekannte Modelle an der Pruefsumme, meldet unbekannte', () => {
  const haiku = bewerte([s('ANTHROPIC_API_KEY', 'k'), s('KI_MODELL', 'claude-haiku-5-5')], { schluesselDigest: sha('k'), modell: null })
  assert.equal(zustand(haiku, 'KI_MODELL'), 'claude-haiku-5-5')
  assert.equal(haiku.vollstaendig, true)
  const fremd = bewerte([s('ANTHROPIC_API_KEY', 'k'), s('KI_MODELL', 'Unsinn')], { schluesselDigest: sha('k'), modell: null })
  assert.equal(zustand(fremd, 'KI_MODELL'), 'unbekannt')
  assert.equal(fremd.vollstaendig, false)
})

test('bewerte: ein verlangtes Modell muss genau gesetzt sein', () => {
  const e = { schluesselDigest: sha('k'), modell: 'claude-haiku-5-5' }
  assert.equal(bewerte([s('ANTHROPIC_API_KEY', 'k'), s('KI_MODELL', 'claude-haiku-5-5')], e).vollstaendig, true)
  assert.equal(bewerte([s('ANTHROPIC_API_KEY', 'k'), s('KI_MODELL', 'claude-sonnet-5-5')], e).vollstaendig, false)
  assert.equal(bewerte([s('ANTHROPIC_API_KEY', 'k')], e).vollstaendig, false)
})

test('hauptlauf: unbekanntes Projekt und --modell ohne --setzen sind 2, ohne Netz', async () => {
  const a = await mitFetch(projekt(), () => hauptlauf(['staging'], { datei: datei(SCHLUESSEL) }))
  assert.equal(a.wert, 2)
  const b = await mitFetch(projekt(), () => hauptlauf(['dev', '--modell=claude-haiku-5-5'], { datei: datei(SCHLUESSEL) }))
  assert.equal(b.wert, 2)
  assert.deepEqual([...a.aufrufe, ...b.aufrufe], [])
})

test('hauptlauf ohne --setzen liest nur: kein POST', async () => {
  const { wert, aufrufe, text } = await mitFetch(projekt([{ name: 'ANTHROPIC_API_KEY', value: SCHLUESSEL }]), () => hauptlauf(['dev'], { datei: datei(SCHLUESSEL) }))
  assert.equal(wert, 0)
  assert.deepEqual(aufrufe.map((x) => `${x.methode} ${x.pfad}`), ['GET /secrets'])
  assert.equal(text.includes(SCHLUESSEL), false)
})

test('hauptlauf ohne --setzen und ohne Datei: zeigt nur gesetzt oder fehlt', async () => {
  const fehlt = path.join(ordner, 'keine-datei')
  const leer = await mitFetch(projekt(), () => hauptlauf(['prod'], { datei: fehlt }))
  assert.equal(leer.wert, 1)
  assert.match(leer.text, /ANTHROPIC_API_KEY\s+fehlt/)
  const da = await mitFetch(projekt([{ name: 'ANTHROPIC_API_KEY', value: 'x' }]), () => hauptlauf(['prod'], { datei: fehlt }))
  assert.equal(da.wert, 0)
  assert.match(da.text, /nur prüfbar, ob ein Schlüssel gesetzt ist/)
})

test('hauptlauf --setzen: POST mit dem Schluessel aus der Datei, dann Gegenlesen, nie in der Ausgabe', async () => {
  const { wert, aufrufe, text } = await mitFetch(projekt(), () => hauptlauf(['dev', '--setzen', '--modell=claude-haiku-5-5'], { datei: datei(`${SCHLUESSEL}\n`) }))
  assert.equal(wert, 0)
  assert.deepEqual(aufrufe.map((x) => `${x.methode} ${x.pfad}`), ['POST /secrets', 'GET /secrets'])
  assert.match(aufrufe[0].url, /^https:\/\/api\.supabase\.com\/v1\/projects\/swgzdjwxedstqaednphx\/secrets$/)
  assert.deepEqual(aufrufe[0].rumpf, [
    { name: 'ANTHROPIC_API_KEY', value: SCHLUESSEL },
    { name: 'KI_MODELL', value: 'claude-haiku-5-5' },
  ])
  assert.equal(aufrufe[0].kopf.Authorization, 'Bearer platzhalter')
  assert.equal(text.includes(SCHLUESSEL), false)
  assert.match(text, /ANTHROPIC_API_KEY\s+gesetzt/)
})

test('hauptlauf --setzen ohne brauchbare Datei: 2 und kein Aufruf', async () => {
  const { wert, aufrufe } = await mitFetch(projekt(), () => hauptlauf(['dev', '--setzen'], { datei: path.join(ordner, 'fehlt') }))
  assert.equal(wert, 2)
  assert.deepEqual(aufrufe, [])
})

test('hauptlauf --setzen: Gegenlesen weicht ab ist 1', async () => {
  // Ein Projekt, das POST quittiert, aber nichts speichert.
  const vergesslich = ({ methode }) => methode === 'POST'
    ? new Response('', { status: 201 })
    : new Response(JSON.stringify([{ name: 'ANTHROPIC_API_KEY', value: sha('alt') }]), { status: 200 })
  const { wert, text } = await mitFetch(vergesslich, () => hauptlauf(['prod', '--setzen'], { datei: datei(SCHLUESSEL) }))
  assert.equal(wert, 1)
  assert.match(text, /weicht ab/)
  assert.match(text, /Nicht weitermachen/)
})

test('hauptlauf --setzen: Fehler der API ist 3, ihr Text wird beim Setzen nicht zitiert', async () => {
  const zitiert = () => new Response(`{"message":"bad value ${SCHLUESSEL}"}`, { status: 400, statusText: 'Bad Request' })
  const { wert, text } = await mitFetch(zitiert, () => hauptlauf(['dev', '--setzen'], { datei: datei(SCHLUESSEL) }))
  assert.equal(wert, 3)
  assert.match(text, /400/)
  assert.equal(text.includes(SCHLUESSEL), false)
})

test('der Schluessel steht nie in argv: hauptlauf nimmt ihn nur aus der Datei', async () => {
  // Ein Schluessel als Argument wird nicht beachtet; ohne Datei gibt es nichts zu setzen.
  const { wert, aufrufe } = await mitFetch(projekt(), () => hauptlauf(['dev', '--setzen', SCHLUESSEL], { datei: path.join(ordner, 'fehlt') }))
  assert.equal(wert, 2)
  assert.deepEqual(aufrufe, [])
})
