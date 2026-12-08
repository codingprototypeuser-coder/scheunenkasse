#!/usr/bin/env node
/**
 * Prueft die gespeicherte Ausgabe von `migration list` gegen die neuen
 * Migrationsversionen einer Etappe (Skill prod-ausrollen).
 *
 *   node .claude/skills/prod-ausrollen/migrationsliste.mjs vor  [--projekt <dev|prod>] <liste> <version> [...]
 *   node .claude/skills/prod-ausrollen/migrationsliste.mjs nach [--projekt <dev|prod>] <liste> <version> [...]
 *
 * vor   (vor dem Einspielen): offen, also lokal ohne fern, sind GENAU die
 *       erwarteten Versionen; keine ferne Version ohne Datei; kein
 *       local != remote.
 * nach  (nach dem Einspielen): nichts offen, keine ferne Version ohne Datei,
 *       kein local != remote, und jede erwartete Version steht lokal und fern.
 *
 * Dieselben Abbruchkriterien wie ae_localdocs/pruefe-migrationsliste.cjs
 * (Runbook, Eine Etappe nach prod bringen), aber im Repository und getestet,
 * und mit dem Modus "nach": Das alte Skript meldet nach einem gelungenen
 * Einspielen immer abbruch, weil dann nichts mehr offen ist.
 *
 * Eine ferne Version ohne Datei heisst: Jemand hat an der Datei vorbei
 * eingespielt (apply_migration vergibt einen eigenen Zeitstempel). Dann nicht
 * einspielen, sondern fragen.
 *
 * --projekt: Die Liste muss von diesem Projekt stammen. Die JSON-Form nennt es
 * unter target.project_ref; eine Liste ohne diese Angabe (die Tabelle) ist mit
 * --projekt ein Abbruch. So faellt eine Liste auf, die ausserhalb eines
 * Ausflugs gezogen wurde: Sie kaeme von dev, und dev traegt die Migrationen
 * der Etappe schon, "nach" meldete dort sonst ok.
 *
 * DIE FORM: Im Agentenmodus (Claude Code) schreibt `migration list --linked`
 * nach stdout genau eine JSON-Zeile, die Zeile "Target: ..." und die Warnungen
 * nach stderr (gemessen am 08.12.2026 in dev, CLI 3.5.0):
 *
 *     {"migrations":[{"local":"20260901080000","remote":"20260901080000","time":"..."},...],
 *      "message":"Migrations listed","target":{"kind":"linked","project_ref":"swgz...",...}}
 *
 * Ausserhalb des Agentenmodus kommt die Tabelle (Runbook; so lag die Liste in
 * den Ausfluegen vom 08.12.2026 mit 2>&1 in der Datei):
 *
 *      Local            | Remote           | Time (UTC)
 *     ------------------|------------------|-----------------------
 *      `20261208100200` | `20261208100200` | `2026-12-08 10:02:00`
 *      `20261208110000` | ` `              | `2026-12-08 11:00:00`
 *
 * Beide Formen werden gelesen, JSON als Ganzes oder als letzte Zeile. Eine
 * Zeile mit einer Versionsnummer, deren
 * andere Zelle weder leer noch eine Version ist, gilt als unlesbar und ist ein
 * Abbruch; null erkannte Zeilen ebenso.
 *
 * Letzte Zeile "ok ..." (0) oder "ABBRUCH ..." (1); 2 bei falschem Aufruf
 * oder fehlender Datei.
 */
import { existsSync, readFileSync } from 'node:fs'
import { PROJEKTE, istHauptmodul, zeile } from './gemeinsam.mjs'

const VERSION = /^\d{14}$/
const leerOderVersion = (wert) => wert === '' || VERSION.test(wert)

/** JSON.parse, das bei Fehlern undefined liefert; der Aufrufer faellt dann auf die Tabelle zurueck. */
function alsJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function ausJson(wert) {
  const liste = Array.isArray(wert) ? wert : Array.isArray(wert?.migrations) ? wert.migrations : null
  if (liste === null) return null
  const zeilen = []
  const unlesbar = []
  for (const m of liste) {
    const local = String(m?.local ?? '').trim()
    const remote = String(m?.remote ?? '').trim()
    if (leerOderVersion(local) && leerOderVersion(remote) && (local || remote)) zeilen.push({ local, remote })
    else unlesbar.push(JSON.stringify(m))
  }
  const ref = Array.isArray(wert) ? null : wert?.target?.project_ref
  return { form: 'json', zeilen, unlesbar, projekt: typeof ref === 'string' && ref !== '' ? ref : null }
}

function ausTabelle(text) {
  const zeilen = []
  const unlesbar = []
  for (const roh of text.split('\n')) {
    const zellen = roh
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((z) => z.replace(/`/g, '').trim())
    if (zellen.length < 2) continue
    const [local, remote] = zellen
    // Kopf, Trennlinie und Leerzeilen tragen keine Versionsnummer.
    if (!VERSION.test(local) && !VERSION.test(remote)) continue
    if (leerOderVersion(local) && leerOderVersion(remote)) zeilen.push({ local, remote })
    else unlesbar.push(roh.trim())
  }
  return { form: 'tabelle', zeilen, unlesbar, projekt: null }
}

/** Liest die Ausgabe von `migration list`: erst JSON (ganz oder letzte Zeile), sonst Tabelle. */
export function leseListe(text) {
  const getrimmt = text.trim()
  for (const kandidat of [getrimmt, getrimmt.split('\n').pop() ?? '']) {
    if (!/^[[{]/.test(kandidat)) continue
    const ergebnis = ausJson(alsJson(kandidat))
    if (ergebnis !== null) return ergebnis
  }
  return ausTabelle(text)
}

/**
 * Wertet eine gelesene Liste aus. modus 'vor' oder 'nach'; projekt 'dev',
 * 'prod' oder null (dann ohne Herkunftspruefung).
 * Ergebnis: { ok, gruende, offen, fern, ab, zeilen }.
 */
export function pruefeListe(liste, erwartet, modus, { projekt = null } = {}) {
  const { zeilen, unlesbar } = liste
  const offen = zeilen.filter((z) => z.local && !z.remote).map((z) => z.local).sort()
  const fern = zeilen.filter((z) => !z.local && z.remote).map((z) => z.remote).sort()
  const ab = zeilen.filter((z) => z.local && z.remote && z.local !== z.remote).map((z) => `${z.local}/${z.remote}`)
  const soll = [...new Set(erwartet)].sort()
  const gruende = []
  if (projekt !== null) {
    const soll = PROJEKTE[projekt]
    if (liste.projekt == null) gruende.push(`die Liste nennt kein Projekt (${liste.form}), erwartet ${projekt} (${soll})`)
    else if (liste.projekt !== soll) gruende.push(`die Liste stammt von ${liste.projekt}, erwartet ${projekt} (${soll})`)
  }
  if (zeilen.length === 0) gruende.push('keine Zeile erkannt, ist das die Ausgabe von migration list?')
  if (unlesbar.length > 0) gruende.push(`${unlesbar.length} Zeile(n) unlesbar: ${unlesbar.slice(0, 3).join(' / ')}`)
  if (fern.length > 0) gruende.push(`fern ohne Datei: ${fern.join(' ')}`)
  if (ab.length > 0) gruende.push(`local != remote: ${ab.join(' ')}`)
  if (modus === 'vor') {
    if (offen.join(' ') !== soll.join(' ')) gruende.push(`offen ist ${offen.join(' ') || 'nichts'}, erwartet ${soll.join(' ')}`)
  } else {
    if (offen.length > 0) gruende.push(`noch offen: ${offen.join(' ')}`)
    const beide = new Set(zeilen.filter((z) => z.local && z.local === z.remote).map((z) => z.local))
    const fehlt = soll.filter((v) => !beide.has(v))
    if (fehlt.length > 0) gruende.push(`nicht lokal und fern: ${fehlt.join(' ')}`)
  }
  return { ok: gruende.length === 0, gruende, offen, fern, ab, zeilen: zeilen.length }
}

const AUFRUF = 'Aufruf: node .claude/skills/prod-ausrollen/migrationsliste.mjs vor|nach [--projekt <dev|prod>] <liste> <version> [...]'

/** Kommandozeile; liefert den Rueckgabewert. */
export function hauptlauf(argsRoh) {
  const args = [...argsRoh]
  let projekt = null
  const stelle = args.indexOf('--projekt')
  if (stelle !== -1) {
    projekt = args[stelle + 1] ?? ''
    args.splice(stelle, 2)
    if (!Object.hasOwn(PROJEKTE, projekt)) {
      zeile(AUFRUF)
      zeile('ABBRUCH falscher Aufruf: --projekt dev oder prod.')
      return 2
    }
  }
  const [modus, datei, ...erwartet] = args
  if ((modus !== 'vor' && modus !== 'nach') || !datei || erwartet.length === 0) {
    zeile(AUFRUF)
    zeile('ABBRUCH falscher Aufruf: Modus, Liste und mindestens eine erwartete Version angeben.')
    return 2
  }
  const falsch = erwartet.filter((v) => !VERSION.test(v))
  if (falsch.length > 0) {
    zeile(`ABBRUCH keine Migrationsversion (14 Ziffern): ${falsch.join(' ')}`)
    return 2
  }
  if (!existsSync(datei)) {
    zeile(`ABBRUCH Die Liste ${datei} fehlt.`)
    return 2
  }
  const liste = leseListe(readFileSync(datei, 'utf8'))
  const e = pruefeListe(liste, erwartet, modus, { projekt })
  const wann = modus === 'vor' ? 'vor dem Einspielen' : 'nach dem Einspielen'
  const herkunft = liste.projekt === null ? '' : `, von ${liste.projekt}`
  const kurz = `${e.zeilen} Zeilen (${liste.form}${herkunft}), offen ${e.offen.join(' ') || 'nichts'}, fern ohne Datei ${e.fern.length}, local != remote ${e.ab.length}`
  if (!e.ok) {
    zeile(kurz)
    zeile(`ABBRUCH ${wann}: ${e.gruende.join('; ')}`)
    return 1
  }
  zeile(`ok ${wann}: ${kurz}`)
  return 0
}

if (istHauptmodul(import.meta.url)) process.exitCode = hauptlauf(process.argv.slice(2))
