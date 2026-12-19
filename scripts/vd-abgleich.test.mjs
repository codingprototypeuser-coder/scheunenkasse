// Testet scripts/vd-abgleich.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt
// `node --test scripts/*.test.mjs` aus.
//
// Der Waechter sichert eine Aussage der Verfahrensdokumentation gegen die
// Menge, die supabase/tests/080_unveraenderlichkeit.sql am lebenden Katalog
// nachmisst. Diese Proben sichern den Waechter: Ein Pruefer, der nie rot wird,
// belegt nichts (Ruling R160).
//
//   (a)  das echte Paar — keine Befunde
//   (a2) der Parser liest die echte Siebzehnermenge aus 080
//   (a3) DER ANKER: Literale ausserhalb des erwartet-Blocks zaehlen NICHT mit
//   (a4) fehlt der erwartet-Block, ist das eine Vorbedingung und kein Befund
//   (a5) ein Kommentar, der den Blockanfang zitiert, gilt nicht als Block
//   (b)  DER FALL: eine achtzehnte Buchungstabelle, die im Dokument fehlt
//   (c)  das Dokument nennt eine Tabelle, die keinen Trigger mehr traegt
//   (d)  ein Lueckenverweis im Text ohne Eintrag im Register
//   (e)  ein Registereintrag ohne Frage im Katalog
//   (f)  die Marke fehlt ganz — Vorbedingung, nicht Befund
//   (g)  der Kommandozeilenteil traegt die Rueckgabewerte

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

import {
  tabellenAusDatenbankprobe, tabellenAusDokument,
  lueckenAusDokument, fragenAusKatalog, pruefe,
} from './vd-abgleich.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const WURZEL = join(HIER, '..')

const PROBE = join(WURZEL, 'supabase', 'tests', '080_unveraenderlichkeit.sql')
const DOKUMENT = join(WURZEL, 'docs', 'verfahrensdokumentation.md')
const KATALOG = join(WURZEL, 'docs', 'fragen-steuerberater.md')

const DIE_SIEBZEHN = [
  'bargeld_bewegung', 'bestand_bewegung', 'bestandskorrektur', 'bon',
  'bon_position', 'inventur', 'inventur_position', 'kassenabschluss',
  'kassenabschluss_korrektur', 'kassenabschluss_zaehlung', 'kasseneroeffnung',
  'loeschprotokoll', 'monatsabschluss', 'preisliste_beendung', 'preisliste_position', 'wareneingang',
  'wareneingang_position',
]

/** Eine Datenbankprobe, die nur den erwartet-Block traegt. */
function nurErwartet(...namen) {
  return `create temporary table erwartet (name text primary key);\n`
    + `insert into erwartet values\n  ${namen.map((n) => `('${n}')`).join(', ')};\n`
}

test('(a) das echte Paar traegt keine Befunde', () => {
  const befunde = pruefe({
    dokument: readFileSync(DOKUMENT, 'utf8'),
    katalog: readFileSync(KATALOG, 'utf8'),
    datenbankprobe: readFileSync(PROBE, 'utf8'),
  })
  assert.deepEqual(befunde, [], befunde.map((b) => b.satz).join('\n'))
})

test('(a2) die Datenbankprobe fuehrt genau die siebzehn Tabellen', () => {
  assert.deepEqual(tabellenAusDatenbankprobe(readFileSync(PROBE, 'utf8')), DIE_SIEBZEHN)
})

test('(a3) Literale ausserhalb des erwartet-Blocks zaehlen NICHT mit', () => {
  // Der Fall, der den Waechter falsch faerben wuerde. 080 wimmelt von
  // Literalen, die keine geschuetzten Tabellen sind: Kennungsnamen wie
  // 'kategorie' und 'anna', Bewegungstypen wie 'trinkgeld' und 'verkauf'.
  // Wer die DATEI liest statt des Blocks, nimmt sie alle mit — und meldet
  // danach Befunde, die es nicht gibt, oder uebersieht welche, die es gibt.
  const text = `
    create temporary table kennung (name text primary key, id uuid);
    insert into kennung values
      ('kategorie', '11111111-1111-4111-8111-000000000001'),
      ('profil_fremd', '77777777-7777-4777-8777-000000000001');

    ${nurErwartet('beta', 'alpha')}

    insert into public.bargeld_bewegung (typ) values ('trinkgeld');
    insert into public.bestand_bewegung (typ) values ('verkauf');
  `
  assert.deepEqual(tabellenAusDatenbankprobe(text), ['alpha', 'beta'])
})

test('(a4) fehlt der erwartet-Block, ist das eine Vorbedingung', () => {
  assert.throws(
    () => tabellenAusDatenbankprobe('create temporary table tap (nr serial);'),
    /erwartet/,
  )
})

test('(a5) ein Kommentar, der den Blockanfang zitiert, gilt nicht als Block', () => {
  // Am 17.09.2026 selbst ausgeloest: Der Hinweis in 080, der den Waechter
  // erklaert, ZITIERT die Anweisung — und der Anker griff den Kommentar.
  // Ergebnis war ein Block ohne Literale und fuenfzehn Befunde, die es nicht
  // gab. Deshalb muss die Anweisung eine ZEILE beginnen.
  const text = `-- Der Waechter greift sich \`insert into erwartet values ... ;\` heraus.\n`
    + nurErwartet('beta', 'alpha')
  assert.deepEqual(tabellenAusDatenbankprobe(text), ['alpha', 'beta'])
})

test('(b) eine Tabelle in der Datenbankprobe, die im Dokument fehlt', () => {
  const befunde = pruefe({
    dokument: '<!-- geschuetzte-tabellen -->\n```\nalpha\n```\n',
    katalog: '',
    datenbankprobe: nurErwartet('alpha', 'beta'),
  })
  assert.equal(befunde.length, 1)
  assert.match(befunde[0].satz, /beta/)
  assert.equal(befunde[0].regel, 'tabellen')
})

test('(c) eine Tabelle im Dokument, die keinen Trigger mehr traegt', () => {
  const befunde = pruefe({
    dokument: '<!-- geschuetzte-tabellen -->\n```\nalpha\nbeta\n```\n',
    katalog: '',
    datenbankprobe: nurErwartet('alpha'),
  })
  assert.equal(befunde.length, 1)
  assert.match(befunde[0].satz, /beta/)
})

test('(d) ein Lueckenverweis ohne Eintrag im Register', () => {
  const { register, verweise } = lueckenAusDokument(
    '> **L9 — offen, steuerliche Einschätzung.** Etwas.\n'
    + '| **L1** | Etwas anderes | 1.3 | 1 |\n',
  )
  assert.deepEqual(register, ['L1'])
  assert.deepEqual(verweise, ['L9'])
})

test('(e) ein Registereintrag ohne Frage im Katalog', () => {
  assert.deepEqual(fragenAusKatalog('## Frage 1 — Etwas (Kapitel 1.3, L1)\n'), ['L1'])
})

test('(f) fehlende Marke ist eine Vorbedingung und kein Befund', () => {
  assert.throws(() => tabellenAusDokument('kein Marker hier'), /geschuetzte-tabellen/)
})

test('(g) der Kommandozeilenteil traegt die Rueckgabewerte', () => {
  const ok = spawnSync(process.execPath, [join(HIER, 'vd-abgleich.mjs')], { cwd: WURZEL })
  assert.equal(ok.status, 0, ok.stderr.toString())

  /** Ein Wegwerf-Repository mit genau den drei Dateien, die der Griff liest. */
  function mitRepo(dateien, fn) {
    const wurzel = mkdtempSync(join(tmpdir(), 'vd-cli-'))
    try {
      mkdirSync(join(wurzel, 'docs'), { recursive: true })
      mkdirSync(join(wurzel, 'supabase', 'tests'), { recursive: true })
      for (const [pfad, inhalt] of Object.entries(dateien)) {
        writeFileSync(join(wurzel, pfad), inhalt)
      }
      return fn(spawnSync(process.execPath, [join(HIER, 'vd-abgleich.mjs')], { cwd: wurzel }))
    } finally {
      rmSync(wurzel, { recursive: true, force: true })
    }
  }

  // Befund: die Datenbankprobe kennt alpha, das Dokument nicht.
  mitRepo({
    'docs/verfahrensdokumentation.md': '<!-- geschuetzte-tabellen -->\n```\n```\n',
    'docs/fragen-steuerberater.md': '',
    'supabase/tests/080_unveraenderlichkeit.sql': nurErwartet('alpha'),
  }, (lauf) => {
    assert.equal(lauf.status, 1)
    assert.match(lauf.stdout.toString(), /alpha/)
  })

  // Vorbedingung: ein Dokument ohne die Marke. Exit 2, nicht 1 — der
  // Unterschied ist die Aussage "ich konnte nicht pruefen" gegen "ich habe
  // geprueft und etwas gefunden". Ohne diesen Fall waere ein Drittel des
  // dokumentierten Vertrags unbelegt.
  mitRepo({
    'docs/verfahrensdokumentation.md': 'kein Marker hier\n',
    'docs/fragen-steuerberater.md': '',
    'supabase/tests/080_unveraenderlichkeit.sql': nurErwartet('alpha'),
  }, (lauf) => {
    assert.equal(lauf.status, 2)
    assert.match(lauf.stderr.toString(), /geschuetzte-tabellen/)
  })

  // Vorbedingung: die Datenbankprobe ohne erwartet-Block. Dieselbe Sorte wie
  // die fehlende Marke — nur an der anderen Quelle.
  mitRepo({
    'docs/verfahrensdokumentation.md': '<!-- geschuetzte-tabellen -->\n```\nalpha\n```\n',
    'docs/fragen-steuerberater.md': '',
    'supabase/tests/080_unveraenderlichkeit.sql': 'create temporary table tap (nr serial);',
  }, (lauf) => {
    assert.equal(lauf.status, 2)
    assert.match(lauf.stderr.toString(), /erwartet/)
  })

  // Vorbedingung: die Datenbankprobe fehlt ganz. Der Satz nennt sie beim
  // Namen — eine ENOENT-Meldung taete das nicht.
  mitRepo({
    'docs/verfahrensdokumentation.md': '<!-- geschuetzte-tabellen -->\n```\nalpha\n```\n',
    'docs/fragen-steuerberater.md': '',
  }, (lauf) => {
    assert.equal(lauf.status, 2)
    assert.match(lauf.stderr.toString(), /080_unveraenderlichkeit\.sql/)
  })
})
