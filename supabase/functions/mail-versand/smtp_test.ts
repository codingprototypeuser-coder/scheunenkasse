import assert from 'node:assert/strict'
import { nachricht, smtpSender, transportOptionen } from './smtp.ts'

const CFG = { host: 'smtp.example.org', port: 465, benutzer: 'kasse@example.org', passwort: 'pw', absender: 'Scheunenkasse <kasse@example.org>' }

Deno.test('Transport: 465 mit SSL und Fristen unter der Laufzeitgrenze', () => {
  const o = transportOptionen(CFG)
  assert.deepEqual(
    { host: o.host, port: o.port, secure: o.secure, auth: o.auth },
    { host: 'smtp.example.org', port: 465, secure: true, auth: { user: 'kasse@example.org', pass: 'pw' } },
  )
  // Zwei Runden zu 10 toten Zeilen muessen vor der Frist von 100 s enden.
  for (const frist of [o.connectionTimeout, o.greetingTimeout, o.dnsTimeout]) assert.ok(frist > 0 && frist <= 5_000)
  assert.ok(o.socketTimeout > 0 && o.socketTimeout <= 10_000)
})

Deno.test('Nachricht mit PDF-Anhang aus genau den Bytes', () => {
  const bytes = new Uint8Array([0, 37, 80, 68, 70, 255])
  const teil = bytes.subarray(1, 5)
  const n = nachricht(CFG.absender, { an: 'a@example.org', betreff: 'B', text: 'T', anhang: { dateiname: 'x.pdf', inhalt: teil } })
  assert.equal(n.from, CFG.absender)
  assert.equal(n.to, 'a@example.org')
  assert.equal(n.subject, 'B')
  assert.equal(n.text, 'T')
  assert.equal(n.attachments.length, 1)
  assert.equal(n.attachments[0]!.filename, 'x.pdf')
  assert.equal(n.attachments[0]!.contentType, 'application/pdf')
  assert.deepEqual([...n.attachments[0]!.content], [37, 80, 68, 70])
})

Deno.test('Nachricht ohne Anhang', () => {
  const n = nachricht(CFG.absender, { an: 'a@example.org', betreff: 'B', text: 'T', anhang: null })
  assert.deepEqual(n.attachments, [])
})

Deno.test('smtpSender liefert eine Funktion, ohne zu verbinden', () => {
  assert.equal(typeof smtpSender(CFG), 'function')
})
