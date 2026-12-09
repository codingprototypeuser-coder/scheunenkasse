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
import { formatCent } from './money.ts'

/**
 * Die Bildschirmnamen von „Bezahlt aus“ (Spezifikation 3.79), an einer Stelle
 * fuer „Einkauf erfassen“, die Einkaufsseite, die Wochenuebersicht, die
 * Monatsabrechnung samt Druck, CSV-Datei und Mail. Der Schluessel ist der Wert
 * von wareneingang.bezahlt_aus.
 *
 * Hier und nicht mehr in src/lib/bezahlquelle.ts (Spez 3.80): Das PDF der
 * Monatsmail braucht die Namen, und dieses Modul buendelt mail-versand
 * ohnehin. bezahlquelle.ts reicht die Konstante weiter, damit kein Aufrufer
 * sich aendert. WER SIE AENDERT, deployt mail-versand vor dem Merge neu
 * (CLAUDE.md, Runbook 1.1).
 */
export const BEZAHLQUELLE_NAME = { kasse: 'Kasse', tresor: 'Tresor' } as const

/**
 * 'kasse' | 'tresor'. Hier selbst geschrieben und nicht aus src/einkauf/typen.ts
 * geholt: Ein geteiltes Modul importiert nur geteilte Module, auch per
 * `import type` nicht (scripts/funktion-importe.mjs). Strukturell gleich
 * `Bezahlquelle` dort.
 */
export type MonatsberichtBezahlquelle = keyof typeof BEZAHLQUELLE_NAME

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


/**
 * Pfand, Leergut, Bezahlt und Bezahlt aus eines Einkaufs (Spez 3.80), ab
 * Fassung 5. Dieselben Zahlen wie in der Wochenuebersicht, weil dieselbe
 * Rechnung sie liefert (private.einkauf_zeilen). null heisst "nicht
 * eingetragen" bzw. "nicht ausrechenbar", nie 0.
 *
 * Die Feldnamen gleichen WochenEinkauf (src/auswertung/typen.ts) Feld fuer
 * Feld, damit die Zellbausteine der Woche auch eine Monatszeile lesen.
 */
export interface MonatsberichtEinkaufBetraege {
  /** Summe des Pfands der Positionen; null, wenn an keiner Position eines steht. */
  pfandCent: number | null
  /** An mindestens einer Position ist kein Pfand eingetragen. */
  pfandUnvollstaendig: boolean
  /** Leergut zurueck; null = nicht eingetragen. */
  leergutCent: number | null
  /** Ware + Pfand - Leergut, nur wenn alles eingetragen ist, sonst null. Darf negativ sein. */
  bezahltCent: number | null
  /** Woher das Geld kam; null = nicht eingetragen (Einkauf von vor 3.79). */
  bezahltAus: MonatsberichtBezahlquelle | null
}

export interface MonatsberichtWareneingangZeile {
  wareneingangId: string
  lieferantBezeichnung: string
  lieferdatum: string
  /** Der Warenwert, ohne Pfand und Leergut (ab Fassung 5 am Bildschirm „Warenwert“). */
  summeCent: number
  /**
   * ERST AB FASSUNG 5 (Spez 3.80), sonst null. null heisst hier "der Bericht hat
   * es nicht festgehalten" und ist etwas anderes als "nicht eingetragen"
   * (betraege.pfandCent null): Ein Bericht der Fassung 1 bis 4 zeigt davon
   * nichts, auch kein „nicht eingetragen“. Ab Fassung 5 traegt JEDE Zeile ein
   * Objekt.
   */
  betraege: MonatsberichtEinkaufBetraege | null
}

/**
 * Die Summen ueber die Einkaeufe des Monats (Spez 3.80): genau
 * private.einkauf_summen, dieselben elf Werte wie WochenEinkaufSummen
 * (src/auswertung/typen.ts), Feld fuer Feld gleich benannt. Eine Summe, in die
 * ein unbekannter Wert gehoerte, ist null; die Zaehler sagen, bei wie vielen
 * Einkaeufen etwas fehlt. Ohne Einkauf sind die Summen 0, nicht null.
 *
 * ACHTUNG: pfandUnvollstaendig ist hier eine ZAHL, an der einzelnen Zeile
 * (MonatsberichtEinkaufBetraege) ein Wahrheitswert.
 */
export interface MonatsberichtEinkaufSummen {
  anzahl: number
  wareCent: number
  pfandCent: number | null
  pfandUnvollstaendig: number
  leergutCent: number | null
  leergutFehlt: number
  bezahltCent: number | null
  bezahltUnbekannt: number
  /** null, sobald ein Einkauf aus der Kasse kein bezahltCent hat. */
  bezahltKasseCent: number | null
  /** null, sobald ein Einkauf aus dem Tresor kein bezahltCent hat. */
  bezahltTresorCent: number | null
  /** Einkaeufe ohne bezahltAus; sie stehen in keinem der beiden Toepfe. */
  ohneBezahltAus: number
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
  /** Ab Fassung 5 nach Einkaufstag geordnet, bis Fassung 4 in gespeicherter Reihenfolge. */
  wareneingaenge: MonatsberichtWareneingangZeile[]
  /**
   * Die Summen der Einkaeufe (Spez 3.80). NULL BIS FASSUNG 4, nie ein
   * erfundener Wert: Ein Bericht zeigt nie, was er beim Erzeugen nicht kannte.
   * Auch eine Fassung 5 ohne lesbaren Schluessel (laut Datenbank unmoeglich)
   * liefert null; die Konsole sagt es. Wer Tabelle, Saetze, Summen- oder
   * Tresorzeile zeigt, fragt deshalb einkaeufeAbFassung5 (dieses Feld und die
   * Betraege jeder Zeile) und nicht die Fassung.
   */
  einkaeufeSummen: MonatsberichtEinkaufSummen | null
  /**
   * Die gebuchten Entnahmen mit Zweck "Einkauf" im Monat (Spez 3.80), am
   * Bildschirm „Entnommen · Einkauf“. NULL BIS FASSUNG 4; ab Fassung 5 eine
   * Zahl, 0 wenn nichts gebucht ist. Fehlt der Schluessel in einer Fassung 5,
   * ebenfalls null mit Hinweis in der Konsole.
   */
  entnahmenEinkaufCent: number | null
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

/** Ein Einkauf in bericht_daten.wareneingaenge. */
export interface MonatsberichtWareneingangRoh {
  wareneingang_id: string
  lieferant_bezeichnung: string
  lieferdatum: string
  /** Der Warenwert (ware_cent aus private.einkauf_zeilen ab Fassung 5). */
  summe_cent: number
  /** ERST AB schema_version 5 (Spez 3.80), aus private.einkauf_zeilen. */
  pfand_cent?: number | null
  pfand_unvollstaendig?: boolean
  leergut_cent?: number | null
  bezahlt_cent?: number | null
  /** 'kasse', 'tresor' oder null; als Text aus jsonb, deshalb string. */
  bezahlt_aus?: string | null
}

/** bericht_daten.einkaeufe_summen ab schema_version 5: die Schluessel von private.einkauf_summen. */
export interface MonatsberichtEinkaufSummenRoh {
  anzahl: number
  ware_cent: number
  pfand_cent: number | null
  /** Eine ZAHL (Einkaeufe mit Luecke im Pfand), an der Zeile dagegen ein Wahrheitswert. */
  pfand_unvollstaendig: number
  leergut_cent: number | null
  leergut_fehlt: number
  bezahlt_cent: number | null
  bezahlt_unbekannt: number
  bezahlt_kasse_cent: number | null
  bezahlt_tresor_cent: number | null
  ohne_bezahlt_aus: number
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
  wareneingaenge: MonatsberichtWareneingangRoh[]
  /** ERST AB schema_version 5 (Spez 3.80): genau private.einkauf_summen. */
  einkaeufe_summen?: MonatsberichtEinkaufSummenRoh
  /** ERST AB schema_version 5 (Spez 3.80): gebuchte Entnahmen mit Zweck "Einkauf", nie null. */
  entnahmen_einkauf_cent?: number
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

const BEZAHLQUELLEN: readonly MonatsberichtBezahlquelle[] = ['kasse', 'tresor']

/**
 * „Bezahlt aus“ einer Zeile ab Fassung 5. null ist ein gueltiger Wert (Einkauf
 * von vor 3.79, "nicht eingetragen") und bleibt still null. Einen anderen Wert
 * kann es nach der Pruefbedingung an wareneingang.bezahlt_aus nicht geben;
 * kommt er doch, wird er nicht durchgereicht (BEZAHLQUELLE_NAME[x] waere
 * undefined, eine leere Zelle), sondern wie bei anlassAusRoh als fehlend
 * gelesen, und die Konsole sagt es.
 */
function bezahltAusAusRoh(wert: string | null | undefined): MonatsberichtBezahlquelle | null {
  if (wert === null || wert === undefined) return null
  const bekannt = BEZAHLQUELLEN.find((q) => q === wert)
  if (bekannt === undefined) {
    console.warn(`Unbekannter Wert für „Bezahlt aus“ im Monatsbericht: ${wert}. Er wird als fehlend gelesen.`)
    return null
  }
  return bekannt
}

const BETRAG_SCHLUESSEL = ['pfand_cent', 'pfand_unvollstaendig', 'leergut_cent', 'bezahlt_cent', 'bezahlt_aus'] as const

/**
 * Die Betraege einer Zeile ab Fassung 5. Die Datenbank schreibt jeden der fuenf
 * Schluessel, auch mit null (jsonb_build_object). Fehlt doch einer, wird er
 * NIE zu 0: Ein fehlender Betrag liest sich als null ("nicht eingetragen"),
 * ein fehlendes pfand_unvollstaendig als true, denn der Bericht hat dann
 * keine Vollstaendigkeit behauptet. Die Konsole meldet es einmal je Bericht
 * (berichtDatenAusRoh).
 */
function betraegeAusRoh(w: MonatsberichtWareneingangRoh): MonatsberichtEinkaufBetraege {
  return {
    pfandCent: w.pfand_cent ?? null,
    pfandUnvollstaendig: w.pfand_unvollstaendig ?? true,
    leergutCent: w.leergut_cent ?? null,
    bezahltCent: w.bezahlt_cent ?? null,
    bezahltAus: bezahltAusAusRoh(w.bezahlt_aus),
  }
}

/** Eine ganze Zahl, wie sie in einer integer-Spalte steht. */
function istGanzzahl(wert: unknown): wert is number {
  return typeof wert === 'number' && Number.isInteger(wert)
}

function istGanzzahlOderNull(wert: unknown): wert is number | null {
  return wert === null || istGanzzahl(wert)
}

/**
 * bericht_daten.einkaeufe_summen ab Fassung 5. Die Datenbank legt das Objekt
 * immer an (private.einkauf_summen). Fehlt es oder ist ein Schluessel nicht
 * lesbar, wird das GANZE Objekt null, mit Hinweis in der Konsole und ohne
 * Absturz: src/data/auswertung.ts ruft die Abbildung ohne try, und ein
 * fehlender Zaehler ergaebe sonst „Bei undefined Einkäufen …“. Eine
 * Teilsumme oder eine erfundene 0 waere die falsche Antwort.
 */
function einkaufSummenAusRoh(roh: unknown): MonatsberichtEinkaufSummen | null {
  const s = typeof roh === 'object' && roh !== null && !Array.isArray(roh)
    ? (roh as Record<string, unknown>)
    : null
  if (
    s === null ||
    !istGanzzahl(s.anzahl) || !istGanzzahl(s.ware_cent) ||
    !istGanzzahlOderNull(s.pfand_cent) || !istGanzzahl(s.pfand_unvollstaendig) ||
    !istGanzzahlOderNull(s.leergut_cent) || !istGanzzahl(s.leergut_fehlt) ||
    !istGanzzahlOderNull(s.bezahlt_cent) || !istGanzzahl(s.bezahlt_unbekannt) ||
    !istGanzzahlOderNull(s.bezahlt_kasse_cent) || !istGanzzahlOderNull(s.bezahlt_tresor_cent) ||
    !istGanzzahl(s.ohne_bezahlt_aus)
  ) {
    console.warn('Die Summen der Einkäufe fehlen im Monatsbericht oder sind unlesbar. Sie werden weggelassen.')
    return null
  }
  return {
    anzahl: s.anzahl,
    wareCent: s.ware_cent,
    pfandCent: s.pfand_cent,
    pfandUnvollstaendig: s.pfand_unvollstaendig,
    leergutCent: s.leergut_cent,
    leergutFehlt: s.leergut_fehlt,
    bezahltCent: s.bezahlt_cent,
    bezahltUnbekannt: s.bezahlt_unbekannt,
    bezahltKasseCent: s.bezahlt_kasse_cent,
    bezahltTresorCent: s.bezahlt_tresor_cent,
    ohneBezahltAus: s.ohne_bezahlt_aus,
  }
}

/** bericht_daten.entnahmen_einkauf_cent ab Fassung 5; fehlt er, null statt 0. */
function entnahmenEinkaufAusRoh(roh: unknown): number | null {
  if (istGanzzahl(roh)) return roh
  console.warn('„Entnommen · Einkauf“ fehlt im Monatsbericht oder ist unlesbar. Der Wert wird weggelassen.')
  return null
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
  // DIE VIERTE VERSIONSWEICHE (Spez 3.80). Erst Fassung 5 kennt Pfand, Leergut,
  // Bezahlt und Bezahlt aus je Einkauf, die Summen und die gebuchten Entnahmen
  // mit Zweck "Einkauf". Fassung 1 bis 4 bleiben ohne, auch wenn Schluessel
  // dabeistuenden, und ohne jede Meldung: betraege, einkaeufeSummen und
  // entnahmenEinkaufCent sind dort null. `>=`, damit eine Fassung 6 weiterliest.
  const mitEinkaufBetraegen = roh.schema_version >= 5
  if (mitEinkaufBetraegen) {
    const ohneSchluessel = roh.wareneingaenge.filter((w) => BETRAG_SCHLUESSEL.some((k) => w[k] === undefined)).length
    if (ohneSchluessel > 0) {
      console.warn(
        `${beiEinkaeufen(ohneSchluessel)} fehlen im Monatsbericht Pfand, Leergut oder „Bezahlt“. Sie werden als nicht eingetragen gelesen.`,
      )
    }
  }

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
      betraege: mitEinkaufBetraegen ? betraegeAusRoh(w) : null,
    })),
    einkaeufeSummen: mitEinkaufBetraegen ? einkaufSummenAusRoh(roh.einkaeufe_summen) : null,
    entnahmenEinkaufCent: mitEinkaufBetraegen ? entnahmenEinkaufAusRoh(roh.entnahmen_einkauf_cent) : null,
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

// ---------------------------------------------------------------------------
// Die Einkaeufe ab Fassung 5 (Spez 3.80): die Weiche, Kopf, Zellwoerter und
// Saetze. Ob ein Bericht sie zeigt, sagt an jeder Stelle einkaeufeAbFassung5,
// nie die Fassung und nie einkaeufeSummen allein.
//
// WER WAS VON HIER NIMMT:
// - Bildschirm (MonatsabschlussDetail.tsx) und Druck (DruckMonatsabschluss.tsx)
//   nehmen die Weiche und die Tresorzeile (einkaufTresorZeigen,
//   EINKAUF_TRESOR_TITEL, EINKAUF_UNBEKANNT) samt Hinweis darunter
//   (einkaufTresorLueckeSatz), der Druck dazu MONAT_KOPF_EINKAEUFE_V5. Kopf am
//   Bildschirm, Zellen, Summenzeile und die Saetze unter der Tabelle setzen
//   die Bausteine der Wochenuebersicht mit <Betrag>
//   (src/pages/verwaltung/wochenuebersichtTeile.tsx, Spez 3.79); die liegen
//   unter pages/ und sind von hier nicht erreichbar. EinkaufSaetze dort nimmt
//   von hier die Bedingungen und Zahlen (einkaufMitBezahltAus,
//   einkaufAbweichungCent, einkaufHerausgegeben), seine Woerter sind eigene. Wortgleich mit einkaufSaetze halten beide die
//   Tests der Monatsseiten (MonatsabschlussDetail.dom.test.tsx,
//   Druckseiten.dom.test.tsx), nicht der Code.
// - Mail (src/lib/mailinhalt.ts), Teiltext und CSV (src/auswertung/) nehmen
//   fertige Zeichenketten: die Texthelfer, einkaufSaetze, einkaufTresorZeile,
//   einkaufTresorLueckeSatz und einkaufOhneBezahltAusKurz, die Mail dazu Kopf
//   und Summennamen (MONAT_KOPF_EINKAEUFE_V5, MONAT_SUMMEN_EINKAEUFE_V5). Jede Funktion mit
//   fertigem Satz uebersetzt null VOR formatCent: formatCent(null) sagte
//   „unbekannt“, wo Pfand und Leergut „nicht eingetragen“ und Summen
//   „unvollständig“ heissen.
//
// MONAT_KOPF_LIEFERUNGEN oben bleibt fuer Fassung 1 bis 4 unveraendert.
// MONAT_LEER_LIEFERUNGEN ist der Leersatz aller Fassungen, auch der Fassung 5
// in Druck und PDF.
// ---------------------------------------------------------------------------

/** Eine Einkaufszeile ab Fassung 5: `betraege` ist nie null. */
export type MonatsberichtEinkaufZeileV5 = MonatsberichtWareneingangZeile & { betraege: MonatsberichtEinkaufBetraege }

/** `?? null`, weil eine Zeile alter Form den Schluessel ganz auslassen kann. */
function mitBetraegen(w: MonatsberichtWareneingangZeile): w is MonatsberichtEinkaufZeileV5 {
  return (w.betraege ?? null) !== null
}

/**
 * DIE EINE WEICHE fuer die Einkaeufe ab Fassung 5: Summen und Zeilen, oder
 * null, und dann zeigt jede Stelle den Bericht wie bis Fassung 4 (drei
 * Spalten, kein neuer Satz, keine Tresorzeile).
 *
 * null, wenn die Summen fehlen (bis Fassung 4, eine Fassung 5 mit unlesbaren
 * Summen, ein Bericht alter Form ganz ohne den Schluessel) oder wenn eine
 * Zeile keine Betraege traegt. Das Letzte kommt laut berichtDatenAusRoh neben
 * Summen nicht vor; waere es doch so, faellt der Bericht auf die alte Form
 * zurueck, statt Pfand und Leergut einer Zeile zu erfinden. Die Summen werden
 * vor der Liste gefragt: Ein Bericht alter Form kann auch die Liste auslassen.
 */
export function einkaeufeAbFassung5(
  b: MonatsberichtDaten,
): { summen: MonatsberichtEinkaufSummen; zeilen: MonatsberichtEinkaufZeileV5[] } | null {
  const summen = b.einkaeufeSummen ?? null
  if (summen === null) return null
  const zeilen = b.wareneingaenge
  if (!zeilen.every(mitBetraegen)) return null
  return { summen, zeilen }
}

export const MONAT_KOPF_EINKAEUFE_V5: readonly string[] =
  ['Einkaufstag', 'Geschäft', 'Warenwert', 'Pfand', 'Leergut', 'Bezahlt', 'Bezahlt aus']

/**
 * Die Namen der Summen unter der Einkaufstabelle im PDF der Monatsmail, in der
 * Spaltenfolge: „Summe“ und das Wort der Spalte aus MONAT_KOPF_EINKAEUFE_V5
 * (der Test haelt beide gleich). Ein blosses Spaltenwort laese sich unter der
 * Tabelle wie eine weitere Zeile. Einkaufstag, Geschaeft und „Bezahlt aus“
 * haben keine Summe.
 */
export const MONAT_SUMMEN_EINKAEUFE_V5: readonly string[] =
  ['Summe Warenwert', 'Summe Pfand', 'Summe Leergut', 'Summe Bezahlt']

/** Fuer einen Wert, den niemand eingetragen hat (Pfand, Leergut, Bezahlt aus). */
export const EINKAUF_NICHT_EINGETRAGEN = 'nicht eingetragen'
/** Fuer eine Pfand- oder Leergutsumme mit Luecke, und hinter einem Pfand mit Luecke. */
export const EINKAUF_UNVOLLSTAENDIG = 'unvollständig'
/** Fuer ein „Bezahlt“, das sich nicht ausrechnen laesst, je Einkauf, in der Summe und im Satz. */
export const EINKAUF_UNBEKANNT = 'unbekannt'
/** Der erste Satz unter der Einkaufstabelle. */
export const EINKAUF_BEZAHLT_ERKLAERUNG = '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.'
/**
 * Die Beschriftung der Zeile im Abschnitt „In den Tresor“, direkt unter
 * „Insgesamt in den Tresor“. NICHT „davon“: Es ist Geld, das aus dem Tresor
 * HERAUS ging, kein Teil dessen, was hineinging. Enthaelt die Wendung
 * „Insgesamt in den Tresor“ nicht (Tests suchen sie per getByText).
 */
export const EINKAUF_TRESOR_TITEL = 'Für Einkäufe aus dem Tresor bezahlt'

/** null wird zum Wort, sonst der Betrag. Nie formatCent(null). */
function betragOder(cent: number | null, wort: string): string {
  return cent === null ? wort : formatCent(cent)
}

/** „Bei 1 Einkauf“ oder „Bei 3 Einkäufen“. */
function beiEinkaeufen(anzahl: number): string {
  return anzahl === 1 ? 'Bei 1 Einkauf' : `Bei ${anzahl} Einkäufen`
}

/**
 * Der Satz zu Einkaeufen ohne „Bezahlt aus“: unter der Einkaufstabelle
 * (einkaufSaetze) und unter der Tresorzeile (einkaufTresorLueckeSatz).
 */
export function einkaufOhneBezahltAusSatz(anzahl: number): string {
  return `${beiEinkaeufen(anzahl)} fehlt, woher das Geld kam.`
}

/**
 * Dasselbe als Merkmal der CSV-Datei, ohne Komma und Punkt: Es steht dort
 * hinter „unbekannt“, verbunden mit „, “ (topfMerkmal in src/auswertung/csv.ts).
 */
export function einkaufOhneBezahltAusKurz(anzahl: number): string {
  return `${anzahl} ${anzahl === 1 ? 'Einkauf' : 'Einkäufe'} ohne „Bezahlt aus“`
}

/**
 * Pfand eines Einkaufs: erst die Frage, ob ueberhaupt eines eingetragen ist,
 * dann die Luecke. Ein Einkauf ganz ohne Pfand an den Positionen hat beides
 * (null und unvollstaendig) und heisst „nicht eingetragen“.
 */
export function einkaufPfandText(b: Pick<MonatsberichtEinkaufBetraege, 'pfandCent' | 'pfandUnvollstaendig'>): string {
  if (b.pfandCent === null) return EINKAUF_NICHT_EINGETRAGEN
  if (b.pfandUnvollstaendig) return `${formatCent(b.pfandCent)}, ${EINKAUF_UNVOLLSTAENDIG}`
  return formatCent(b.pfandCent)
}

export function einkaufLeergutText(b: Pick<MonatsberichtEinkaufBetraege, 'leergutCent'>): string {
  return betragOder(b.leergutCent, EINKAUF_NICHT_EINGETRAGEN)
}

export function einkaufBezahltText(b: Pick<MonatsberichtEinkaufBetraege, 'bezahltCent'>): string {
  return betragOder(b.bezahltCent, EINKAUF_UNBEKANNT)
}

export function einkaufBezahltAusText(b: Pick<MonatsberichtEinkaufBetraege, 'bezahltAus'>): string {
  return b.bezahltAus === null ? EINKAUF_NICHT_EINGETRAGEN : BEZAHLQUELLE_NAME[b.bezahltAus]
}

/** Summenzelle Pfand: „unvollständig“, sobald bei einem Einkauf das Pfand eine Luecke hat. */
export function einkaufSummePfandText(s: Pick<MonatsberichtEinkaufSummen, 'pfandCent'>): string {
  return betragOder(s.pfandCent, EINKAUF_UNVOLLSTAENDIG)
}

/** Summenzelle Leergut: „unvollständig“, sobald bei einem Einkauf das Leergut fehlt. */
export function einkaufSummeLeergutText(s: Pick<MonatsberichtEinkaufSummen, 'leergutCent'>): string {
  return betragOder(s.leergutCent, EINKAUF_UNVOLLSTAENDIG)
}

/** Summenzelle Bezahlt: „unbekannt“ wie in der Zelle je Einkauf. */
export function einkaufSummeBezahltText(s: Pick<MonatsberichtEinkaufSummen, 'bezahltCent'>): string {
  return betragOder(s.bezahltCent, EINKAUF_UNBEKANNT)
}

/**
 * true, wenn mindestens ein Einkauf „Bezahlt aus“ traegt; ohne Einkauf false.
 * DIE EINE BEDINGUNG fuer „Davon aus der Kasse …“ und fuer die Zeile
 * „Für Einkäufe aus dem Tresor bezahlt“: Traegt kein Einkauf „Bezahlt aus“,
 * stuende zweimal 0,00 unter einer Summe, von der nichts zugeordnet ist.
 */
export function einkaufMitBezahltAus(s: Pick<MonatsberichtEinkaufSummen, 'anzahl' | 'ohneBezahltAus'>): boolean {
  return s.ohneBezahltAus < s.anzahl
}

/** Was einkaufHerausgegeben von einem Einkauf braucht: die Woche reicht ihre Zeilen, der Monat deren `betraege`. */
export interface EinkaufBezahltKern {
  bezahltCent: number | null
  bezahltAus: MonatsberichtBezahlquelle | null
}

/** Einkaeufe aus der Kasse, bei denen das Geschaeft Geld herausgab, und der Betrag ohne Vorzeichen. */
export interface EinkaufHerausgegeben {
  anzahl: number
  cent: number
}

/**
 * Die Einkaeufe aus der Kasse mit ausgerechnetem „Bezahlt“ unter 0 (Spez
 * 3.81): mehr Leergut zurueck als Ware und Pfand, das Geschaeft gibt also
 * Geld heraus, und das gehoert als „Geld eingelegt“ in die Kasse. Eine
 * Einlage hat keinen Zweck, der Abgleich kennt sie also nicht; deshalb
 * rechnet einkaufAbweichungCent diese Einkaeufe heraus, und einkaufSaetze
 * nennt den Betrag. Aus dem Tresor oder ohne „Bezahlt aus“ zaehlt nichts:
 * Dort gibt es keinen Abgleich.
 *
 * Gerechnet aus den Zeilen der Tabelle, nicht aus den Summen der Datenbank:
 * So braucht es weder eine Migration noch eine neue Fassung des Berichts,
 * und eine gespeicherte Fassung 5 traegt `bezahlt_cent` und `bezahlt_aus`
 * schon je Einkauf.
 */
export function einkaufHerausgegeben(einkaeufe: readonly EinkaufBezahltKern[]): EinkaufHerausgegeben {
  let anzahl = 0
  let cent = 0
  for (const e of einkaeufe) {
    if (e.bezahltAus === 'kasse' && e.bezahltCent !== null && e.bezahltCent < 0) {
      anzahl += 1
      cent -= e.bezahltCent
    }
  }
  return { anzahl, cent }
}

/**
 * Der Betrag, um den das aus der Kasse Bezahlte und „Entnommen · Einkauf“
 * voneinander abweichen, ohne Vorzeichen; null, wenn kein Satz dazu gehoert.
 * Nur wenn jeder Einkauf sagt, woher das Geld kam, der Kassenanteil bekannt
 * ist und die Entnahmen bekannt sind; sonst waere jede Zahl ein Raten. Mit
 * Einkaeufen gerechnet; ohne Einkauf ist die Abweichung die ganze Entnahme
 * (einkaufSaetze).
 *
 * Seit 3.81 ohne die Einkaeufe, bei denen das Geschaeft Geld herausgab:
 * Verglichen wird `bezahltKasseCent` (der Saldo, samt dieser Einkaeufe) plus
 * `herausgegebenCent` (einkaufHerausgegeben), also die Einkaeufe aus der
 * Kasse mit „Bezahlt“ ab 0. Sonst meldete der Satz einen Fehler, den kein
 * Eintrag behebt: Eine Entnahme nimmt keinen negativen Betrag an.
 * Pflichtparameter, damit kein Aufrufer ihn vergisst.
 */
export function einkaufAbweichungCent(
  s: Pick<MonatsberichtEinkaufSummen, 'ohneBezahltAus' | 'bezahltKasseCent'>,
  entnommenCent: number | null,
  herausgegebenCent: number,
): number | null {
  if (entnommenCent === null || s.ohneBezahltAus !== 0 || s.bezahltKasseCent === null) return null
  const kasse = s.bezahltKasseCent + herausgegebenCent
  if (kasse === entnommenCent) return null
  return Math.abs(kasse - entnommenCent)
}

/**
 * Der Satz, wenn bei Einkaeufen aus der Kasse das Geschaeft Geld herausgab
 * (Spez 3.81), oder null ohne solchen Einkauf. Der Betrag ohne Vorzeichen.
 * Fuer das PDF; am Bildschirm setzt der Baustein Herausgegeben
 * (wochenuebersichtTeile.tsx) denselben Wortlaut mit <Betrag>, und die Tests
 * der Monatsseiten halten beide gleich.
 */
export function einkaufHerausgegebenSatz(h: EinkaufHerausgegeben): string | null {
  if (h.anzahl <= 0) return null
  const wer =
    h.anzahl === 1
      ? `Bei 1 Einkauf aus der Kasse hat das Geschäft ${formatCent(h.cent)} herausgegeben.`
      : `Bei ${h.anzahl} Einkäufen aus der Kasse hat das Geschäft zusammen ${formatCent(h.cent)} herausgegeben.`
  return `${wer} Das Geld bitte unter „Geld ein- oder austragen“ als „Geld eingelegt“ eintragen; der Abgleich prüft das nicht.`
}

function gebuchtSatz(entnommenCent: number): string {
  return `Als „Entnommen · Einkauf“ gebucht: ${formatCent(entnommenCent)}.`
}

const ABWEICHUNG_VIELLEICHT =
  'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem ' +
  'anderen Zeitraum.'

function abweichungSatz(cent: number): string {
  return `Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um ${formatCent(cent)} voneinander ab. ${ABWEICHUNG_VIELLEICHT}`
}

/**
 * Die Abweichung, wenn zugleich bei Einkaeufen aus der Kasse Geld
 * herausgegeben wurde (Spez 3.81): Verglichen wird dann nicht der Saldo aus
 * „Davon aus der Kasse …“, sondern der Saldo plus dem Herausgegebenen.
 * Hiesse der Satz weiter „Aus der Kasse bezahlt …“, stuenden bei einer
 * Netto-Buchung zwei gleiche Betraege da, und der Satz behauptete, sie
 * wichen ab. Deshalb nennt er die verglichene Zahl (`kasseCent`).
 */
function abweichungOhneHerausgegebenSatz(kasseCent: number, cent: number): string {
  return (
    `Ohne die Einkäufe, bei denen das Geschäft Geld herausgab, wurden aus der Kasse ${formatCent(kasseCent)} ` +
    `bezahlt; das weicht von „Entnommen · Einkauf“ um ${formatCent(cent)} ab. ${ABWEICHUNG_VIELLEICHT}`
  )
}

/**
 * Die Saetze unter der Einkaufstabelle (oder unter dem Leerzustand), in der
 * Reihenfolge der Wochenuebersicht (EinkaufSaetze, EinkaufSaetzeOhneEinkauf).
 *
 * MIT Einkaeufen: die Erklaerung von „Bezahlt“; „Davon aus der Kasse …, aus
 * dem Tresor ….“ nur nach einkaufMitBezahltAus; „Als „Entnommen · Einkauf“
 * gebucht: ….“; der Satz zum Herausgegebenen (einkaufHerausgegebenSatz, Spez
 * 3.81), auch wenn anderswo etwas fehlt; die Zaehlsaetze, wo etwas fehlt; die
 * Abweichung nach einkaufAbweichungCent. `herausgegeben` kommt aus
 * einkaufHerausgegeben ueber dieselben Einkaeufe wie die Tabelle.
 *
 * OHNE Einkauf: nichts, solange nichts entnommen ist; sonst „gebucht“ und die
 * Abweichung ueber die ganze Entnahme (der Kassenanteil ist dann 0). Ob es
 * Einkaeufe gibt, entscheidet der Aufrufer an derselben Liste wie den
 * Leerzustand.
 *
 * entnommenCent null (nur bei einer Fassung 5 ohne den Schluessel): „gebucht“
 * und die Abweichung entfallen, statt mit einer erfundenen Zahl zu rechnen.
 */
export function einkaufSaetze(
  summen: MonatsberichtEinkaufSummen,
  entnommenCent: number | null,
  mitEinkaeufen: boolean,
  herausgegeben: EinkaufHerausgegeben,
): string[] {
  if (!mitEinkaeufen) {
    if (entnommenCent === null || entnommenCent <= 0) return []
    return [gebuchtSatz(entnommenCent), abweichungSatz(entnommenCent)]
  }
  const saetze = [EINKAUF_BEZAHLT_ERKLAERUNG]
  if (einkaufMitBezahltAus(summen)) {
    saetze.push(
      `Davon aus der Kasse ${betragOder(summen.bezahltKasseCent, EINKAUF_UNBEKANNT)}, ` +
        `aus dem Tresor ${betragOder(summen.bezahltTresorCent, EINKAUF_UNBEKANNT)}.`,
    )
  }
  if (entnommenCent !== null) saetze.push(gebuchtSatz(entnommenCent))
  const heraus = einkaufHerausgegebenSatz(herausgegeben)
  if (heraus !== null) saetze.push(heraus)
  if (summen.ohneBezahltAus > 0) saetze.push(einkaufOhneBezahltAusSatz(summen.ohneBezahltAus))
  if (summen.bezahltUnbekannt > 0) {
    saetze.push(
      `${beiEinkaeufen(summen.bezahltUnbekannt)} fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.`,
    )
  }
  const abweichung = einkaufAbweichungCent(summen, entnommenCent, herausgegeben.cent)
  if (abweichung !== null) {
    // Die Abweichung setzt einen bekannten Kassenanteil voraus (einkaufAbweichungCent).
    const kasse = (summen.bezahltKasseCent ?? 0) + herausgegeben.cent
    saetze.push(herausgegeben.anzahl > 0 ? abweichungOhneHerausgegebenSatz(kasse, abweichung) : abweichungSatz(abweichung))
  }
  return saetze
}

/**
 * Ob die Zeile „Für Einkäufe aus dem Tresor bezahlt“ erscheint: nur ab
 * Fassung 5 (summen nicht null) und nach einkaufMitBezahltAus, also dieselbe
 * Regel wie „Davon aus der Kasse …“. Die Summen kommen IMMER aus der Weiche:
 * `v5 !== null && einkaufTresorZeigen(v5.summen)` mit
 * v5 = einkaeufeAbFassung5(b), nie b.einkaeufeSummen direkt, sonst stuende
 * die Zeile unter einem Bericht, der seine Einkaeufe in der alten Form zeigt.
 * Bewusst KEIN Typwaechter: Im Nein-Zweig landen auch Summen ohne „Bezahlt
 * aus“, nicht nur null.
 */
export function einkaufTresorZeigen(summen: MonatsberichtEinkaufSummen | null): boolean {
  return summen !== null && einkaufMitBezahltAus(summen)
}

/**
 * „Für Einkäufe aus dem Tresor bezahlt: <Betrag>“ fuer Mail und Teiltext, oder
 * null, wenn die Zeile entfaellt (einkaufTresorZeigen). Eine unbekannte Summe
 * heisst „unbekannt“, eine negative steht als negativer Betrag da (mehr
 * Leergut zurueck als bezahlt). Aufrufer uebergeben
 * `einkaeufeAbFassung5(b)?.summen ?? null`.
 */
export function einkaufTresorZeile(summen: MonatsberichtEinkaufSummen | null): string | null {
  if (summen === null || !einkaufTresorZeigen(summen)) return null
  return `${EINKAUF_TRESOR_TITEL}: ${betragOder(summen.bezahltTresorCent, EINKAUF_UNBEKANNT)}`
}

/**
 * Der Hinweis DIREKT unter der Tresorzeile, als eigener Satz: Fehlt bei einem
 * Teil der Einkaeufe „Bezahlt aus“, ist „Für Einkäufe aus dem Tresor bezahlt“
 * nur eine Teilsumme. Derselbe Satz wie unter der Einkaufstabelle
 * (einkaufOhneBezahltAusSatz). null, wenn die Tresorzeile entfaellt oder jeder
 * Einkauf sagt, woher das Geld kam. Aufrufer uebergeben dieselben Summen wie
 * an einkaufTresorZeile.
 */
export function einkaufTresorLueckeSatz(summen: MonatsberichtEinkaufSummen | null): string | null {
  if (summen === null || !einkaufTresorZeigen(summen) || summen.ohneBezahltAus <= 0) return null
  return einkaufOhneBezahltAusSatz(summen.ohneBezahltAus)
}
