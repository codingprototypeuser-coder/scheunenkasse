/**
 * Der Monatsbericht: Domaenenform, Lesen aus dem gespeicherten jsonb
 * (bericht_daten) und die Saetze, die Bildschirm, Druck, CSV und Mail
 * gemeinsam sagen.
 *
 * Liegt in lib/, weil die Funktion `mail-versand` (Spez 3.23) den Bericht als
 * PDF setzt und dafuer dieselbe Abbildung und dieselben Saetze braucht wie die
 * Seiten. src/auswertung/typen.ts, src/auswertung/hinweise.ts und
 * src/data/auswertung.ts reichen weiter beziehungsweise benutzen sie.
 *
 * GETEILTES MODUL: importiert nur andere geteilte Module, immer mit `.ts`.
 */

import { istTestOderUebung } from './anlass.ts'
import type { Anlassart } from './anlass.ts'

/** Eine Zeile je Artikel UND Preisliste — F-60. */
export interface AuswertungArtikelZeile {
  artikelId: string
  artikelBezeichnung: string
  artikelGroesse: string | null
  preislisteId: string
  preislisteBezeichnung: string
  /** true, wenn die Preisliste dieser Zeile die Standardliste ist (unveraenderter Wert aus preisliste.ist_standard, fuer die Kopfzeilen-Bildung). */
  preislisteIstStandard: boolean
  menge: number
  umsatzCent: number
  /** null heisst: kein einziger Einstandspreis der Gruppe war bekannt. */
  rohertragCent: number | null
  rohertragUnvollstaendig: boolean
}

/** Dieselben Zahlen, ueber alle Preislisten eines Artikels verdichtet — F-61/F-62. */
export interface AuswertungArtikelGesamt {
  artikelId: string
  artikelBezeichnung: string
  artikelGroesse: string | null
  menge: number
  umsatzCent: number
  rohertragCent: number | null
  rohertragUnvollstaendig: boolean
}


export interface MonatsberichtWareneingangZeile {
  wareneingangId: string
  lieferantBezeichnung: string
  lieferdatum: string
  summeCent: number
}

export interface MonatsberichtKassenabschlussZeile {
  kassenabschlussId: string
  /**
   * timestamptz-Zeichenketten, deren OFFSET von der Sitzungszone des
   * Schreibers abhaengt (z.B. "+00:00" aus einer UTC-Sitzung) — nie als Text
   * schneiden oder vergleichen, immer ueber formatiereZeitpunkt (parst den
   * Zeitpunkt, nicht den Text).
   */
  zeitraumVon: string
  zeitraumBis: string
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  korrigiert: boolean
  gegengezeichnet: boolean
  /**
   * Wozu die Abrechnung gehoerte (Ergaenzung 3.10). ERST AB schema_version 3;
   * ein gespeicherter Bericht der Fassung 1 oder 2 kennt ihn nicht und liefert
   * null, nie einen erfundenen Wert. Die Summen zaehlen jeden Anlass mit.
   */
  anlassArt: Anlassart | null
  anlassNotiz: string | null
}

export interface MonatsberichtBestandsZeile {
  artikelId: string
  artikelBezeichnung: string
  mengeVeraendert: number
}

/**
 * Eine Tresoruebergabe waehrend des Monats (F-57) — Geld, das den Kasten
 * verlassen hat, ohne dass ein Kassenabschluss dazwischenlag.
 *
 * Sie traegt BEIDE Zeitpunkte, weil sie auseinanderfallen duerfen: Gezaehlt wird
 * sie zu dem Monat, in dem sie GESCHAH (uebergebenAm), eingetragen kann sie
 * spaeter worden sein.
 */
export interface MonatsberichtZwischenuebergabe {
  bargeldBewegungId: string
  uebergebenAm: string
  gebuchtAm: string
  betragCent: number
  person: string
  kommentar: string | null
  nachtraeglich: boolean
}

/**
 * Eine Pauschale fuer eine Feier (Spez 3.52), ab Fassung 4. Sie zaehlt im
 * Monat ihrer Buchung (gebuchtAm); feierAm ist nur eine Angabe und darf in
 * einem anderen Monat liegen, auch in der Zukunft.
 */
export interface MonatsberichtPauschale {
  bargeldBewegungId: string
  gebuchtAm: string
  feierAm: string
  betragCent: number
  person: string
  kommentar: string | null
}

/** Spiegelbild des jsonb-Schemas aus dem Entwurf, Teil 1. */
export interface MonatsberichtDaten {
  schemaVersion: number
  monat: string
  /**
   * timestamptz-Zeichenketten, deren OFFSET von der Sitzungszone des
   * Schreibers abhaengt — siehe Kommentar an
   * MonatsberichtKassenabschlussZeile.zeitraumVon. Nie schneiden, nie als
   * Text vergleichen.
   */
  zeitraumVon: string
  zeitraumBis: string
  umsatzGesamtCent: number
  rohertragGesamtCent: number | null
  rohertragGesamtUnvollstaendig: boolean
  umsatzArtikel: AuswertungArtikelZeile[]
  ranglisteArtikel: AuswertungArtikelGesamt[]
  wareneingaenge: MonatsberichtWareneingangZeile[]
  kassenabschluesse: MonatsberichtKassenabschlussZeile[]
  /**
   * Alles, was in diesem Monat in den Tresor ging: die Summe der beiden
   * Teile darunter. Der Schluessel behaelt seinen Namen und seine Bedeutung
   * ueber den Schemawechsel hinweg (F-64).
   */
  uebergabeSummeCent: number
  /**
   * Der Anteil, der beim Zaehlen aus dem Kasten ging — die Zahl, die F-64 bis
   * Fassung 1 allein kannte.
   *
   * DIE BEIDEN TEILE SIND DISJUNKT, und das ist beweisbar: Der Abschlussanteil
   * ist `istCent − wechselgeldRestCent`, und eine Zwischenuebergabe hat den
   * Kasten vor dem Zaehlen verlassen, steckt also nicht in `istCent`.
   *
   * Fuer einen Bericht der Fassung 1 steht hier die volle Summe: Zu seiner Zeit
   * gab es keine Zwischenuebergabe.
   */
  uebergabeAbschlussCent: number
  /** Der Anteil, der zwischendurch in den Tresor ging. Fassung 1: null. */
  uebergabeZwischenCent: number
  /** Leer bei einem Bericht der Fassung 1. */
  zwischenuebergaben: MonatsberichtZwischenuebergabe[]
  /**
   * Die Summe der Pauschalen des Monats (Spez 3.52). NULL BIS FASSUNG 3, nie
   * 0: Damals gab es keine Pauschale, und ein Bericht zeigt nie, was er beim
   * Erzeugen nicht kannte. Wer sie zeigt, laesst die Zeile bei null weg. Sie
   * steckt weder im Umsatz noch in den Tresorsummen.
   */
  pauschaleSummeCent: number | null
  /** Aufsteigend nach gebuchtAm. Leer bis Fassung 3. */
  pauschalen: MonatsberichtPauschale[]
  bestandsveraenderung: MonatsberichtBestandsZeile[]
  hinweise: string[]
}

export interface ArtikelJePreislisteRoh {
  artikel_id: string
  artikel_bezeichnung: string
  artikel_groesse: string | null
  preisliste_id: string
  preisliste_bezeichnung: string
  preisliste_ist_standard: boolean
  menge: number
  umsatz_cent: number
  rohertrag_cent: number | null
  rohertrag_unvollstaendig: boolean
}

export interface ArtikelJeArtikelRoh {
  artikel_id: string
  artikel_bezeichnung: string
  artikel_groesse: string | null
  menge: number
  umsatz_cent: number
  rohertrag_cent: number | null
  rohertrag_unvollstaendig: boolean
}

export function jePreislisteAusRoh(z: ArtikelJePreislisteRoh): AuswertungArtikelZeile {
  return {
    artikelId: z.artikel_id, artikelBezeichnung: z.artikel_bezeichnung, artikelGroesse: z.artikel_groesse,
    preislisteId: z.preisliste_id, preislisteBezeichnung: z.preisliste_bezeichnung,
    preislisteIstStandard: z.preisliste_ist_standard,
    menge: z.menge, umsatzCent: z.umsatz_cent, rohertragCent: z.rohertrag_cent,
    rohertragUnvollstaendig: z.rohertrag_unvollstaendig,
  }
}

export function jeArtikelAusRoh(z: ArtikelJeArtikelRoh): AuswertungArtikelGesamt {
  return {
    artikelId: z.artikel_id, artikelBezeichnung: z.artikel_bezeichnung, artikelGroesse: z.artikel_groesse,
    menge: z.menge, umsatzCent: z.umsatz_cent, rohertragCent: z.rohertrag_cent,
    rohertragUnvollstaendig: z.rohertrag_unvollstaendig,
  }
}

export interface BerichtDatenRoh {
  schema_version: number
  monat: string
  zeitraum_von: string
  zeitraum_bis: string
  umsatz_gesamt_cent: number
  rohertrag_gesamt_cent: number | null
  rohertrag_gesamt_unvollstaendig: boolean
  umsatz_artikel: ArtikelJePreislisteRoh[]
  rangliste_artikel: ArtikelJeArtikelRoh[]
  wareneingaenge: { wareneingang_id: string; lieferant_bezeichnung: string; lieferdatum: string; summe_cent: number }[]
  kassenabschluesse: {
    kassenabschluss_id: string
    zeitraum_von: string
    zeitraum_bis: string
    soll_cent: number
    ist_cent: number
    differenz_cent: number
    uebergabe_cent: number
    korrigiert: boolean
    gegengezeichnet: boolean
    /** ERST AB schema_version 3 (Ergaenzung 3.10). */
    anlass_art?: string
    anlass_notiz?: string | null
  }[]
  uebergabe_summe_cent: number
  /**
   * ERST AB schema_version 2 (F-57). Eine gespeicherte Fassung 1 kennt diese
   * Schluessel nicht, und der Monatsbericht ist unveraenderlich: Sie bleibt
   * bitgleich, wie sie ist, und muss weiter rendern.
   */
  uebergabe_abschluss_cent?: number
  uebergabe_zwischen_cent?: number
  zwischenuebergaben?: {
    bargeld_bewegung_id: string
    uebergeben_am: string
    gebucht_am: string
    betrag_cent: number
    person: string
    kommentar: string | null
    nachtraeglich: boolean
  }[]
  /** ERST AB schema_version 4 (Spez 3.52). */
  pauschale_summe_cent?: number
  pauschalen?: {
    bargeld_bewegung_id: string
    gebucht_am: string
    feier_am: string
    betrag_cent: number
    person: string
    kommentar: string | null
  }[]
  bestandsveraenderung: { artikel_id: string; artikel_bezeichnung: string; menge_veraendert: number }[]
  hinweise: string[]
}

const ANLASSARTEN: readonly Anlassart[] = ['betrieb', 'probelauf', 'schulung', 'unbekannt']

/**
 * DIE ZWEITE VERSIONSWEICHE (Ergaenzung 3.10). Erst Fassung 3 traegt den
 * Anlass je Abrechnung. Fassung 1 und 2 bleiben ohne, auch wenn ein Schluessel
 * dabeistuende: Ihr Anlass wurde nie festgehalten, und ein Bericht zeigt nie
 * ein Merkmal, das er beim Erzeugen nicht kannte.
 *
 * Ein unbekannter Wert in Fassung 3 kann es nach der Pruefbedingung
 * kassenabschluss_anlass_art_bekannt nicht geben. Kommt er doch, wird er nicht
 * durchgereicht (anlassMitNotiz zeigte sonst „undefined“), sondern als
 * fehlend gelesen, und die Konsole sagt es.
 */
function anlassAusRoh(
  schemaVersion: number,
  art: string | undefined,
  notiz: string | null | undefined,
): { anlassArt: Anlassart | null; anlassNotiz: string | null } {
  if (schemaVersion < 3 || art === undefined) return { anlassArt: null, anlassNotiz: null }
  const bekannt = ANLASSARTEN.find((a) => a === art)
  if (bekannt === undefined) {
    console.warn(`Unbekannter Wert für „Wofür?“ im Monatsbericht: ${art}. Er wird als fehlend gelesen.`)
    return { anlassArt: null, anlassNotiz: null }
  }
  return { anlassArt: bekannt, anlassNotiz: notiz ?? null }
}

/**
 * DIE VERSIONSWEICHE (F-57). Bis Fassung 1 kannte der Bericht genau eine
 * Uebergabesumme, und die stammte ausschliesslich aus den Kassenabschluessen.
 * Fassung 2 zerlegt sie in zwei Teile.
 *
 * FUER EINE ALTE FASSUNG IST uebergabeAbschlussCent = uebergabeSummeCent, und
 * das ist keine Notloesung, sondern die Wahrheit ueber jene Zahl: Zu ihrer
 * Zeit gab es keine Zwischenuebergabe, also bestand die Summe restlos aus dem
 * Abschlussanteil. Die Liste bleibt leer und der Zwischenanteil null.
 *
 * ALTE BERICHTE WERDEN DABEI NICHT RUECKWIRKEND RICHTIG. War eine fruehere
 * Entnahme in Wahrheit eine Uebergabe, bleibt sie es nur im Kommentartext —
 * nicht heilbar und nicht erkennbar. Wer Monate vergleicht, muss das wissen.
 */
export function berichtDatenAusRoh(roh: BerichtDatenRoh): MonatsberichtDaten {
  const alt = roh.schema_version < 2
  // DIE DRITTE VERSIONSWEICHE (Spez 3.52). Erst Fassung 4 kennt die Pauschale.
  // Fassung 1 bis 3 bleiben ohne, auch wenn ein Schluessel dabeistuende: Zu
  // ihrer Zeit gab es keine Pauschale, und eine „0,00 €“ behauptete, man habe
  // nachgesehen. Deshalb null statt 0, und jede Anzeige laesst die Zeile weg.
  const mitPauschale = roh.schema_version >= 4

  return {
    schemaVersion: roh.schema_version,
    monat: roh.monat,
    zeitraumVon: roh.zeitraum_von,
    zeitraumBis: roh.zeitraum_bis,
    umsatzGesamtCent: roh.umsatz_gesamt_cent,
    rohertragGesamtCent: roh.rohertrag_gesamt_cent,
    rohertragGesamtUnvollstaendig: roh.rohertrag_gesamt_unvollstaendig,
    umsatzArtikel: roh.umsatz_artikel.map(jePreislisteAusRoh),
    ranglisteArtikel: roh.rangliste_artikel.map(jeArtikelAusRoh),
    wareneingaenge: roh.wareneingaenge.map((w) => ({
      wareneingangId: w.wareneingang_id,
      lieferantBezeichnung: w.lieferant_bezeichnung,
      lieferdatum: w.lieferdatum,
      summeCent: w.summe_cent,
    })),
    kassenabschluesse: roh.kassenabschluesse.map((k) => ({
      kassenabschlussId: k.kassenabschluss_id,
      zeitraumVon: k.zeitraum_von,
      zeitraumBis: k.zeitraum_bis,
      sollCent: k.soll_cent,
      istCent: k.ist_cent,
      differenzCent: k.differenz_cent,
      uebergabeCent: k.uebergabe_cent,
      korrigiert: k.korrigiert,
      gegengezeichnet: k.gegengezeichnet,
      ...anlassAusRoh(roh.schema_version, k.anlass_art, k.anlass_notiz),
    })),
    uebergabeSummeCent: roh.uebergabe_summe_cent,
    uebergabeAbschlussCent: alt
      ? roh.uebergabe_summe_cent
      : (roh.uebergabe_abschluss_cent ?? 0),
    uebergabeZwischenCent: alt ? 0 : (roh.uebergabe_zwischen_cent ?? 0),
    zwischenuebergaben: alt
      ? []
      : (roh.zwischenuebergaben ?? []).map((u) => ({
          bargeldBewegungId: u.bargeld_bewegung_id,
          uebergebenAm: u.uebergeben_am,
          gebuchtAm: u.gebucht_am,
          betragCent: u.betrag_cent,
          person: u.person,
          kommentar: u.kommentar,
          nachtraeglich: u.nachtraeglich,
        })),
    pauschaleSummeCent: mitPauschale ? (roh.pauschale_summe_cent ?? 0) : null,
    pauschalen: mitPauschale
      ? (roh.pauschalen ?? []).map((p) => ({
          bargeldBewegungId: p.bargeld_bewegung_id,
          gebuchtAm: p.gebucht_am,
          feierAm: p.feier_am,
          betragCent: p.betrag_cent,
          person: p.person,
          kommentar: p.kommentar,
        }))
      : [],
    bestandsveraenderung: roh.bestandsveraenderung.map((b) => ({
      artikelId: b.artikel_id,
      artikelBezeichnung: b.artikel_bezeichnung,
      mengeVeraendert: b.menge_veraendert,
    })),
    hinweise: roh.hinweise,
  }
}

/**
 * Der Satz ueber Tests und Uebungen im Monatsbericht (Ergaenzung 3.10).
 *
 * WARUM HIER UND NICHT IN bericht_daten.hinweise: Er folgt restlos aus den
 * gespeicherten Eintraegen (anlass_art je Abrechnung), rendert also weiter
 * ausschliesslich aus bericht_daten (F-67). Ein zweiter, gespeicherter Satz
 * waere eine zweite Quelle derselben Aussage, und die Migration bliebe auf das
 * Noetige beschraenkt: zwei Schluessel, kein Rechenweg.
 *
 * WARUM UEBERHAUPT: Die Summen oben zaehlen Tests und Uebungen mit. Ohne den
 * Satz sieht das nur, wer die Merkmalspalte der Abrechnungen bis unten liest.
 * Ein alter Bericht (anlassArt null) bekommt ihn nie.
 */
export function anlassHinweis(zeilen: readonly { anlassArt: string | null }[]): string | null {
  const anzahl = zeilen.filter((z) => istTestOderUebung(z.anlassArt)).length
  if (anzahl === 0) return null
  if (anzahl === 1) return 'Eine Abrechnung war ein Test oder eine Übung. Sie zählt in den Summen mit.'
  return `${anzahl} Abrechnungen waren Tests oder Übungen. Sie zählen in den Summen mit.`
}

/**
 * Alle Hinweissaetze eines Berichts, wie Bildschirm, Druck und CSV sie zeigen:
 * die gespeicherten in ihrer Reihenfolge, der Anlasssatz dahinter.
 */
export function berichtHinweise(b: Pick<MonatsberichtDaten, 'hinweise'> & {
  kassenabschluesse: readonly { anlassArt: string | null }[]
}): string[] {
  const satz = anlassHinweis(b.kassenabschluesse)
  return satz === null ? [...b.hinweise] : [...b.hinweise, satz]
}

// ---------------------------------------------------------------------------
// Spaltenkoepfe und Leersaetze der Druckansicht des Monatsabschlusses. Die
// Druckseite und das PDF der Mail zeigen dieselben Worte (Spez 3.23).
// ---------------------------------------------------------------------------

export const MONAT_KOPF_UMSATZ: readonly string[] =
  ['Getränk', 'Preisliste', 'Menge', 'Umsatz', 'Verdienst (Verkauf minus Einkauf)']
export const MONAT_KOPF_RANGLISTE: readonly string[] =
  ['Getränk', 'Menge', 'Umsatz', 'Verdienst (Verkauf minus Einkauf)']
export const MONAT_KOPF_LIEFERUNGEN: readonly string[] = ['Geschäft', 'Einkaufsdatum', 'Summe']
export const MONAT_KOPF_ABRECHNUNGEN: readonly string[] =
  ['Zeitraum', 'Erwartet', 'Gezählt', 'Unterschied', 'In den Tresor', 'Merkmale']
export const MONAT_KOPF_ZWISCHENUEBERGABEN: readonly string[] =
  ['Übergeben am', 'Betrag', 'Person', 'Bemerkung']
export const MONAT_KOPF_PAUSCHALEN: readonly string[] = ['Gebucht am', 'Feier am', 'Betrag', 'Person', 'Kommentar']
export const MONAT_KOPF_BESTAND: readonly string[] = ['Getränk', 'Veränderung']

export const MONAT_LEER_VERKAUF = 'In diesem Monat wurde nichts verkauft.'
export const MONAT_LEER_LIEFERUNGEN = 'Keine Einkäufe in diesem Monat'
export const MONAT_LEER_ABRECHNUNGEN = 'Keine Abrechnungen in diesem Monat'
export const MONAT_LEER_ZWISCHENUEBERGABEN = 'Zwischendurch wurde kein Geld in den Tresor gegeben'
export const MONAT_LEER_PAUSCHALEN = 'In diesem Monat wurde keine Pauschale für eine Feier gebucht'
export const MONAT_LEER_BESTAND = 'Keine Bestandsveränderung in diesem Monat'
