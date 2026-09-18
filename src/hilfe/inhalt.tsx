/* oxlint-disable react/only-export-components */
// Diese Datei exportiert GAR KEINE Komponente — sie haelt Text. Die Regel
// zielt auf Fast Refresh und greift hier trotzdem, weil `allowConstantExport`
// nur Konstanten aus Literalen durchlaesst und EINSTIEG/GLOSSAR JSX und ein
// Feld sind. Eine .ts-Datei koennte den Text nicht halten (JSX), und ihn in
// zwei Dateien zu zerlegen brachte den Zitaten nichts.

import type { ReactNode } from 'react'
import type { Punktkennung } from '../lib/navigation'

/**
 * Die Hilfetexte (F-71, Etappe 16).
 *
 * WARUM DIE PROSA IM CODE STEHT und nicht in einer Datei daneben: Sie zitiert
 * Bildschirmsaetze woertlich („Kassieren", „Trotzdem verlassen"), und ein
 * Zitat, das neben dem zitierten Satz im selben Baum liegt, wird beim
 * Umbenennen mitgelesen. Eine Markdown-Datei daneben wuerde es nicht.
 *
 * WAS HIER NICHT STEHT: Titel, Pfad und Rolle des Abschnitts. Die kommen aus
 * dem Menuepunkt (src/lib/navigation.ts). Dadurch ist der Rollenfilter der
 * Hilfe derselbe wie der der Navigation — per Konstruktion und nicht per
 * Sorgfalt. Ein Satz, der eine Rolle behauptet, koennte von der Navigation
 * wegdriften; eine abgeleitete Angabe kann es nicht.
 *
 * DIE HILFE BESCHREIBT NUR, WAS ES GIBT. Kein Offlinepuffer, kein Teilstorno,
 * kein Preislistenwechsel an der Kasse, keine Sonderliste zum Bearbeiten oder
 * Loeschen, kein Loeschen eines Kontos, kein CSV der Bewegungsdaten. Die
 * vollstaendige Liste steht im Plan dieser Etappe; was dort als "nicht
 * vorhanden" gefuehrt wird, wird hier nicht behauptet.
 */
export type Hilfekennung = Exclude<Punktkennung, 'hilfe'>

export interface Hilfeabschnitt {
  /** Wozu der Punkt da ist — ein bis zwei Saetze. */
  wozu: ReactNode
  /**
   * Zusatz zu „Wer darf", wo die Mindestrolle des Menuepunkts nicht die ganze
   * Wahrheit ist. Der Grundsatz kommt aus `punkt.ab`.
   */
  werZusatz?: ReactNode
  /** Die Handgriffe als <ol>, mit den Beschriftungen exakt in „…". */
  soGehtEs: ReactNode
  /** Was schiefgehen kann und welche Regel dahintersteht, als <ul>. */
  woraufAchten: ReactNode
}

/** Was die Anwendung ist, wie man hineinkommt und welche Rollen es gibt. */
export const EINSTIEG: ReactNode = <p>Noch nicht geschrieben.</p>

export const GLOSSAR: { begriff: string; erklaerung: ReactNode }[] = [
  { begriff: 'Gegenbon', erklaerung: <>Noch nicht geschrieben.</> },
]

/**
 * `satisfies` und nicht `:` — so behaelt jeder Abschnitt seinen genauen Typ,
 * und ein fehlender Menuepunkt bricht den Uebersetzer statt ein Loch auf die
 * Seite zu setzen.
 */
export const HILFE = {
  kasse: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  bestand: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  abschluss: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  artikel: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  kategorien: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  lieferanten: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  preislisten: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  einkauf: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  zaehlung: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  inventur: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  auswertungen: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  monatsabschluss: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  bons: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
  nutzer: {
    wozu: <p>Noch nicht geschrieben.</p>,
    soGehtEs: (
      <ol>
        <li>Noch nicht geschrieben.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Noch nicht geschrieben.</li>
      </ul>
    ),
  },
} satisfies Record<Hilfekennung, Hilfeabschnitt>
