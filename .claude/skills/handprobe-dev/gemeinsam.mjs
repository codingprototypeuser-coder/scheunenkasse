/**
 * Gemeinsames der Helfer im Skill handprobe-dev: die dev-Referenz, das Lesen
 * der Testkonten und der .env.local, die Wache gegen prod und die Ausgabe.
 *
 * Nie ein Passwort, einen Schluessel oder ein Token ausgeben: Fehlermeldungen
 * nennen Adresse und Datei, nie den Wert.
 */

/** Das einzige Projekt, gegen das eine Handprobe laeuft. */
export const DEV_REF = 'swgzdjwxedstqaednphx'

/**
 * Passwort und Rolle eines dev-Testkontos aus der Tabelle in
 * ae_localdocs/testnutzer-dev.md (Zeilen der Form
 * `| \`adresse\` | \`passwort\` | rolle |`). Wirft, wenn die Adresse fehlt
 * oder kein Passwort in Backticks dasteht (etwa beim Konto des Inhabers).
 */
export function kontoAusTabelle(text, adresse) {
  for (const zeile of text.split('\n')) {
    const zellen = zeile.split('|').map((z) => z.trim())
    if (zellen[1] !== `\`${adresse}\``) continue
    if (!/^`[^`]+`$/.test(zellen[2] ?? '')) break
    return { passwort: zellen[2].slice(1, -1), rolle: (zellen[3] ?? '').replace(/\*/g, '') }
  }
  throw new Error(`${adresse} steht nicht mit Passwort in ae_localdocs/testnutzer-dev.md.`)
}

/** URL, oeffentlicher Schluessel und Projektreferenz aus dem Text der .env.local. */
export function umgebungAusText(text) {
  const werte = Object.fromEntries(
    text
      .split('\n')
      .filter((z) => z.includes('=') && !z.trimStart().startsWith('#'))
      .map((z) => [z.slice(0, z.indexOf('=')).trim(), z.slice(z.indexOf('=') + 1).trim()]),
  )
  const url = werte.VITE_SUPABASE_URL
  const schluessel = werte.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url) throw new Error('.env.local nennt VITE_SUPABASE_URL nicht.')
  if (!schluessel) throw new Error('.env.local nennt VITE_SUPABASE_PUBLISHABLE_KEY nicht.')
  return { url, schluessel, ref: new URL(url).hostname.split('.')[0] }
}

/** Wirft, wenn die Referenz nicht dev ist. */
export function pruefeDev(ref) {
  if (ref !== DEV_REF) throw new Error(`Das Ziel ist nicht dev (${ref || 'leer'}), sondern muss ${DEV_REF} sein.`)
}

/** Je Zeile ein JSON, fuer die Ausgabe von Abfragen. */
export function zeilenKompakt(zeilen) {
  return zeilen.length === 0 ? '(keine Zeilen)' : zeilen.map((z) => JSON.stringify(z)).join('\n')
}

/** Eine Zeile nach stdout (ohne console, so bleibt oxlint ohne Warnung). */
export function zeile(text) {
  process.stdout.write(`${text}\n`)
}
