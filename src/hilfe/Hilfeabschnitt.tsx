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
      <h3 className="font-medium">Wozu</h3>
      {inhalt.wozu}

      {inhalt.werZusatz === undefined ? null : (
        <>
          <h3 className="font-medium">Wer darf</h3>
          <p>{inhalt.werZusatz}</p>
        </>
      )}

      <h3 className="font-medium">So geht es</h3>
      {inhalt.soGehtEs}

      <h3 className="font-medium">Worauf achten</h3>
      {inhalt.woraufAchten}
    </Hilfekarte>
  )
}
