/**
 * Der Versand ueber SMTP: nodemailer, Port 465 mit SSL (secure: true).
 * Supabase sperrt 25 und 587 (Doku guides/functions/limits); anfrage.ts
 * laesst ohnehin nur 465 zu.
 *
 * KURZE FRISTEN: nodemailer wartet von Haus aus 2 Minuten auf die Verbindung,
 * 30 s auf DNS und Begruessung und 10 Minuten auf einen stillen Socket. Das
 * liegt ueber der Laufzeit einer Edge Function (150 s). Ein toter Host liesse
 * die Zeilen dann ohne Quittung stehen; mit diesen Fristen scheitern sie mit
 * „Das Postfach ist nicht erreichbar.“ (versandfehlerSatz). KEINE GARANTIE
 * FUER DEN GANZEN LAUF: Eine tote Verbindung endet nach etwa 5 s, ein Server,
 * der annimmt und dann stockt, erst nach bis zu 10 s Stille je Schritt.
 * versand.ts prueft die Frist von 100 s nur vor jeder Runde, nicht vor jeder
 * Zeile; eine Runde mit 10 stockenden Zeilen kann also ueber die
 * Laufzeitgrenze von 150 s gehen. Dann bricht die Laufzeit ab, und die
 * abgeholten Zeilen ohne Quittung tragen „Versand begonnen, keine
 * Rückmeldung.“ und sind nach 5 Minuten wieder faellig (mindestens einmal,
 * Ruling F4). Verloren geht dabei nichts.
 *
 * Optionen und Nachricht entstehen in reinen Funktionen, damit smtp_test.ts
 * sie ohne Server pruefen kann.
 */

import { Buffer } from 'node:buffer'
import nodemailer from 'nodemailer'
import type { Abhaengigkeiten } from './versand.ts'
import type { Umgebung } from './anfrage.ts'

type Smtp = NonNullable<Umgebung['smtp']>
type Mail = Parameters<Abhaengigkeiten['sende']>[0]

export function transportOptionen(cfg: Smtp) {
  return {
    host: cfg.host,
    port: cfg.port,
    secure: true,
    auth: { user: cfg.benutzer, pass: cfg.passwort },
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    dnsTimeout: 5_000,
    socketTimeout: 10_000,
  }
}

export function nachricht(absender: string, mail: Mail) {
  return {
    from: absender,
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
  }
}

export function smtpSender(cfg: Smtp): Abhaengigkeiten['sende'] {
  const transport = nodemailer.createTransport(transportOptionen(cfg))
  return async (mail) => {
    await transport.sendMail(nachricht(cfg.absender, mail))
  }
}
