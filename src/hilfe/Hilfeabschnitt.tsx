import type { Menuepunkt, Rolle } from '../lib/navigation'
// Der Typ heisst wie diese Komponente. In getrennten Dateien ist das kein
// Problem, in dieser einen schon — daher der Aliasname.
import type { Hilfeabschnitt as Abschnittsinhalt } from './inhalt'

/**
 * „Wer darf" wird ABGELEITET und nicht geschrieben (F-71).
 *
 * Record<Rolle, string> statt einer Kette aus if: Kommt eine vierte Rolle in
 * die Datenbank, fehlt diesem Objekt ein Schluessel, und der naechste Build
 * bricht — dieselbe Absicht wie bei RANG in src/auth/rollen.ts. Ein Satz, der
 * hier still weiterliefe, behauptete am Bildschirm eine falsche Berechtigung.
 */
const WER_DARF: Record<Rolle, string> = {
  benutzer: 'Jede angemeldete Person',
  verwalter: 'Verwalter und Admin',
  admin: 'Nur Admin',
}

/**
 * Ein Abschnitt der Hilfe: Titel und Rolle aus dem Menuepunkt, die vier
 * Bloecke aus dem Inhalt.
 *
 * Die Kennung des Punktes ist die id — und damit der Sprunganker, auf den die
 * Inhaltsliste zeigt (/hilfe#artikel).
 */
export function Hilfeabschnitt({
  punkt,
  inhalt,
}: {
  punkt: Menuepunkt
  inhalt: Abschnittsinhalt
}) {
  const titelId = `${punkt.kennung}-titel`

  return (
    <section id={punkt.kennung} aria-labelledby={titelId} className="flex flex-col gap-2">
      <h2 id={titelId} className="text-lg font-semibold">
        {punkt.text}
      </h2>

      <h3 className="font-medium">Wozu</h3>
      {inhalt.wozu}

      <h3 className="font-medium">Wer darf</h3>
      <p>
        {punkt.ab === undefined ? WER_DARF.benutzer : WER_DARF[punkt.ab]}.
        {inhalt.werZusatz === undefined ? null : <> {inhalt.werZusatz}</>}
      </p>

      <h3 className="font-medium">So geht es</h3>
      {inhalt.soGehtEs}

      <h3 className="font-medium">Worauf achten</h3>
      {inhalt.woraufAchten}
    </section>
  )
}
