import { useId } from 'react'

/**
 * Ein Ganzzahlfeld als TEXTFELD mit Ziffern-Tastatur (Ruling R99).
 *
 * Kein type="number": Bei Zwischeneingaben wie "2." oder "1e" liefert ein
 * Zahlenfeld als value den leeren String, waehrend im Feld weiter der
 * getippte Text steht. Die Seite hielt das fuer ein leeres Feld (Ruecklage,
 * kein Satz), und beim Absenden sprach der Browser mit seiner eigenen Blase
 * statt mit dem Haussatz — ohne role="alert", ohne aria-describedby. Ein
 * Textfeld gibt zurueck, was getippt wurde; was daraus wird, entscheidet
 * `pruefe` der Seite: Artikel und Kategorien dulden ein leeres Feld
 * (Ruecklage, Ruling R31), die Zaehlmaske nicht (Ruling R88).
 *
 * Aufbau wie das Geldfeld in Artikel.tsx (Ruling R33): eigene Kennung je
 * Satz, role="alert" am <p>, aria-invalid und aria-describedby am Input,
 * solange der Satz steht. Der Satz verschwindet beim Tippen, sonst bliebe
 * "Speichern" gesperrt, obwohl die Eingabe schon stimmt. Beim Verlassen wird
 * NICHTS zurueckgeschrieben — "007" und "7" sind dieselbe Zahl, und eine
 * Ruecklage ins Feld zu schreiben hiesse, eine Eingabe zu erfinden.
 *
 * KEIN min und kein step am Feld: Eine Grenze am Feld spraeche mit der Blase
 * des Browsers, und `step` traegt an einem Textfeld ohnehin keine Bedeutung
 * mehr. WO DIE GRENZE STATTDESSEN LEBT, entscheidet jede Maske in ihrem
 * `pruefe`, und die Antworten sind verschieden: Die Artikelmaske zieht sie im
 * Leser (Ruling R122 — ab 1 fuer die Gebindegroesse, ab 0 fuer die
 * Bestaende, je mit einem Satz, der die Grenze nennt), die Kategorienmaske
 * zieht gar keine (Ruling R62: eine negative Sortierung ist zulaessig), und
 * die Zaehlmaske, die diese Komponente nicht benutzt, prueft am Zeichen
 * (Ruling R88). Die Bedingungen der Datenbank sind in allen drei Faellen das
 * Netz dahinter und nicht die erste Antwort.
 */
export function Ganzzahlfeld({
  beschriftung,
  wert,
  fehler,
  onWert,
  onFehler,
  pruefe,
  disabled,
}: {
  beschriftung: string
  wert: string
  fehler: string | null
  onWert: (wert: string) => void
  onFehler: (fehler: string | null) => void
  /** null heisst lesbar; sonst der Satz, der unter dem Feld steht. */
  pruefe: (text: string) => string | null
  disabled?: boolean
}) {
  const fehlerId = useId()

  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span>{beschriftung}</span>
        <input
          type="text"
          inputMode="numeric"
          // Ein Textfeld, das Zahlen aufnimmt, ist fuer einen Browser ein
          // Kandidat fuer Vorschlaege aus frueheren Formularen. Eine
          // Gebindegroesse von gestern in der Maske von heute waere ein
          // stiller Wert, den niemand getippt hat.
          autoComplete="off"
          disabled={disabled}
          className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
          aria-invalid={fehler !== null}
          aria-describedby={fehler === null ? undefined : fehlerId}
          value={wert}
          onChange={(e) => {
            onFehler(null)
            onWert(e.target.value)
          }}
          onBlur={() => onFehler(pruefe(wert))}
        />
      </label>
      {fehler !== null && (
        // role="alert" und KEIN Hinweis-Kasten: Der Satz gehoert unter sein
        // Feld — ein Kasten je Feld machte aus einem Tippfehler eine
        // Stoerungsmeldung.
        <p id={fehlerId} role="alert" className="text-sm text-gefahr">
          {fehler}
        </p>
      )}
    </div>
  )
}
