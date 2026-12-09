/**
 * Lesende Abfrage gegen dev fuer die Handprobe:
 *
 *   node .claude/skills/handprobe-dev/lesen.mjs "<sql>"
 *   node .claude/skills/handprobe-dev/lesen.mjs --maildaten <monatsabschluss-id>
 *
 * Die zweite Form gibt die echten Maildaten einer Monatsabrechnung aus
 * (private.mail_daten, dieselbe Eingabe, die mail-versand bekommt), als ein
 * JSON fuer mail-pdf.ts. Sie braucht `--yes` statt `--read-only`, denn die
 * Leserolle darf private Funktionen nicht ausfuehren; deshalb nimmt sie nur
 * eine UUID und baut die Abfrage selbst, nie freies SQL.
 *
 * Bricht ab, wenn der Checkout nicht mit dev verknuepft ist
 * (supabase/.temp/project-ref), statt irgendwohin zu fragen. Der Token kommt
 * aus ae_localdocs/superbase-token in die Umgebung des Aufrufs, nie in die
 * Argumente oder die Ausgabe. `--read-only`: Die CLI lehnt alles ausser
 * Lesen ab, und Funktionen in `private` darf diese Rolle nicht ausfuehren
 * (42501); deren Bedingungen aus pg_proc.prosrc lesen und nachbauen.
 *
 * Ausgabe: je Zeile ein JSON, sonst eine Schlusszeile "ABBRUCH ...".
 * Rueckgabe: 0 ok, 1 Befund (nicht dev, Fehler der Datenbank), 2 Aufruf.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { DEV_REF, pruefeDev, zeile, zeilenKompakt } from './gemeinsam.mjs'

function abbruch(text, code) {
  zeile(`ABBRUCH ${text}`)
  process.exit(code)
}

const argumente = process.argv.slice(2)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const maildaten = argumente[0] === '--maildaten'
if (maildaten && (argumente.length !== 2 || !UUID.test(argumente[1] ?? ''))) {
  abbruch('falscher Aufruf: --maildaten <monatsabschluss-id> (eine UUID).', 2)
}
if (!maildaten && (argumente.length !== 1 || argumente[0].trim() === '')) {
  abbruch('falscher Aufruf: genau eine Abfrage in Anführungszeichen.', 2)
}
const abfrage = maildaten
  ? `select private.mail_daten(jsonb_populate_record(null::private.mail_ausgang, jsonb_build_object('anlass', 'monatsabrechnung', 'bezug_id', '${argumente[1]}'))) as daten`
  : argumente[0]

const wurzel = process.cwd()
const refDatei = path.join(wurzel, 'supabase/.temp/project-ref')
const ref = existsSync(refDatei) ? readFileSync(refDatei, 'utf8').trim() : ''
try {
  pruefeDev(ref)
} catch (fehler) {
  abbruch(`${fehler.message} Erst „cat supabase/.temp/project-ref“ prüfen; die Verknüpfung gehört auf ${DEV_REF}.`, 1)
}

const tokenDatei = path.join(wurzel, 'ae_localdocs/superbase-token')
const token = existsSync(tokenDatei) ? readFileSync(tokenDatei, 'utf8').trim() : ''
if (token === '' || /\s/.test(token)) abbruch('ae_localdocs/superbase-token fehlt, ist leer oder enthält Leerraum (der Wert wird nicht gezeigt).', 1)

const lauf = spawnSync('npx', ['supabase@latest', 'db', 'query', '--remote', maildaten ? '--yes' : '--read-only', '-o', 'json', abfrage], {
  cwd: wurzel,
  env: { ...process.env, SUPABASE_ACCESS_TOKEN: token },
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
})
const fehlertext = (lauf.stderr ?? '').split('\n').filter((z) => z.trim() !== '' && !z.startsWith('Target:')).join('\n')
if (lauf.status !== 0 || (lauf.stdout ?? '').trim() === '') {
  if (fehlertext) zeile(fehlertext.replaceAll(token, '***'))
  abbruch(`Die Abfrage scheiterte (Rückgabe ${lauf.status}).`, 1)
}
let antwort
try {
  antwort = JSON.parse(lauf.stdout)
} catch {
  abbruch('Die Antwort war kein JSON.', 1)
}
const zeilen = Array.isArray(antwort) ? antwort : (antwort.rows ?? [])
if (maildaten) {
  const daten = zeilen[0]?.daten
  if (daten === undefined || daten === null) abbruch('Für diese Kennung gibt es keine Monatsabrechnung in dev.', 1)
  zeile(JSON.stringify(typeof daten === 'string' ? JSON.parse(daten) : daten))
} else {
  zeile(zeilenKompakt(zeilen))
}
