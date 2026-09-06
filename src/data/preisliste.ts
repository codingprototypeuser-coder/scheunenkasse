import type { Kassenclient } from '../lib/supabase'
import { AppError, zuAppError } from '../lib/errors'
import type { Standardpreisliste } from '../kasse/typen'

/**
 * Der Zugriff auf public.preisliste fuer die Kasse: die EINE Zeile mit
 * ist_standard. Der Client nimmt die Zeile, nicht die feste Kennung
 * 44444444-…-0001 aus der Aussaat — Kennung und Name kommen aus derselben
 * Zeile, und der Name ist die Anzeige (F-15).
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts).
 * Die Domaenenform kommt per `import type` aus src/kasse/typen.ts (CLAUDE.md,
 * Schichtung) — ein seitlicher Import, den der Uebersetzer restlos entfernt.
 *
 * Ruling R141: kein .single()/.maybeSingle(). Beide werfen bei einer leeren
 * oder mehrdeutigen Antwort PGRST116 mit englischem Text; hier ist eine leere
 * Antwort ein deutscher Satz. Die Spalten id, bezeichnung und ist_standard
 * stehen im spaltenweisen grant auf preisliste
 * (20260903020000_preislisten.sql:357-359), die Policy preisliste_lesen laesst
 * jede Rolle mit aktivem Profil durch (ebenda:389-391).
 */

export const STANDARDLISTE_FEHLT_SATZ =
  'Es ist keine Standardpreisliste hinterlegt. Bitte an die Kassenleitung wenden.'

interface PreislisteZeile {
  id: string
  bezeichnung: string
}

export async function ladeStandardpreisliste(client: Kassenclient): Promise<Standardpreisliste> {
  const { data, error, status } = await client
    .from('preisliste')
    .select('id,bezeichnung')
    .eq('ist_standard', true)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const zeile = ((data ?? []) as unknown as PreislisteZeile[])[0]
  // Die Datenbank garantiert die Zeile per Aussaat und Bedingung — aber eine
  // leere Antwort darf nie zu einer leeren Kasse ohne Satz fuehren.
  if (zeile === undefined) throw new AppError(STANDARDLISTE_FEHLT_SATZ, { klasse: 'dauerhaft' })

  return { id: zeile.id, bezeichnung: zeile.bezeichnung }
}
