/**
 * Der Inhalt einer Mail aus der App (Spezifikation 3.23): Betreff, Mailtext
 * und das Inhaltsmodell des PDF-Anhangs, aus den Rohdaten einer Zeile von
 * public.mail_abholen. Rein: keine Ein- oder Ausgabe, keine Uhr.
 *
 * WARUM DIE TEXTE HIER STEHEN UND NICHT IN DER FUNKTION `mail-versand`: Was
 * jemand in einer Mail oder einem PDF liest, ist ein Bildschirmtext. Hier
 * messen ihn `text:woerter`, `text:umlaute` und Vitest; in
 * supabase/functions/ stuende er ausserhalb der Waechter. Die Funktion setzt
 * nur, was dieses Modul liefert, und erfindet keinen Satz.
 *
 * WIEDERVERWENDET STATT ABGESCHRIEBEN (Rulings F6, F8): Die Saetze, die auch
 * die Abrechnungsseite und die Druckseite sagen (BESTAETIGUNG_WARTET_SATZ,
 * UEBERGABE_NEGATIV_SATZ, BARGELD_TITEL, BARGELD_LEER, die Spaltenkoepfe und
 * Leersaetze des Monatsberichts), kommen aus den geteilten Modulen in lib/.
 * src/abschluss/saetze.ts reicht dieselben Konstanten weiter; es gibt also
 * nur eine Quelle, und kein Test in lib/ muss nach oben greifen.
 *
 * DIE ROHFORM WIRD HIER GEPRUEFT. Fehlt ein Pflichtfeld oder hat es den
 * falschen Typ, wirft das Modul MailinhaltFehler mit dem Satz
 * INHALT_UNLESBAR, statt eine Mail mit „unbekannt“ im Betreff zu bauen. Die
 * Funktion quittiert das als Fehlversuch, nicht als verworfen (Ruling FR-I1):
 * Meist ist die Funktion nur aelter als die Datenbank, und nach einem
 * Redeploy holt „Erneut versuchen“ die Zeile zurueck, ausser bei Code-Mails
 * (3.66). Fehlt fuer die Bestaetigungsmail die Adresse der App, traegt der
 * Fehler stattdessen APP_URL_FEHLT. Fehlende Zusatzfelder
 * (anlass_art, anlass_notiz, mitgezaehlt_von, feier_am) gelten als nicht vorhanden,
 * dieselbe Haltung wie berichtDatenAusRoh. NICHT so die Einkaufszahlen ab
 * Fassung 5 des Monatsberichts (Spez 3.80): Dort hiesse „fehlt“ am Blatt
 * „nicht eingetragen“, eine Behauptung; ein fehlender Schluessel oder ein
 * fremder „Bezahlt aus“ wird deshalb MailinhaltFehler (einkaeufeFassung5Pruefen),
 * auch wo berichtDatenAusRoh nur warnt. Ein unbekannter Entnahmezweck
 * wird durchgereicht wie in der App (zweckText); ein unbekannter Bargeldtyp
 * nicht, weil bargeldbeschriftung ihn als „Trinkgeld“ beschriften wuerde.
 *
 * KEIN NAME IM MAILTEXT (F-73, wie der Teiltext): Der Mailtext nennt keine
 * erfasste Person. Das PDF zeigt die Namen, wie die Detailansicht sie
 * Verwaltern zeigt. Zeichen ausserhalb der PDF-Schrift ersetzt erst die
 * PDF-Schicht der Funktion; hier bleiben sie, wie sie sind.
 *
 * GETEILTES MODUL: importiert nur andere geteilte Module, immer mit `.ts`
 * (siehe scripts/funktion-importe.mjs).
 */

import { BESTAETIGUNG_WARTET_SATZ, anlassMerkmal, anlassMitNotiz } from './anlass.ts'
import type { Anlassart } from './anlass.ts'
import { merkmaleText } from './artikelname.ts'
import {
  BARGELD_LEER, BARGELD_TITEL, FEIER_MARKE, PAUSCHALEN_TITEL, UEBERGABE_NEGATIV_SATZ, bargeldbeschriftung,
} from './bargeldtext.ts'
import type { Bargeldtyp, Entnahmezweck } from './bargeldtext.ts'
import {
  formatiereDatum, formatiereTagMitWochentag, formatiereUhrzeit, formatiereZeitpunkt, heuteBerlin, monatName,
} from './datetime.ts'
import { formatCent, unterschiedText } from './money.ts'
import {
  BEZAHLQUELLE_NAME, MONAT_KOPF_ABRECHNUNGEN, MONAT_KOPF_EINKAEUFE_V5, MONAT_KOPF_LIEFERUNGEN, MONAT_KOPF_PAUSCHALEN,
  MONAT_LEER_ABRECHNUNGEN, MONAT_LEER_LIEFERUNGEN, MONAT_LEER_PAUSCHALEN, MONAT_SUMMEN_EINKAEUFE_V5, berichtDatenAusRoh,
  berichtHinweise, einkaeufeAbFassung5, einkaufBezahltAusText, einkaufBezahltText, einkaufHerausgegeben, einkaufLeergutText, einkaufPfandText, einkaufSaetze,
  einkaufSummeBezahltText, einkaufSummeLeergutText, einkaufSummePfandText, einkaufTresorLueckeSatz, einkaufTresorZeile,
} from './monatsbericht.ts'
import type {
  BerichtDatenRoh, MonatsberichtDaten, MonatsberichtEinkaufSummen, MonatsberichtEinkaufZeileV5,
} from './monatsbericht.ts'

// ---------------------------------------------------------------------------
// Die Formen
// ---------------------------------------------------------------------------

export type MailAnlass =
  | 'abrechnung_wartet' | 'monatsabrechnung' | 'test'
  // Die Code-Mails (Spezifikation 3.66)
  | 'startcode' | 'ruecksetzcode' | 'adresse_bestaetigen' | 'passwort_geaendert' | 'adresse_geaendert'

/** Ein Element der Antwort von public.mail_abholen. */
export interface AbgeholteMail {
  id: string
  anlass: MailAnlass
  adresse: string
  versuch: number
  daten: unknown
}

/** Ein Baustein des PDF-Blatts. Die PDF-Schicht kennt nur diese drei. */
export type Teil =
  | { art: 'paar'; name: string; wert: string }
  | { art: 'satz'; text: string }
  | { art: 'tabelle'; kopf: string[]; zeilen: string[][] }

export interface Blatt {
  titel: string
  unterzeilen: string[]
  abschnitte: { ueberschrift: string; teile: Teil[] }[]
}

export interface Mailinhalt {
  betreff: string
  /** Absaetze, getrennt durch eine Leerzeile. */
  text: string
  anhang: { dateiname: string; blatt: Blatt } | null
}

/**
 * `daten` bei abrechnung_wartet, wie private.mail_daten es liefert. Die
 * Betraege sind die korrigierten Werte aus v_kassenabschluss_stand.
 */
export interface AbrechnungRoh {
  id: string
  zeitraum_von: string
  zeitraum_bis: string
  abgeschlossen_am: string
  anlass_art?: string | null
  anlass_notiz?: string | null
  soll_cent: number
  ist_cent: number
  differenz_cent: number
  uebergabe_cent: number
  wechselgeld_rest_cent: number
  korrigiert: boolean
  abgerechnet_von: string
  /** Nur, wenn beim Abrechnen jemand mitgezaehlt hat. */
  mitgezaehlt_von?: string | null
}

/** Ein Eintrag aus private.abschluss_bargeld_liste. */
export interface GeldeintragRoh {
  id: string
  typ: Bargeldtyp
  betrag_cent: number
  gebucht_am: string
  uebergeben_am: string | null
  nachtraeglich: boolean
  person: string
  kommentar: string | null
  zweck: Entnahmezweck | null
  /**
   * Nur bei einer Pauschale (Spez 3.52), reine Angabe. Ein Datenstand vor
   * 3.52 liefert den Schluessel nicht; er gilt dann als nicht vorhanden.
   */
  feier_am: string | null
}

export interface AbrechnungDatenRoh {
  abrechnung: AbrechnungRoh
  geldeintraege: GeldeintragRoh[]
}

export interface MonatsabrechnungDatenRoh {
  monatsabrechnung: {
    id: string
    /** '2026-11' */
    monat: string
    version: number
    erstellt_am: string
    begruendung: string | null
    bericht_daten: BerichtDatenRoh
  }
}

export interface TestDatenRoh {
  test: { angelegt_am: string }
}

/** `daten` bei startcode: ohne Anmeldenamen (Spezifikation 3.66, 5.1 a). */
export interface StartcodeDatenRoh {
  code: { code: string; gueltig_bis: string }
}

/** `daten` bei ruecksetzcode: mit dem Namen, den die Person beim Anmelden eintippt. */
export interface RuecksetzcodeDatenRoh {
  code: { code: string; gueltig_bis: string; anmeldename: string }
}

/** `daten` bei adresse_bestaetigen: der Schluessel im Klartext, bis zum Versand. */
export interface BestaetigungDatenRoh {
  bestaetigung: { schluessel: string; gueltig_bis: string }
}

/**
 * `daten` bei passwort_geaendert und adresse_geaendert. `am` ist der
 * Zeitpunkt des Einreihens; der Anmeldename fehlt, wenn das Profil kein
 * Anmeldekonto (mehr) hat.
 */
export interface HinweisDatenRoh {
  hinweis: { am: string; anmeldename: string | null }
}

// ---------------------------------------------------------------------------
// Feste Saetze fuer die Funktion
// ---------------------------------------------------------------------------

/** Kein SMTP-Secret gesetzt: Die Zeile bleibt offen und traegt diesen Satz. */
export const POSTFACH_FEHLT = 'Das Postfach ist noch nicht eingerichtet.'
/** In dev geht nur an Adressen der Positivliste (Spezifikation 3.23). */
export const DEV_NICHT_FREIGEGEBEN = 'In dev nicht freigegeben'
/**
 * Die Botschaft jedes MailinhaltFehlers. Die Zeile zaehlt als Fehlversuch und
 * bleibt fuer „Erneut versuchen“ erreichbar; der Satz verspricht deshalb
 * nicht, dass sie nie verschickt wird.
 */
export const INHALT_UNLESBAR = 'Die Daten dieser Mail passen nicht zur Versandfunktion.'
/**
 * Die Bestaetigungsmail ohne Adresse der App (3.67): Hier scheitert nicht die
 * Funktion an der Datenbank, sondern das Secret MAIL_APP_URL fehlt. Ein
 * Redeploy hilft nicht, und „Erneut versuchen“ holt Code-Mails nicht zurueck
 * (3.66); der Satz nennt deshalb, was fehlt.
 */
export const APP_URL_FEHLT = 'Für diese Mail fehlt die Adresse der App (MAIL_APP_URL).'

/**
 * `daten` einer Zeile ist unlesbar. Die Botschaft ist der Satz fuer die
 * Liste der Mails; `stelle` nennt fuer die Fehlersuche das Feld, etwa
 * 'abrechnung.soll_cent'. Beides enthaelt nie einen Wert aus den Daten.
 * Der Satz ist INHALT_UNLESBAR, ausser fuer die Stelle 'app_url'
 * (APP_URL_FEHLT); die Versandfunktion quittiert die Botschaft unveraendert.
 */
export class MailinhaltFehler extends Error {
  readonly stelle: string

  constructor(stelle: string) {
    super(stelle === 'app_url' ? APP_URL_FEHLT : INHALT_UNLESBAR)
    this.name = 'MailinhaltFehler'
    this.stelle = stelle
  }
}

// ---------------------------------------------------------------------------
// Pruefen der Rohform
// ---------------------------------------------------------------------------

type Objekt = Record<string, unknown>

function istObjekt(wert: unknown): wert is Objekt {
  return typeof wert === 'object' && wert !== null && !Array.isArray(wert)
}

function objekt(wert: unknown, stelle: string): Objekt {
  if (!istObjekt(wert)) throw new MailinhaltFehler(stelle)
  return wert
}

function liste(wert: unknown, stelle: string): unknown[] {
  if (!Array.isArray(wert)) throw new MailinhaltFehler(stelle)
  return wert
}

function zeichenkette(o: Objekt, feld: string, stelle: string): string {
  const wert = o[feld]
  if (typeof wert !== 'string') throw new MailinhaltFehler(`${stelle}.${feld}`)
  return wert
}

/** Fehlt das Feld oder ist es null, gilt es als nicht vorhanden. */
function textOderNichts(o: Objekt, feld: string, stelle: string): string | null {
  const wert = o[feld]
  if (wert === undefined || wert === null) return null
  if (typeof wert !== 'string') throw new MailinhaltFehler(`${stelle}.${feld}`)
  return wert
}

function cent(o: Objekt, feld: string, stelle: string): number {
  const wert = o[feld]
  if (typeof wert !== 'number' || !Number.isInteger(wert)) throw new MailinhaltFehler(`${stelle}.${feld}`)
  return wert
}

/**
 * Ein Betrag, der null sein darf ("nicht eingetragen", "Summe mit Luecke"),
 * dessen Schluessel aber dastehen muss. Anders als textOderNichts gilt ein
 * FEHLENDER Schluessel hier als unlesbar: jsonb_build_object schreibt jeden
 * Schluessel, auch mit null. Fehlt er doch, passt die Funktion nicht zur
 * Datenbank, und ein Fehlversuch ist ehrlicher als ein „nicht eingetragen“,
 * das der Bericht nie behauptet hat.
 */
function centOderNichts(o: Objekt, feld: string, stelle: string): number | null {
  if (o[feld] === null) return null
  return cent(o, feld, stelle)
}

function wahrheit(o: Objekt, feld: string, stelle: string): boolean {
  const wert = o[feld]
  if (typeof wert !== 'boolean') throw new MailinhaltFehler(`${stelle}.${feld}`)
  return wert
}

/** Ein timestamptz-Text, der sich lesen laesst; sonst stuende „unbekannt“ im Betreff. */
function zeitpunkt(o: Objekt, feld: string, stelle: string): string {
  const wert = zeichenkette(o, feld, stelle)
  if (Number.isNaN(new Date(wert).getTime())) throw new MailinhaltFehler(`${stelle}.${feld}`)
  return wert
}

function zeitpunktOderNichts(o: Objekt, feld: string, stelle: string): string | null {
  return o[feld] === null || o[feld] === undefined ? null : zeitpunkt(o, feld, stelle)
}

const ANLASSARTEN: readonly Anlassart[] = ['betrieb', 'probelauf', 'schulung', 'unbekannt']
// Eine eigene Liste, anders als beim Zweck: Ein unbekannter Typ wuerde von
// bargeldbeschriftung als „Trinkgeld“ beschriftet. Seit 3.52 vier Werte.
const BARGELDTYPEN: readonly Bargeldtyp[] = ['einlage', 'entnahme', 'trinkgeld', 'pauschale']

/**
 * Der Zweck einer Entnahme: null, wenn keiner da ist; sonst der Text, wie er
 * kommt. KEINE ZWEITE LISTE NEBEN ENTNAHMEZWECKE: Ein neuer Enum-Wert, den
 * dieser Stand nicht kennt, macht die Mail nicht unlesbar, sondern steht als
 * Rohwert da, wie die App ihn zeigt (zweckText faellt auf ihn zurueck). Der
 * Typ ist an dieser einen Stelle eine Behauptung; zweckText faengt sie ab.
 */
function zweckOderNichts(o: Objekt, stelle: string): Entnahmezweck | null {
  const zweck = textOderNichts(o, 'zweck', stelle)
  return zweck === null ? null : (zweck as Entnahmezweck)
}

/**
 * Ein unbekannter Wert gilt als nicht vorhanden, wie in berichtDatenAusRoh:
 * Durchgereicht zeigte anlassMitNotiz „undefined“.
 */
function anlassart(o: Objekt): Anlassart | null {
  return ANLASSARTEN.find((a) => a === o.anlass_art) ?? null
}

/** Die gepruefte Abrechnung: Zusatzfelder sind gelesen oder null, nie undefined. */
type GepruefteAbrechnung = Omit<AbrechnungRoh, 'anlass_art' | 'anlass_notiz' | 'mitgezaehlt_von'> & {
  anlass_art: Anlassart | null
  anlass_notiz: string | null
  mitgezaehlt_von: string | null
}

function abrechnungAusRoh(wert: unknown): { abrechnung: GepruefteAbrechnung; geldeintraege: GeldeintragRoh[] } {
  const daten = objekt(wert, 'daten')
  const a = objekt(daten.abrechnung, 'abrechnung')
  const s = 'abrechnung'
  const abrechnung: GepruefteAbrechnung = {
    id: zeichenkette(a, 'id', s),
    zeitraum_von: zeitpunkt(a, 'zeitraum_von', s),
    zeitraum_bis: zeitpunkt(a, 'zeitraum_bis', s),
    abgeschlossen_am: zeitpunkt(a, 'abgeschlossen_am', s),
    anlass_art: anlassart(a),
    anlass_notiz: textOderNichts(a, 'anlass_notiz', s),
    soll_cent: cent(a, 'soll_cent', s),
    ist_cent: cent(a, 'ist_cent', s),
    differenz_cent: cent(a, 'differenz_cent', s),
    uebergabe_cent: cent(a, 'uebergabe_cent', s),
    wechselgeld_rest_cent: cent(a, 'wechselgeld_rest_cent', s),
    korrigiert: wahrheit(a, 'korrigiert', s),
    abgerechnet_von: zeichenkette(a, 'abgerechnet_von', s),
    mitgezaehlt_von: textOderNichts(a, 'mitgezaehlt_von', s),
  }
  const geldeintraege = liste(daten.geldeintraege, 'geldeintraege').map((roh, i): GeldeintragRoh => {
    const stelle = `geldeintraege[${String(i)}]`
    const g = objekt(roh, stelle)
    const typ = BARGELDTYPEN.find((t) => t === g.typ)
    if (typ === undefined) throw new MailinhaltFehler(`${stelle}.typ`)
    return {
      id: zeichenkette(g, 'id', stelle),
      typ,
      betrag_cent: cent(g, 'betrag_cent', stelle),
      gebucht_am: zeitpunkt(g, 'gebucht_am', stelle),
      uebergeben_am: zeitpunktOderNichts(g, 'uebergeben_am', stelle),
      nachtraeglich: wahrheit(g, 'nachtraeglich', stelle),
      person: zeichenkette(g, 'person', stelle),
      kommentar: textOderNichts(g, 'kommentar', stelle),
      zweck: zweckOderNichts(g, stelle),
      feier_am: zeitpunktOderNichts(g, 'feier_am', stelle),
    }
  })
  return { abrechnung, geldeintraege }
}

interface Monatsabrechnung {
  monat: string
  version: number
  erstelltAm: string
  begruendung: string | null
  bericht: MonatsberichtDaten
}

/** Die Zaehler in bericht_daten.einkaeufe_summen: ganze Zahlen, nie null. */
const EINKAUF_ZAEHLER = ['anzahl', 'ware_cent', 'pfand_unvollstaendig', 'leergut_fehlt', 'bezahlt_unbekannt', 'ohne_bezahlt_aus'] as const
/** Die Summen daneben: ganze Zahl oder null (eine Summe mit Luecke). */
const EINKAUF_SUMMEN = ['pfand_cent', 'leergut_cent', 'bezahlt_cent', 'bezahlt_kasse_cent', 'bezahlt_tresor_cent'] as const

/**
 * Die Einkaeufe ab Fassung 5 (Spez 3.80), am Rohobjekt geprueft. NOETIG, WEIL
 * DAS MODELL NIE WIRFT: berichtDatenAusRoh liest einen fehlenden Betrag als
 * null, einen fremden „Bezahlt aus“ als fehlend und unlesbare Summen als
 * einkaeufeSummen null, damit die Seite nicht abstuerzt. Fuer die Mail hiesse
 * das ein Blatt, das still auf drei Spalten zurueckfaellt oder „nicht
 * eingetragen“ behauptet. Hier wird daraus ein Fehlversuch (INHALT_UNLESBAR),
 * und nach einem Redeploy holt „Erneut versuchen“ die Mail zurueck.
 *
 * Geprueft wird dieselbe Form, die das Modell liest: je Zeile drei Betraege
 * (Zahl oder null, Schluessel vorhanden), pfand_unvollstaendig als
 * Wahrheitswert, bezahlt_aus null oder ein Schluessel von BEZAHLQUELLE_NAME
 * (keine zweite Liste); dazu die elf Werte von private.einkauf_summen (dort
 * ist pfand_unvollstaendig eine ZAHL) und entnahmen_einkauf_cent, 0 gilt.
 */
function einkaeufeFassung5Pruefen(roh: Objekt, stelle: string): void {
  liste(roh.wareneingaenge, `${stelle}.wareneingaenge`).forEach((eintrag, i) => {
    const st = `${stelle}.wareneingaenge[${String(i)}]`
    const w = objekt(eintrag, st)
    centOderNichts(w, 'pfand_cent', st)
    wahrheit(w, 'pfand_unvollstaendig', st)
    centOderNichts(w, 'leergut_cent', st)
    centOderNichts(w, 'bezahlt_cent', st)
    const quelle = w.bezahlt_aus
    if (quelle !== null && !(typeof quelle === 'string' && Object.hasOwn(BEZAHLQUELLE_NAME, quelle))) {
      throw new MailinhaltFehler(`${st}.bezahlt_aus`)
    }
  })
  const summenStelle = `${stelle}.einkaeufe_summen`
  const summen = objekt(roh.einkaeufe_summen, summenStelle)
  for (const feld of EINKAUF_ZAEHLER) cent(summen, feld, summenStelle)
  for (const feld of EINKAUF_SUMMEN) centOderNichts(summen, feld, summenStelle)
  cent(roh, 'entnahmen_einkauf_cent', stelle)
}

function monatsabrechnungAusRoh(wert: unknown): Monatsabrechnung {
  const daten = objekt(wert, 'daten')
  const s = 'monatsabrechnung'
  const m = objekt(daten.monatsabrechnung, s)
  const monat = zeichenkette(m, 'monat', s)
  // Der Dateiname traegt die Kennung; nur '2026-11' ist eine.
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monat)) throw new MailinhaltFehler(`${s}.monat`)
  const version = cent(m, 'version', s)
  if (version < 1) throw new MailinhaltFehler(`${s}.version`)
  const roh = objekt(m.bericht_daten, `${s}.bericht_daten`)
  // An der Fassung haengen die Weichen des Modells und die Pruefung darunter.
  // Eine ganze Zahl, damit beide dieselbe Antwort geben: "5" waere fuer
  // berichtDatenAusRoh (`>= 5`) Fassung 5, fuer einen Typvergleich nicht.
  const fassung = cent(roh, 'schema_version', `${s}.bericht_daten`)
  // VOR der Abbildung: Sie meldete eine Luecke sonst erst in der Konsole und
  // liesse sie dann als „nicht eingetragen“ stehen.
  if (fassung >= 5) einkaeufeFassung5Pruefen(roh, `${s}.bericht_daten`)
  // berichtDatenAusRoh prueft nicht, es bildet ab. Fehlt eine Liste, wirft
  // es einen TypeError; hier wird daraus der Fehler dieses Moduls, damit die
  // Funktion nur eine Art von Unlesbarkeit kennt.
  let bericht: MonatsberichtDaten
  try {
    bericht = berichtDatenAusRoh(roh as unknown as BerichtDatenRoh)
  } catch {
    throw new MailinhaltFehler(`${s}.bericht_daten`)
  }
  // Was das Blatt als Text unveraendert setzt, muss Text sein. Die Betraege
  // bis Fassung 4 und die Zeitpunkte brauchen das nicht: formatCent und
  // formatiereZeitpunkt sagen bei einem fehlenden Wert „unbekannt“. Die
  // Einkaufsbetraege ab Fassung 5 hat einkaeufeFassung5Pruefen gelesen, denn
  // dort hiesse ein fehlender Wert „nicht eingetragen“ oder „unvollständig“.
  if (!Array.isArray(bericht.hinweise) || !bericht.hinweise.every((h) => typeof h === 'string')) {
    throw new MailinhaltFehler(`${s}.bericht_daten.hinweise`)
  }
  if (!bericht.wareneingaenge.every((w) => typeof w.lieferantBezeichnung === 'string')) {
    throw new MailinhaltFehler(`${s}.bericht_daten.wareneingaenge`)
  }
  // Ab Fassung 5 muss die Weiche das Blatt mit sieben Spalten waehlen. Nach
  // einkaeufeFassung5Pruefen kann sie hier nicht null sein (Summen und Betraege
  // jeder Zeile sind gelesen); waere sie es doch, wird daraus ein Fehlversuch
  // statt eines Blatts, das still auf drei Spalten zurueckfaellt.
  if (fassung >= 5 && einkaeufeAbFassung5(bericht) === null) {
    throw new MailinhaltFehler(`${s}.bericht_daten.wareneingaenge`)
  }
  if (!bericht.pauschalen.every((p) => typeof p.person === 'string' && (p.kommentar === null || typeof p.kommentar === 'string'))) {
    throw new MailinhaltFehler(`${s}.bericht_daten.pauschalen`)
  }
  return {
    monat,
    version,
    erstelltAm: zeitpunkt(m, 'erstellt_am', s),
    begruendung: textOderNichts(m, 'begruendung', s),
    bericht,
  }
}

function testAusRoh(wert: unknown): { angelegtAm: string } {
  const daten = objekt(wert, 'daten')
  const t = objekt(daten.test, 'test')
  return { angelegtAm: zeitpunkt(t, 'angelegt_am', 'test') }
}

/**
 * Der Code aus passwort_ruecksetzung: genau acht Ziffern. Alles andere
 * stuende falsch im Link und in der Zeile, die jemand abtippt.
 */
function codeAusRoh(wert: unknown, mitAnmeldename: boolean): { code: string; gueltigBis: string; anmeldename: string | null } {
  const daten = objekt(wert, 'daten')
  const s = 'code'
  const c = objekt(daten.code, s)
  const code = zeichenkette(c, 'code', s)
  if (!/^\d{8}$/.test(code)) throw new MailinhaltFehler(`${s}.code`)
  let anmeldename: string | null = null
  if (mitAnmeldename) {
    anmeldename = zeichenkette(c, 'anmeldename', s)
    if (anmeldename.trim() === '') throw new MailinhaltFehler(`${s}.anmeldename`)
  }
  return { code, gueltigBis: zeitpunkt(c, 'gueltig_bis', s), anmeldename }
}

/** Der Schluessel aus private.adresse_bestaetigung: 64 kleine Hexzeichen. */
function bestaetigungAusRoh(wert: unknown): { schluessel: string; gueltigBis: string } {
  const daten = objekt(wert, 'daten')
  const s = 'bestaetigung'
  const b = objekt(daten.bestaetigung, s)
  const schluessel = zeichenkette(b, 'schluessel', s)
  if (!/^[0-9a-f]{64}$/.test(schluessel)) throw new MailinhaltFehler(`${s}.schluessel`)
  return { schluessel, gueltigBis: zeitpunkt(b, 'gueltig_bis', s) }
}

function hinweisAusRoh(wert: unknown): { am: string; anmeldename: string | null } {
  const daten = objekt(wert, 'daten')
  const s = 'hinweis'
  const h = objekt(daten.hinweis, s)
  const anmeldename = textOderNichts(h, 'anmeldename', s)
  return { am: zeitpunkt(h, 'am', s), anmeldename: anmeldename === null || anmeldename.trim() === '' ? null : anmeldename }
}

// ---------------------------------------------------------------------------
// Die Mail
// ---------------------------------------------------------------------------

const FUSSZEILE = 'Diese Mail kommt von der Scheunenkasse. „E-Mails empfangen“ schaltet ein Admin unter „Nutzer“ ab.'

/** Link und Fusszeile hinter jedem Text; ohne Adresse der App kein Link. */
function mailtext(absaetze: string[], appUrl: string | null): string {
  const url = appUrl === null ? '' : appUrl.trim()
  return [...absaetze, ...(url === '' ? [] : [`Zur App: ${url}`]), FUSSZEILE].join('\n\n')
}

/**
 * Die Fusszeile der Code-Mails (Spezifikation 3.66). Der Schalter „E-Mails
 * empfangen“ gilt fuer sie nicht; ihn zu nennen waere falsch.
 */
export const FUSSZEILE_CODE = 'Diese Mail kommt von der Scheunenkasse. Du hast das nicht angefordert? Dann kannst du sie ignorieren.'

/**
 * Die Fusszeile der beiden Hinweise (Passwort, Adresse geaendert). Sie zaehlen
 * zu den Code-Mails, sagen aber nicht „ignorieren“: Ihr Warnsatz verlangt
 * das Gegenteil.
 */
export const FUSSZEILE_HINWEIS = 'Diese Mail kommt von der Scheunenkasse.'

const WARNSATZ = 'Warst du das nicht? Dann sag bitte sofort einem Admin Bescheid.'

/** Die Adresse der App ohne Leerraum; null, wenn keine da ist. */
function appAdresse(appUrl: string | null): string | null {
  const url = appUrl === null ? '' : appUrl.trim()
  return url === '' ? null : url
}

/** Absaetze mit eigener Fusszeile; `null` faellt weg (etwa der Link ohne Adresse der App). */
function codeMailtext(absaetze: (string | null)[], fusszeile: string): string {
  return [...absaetze.filter((a): a is string => a !== null), fusszeile].join('\n\n')
}

/** Der Code als Zeile zum Abtippen, darunter die Gueltigkeit (eine Stunde: die Uhrzeit genuegt). */
function codeZeilen(code: string, gueltigBis: string): string {
  return `Dein Code: ${code.slice(0, 4)} ${code.slice(4)}\nEr gilt bis ${formatiereUhrzeit(gueltigBis)} Uhr.`
}

function paar(name: string, wert: string): Teil {
  return { art: 'paar', name, wert }
}

function satz(text: string): Teil {
  return { art: 'satz', text }
}

function zeitraum(von: string, bis: string): string {
  return `${formatiereZeitpunkt(von)} bis ${formatiereZeitpunkt(bis)}`
}

/**
 * Eine Zeile der Einkaufstabelle ab Fassung 5, in der Spaltenfolge von
 * MONAT_KOPF_EINKAEUFE_V5 (Einkaufstag zuerst und mit Wochentag, wie in der
 * Woche und auf der Druckseite; bis Fassung 4 stand das Geschaeft vorn, das
 * Datum ohne Wochentag). Jede Betragszelle kommt aus einem Texthelfer des
 * Modells, der null VOR formatCent uebersetzt. Die Betraege traegt die Zeile
 * laut Typ: Sie kommt aus der Weiche einkaeufeAbFassung5.
 */
function einkaufZeileFassung5(w: MonatsberichtEinkaufZeileV5): string[] {
  const e = w.betraege
  return [
    formatiereTagMitWochentag(w.lieferdatum),
    w.lieferantBezeichnung,
    formatCent(w.summeCent),
    einkaufPfandText(e),
    einkaufLeergutText(e),
    einkaufBezahltText(e),
    einkaufBezahltAusText(e),
  ]
}

/**
 * Der Abschnitt „Einkäufe“ ab Fassung 5 (Spez 3.80): Tabelle mit sieben
 * Spalten, die Summen, dann die Saetze der Wochenuebersicht. Ohne Einkauf der
 * Leersatz wie bisher und dahinter nur die Saetze ohne Einkauf (gebucht und
 * Abweichung, sobald etwas als „Entnommen · Einkauf“ gebucht ist).
 * `summen` und `zeilen` sind das Ergebnis der Weiche einkaeufeAbFassung5.
 *
 * DIE SUMMEN ALS PAARE: Das Blatt kennt keine Fusszeile einer Tabelle, und
 * eine letzte Tabellenzeile laese sich wie ein Einkauf. Deshalb dieselbe
 * Summenzeile wie am Bildschirm (Warenwert, Pfand, Leergut, Bezahlt; „Bezahlt
 * aus“ hat keine Summe), jede Zelle als Paar „Summe <Spaltenwort>“. Die
 * Namen kommen aus MONAT_SUMMEN_EINKAEUFE_V5 in src/lib/monatsbericht.ts, wo
 * ein Test sie an MONAT_KOPF_EINKAEUFE_V5 haelt; „Summe“ davor, weil ein
 * blosses Spaltenwort unter der Tabelle sich wie eine weitere Zeile laese.
 */
function einkaeufeFassung5(
  b: MonatsberichtDaten,
  { summen, zeilen }: { summen: MonatsberichtEinkaufSummen; zeilen: MonatsberichtEinkaufZeileV5[] },
): Teil[] {
  const mitEinkaeufen = zeilen.length > 0
  const herausgegeben = einkaufHerausgegeben(zeilen.map((w) => w.betraege))
  const saetze = einkaufSaetze(summen, b.entnahmenEinkaufCent, mitEinkaeufen, herausgegeben).map(satz)
  if (!mitEinkaeufen) return [satz(MONAT_LEER_LIEFERUNGEN), ...saetze]
  // In der Folge von MONAT_SUMMEN_EINKAEUFE_V5: Warenwert, Pfand, Leergut, Bezahlt.
  const summenwerte = [
    formatCent(summen.wareCent),
    einkaufSummePfandText(summen),
    einkaufSummeLeergutText(summen),
    einkaufSummeBezahltText(summen),
  ]
  const summenpaare = MONAT_SUMMEN_EINKAEUFE_V5.flatMap((name, i): Teil[] => {
    const wert = summenwerte[i]
    return wert === undefined ? [] : [paar(name, wert)]
  })
  return [
    { art: 'tabelle', kopf: [...MONAT_KOPF_EINKAEUFE_V5], zeilen: zeilen.map(einkaufZeileFassung5) },
    ...summenpaare,
    ...saetze,
  ]
}

function abrechnungsmail(daten: unknown, appUrl: string | null): Mailinhalt {
  const { abrechnung: a, geldeintraege } = abrechnungAusRoh(daten)
  const anlass = anlassMerkmal(a.anlass_art, a.anlass_notiz)

  const text = mailtext([
    'Eine Abrechnung wartet auf Bestätigung.',
    `Abgerechnet am ${formatiereDatum(a.abgeschlossen_am)} um ${formatiereUhrzeit(a.abgeschlossen_am)}. ${unterschiedText(a.differenz_cent)}.`,
    ...(anlass === '' ? [] : [`Wofür: ${anlass}`]),
    'Bestätigt wird in der App unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.',
    'Die Abrechnung hängt als PDF an.',
  ], appUrl)

  const zahlen: Teil[] = [
    paar('Erwartet', formatCent(a.soll_cent)),
    paar('Gezählt', formatCent(a.ist_cent)),
    paar('Unterschied', unterschiedText(a.differenz_cent)),
    paar('Bleibt als Wechselgeld in der Kasse', formatCent(a.wechselgeld_rest_cent)),
    paar('In den Tresor', formatCent(a.uebergabe_cent)),
    ...(a.uebergabe_cent < 0 ? [satz(UEBERGABE_NEGATIV_SATZ)] : []),
  ]

  const angaben: Teil[] = [
    ...(a.anlass_art === null ? [] : [paar('Wofür', anlassMitNotiz(a.anlass_art, a.anlass_notiz))]),
    paar('Abgerechnet von', a.abgerechnet_von),
    ...(a.mitgezaehlt_von === null ? [] : [paar('Mitgezählt von', a.mitgezaehlt_von)]),
    ...(a.korrigiert ? [satz('Die Abrechnung wurde korrigiert. Die Zahlen oben zeigen den korrigierten Stand.')] : []),
  ]

  // Wie die Bargeldliste der Abrechnungsseite: Buchungszeit, dazu der
  // Uebergabezeitpunkt, wenn er ein anderer ist, „nachgetragen“ und bei einer
  // Pauschale das Datum der Feier.
  const bargeld: Teil[] = geldeintraege.length === 0
    ? [satz(BARGELD_LEER)]
    : [{
        art: 'tabelle',
        kopf: ['Zeit', 'Was', 'Betrag', 'Wer', 'Kommentar'],
        zeilen: geldeintraege.map((g) => [
          [
            formatiereZeitpunkt(g.gebucht_am),
            ...(g.uebergeben_am !== null && g.uebergeben_am !== g.gebucht_am
              ? [`übergeben am ${formatiereZeitpunkt(g.uebergeben_am)}`]
              : []),
            ...(g.nachtraeglich ? ['nachgetragen'] : []),
            ...(g.feier_am !== null ? [`${FEIER_MARKE} ${formatiereZeitpunkt(g.feier_am)}`] : []),
          ].join(' · '),
          bargeldbeschriftung({ typ: g.typ, uebergebenAm: g.uebergeben_am, zweck: g.zweck }),
          formatCent(g.betrag_cent),
          g.person,
          g.kommentar ?? '',
        ]),
      }]

  const titel = `Abrechnung vom ${formatiereZeitpunkt(a.abgeschlossen_am)}`
  return {
    betreff: `${titel} wartet auf Bestätigung`,
    text,
    anhang: {
      dateiname: `Abrechnung-${heuteBerlin(new Date(a.abgeschlossen_am))}.pdf`,
      blatt: {
        titel,
        unterzeilen: [`Zeitraum: ${zeitraum(a.zeitraum_von, a.zeitraum_bis)}`, BESTAETIGUNG_WARTET_SATZ],
        abschnitte: [
          { ueberschrift: 'Zahlen', teile: zahlen },
          { ueberschrift: 'Angaben', teile: angaben },
          { ueberschrift: BARGELD_TITEL, teile: bargeld },
        ],
      },
    },
  }
}

function monatsmail(daten: unknown, appUrl: string | null): Mailinhalt {
  const m = monatsabrechnungAusRoh(daten)
  const b = m.bericht
  const name = monatName(m.monat)
  const stand = formatiereZeitpunkt(m.erstelltAm)
  const neu = m.version > 1

  const text = mailtext([
    `Die Monatsabrechnung ${name} liegt vor, Stand vom ${stand}.`,
    // Ohne Begruendung: Sie steht im PDF.
    ...(neu ? ['Sie wurde neu erzeugt.'] : []),
    'Die Monatsabrechnung hängt als PDF an.',
  ], appUrl)

  const begruendung = m.begruendung === null ? '' : m.begruendung.trim()
  const hinweise = berichtHinweise(b)

  // Die Pauschalen erst ab Fassung 4 (null davor), dann aber auch bei 0: Der
  // Bericht kannte sie und sagt, dass keine gebucht wurde.
  const mitPauschale = b.pauschaleSummeCent !== null

  // Die Einkaufszahlen erst ab Fassung 5 (Spez 3.80). Die Weiche ist
  // einkaeufeAbFassung5, an jeder Stelle dieselbe, nicht die Fassung: Bis
  // Fassung 4 ist sie null, und das Blatt bleibt, wie es war, ohne „nicht
  // eingetragen“ und ohne 0,00.
  const v5 = einkaeufeAbFassung5(b)
  // Geld, das fuer Einkaeufe aus dem Tresor HERAUS ging, kein Teil dessen, was
  // hineinging: deshalb ein eigener Satz mit eigenem Titel statt eines „davon“
  // und kein fettes Paar. null bis Fassung 4, ohne Einkauf und wenn kein
  // Einkauf „Bezahlt aus“ traegt (einkaufTresorZeile). Fehlt es bei einem Teil,
  // ist die Zeile eine Teilsumme, und der Satz direkt darunter sagt es.
  const tresorZeile = einkaufTresorZeile(v5?.summen ?? null)
  const tresorLuecke = einkaufTresorLueckeSatz(v5?.summen ?? null)

  const summen: Teil[] = [
    paar('Umsatz gesamt', formatCent(b.umsatzGesamtCent)),
    paar('Verdienst gesamt', `${formatCent(b.rohertragGesamtCent)}${b.rohertragGesamtUnvollstaendig ? ' (unvollständig)' : ''}`),
    ...(mitPauschale ? [paar(PAUSCHALEN_TITEL, formatCent(b.pauschaleSummeCent))] : []),
    paar('Bei der Abrechnung in den Tresor', formatCent(b.uebergabeAbschlussCent)),
    paar('Zwischendurch in den Tresor', formatCent(b.uebergabeZwischenCent)),
    paar('Insgesamt in den Tresor', formatCent(b.uebergabeSummeCent)),
    ...(tresorZeile === null ? [] : [satz(tresorZeile)]),
    ...(tresorLuecke === null ? [] : [satz(tresorLuecke)]),
  ]

  const abrechnungen: Teil[] = b.kassenabschluesse.length === 0
    ? [satz(MONAT_LEER_ABRECHNUNGEN)]
    : [{
        art: 'tabelle',
        kopf: [...MONAT_KOPF_ABRECHNUNGEN],
        zeilen: b.kassenabschluesse.map((k) => [
          zeitraum(k.zeitraumVon, k.zeitraumBis),
          formatCent(k.sollCent),
          formatCent(k.istCent),
          formatCent(k.differenzCent),
          formatCent(k.uebergabeCent),
          merkmaleText(k, anlassMerkmal(k.anlassArt, k.anlassNotiz)),
        ]),
      }]

  const pauschalen: Teil[] = b.pauschalen.length === 0
    ? [satz(MONAT_LEER_PAUSCHALEN)]
    : [{
        art: 'tabelle',
        kopf: [...MONAT_KOPF_PAUSCHALEN],
        zeilen: b.pauschalen.map((p) => [
          formatiereZeitpunkt(p.gebuchtAm),
          formatiereZeitpunkt(p.feierAm),
          formatCent(p.betragCent),
          p.person,
          p.kommentar ?? '',
        ]),
      }]

  const lieferungen: Teil[] = v5 !== null
    ? einkaeufeFassung5(b, v5)
    : b.wareneingaenge.length === 0
      ? [satz(MONAT_LEER_LIEFERUNGEN)]
      : [{
          art: 'tabelle',
          kopf: [...MONAT_KOPF_LIEFERUNGEN],
          zeilen: b.wareneingaenge.map((w) => [w.lieferantBezeichnung, formatiereDatum(w.lieferdatum), formatCent(w.summeCent)]),
        }]

  return {
    betreff: neu ? `Monatsabrechnung ${name} wurde neu erzeugt` : `Monatsabrechnung ${name} liegt vor`,
    text,
    anhang: {
      dateiname: `Monatsabrechnung-${m.monat}${neu ? `-${String(m.version)}` : ''}.pdf`,
      blatt: {
        titel: `Monatsabrechnung ${name}, Stand vom ${stand}`,
        unterzeilen: [
          `Zeitraum: ${zeitraum(b.zeitraumVon, b.zeitraumBis)}`,
          ...(begruendung === '' ? [] : [`Begründung der Neuerzeugung: ${begruendung}`]),
        ],
        abschnitte: [
          ...(hinweise.length === 0 ? [] : [{ ueberschrift: 'Hinweise', teile: hinweise.map(satz) }]),
          { ueberschrift: 'Summen', teile: summen },
          { ueberschrift: 'Abrechnungen', teile: abrechnungen },
          ...(mitPauschale ? [{ ueberschrift: PAUSCHALEN_TITEL, teile: pauschalen }] : []),
          { ueberschrift: 'Einkäufe', teile: lieferungen },
        ],
      },
    },
  }
}

function testmail(daten: unknown, appUrl: string | null): Mailinhalt {
  const { angelegtAm } = testAusRoh(daten)
  return {
    betreff: 'Testmail der Scheunenkasse',
    text: mailtext([
      `Die Einrichtung der Mails funktioniert. Diese Testmail wurde am ${formatiereDatum(angelegtAm)} um ${formatiereUhrzeit(angelegtAm)} angefordert.`,
    ], appUrl),
    anhang: null,
  }
}

// Der Code steht nur im Fragment (#...): Es geht nie an einen Server und
// landet in keinem Zugriffsprotokoll.

function startcodemail(daten: unknown, appUrl: string | null): Mailinhalt {
  // Ohne Anmeldenamen, auch wenn die Daten einen truegen: Bei einer
  // vertippten Adresse haette der Fremde sonst Code und Namen (5.1 a).
  const { code, gueltigBis } = codeAusRoh(daten, false)
  const url = appAdresse(appUrl)
  return {
    betreff: 'Dein Zugang zur Scheunenkasse',
    text: codeMailtext([
      'Für dich wurde ein Zugang angelegt. Leg jetzt dein Passwort fest:',
      url === null ? null : `${url}/passwort-neu#code=${code}`,
      codeZeilen(code, gueltigBis),
      // Woher der Name kommt, ohne ihn zu nennen (3.67): Wer die Mail liest,
      // soll nicht raten muessen, und ein Fremder bekommt ihn weiterhin nicht.
      'Deinen Anmeldenamen sagt dir der Admin, der deinen Zugang angelegt hat.',
    ], FUSSZEILE_CODE),
    anhang: null,
  }
}

function ruecksetzcodemail(daten: unknown, appUrl: string | null): Mailinhalt {
  const { code, gueltigBis, anmeldename } = codeAusRoh(daten, true)
  const name = anmeldename ?? ''
  const url = appAdresse(appUrl)
  return {
    betreff: 'Dein Code für ein neues Passwort',
    text: codeMailtext([
      'Für dein Konto wurde ein neues Passwort angefordert. Leg es hier fest:',
      `Dein Anmeldename: ${name}`,
      url === null ? null : `${url}/passwort-neu#name=${encodeURIComponent(name)}&code=${code}`,
      codeZeilen(code, gueltigBis),
    ], FUSSZEILE_CODE),
    anhang: null,
  }
}

function bestaetigungsmail(daten: unknown, appUrl: string | null): Mailinhalt {
  const { schluessel, gueltigBis } = bestaetigungAusRoh(daten)
  const url = appAdresse(appUrl)
  // Anders als bei den Code-Mails gibt es hier keinen Code zum Abtippen: Ohne
  // Link liesse sich nichts bestaetigen (3.67). Die Zeile wird deshalb zum
  // Fehlversuch, statt eine nutzlose Mail zu verschicken.
  if (url === null) throw new MailinhaltFehler('app_url')
  return {
    betreff: 'Bitte bestätige deine Adresse',
    text: codeMailtext([
      'Bitte bestätige, dass Mails der Scheunenkasse an diese Adresse gehen sollen. Öffne dazu den Link:',
      `${url}/adresse-bestaetigen#${schluessel}`,
      `Melde dich dafür mit deinem Konto an. Der Link gilt bis zum ${formatiereDatum(gueltigBis)}.`,
    ], FUSSZEILE_CODE),
    anhang: null,
  }
}

function passwortGeaendertMail(daten: unknown, appUrl: string | null): Mailinhalt {
  const { am, anmeldename } = hinweisAusRoh(daten)
  const url = appAdresse(appUrl)
  return {
    betreff: 'Dein Passwort wurde geändert',
    text: codeMailtext([
      `Dein Passwort für die Scheunenkasse wurde am ${formatiereDatum(am)} um ${formatiereUhrzeit(am)} Uhr geändert.`,
      anmeldename === null ? null : `Dein Anmeldename: ${anmeldename}`,
      WARNSATZ,
      url === null ? null : `Zur App: ${url}`,
    ], FUSSZEILE_HINWEIS),
    anhang: null,
  }
}

function adresseGeaendertMail(daten: unknown, appUrl: string | null): Mailinhalt {
  // Ohne Anmeldenamen und ohne neue Adresse: Bei Konten mit echter
  // Anmeldeadresse waere der Name selbst eine Adresse, womoeglich die neue.
  const { am } = hinweisAusRoh(daten)
  const url = appAdresse(appUrl)
  return {
    betreff: 'Deine Adresse in der Scheunenkasse wurde geändert',
    text: codeMailtext([
      `Am ${formatiereDatum(am)} um ${formatiereUhrzeit(am)} Uhr wurde deine Adresse in der Scheunenkasse geändert. Ab jetzt gehen Mails an eine andere Adresse.`,
      WARNSATZ,
      url === null ? null : `Zur App: ${url}`,
    ], FUSSZEILE_HINWEIS),
    anhang: null,
  }
}

/**
 * Betreff, Text und Anhang einer abgeholten Zeile. `appUrl` ist die Adresse
 * der App fuer den Link (Secret der Funktion); ohne sie fehlt die Linkzeile,
 * nur die Bestaetigungsmail wirft dann (3.67), weil sie ohne Link nichts taugt.
 * Wirft MailinhaltFehler, wenn `daten` nicht zur Form des Anlasses passt.
 */
export function mailinhalt(mail: AbgeholteMail, appUrl: string | null): Mailinhalt {
  switch (mail.anlass) {
    case 'abrechnung_wartet':
      return abrechnungsmail(mail.daten, appUrl)
    case 'monatsabrechnung':
      return monatsmail(mail.daten, appUrl)
    case 'test':
      return testmail(mail.daten, appUrl)
    case 'startcode':
      return startcodemail(mail.daten, appUrl)
    case 'ruecksetzcode':
      return ruecksetzcodemail(mail.daten, appUrl)
    case 'adresse_bestaetigen':
      return bestaetigungsmail(mail.daten, appUrl)
    case 'passwort_geaendert':
      return passwortGeaendertMail(mail.daten, appUrl)
    case 'adresse_geaendert':
      return adresseGeaendertMail(mail.daten, appUrl)
    default:
      // Der Typ schliesst das aus; die Datenbank koennte einen neuen Anlass
      // kennen, den dieser Stand noch nicht kennt.
      throw new MailinhaltFehler('anlass')
  }
}

// ---------------------------------------------------------------------------
// Versandfehler
// ---------------------------------------------------------------------------

const NICHT_ERREICHBAR: readonly string[] = ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS']

/**
 * Der Satz fuer einen gescheiterten SMTP-Versand (nodemailer setzt `code`
 * und `responseCode`). NIE EIN TEIL DER FEHLERMELDUNG SELBST: Dort kann der
 * Zugang zum Postfach stehen, und der Satz landet in der Liste der Mails.
 */
export function versandfehlerSatz(fehler: unknown): string {
  const code = typeof fehler === 'object' && fehler !== null && 'code' in fehler && typeof fehler.code === 'string'
    ? fehler.code
    : null
  const antwort = typeof fehler === 'object' && fehler !== null && 'responseCode' in fehler && typeof fehler.responseCode === 'number'
    ? fehler.responseCode
    : null

  if (antwort === 535 || code === 'EAUTH') return 'Das Postfach hat die Anmeldung abgelehnt.'
  if (code !== null && NICHT_ERREICHBAR.includes(code)) return 'Das Postfach ist nicht erreichbar.'
  if (antwort !== null && antwort >= 550 && antwort <= 553) return 'Das Postfach hat die Adresse abgelehnt.'
  return 'Der Versand ist gescheitert.'
}
