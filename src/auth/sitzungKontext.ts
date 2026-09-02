import { createContext } from 'react'
import type { AppError } from '../lib/errors'
import type { NutzerProfil } from '../data/nutzerProfil'
import type { AuthPhase } from './authZustand'

/**
 * Der Kontext steht in einer eigenen Datei, damit SessionProvider.tsx
 * ausschliesslich eine Komponente exportiert (oxlint-Regel
 * react/only-export-components). Getrennt vom Hook, weil sonst jede Komponente
 * den Kontext direkt greifen koennte und die Pruefung in useSession umginge.
 */
export interface Sitzung {
  phase: AuthPhase
  /** Nur in der Phase 'bereit' gesetzt. */
  profil: NutzerProfil | null
  /** Die Adresse des angemeldeten Kontos — auch dann, wenn kein Profil da ist. */
  email: string | null
  /** Nur in der Phase 'profil_fehler' gesetzt. */
  profilFehler: AppError | null
  /** Wirft einen AppError mit deutschem Satz, wenn die Anmeldung scheitert. */
  anmelden(email: string, passwort: string): Promise<void>
  abmelden(): Promise<void>
  /** Erneuter Anlauf nach 'profil_fehler' und 'kein_profil'. */
  profilNeuLaden(): void
}

export const SitzungKontext = createContext<Sitzung | null>(null)
