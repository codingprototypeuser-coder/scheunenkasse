import type { ReactNode } from 'react'
import type { Menuepunkt, Rolle } from '../lib/navigation'
import { Hilfekarte } from './Hilfekarte'
import { Rollenmarken } from './Rollenmarken'
// Der Typ heisst wie diese Komponente. In getrennten Dateien ist das kein
// Problem, in dieser einen schon — daher der Aliasname.
import type { Hilfeabschnitt as Abschnittsinhalt } from './inhalt'

/** Was die Seite je Karte entscheidet: offen, verborgen, und wohin die Rueckmeldung geht. */
export interface Kartenzustand {
  offen: boolean
  verborgen: boolean
  onWechsel: (offen: boolean) => void
}

/**
 * Eine Karte der Hilfe zu einem Menuepunkt: Titel und Rolle aus dem
 * Menuepunkt, die Bloecke aus dem Inhalt.
 *
 * KURZFORM seit Spezifikation 3.75 (Inhaber 03.12.2026: „Das liest von den
 * Nutzern keiner.“): ein Satz Wozu, zwei bis vier Schritte, ein Beispiel im
 * Kasten, hoechstens vier Punkte „Gut zu wissen“. Wozu und Schritte tragen
 * keine Beschriftung mehr; der Satz und die Nummern sprechen fuer sich.
 *
 * „Wer darf" steht als Rollenmarken in der Kopfzeile; im Rumpf nur noch dort
 * als Block, wo ein `werZusatz` mehr sagt als die Mindestrolle (Abschluss,
 * Preislisten). Die Kennung des Punktes ist die id — und damit der
 * Sprunganker (/hilfe#artikel).
 *
 * `rueckweg` steht als Erstes im Rumpf (Spezifikation 3.43): Der Sprung legt
 * die Karte an die obere Kante, ein Rueckweg ueber der Seitenueberschrift ist
 * dann aus dem Bild. Im Rumpf und nicht in der Kopfzeile, weil ein Link in
 * <summary> beim Antippen die Karte zuklappen wuerde.
 */
export function Hilfeabschnitt({
  punkt,
  inhalt,
  darf,
  rueckweg,
  ...karte
}: {
  punkt: Menuepunkt
  inhalt: Abschnittsinhalt
  darf: (rolle: Rolle, ab: Rolle) => boolean
  /** Der Weg zurueck zur Seite, von der der Sprung kam — nur an deren Karte. */
  rueckweg?: ReactNode
} & Kartenzustand) {
  return (
    <Hilfekarte
      kennung={punkt.kennung}
      titel={punkt.text}
      kopf={<Rollenmarken ab={punkt.ab} darf={darf} />}
      {...karte}
    >
      {rueckweg}
      {inhalt.wozu}

      {inhalt.werZusatz === undefined ? null : (
        <p>
          <span className="font-medium">Wer darf:</span> {inhalt.werZusatz}
        </p>
      )}

      {inhalt.soGehtEs}

      {/* Spezifikation 3.75: das Beispiel als abgesetzter Kasten. Kein
          <Hinweis>: der rendert ein h2, und die Seite zaehlt jedes h2 als
          Karte. */}
      <div className="rounded-kachel border-l-4 border-primaer bg-flaeche-2 px-3 py-2">
        <h3 className="font-medium">Beispiel</h3>
        {inhalt.beispiel}
      </div>

      <h3 className="font-medium">Gut zu wissen</h3>
      {inhalt.gutZuWissen}
    </Hilfekarte>
  )
}
