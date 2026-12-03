#!/usr/bin/env node
/**
 * Misst an der Live-Site, ob eine Version ausgeliefert wird (CLAUDE.md,
 * Ablauf: „Live ist eine Version erst, wenn die Anmeldeseite sie zeigt.“).
 *
 * Laedt die Startseite, folgt von dort allen JavaScript-Dateien unter
 * /assets/ (auch den nachgeladenen) und sucht:
 *
 *  1. die Versionsnummer der App, wie die Anmeldeseite sie zeigt: Der Text
 *     `Version ${APP_VERSION}` aus src/components/Versionsnummer.tsx steht im
 *     Bundle als `Version ${ql}` und daneben die Konstante var ql=`1.3.7`
 *     (gemessen am 03.12.2026; ein eingesetztes `Version 1.3.7` zaehlt auch).
 *     NICHT jede Zeichenkette der Form X.Y.Z: Das Bundle traegt auch die
 *     Nummern von Bibliotheken (19.2.8, 2.112.4, 2.0.0 …), und die Eintraege
 *     in „Was ist neu“ stehen als version:`1.3.7` da. Findet sich der Text
 *     nicht, endet das Skript mit 3, statt zu raten.
 *  2. optional einen Satz aus „Was ist neu“, als Teilzeichenkette.
 *
 * Netlify baut den Release-Commit erst nach der Action; bis dahin liefert die
 * Site den vorigen Stand. Deshalb wird wiederholt, bis beides da ist oder die
 * Wartezeit um ist.
 *
 * Aufruf:
 *   node scripts/live-messen.mjs 1.3.8
 *   node scripts/live-messen.mjs 1.3.8 --satz "„Scannen“ und „Foto“"
 *   Optionen: --url <adresse> (Vorgabe die Live-Site), --warten <s> (600),
 *             --abstand <s> (30)
 *
 * Rueckgabewerte: 0 live, 1 nach der Wartezeit nicht live, 2 falscher Aufruf,
 * 3 Site nicht erreichbar oder ohne Skripte.
 */

import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const LIVE_URL = 'https://scheunenkasse.netlify.app'

/** Pfade der Skripte unter /assets/, die ein HTML- oder JS-Text nennt. */
export function skriptPfade(text) {
  const pfade = new Set()
  for (const [, pfad] of text.matchAll(/["'`(]((?:\/|\.\/)?(?:assets\/)?[\w.-]+-[\w-]{8}\.js)["'`)]/g)) {
    const name = pfad.replace(/^(?:\.\/|\/)?(?:assets\/)?/, '')
    pfade.add(`/assets/${name}`)
  }
  return [...pfade]
}

/**
 * Die Versionsnummern, die der Text „Version …“ der App zeigt: eingesetzt
 * (`Version 1.3.7`) oder ueber einen Bezeichner (`Version ${ql}` und
 * ql=`1.3.7` im selben Text). Leer, wenn der Text fehlt.
 */
export function appVersionen(text) {
  const gefunden = new Set()
  for (const [, v] of text.matchAll(/`Version (\d+\.\d+\.\d+)`/g)) gefunden.add(v)
  for (const [, name] of text.matchAll(/`Version \$\{([\w$]+)\}`/g)) {
    const zuweisung = new RegExp(`(?:^|[^\\w$.])${name.replace(/\$/g, '\\$')}\\s*=\\s*["'\`](\\d+\\.\\d+\\.\\d+)["'\`]`, 'g')
    for (const [, v] of text.matchAll(zuweisung)) gefunden.add(v)
  }
  return [...gefunden]
}

/** Bewertet die geladenen Skripte; rein, damit der Test ohne Netz auskommt. */
export function bewerte(texte, version, satz) {
  const alle = texte.join('\n')
  const versionen = appVersionen(alle)
  return {
    versionLive: versionen.includes(version),
    versionen,
    satzLive: satz === null ? null : alle.includes(satz),
  }
}

/** Liest die Argumente; wirft mit einem Satz bei falschem Aufruf. */
export function leseArgumente(argv) {
  const [version, ...rest] = argv
  if (version === undefined || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('Erstes Argument: die Version als X.Y.Z, etwa 1.3.8.')
  }
  const optionen = { version, satz: null, url: LIVE_URL, warten: 600, abstand: 30 }
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i]
    const wert = rest[i + 1]
    if (wert === undefined) throw new Error(`${name} braucht einen Wert.`)
    if (name === '--satz') optionen.satz = wert
    else if (name === '--url') optionen.url = wert.replace(/\/+$/, '')
    else if (name === '--warten' || name === '--abstand') {
      const zahl = Number(wert)
      if (!Number.isInteger(zahl) || zahl < 0) throw new Error(`${name} braucht ganze Sekunden.`)
      optionen[name.slice(2)] = zahl
    } else throw new Error(`Unbekannte Option ${name}.`)
  }
  return optionen
}

/** Laedt Startseite und alle erreichbaren Skripte; `holen` liefert Text. */
export async function ladeSkripte(url, holen) {
  const html = await holen(`${url}/`)
  const offen = skriptPfade(html)
  const gesehen = new Map()
  while (offen.length > 0) {
    const pfad = offen.pop()
    if (gesehen.has(pfad)) continue
    const text = await holen(`${url}${pfad}`)
    gesehen.set(pfad, text)
    for (const weiter of skriptPfade(text)) if (!gesehen.has(weiter)) offen.push(weiter)
  }
  return gesehen
}

async function holeText(adresse) {
  // Ohne Cache: Sonst saehe die Wiederholung den Stand der ersten Abfrage.
  const antwort = await fetch(adresse, { headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'live-messen' } })
  if (!antwort.ok) throw new Error(`${adresse} antwortet ${antwort.status}.`)
  return antwort.text()
}

const schlafen = (s) => new Promise((fertig) => setTimeout(fertig, s * 1000))

async function hauptlauf() {
  let o
  try {
    o = leseArgumente(process.argv.slice(2))
  } catch (fehler) {
    console.error(fehler.message)
    return 2
  }
  const ende = Date.now() + o.warten * 1000
  for (let runde = 1; ; runde++) {
    let skripte
    try {
      skripte = await ladeSkripte(o.url, holeText)
    } catch (fehler) {
      console.error(`Die Site ist nicht lesbar: ${fehler.message}`)
      return 3
    }
    if (skripte.size === 0) {
      console.error(`${o.url} nennt keine Skripte unter /assets/. Misst das Skript noch?`)
      return 3
    }
    const b = bewerte([...skripte.values()], o.version, o.satz)
    if (b.versionen.length !== 1) {
      console.error(b.versionen.length === 0
        ? 'Kein Text „Version …“ in den Skripten gefunden. Hat sich Versionsnummer.tsx oder der Build geändert?'
        : `Mehrdeutig: Der Text „Version …“ führt auf ${b.versionen.join(', ')}. Das Skript rät nicht.`)
      return 3
    }
    const app = [...skripte.keys()].find((p) => /\/App-/.test(p)) ?? '(kein App-Chunk)'
    const satzText = b.satzLive === null ? '' : `, Satz ${b.satzLive ? 'da' : 'fehlt'}`
    console.warn(`Runde ${runde}: ${skripte.size} Skripte, ${app}, Version ${b.versionen.join(', ') || 'keine'}${satzText}`)
    if (b.versionLive && b.satzLive !== false) {
      console.warn(`\n${o.version} ist live auf ${o.url}.`)
      return 0
    }
    if (Date.now() + o.abstand * 1000 > ende) {
      console.error(`\n${o.version} ist nach ${o.warten} s nicht live` + (b.versionLive ? ' (Version da, Satz fehlt).' : '.'))
      return 1
    }
    await schlafen(o.abstand)
  }
}

function istHauptmodul() {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch (fehler) {
    console.warn(`Hauptmodul nicht bestimmbar, das Skript läuft nicht: ${fehler.message}`)
    return false
  }
}

if (istHauptmodul()) process.exit(await hauptlauf())
