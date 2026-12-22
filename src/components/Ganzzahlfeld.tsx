import { useId } from 'react'
import type { ReactNode } from 'react'
import type { Eingabetastenhinweis } from './eingabetaste'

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
 * Aufbau wie das Geldfeld nebenan (Ruling R33): eigene Kennung je
 * Satz, role="alert" am <p>, aria-invalid und aria-describedby am Input,
 * solange der Satz steht. Der Satz verschwindet beim Tippen, sonst bliebe
 * "Speichern" gesperrt, obwohl die Eingabe schon stimmt. Beim Verlassen wird
 * NICHTS zurueckgeschrieben — "007" und "7" sind dieselbe Zahl, und eine
 * Ruecklage ins Feld zu schreiben hiesse, eine Eingabe zu erfinden.
 *
 * KEIN min und kein step am Feld: An einem type="text" traegt WEDER das eine
 * NOCH das andere eine Bedeutung — der Browser wertet beide nur an
 * type="number", range und den Datumsarten aus; hier stuenden sie als tote
 * Attribute da und haetten auch keine Blase auszuloesen. Und selbst an einem
 * Zahlenfeld gaebe es die nicht mehr: Beide Masken, die diese Komponente
 * benutzen, schicken ihr Formular mit `noValidate` ab (Ruling R33), damit
 * jeder Satz aus dem Haus kommt und keiner aus dem Browser.
 *
 * WO DIE GRENZE STATTDESSEN LEBT, entscheidet jede Maske in ihrem `pruefe`,
 * und die Antworten sind verschieden: Die Artikelmaske zieht sie im Leser
 * (Ruling R122 — ab 1 fuer die Gebindegroesse, ab 0 fuer die Bestaende, je
 * mit einem Satz, der die Grenze nennt), die Kategorienmaske zieht gar keine
 * (Ruling R62: eine negative Sortierung ist zulaessig), und die Zaehlmaske,
 * die diese Komponente nicht benutzt, prueft am Zeichen (Ruling R88).
 *
 * DAHINTER STEHT NICHT UEBERALL EIN NETZ. Die Artikelmaske hat eines
 * (artikel_gebinde_groesse_positiv und artikel_bestaende_nicht_negativ), die
 * Kategorienmaske nicht: `sortierung` ist ein blosses
 * `integer not null default 100` ohne jede check-Bedingung
 * (supabase/migrations/20260903010000_stammdaten.sql:34), die einzige Grenze
 * dort ist der Wertebereich von int4. Wer hier eine Grenze fuer die
 * Sortierung wollte, faende also nichts, was sie auffinge.
 */
export function Ganzzahlfeld({
  beschriftung,
  beschriftungVerborgen = false,
  wert,
  fehler,
  onWert,
  onFehler,
  pruefe,
  disabled,
  className = '',
  erklaerung,
  enterKeyHint,
}: {
  beschriftung: string
  /**
   * true: Die Beschriftung steht nur im Baum der Barrierefreiheit, nicht am
   * Bildschirm. Fuer Felder, deren Bedeutung aus ihrer Umgebung hervorgeht —
   * das Mengenfeld einer Bonzeile steht zwischen „−“ und „+“ und braucht
   * kein Wort darueber. Am Handy sind das 26 px je Zeile, und die fehlen dem
   * Artikelnamen, der sonst aus dem gedeckelten Bon-Bereich scrollt.
   *
   * NICHT WEGLASSEN, nur verbergen: Ohne Namen ist ein Feld im Baum der
   * Barrierefreiheit eine namenlose Eingabe, und bei zwanzig Bonzeilen waeren
   * es zwanzig davon.
   */
  beschriftungVerborgen?: boolean
  wert: string
  fehler: string | null
  onWert: (wert: string) => void
  onFehler: (fehler: string | null) => void
  /** null heisst lesbar; sonst der Satz, der unter dem Feld steht. */
  pruefe: (text: string) => string | null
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
  /**
   * Eine Zeile Klartext unter dem Feld, die sagt, was die Zahl bedeutet. Der
   * Input verweist per aria-describedby darauf, nach dem Fehlersatz, falls einer
   * steht. Ohne das Prop aendert sich nichts.
   */
  erklaerung?: ReactNode
  /**
   * Was die Eingabetaste der Bildschirmtastatur anzeigt (Spez 3.50). Geht
   * unveraendert an das <input>; weggelassen fehlt das Attribut, und das DOM
   * bleibt, wie es war (die Kasse uebergibt nichts). Den Sprung selbst macht
   * nicht das Feld, sondern `weiterMitEingabetaste` am Container.
   */
  enterKeyHint?: Eingabetastenhinweis
}) {
  const fehlerId = useId()
  const erklaerungId = useId()
  const hatErklaerung = erklaerung !== undefined && erklaerung !== null && erklaerung !== false
  const beschriebenVon =
    [fehler === null ? null : fehlerId, hatErklaerung ? erklaerungId : null]
      .filter((id) => id !== null)
      .join(' ') || undefined

  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span className={beschriftungVerborgen ? 'sr-only' : undefined}>{beschriftung}</span>
        <input
          type="text"
          inputMode="numeric"
          enterKeyHint={enterKeyHint}
          // Ein Textfeld, das Zahlen aufnimmt, ist fuer einen Browser ein
          // Kandidat fuer Vorschlaege aus frueheren Formularen. Eine
          // Gebindegroesse von gestern in der Maske von heute waere ein
          // stiller Wert, den niemand getippt hat.
          autoComplete="off"
          disabled={disabled}
          className={`min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3 ${className}`}
          aria-invalid={fehler !== null}
          aria-describedby={beschriebenVon}
          value={wert}
          onChange={(e) => {
            onFehler(null)
            onWert(e.target.value)
          }}
          onBlur={() => onFehler(pruefe(wert))}
        />
      </label>
      {hatErklaerung && (
        <p id={erklaerungId} className="text-sm text-text-schwach">
          {erklaerung}
        </p>
      )}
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
