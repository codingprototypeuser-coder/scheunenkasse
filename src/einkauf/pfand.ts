// Das Pfand, das eine Zeile in „Einkauf erfassen“ nach dem Getraenk tragen
// muesste (Spez 3.79). Eine reine Rechnung; welche Zahl im Feld steht und
// woher sie kommt, entscheidet die Seite (siehe PfandHerkunft in zeilentext.ts).
import { sichtbareEinheit } from './einheit'
import type { Einheit } from './typen'

/**
 * Das Pfand am Getraenk (artikel.pfand_flasche_cent, artikel.pfand_kasten_cent).
 * Strukturell und nicht als Artikel aus src/data/artikel.ts: src/einkauf/
 * importiert data/ nicht. `null` heisst „nicht eingetragen“, 0 „kein Pfand“;
 * die Datenbank haelt beide zusammen gesetzt oder zusammen NULL.
 */
export interface PfandAmGetraenk {
  pfandFlascheCent: number | null
  pfandKastenCent: number | null
}

/**
 * Das erwartete Pfand einer Zeile in Cent, IMMER in Flaschen gerechnet:
 *
 *   Kaesten oder Kartons: Anzahl x (Flaschen je Kasten x Flaschenpfand + Kastenpfand)
 *   Flaschen:             Anzahl x Flaschenpfand
 *   Packung mit N:        Anzahl x N x Flaschenpfand (eine Packung hat kein Kastenpfand)
 *
 * Gerechnet wird mit der SICHTBAREN Einheit, deshalb nimmt die Funktion die
 * gespeicherte Einheit samt Kastengroesse und fragt sichtbareEinheit selbst:
 * Die Vorgabe 'kasten' bei Kastengroesse 1 zeigt die Maske als „Flaschen“, und
 * ein eingeschenktes Getraenk (Spez 3.78) hat immer Kastengroesse 1. Beide
 * bekaemen sonst je Flasche ein Kastenpfand. Die Glaeser je Flasche kommen
 * hier nie vor: Pfand gibt es auf die Flasche, nicht auf das Glas.
 *
 * `null`, wenn sich nichts sagen laesst: kein Pfand am Getraenk eingetragen,
 * keine lesbare Anzahl, eine Packung ohne Groesse. Ebenso bei einer Anzahl
 * oder Packungsgroesse unter 1: Die Maske laesst sie durch (SK042 meldet sie
 * beim Speichern), und ein Pfand fuer 0 oder -3 Kaesten waere nur ein zweiter
 * falscher Wert im Auftrag. Zusammengefasste oder gemischte Zeilen rechnet
 * die Funktion nicht; das bleibt beim Aufrufer.
 */
export function erwartetesPfandCent(
  einheit: Einheit,
  kastengroesse: number,
  anzahl: number | null,
  getraenk: PfandAmGetraenk,
): number | null {
  const { pfandFlascheCent: flasche, pfandKastenCent: kasten } = getraenk
  if (flasche === null || kasten === null) return null
  if (anzahl === null || anzahl < 1) return null
  switch (sichtbareEinheit(einheit, kastengroesse)) {
    case 'kasten':
      return anzahl * (kastengroesse * flasche + kasten)
    case 'flasche':
      return anzahl * flasche
    case 'packung': {
      const groesse = einheit.art === 'packung' ? einheit.groesse : null
      if (groesse === null || groesse < 1) return null
      return anzahl * groesse * flasche
    }
  }
}
