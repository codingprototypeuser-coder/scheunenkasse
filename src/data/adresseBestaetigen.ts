import type { Kassenclient } from '../lib/supabase'
import { zuAppError } from '../lib/errors'

/**
 * Bestaetigt die Kontaktadresse ueber den Schluessel aus dem Mail-Link
 * (Spezifikation 3.66, `/adresse-bestaetigen#…`). Der Aufrufer muss mit dem
 * Konto angemeldet sein, an dessen Adresse die Mail ging; die Pruefung steht
 * in public.adresse_bestaetigen, nicht hier.
 *
 * Fehler kommen als AppError mit dem Satz der Datenbank: SK153 fuer einen
 * unbekannten Schluessel oder ein fremdes Konto, SK154 fuer einen
 * abgelaufenen oder benutzten, SK155 nach einer Adressaenderung.
 */
export async function bestaetigeAdresse(client: Kassenclient, schluessel: string): Promise<{ email: string }> {
  const { data, error, status } = await client.rpc('adresse_bestaetigen', { p_schluessel: schluessel })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  const roh = data as unknown as { email: string }
  return { email: roh.email }
}
