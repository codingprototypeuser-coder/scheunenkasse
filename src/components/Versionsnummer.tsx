import { APP_VERSION } from '../lib/version'

/**
 * Die Versionsnummer, klein und am Ende der Seite (Spezifikation 3.62): auf
 * der Anmeldung, damit sie auch ohne Zugang lesbar ist, und am Ende der
 * Hilfe. Sie ist eine Auskunft fuer Rueckfragen („welchen Stand hattest du
 * vor dir?"), kein Bedienelement, deshalb kein Link und keine Ueberschrift.
 */
export function Versionsnummer({ className = '' }: { className?: string }) {
  return <p className={`text-xs text-text-schwach ${className}`.trim()}>Version {APP_VERSION}</p>
}
