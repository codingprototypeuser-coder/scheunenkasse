import { Knopf } from '../components/Knopf'
import { Pfeilsymbol } from '../components/Pfeilsymbol'
import { Zeilenaktionen } from '../components/Zeilenaktionen'
import { formatiereZeitpunkt } from '../lib/datetime'
import { ROLLEN, ROLLEN_TITEL } from './typen'
import type { NutzerZeile as Zeile, Rolle } from './typen'

/**
 * Eine Zeile der Nutzerliste (F-03, Etappe 13).
 *
 * Vier Handlungen: Rolle (select; Anheben speichert sofort, Herabstufen
 * fragt auf der Seite erst nach, Spezifikation 3.7), Status (Knopf mit
 * WECHSELNDEM Namen und ohne aria-pressed — Regel Umschaltknoepfe, Praezedenz
 * Bestand.tsx), Kontaktdaten und Passwort-Ruecksetzung (beide oeffnen einen
 * Dialog der Seite).
 *
 * Die eigene Zeile und Zeilen ohne Anmeldekonto tragen KEINE Handlungen.
 * Das ist Bequemlichkeit; die Grenze ziehen SK107 und SK109 in der
 * Datenbank (R2, R6).
 *
 * Jede Handlung nennt den Namen im zugaenglichen Namen, weil sonst jede
 * Zeile denselben Knopf "Deaktivieren" haette.
 */
export function NutzerZeile({
  zeile,
  gesperrt,
  onRolle,
  onDeaktivieren,
  onAktivieren,
  onBearbeiten,
  onZuruecksetzen,
}: {
  zeile: Zeile
  /** Laeuft gerade ein Aufruf — fuer irgendeine Zeile? Dann sind die Handlungen aller Zeilen gesperrt, sichtbar, statt still zu schlucken. */
  gesperrt: boolean
  onRolle: (rolle: Rolle) => void
  onDeaktivieren: () => void
  onAktivieren: () => void
  onBearbeiten: () => void
  onZuruecksetzen: () => void
}) {
  const ohneHandlung = zeile.istIch || !zeile.kontoVorhanden
  const gedaempft = !zeile.kontoVorhanden ? 'text-text-schwach' : ''

  return (
    <tr role="row" aria-label={zeile.anzeigename} className={`border-b border-rand ${gedaempft}`}>
      <td role="cell" data-label="Anzeigename" className="py-2">{zeile.anzeigename}</td>
      {/* Ein Gedankenstrich statt einer leeren Zelle: leer laesst offen, ob
          nichts hinterlegt ist oder etwas fehlt. */}
      <td role="cell" data-label="Anmeldename" className="py-2">
        {zeile.kontoVorhanden ? (zeile.anmeldename ?? '—') : 'kein Anmeldekonto'}
      </td>
      <td role="cell" data-label="E-Mail" className="py-2">{zeile.email ?? '—'}</td>
      <td role="cell" data-label="Rolle" className="py-2">
        {ohneHandlung ? (
          ROLLEN_TITEL[zeile.rolle]
        ) : (
          // `appearance-none` + eigenes Pfeilsymbol: iOS Safari haelt sich
          // bei select sonst an eine eigene, kleinere Hoehe als
          // `min-h-touch` (gemessen an Einkauf.tsx, 19.09.2026). Der Wrapper
          // ist `inline-block` und nicht `w-full`: Die Zelle ist keine
          // Flex-Spalte, die den Wert stretcht, das Feld soll seine
          // inhaltsbestimmte Breite behalten.
          <div className="relative inline-block">
            <select
              aria-label={`Rolle von ${zeile.anzeigename}`}
              className="min-h-touch appearance-none rounded-kachel border border-rand bg-flaeche px-2 pr-8"
              value={zeile.rolle}
              disabled={gesperrt}
              onChange={(e) => onRolle(e.target.value as Rolle)}
            >
              {ROLLEN.map((rolle) => (
                <option key={rolle} value={rolle}>
                  {ROLLEN_TITEL[rolle]}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-text-schwach">
              <Pfeilsymbol offen={false} />
            </span>
          </div>
        )}
      </td>
      <td role="cell" data-label="Status" className="py-2">{zeile.aktiv ? 'Aktiv' : 'Deaktiviert'}</td>
      <td role="cell" data-label="Letzte Anmeldung" className="py-2">
        {zeile.letzteAnmeldung === null ? 'nie' : formatiereZeitpunkt(zeile.letzteAnmeldung)}
      </td>
      <td role="cell" data-label="Aktionen" className="py-2">
        {zeile.istIch && <span className="text-text-schwach">Das eigene Konto ändert ein anderer Admin.</span>}
        {!ohneHandlung && (
          // Gleich breite Knoepfe, unter 48rem untereinander (Spezifikation 3.7).
          <Zeilenaktionen>
            {zeile.aktiv ? (
              <Knopf
                symbol="deaktivieren"
                aria-label={`${zeile.anzeigename} deaktivieren`}
                disabled={gesperrt}
                onClick={onDeaktivieren}
              >
                Deaktivieren
              </Knopf>
            ) : (
              <Knopf
                symbol="aktivieren"
                aria-label={`${zeile.anzeigename} aktivieren`}
                disabled={gesperrt}
                onClick={onAktivieren}
              >
                Aktivieren
              </Knopf>
            )}
            <Knopf
              symbol="bearbeiten"
              aria-label={`${zeile.anzeigename} bearbeiten`}
              disabled={gesperrt}
              onClick={onBearbeiten}
            >
              Bearbeiten
            </Knopf>
            {/* Nur bei aktiven Konten: Fuer ein deaktiviertes weist SK114 ab,
                und ein Knopf, der verlaesslich in einen Fehler laeuft, ist
                keiner. Wer wieder hereinsoll, wird erst aktiviert. */}
            {zeile.aktiv && (
              <Knopf
                symbol="passwort"
                aria-label={`Passwort von ${zeile.anzeigename} zurücksetzen`}
                disabled={gesperrt}
                onClick={onZuruecksetzen}
              >
                Passwort zurücksetzen
              </Knopf>
            )}
          </Zeilenaktionen>
        )}
      </td>
    </tr>
  )
}
