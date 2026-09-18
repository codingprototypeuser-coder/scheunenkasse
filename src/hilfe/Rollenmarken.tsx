import type { Rolle } from '../lib/rollenliste'
import { ROLLEN, ROLLEN_TITEL } from '../lib/rollenliste'

/**
 * „Wer darf" wird ABGELEITET und nicht geschrieben (F-71).
 *
 * Record<Rolle, string> statt einer Kette aus if: Kommt eine vierte Rolle in
 * die Datenbank, fehlt diesem Objekt ein Schluessel, und der naechste Build
 * bricht — dieselbe Absicht wie bei RANG in src/auth/rollen.ts. Ein Satz, der
 * hier still weiterliefe, behauptete am Bildschirm eine falsche Berechtigung.
 *
 * Nicht exportiert: Ein exportiertes Objekt neben einer Komponente loest
 * react/only-export-components aus, und niemand ausser den Marken braucht
 * die Saetze.
 */
const WER_DARF: Record<Rolle, string> = {
  benutzer: 'Jede angemeldete Person',
  verwalter: 'Verwalter und Admin',
  admin: 'Nur Admin',
}

const GEFUELLT =
  'rounded-full border border-primaer bg-primaer px-2 py-0.5 text-sm font-medium text-primaer-text'
const UMRANDET = 'rounded-full border border-rand px-2 py-0.5 text-sm text-text-schwach'

/**
 * Die drei Rollen als Marken in der Kopfzeile einer Karte: zutreffende
 * gefuellt, uebrige umrandet (Spezifikation 2.4).
 *
 * WORT UND FORM, NIE FARBE ALLEIN (Hausregel, Bestand.tsx): Die gefuellte
 * Marke traegt Rand UND Flaeche in `primaer`, die umrandete nur den Rand in
 * `rand` — in der Sonne am Tresen unterscheidet die Form, nicht der Ton.
 *
 * FUER HILFSTECHNIK EIN SATZ, KEINE DREI WOERTER: Der Markenbehaelter ist
 * aria-hidden, davor steht sr-only der abgeleitete Satz — derselbe, der bis
 * Spezifikation 2.3 im Rumpf stand. Ein Screenreader liest „Wer darf: Nur
 * Admin." statt „Benutzer Verwalter Admin".
 *
 * OB EINE ROLLE ZUTRIFFT, entscheidet `darf` — das Praedikat aus src/auth/
 * (hatMindestensRolle), hereingereicht wie bei sichtbareNavigation, weil
 * src/hilfe/ die Ordnung der Rollen nicht selbst kennen darf (R19).
 *
 * `col-span-2 md:col-span-1` gehoert zum Grid der Kopfzeile in Hilfekarte.tsx.
 */
export function Rollenmarken({
  ab,
  darf,
}: {
  /** Mindestrolle des Menuepunkts; undefined heisst: jede angemeldete Person. */
  ab: Rolle | undefined
  darf: (rolle: Rolle, ab: Rolle) => boolean
}) {
  const satz = ab === undefined ? WER_DARF.benutzer : WER_DARF[ab]

  return (
    <>
      <span className="sr-only">{`Wer darf: ${satz}.`}</span>
      <span aria-hidden="true" className="col-span-2 flex flex-wrap gap-1 md:col-span-1">
        {ROLLEN.map((rolle) => (
          <span key={rolle} className={ab === undefined || darf(rolle, ab) ? GEFUELLT : UMRANDET}>
            {ROLLEN_TITEL[rolle]}
          </span>
        ))}
      </span>
    </>
  )
}
