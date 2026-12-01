/**
 * Der Getraenkename am Bildschirm (Spez 3.57): derselbe Text wie
 * artikelName, aber die Groesse bricht nicht in sich um. „Carlsberg
 * alkoholfrei 0,5 l“ stand bei 360 px als „… 0,5“ / „l“ da.
 *
 * Warum ein <span> mit whitespace-nowrap und keine geschuetzten Leerzeichen:
 * Der Text bleibt Zeichen fuer Zeichen derselbe wie artikelName.
 * textContent und zugaengliche Namen (getByRole mit name) vergleichen nicht
 * normalisiert; U+00A0 haette den Text selbst veraendert. Zwischen
 * Bezeichnung und Groesse darf weiter umgebrochen werden. artikelName selbst
 * bleibt unveraendert, weil es Vergleich, Suche, CSV und die Mails von
 * mail-versand traegt (geteiltes Modul).
 *
 * Ein aeusseres <span> haelt beides zusammen: In einem Flex- oder
 * Grid-Elternteil (Karten-td unter 48rem, Knoepfe) wuerden Text und Groesse
 * sonst zwei Elemente, das Leerzeichen fiele weg und die Groesse floesse
 * nicht mehr hinter dem letzten Wort.
 *
 * Nur fuer sichtbaren Text ausserhalb von <option>; aria-label, Suche,
 * Saetze und Auswahllisten nehmen artikelName.
 */
export function Getraenkename({ bezeichnung, groesse }: { bezeichnung: string; groesse: string | null }) {
  if (groesse === null) return <span>{bezeichnung}</span>
  return (
    <span>
      {bezeichnung} <span className="whitespace-nowrap">{groesse}</span>
    </span>
  )
}
