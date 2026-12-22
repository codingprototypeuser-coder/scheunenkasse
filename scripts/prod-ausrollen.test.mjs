// Testet die Helfer des Skills .claude/skills/prod-ausrollen/ mit node:test
// (`npm run test:tools`; der Glob dort ist nicht rekursiv, deshalb liegt der
// Test hier und importiert aus dem Skill-Ordner).
//
// Kein Test geht ins Netz oder liest ae_localdocs, denn die CI hat beides
// nicht: fetch ist ersetzt, npx ist ein Skript im Temp-Ordner, das nur
// protokolliert und supabase/.temp/project-ref schreibt, und Abbilder,
// Rumpfdateien und Repositories entstehen zur Testzeit. origin ist dort ein
// Bare-Repository im Temp-Ordner; pa_stand_pruefen holt von ihm, und der
// Merge-Block aus dem SKILL.md pusht in es.
//
// scripts/fixtures/migrationsliste-prod-vor.txt ist die Ausgabe von
// `migration list` aus dem Ausflug vom 08.12.2026 (prod, vor 20261208110000);
// sie traegt nur Versionen und Zeiten. Die Leerzeichen am Zeilenende und die
// Leerzeilen am Schluss sind entfernt, damit `git diff --check` sauber bleibt;
// der Leser trimmt jede Zelle ohnehin.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { leseListe, pruefeListe } from '../.claude/skills/prod-ausrollen/migrationsliste.mjs'
import { MINDESTZEILEN, NUR_DEV, vergleicheAbbilder } from '../.claude/skills/prod-ausrollen/abbild-diff.mjs'
import { hauptlauf as rumpfLauf, istEszip, zaehle } from '../.claude/skills/prod-ausrollen/rumpf.mjs'
import { ausgabe } from '../.claude/skills/prod-ausrollen/gemeinsam.mjs'
import { FUNKTIONEN as MODULE } from './funktion-importe.mjs'

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SKILL = path.join(WURZEL, '.claude/skills/prod-ausrollen')
const LISTE_VOR = path.join(WURZEL, 'scripts/fixtures/migrationsliste-prod-vor.txt')
const DEV = 'swgzdjwxedstqaednphx'
const PROD = 'cvyvclvxoiozyskdlgxg'
const TOKEN = 'sbp_PLATZHALTER_geheim_123'

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'prod-ausrollen-'))
after(() => fs.rmSync(ordner, { recursive: true, force: true }))

let zaehler = 0
/** Eine Datei im Temp-Ordner. */
function datei(inhalt, endung = '.txt') {
  const d = path.join(ordner, `d${++zaehler}${endung}`)
  fs.writeFileSync(d, inhalt)
  return d
}

/** Startet einen Helfer als Skript (so, wie der Skill ihn ruft). */
function lauf(helfer, args, { cwd = WURZEL } = {}) {
  const r = spawnSync(process.execPath, [path.join(SKILL, helfer), ...args], { cwd, encoding: 'utf8' })
  const zeilen = r.stdout.trimEnd().split('\n')
  return { status: r.status, zeilen, letzte: zeilen.at(-1), text: r.stdout + r.stderr }
}

// --- Migrationsliste ---------------------------------------------------------

const vorText = fs.readFileSync(LISTE_VOR, 'utf8')
const nachText = vorText.replace(/`20261208110000` \| ` ` +\|/, '`20261208110000` | `20261208110000` |')

test('Migrationsliste: die echte Tabelle vor dem Einspielen ergibt genau die eine offene Version', () => {
  const liste = leseListe(vorText)
  assert.equal(liste.form, 'tabelle')
  assert.equal(liste.zeilen.length, 107)
  assert.deepEqual(liste.unlesbar, [])
  const e = pruefeListe(liste, ['20261208110000'], 'vor')
  assert.equal(e.ok, true, e.gruende.join('; '))
  assert.deepEqual(e.offen, ['20261208110000'])
})

test('Migrationsliste: vor dem Einspielen ist jede andere Erwartung ein Abbruch', () => {
  const liste = leseListe(vorText)
  assert.equal(pruefeListe(liste, ['20261208110000', '20261208100200'], 'vor').ok, false)
  assert.equal(pruefeListe(liste, ['20261209000000'], 'vor').ok, false)
})

test('Migrationsliste: nach dem Einspielen gilt der Modus nach, und vor meldet Abbruch', () => {
  assert.notEqual(nachText, vorText, 'die Ersetzung muss die letzte Zeile treffen')
  const liste = leseListe(nachText)
  const nach = pruefeListe(liste, ['20261208110000'], 'nach')
  assert.equal(nach.ok, true, nach.gruende.join('; '))
  const vor = pruefeListe(liste, ['20261208110000'], 'vor')
  assert.equal(vor.ok, false)
  assert.match(vor.gruende.join(' '), /offen ist nichts/)
  // nach mit der Liste von vorher: die Version ist noch offen
  assert.equal(pruefeListe(leseListe(vorText), ['20261208110000'], 'nach').ok, false)
  // nach mit einer Version, die es gar nicht gibt
  assert.match(pruefeListe(liste, ['20261209000000'], 'nach').gruende.join(' '), /nicht lokal und fern: 20261209000000/)
})

test('Migrationsliste: eine ferne Version ohne Datei ist in beiden Modi ein Abbruch', () => {
  const text = `${vorText}   \` \`              | \`20261201000000\` | \`2026-12-01 00:00:00\`\n`
  for (const modus of ['vor', 'nach']) {
    const e = pruefeListe(leseListe(text), ['20261208110000'], modus)
    assert.equal(e.ok, false)
    assert.match(e.gruende.join(' '), /fern ohne Datei: 20261201000000/)
  }
})

test('Migrationsliste: local != remote ist ein Abbruch', () => {
  const text = vorText.replace('`20261208100200` | `20261208100200`', '`20261208100200` | `20261208100299`')
  assert.notEqual(text, vorText)
  const e = pruefeListe(leseListe(text), ['20261208110000'], 'vor')
  assert.equal(e.ok, false)
  assert.match(e.gruende.join(' '), /local != remote: 20261208100200\/20261208100299/)
})

test('Migrationsliste: keine erkannte Zeile und unlesbare Zeilen sind Abbrueche', () => {
  for (const modus of ['vor', 'nach']) {
    const leer = pruefeListe(leseListe('Initialising login role...\nkeine Liste\n'), ['20261208110000'], modus)
    assert.equal(leer.ok, false)
    assert.match(leer.gruende.join(' '), /keine Zeile erkannt/)
  }
  const kaputt = pruefeListe(leseListe(`${vorText}   \`20261209000000\` | kaputt | x\n`), ['20261208110000'], 'vor')
  assert.equal(kaputt.ok, false)
  assert.match(kaputt.gruende.join(' '), /unlesbar/)
})

test('Migrationsliste: Tabelle mit fuehrendem Strich und JSON (selbst gebaut) lesen sich gleich', () => {
  const strich = '| Local | Remote | Time |\n|---|---|---|\n| 20261208100200 | 20261208100200 | x |\n| 20261208110000 |  | y |\n'
  const objekt = { migrations: [{ local: '20261208100200', remote: '20261208100200' }, { local: '20261208110000', remote: '' }] }
  const formen = [
    leseListe(strich),
    leseListe(JSON.stringify(objekt)),
    leseListe(`Initialising login role...\n${JSON.stringify(objekt)}\n`),
    leseListe(JSON.stringify(objekt, null, 2)),
    leseListe(JSON.stringify(objekt.migrations)),
  ]
  for (const liste of formen) {
    const e = pruefeListe(liste, ['20261208110000'], 'vor')
    assert.equal(e.ok, true, `${liste.form}: ${e.gruende.join('; ')}`)
    assert.equal(e.zeilen, 2)
  }
  const kaputt = leseListe(JSON.stringify({ migrations: [{ local: 'abc', remote: '' }] }))
  assert.equal(pruefeListe(kaputt, ['20261208110000'], 'vor').ok, false)
})

test('Migrationsliste als Skript: ok mit 0, ABBRUCH mit 1, falscher Aufruf mit 2', () => {
  const gut = lauf('migrationsliste.mjs', ['vor', LISTE_VOR, '20261208110000'])
  assert.equal(gut.status, 0, gut.text)
  assert.match(gut.letzte, /^ok vor dem Einspielen: 107 Zeilen \(tabelle\), offen 20261208110000,/)

  const nach = lauf('migrationsliste.mjs', ['nach', datei(nachText), '20261208110000'])
  assert.equal(nach.status, 0, nach.text)
  assert.match(nach.letzte, /^ok nach dem Einspielen/)

  const schlecht = lauf('migrationsliste.mjs', ['nach', LISTE_VOR, '20261208110000'])
  assert.equal(schlecht.status, 1)
  assert.match(schlecht.letzte, /^ABBRUCH nach dem Einspielen: noch offen: 20261208110000/)

  for (const args of [[], ['vor', LISTE_VOR], ['zwischen', LISTE_VOR, '20261208110000'], ['vor', LISTE_VOR, '2026120811'], ['vor', path.join(ordner, 'fehlt.txt'), '20261208110000']]) {
    const r = lauf('migrationsliste.mjs', args)
    assert.equal(r.status, 2, `${JSON.stringify(args)}: ${r.text}`)
    assert.match(r.letzte, /^ABBRUCH /)
  }
})

/**
 * Die Liste in der JSON-Form, wie `migration list --linked` sie im
 * Agentenmodus nach stdout schreibt (gemessen am 08.12.2026 in dev, CLI
 * 3.5.0): eine Zeile, die Versionen aus der Tabellen-Fixture, dazu target.
 */
function alsJsonListe(text, ref) {
  const migrations = leseListe(text).zeilen.map(({ local, remote }) => ({ local, remote, time: 'x' }))
  return `${JSON.stringify({ migrations, message: 'Migrations listed', target: { kind: 'linked', project_ref: ref, environment: 'production' } })}\n`
}

test('Migrationsliste: --projekt verlangt, dass die JSON-Liste von genau diesem Projekt stammt', () => {
  const prodVor = datei(alsJsonListe(vorText, PROD))
  const gut = lauf('migrationsliste.mjs', ['vor', '--projekt', 'prod', prodVor, '20261208110000'])
  assert.equal(gut.status, 0, gut.text)
  assert.match(gut.letzte, new RegExp(`^ok vor dem Einspielen: 107 Zeilen \\(json, von ${PROD}\\), offen 20261208110000,`))

  // Der Fall aus der Gegenlesung: eine Liste von dev sieht nach dem Einspielen aus.
  const devNach = datei(alsJsonListe(nachText, DEV))
  assert.equal(lauf('migrationsliste.mjs', ['nach', devNach, '20261208110000']).status, 0, 'ohne --projekt faellt es nicht auf')
  const falsch = lauf('migrationsliste.mjs', ['nach', '--projekt', 'prod', devNach, '20261208110000'])
  assert.equal(falsch.status, 1, falsch.text)
  assert.match(falsch.letzte, new RegExp(`^ABBRUCH nach dem Einspielen: die Liste stammt von ${DEV}, erwartet prod \\(${PROD}\\)`))

  const tabelle = lauf('migrationsliste.mjs', ['vor', '--projekt', 'prod', LISTE_VOR, '20261208110000'])
  assert.equal(tabelle.status, 1, tabelle.text)
  assert.match(tabelle.letzte, /die Liste nennt kein Projekt \(tabelle\)/)

  const ohneZiel = datei(`${JSON.stringify({ migrations: leseListe(vorText).zeilen })}\n`)
  assert.equal(lauf('migrationsliste.mjs', ['vor', '--projekt', 'prod', ohneZiel, '20261208110000']).status, 1)

  for (const args of [['vor', '--projekt', 'test', prodVor, '20261208110000'], ['vor', prodVor, '20261208110000', '--projekt']]) {
    const r = lauf('migrationsliste.mjs', args)
    assert.equal(r.status, 2, `${JSON.stringify(args)}: ${r.text}`)
    assert.match(r.letzte, /^ABBRUCH falscher Aufruf: --projekt dev oder prod\./)
  }
})

// --- Abbild-Vergleich --------------------------------------------------------

const GRUND = [
  'migration 20260901080000',
  'migration 20261208110000',
  'erweiterung pg_net in extensions',
  'schema public',
  'relation public.artikel art=r rls=true force=false replident=d',
  'funktion public.monatsabschluss_buchen(p_monat text) -> jsonb sprache=plpgsql volatil=v definer=true config=search_path="" rumpf=18d47934',
]
const abbildText = (zeilen) => `${[...zeilen].sort().join('\n')}\n`
const devZeilen = [...GRUND, NUR_DEV]

test('Abbild: dev mit pgtap gegen prod ohne ist gleich', () => {
  const e = vergleicheAbbilder(abbildText(devZeilen), abbildText(GRUND), { mindestens: 3 })
  assert.equal(e.ok, true, e.gruende.join('; '))
  assert.deepEqual([e.nurDev, e.nurProd], [[], []])
})

test('Abbild: Leerraum wird zusammengezogen wie in abbild.sql', () => {
  const dev = abbildText(devZeilen).replace(NUR_DEV, 'erweiterung   pgtap in extensions')
  assert.equal(vergleicheAbbilder(dev, abbildText(GRUND), { mindestens: 3 }).ok, true)
})

test('Abbild: jede andere Zeile auf nur einer Seite ist ein Abbruch und wird genannt', () => {
  const zusatz = 'policy public.artikel.lesen cmd=r permissive=true rollen=authenticated using=true check=-'
  const nurProd = vergleicheAbbilder(abbildText(devZeilen), abbildText([...GRUND, zusatz]), { mindestens: 3 })
  assert.equal(nurProd.ok, false)
  assert.deepEqual(nurProd.nurProd, [zusatz])
  const anders = devZeilen.map((z) => z.replace('rumpf=18d47934', 'rumpf=00000000'))
  const rumpf = vergleicheAbbilder(abbildText(anders), abbildText(GRUND), { mindestens: 3 })
  assert.equal(rumpf.ok, false)
  assert.equal(rumpf.nurDev.length, 1)
  assert.equal(rumpf.nurProd.length, 1)
})

test('Abbild: dev gegen dev, vertauschte und leere Dateien sind Abbrueche', () => {
  const dev = abbildText(devZeilen)
  const beideDev = vergleicheAbbilder(dev, dev, { mindestens: 3 })
  assert.equal(beideDev.ok, false, 'ein leerer diff zweier dev-Abbilder darf nie gruen sein')
  assert.match(beideDev.gruende.join(' '), /prod-Abbild trägt/)
  const vertauscht = vergleicheAbbilder(abbildText(GRUND), dev, { mindestens: 3 })
  assert.equal(vertauscht.ok, false)
  assert.match(vertauscht.gruende.join(' '), /dev-Abbild trägt .* nicht/)
  const leer = vergleicheAbbilder(dev, '', { mindestens: 3 })
  assert.equal(leer.ok, false)
  assert.match(leer.gruende.join(' '), /Das prod-Abbild ist leer/)
  assert.equal(vergleicheAbbilder('', '', { mindestens: 0 }).ok, false)
})

test('Abbild: npm-Kopf und Text ohne migration-Zeile sind Abbrueche', () => {
  const kopf = `> scheunenkasse@1.8.0 db:abbild\n> node scripts/db-abbild.mjs\n\n${abbildText(GRUND)}`
  assert.match(vergleicheAbbilder(abbildText(devZeilen), kopf, { mindestens: 3 }).gruende.join(' '), /Kopf von npm/)
  const fremd = vergleicheAbbilder(`${NUR_DEV}\nirgendwas\n`, 'irgendwas\n', { mindestens: 1 })
  assert.equal(fremd.ok, false)
  assert.match(fremd.gruende.join(' '), /kein Abbild/)
})

test('Abbild als Skript: die Grenze von mehr als 1000 Zeilen gilt fest', () => {
  assert.equal(MINDESTZEILEN, 1001)
  const kurz = lauf('abbild-diff.mjs', [datei(abbildText(devZeilen)), datei(abbildText(GRUND))])
  assert.equal(kurz.status, 1, 'kurz und sonst gleich ist trotzdem ein Abbruch')
  assert.match(kurz.letzte, /^ABBRUCH .*zu kurz/)

  const viele = Array.from({ length: 1000 }, (_, i) => `spalte public.probe.s${String(i).padStart(4, '0')} typ=integer notnull=false`)
  const gross = [...GRUND, ...viele]
  const gut = lauf('abbild-diff.mjs', [datei(abbildText([...gross, NUR_DEV])), datei(abbildText(gross))])
  assert.equal(gut.status, 0, gut.text)
  assert.equal(gut.letzte, `ok Abbilder gleich bis auf „${NUR_DEV}“ in dev (dev 1007, prod 1006 Zeilen)`)

  const zusatz = 'migration 20261209000000'
  const fremd = lauf('abbild-diff.mjs', [datei(abbildText([...gross, NUR_DEV, zusatz])), datei(abbildText(gross))])
  assert.equal(fremd.status, 1)
  assert.ok(fremd.zeilen.includes(`< ${zusatz}`), fremd.text)
  assert.ok(fremd.zeilen.some((z) => z.startsWith('Hinweis: dev trägt Migrationen')))
  assert.match(fremd.letzte, /^ABBRUCH /)

  for (const args of [[], [datei('x')], [datei('x'), path.join(ordner, 'fehlt.txt')]]) {
    const r = lauf('abbild-diff.mjs', args)
    assert.equal(r.status, 2, r.text)
    assert.match(r.letzte, /^ABBRUCH /)
  }
})

test('Abbild als Skript: eine Datei, die kein Abbild ist, steht nie Zeile fuer Zeile in der Ausgabe', () => {
  // Attrappe einer Zugangsdatei: der Vertipper auf ae_localdocs, gemessen von
  // der Gegenlesung am 08.12.2026 (vorher stand jede Zeile mit "> " davor da).
  const zugang = datei('password=ATTRAPPE_PASSWORT_42\npostgresql://postgres.x:ATTRAPPE_PASSWORT_42@pooler:5432/postgres\n')
  const viele = Array.from({ length: 1000 }, (_, i) => `spalte public.probe.s${String(i).padStart(4, '0')} typ=integer notnull=false`)
  const dev = datei(abbildText([...GRUND, ...viele, NUR_DEV]))
  for (const args of [[dev, zugang], [zugang, dev]]) {
    const r = lauf('abbild-diff.mjs', args)
    assert.equal(r.status, 1, r.text)
    assert.match(r.letzte, /^ABBRUCH /)
    assert.equal(r.text.includes('ATTRAPPE_PASSWORT_42'), false, r.text)
    assert.equal(r.zeilen.some((z) => /^[<>] /.test(z)), false, 'keine abweichende Zeile in der Ausgabe')
  }
  assert.equal(vergleicheAbbilder(abbildText(devZeilen), 'password=x\n', { mindestens: 3 }).abbilder, false)
  assert.equal(vergleicheAbbilder(abbildText(devZeilen), abbildText(GRUND), { mindestens: 3 }).abbilder, true)
})

// --- Rumpfpruefung -----------------------------------------------------------

const RUMPF = Buffer.concat([
  Buffer.from('ESZIP2.3', 'latin1'),
  Buffer.from([0, 0, 0, 4, 0, 0, 1, 0]),
  Buffer.from('/source/src/lib/monatsbericht.ts export { einkaeufeAbFassung5 }; "Summe Warenwert"; "Für Einkäufe aus dem Tresor bezahlt" einkaeufeAbFassung5', 'utf8'),
])

test('Rumpf: Bytesuche zaehlt nicht ueberlappend und in UTF-8', () => {
  assert.equal(istEszip(RUMPF), true)
  assert.equal(istEszip(Buffer.from('{"message":"x"}')), false)
  assert.equal(istEszip(Buffer.alloc(0)), false)
  assert.equal(zaehle(RUMPF, 'einkaeufeAbFassung5'), 2)
  assert.equal(zaehle(RUMPF, 'Summe Warenwert'), 1)
  assert.equal(zaehle(RUMPF, 'Für Einkäufe aus dem Tresor bezahlt'), 1)
  assert.equal(zaehle(RUMPF, 'Unsinnswort'), 0)
  assert.equal(zaehle(Buffer.from('aaaa'), 'aa'), 2)
})

test('Rumpf als Skript: suchen und vergleichen', () => {
  const r = datei(RUMPF, '.eszip')
  const gut = lauf('rumpf.mjs', ['suchen', r, 'einkaeufeAbFassung5', 'Summe Warenwert', '--ohne', 'einkaeufeAbFassung4'])
  assert.equal(gut.status, 0, gut.text)
  assert.ok(gut.zeilen.includes('  einkaeufeAbFassung5: 2'))
  assert.match(gut.letzte, /^ok 2 Wort\/Wörter gefunden, 1 wie erwartet nicht/)

  const fehlt = lauf('rumpf.mjs', ['suchen', r, 'einkaeufeAbFassung5', 'Unsinnswort'])
  assert.equal(fehlt.status, 1)
  assert.match(fehlt.letzte, /^ABBRUCH .*fehlt: Unsinnswort/)

  const drin = lauf('rumpf.mjs', ['suchen', r, 'Summe Warenwert', '--ohne', 'einkaeufeAbFassung5'])
  assert.equal(drin.status, 1)
  assert.match(drin.letzte, /steht noch drin: einkaeufeAbFassung5/)

  const keinEszip = lauf('rumpf.mjs', ['suchen', datei('{"message":"Unauthorized"}'), 'x'])
  assert.equal(keinEszip.status, 2)
  assert.match(keinEszip.letzte, /ist kein ESZIP \(26 Bytes; Inhalt wird nicht gezeigt\)/)

  // Nur --ohne ist kein Aufruf: Auf jedem fremden Buendel ergaebe er ok.
  for (const args of [['suchen', r], ['suchen', r, '--ohne'], ['suchen', r, '--ohne', 'einkaeufeAbFassung4'], ['suchen', path.join(ordner, 'fehlt.eszip'), 'x'], ['umbenennen'], []]) {
    const f = lauf('rumpf.mjs', args)
    assert.equal(f.status, 2, `${JSON.stringify(args)}: ${f.text}`)
    assert.match(f.letzte, /^ABBRUCH /)
  }

  const gleich = lauf('rumpf.mjs', ['vergleichen', r, datei(RUMPF, '.eszip')])
  assert.equal(gleich.status, 0, gleich.text)
  assert.match(gleich.letzte, new RegExp(`^ok bytegleich: ${RUMPF.length} Bytes`))

  const anders = Buffer.from(RUMPF)
  anders[20] ^= 1
  const verschieden = lauf('rumpf.mjs', ['vergleichen', r, datei(anders, '.eszip')])
  assert.equal(verschieden.status, 1)
  assert.match(verschieden.letzte, /^ABBRUCH verschieden: .*erste Abweichung bei Byte 20\./)
})

test('Rumpf als Skript: eine Datei ohne ESZIP-Kopf gibt keine Bytes aus', () => {
  // Attrappe der Tokendatei; vorher stand "sbp_ATTR" als Kopf in der Ausgabe.
  const attrappe = datei('sbp_ATTRAPPE_geheim_42')
  for (const args of [['suchen', attrappe, 'x'], ['vergleichen', attrappe, datei(RUMPF, '.eszip')], ['vergleichen', datei(RUMPF, '.eszip'), attrappe]]) {
    const r = lauf('rumpf.mjs', args)
    assert.equal(r.status, 2, r.text)
    assert.equal(r.text.includes('sbp_'), false, r.text)
    assert.equal(r.text.includes('ATTR'), false, r.text)
  }
})

/** Ein Repository mit altem Stand auf origin/main und neuem auf HEAD, fuer rumpf.mjs neu. */
function standRepo() {
  const w = fs.realpathSync(fs.mkdtempSync(path.join(ordner, 'stand-')))
  const schreibe = (rel, inhalt) => {
    fs.mkdirSync(path.dirname(path.join(w, rel)), { recursive: true })
    fs.writeFileSync(path.join(w, rel), inhalt)
  }
  git(w, 'init', '-q', '-b', 'main')
  schreibe('src/lib/monatsbericht.ts', 'export const einkaeufeAbFassung4 = 1\nexport { formatCent }\n')
  schreibe('src/lib/mailinhalt.fixtures.ts', 'export const nurInDenTestdaten = 1\n')
  schreibe('src/lib/andere.ts', 'export const fremdesModul = 1\n')
  schreibe('src/lib/kassenzettelki.ts', 'export const pruefeKiAntwortAlt = 1\n')
  schreibe('supabase/functions/mail-versand/index.ts', 'import "./versand.ts"\n')
  schreibe('supabase/functions/mail-versand/versand_test.ts', 'const altImTest = 1\n')
  git(w, 'add', '.')
  git(w, 'commit', '-q', '-m', 'alt')
  git(w, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  git(w, 'checkout', '-q', '-b', 'feat/probe')
  schreibe('src/lib/monatsbericht.ts', 'export const einkaeufeAbFassung5 = 1\nexport { formatCent }\nconst satz = "Summe Warenwert"\n')
  schreibe('src/lib/mailinhalt.fixtures.ts', 'export const neuInDenTestdaten = 1\n')
  schreibe('src/lib/andere.ts', 'export const fremdesModulNeu = 1\n')
  schreibe('supabase/functions/mail-versand/versand_test.ts', 'const neuImTest = 1\n')
  git(w, 'add', '.')
  git(w, 'commit', '-q', '-m', 'neu')
  return w
}

test('Rumpf neu: die Woerter stehen nur im neuen Stand, die alten nur im alten', () => {
  const w = standRepo()
  const neu = (...args) => lauf('rumpf.mjs', ['neu', ...args], { cwd: w })

  const gut = neu('mail-versand', 'einkaeufeAbFassung5', 'Summe Warenwert', '--ohne', 'einkaeufeAbFassung4')
  assert.equal(gut.status, 0, gut.text)
  assert.ok(gut.zeilen.includes('  einkaeufeAbFassung5: origin/main nein, HEAD ja'), gut.text)
  assert.ok(gut.zeilen.includes('  einkaeufeAbFassung4: origin/main ja, HEAD nein (--ohne)'), gut.text)
  assert.equal(gut.letzte, 'ok 2 Wort/Wörter nur in HEAD, 1 nur in origin/main (mail-versand)')

  // Ein Bezeichner, den es vorher schon gab, belegt nichts.
  const alt = neu('mail-versand', 'formatCent')
  assert.equal(alt.status, 1, alt.text)
  assert.match(alt.letzte, /^ABBRUCH .*schon in origin\/main: formatCent/)

  const vertippt = neu('mail-versand', 'einkaeufeAbFassung6')
  assert.equal(vertippt.status, 1)
  assert.match(vertippt.letzte, /fehlt in HEAD: einkaeufeAbFassung6/)

  // Ein falsch geschriebenes altes Wort pruefte hinter --ohne nichts.
  const altVertippt = neu('mail-versand', 'einkaeufeAbFassung5', '--ohne', 'einkaeufeAbFassung3')
  assert.equal(altVertippt.status, 1)
  assert.match(altVertippt.letzte, /altes Wort nicht in origin\/main: einkaeufeAbFassung3/)

  const nochDa = neu('mail-versand', 'einkaeufeAbFassung5', '--ohne', 'formatCent')
  assert.equal(nochDa.status, 1)
  assert.match(nochDa.letzte, /altes Wort noch in HEAD: formatCent/)

  // Tests, Testdaten und fremde Module buendelt die Funktion nicht.
  for (const wort of ['neuImTest', 'neuInDenTestdaten', 'fremdesModulNeu']) {
    const r = neu('mail-versand', wort)
    assert.equal(r.status, 1, `${wort}: ${r.text}`)
    assert.match(r.letzte, new RegExp(`fehlt in HEAD: ${wort}`))
  }
  // Jede Funktion hat ihre eigene Liste.
  assert.equal(neu('kassenzettel-lesen', 'einkaeufeAbFassung5').status, 1)

  for (const args of [['mail-versand'], ['mail-versand', '--ohne', 'einkaeufeAbFassung4'], ['andere-funktion', 'x'], []]) {
    const r = neu(...args)
    assert.equal(r.status, 2, `${JSON.stringify(args)}: ${r.text}`)
    assert.match(r.letzte, /^ABBRUCH /)
  }

  git(w, 'update-ref', '-d', 'refs/remotes/origin/main')
  const ohneMain = neu('mail-versand', 'einkaeufeAbFassung5')
  assert.equal(ohneMain.status, 2, ohneMain.text)
  assert.match(ohneMain.letzte, /^ABBRUCH git grep ist gescheitert/)
})

/**
 * Fuehrt `rumpf.mjs holen` im Prozess aus, mit ersetztem fetch, einem
 * Platzhalter-Token und abgefangener Ausgabe.
 */
async function holen(args, antwort) {
  const aufrufe = []
  const abrufen = async (url, init) => {
    aufrufe.push({ url, init })
    return antwort()
  }
  const zeilen = []
  const altSchreiben = ausgabe.schreiben
  const altToken = process.env.SUPABASE_ACCESS_TOKEN
  ausgabe.schreiben = (text) => zeilen.push(text)
  process.env.SUPABASE_ACCESS_TOKEN = TOKEN
  try {
    const status = await rumpfLauf(['holen', ...args], { abrufen })
    const text = zeilen.join('')
    return { status, text, letzte: text.trimEnd().split('\n').at(-1), aufrufe }
  } finally {
    ausgabe.schreiben = altSchreiben
    if (altToken === undefined) delete process.env.SUPABASE_ACCESS_TOKEN
    else process.env.SUPABASE_ACCESS_TOKEN = altToken
  }
}

test('Rumpf holen: GET mit Token im Kopf, ESZIP in die Datei, Token nie in der Ausgabe', async () => {
  const ziel = path.join(ordner, 'geholt.eszip')
  const r = await holen(['dev', 'mail-versand', ziel], () => new Response(RUMPF, { status: 200 }))
  assert.equal(r.status, 0, r.text)
  assert.equal(r.aufrufe.length, 1)
  assert.equal(r.aufrufe[0].url, `https://api.supabase.com/v1/projects/${DEV}/functions/mail-versand/body`)
  assert.equal(r.aufrufe[0].init.method, 'GET')
  assert.equal(r.aufrufe[0].init.headers.Authorization, `Bearer ${TOKEN}`)
  assert.equal(Object.keys(r.aufrufe[0].init.headers).length, 1, 'kein eigener Accept-Kopf (so gemessen)')
  assert.ok(fs.readFileSync(ziel).equals(RUMPF))
  assert.match(r.letzte, new RegExp(`^ok Rumpf von mail-versand in dev \\(${DEV}\\): ESZIP2\\.3, ${RUMPF.length} Bytes`))
  assert.equal(r.text.includes(TOKEN), false)

  const prod = await holen(['prod', 'kassenzettel-lesen', path.join(ordner, 'p.eszip')], () => new Response(RUMPF, { status: 200 }))
  assert.equal(prod.status, 0, prod.text)
  assert.equal(prod.aufrufe[0].url, `https://api.supabase.com/v1/projects/${PROD}/functions/kassenzettel-lesen/body`)
})

test('Rumpf holen: Fehler der API, Netzfehler und falsche Antwort schreiben nichts', async () => {
  const ziel = path.join(ordner, 'nie.eszip')
  const abgelehnt = await holen(['dev', 'mail-versand', ziel], () => new Response('{"message":"Unauthorized"}', { status: 401 }))
  assert.equal(abgelehnt.status, 3)
  assert.match(abgelehnt.letzte, /^ABBRUCH Die Management-API antwortet für mail-versand in dev mit 401\.$/)
  assert.equal(abgelehnt.text.includes(TOKEN), false)

  const netz = await holen(['dev', 'mail-versand', ziel], () => { throw new TypeError('fetch failed') })
  assert.equal(netz.status, 3)
  assert.match(netz.letzte, /^ABBRUCH Netzfehler/)

  const json = await holen(['dev', 'mail-versand', ziel], () => new Response('{"files":[]}', { status: 200 }))
  assert.equal(json.status, 1)
  assert.match(json.letzte, /^ABBRUCH Die Antwort ist kein ESZIP/)
  assert.equal(fs.existsSync(ziel), false)

  for (const args of [['staging', 'mail-versand', ziel], ['dev', 'andere-funktion', ziel], ['dev', 'mail-versand']]) {
    const f = await holen(args, () => new Response(RUMPF, { status: 200 }))
    assert.equal(f.status, 2, f.text)
    assert.equal(f.aufrufe.length, 0, 'bei falschem Aufruf geht keine Anfrage hinaus')
  }
})

// --- Die Schranke: einspielen, deployen, mergen nur woertlich im SKILL.md ----

const SKILL_TEXT = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')

/** Die sh-Codebloecke des SKILL.md; nur sie werden ausgefuehrt (Gegenprobe M28 vom 08.12.2026). */
function codebloecke(text = SKILL_TEXT) {
  return [...text.matchAll(/^```sh\n([\s\S]*?)^```$/gm)].map((m) => m[1])
}

test('Schranke: kein Helfer spielt ein, deployt oder pusht', () => {
  const verboten = [/\bdb\s+push\b/, /functions\s+deploy/, /\bgit\s+(?:-C\s+\S+\s+)?push\b/, /--yes\b/, /\bgh\s+pr\s+merge\b/, /merge\s+--ff-only/, /workflow\s+run/]
  const helfer = fs.readdirSync(SKILL).filter((n) => n !== 'SKILL.md')
  assert.ok(helfer.length >= 5, helfer.join(', '))
  for (const name of helfer) {
    const text = fs.readFileSync(path.join(SKILL, name), 'utf8')
    for (const muster of verboten) assert.equal(muster.test(text), false, `${name} enthält ${muster}`)
  }
})

test('Schranke: SKILL.md fuehrt die drei Befehle woertlich, und jedes Heredoc schliesst in Spalte 0', () => {
  const code = codebloecke().join('\n')
  for (const befehl of [
    '\nnpx supabase@latest db push --remote --yes </dev/null\n',
    `\nnpx supabase@latest functions deploy mail-versand --use-api --remote=${PROD} --yes </dev/null\n`,
    '\ngit merge --ff-only <branch>\ngit push origin main\n',
  ]) assert.ok(code.includes(befehl), befehl)
  const zeilen = SKILL_TEXT.split('\n')
  const auf = zeilen.filter((z) => z.endsWith("<<'EOF'")).length
  const zu = zeilen.filter((z) => z === 'EOF').length
  assert.ok(auf >= 2, 'mindestens Ausflug A und B')
  assert.equal(zu, auf, 'jedes Heredoc braucht eine Zeile EOF in Spalte 0')
  assert.equal(zeilen.some((z) => /^\s+EOF\s*$/.test(z)), false, 'ein eingeruecktes EOF schliesst das Heredoc nicht')
  assert.match(SKILL_TEXT, /^name: prod-ausrollen$/m)
})

test('Schranke: genau drei db-push-Zeilen, nur eine ohne --dry-run, und jede steht hinter pa_verknuepfen prod', () => {
  // Seit die Trockenlaeufe --yes tragen (am 08.12.2026 so gelaufen), steht die
  // Zustimmung auch auf ihren Zeilen. Der Unterschied zum Einspielen ist dann
  // allein --dry-run; ein zweites echtes db push faellt hier auf.
  const pruefe = (text) => {
    const zeilen = codebloecke(text).flatMap((b) => b.split('\n').map((z) => ({ b, z }))).filter(({ z }) => /\bdb\s+push\b/.test(z))
    const echt = zeilen.filter(({ z }) => !z.includes('--dry-run'))
    const ohneVerknuepfung = zeilen.filter(({ b, z }) => !(b.includes('pa_verknuepfen prod\n') && b.indexOf('pa_verknuepfen prod\n') < b.indexOf(z)))
    return { anzahl: zeilen.length, echt: echt.map(({ z }) => z), ohneVerknuepfung: ohneVerknuepfung.length }
  }
  assert.deepEqual(pruefe(SKILL_TEXT), { anzahl: 3, echt: ['npx supabase@latest db push --remote --yes </dev/null'], ohneVerknuepfung: 0 })
  // Gegenproben: ein Trockenlauf ohne --dry-run und ein Push vor dem Verknuepfen.
  const trocken = 'npx supabase@latest db push --remote --dry-run --yes </dev/null 2>&1 | tee ae_localdocs/trockenlauf-prod.txt'
  assert.ok(SKILL_TEXT.includes(trocken))
  assert.equal(pruefe(SKILL_TEXT.replace(trocken, trocken.replace(' --dry-run', ''))).echt.length, 2)
  assert.equal(pruefe(SKILL_TEXT.replace('pa_verknuepfen prod\nnpx supabase@latest db push --remote --dry-run', 'npx supabase@latest db push --remote --dry-run')).ohneVerknuepfung, 1)
})

/**
 * Die Wachen jedes Blocks. Liefert die Verstoesse als Saetze, damit die
 * Gegenproben (ein Block ohne Wache) dieselbe Pruefung durchlaufen.
 */
function blockVerstoesse(text) {
  const bloecke = codebloecke(text)
  const fehler = []
  const vor = (b, a, z) => b.includes(a) && b.includes(z) && b.indexOf(a) < b.indexOf(z)
  const STAND = 'pa_stand_pruefen <branch> <headRefOid>\n'
  const ABBILD_WERKZEUG = 'pa_unveraendert supabase/abbild.sql scripts/db-query.mjs scripts/db-abbild.mjs package.json\n'
  bloecke.forEach((b, i) => {
    const name = `Block ${i + 1}: ${b.split('\n').find((z) => /^(npx|npm|node|git|pa_)/.test(z)) ?? b.split('\n')[0]}`
    const heredoc = b.includes("bash -euo pipefail <<'EOF'\n")
    if (/pa_stand_pruefen\s*$/m.test(b)) fehler.push(`${name}: pa_stand_pruefen ohne <branch> <headRefOid>`)
    // Alles, was prod veraendern oder lesen kann, laeuft im Heredoc und nur auf dem Stand des PR.
    const prod = b.includes('pa_verknuepfen prod') ? 'pa_verknuepfen prod' : b.includes(`--remote=${PROD}`) ? `--remote=${PROD}` : null
    if (prod !== null && (!heredoc || !vor(b, STAND, prod))) fehler.push(`${name}: ${prod} ohne vorheriges ${STAND.trim()}`)
    // test:db und db:abbild folgen der Verknuepfung.
    for (const folgt of ['test:db', 'db:abbild']) {
      if (!b.includes(folgt)) continue
      if (!heredoc) fehler.push(`${name}: ${folgt} ausserhalb eines Heredocs`)
      else if (b.includes('pa_verknuepfen prod')) {
        if (folgt === 'test:db') fehler.push(`${name}: test:db bei verknuepftem prod`)
        else if (!vor(b, ABBILD_WERKZEUG, 'pa_verknuepfen prod')) fehler.push(`${name}: db:abbild gegen prod ohne vorheriges ${ABBILD_WERKZEUG.trim()}`)
      } else if (!vor(b, 'pa_ref_pruefen dev\n', folgt)) fehler.push(`${name}: ${folgt} ohne vorheriges pa_ref_pruefen dev`)
    }
    // Jede Listenpruefung verlangt, dass die Liste von prod stammt.
    for (const z of b.split('\n').filter((z) => z.includes('migrationsliste.mjs'))) {
      if (!/migrationsliste\.mjs (vor|nach) --projekt prod /.test(z)) fehler.push(`${name}: migrationsliste.mjs ohne --projekt prod`)
    }
    if (b.includes('gh workflow run')) {
      const davor = bloecke[i - 1] ?? ''
      if (!davor.includes('pa_unveraendert .github/workflows/db-tests.yml') || !davor.includes(STAND)) fehler.push(`${name}: gh workflow run ohne Block mit pa_unveraendert und Stand davor`)
    }
    if (b.includes('git merge --ff-only')) {
      if (!heredoc || !vor(b, 'pa_hauptordner_pruefen\n', 'git pull --ff-only') || !vor(b, 'pa_merge_pruefen <branch> <headRefOid>\n', 'git merge --ff-only')) fehler.push(`${name}: Merge ohne pa_hauptordner_pruefen und pa_merge_pruefen davor`)
      if (!vor(b, 'git push origin main\n', 'git merge-base --is-ancestor <headRefOid> origin/main')) fehler.push(`${name}: Merge ohne Nachpruefung von origin/main`)
    }
  })
  return fehler
}

test('Bloecke: jede Wache steht vor dem, was sie schuetzt', () => {
  assert.deepEqual(blockVerstoesse(SKILL_TEXT), [])
  // Gegenproben: dieselbe Pruefung auf einem SKILL.md, dem je eine Wache fehlt.
  const ohne = (alt, neu = '') => {
    assert.ok(SKILL_TEXT.includes(alt), alt)
    return blockVerstoesse(SKILL_TEXT.replace(alt, neu)).length
  }
  assert.ok(ohne('pa_ref_pruefen dev\nnpm run test:db', 'npm run test:db') > 0, 'test:db ohne Wache')
  assert.ok(ohne('pa_ref_pruefen dev\nnpm run --silent db:abbild', 'npm run --silent db:abbild') > 0, 'db:abbild auf dev ohne Wache')
  assert.ok(ohne('pa_stand_pruefen <branch> <headRefOid>\npa_unveraendert supabase/abbild.sql', 'pa_unveraendert supabase/abbild.sql') > 0, 'Ausflug B ohne Stand')
  assert.ok(ohne('pa_unveraendert supabase/abbild.sql scripts/db-query.mjs scripts/db-abbild.mjs package.json\npa_token_laden\npa_verknuepfen prod\nnpx', 'pa_token_laden\npa_verknuepfen prod\nnpx') > 0, 'B ohne Werkzeugpruefung')
  assert.ok(ohne('pa_hauptordner_pruefen\n') > 0, 'Merge ohne Hauptordnerpruefung')
  assert.ok(ohne('git merge-base --is-ancestor <headRefOid> origin/main') > 0, 'Merge ohne Nachpruefung')
  assert.ok(ohne('pa_unveraendert .github/workflows/db-tests.yml', 'true') > 0, 'Workflow ohne Werkzeugpruefung')
  assert.ok(ohne('migrationsliste.mjs nach --projekt prod ae_localdocs', 'migrationsliste.mjs nach ae_localdocs') > 0, 'Liste ohne Herkunft')
  const letzter = SKILL_TEXT.lastIndexOf('pa_stand_pruefen <branch> <headRefOid>\npa_unveraendert supabase/abbild.sql')
  assert.ok(blockVerstoesse(`${SKILL_TEXT.slice(0, letzter)}${SKILL_TEXT.slice(letzter).replace('pa_stand_pruefen <branch> <headRefOid>\n', '')}`).length > 0, 'Leseblock Abbild ohne Stand')
  assert.ok(blockVerstoesse(SKILL_TEXT.replace(/pa_stand_pruefen <branch> <headRefOid>\npa_token_laden\nnpx supabase@latest functions deploy mail-versand --use-api --remote=cvyv/, 'pa_token_laden\nnpx supabase@latest functions deploy mail-versand --use-api --remote=cvyv')).length > 0, 'Deploy nach prod ohne Stand')
})

test('Schritt 2 nennt jedes Modul, das die Funktionen buendeln', () => {
  // Gekoppelt an scripts/funktion-importe.mjs: Nimmt dort ein PR ein Modul
  // auf, muss es auch hier stehen, sonst meldete Schritt 2 "kein Redeploy".
  // Ausgenommen sind die Testdaten (*.fixtures.ts): Nur Testdateien ziehen sie,
  // ins Buendel kommen sie nicht.
  const befehl = codebloecke().find((b) => b.includes('echo "mail-versand:"'))
  assert.ok(befehl, 'der Block von Schritt 2')
  const [mail, ki] = befehl.split('echo "kassenzettel-lesen:"')
  for (const [funktion, teil] of [['mail-versand', mail], ['kassenzettel-lesen', ki]]) {
    for (const modul of MODULE[funktion].filter((m) => !m.endsWith('.fixtures.ts'))) assert.ok(teil.includes(` ${modul} `), `${funktion}: ${modul}`)
    assert.ok(teil.includes(` supabase/functions/${funktion}/ `), funktion)
  }
})

// --- Shell-Bibliothek ausflug.sh ---------------------------------------------

const LIB = path.join(SKILL, 'ausflug.sh')
const hatZsh = spawnSync('zsh', ['-c', 'true']).status === 0

/** git ohne die Einstellungen des Rechners (Hooks, Signieren), damit die Tests ueberall gleich laufen. */
const GIT_UMGEBUNG = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=Probe', '-c', 'user.email=probe@example.org', ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_UMGEBUNG } })
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout.trim()
}

// Ein npx, das nichts aus dem Netz holt: Es protokolliert jeden Aufruf (mit
// token=ja, wenn der Token in seiner Umgebung steht, nie mit dem Wert) und
// schreibt bei `link` die Referenz dorthin, wo die CLI sie ablegt.
// NPX_LINK_DEV_SCHEITERT laesst nur das Zurueckverknuepfen scheitern,
// NPX_LINK_HALB den link nach prod halb: Er schreibt pooler-url von prod und
// scheitert, bevor er project-ref schreibt.
const NPX = `#!/bin/sh
printf '%s token=%s\\n' "$*" "\${SUPABASE_ACCESS_TOKEN:+ja}" >> "$NPX_PROTOKOLL"
if [ "$2" = link ]; then
  if [ -n "\${NPX_LINK_SCHEITERT:-}" ]; then echo "link gescheitert" >&2; exit 1; fi
  if [ -n "\${NPX_LINK_DEV_SCHEITERT:-}" ] && [ "$4" = "${DEV}" ]; then echo "link gescheitert" >&2; exit 1; fi
  if [ -n "\${NPX_LINK_HALB:-}" ] && [ "$4" = "${PROD}" ]; then printf 'pooler-%s' "$4" > supabase/.temp/pooler-url; echo "link halb" >&2; exit 1; fi
  [ "$4" != "${DEV}" ] || rm -f supabase/.temp/pooler-url
  printf '%s' "\${NPX_LINK_FALSCH:-$4}" > supabase/.temp/project-ref
  echo "Finished supabase link."
fi
exit 0
`

/**
 * Ein Repository wie ein Etappen-Checkout: Branch feat/probe mit einem eigenen
 * Commit, sauber, mit dev verknuepft, und ein Bare-Repository als origin, auf
 * dem main und feat/probe liegen. pa_stand_pruefen holt von dort.
 */
function neuesRepo({ token = TOKEN } = {}) {
  const basis = fs.realpathSync(fs.mkdtempSync(path.join(ordner, 'repo-')))
  const fern = path.join(basis, 'fern.git')
  const w = path.join(basis, 'w')
  fs.mkdirSync(w)
  git(basis, 'init', '-q', '--bare', '-b', 'main', fern)
  git(w, 'init', '-q', '-b', 'main')
  fs.writeFileSync(path.join(w, '.gitignore'), 'supabase/.temp/\nae_localdocs/\n')
  fs.writeFileSync(path.join(w, 'package.json'), '{}\n')
  fs.mkdirSync(path.join(w, 'supabase/.temp'), { recursive: true })
  fs.writeFileSync(path.join(w, 'supabase/.temp/project-ref'), DEV)
  fs.mkdirSync(path.join(w, 'ae_localdocs'))
  if (token !== null) fs.writeFileSync(path.join(w, 'ae_localdocs/superbase-token'), token)
  git(w, 'add', '.gitignore', 'package.json')
  git(w, 'commit', '-q', '-m', 'start')
  git(w, 'remote', 'add', 'origin', fern)
  git(w, 'push', '-q', '-u', 'origin', 'main')
  git(w, 'checkout', '-q', '-b', 'feat/probe')
  fs.writeFileSync(path.join(w, 'notiz.txt'), 'etappe\n')
  git(w, 'add', 'notiz.txt')
  git(w, 'commit', '-q', '-m', 'feat: probe')
  git(w, 'push', '-q', '-u', 'origin', 'feat/probe')
  const bin = fs.mkdtempSync(path.join(ordner, 'bin-'))
  fs.writeFileSync(path.join(bin, 'npx'), NPX, { mode: 0o755 })
  return { wurzel: w, fern, bin, protokoll: path.join(bin, 'protokoll.txt') }
}

function umgebungFuer(repo, env = {}) {
  const umgebung = { ...process.env, ...GIT_UMGEBUNG, PATH: `${repo.bin}:${process.env.PATH}`, NPX_PROTOKOLL: repo.protokoll, ...env }
  delete umgebung.SUPABASE_ACCESS_TOKEN
  delete umgebung.BASH_ENV
  return umgebung
}

/** Setzt LIB und HEADSHA (die Spitze des Checkouts) in ein Skript ein. */
function einsetzen(repo, skript) {
  return skript.replaceAll('LIB', LIB).replaceAll('HEADSHA', git(repo.wurzel, 'rev-parse', 'HEAD'))
}

function protokollVon(repo) {
  return fs.existsSync(repo.protokoll) ? fs.readFileSync(repo.protokoll, 'utf8').trimEnd().split('\n') : []
}

const refVon = (repo) => fs.readFileSync(path.join(repo.wurzel, 'supabase/.temp/project-ref'), 'utf8')

/** Fuehrt ein Skript mit der Bibliothek aus: bash wie im Heredoc des Skills (stdin), zsh per -c. */
function shell(art, repo, skript, { env = {}, cwd = repo.wurzel } = {}) {
  const umgebung = umgebungFuer(repo, env)
  const text = einsetzen(repo, skript)
  const r = art === 'bash'
    ? spawnSync('bash', ['-euo', 'pipefail'], { cwd, encoding: 'utf8', env: umgebung, input: text })
    : spawnSync('zsh', ['-f', '-c', text], { cwd, encoding: 'utf8', env: umgebung })
  const zeilen = r.stdout.trimEnd().split('\n')
  return { status: r.status, zeilen, letzte: zeilen.at(-1), text: r.stdout + r.stderr, protokoll: protokollVon(repo) }
}

const AUSFLUG = `source "LIB"
pa_stand_pruefen feat/probe HEADSHA
pa_token_laden
pa_verknuepfen prod
echo MARKE
`

test('ausflug.sh: prod verknuepfen, danach trap zurueck nach dev als letzte Zeile', () => {
  const repo = neuesRepo()
  const r = shell('bash', repo, AUSFLUG)
  assert.equal(r.status, 0, r.text)
  assert.ok(r.zeilen.includes('ok Token geladen (nur die Existenz geprüft)'), r.text)
  assert.ok(r.zeilen.includes(`ok verknüpft mit prod (${PROD})`), r.text)
  assert.ok(r.zeilen.indexOf('MARKE') < r.zeilen.length - 1, 'der trap feuert erst nach dem Ausflug, nicht beim Laden oder beim Verknuepfen')
  assert.equal(r.letzte, `trap: ${DEV}`)
  assert.deepEqual(r.protokoll, [`supabase@latest link --project-ref ${PROD} token=ja`, `supabase@latest link --project-ref ${DEV} token=ja`])
  assert.equal(refVon(repo), DEV)
  assert.equal(r.text.includes(TOKEN), false, 'der Token steht nie in der Ausgabe')
})

test('ausflug.sh: bei exit 3 und bei einem Abbruch in einer Funktion feuert der trap trotzdem', () => {
  const mitExit = shell('bash', neuesRepo(), `${AUSFLUG}exit 3\necho NIE\n`)
  assert.equal(mitExit.status, 3, mitExit.text)
  assert.equal(mitExit.zeilen.includes('NIE'), false)
  assert.equal(mitExit.letzte, `trap: ${DEV}`)

  const falsch = shell('bash', neuesRepo(), `${AUSFLUG}echo NIE\n`, { env: { NPX_LINK_FALSCH: DEV } })
  assert.equal(falsch.status, 1, falsch.text)
  assert.ok(falsch.zeilen.includes(`ABBRUCH Verknüpft ist ${DEV}, erwartet prod (${PROD}).`), falsch.text)
  assert.equal(falsch.zeilen.includes('MARKE'), false)
  assert.equal(falsch.letzte, `trap: ${DEV}`)
})

test('ausflug.sh: ein scheiternder Befehl beendet den Ausflug, der trap feuert', () => {
  const r = shell('bash', neuesRepo(), `${AUSFLUG}false\necho NIE\n`)
  assert.equal(r.status, 1, r.text)
  assert.equal(r.zeilen.includes('NIE'), false)
  assert.equal(r.letzte, `trap: ${DEV}`)
})

test('ausflug.sh: scheitert das Zurueckverknuepfen, endet der Aufruf ungleich 0', () => {
  // Vorher endete ein gelungener Ausflug mit 0, obwohl prod verknuepft blieb.
  const repo = neuesRepo()
  const r = shell('bash', repo, AUSFLUG, { env: { NPX_LINK_DEV_SCHEITERT: '1' } })
  assert.equal(r.status, 1, r.text)
  assert.ok(r.zeilen.includes('MARKE'), r.text)
  assert.ok(r.zeilen.some((z) => z.startsWith(`ABBRUCH Zurück nach dev ging nicht, verknüpft ist ${PROD}.`)), r.text)
  assert.equal(r.letzte, `trap: ${PROD}`)
  assert.equal(refVon(repo), PROD)

  // Ein Rueckgabewert ungleich 0 bleibt erhalten.
  const mitExit = shell('bash', neuesRepo(), `${AUSFLUG}exit 3\n`, { env: { NPX_LINK_DEV_SCHEITERT: '1' } })
  assert.equal(mitExit.status, 3, mitExit.text)
  assert.equal(mitExit.letzte, `trap: ${PROD}`)
})

test('ausflug.sh: der trap verknuepft nur, wenn verknuepft wurde oder nicht dev steht', () => {
  const repo = neuesRepo()
  const pruefen = shell('bash', repo, 'source "LIB"\npa_stand_pruefen feat/probe HEADSHA\n')
  assert.equal(pruefen.status, 0, pruefen.text)
  assert.equal(pruefen.letzte, `trap: ${DEV}`)
  assert.deepEqual(pruefen.protokoll, [], 'ein reiner Pruefblock ruft die CLI nicht')

  // Zurueckstellen (SKILL.md, Abbruch): prod steht noch, der trap stellt dev her.
  const haengt = neuesRepo()
  fs.writeFileSync(path.join(haengt.wurzel, 'supabase/.temp/project-ref'), PROD)
  const zurueck = shell('bash', haengt, 'source "LIB"\npa_token_laden\n')
  assert.equal(zurueck.status, 0, zurueck.text)
  assert.ok(zurueck.zeilen.includes('Hinweis: Zu Beginn ist nicht dev verknüpft; der trap stellt am Ende dev her.'), zurueck.text)
  assert.deepEqual(zurueck.protokoll, [`supabase@latest link --project-ref ${DEV} token=ja`])
  assert.equal(zurueck.letzte, `trap: ${DEV}`)
  assert.equal(refVon(haengt), DEV)
})

test('ausflug.sh: ohne trap, ohne Token oder mit scheiterndem Verknuepfen wird nicht verknuepft', () => {
  const ohneTrap = shell('bash', neuesRepo(), 'source "LIB"\npa_token_laden\ntrap - EXIT\npa_verknuepfen prod\necho NIE\n')
  assert.equal(ohneTrap.status, 1, ohneTrap.text)
  assert.match(ohneTrap.letzte, /^ABBRUCH Kein trap zurück nach dev/)
  assert.deepEqual(ohneTrap.protokoll, [], 'ohne trap kein link')

  const ohneToken = shell('bash', neuesRepo(), 'source "LIB"\npa_verknuepfen prod\necho NIE\n')
  assert.equal(ohneToken.status, 1)
  assert.ok(ohneToken.zeilen.includes('ABBRUCH Kein Token geladen; erst pa_token_laden.'), ohneToken.text)
  assert.equal(ohneToken.protokoll.some((z) => z.includes(PROD)), false)

  const scheitert = shell('bash', neuesRepo(), `${AUSFLUG}echo NIE\n`, { env: { NPX_LINK_SCHEITERT: '1' } })
  assert.equal(scheitert.status, 1)
  assert.ok(scheitert.zeilen.includes('ABBRUCH Verknüpfen mit prod ist gescheitert.'), scheitert.text)
  assert.equal(scheitert.letzte, `trap: ${DEV}`)

  // Halb gescheitert: project-ref steht noch auf dev, aber .temp traegt schon
  // Spuren von prod. Die Marke PA_VERKNUEPFT laesst den trap trotzdem dev
  // verknuepfen, und das raeumt sie weg.
  const halbRepo = neuesRepo()
  const halb = shell('bash', halbRepo, `${AUSFLUG}echo NIE\n`, { env: { NPX_LINK_HALB: '1' } })
  assert.equal(halb.status, 1, halb.text)
  assert.ok(halb.zeilen.includes('ABBRUCH Verknüpfen mit prod ist gescheitert.'), halb.text)
  assert.deepEqual(halb.protokoll, [`supabase@latest link --project-ref ${PROD} token=ja`, `supabase@latest link --project-ref ${DEV} token=ja`])
  assert.equal(fs.existsSync(path.join(halbRepo.wurzel, 'supabase/.temp/pooler-url')), false, 'die Spur von prod bleibt liegen')
  assert.equal(halb.letzte, `trap: ${DEV}`)

  const unbekannt = shell('bash', neuesRepo(), 'source "LIB"\npa_token_laden\npa_verknuepfen staging\n')
  assert.equal(unbekannt.status, 1)
  assert.ok(unbekannt.zeilen.includes('ABBRUCH Unbekanntes Ziel „staging“, erlaubt sind dev und prod.'), unbekannt.text)
})

test('ausflug.sh: Token fehlt oder traegt Leerraum, dann Abbruch ohne den Wert', () => {
  const fehlt = shell('bash', neuesRepo({ token: null }), 'source "LIB"\npa_token_laden\necho NIE\n')
  assert.equal(fehlt.status, 1)
  assert.ok(fehlt.zeilen.includes('ABBRUCH ae_localdocs/superbase-token fehlt oder ist leer.'), fehlt.text)

  const notiz = shell('bash', neuesRepo({ token: `${TOKEN}\nnotiz` }), 'source "LIB"\npa_token_laden\necho NIE\n')
  assert.equal(notiz.status, 1)
  assert.ok(notiz.zeilen.includes('ABBRUCH Der Token ist leer oder enthält Leerraum. Der Wert wird nicht gezeigt.'), notiz.text)
  assert.equal(notiz.text.includes('PLATZHALTER'), false)
})

test('ausflug.sh: nur aus der Wurzel eines verknuepften Checkouts', () => {
  const repo = neuesRepo()
  const tief = shell('bash', repo, 'source "LIB"\necho NIE\n', { cwd: path.join(repo.wurzel, 'supabase') })
  assert.equal(tief.status, 1)
  assert.match(tief.letzte, /^ABBRUCH Nicht in der Wurzel eines Checkouts/)
  assert.deepEqual(tief.protokoll, [])

  const frisch = neuesRepo()
  fs.rmSync(path.join(frisch.wurzel, 'supabase/.temp'), { recursive: true })
  const ohneRef = shell('bash', frisch, 'source "LIB"\necho NIE\n')
  assert.equal(ohneRef.status, 1)
  assert.match(ohneRef.letzte, /^ABBRUCH supabase\/\.temp\/project-ref fehlt: .*aus dem Hauptordner kopieren/)
})

test('ausflug.sh: in zsh bricht schon das Laden ab, bevor etwas verknuepft wird', { skip: hatZsh ? false : 'zsh fehlt' }, () => {
  // zsh fuehrt den EXIT-trap bei SIGTERM und SIGINT nicht aus (gemessen am 08.12.2026).
  const repo = neuesRepo()
  const r = shell('zsh', repo, `${AUSFLUG}echo NIE\n`)
  assert.equal(r.status, 1, r.text)
  assert.match(r.letzte, /^ABBRUCH ausflug\.sh nur in bash laden/)
  assert.equal(r.zeilen.includes('NIE'), false)
  assert.deepEqual(r.protokoll, [])
  assert.equal(refVon(repo), DEV)
})

/** Startet einen Ausflug, der nach dem Verknuepfen wartet, und schickt ein Signal. */
function mitSignal(repo, signal, ziel) {
  return new Promise((resolve) => {
    const k = spawn('bash', ['-euo', 'pipefail'], { cwd: repo.wurzel, env: umgebungFuer(repo), detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let aus = ''
    let gesendet = false
    k.stdout.on('data', (d) => {
      aus += d
      if (!gesendet && aus.includes('BEREIT')) {
        gesendet = true
        setTimeout(() => (ziel === 'gruppe' ? process.kill(-k.pid, signal) : k.kill(signal)), 200)
      }
    })
    k.on('close', (code, sig) => resolve({ code, sig, zeilen: aus.trimEnd().split('\n'), text: aus }))
    k.stdin.end(einsetzen(repo, 'source "LIB"\npa_token_laden\npa_verknuepfen prod\necho BEREIT\nsleep 2\necho NIE\n'))
  })
}

for (const [signal, ziel] of [['SIGTERM', 'gruppe'], ['SIGINT', 'gruppe'], ['SIGHUP', 'gruppe'], ['SIGTERM', 'shell']]) {
  test(`ausflug.sh: ${signal} an die ${ziel === 'gruppe' ? 'Prozessgruppe' : 'Shell'} loest den trap aus`, { timeout: 20000 }, async () => {
    const repo = neuesRepo()
    const r = await mitSignal(repo, signal, ziel)
    assert.ok(r.zeilen.includes('BEREIT'), r.text)
    assert.equal(r.zeilen.includes('NIE'), false, r.text)
    assert.equal(r.zeilen.at(-1), `trap: ${DEV}`, r.text)
    assert.equal(refVon(repo), DEV)
    assert.ok(r.code !== 0, `kein Rueckgabewert 0 nach ${signal} (code ${r.code}, Signal ${r.sig})`)
  })
}

test('ausflug.sh: pa_stand_pruefen verlangt Branch und Commit des PR, sauberen Baum und frisches origin/main', () => {
  const pruefe = (repo, args = 'feat/probe HEADSHA') => shell('bash', repo, `source "LIB"\npa_stand_pruefen ${args}\n`)

  const gut = pruefe(neuesRepo())
  assert.equal(gut.status, 0, gut.text)
  assert.ok(gut.zeilen.some((z) => z.startsWith('ok Stand: feat/probe auf ') && z.endsWith(', sauber, enthält das frisch geholte origin/main')), gut.text)

  for (const args of ['', 'feat/probe']) {
    const r = pruefe(neuesRepo(), args)
    assert.equal(r.status, 1, r.text)
    assert.match(r.zeilen.join('\n'), /ABBRUCH pa_stand_pruefen braucht <branch> und <headRefOid>/)
  }

  // Der Worktree eines parallelen Agenten: sauber, aber ein anderer Branch.
  const fremd = pruefe(neuesRepo(), 'feat/andere HEADSHA')
  assert.match(fremd.zeilen.join('\n'), /ABBRUCH Ausgecheckt ist feat\/probe, erwartet feat\/andere\./)

  const andererStand = neuesRepo()
  const alterKopf = git(andererStand.wurzel, 'rev-parse', 'HEAD~1')
  const r = pruefe(andererStand, `feat/probe ${alterKopf}`)
  assert.equal(r.status, 1)
  assert.match(r.zeilen.join('\n'), new RegExp(`ABBRUCH HEAD ist [0-9a-f]{40}, der PR steht auf ${alterKopf}\\.`))

  const aufMain = neuesRepo()
  git(aufMain.wurzel, 'checkout', '-q', 'main')
  assert.match(pruefe(aufMain, 'main HEADSHA').zeilen.join('\n'), /ABBRUCH Ausgecheckt ist main/)

  // Ungetracktes in der Wurzel (wie die Fotos im Hauptordner) reist nicht mit.
  const fotos = neuesRepo()
  fs.writeFileSync(path.join(fotos.wurzel, 'foto.JPG'), 'x')
  assert.equal(pruefe(fotos).status, 0)

  const geaendert = neuesRepo()
  fs.appendFileSync(path.join(geaendert.wurzel, '.gitignore'), 'x\n')
  assert.match(pruefe(geaendert).zeilen.join('\n'), /ABBRUCH Der Baum ist nicht sauber \(geänderte Dateien\)/)

  // Eine ungetrackte Migration spielte das Einspielen mit ein.
  const migration = neuesRepo()
  fs.mkdirSync(path.join(migration.wurzel, 'supabase/migrations'))
  fs.writeFileSync(path.join(migration.wurzel, 'supabase/migrations/20261209000000_neu.sql'), 'select 1;\n')
  assert.match(pruefe(migration).zeilen.join('\n'), /ABBRUCH Der Baum ist nicht sauber \(Ungetracktes unter src\/ oder supabase\/\)/)

  // Ein fremder Merge, der nur auf origin liegt: Das lokale origin/main ist
  // alt, erst das Holen in pa_stand_pruefen deckt ihn auf.
  const spaet = neuesRepo()
  const anderer = path.join(path.dirname(spaet.wurzel), 'anderer')
  git(path.dirname(spaet.wurzel), 'clone', '-q', '-b', 'main', spaet.fern, anderer)
  fs.writeFileSync(path.join(anderer, 'fremd.txt'), 'x')
  git(anderer, 'add', 'fremd.txt')
  git(anderer, 'commit', '-q', '-m', 'fremder Merge')
  git(anderer, 'push', '-q', 'origin', 'main')
  assert.notEqual(git(spaet.wurzel, 'rev-parse', 'origin/main'), git(anderer, 'rev-parse', 'HEAD'), 'lokal noch der alte Stand')
  const r2 = pruefe(spaet)
  assert.equal(r2.status, 1, r2.text)
  assert.match(r2.zeilen.join('\n'), /ABBRUCH Der Branch feat\/probe enthält origin\/main nicht \(fremder Merge auf main\)\. Erst rebasen; danach neu fragen\./)

  const ohneNetz = neuesRepo()
  git(ohneNetz.wurzel, 'remote', 'set-url', 'origin', path.join(ordner, 'gibt-es-nicht.git'))
  const r3 = pruefe(ohneNetz)
  assert.equal(r3.status, 1)
  assert.match(r3.zeilen.join('\n'), /ABBRUCH git fetch origin main ist gescheitert/)
})

test('ausflug.sh: pa_unveraendert bricht ab, wenn der PR das Werkzeug aendert', () => {
  const WERKZEUG = 'package.json scripts/db-query.mjs'
  const ruhig = shell('bash', neuesRepo(), `source "LIB"\npa_unveraendert ${WERKZEUG}\n`)
  assert.equal(ruhig.status, 0, ruhig.text)
  assert.ok(ruhig.zeilen.includes(`ok unverändert gegenüber origin/main: ${WERKZEUG}`), ruhig.text)

  const committet = neuesRepo()
  fs.writeFileSync(path.join(committet.wurzel, 'package.json'), '{"scripts":{}}\n')
  git(committet.wurzel, 'commit', '-q', '-am', 'chore: werkzeug')
  const r = shell('bash', committet, `source "LIB"\npa_unveraendert ${WERKZEUG}\necho NIE\n`)
  assert.equal(r.status, 1, r.text)
  assert.ok(r.zeilen.includes('ABBRUCH Dieser Stand ändert package.json gegenüber origin/main. Damit liefe neuer Code mit dem Kontotoken; erst den Inhaber fragen.'), r.text)

  const offen = neuesRepo()
  fs.writeFileSync(path.join(offen.wurzel, 'package.json'), '{"x":1}\n')
  assert.equal(shell('bash', offen, `source "LIB"\npa_unveraendert ${WERKZEUG}\n`).status, 1)

  assert.equal(shell('bash', neuesRepo(), 'source "LIB"\npa_unveraendert\n').status, 1)
})

/** Der Merge-Block aus Schritt 9, wie er im SKILL.md steht. */
function mergeBlock() {
  const b = codebloecke().find((x) => x.includes('git merge --ff-only <branch>'))
  assert.ok(b, 'der Merge-Block')
  const zeilen = b.split('\n')
  assert.equal(zeilen[0], "cd <hauptordner> && bash -euo pipefail <<'EOF'")
  return `${zeilen.slice(1, zeilen.indexOf('EOF')).join('\n')}\n`.replaceAll('.claude/skills/prod-ausrollen/ausflug.sh', 'LIB')
}

/** Ein Hauptordner auf main, dazu feat/probe lokal und auf origin; liefert die Spitze von feat/probe. */
function hauptordner() {
  const repo = neuesRepo()
  const sha = git(repo.wurzel, 'rev-parse', 'feat/probe')
  git(repo.wurzel, 'checkout', '-q', 'main')
  return { repo, sha, fernMain: () => git(repo.fern, 'rev-parse', 'main') }
}

const fahreMerge = (h, sha = h.sha) => shell('bash', h.repo, mergeBlock().replaceAll('<branch>', 'feat/probe').replaceAll('<headRefOid>', sha))

test('Merge-Block aus dem SKILL.md: spult genau den gepruefen Stand vor und prueft origin/main', () => {
  const h = hauptordner()
  const start = h.fernMain()
  const r = fahreMerge(h)
  assert.equal(r.status, 0, r.text)
  assert.equal(h.fernMain(), h.sha)
  assert.notEqual(start, h.sha)
  assert.ok(r.zeilen.includes(`ok origin/main enthält ${h.sha}`), r.text)
  assert.equal(r.letzte, `trap: ${DEV}`)
  assert.deepEqual(r.protokoll, [], 'der Merge-Block ruft die CLI nicht')
})

test('Merge-Block aus dem SKILL.md: falscher Branch, Stand oder Zustand pusht nichts', () => {
  // Der Hauptordner steht auf einem alten, schon gemergten Branch (Gegenlesung:
  // vorher spulte der Merge ihn vor, und der Push meldete "Everything up-to-date").
  const alt = hauptordner()
  git(alt.repo.wurzel, 'checkout', '-q', '-b', 'feat/alt')
  const startAlt = alt.fernMain()
  const r1 = fahreMerge(alt)
  assert.equal(r1.status, 1, r1.text)
  assert.ok(r1.zeilen.includes('ABBRUCH Ausgecheckt ist feat/alt, nicht main. Im Hauptordner erst git switch main.'), r1.text)
  assert.equal(alt.fernMain(), startAlt)

  const schmutzig = hauptordner()
  fs.writeFileSync(path.join(schmutzig.repo.wurzel, 'package.json'), '{"x":1}\n')
  const r2 = fahreMerge(schmutzig)
  assert.equal(r2.status, 1, r2.text)
  assert.ok(r2.zeilen.includes('ABBRUCH Im Hauptordner sind getrackte Dateien geändert.'), r2.text)

  const andererStand = hauptordner()
  const start = andererStand.fernMain()
  const r3 = fahreMerge(andererStand, start)
  assert.equal(r3.status, 1, r3.text)
  assert.ok(r3.zeilen.includes(`ABBRUCH Der lokale Branch feat/probe steht auf ${andererStand.sha}, erwartet ${start}.`), r3.text)
  assert.equal(andererStand.fernMain(), start)

  // Liegengebliebene Commits auf dem lokalen main (etwa nach einem abgelehnten Push).
  const liegt = hauptordner()
  fs.writeFileSync(path.join(liegt.repo.wurzel, 'rest.txt'), 'x\n')
  git(liegt.repo.wurzel, 'add', 'rest.txt')
  git(liegt.repo.wurzel, 'commit', '-q', '-m', 'rest')
  const startLiegt = liegt.fernMain()
  const r4 = fahreMerge(liegt)
  assert.equal(r4.status, 1, r4.text)
  assert.match(r4.zeilen.join('\n'), /ABBRUCH main gleicht origin\/main nicht/)
  assert.equal(liegt.fernMain(), startLiegt)

  // Der lokale Branch ist weiter als der gepushte (der PR steht noch auf dem alten Stand).
  const weiter = hauptordner()
  git(weiter.repo.wurzel, 'checkout', '-q', 'feat/probe')
  fs.writeFileSync(path.join(weiter.repo.wurzel, 'mehr.txt'), 'x\n')
  git(weiter.repo.wurzel, 'add', 'mehr.txt')
  git(weiter.repo.wurzel, 'commit', '-q', '-m', 'ungepusht')
  const lokal = git(weiter.repo.wurzel, 'rev-parse', 'HEAD')
  git(weiter.repo.wurzel, 'checkout', '-q', 'main')
  const r5 = fahreMerge(weiter, lokal)
  assert.equal(r5.status, 1, r5.text)
  assert.ok(r5.zeilen.includes(`ABBRUCH origin/feat/probe steht auf ${weiter.sha}, erwartet ${lokal}.`), r5.text)

  // Ein fremder Merge auf origin/main seit dem Rebase: Der Branch enthaelt ihn nicht.
  const fremd = hauptordner()
  fs.writeFileSync(path.join(fremd.repo.wurzel, 'fremd.txt'), 'x\n')
  git(fremd.repo.wurzel, 'add', 'fremd.txt')
  git(fremd.repo.wurzel, 'commit', '-q', '-m', 'fremder merge')
  git(fremd.repo.wurzel, 'push', '-q', 'origin', 'main')
  git(fremd.repo.wurzel, 'reset', '-q', '--hard', 'HEAD~1')
  const startFremd = fremd.fernMain()
  const r6 = fahreMerge(fremd)
  assert.equal(r6.status, 1, r6.text)
  assert.ok(r6.zeilen.includes('ABBRUCH feat/probe enthält origin/main nicht (fremder Merge). Erst rebasen; danach neu fragen.'), r6.text)
  assert.equal(fremd.fernMain(), startFremd)
})

/** Der Block aus Schritt 11, der den gemergten Branch auf GitHub loescht. */
function loeschBlock() {
  const b = codebloecke().find((x) => x.includes('git push origin --delete <branch>'))
  assert.ok(b, 'der Loeschblock')
  const zeilen = b.split('\n')
  assert.equal(zeilen[0], "cd <hauptordner> && bash -euo pipefail <<'EOF'")
  return `${zeilen.slice(1, zeilen.indexOf('EOF')).join('\n')}\n`.replaceAll('<branch>', 'feat/probe')
}

test('Loeschblock aus dem SKILL.md: loescht auf origin nur einen Branch, der in main steckt', () => {
  const fernBranches = (h) => git(h.repo.fern, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n')

  const gemergt = hauptordner()
  assert.equal(fahreMerge(gemergt).status, 0)
  const r1 = shell('bash', gemergt.repo, loeschBlock())
  assert.equal(r1.status, 0, r1.text)
  assert.equal(r1.letzte, 'ok feat/probe ist auf GitHub gelöscht')
  assert.deepEqual(fernBranches(gemergt), ['main'])
  assert.equal(gemergt.fernMain(), gemergt.sha, 'main bleibt, wie es war')

  // Schon weg, von GitHub oder von Hand: kein Fehler.
  const r2 = shell('bash', gemergt.repo, loeschBlock())
  assert.equal(r2.status, 0, r2.text)
  assert.equal(r2.letzte, 'ok feat/probe war auf GitHub schon gelöscht')

  const offen = hauptordner()
  const r3 = shell('bash', offen.repo, loeschBlock())
  assert.equal(r3.status, 1, r3.text)
  assert.equal(r3.letzte, 'ABBRUCH feat/probe steckt auf GitHub nicht ganz in main.')
  assert.deepEqual(fernBranches(offen), ['feat/probe', 'main'])

  // Nach dem Merge kam auf GitHub noch ein Commit dazu, den der Hauptordner nicht kennt.
  const spaeter = hauptordner()
  assert.equal(fahreMerge(spaeter).status, 0)
  const baum = git(spaeter.repo.fern, 'rev-parse', 'feat/probe^{tree}')
  const commit = git(spaeter.repo.fern, 'commit-tree', baum, '-p', 'feat/probe', '-m', 'nachzuegler')
  git(spaeter.repo.fern, 'update-ref', 'refs/heads/feat/probe', commit)
  const r4 = shell('bash', spaeter.repo, loeschBlock())
  assert.equal(r4.status, 1, r4.text)
  assert.deepEqual(fernBranches(spaeter), ['feat/probe', 'main'])
})

/** Ein Heredoc-Block aus dem SKILL.md (ohne Kopf und EOF), gefunden an einer seiner Zeilen. */
function blockMit(zeile) {
  const b = codebloecke().find((x) => x.includes(`\n${zeile}`))
  assert.ok(b, zeile)
  const zeilen = b.split('\n')
  assert.match(zeilen[0], /^cd <checkout> && bash -euo pipefail <<'EOF'$/)
  return `${zeilen.slice(1, zeilen.indexOf('EOF')).join('\n')}\n`.replaceAll('.claude/skills/prod-ausrollen/ausflug.sh', 'LIB')
}

test('Bloecke aus dem SKILL.md: test:db und db:abbild laufen nie, solange prod verknuepft ist', () => {
  // Die Wache vor allem, was der Verknuepfung folgt (Befund der Gegenlesung:
  // test:db schriebe sonst in Testtransaktionen gegen prod). npm ist ein
  // Protokollskript; laeuft es, steht es im Protokoll.
  const npm = (repo) => fs.writeFileSync(path.join(repo.bin, 'npm'), '#!/bin/sh\nprintf \'npm %s\\n\' "$*" >> "$NPX_PROTOKOLL"\nexit 0\n', { mode: 0o755 })
  for (const zeile of ['npm run test:db </dev/null', 'npm run --silent db:abbild </dev/null > ae_localdocs/abbild-dev.txt']) {
    const repo = neuesRepo()
    npm(repo)
    fs.writeFileSync(path.join(repo.wurzel, 'supabase/.temp/project-ref'), PROD)
    const r = shell('bash', repo, blockMit(zeile))
    assert.notEqual(r.status, 0, r.text)
    assert.ok(r.zeilen.includes(`ABBRUCH Verknüpft ist ${PROD}, erwartet dev (${DEV}).`), r.text)
    assert.equal(r.protokoll.some((z) => z.startsWith('npm ')), false, `${zeile}: npm lief bei verknuepftem prod`)
    assert.equal(r.letzte, `trap: ${DEV}`, 'der trap stellt dev her, weil prod verknuepft war')
  }
  // Gegenprobe: mit dev verknuepft laeuft test:db, und der trap verknuepft nichts neu.
  const repo = neuesRepo()
  npm(repo)
  const r = shell('bash', repo, blockMit('npm run test:db </dev/null'))
  assert.equal(r.status, 0, r.text)
  assert.deepEqual(r.protokoll, ['npm run test:db'])
  assert.equal(r.letzte, `trap: ${DEV}`)
  // Ein unbekanntes Ziel ist ein Abbruch, kein stiller Erfolg.
  const unbekannt = shell('bash', neuesRepo(), 'source "LIB"\npa_ref_pruefen staging\necho WEITER\n')
  assert.equal(unbekannt.status, 1, unbekannt.text)
  assert.equal(unbekannt.zeilen.includes('WEITER'), false)
})

test('ausflug.sh: pa_tor laesst nur bei 0 und Schlusszeile ok weiter', () => {
  const repo = neuesRepo()
  const offen = shell('bash', repo, `source "LIB"\npa_tor sh -c 'echo erste; echo "ok gut"'\necho WEITER\n`)
  assert.equal(offen.status, 0, offen.text)
  assert.ok(offen.zeilen.includes('erste') && offen.zeilen.includes('ok gut') && offen.zeilen.includes('WEITER'), offen.text)

  for (const befehl of [`sh -c 'echo "nur Text"'`, `sh -c 'echo "ok trotzdem"; exit 1'`, 'true']) {
    const zu = shell('bash', repo, `source "LIB"\npa_tor ${befehl}\necho WEITER\n`)
    assert.equal(zu.status, 1, `${befehl}: ${zu.text}`)
    assert.equal(zu.zeilen.includes('WEITER'), false, befehl)
    assert.ok(zu.zeilen.some((z) => z.startsWith('ABBRUCH Tor geschlossen')), zu.text)
  }
})

test('ausflug.sh: pa_ziel_pruefen verlangt die Zielreferenz und nicht die andere', () => {
  const repo = neuesRepo()
  const pruefe = (inhalt) => shell('bash', repo, `source "LIB"\npa_ziel_pruefen "${datei(inhalt)}" prod\necho WEITER\n`)
  const gut = pruefe(`Target: project scheunenkasse-prod (${PROD})\n{"target":{"project_ref":"${PROD}"}}\n`)
  assert.equal(gut.status, 0, gut.text)
  assert.ok(gut.zeilen.includes(`ok Ziel prod (${PROD}) genannt, das andere Projekt nicht`))
  for (const inhalt of [`Target: project scheunenkasse-dev (${DEV})\n`, `${PROD}\n${DEV}\n`, '']) {
    const r = pruefe(inhalt)
    assert.equal(r.status, 1, r.text)
    assert.equal(r.zeilen.includes('WEITER'), false)
  }
})
