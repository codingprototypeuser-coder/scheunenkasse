/**
 * Zerlegt das per Archify erzeugte Architektur-Diagramm in drei Dateien
 * unter public/architektur/, damit es ohne jede Aenderung an der
 * Sicherheits-Kopfzeile (netlify.toml, script-src 'self') interaktiv laeuft.
 *
 * Aufruf: node scripts/architektur-diagramm.mjs [Quelle]
 * Quelle (Vorgabe): ae_localdocs/architektur/scheunenkasse-architektur.html
 *
 * WARUM ZERLEGT UND NICHT UNVERAENDERT UEBERNOMMEN. Archify liefert eine
 * einzige, restlos eigenstaendige HTML-Datei mit zwei eingebetteten
 * <script>-Bloecken (Theme-Vorlauf, Viewer-Laufzeit). script-src 'self' OHNE
 * 'unsafe-inline' fuehrt Inline-Skripte gar nicht erst aus — die Seite laege
 * unveraendert da, aber jede Interaktion (Pan/Zoom, Suche, Export) bliebe
 * tot, lautlos, ohne eine einzige Fehlermeldung in der Konsole. 'self'
 * erlaubt dagegen jedes <script src>, das vom selben Ursprung kommt — also
 * genau das, was dieses Skript daraus macht. Kein Hash, kein Nonce, keine
 * Zeile in netlify.toml: Externe Dateien sind unter dieser Kopfzeile bereits
 * erlaubt.
 *
 * DIE QUELLE BLEIBT AUSSERHALB DES REPOS. ae_localdocs/ ist gitignored: Dort
 * liegt die Archify-Spezifikation (scheunenkasse.architecture.json) und die
 * von `archify deliver` gebaute HTML — das persoenliche Werkzeug, nicht
 * dieses Projekt. Dieses Skript nimmt deren Ausgabe entgegen und tut genau
 * eine deterministische Sache damit: trennen, nicht neu erzeugen. Aendert
 * sich das Diagramm, entsteht die Quelle neu ueber Archify; dieses Skript
 * bleibt gleich.
 *
 * DIE ZWEI type="application/json"-BLOECKE (Uebersetzungen, Fuehrungen)
 * bleiben inline stehen. Sie sind kein Skript — der Browser fuehrt sie nie
 * aus, und die CSP kennt darum keine Meinung dazu.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const WURZEL = join(dirname(fileURLToPath(import.meta.url)), '..')
const STANDARDQUELLE = join(WURZEL, 'ae_localdocs/architektur/scheunenkasse-architektur.html')
const ZIEL = join(WURZEL, 'public/architektur')

function findeAusfuehrbareSkripte(html) {
  const treffer = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].filter(
    ([, attribute]) => !attribute.includes('type="application/json"'),
  )
  if (treffer.length !== 2) {
    throw new Error(
      `Erwartet genau zwei ausfuehrbare <script>-Bloecke (Theme-Vorlauf, Viewer-Laufzeit), gefunden: ${treffer.length}. ` +
        'Archify hat vermutlich seine Struktur geaendert — dieses Skript von Hand nachziehen, nicht stillschweigend weiterlaufen lassen.',
    )
  }
  return treffer
}

async function main() {
  const quelle = process.argv[2] ?? STANDARDQUELLE
  const html = await readFile(quelle, 'utf8')

  const [theme, laufzeit] = findeAusfuehrbareSkripte(html)
  const [themeGanz, , themeInhalt] = theme
  const [laufzeitGanz, , laufzeitInhalt] = laufzeit

  const neuesHtml = html
    .replace(themeGanz, '<script src="theme.js"></script>')
    .replace(laufzeitGanz, '<script src="archify.js"></script>')

  await mkdir(ZIEL, { recursive: true })
  await writeFile(join(ZIEL, 'theme.js'), themeInhalt)
  await writeFile(join(ZIEL, 'archify.js'), laufzeitInhalt)
  await writeFile(join(ZIEL, 'index.html'), neuesHtml)

  for (const [datei, inhalt] of [
    ['theme.js', themeInhalt],
    ['archify.js', laufzeitInhalt],
    ['index.html', neuesHtml],
  ]) {
    console.log(`  geschrieben  ${relative(WURZEL, join(ZIEL, datei))} (${Buffer.byteLength(inhalt, 'utf8')} Bytes)`)
  }
}

await main()
