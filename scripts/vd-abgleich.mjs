#!/usr/bin/env node
/**
 * Prueft, dass die Verfahrensdokumentation nicht still veraltet.
 *
 * Wozu: docs/verfahrensdokumentation.md nennt in Kapitel 3.3 die
 * Buchungstabellen namentlich, die gegen Aenderung und Loeschung gesperrt sind.
 * Kommt eine sechzehnte hinzu, faellt das NIRGENDS auf — kein Test liest
 * Markdown, und das Dokument liegt fuer einen Steuerberater bereit, der die
 * Migrationen nicht kennt. Genau diese Luecke schliesst dieser Griff.
 *
 * Er prueft drei Regeln:
 *
 *   tabellen  Die Liste im Dokument deckt sich mit den Tabellen, die in den
 *             Migrationen einen *_unveraenderlich-Trigger tragen. In BEIDE
 *             Richtungen — eine Tabelle im Dokument, die es nicht mehr gibt,
 *             ist derselbe Schaden wie eine fehlende.
 *   luecken   Jeder Lueckenverweis im Text (L1 … L9) hat einen Eintrag im
 *             Register in Kapitel 6.
 *   fragen    Jeder Registereintrag hat eine Frage im Katalog.
 *
 * ZWEI TRIGGERFORMEN, und beide muessen gelesen werden: Migration
 * 20260903080000 legt vierzehn Trigger in einer Schleife ueber ein
 * array[...]-Literal an; 20260904020000 legt den fuenfzehnten einzeln nach,
 * weil die Schleife dort schon gelaufen war. Wer nur die Einzelform liest,
 * findet EINE Tabelle und meldet vierzehn falsche Befunde.
 *
 * Aufruf:
 *   npm run vd:abgleich
 *
 * Rueckgabewerte: 0 in Ordnung, 1 Befund, 2 Vorbedingung fehlt.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const MARKE = '<!-- geschuetzte-tabellen -->'

/** Die Tabellen, die in den Migrationen einen Unveraenderlichkeits-Trigger tragen. */
export function tabellenAusMigrationen(verzeichnis) {
  const gefunden = new Set()

  for (const datei of readdirSync(verzeichnis).filter((d) => d.endsWith('.sql'))) {
    const sql = readFileSync(join(verzeichnis, datei), 'utf8')

    // Einzelform: create trigger <name>_unveraenderlich ... on public.<tabelle>
    for (const treffer of sql.matchAll(
      /create\s+trigger\s+\w+_unveraenderlich\s+before\s+update\s+or\s+delete\s+on\s+public\.(\w+)/gi,
    )) {
      gefunden.add(treffer[1])
    }

    // Schleifenform: foreach t in array array['a', 'b', ...] loop ... end loop
    //
    // Das ganze Konstrukt wird gematcht und DAS Konstrukt auf _unveraenderlich
    // geprueft — nicht die Datei. Der Unterschied ist kein Feinschliff: Eine
    // kuenftige Migration mit einer unbeteiligten array-Schleife und dem Wort
    // _unveraenderlich irgendwo sonst (ein Kommentar genuegt) haette sonst
    // jeden Namen der fremden Liste still als geschuetzte Tabelle aufgenommen.
    // Das waere ein falsches GRUEN, und ein Waechter, der falsch gruen faerbt,
    // ist schaedlicher als gar keiner.
    for (const block of sql.matchAll(
      /foreach\s+\w+\s+in\s+array\s+array\[([^\]]*)\][\s\S]*?end\s+loop/gi,
    )) {
      if (!/_unveraenderlich/i.test(block[0])) continue
      for (const name of block[1].matchAll(/'([a-z_]+)'/g)) gefunden.add(name[1])
    }
  }

  return [...gefunden].sort()
}

/** Die Tabellenliste aus dem Dokument, hinter der Marke. */
export function tabellenAusDokument(text) {
  const ab = text.indexOf(MARKE)
  if (ab === -1) {
    throw new Error(
      `Die Marke ${MARKE} steht nicht in der Verfahrensdokumentation. `
      + 'Ohne sie kann der Abgleich nicht sagen, welche Liste gemeint ist.',
    )
  }
  const block = text.slice(ab).match(/```\n([\s\S]*?)```/)
  if (!block) {
    throw new Error(`Hinter der Marke ${MARKE} steht kein umschlossener Block.`)
  }
  return block[1].split('\n').map((z) => z.trim()).filter(Boolean).sort()
}

/** Lueckenverweise im Text und Eintraege im Register. */
export function lueckenAusDokument(text) {
  const register = [...text.matchAll(/^\|\s*\*\*(L\d)\*\*\s*\|/gm)].map((t) => t[1])
  const verweise = [...text.matchAll(/\*\*(L\d) — offen/g)].map((t) => t[1])
  return { register: [...new Set(register)].sort(), verweise: [...new Set(verweise)].sort() }
}

/** Die Lueckennummern, auf die der Fragenkatalog antwortet. */
export function fragenAusKatalog(text) {
  return [...new Set([...text.matchAll(/^##\s+Frage\s+\d+\s+—.*?(L\d)\)/gm)].map((t) => t[1]))].sort()
}

export function pruefe({ dokument, katalog, migrationen }) {
  const befunde = []

  const imCode = tabellenAusMigrationen(migrationen)
  const imText = tabellenAusDokument(dokument)

  for (const t of imCode) {
    if (!imText.includes(t)) {
      befunde.push({
        regel: 'tabellen',
        satz: `Die Tabelle ${t} ist in den Migrationen gegen Änderung gesperrt, `
          + 'steht aber nicht in der Liste der Verfahrensdokumentation.',
      })
    }
  }
  for (const t of imText) {
    if (!imCode.includes(t)) {
      befunde.push({
        regel: 'tabellen',
        satz: `Die Verfahrensdokumentation nennt die Tabelle ${t} als gesperrt, `
          + 'in den Migrationen trägt sie aber keinen Trigger.',
      })
    }
  }

  const { register, verweise } = lueckenAusDokument(dokument)
  for (const l of verweise) {
    if (!register.includes(l)) {
      befunde.push({
        regel: 'luecken',
        satz: `Die Lücke ${l} wird im Text benannt, steht aber nicht im Register in Kapitel 6.`,
      })
    }
  }

  if (katalog) {
    const beantwortet = fragenAusKatalog(katalog)
    for (const l of register) {
      if (!beantwortet.includes(l)) {
        befunde.push({
          regel: 'fragen',
          satz: `Die Lücke ${l} steht im Register, der Fragenkatalog stellt dazu aber keine Frage.`,
        })
      }
    }
  }

  return befunde
}

// Kommandozeilenteil — nur beim direkten Aufruf, nicht beim Import aus der Probe.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const befunde = pruefe({
      dokument: readFileSync('docs/verfahrensdokumentation.md', 'utf8'),
      katalog: readFileSync('docs/fragen-steuerberater.md', 'utf8'),
      migrationen: 'supabase/migrations',
    })
    if (befunde.length === 0) {
      console.log('Verfahrensdokumentation und Migrationen stimmen überein.')
      process.exit(0)
    }
    for (const b of befunde) console.log(`[${b.regel}] ${b.satz}`)
    process.exit(1)
  } catch (fehler) {
    console.error(`Abgleich nicht möglich: ${fehler.message}`)
    process.exit(2)
  }
}
