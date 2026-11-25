// Die Positionsliste der Erfassungsmaske als reiner Reducer — Vorbild
// src/kasse/bonReducer.ts. Keine Vorpruefung der Fachregeln: leere Liste,
// unzulaessige Menge, doppelter oder unbekannter Artikel prueft die RPC und
// antwortet mit deutschem Satz. Was hier steht, ist ausschliesslich die Form
// der Liste.
//
// zeilenId ist ein Zaehler und kein crypto.randomUUID: Er wird nur als
// React-Schluessel gebraucht, die Datenbank sieht ihn nie, und am Telefon
// ueber http gibt es crypto.randomUUID gar nicht (siehe neueKennung()).
import type { PositionenAktion, PositionenZustand, ErfassungsPosition } from './typen'

function leereZeile(nr: number): ErfassungsPosition {
  return {
    zeilenId: `z${nr}`,
    artikelId: null,
    anzahlGebinde: null,
    preisJeGebindeCent: null,
    einheit: { art: 'kasten' },
  }
}

export const LEERE_POSITIONEN: PositionenZustand = {
  positionen: [leereZeile(1)],
  naechsteZeile: 2,
}

export function positionenReducer(
  zustand: PositionenZustand,
  aktion: PositionenAktion,
): PositionenZustand {
  switch (aktion.art) {
    case 'hinzufuegen':
      return {
        positionen: [...zustand.positionen, leereZeile(zustand.naechsteZeile)],
        naechsteZeile: zustand.naechsteZeile + 1,
      }

    case 'entfernen': {
      // Die letzte Zeile bleibt stehen: ein Formular ohne Eingabefeld ist eine
      // leere Flaeche, und die ist ein Fehler.
      if (zustand.positionen.length <= 1) return zustand
      return {
        ...zustand,
        positionen: zustand.positionen.filter((p) => p.zeilenId !== aktion.zeilenId),
      }
    }

    case 'artikelSetzen':
      return aendere(zustand, aktion.zeilenId, { artikelId: aktion.artikelId })

    case 'anzahlSetzen':
      return aendere(zustand, aktion.zeilenId, { anzahlGebinde: aktion.anzahl })

    case 'preisSetzen':
      return aendere(zustand, aktion.zeilenId, { preisJeGebindeCent: aktion.preisCent })

    case 'einheitSetzen':
      return aendere(zustand, aktion.zeilenId, { einheit: aktion.einheit })

    case 'leeren':
      // Mit FRISCHER Zeilenkennung: React haelt sonst den alten Feldzustand
      // an einem wiederverwendeten Schluessel fest.
      return {
        positionen: [leereZeile(zustand.naechsteZeile)],
        naechsteZeile: zustand.naechsteZeile + 1,
      }
  }
}

function aendere(
  zustand: PositionenZustand,
  zeilenId: string,
  teil: Partial<ErfassungsPosition>,
): PositionenZustand {
  return {
    ...zustand,
    positionen: zustand.positionen.map((p) =>
      p.zeilenId === zeilenId ? { ...p, ...teil } : p),
  }
}
