import { formatiereDatum } from '../lib/datetime'

/**
 * Der gemeinsame Kopf der drei Druckseiten (F-67): Titel, Zeitraum bzw.
 * Zeitpunkt, Erstellungsdatum und — wo jemand abzeichnet — die
 * Unterschriftszeile. `new Date()` hier ist der Moment des Ausdrucks; das
 * Datum rendert formatiereDatum in Berliner Zeit.
 */
export function Druckkopf({
  titel, untertitel, unterschrift = false,
}: {
  titel: string
  untertitel?: string
  unterschrift?: boolean
}) {
  return (
    <header className="block-zusammen flex flex-col gap-1 border-b border-rand pb-3">
      <h1 className="text-2xl font-semibold tracking-tight">{titel}</h1>
      {untertitel !== undefined && <p>{untertitel}</p>}
      <p className="text-sm text-text-schwach">Erstellt am {formatiereDatum(new Date())}</p>
      {unterschrift && (
        <p className="mt-6 border-t border-text pt-1 text-sm">Datum, Unterschrift</p>
      )}
    </header>
  )
}
