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
 */
export function Hilfeabschnitt({
  punkt,
  inhalt,
  darf,
  ...karte
}: {
  punkt: Menuepunkt
  inhalt: Abschnittsinhalt
  darf: (rolle: Rolle, ab: Rolle) => boolean
} & Kartenzustand) {
  return (
    <Hilfekarte
      kennung={punkt.kennung}
      titel={punkt.text}
      kopf={<Rollenmarken ab={punkt.ab} darf={darf} />}
      {...karte}
    >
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
