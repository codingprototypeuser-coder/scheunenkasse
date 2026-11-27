/**
 * Der Versand ueber SMTP: nodemailer, Port 465 mit SSL (secure: true).
 * Supabase sperrt 25 und 587 (Doku guides/functions/limits); anfrage.ts
 * laesst ohnehin nur 465 zu.
 *
 * KURZE FRISTEN: nodemailer wartet von Haus aus 2 Minuten auf die Verbindung
 * und 10 Minuten auf einen stillen Socket. Beides liegt ueber der Laufzeit
 * einer Edge Function (150 s). Ein toter Host liesse die Zeile dann ohne
 * Quittung stehen; mit diesen Fristen scheitert sie mit „Das Postfach ist
 * nicht erreichbar.“ (versandfehlerSatz, ETIMEDOUT/ECONNECTION).
 */

import { Buffer } from 'node:buffer'
import nodemailer from 'nodemailer'
import type { Abhaengigkeiten } from './versand.ts'
import type { Umgebung } from './anfrage.ts'

const FRIST_MS = { verbindung: 8_000, begruessung: 8_000, socket: 10_000, dns: 8_000 }

export function smtpSender(cfg: NonNullable<Umgebung['smtp']>): Abhaengigkeiten['sende'] {
  const transport = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: true,
    auth: { user: cfg.benutzer, pass: cfg.passwort },
    connectionTimeout: FRIST_MS.verbindung,
    greetingTimeout: FRIST_MS.begruessung,
    socketTimeout: FRIST_MS.socket,
    dnsTimeout: FRIST_MS.dns,
  })

  return async (mail) => {
    await transport.sendMail({
      from: cfg.absender,
      to: mail.an,
      subject: mail.betreff,
      text: mail.text,
      attachments: mail.anhang === null
        ? []
        : [{
            filename: mail.anhang.dateiname,
            content: Buffer.from(mail.anhang.inhalt.buffer, mail.anhang.inhalt.byteOffset, mail.anhang.inhalt.byteLength),
            contentType: 'application/pdf',
          }],
    })
  }
}
