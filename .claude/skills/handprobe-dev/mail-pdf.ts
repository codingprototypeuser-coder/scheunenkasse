/**
 * Baut Text und PDF einer Monatsmail lokal, aus denselben Daten und mit
 * demselben Code wie mail-versand, ohne Postfach und ohne Testmail:
 *
 *   node .claude/skills/handprobe-dev/lesen.mjs --maildaten <id> > <ordner>/maildaten.json
 *   deno run --frozen --config supabase/functions/mail-versand/deno.json --allow-read \
 *     --allow-write=<ordner> .claude/skills/handprobe-dev/mail-pdf.ts <ordner>/maildaten.json <ordner>/monat.pdf
 *
 * Die Konfiguration liefert die Importzuordnung fuer pdf-lib. Ausgabe: Betreff,
 * Dateiname des Anhangs, Warnungen von mailinhalt (muessen leer sein) und der
 * Anfang des Mailtexts; das PDF danach mit dem Read-Werkzeug ansehen. Es gilt
 * fuer den Code im Checkout; ob mail-versand in dev denselben Stand hat, sagt
 * der Rumpf (Skill prod-ausrollen, rumpf.mjs).
 */
import { mailinhalt } from '../../../src/lib/mailinhalt.ts'
import type { AbgeholteMail } from '../../../src/lib/mailinhalt.ts'
import { blattAlsPdf } from '../../../supabase/functions/mail-versand/pdf.ts'

const [eingabe, ausgabe] = Deno.args
if (!eingabe || !ausgabe) {
  console.error('ABBRUCH falscher Aufruf: mail-pdf.ts <maildaten.json> <ausgabe.pdf>')
  Deno.exit(2)
}
const daten = JSON.parse(await Deno.readTextFile(eingabe))
const mail = { id: '00000000-0000-4000-8000-000000000001', anlass: 'monatsabrechnung', adresse: 'probe@example.org', versuch: 1, daten } as AbgeholteMail
const warnungen: string[] = []
const vorher = console.warn
console.warn = (...teile: unknown[]) => warnungen.push(teile.map(String).join(' '))
const inhalt = mailinhalt(mail, 'https://scheunenkasse.netlify.app')
console.warn = vorher
if (!inhalt.anhang) {
  console.error('ABBRUCH Die Mail hat keinen Anhang.')
  Deno.exit(1)
}
await Deno.writeFile(ausgabe, await blattAlsPdf(inhalt.anhang.blatt))
console.log(JSON.stringify({ betreff: inhalt.betreff, anhang: inhalt.anhang.dateiname, warnungen, text: inhalt.text.slice(0, 300), pdf: ausgabe }, null, 1))
