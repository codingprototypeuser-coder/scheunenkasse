import { useId } from 'react'
import type { ReactNode } from 'react'
import { centAlsDezimal } from '../lib/money'
import { GELD_SATZ, leseGeldfeld } from './geldwert'

/**
 * Ein Geldfeld: Text hinein, Cent hinaus.
 *
 * Beim Verlassen wird geparst und der geparste Wert mit `centAlsDezimal`
 * ZURUECKGESCHRIEBEN — nicht mit `formatCent`: Das Feld soll "3,50" zeigen
 * und nicht "3,50 €", sonst waere die eigene Ausgabe beim naechsten Speichern
 * wieder Eingabe. Das Zurueckschreiben ist keine Kosmetik, sondern die
 * Ruecknahme fuer den Grenzfall aus dem Kopfkommentar von money.ts: "3,456"
 * ergibt 345600, und nur weil danach "3456,00" im Feld steht, sieht die
 * Verwalterin es und korrigiert.
 *
 * Bei unlesbarer Eingabe bleibt der TEXT stehen — wer sich vertippt hat, soll
 * sehen, was er getippt hat, statt vor einem geleerten Feld zu sitzen.
 *
 * Seit Etappe 5 hat das Feld zwei Aufrufer — Artikelmaske und
 * Bezahlen-Dialog — und lebt deshalb hier; `disabled` sperrt es, waehrend ein
 * Buchungsversuch laeuft (Ruling R48/R86: Eingabefelder werden gesperrt,
 * Knoepfe nicht).
 *
 * Der Leser `leseGeldfeld`, der Typ `Geldwert` und `GELD_SATZ` wohnen nebenan
 * in geldwert.ts (Ruling R153/R155); diese Datei exportiert nur die
 * Komponente.
 */
export function Geldfeld({
  beschriftung,
  wert,
  fehler,
  onWert,
  onFehler,
  disabled,
  className = '',
  children,
}: {
  beschriftung: string
  wert: string
  fehler: string | null
  onWert: (wert: string) => void
  onFehler: (fehler: string | null) => void
  disabled?: boolean
  /**
   * Zusaetzliche Klassen fuer das Eingabefeld, ANGEHAENGT und nicht ersetzend —
   * dasselbe Muster wie in Knopf.tsx. Die Kasse hebt damit ihr Beruehrungsziel
   * auf `min-h-touch-kasse` (52 px); die Verwaltungsmasken uebergeben nichts
   * und bleiben bei den 44 px, die index.css fuer sie vorsieht.
   *
   * DASS DIE 52 GEWINNEN, entscheidet die Reihenfolge im ERZEUGTEN CSS und
   * nicht die im className-String: Tailwind sortiert `min-h` nach Wert, und
   * `.min-h-touch-kasse` steht dort hinter `.min-h-touch` bei gleicher
   * Spezifitaet (gemessen). Ein Test kann das nicht zusichern — jsdom rechnet
   * kein Layout.
   */
  className?: string
  children?: ReactNode
}) {
  /**
   * Ruling R33: Der Satz braucht eine Kennung, damit das Eingabefeld ueber
   * aria-describedby auf IHN zeigen kann. Bei zwei unlesbaren Geldfeldern
   * stehen sonst zwei wortgleiche Saetze da, und ein Screenreader sagt nicht,
   * zu welchem Feld welcher gehoert.
   */
  const fehlerId = useId()

  function verlassen() {
    const gelesen = leseGeldfeld(wert)
    if (!gelesen.ok) {
      onFehler(GELD_SATZ)
      return
    }
    onFehler(null)
    // Ein leeres Feld bleibt leer; centAlsDezimal(null) gibt ohnehin ''.
    onWert(centAlsDezimal(gelesen.cent))
  }

  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span>{beschriftung}</span>
        <input
          // Kein type="number": Das Feld nimmt deutsche Schreibweise mit
          // Komma entgegen, und ein Zahlenfeld verwirft sie je nach
          // Gebietsschema des Browsers stillschweigend.
          inputMode="decimal"
          disabled={disabled}
          className={`min-h-touch rounded-kachel border border-rand bg-flaeche px-3 ${className}`}
          // Ruling R33: Ohne diese beiden endet "Speichern" fuer eine
          // Verwalterin am Screenreader an einem still gesperrten Knopf, und
          // der Grund steht zwar am Bildschirm, wird aber nie vorgelesen.
          aria-invalid={fehler !== null}
          aria-describedby={fehler === null ? undefined : fehlerId}
          value={wert}
          onChange={(e) => {
            // Der Satz verschwindet beim Tippen, sonst bliebe die
            // Schaltflaeche gesperrt, obwohl die Eingabe schon stimmt.
            onFehler(null)
            onWert(e.target.value)
          }}
          onBlur={verlassen}
        />
      </label>
      {fehler !== null && (
        // role="alert" und KEIN Hinweis-Kasten: Der Satz gehoert unter sein
        // Feld, nicht in einen zweiten Rahmen daneben — ein Kasten je Feld
        // machte aus einem Tippfehler eine Stoerungsmeldung.
        <p id={fehlerId} role="alert" className="text-sm text-gefahr">
          {fehler}
        </p>
      )}
      {children}
    </div>
  )
}
