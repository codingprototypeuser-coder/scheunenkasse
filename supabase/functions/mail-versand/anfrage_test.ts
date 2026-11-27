import assert from 'node:assert/strict'
import { schluesselStimmt, umgebungAusEnv } from './anfrage.ts'

const SMTP_VOLL: Record<string, string> = {
  SMTP_HOST: 'smtp.example.org',
  SMTP_PORT: '465',
  SMTP_BENUTZER: 'kasse@example.org',
  SMTP_PASSWORT: 'geheim',
  SMTP_ABSENDER: 'Scheunenkasse <kasse@example.org>',
}

const env = (werte: Record<string, string>) => (name: string): string | undefined => werte[name]

Deno.test('schluesselStimmt vergleicht genau', () => {
  assert.deepEqual(schluesselStimmt('abc', 'abc'), true)
  assert.deepEqual(schluesselStimmt('abd', 'abc'), false)
  assert.deepEqual(schluesselStimmt(null, 'abc'), false)
  assert.deepEqual(schluesselStimmt('abc', undefined), false)
  assert.deepEqual(schluesselStimmt('', ''), false)
  assert.deepEqual(schluesselStimmt('abcd', 'abc'), false)
  assert.deepEqual(schluesselStimmt('', 'abc'), false)
})

Deno.test('ohne MAIL_UMGEBUNG ist istProd false', () => {
  assert.deepEqual(umgebungAusEnv(env({})).istProd, false)
  assert.deepEqual(umgebungAusEnv(env({ MAIL_UMGEBUNG: 'dev' })).istProd, false)
  assert.deepEqual(umgebungAusEnv(env({ MAIL_UMGEBUNG: 'Prod' })).istProd, false)
  assert.deepEqual(umgebungAusEnv(env({ MAIL_UMGEBUNG: 'prod' })).istProd, true)
})

Deno.test('smtp ist gesetzt, wenn alle fuenf da sind', () => {
  assert.deepEqual(umgebungAusEnv(env(SMTP_VOLL)).smtp, {
    host: 'smtp.example.org',
    port: 465,
    benutzer: 'kasse@example.org',
    passwort: 'geheim',
    absender: 'Scheunenkasse <kasse@example.org>',
  })
})

Deno.test('smtp ist null, sobald eines der fuenf fehlt oder leer ist', () => {
  for (const name of Object.keys(SMTP_VOLL)) {
    const ohne = { ...SMTP_VOLL }
    delete ohne[name]
    assert.deepEqual(umgebungAusEnv(env(ohne)).smtp, null, `ohne ${name}`)
    assert.deepEqual(umgebungAusEnv(env({ ...SMTP_VOLL, [name]: '   ' })).smtp, null, `leer ${name}`)
  }
})

Deno.test('smtp ist null bei einem anderen Port als 465', () => {
  for (const port of ['587', '25', 'abc', '465x', '0465', '']) {
    assert.deepEqual(umgebungAusEnv(env({ ...SMTP_VOLL, SMTP_PORT: port })).smtp, null, `Port ${port}`)
  }
})

Deno.test('MAIL_POSITIVLISTE wird getrimmt und klein', () => {
  const u = umgebungAusEnv(env({ MAIL_POSITIVLISTE: ' A@x.de, b@y.de ' }))
  assert.deepEqual([...u.positivliste].sort(), ['a@x.de', 'b@y.de'])
  assert.deepEqual([...umgebungAusEnv(env({ MAIL_POSITIVLISTE: 'a@x.de,, ,' })).positivliste], ['a@x.de'])
  assert.deepEqual(umgebungAusEnv(env({})).positivliste.size, 0)
})

Deno.test('MAIL_APP_URL leer ist null', () => {
  assert.deepEqual(umgebungAusEnv(env({})).appUrl, null)
  assert.deepEqual(umgebungAusEnv(env({ MAIL_APP_URL: '  ' })).appUrl, null)
  assert.deepEqual(umgebungAusEnv(env({ MAIL_APP_URL: ' https://kasse.example.org ' })).appUrl, 'https://kasse.example.org')
})
