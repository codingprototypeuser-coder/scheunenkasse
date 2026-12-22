import { APP_VERSION } from '../lib/version'

/**
 * Die Versionsnummer, klein und am Ende der Seite (Spezifikation 3.62): auf
 * der Anmeldung, damit sie auch ohne Zugang lesbar ist, und am Ende der
 * Hilfe. Sie ist eine Auskunft fuer Rueckfragen („welchen Stand hattest du
 * vor dir?"), keine Ueberschrift.
 *
 * `zu` macht sie zum Link (Spezifikation 3.64): In der Hilfe springt sie auf
 * die Karte „Was ist neu“. Auf der Anmeldeseite bleibt sie Text, weil die
 * Hilfe dort noch nicht erreichbar ist; den Weg kennt der Aufrufer, nicht
 * dieser Baustein (components/ importiert hilfe/ nicht).
 */
export function Versionsnummer({
  className = '',
  zu,
  onClick,
}: {
  className?: string
  zu?: string
  /** Zusaetzlich zum Link, etwa fuer einen Sprung innerhalb der Seite. */
  onClick?: () => void
}) {
  const text = `Version ${APP_VERSION}`
  return (
    <p className={`text-xs text-text-schwach ${className}`.trim()}>
      {zu === undefined ? (
        text
      ) : (
        <a href={zu} onClick={onClick} className="-my-3.5 inline-block py-3.5 underline underline-offset-2">
          {text}
        </a>
      )}
    </p>
  )
}
