import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// Die klebende Zeile beim Zaehlen (Spez 3.98, 3.102). Klebestand.tsx nennt die
// Verschiebung des sichtbaren Ausschnitts, das Stylesheet muss sie anwenden.
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')

test('die klebende Zeile folgt dem sichtbaren Ausschnitt', () => {
  assert.match(css, /\n\.klebestand \{[^}]*\n {2}position: sticky;\n {2}top: var\(--ausschnitt-oben, 0px\);/)
})

test('der Rollrand rechnet die Verschiebung nicht noch einmal ein', () => {
  assert.match(css, /\nhtml:has\(\.klebestand\) \{\n {2}scroll-padding-top: 5rem;\n\}/)
})
