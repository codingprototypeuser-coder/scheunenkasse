import { supabase } from '../lib/supabase'
import { anmeldeFehler } from './anmeldeFehler'
import type { AppError } from '../lib/errors'

/**
 * Die Passwort-Ruecksetzung ueber einen Einmalcode (Etappe 14, F-03, Spez. 9.5).
 *
 * WARUM DER UMWEG UEBER GoTrue: Supabase' Ruecksetzmail ginge an
 * auth.users.email — bei Nutzernamen die Kunstadresse aus F-01, an die nie
 * Post geht. Ein Dienstschluessel, mit dem die Anwendung selbst ein Passwort
 * setzen koennte, laege in einer statischen Anwendung im Browser und waere
 * dort fuer jeden lesbar (F-02).
 *
 * Deshalb: `fordereRuecksetzungAn` laesst GoTrue den Code erzeugen wie immer,
 * aber der Send-Email-Hook `private.auth_mail_abfangen` faengt ihn in der
 * Datenbank ab, statt ihn zu verschicken. Der Admin liest ihn ueber
 * `nutzer_ruecksetzcode` und gibt ihn muendlich weiter.
 *
 * Diese Datei liegt in src/auth/, weil `supabase.` laut CLAUDE.md nur in
 * lib/supabase.ts, src/data/* und src/auth/* stehen darf.
 */

const AUFFANGSATZ = 'Das Passwort konnte nicht geändert werden. Bitte es noch einmal versuchen.'

/**
 * Loest bei GoTrue eine Ruecksetzung aus. Die Adresse ist die ANMELDEadresse
 * (bei Nutzernamen die Kunstadresse), nicht die Kontaktadresse des Profils.
 *
 * Antwortet immer erfolgreich, auch fuer ein unbekanntes Konto — GoTrue gibt
 * keine Auskunft darueber, wer ein Konto hat, und diese Funktion tut es
 * ebenso wenig. Ein unbekanntes Konto erzeugt schlicht keinen Code, und der
 * Admin sieht danach weiterhin keinen.
 *
 * KEIN redirectTo: Der Weg laeuft ueber den Code, nicht ueber einen Link.
 * Das ist der Grund, weshalb `detectSessionInUrl` in lib/supabase.ts aus
 * bleiben darf — und weshalb der Nutzer den Code auf einem anderen Geraet
 * einloesen kann als dem, auf dem er angefordert wurde.
 */
export async function fordereRuecksetzungAn(adresse: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(adresse.trim())
  if (error !== null) throw anmeldeFehler(error, AUFFANGSATZ)
}

/**
 * Loest den Einmalcode ein. Erzeugt bei Erfolg eine VOLLWERTIGE Sitzung —
 * deshalb ruft der einzige Aufrufer unmittelbar danach `setzeNeuesPasswort`
 * und meldet bei einem Fehlschlag ab. Wer hier stehenbliebe, waere angemeldet,
 * waehrend das alte Passwort weiter gilt.
 */
export async function loeseCodeEin(adresse: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({
    email: adresse.trim(),
    token: code.trim(),
    type: 'recovery',
  })
  if (error !== null) throw anmeldeFehler(error, AUFFANGSATZ)
}

/** Setzt das Passwort der laufenden Sitzung. Mindestlaenge 12 (Runbook 1.1) — GoTrue prueft, nicht wir. */
export async function setzeNeuesPasswort(passwort: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: passwort })
  if (error !== null) throw anmeldeFehler(error, AUFFANGSATZ)
}

/** Nur fuer den Fehlerpfad der Ruecksetzseite: die halbfertige Sitzung wieder loswerden. */
export async function verwirfSitzung(): Promise<void> {
  // Scheitert das Abmelden, ist der Nutzer im schlimmsten Fall noch angemeldet
  // — die Meldung ueber den eigentlichen Fehler darf das nicht verdraengen.
  const { error } = await supabase.auth.signOut()
  if (error !== null) console.warn('Abmelden nach fehlgeschlagener Ruecksetzung schlug fehl', error)
}

export type { AppError }
