import type { AppError } from '../lib/errors'
import type { NutzerProfil } from '../data/nutzerProfil'

/**
 * Das zweistufige Auth-Gate als reine Funktion.
 *
 * Warum das nicht im SessionProvider steht: Die Ableitung ist die einzige
 * Stelle, an der die Anwendung entscheidet, WAS ein Nutzer zu sehen bekommt.
 * Als reine Funktion laesst sie sich als Tabelle pruefen — ohne DOM, ohne
 * Client, ohne Zeitverhalten. Der Provider daneben tut dann nur noch das, was
 * er unvermeidlich tun muss: Zustand halten und Effekte ausloesen.
 *
 * Zwei Stufen, weil eine gueltige Sitzung noch keine Auskunft ueber Rolle und
 * Sperrstatus gibt. Rolle und `aktiv` stehen in nutzer_profil und werden bei
 * jedem Start frisch gelesen, nicht aus dem Token abgeleitet — sonst wirkte
 * eine Deaktivierung erst mit dem naechsten Token-Refresh, bei einer
 * Bargeldkasse also bis zu eine Stunde spaeter (F-03).
 */

/** Sieben Phasen. Drei davon sind die unbequemen — siehe unten. */
export type AuthPhase =
  /** Sitzung wird aus dem Speicher geholt. Kurz, aber nicht ueberspringbar. */
  | 'laedt'
  /** Keine Sitzung: Anmeldemaske. */
  | 'abgemeldet'
  /** Sitzung steht, Profil unterwegs. */
  | 'profil_laedt'
  /** Sitzung und aktives Profil: die Anwendung. */
  | 'bereit'
  /** Angemeldet, aber ohne Profilzeile (F-02). */
  | 'kein_profil'
  /** Profil vorhanden, aber gesperrt (F-03). */
  | 'deaktiviert'
  /** Die Profilabfrage ist gescheitert. */
  | 'profil_fehler'

/**
 * Der Reihenfolge nach, wie sie im Normalfall durchlaufen wird. Die Liste ist
 * exportiert, damit der Test belegen kann, dass jede Phase erreichbar ist —
 * eine Ansicht, die keine Eingabe je erzeugt, faellt sonst erst im Betrieb auf.
 */
export const ALLE_AUTH_PHASEN = [
  'laedt',
  'abgemeldet',
  'profil_laedt',
  'bereit',
  'kein_profil',
  'deaktiviert',
  'profil_fehler',
] as const satisfies readonly AuthPhase[]

/**
 * 'unbekannt' ist NICHT dasselbe wie 'abgemeldet'. supabase-js holt die
 * gespeicherte Sitzung asynchron aus dem localStorage; wer beides
 * zusammenwirft, laesst bei jedem Seitenaufruf kurz die Anmeldemaske
 * aufblitzen, obwohl der Nutzer angemeldet ist.
 */
export type Sitzungsstand = 'unbekannt' | 'angemeldet' | 'abgemeldet'

/** Der Stand der Profilabfrage. */
export type ProfilStand =
  | { art: 'laedt' }
  | { art: 'geladen'; profil: NutzerProfil | null }
  | { art: 'fehler'; fehler: AppError }

export function leiteAuthPhaseAb(sitzung: Sitzungsstand, profil: ProfilStand): AuthPhase {
  // Stufe 1 entscheidet zuerst und allein. Dass der Profilstand hier gar nicht
  // angesehen wird, ist der Kern: Ein Profil aus der VORIGEN Sitzung darf beim
  // Abmelden nicht nachwirken, sonst saehe der naechste Nutzer bis zum
  // Neuladen Namen und Rolle seines Vorgaengers.
  if (sitzung === 'unbekannt') return 'laedt'
  if (sitzung === 'abgemeldet') return 'abgemeldet'

  // Stufe 2.
  if (profil.art === 'laedt') return 'profil_laedt'

  // Vor kein_profil: Bei einem Netzfehler waere "Sie haben kein Profil"
  // schlicht gelogen, und der Nutzer riefe wegen eines WLAN-Problems den
  // Admin an.
  if (profil.art === 'fehler') return 'profil_fehler'

  if (profil.profil === null) return 'kein_profil'

  // Die Sperre steht ueber der Rolle: Ein deaktivierter Admin ist gesperrt.
  if (!profil.profil.aktiv) return 'deaktiviert'

  return 'bereit'
}
