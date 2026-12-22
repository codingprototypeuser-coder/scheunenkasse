// Haken und Auswahlpunkte tragen die Hausfarbe auch ohne die Klasse
// `accent-primaer` (Spez 3.101). Die Regel steht nur im Stylesheet.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('accent-color steht an der Wurzel und vererbt sich', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  assert.match(css, /^html \{\n  accent-color: var\(--color-primaer\);\n\}/m)
})
