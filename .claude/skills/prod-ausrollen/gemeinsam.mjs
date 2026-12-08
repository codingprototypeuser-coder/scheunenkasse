/**
 * Gemeinsames der Node-Helfer im Skill prod-ausrollen: die beiden Projekte,
 * die Ausgabe und die Hauptmodul-Wache.
 *
 * Jeder Helfer schreibt alles nach stdout (process.stdout.write, so bleibt
 * oxlint ohne no-console-Warnung) und endet mit genau einer Schlusszeile
 * "ok ..." oder "ABBRUCH ...". Entschieden wird trotzdem am Rueckgabewert:
 * 0 ok, 1 Befund, 2 Aufruf oder Datei unbrauchbar, 3 Netz oder API.
 */
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Die zwei Projekte; dieselben Referenzen wie im Runbook und in scripts/mail-konfig.mjs. */
export const PROJEKTE = Object.freeze({ dev: 'swgzdjwxedstqaednphx', prod: 'cvyvclvxoiozyskdlgxg' })

/**
 * Wohin die Zeilen gehen. Die Tests ersetzen `schreiben`, statt
 * process.stdout.write anzufassen, ueber das node:test selbst berichtet.
 */
export const ausgabe = { schreiben: (text) => process.stdout.write(text) }

/** Eine Zeile nach stdout. */
export function zeile(text) {
  ausgabe.schreiben(`${text}\n`)
}

/**
 * true, wenn die Datei als Skript laeuft. Scheitert die Bestimmung, endet der
 * Prozess mit 2 und einer ABBRUCH-Zeile statt still mit 0: Ein Helfer, der als
 * Tor vor einem Einspielen steht, darf nie ohne Pruefung gruen enden.
 */
export function istHauptmodul(url) {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(url))
  } catch (fehler) {
    zeile(`ABBRUCH Hauptmodul nicht bestimmbar (${fehler.message}), nichts geprüft.`)
    process.exitCode = 2
    return false
  }
}
