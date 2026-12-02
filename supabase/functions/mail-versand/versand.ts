/**
 * Der Lauf der Funktion: faellige Zeilen abholen, je Zeile pruefen, senden
 * und quittieren. Alle Ein- und Ausgaben kommen als Abhaengigkeiten herein;
 * index.ts verdrahtet sie mit Supabase, nodemailer und pdf-lib.
 *
 * DIE FUNKTION ENTSCHEIDET NICHTS AUSSER DER DEV-LISTE (Entwurf, „Nach der
 * Bauprüfung“). Empfaenger, Adresse, Faelligkeit und das Schliessen ohne
 * Versand regelt public.mail_abholen; Betreff, Text und Saetze kommen aus
 * src/lib/mailinhalt.ts. Hier steht nur, ob eine Adresse in dev freigegeben
 * ist, und welcher feste Satz zu welchem Ausgang gehoert.
 *
 * JEDE ABGEHOLTE ZEILE WIRD QUITTIERT, auf jedem Weg, auch wenn ihre
 * Bearbeitung unerwartet wirft; eine Zeile haelt die anderen nicht auf.
 * Scheitert das Quittieren selbst, bleibt der Satz
 * „Versand begonnen, keine Rückmeldung.“ stehen, und die Zeile ist nach dem
 * ersten Abstand wieder faellig (mindestens einmal, Ruling F4).
 *
 * DIE KONSOLE NENNT NUR DIE KENNUNG DER ZEILE. Adresse, Betreff, PDF und
 * Fehlertexte bleiben draussen: In einer SMTP-Fehlermeldung kann der Zugang
 * zum Postfach stehen.
 */

import {
  DEV_NICHT_FREIGEGEBEN, INHALT_UNLESBAR, MailinhaltFehler, POSTFACH_FEHLT, mailinhalt, versandfehlerSatz,
} from '../../../src/lib/mailinhalt.ts'
import type { AbgeholteMail, Blatt, Mailinhalt } from '../../../src/lib/mailinhalt.ts'
import type { Umgebung } from './anfrage.ts'

export type Ergebnis = 'versendet' | 'fehler' | 'verworfen'

export interface Abhaengigkeiten {
  abholen(anzahl: number): Promise<AbgeholteMail[]>
  quittieren(id: string, ergebnis: Ergebnis, fehler: string | null): Promise<void>
  sende(mail: { an: string; betreff: string; text: string; anhang: { dateiname: string; inhalt: Uint8Array } | null }): Promise<void>
  pdf(blatt: Blatt): Promise<Uint8Array>
  umgebung: Umgebung
  /** ms seit Epoche; danach beginnt keine neue Runde */
  frist: number
  /** fuer Tests, Vorgabe Date.now */
  jetzt?: () => number
}

/** Zeilen je Runde und hoechstens drei Runden je Aufruf. */
const ANZAHL = 10
const RUNDEN = 3

interface Ausgang {
  ergebnis: Ergebnis
  fehler: string | null
}

/** Die dev-Liste: die einzige Entscheidung der Funktion. */
function freigegeben(umgebung: Umgebung, adresse: string): boolean {
  return umgebung.istProd || umgebung.positivliste.has(adresse.trim().toLowerCase())
}

async function bearbeite(a: Abhaengigkeiten, mail: AbgeholteMail): Promise<Ausgang> {
  if (!freigegeben(a.umgebung, mail.adresse)) {
    return { ergebnis: 'verworfen', fehler: DEV_NICHT_FREIGEGEBEN }
  }
  if (a.umgebung.smtp === null) {
    return { ergebnis: 'fehler', fehler: POSTFACH_FEHLT }
  }

  let inhalt: Mailinhalt
  try {
    inhalt = mailinhalt(mail, a.umgebung.appUrl)
  } catch (fehler) {
    // Nicht nur MailinhaltFehler: Auch ein roher TypeError aus unerwarteten
    // Daten. Ein Fehlversuch, nicht verworfen (Ruling FR-I1): Meist ist die
    // Funktion aelter als die Datenbank (neuer Enum-Wert, neue Form von
    // bericht_daten). Nach fuenf Versuchen zaehlt die Zeile im Hinweis; nach
    // einem Redeploy holt „Erneut versuchen“ sie zurueck, aber nur, wenn sie
    // keine Code-Mail ist (3.66, private.ist_code_mail: Code-, Bestaetigungs- und Hinweismails zum Konto).
    // Verworfen ginge sie still und endgueltig verloren.
    //
    // Den Satz waehlt mailinhalt, nicht diese Funktion: Ein MailinhaltFehler
    // traegt ihn als Botschaft (INHALT_UNLESBAR oder, fuer die fehlende
    // Adresse der App, APP_URL_FEHLT). Jeder andere Wurf bekommt
    // INHALT_UNLESBAR; seine Botschaft kann Werte aus den Daten tragen.
    console.error('mail-versand: content unreadable', mail.id)
    return { ergebnis: 'fehler', fehler: fehler instanceof MailinhaltFehler ? fehler.message : INHALT_UNLESBAR }
  }

  let anhang: { dateiname: string; inhalt: Uint8Array } | null = null
  if (inhalt.anhang !== null) {
    try {
      anhang = { dateiname: inhalt.anhang.dateiname, inhalt: await a.pdf(inhalt.anhang.blatt) }
    } catch (fehler) {
      console.error('mail-versand: pdf failed', mail.id)
      return { ergebnis: 'fehler', fehler: versandfehlerSatz(fehler) }
    }
  }

  try {
    await a.sende({ an: mail.adresse, betreff: inhalt.betreff, text: inhalt.text, anhang })
  } catch (fehler) {
    console.warn('mail-versand: smtp failed', mail.id)
    return { ergebnis: 'fehler', fehler: versandfehlerSatz(fehler) }
  }
  return { ergebnis: 'versendet', fehler: null }
}

export async function versende(a: Abhaengigkeiten): Promise<{ versendet: number; gescheitert: number; verworfen: number }> {
  const jetzt = a.jetzt ?? Date.now
  const zahl = { versendet: 0, gescheitert: 0, verworfen: 0 }

  for (let runde = 0; runde < RUNDEN; runde++) {
    if (jetzt() >= a.frist) break
    // Ein Fehler hier wirft: Ohne Abholen gibt es nichts zu quittieren.
    const zeilen = await a.abholen(ANZAHL)

    for (const mail of zeilen) {
      // Ohne Kennung laesst sich nichts quittieren. Heute unerreichbar
      // (jsonb_build_object liefert nie null); ohne diese Wache risse
      // `mail.id` im catch unten den ganzen Lauf ab.
      if (typeof mail !== 'object' || mail === null || typeof mail.id !== 'string') {
        console.error('mail-versand: row without id')
        zahl.gescheitert++
        continue
      }
      let ausgang: Ausgang
      try {
        ausgang = await bearbeite(a, mail)
      } catch (fehler) {
        // Was bearbeite() nicht selbst faengt (etwa eine Zeile ohne Adresse
        // als Text), haelt die anderen Zeilen nicht auf.
        console.error('mail-versand: row failed', mail.id)
        ausgang = { ergebnis: 'fehler', fehler: versandfehlerSatz(fehler) }
      }
      if (ausgang.ergebnis === 'versendet') zahl.versendet++
      else if (ausgang.ergebnis === 'fehler') zahl.gescheitert++
      else zahl.verworfen++

      try {
        await a.quittieren(mail.id, ausgang.ergebnis, ausgang.fehler)
      } catch {
        console.error('mail-versand: acknowledge failed', mail.id)
      }
    }

    // Weniger als eine volle Runde: Es ist nichts mehr faellig.
    if (zeilen.length < ANZAHL) break
  }
  return zahl
}
