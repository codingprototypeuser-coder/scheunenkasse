// Testet scripts/vd-abgleich.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt
// `node --test scripts/*.test.mjs` aus.
//
// Der Waechter sichert eine Aussage der Verfahrensdokumentation gegen die
// Migrationen. Diese Proben sichern den Waechter: Ein Pruefer, der nie rot
// wird, belegt nichts (Ruling R160).
//
//   (a) das echte Dokumentenpaar — keine Befunde
//   (b) DER FALL: eine sechzehnte Buchungstabelle, die im Dokument fehlt
//   (c) das Dokument nennt eine Tabelle, die es nicht mehr gibt
//   (d) ein Lueckenverweis im Text ohne Eintrag im Register
//   (e) ein Registereintrag ohne Frage im Katalog
//   (f) die Marke fehlt ganz — Vorbedingung, nicht Befund
//   (g) der Kommandozeilenteil traegt die Rueckgabewerte

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

import {
  tabellenAusMigrationen, tabellenAusDokument,
  lueckenAusDokument, fragenAusKatalog, pruefe,
} from './vd-abgleich.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const WURZEL = join(HIER, '..')

const MIGRATIONEN = join(WURZEL, 'supabase', 'migrations')
const DOKUMENT = join(WURZEL, 'docs', 'verfahrensdokumentation.md')
const KATALOG = join(WURZEL, 'docs', 'fragen-steuerberater.md')

function mitTempMigration(sql, fn) {
  const verzeichnis = mkdtempSync(join(tmpdir(), 'vd-'))
  try {
    writeFileSync(join(verzeichnis, '20260101000000_probe.sql'), sql)
    return fn(verzeichnis)
  } finally {
    rmSync(verzeichnis, { recursive: true, force: true })
  }
}

test('(a) das echte Paar traegt keine Befunde', () => {
  const befunde = pruefe({
    dokument: readFileSync(DOKUMENT, 'utf8'),
    katalog: readFileSync(KATALOG, 'utf8'),
    migrationen: MIGRATIONEN,
  })
  assert.deepEqual(befunde, [], befunde.map((b) => b.satz).join('\n'))
})

test('(a2) die Migrationen tragen genau die fuenfzehn Tabellen', () => {
  assert.deepEqual(tabellenAusMigrationen(MIGRATIONEN), [
    'bargeld_bewegung', 'bestand_bewegung', 'bestandskorrektur', 'bon',
    'bon_position', 'inventur', 'inventur_position', 'kassenabschluss',
    'kassenabschluss_korrektur', 'kassenabschluss_zaehlung', 'kasseneroeffnung',
    'monatsabschluss', 'preisliste_position', 'wareneingang',
    'wareneingang_position',
  ])
})

test('(a3) die Schleifenform und die Einzelform werden beide gelesen', () => {
  const ausSchleife = mitTempMigration(
    `do $anlegen$
     declare t text;
     begin
       foreach t in array array['alpha', 'beta'] loop
         execute format(
           'create trigger %I before update or delete on public.%I '
           'for each row execute function private.verweigere_aenderung()',
           t || '_unveraenderlich', t);
       end loop;
     end
     $anlegen$;`,
    tabellenAusMigrationen,
  )
  assert.deepEqual(ausSchleife, ['alpha', 'beta'])

  const ausEinzelform = mitTempMigration(
    `create trigger gamma_unveraenderlich
       before update or delete on public.gamma
       for each row execute function private.verweigere_aenderung();`,
    tabellenAusMigrationen,
  )
  assert.deepEqual(ausEinzelform, ['gamma'])
})

test('(a3b) eine unbeteiligte Schleife in derselben Datei zaehlt NICHT mit', () => {
  // Der Fall, der den Waechter falsch gruen faerben wuerde: eine fremde
  // array-Schleife, und irgendwo sonst in derselben Datei das Wort
  // _unveraenderlich. Nur delta traegt einen Trigger; alpha und beta nicht.
  const gefunden = mitTempMigration(
    `-- Diese Datei erwaehnt _unveraenderlich in einem Kommentar.
     do $x$
     declare t text;
     begin
       foreach t in array array['alpha', 'beta'] loop
         execute format('comment on table public.%I is %L', t, 'nur ein Kommentar');
       end loop;
     end
     $x$;

     create trigger delta_unveraenderlich
       before update or delete on public.delta
       for each row execute function private.verweigere_aenderung();`,
    tabellenAusMigrationen,
  )
  assert.deepEqual(gefunden, ['delta'])
})

test('(b) eine Tabelle in den Migrationen, die im Dokument fehlt', () => {
  const dokument = '<!-- geschuetzte-tabellen -->\n```\nalpha\n```\n'
  const befunde = mitTempMigration(
    `create trigger alpha_unveraenderlich before update or delete on public.alpha
       for each row execute function private.verweigere_aenderung();
     create trigger beta_unveraenderlich before update or delete on public.beta
       for each row execute function private.verweigere_aenderung();`,
    (verzeichnis) => pruefe({ dokument, katalog: '', migrationen: verzeichnis }),
  )
  assert.equal(befunde.length, 1)
  assert.match(befunde[0].satz, /beta/)
  assert.equal(befunde[0].regel, 'tabellen')
})

test('(c) eine Tabelle im Dokument, die es nicht mehr gibt', () => {
  const dokument = '<!-- geschuetzte-tabellen -->\n```\nalpha\nbeta\n```\n'
  const befunde = mitTempMigration(
    `create trigger alpha_unveraenderlich before update or delete on public.alpha
       for each row execute function private.verweigere_aenderung();`,
    (verzeichnis) => pruefe({ dokument, katalog: '', migrationen: verzeichnis }),
  )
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

  const kaputt = mkdtempSync(join(tmpdir(), 'vd-cli-'))
  try {
    mkdirSync(join(kaputt, 'docs'), { recursive: true })
    mkdirSync(join(kaputt, 'supabase', 'migrations'), { recursive: true })
    writeFileSync(join(kaputt, 'docs', 'verfahrensdokumentation.md'),
      '<!-- geschuetzte-tabellen -->\n```\n```\n')
    writeFileSync(join(kaputt, 'docs', 'fragen-steuerberater.md'), '')
    writeFileSync(join(kaputt, 'supabase', 'migrations', '1_x.sql'),
      `create trigger alpha_unveraenderlich before update or delete on public.alpha
         for each row execute function private.verweigere_aenderung();`)
    const befund = spawnSync(process.execPath, [join(HIER, 'vd-abgleich.mjs')], { cwd: kaputt })
    assert.equal(befund.status, 1)
    assert.match(befund.stdout.toString(), /alpha/)
  } finally {
    rmSync(kaputt, { recursive: true, force: true })
  }

  // Vorbedingung: ein Dokument ohne die Marke. Exit 2, nicht 1 — der
  // Unterschied ist die Aussage "ich konnte nicht pruefen" gegen "ich habe
  // geprueft und etwas gefunden". Ohne diesen Fall waere ein Drittel des
  // dokumentierten Vertrags unbelegt.
  const ohneMarke = mkdtempSync(join(tmpdir(), 'vd-cli-'))
  try {
    mkdirSync(join(ohneMarke, 'docs'), { recursive: true })
    mkdirSync(join(ohneMarke, 'supabase', 'migrations'), { recursive: true })
    writeFileSync(join(ohneMarke, 'docs', 'verfahrensdokumentation.md'), 'kein Marker hier\n')
    writeFileSync(join(ohneMarke, 'docs', 'fragen-steuerberater.md'), '')
    const vorbedingung = spawnSync(process.execPath, [join(HIER, 'vd-abgleich.mjs')], { cwd: ohneMarke })
    assert.equal(vorbedingung.status, 2)
    assert.match(vorbedingung.stderr.toString(), /geschuetzte-tabellen/)
  } finally {
    rmSync(ohneMarke, { recursive: true, force: true })
  }
})
