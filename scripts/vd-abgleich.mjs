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
 *   tabellen  Die Liste im Dokument deckt sich mit der Menge, die
 *             supabase/tests/080_unveraenderlichkeit.sql fuehrt. In BEIDE
 *             Richtungen — eine Tabelle im Dokument, die es nicht mehr gibt,
 *             ist derselbe Schaden wie eine fehlende.
 *   luecken   Jeder Lueckenverweis im Text (L1 … L9) hat einen Eintrag im
 *             Register in Kapitel 6.
 *   fragen    Jeder Registereintrag hat eine Frage im Katalog.
 *
 * WARUM DIE DATENBANKPROBE UND NICHT DIE MIGRATIONEN. Bis zum 17.09.2026 las
 * dieser Griff den Migrationstext und suchte darin create-trigger-Anweisungen.
 * Das misst die Absicht von damals, nicht den Zustand von heute: Ein spaeteres
 * `drop trigger` in einer weiteren Migration bleibt unsichtbar, weil die alte
 * Anweisung weiter dasteht. Der Griff waere gruen geblieben, waehrend die
 * Sperre weg ist — falsches Gruen an der Stelle, an der das Dokument einem
 * Pruefer etwas zusichert.
 *
 * 080_unveraenderlichkeit.sql fuehrt dieselbe Menge und misst sie mit drei
 * Mengengleichheiten am LEBENDEN KATALOG (pg_trigger). Damit haengt die Kette
 * zusammen: Dokument <-> erwartet <-> Katalog.
 *
 * DIE GRENZE, EHRLICH BENANNT: Das dritte Glied misst nur, wenn pgTAP laeuft,
 * und `npm run test:db` laeuft von Hand (db-tests.yml, workflow_dispatch —
 * ausdruecklich kein Cron, weil das Dev-Projekt pausieren darf, N-12). Legt
 * eine neue Migration eine sechzehnte Tabelle an, ohne dass jemand 080
 * anfasst, bleibt dieser Griff beim Pull Request gruen; rot wird erst der
 * Datenbanklauf. Getragen wird das von der Pflicht, die docs/runbook.md im
 * Abschnitt "Der Workflow Datenbanktests" festhaelt: auszuloesen vor jedem
 * Push von Migrationen nach prod UND vor jedem Merge, der SQL beruehrt.
 * Der Tausch ist bewusst: lieber einen Tag spaeter richtig als sofort falsch.
 *
 * Aufruf:
 *   npm run vd:abgleich
 *
 * Rueckgabewerte: 0 in Ordnung, 1 Befund, 2 Vorbedingung fehlt.
 */

import { readFileSync } from 'node:fs'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const MARKE = '<!-- geschuetzte-tabellen -->'
const DATENBANKPROBE = 'supabase/tests/080_unveraenderlichkeit.sql'

/**
 * Die Tabellen, die die Datenbankprobe als gesperrt fuehrt.
 *
 * Gelesen wird der BLOCK `insert into erwartet values (…);` und nur er — nicht
 * die Datei. Der Unterschied ist kein Feinschliff: 080 wimmelt von Literalen,
 * die keine geschuetzten Tabellen sind — Kennungsnamen ('kategorie',
 * 'profil_fremd'), Profilnamen ('anna'), Rollen ('benutzer'), Bewegungstypen
 * ('trinkgeld', 'verkauf'), dazu 'private' und 'verweigere_aenderung' aus den
 * Katalogabfragen. Am 17.09.2026 nachgemessen: Ein dateiweiter Scan liefert
 * 26 Namen statt 15. Der Waechter meldete danach Befunde, die es nicht gibt —
 * und ein Waechter, den man wegklickt, bewacht nichts mehr.
 */
export function tabellenAusDatenbankprobe(text) {
  // Die Anweisung muss eine ZEILE beginnen. Ohne diese Bedingung greift der
  // Anker auch einen Kommentar, der sie zitiert — was am 17.09.2026 prompt
  // passierte, als der Hinweis in 080 den Waechter erklaerte und ihn dabei
  // blind machte. Ein `--` vor der Zeile ist damit wirksam, ohne dass dieser
  // Griff SQL-Kommentare zerlegen muesste.
  const block = text.match(/^[ \t]*insert\s+into\s+erwartet\s+values([\s\S]*?);/im)
  if (!block) {
    throw new Error(
      `In der Datenbankprobe steht kein Block „insert into erwartet values …“. `
      + 'Ohne ihn kann der Abgleich nicht sagen, welche Tabellen gemeint sind.',
    )
  }
  return [...new Set([...block[1].matchAll(/'([a-z_]+)'/g)].map((t) => t[1]))].sort()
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

export function pruefe({ dokument, katalog, datenbankprobe }) {
  const befunde = []

  const gemessen = tabellenAusDatenbankprobe(datenbankprobe)
  const imText = tabellenAusDokument(dokument)

  for (const t of gemessen) {
    if (!imText.includes(t)) {
      befunde.push({
        regel: 'tabellen',
        satz: `Die Tabelle ${t} wird in der Datenbankprobe als gesperrt geführt, `
          + 'steht aber nicht in der Liste der Verfahrensdokumentation.',
      })
    }
  }
  for (const t of imText) {
    if (!gemessen.includes(t)) {
      befunde.push({
        regel: 'tabellen',
        satz: `Die Verfahrensdokumentation nennt die Tabelle ${t} als gesperrt, `
          + 'die Datenbankprobe führt sie aber nicht.',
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

/**
 * Liest eine Datei und macht aus einem fehlenden Pfad einen Satz, der die
 * Datei beim Namen nennt. Eine ENOENT-Meldung taete das nicht.
 */
function lies(pfad) {
  try {
    return readFileSync(pfad, 'utf8')
  } catch {
    throw new Error(`Die Datei ${pfad} ist nicht lesbar. Ohne sie gibt es nichts abzugleichen.`)
  }
}

// Kommandozeilenteil — nur beim direkten Aufruf, nicht beim Import aus der Probe.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const befunde = pruefe({
      dokument: lies('docs/verfahrensdokumentation.md'),
      katalog: lies('docs/fragen-steuerberater.md'),
      datenbankprobe: lies(DATENBANKPROBE),
    })
    if (befunde.length === 0) {
      console.log('Verfahrensdokumentation und Datenbankprobe stimmen überein.')
      process.exit(0)
    }
    for (const b of befunde) console.log(`[${b.regel}] ${b.satz}`)
    process.exit(1)
  } catch (fehler) {
    console.error(`Abgleich nicht möglich: ${fehler.message}`)
    process.exit(2)
  }
}
