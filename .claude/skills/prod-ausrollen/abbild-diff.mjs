#!/usr/bin/env node
/**
 * Vergleicht das Strukturabbild von dev mit dem von prod (Skill
 * prod-ausrollen; Runbook, Strukturabgleich, die Abnahme des Deployments).
 *
 *   node .claude/skills/prod-ausrollen/abbild-diff.mjs <abbild-dev> <abbild-prod>
 *
 * Erlaubt ist genau ein Unterschied: die Zeile "erweiterung pgtap in
 * extensions", nur in dev (supabase/abbild.sql: "Das ist die ganze Liste").
 * Jede andere Zeile, die nur auf einer Seite steht, wird gemeldet und ist ein
 * Abbruch.
 *
 * Die pgtap-Zeile ist dabei PFLICHT, und zwar nur in der dev-Datei. Das ist
 * die Gegenprobe gegen den gefaehrlichsten Fall: Ein Abbild, das nach dem trap
 * gezogen wird, liest wieder dev (db-query.mjs verknuepft fest mit --linked),
 * und dev gegen dev ergaebe einen leeren und damit gruenen Vergleich. So aber
 * traegt die "prod"-Datei pgtap, und das ist ein Abbruch; vertauschte Dateien
 * ebenso.
 *
 * Ebenfalls ein Abbruch: eine leere oder kurze Datei. Ohne Token liefert
 * db:abbild eine leere Datei, und db:abgleich meldete darauf trotzdem nichts
 * Auffaelliges. Die Grenze ist die des Runbooks, mehr als 1000 Zeilen, und
 * laesst sich auf der Kommandozeile nicht senken (nur die Tests geben sie der
 * Funktion mit). Dazu eine Datei mit dem Kopf von npm ("> scheunenkasse@...
 * db:abbild"): Sie stammt aus npm run ohne --silent.
 *
 * Abweichende Zeilen gibt der Helfer nur aus, wenn beide Dateien die Pruefung
 * als Abbild bestehen (nicht leer, kein npm-Kopf, lang genug, eine Zeile
 * "migration ..."). Sonst nennt er nur die Gruende: Ein Vertipper auf eine
 * Zugangsdatei in ae_localdocs stuende sonst Zeile fuer Zeile in der Ausgabe.
 *
 * Verglichen wird zeilenweise als Multimenge, Leerraum zusammengezogen wie in
 * supabase/abbild.sql; Reihenfolge und Leerzeilen zaehlen nicht.
 *
 * Letzte Zeile "ok ..." (0) oder "ABBRUCH ..." (1); 2, wenn eine Datei fehlt
 * oder der Aufruf falsch ist.
 */
import { existsSync, readFileSync } from 'node:fs'
import { istHauptmodul, zeile } from './gemeinsam.mjs'

/** Das Runbook verlangt fuer ein echtes Abbild mehr als 1000 Zeilen. */
export const MINDESTZEILEN = 1001

/** Die Zeile, die nur dev traegt (supabase/abbild.sql, ERWARTETE UNTERSCHIEDE). */
export const NUR_DEV = 'erweiterung pgtap in extensions'

/** Hoechstens so viele abweichende Zeilen je Seite werden ausgegeben. */
const ZEIGEN = 40

function zeilenVon(text) {
  return text
    .split('\n')
    .map((z) => z.replace(/\s+/g, ' ').trim())
    .filter((z) => z !== '')
}

function zaehlen(zeilen) {
  const m = new Map()
  for (const z of zeilen) m.set(z, (m.get(z) ?? 0) + 1)
  return m
}

/** Zeilen aus a, die in b nicht (oder seltener) stehen. */
function ueberschuss(a, b) {
  const rest = []
  for (const [z, n] of a) for (let i = (b.get(z) ?? 0); i < n; i++) rest.push(z)
  return rest.sort()
}

/** Prueft eine Seite fuer sich; liefert Gruende. */
function pruefeSeite(name, zeilen, mindestens) {
  const gruende = []
  if (zeilen.length === 0) return [`${name} ist leer (fehlte beim Ziehen der Token?)`]
  if (zeilen.some((z) => z.startsWith('> '))) gruende.push(`${name} trägt den Kopf von npm; mit npm run --silent db:abbild neu ziehen`)
  if (zeilen.length < mindestens) gruende.push(`${name} ist zu kurz (${zeilen.length} Zeilen, mindestens ${mindestens}); fehlte der Token?`)
  if (!zeilen.some((z) => z.startsWith('migration '))) gruende.push(`${name} enthält keine Zeile „migration …“ und ist kein Abbild`)
  return gruende
}

/**
 * Vergleicht zwei Abbilder. Ergebnis: { ok, abbilder, gruende, nurDev, nurProd, zeilenDev, zeilenProd }.
 * nurDev und nurProd sind die unerwarteten Zeilen (ohne die erlaubte pgtap-Zeile).
 * abbilder ist true, wenn beide Seiten die Pruefung als Abbild bestehen; nur
 * dann darf der Inhalt der Zeilen in die Ausgabe.
 */
export function vergleicheAbbilder(devText, prodText, { mindestens = MINDESTZEILEN } = {}) {
  const dev = zeilenVon(devText)
  const prod = zeilenVon(prodText)
  const seiten = [...pruefeSeite('Das dev-Abbild', dev, mindestens), ...pruefeSeite('Das prod-Abbild', prod, mindestens)]
  const gruende = [...seiten]
  if (dev.length > 0 && !dev.includes(NUR_DEV)) gruende.push(`Das dev-Abbild trägt „${NUR_DEV}“ nicht: Ist es wirklich von dev, oder sind die Dateien vertauscht?`)
  if (prod.includes(NUR_DEV)) gruende.push(`Das prod-Abbild trägt „${NUR_DEV}“: Es ist von dev, wohl nach dem trap gezogen.`)
  const nurDev = ueberschuss(zaehlen(dev), zaehlen(prod)).filter((z) => z !== NUR_DEV)
  const nurProd = ueberschuss(zaehlen(prod), zaehlen(dev)).filter((z) => z !== NUR_DEV)
  if (nurDev.length + nurProd.length > 0) gruende.push(`${nurDev.length + nurProd.length} unerwartete Zeile(n), ${nurDev.length} nur in dev, ${nurProd.length} nur in prod`)
  return { ok: gruende.length === 0, abbilder: seiten.length === 0, gruende, nurDev, nurProd, zeilenDev: dev.length, zeilenProd: prod.length }
}

const AUFRUF = 'Aufruf: node .claude/skills/prod-ausrollen/abbild-diff.mjs <abbild-dev> <abbild-prod>'

function zeigeZeilen(zeichen, zeilen) {
  for (const z of zeilen.slice(0, ZEIGEN)) zeile(`${zeichen} ${z}`)
  if (zeilen.length > ZEIGEN) zeile(`${zeichen} … und ${zeilen.length - ZEIGEN} weitere`)
}

/** Kommandozeile; liefert den Rueckgabewert. */
export function hauptlauf(args) {
  if (args.length !== 2) {
    zeile(AUFRUF)
    zeile('ABBRUCH falscher Aufruf: genau zwei Dateien angeben, erst dev, dann prod.')
    return 2
  }
  const [devDatei, prodDatei] = args
  for (const d of args) {
    if (!existsSync(d)) {
      zeile(`ABBRUCH Die Datei ${d} fehlt.`)
      return 2
    }
  }
  const e = vergleicheAbbilder(readFileSync(devDatei, 'utf8'), readFileSync(prodDatei, 'utf8'))
  if (!e.abbilder) {
    if (e.nurDev.length + e.nurProd.length > 0) zeile('Abweichende Zeilen werden nicht gezeigt, solange eine Datei die Prüfung als Abbild nicht besteht.')
  } else {
    zeigeZeilen('<', e.nurDev)
    zeigeZeilen('>', e.nurProd)
  }
  if (e.abbilder && e.nurDev.some((z) => z.startsWith('migration '))) {
    zeile('Hinweis: dev trägt Migrationen, die prod nicht hat; liegt in dev noch ein anderer, nicht gemergter Branch?')
  }
  if (!e.ok) {
    zeile(`ABBRUCH ${e.gruende.join('; ')}`)
    return 1
  }
  zeile(`ok Abbilder gleich bis auf „${NUR_DEV}“ in dev (dev ${e.zeilenDev}, prod ${e.zeilenProd} Zeilen)`)
  return 0
}

if (istHauptmodul(import.meta.url)) process.exitCode = hauptlauf(process.argv.slice(2))
