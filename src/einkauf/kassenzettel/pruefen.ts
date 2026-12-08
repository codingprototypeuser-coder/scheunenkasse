// Der Zustand von „Kassenzettel prüfen“ als reiner Reducer (Spez 3.17, F-74).
//
// Je Warenposten eine Wahl: Getraenk, Einheit, die Rohtexte von Anzahl, Preis
// und Packung, das Haekchen „Merken“ und das Merkmal „weggelassen“. Dazu
// Lieferant, Lieferdatum und die geladenen Zuordnungen des Lieferanten. Aus
// dem Zustand leiten reine Funktionen ab, was „Übernehmen“ sperrt, welche
// Zeilen uebernommen werden, was gemerkt wird und was der Summensatz auslaesst.
//
// Gebucht und gemerkt wird hier nichts. Die Seite ruft die Datenbank und
// reicht die Antwort als Aktion herein (zuordnungenAnwenden).
//
// EINE AKTION OHNE WIRKUNG GIBT DENSELBEN ZUSTAND ZURUECK (dieselbe Referenz):
// Sonst kippte `vonHandGeaendert` schon beim Verlassen eines Feldes, das
// nichts geaendert hat, und „Verwerfen“ fragte vor nichts zurueck.
import { leseGeldfeld } from '../../components/geldwert'
import { leseGanzzahl } from '../../lib/ganzzahl'
import { centAlsDezimal } from '../../lib/money'
import { gebindeGroesseFuer } from '../einheit'
import type { Einheit } from '../typen'
import { lieferantAusVorlage, lieferantVorschlag } from './lieferant'
import type {
  GelesenerZettel,
  GemerkteZuordnung,
  MerkAuftrag,
  MerkEintrag,
  ZettelGetraenk,
  ZettelLieferant,
  ZettelPosten,
  ZuordnungenAntwort,
} from './typen'
import { SPERRSATZ } from './uebernahme'
import type { Uebernahme, UebernahmeZeile } from './uebernahme'
import { vorlageVon } from './vorlagen'
import { einheitAusGroesse, gemerkteEinheit } from './zuordnung'

/** Die Saetze am „Übernehmen“, in der Reihenfolge, in der sie stehen. */
export const PRUEF_SATZ = Object.freeze({
  lieferant: 'Bitte ein Geschäft wählen.',
  offen: 'Bitte jede nicht zugeordnete Zeile einem Getränk zuordnen oder weglassen.',
  packung: 'Bitte bei jeder Packung die Flaschen je Packung als ganze Zahl eintragen.',
  anzahl: 'Bitte in jeder erkannten Zeile die Anzahl als ganze Zahl eintragen.',
  preis: 'Bitte in jeder erkannten Zeile den Preis eintragen.',
})

/** Die Hinweise zum Merken, wie sie die Pruefung vor „Übernehmen“ zeigt. */
export const MERK_HINWEIS = Object.freeze({
  nichtGeladen: 'Gemerkt wird diesmal nichts, weil die gemerkten Zuordnungen nicht geladen werden konnten.',
  konflikt: 'Zwei Zeilen mit gleichem Text sind verschieden zugeordnet und werden deshalb nicht gemerkt.',
})

export interface ZeilenWahl {
  nr: number                      // nr des Warenpostens, nicht sein Platz in `zeilen`
  schluessel: string | null       // Server-Schluessel aus zuordnungenAnwenden; null = noch keiner oder kein lesbarer Text
  artikelId: string | null
  weggelassen: boolean            // ein Merkmal NEBEN dem Getraenk: weglassen laesst artikelId stehen
  herkunft: 'gemerkt' | 'hand' | null
  einheit: Einheit
  einheitVonHand: boolean
  anzahlText: string
  preisText: string
  preisFehler: string | null
  packungText: string
  merken: boolean
  korrekturAngenommen: boolean
  /**
   * Der Vorschlag aus der Mengenzeile (ZettelPosten.korrektur), fest seit
   * startZustand. Er steht hier, weil `korrekturAnnehmen` nur die nr traegt
   * und der Reducer den Zettel nicht kennt.
   */
  korrektur: ZettelPosten['korrektur']
  /**
   * Der Packungsvorschlag aus dem Zeilentext (ZettelPosten.packungsvorschlag),
   * fest seit startZustand und aus demselben Grund wie `korrektur` hier: Ein
   * gemerkter Kasten an einem eingeschenkten Getraenk faellt in
   * zuordnungenAnwenden auf ihn zurueck (gemerkteEinheit, Spez 3.78).
   */
  packungsvorschlag: ZettelPosten['packungsvorschlag']
  /**
   * Weggelassen durch „Offene weglassen“ und seither nicht angefasst
   * (Task-16-Ruling 11). Die Sammelaktion ist KEINE Wahl von Hand: Eine
   * spaetere Antwort mit den Zuordnungen bewertet die Zeile neu, sonst
   * ueberschriebe das Merken beim Uebernehmen eine gespeicherte Zuordnung
   * mit „immer weglassen“, die nie zu sehen war. Wahr nur zusammen mit
   * weggelassen, ohne Getraenk und mit herkunft null.
   */
  sammelWeggelassen: boolean
}

export interface PruefZustand {
  lieferantId: string
  lieferantAusKopf: boolean
  lieferdatum: string
  datumVomZettel: boolean
  zeilen: ZeilenWahl[]            // nur Warenposten, in Zettelreihenfolge
  zuordnungen: { lieferantId: string; antwort: ZuordnungenAntwort } | null
  /** Etwas wurde von Hand geaendert; nur dann fragt „Verwerfen“ zurueck (Ruling 11). */
  vonHandGeaendert: boolean
}

export type PruefAktion =
  | { art: 'lieferantWaehlen'; lieferantId: string }
  | { art: 'lieferdatumSetzen'; datum: string }
  | { art: 'zuordnungenAnwenden'; lieferantId: string; antwort: ZuordnungenAntwort; getraenke: readonly ZettelGetraenk[] }
  /**
   * `eingeschenkt`: das gewaehlte Getraenk wird aus der Flasche eingeschenkt
   * (Spez 3.78). Der Aufrufer weiss es aus dem Getraenk; der Reducer kennt
   * die Getraenke nicht.
   */
  | { art: 'getraenkWaehlen'; nr: number; artikelId: string; einheitVorgabe: Einheit; eingeschenkt: boolean }
  | { art: 'weglassen'; nr: number }
  | { art: 'offeneWeglassen' }
  | { art: 'weggelasseneAufnehmen' }
  | { art: 'wiederAufnehmen'; nr: number }
  | { art: 'einheitSetzen'; nr: number; einheit: Einheit }
  | { art: 'anzahlText' | 'preisText' | 'packungText'; nr: number; text: string }
  | { art: 'preisFehler'; nr: number; satz: string | null }
  | { art: 'merkenUmschalten'; nr: number }
  | { art: 'korrekturAnnehmen'; nr: number }

/**
 * Der Zustand nach dem Lesen. Lieferant: der aus dem Formular, sonst der
 * eindeutige aus dem Kopf, sonst keiner. Datum: vom Zettel, sonst das aus dem
 * Formular; ob es plausibel ist, prueft SK045 beim Speichern.
 */
export function startZustand(
  zettel: GelesenerZettel,
  vorgabe: { lieferantId: string; lieferdatum: string },
  lieferanten: readonly ZettelLieferant[],
): PruefZustand {
  const vorlage = zettel.geschaeft === null ? null : vorlageVon(zettel.geschaeft)
  // E-P5: Mit erkannter Vorlage entfaellt der Vorschlag aus dem Kopf.
  const ausKopf =
    vorgabe.lieferantId !== ''
      ? null
      : vorlage !== null
        ? lieferantAusVorlage(vorlage.name, lieferanten)
        : lieferantVorschlag(zettel.kopf, lieferanten)
  return {
    lieferantId: ausKopf ?? vorgabe.lieferantId,
    lieferantAusKopf: ausKopf !== null,
    lieferdatum: zettel.datum ?? vorgabe.lieferdatum,
    datumVomZettel: zettel.datum !== null,
    zeilen: zettel.posten.filter((posten) => posten.art === 'ware').map(startWahl),
    zuordnungen: null,
    vonHandGeaendert: false,
  }
}

/** Die Anzahl, mit der eine Zeile startet: die gelesene, sonst 1. */
function startAnzahl(posten: ZettelPosten): number {
  return posten.menge === null ? 1 : posten.menge.anzahl
}

/** Der Preis, mit dem eine Zeile startet: der gelesene Einzelpreis, sonst der Zeilenbetrag. */
function startPreisCent(posten: ZettelPosten): number {
  return posten.menge === null ? posten.betragCent : posten.menge.einzelCent
}

/**
 * Steht die Zeile so da, wie sie vom Kassenzettel kam (Spez 3.42)? Dann
 * zeigt ZettelZeile den gruenen Haken „vom Kassenzettel übernommen“.
 *
 * Alles muss gelten: Das Getraenk kommt aus einer gemerkten Zuordnung (nie
 * aus einem Namensabgleich, Entscheidung A), die Zeile ist nicht
 * weggelassen, sie traegt keine Lesemarke (die KI war sicher, Anzahl mal
 * Preis ergibt den Betrag), die Einheit ist nicht von Hand gewaehlt, und
 * Anzahl und Preis stehen noch auf den Startwerten. Verglichen wird der
 * gelesene Wert der Felder, nicht ein Merker: Einen zeilenweisen Merker fuer
 * Anzahl und Preis gibt es nicht, und wer zurueckaendert, hat wieder den
 * Wert vom Bon.
 */
export function vomZettelUebernommen(wahl: ZeilenWahl, posten: ZettelPosten): boolean {
  if (wahl.herkunft !== 'gemerkt' || wahl.artikelId === null || wahl.weggelassen) return false
  if (posten.marken.length > 0 || wahl.einheitVonHand) return false
  const preis = leseGeldfeld(wahl.preisText)
  return (
    leseGanzzahl(wahl.anzahlText.trim()) === startAnzahl(posten) &&
    preis.ok &&
    preis.cent === startPreisCent(posten)
  )
}

function startWahl(posten: ZettelPosten): ZeilenWahl {
  return {
    nr: posten.nr,
    schluessel: null,
    artikelId: null,
    weggelassen: false,
    herkunft: null,
    einheit: { art: 'kasten' },
    einheitVonHand: false,
    anzahlText: String(startAnzahl(posten)),
    preisText: centAlsDezimal(startPreisCent(posten)),
    preisFehler: null,
    packungText: '',
    merken: true,
    korrekturAngenommen: false,
    korrektur: posten.korrektur,
    packungsvorschlag: posten.packungsvorschlag,
    sammelWeggelassen: false,
  }
}

export function pruefReducer(zustand: PruefZustand, aktion: PruefAktion): PruefZustand {
  switch (aktion.art) {
    case 'zuordnungenAnwenden':
      return wendeZuordnungenAn(zustand, aktion)

    case 'lieferantWaehlen':
      // Derselbe Lieferant verwirft nichts (Ruling 4).
      if (aktion.lieferantId === zustand.lieferantId) return zustand
      return {
        ...zustand,
        lieferantId: aktion.lieferantId,
        lieferantAusKopf: false,
        zuordnungen: null,
        // Gemerkt hiess: gemerkt beim VORIGEN Lieferanten (Review Focus 5).
        // Sammel-Zeilen bleiben weggelassen; die Antwort des neuen
        // Lieferanten bewertet sie (Task-16-Ruling 11).
        zeilen: zustand.zeilen.map((wahl) => (wahl.herkunft === 'gemerkt' ? offen(wahl) : wahl)),
        vonHandGeaendert: true,
      }

    case 'lieferdatumSetzen':
      if (aktion.datum === zustand.lieferdatum) return zustand
      return { ...zustand, lieferdatum: aktion.datum, datumVomZettel: false, vonHandGeaendert: true }

    case 'getraenkWaehlen':
      // Wer ein Getraenk waehlt, nimmt die Zeile auf; sonst taete der Klick
      // auf einer weggelassenen Zeile sichtbar nichts.
      //
      // Eine Einheit von Hand bleibt beim Wechsel stehen, ausser einem Kasten
      // beim Wechsel auf ein eingeschenktes Getraenk (Spez 3.78). Dort gibt es
      // keinen Kasten: Er erschiene als „Flaschen“ mit denselben Zahlen, aus
      // „6er Karton 59,94“ also 16 statt 96 Glaeser zum Kartonpreis je
      // Flasche, und die Wahl der Einheit, mit der man es berichtigen
      // koennte, fehlt dort. Die Zeile nimmt dann die Vorgabe aus ihrem Text,
      // wie ein gemerkter Kasten (gemerkteEinheit). Flasche und Packung
      // tragen ihre Groesse selbst und bleiben.
      return aendereZeile(zustand, aktion.nr, (wahl) => {
        const behalten = wahl.einheitVonHand && !(aktion.eingeschenkt && wahl.einheit.art === 'kasten')
        return mitEinheit(
          {
            ...wahl,
            artikelId: aktion.artikelId,
            weggelassen: false,
            herkunft: 'hand',
            sammelWeggelassen: false,
            einheitVonHand: behalten,
          },
          behalten ? wahl.einheit : aktion.einheitVorgabe,
        )
      })

    case 'weglassen':
      return aendereZeile(zustand, aktion.nr, (wahl) => ({
        ...wahl,
        weggelassen: true,
        herkunft: 'hand',
        sammelWeggelassen: false,
      }))

    case 'offeneWeglassen':
      // Nicht 'hand' (Task-16-Ruling 11): siehe ZeilenWahl.sammelWeggelassen.
      return aendereZeilen(zustand, (wahl) =>
        zeilenStatus(wahl) === 'offen'
          ? { ...wahl, weggelassen: true, herkunft: null, sammelWeggelassen: true }
          : wahl)

    case 'weggelasseneAufnehmen':
      // Der Rueckweg des Sammelknopfs (Spez 3.39): genau die Zeilen, die er
      // weggelassen hat und die seither niemand angefasst hat, werden wieder
      // offen. Von Hand oder gemerkt weggelassene bleiben, wie sie sind.
      return aendereZeilen(zustand, (wahl) => (wahl.sammelWeggelassen ? offen(wahl) : wahl))

    case 'wiederAufnehmen':
      return aendereZeile(zustand, aktion.nr, (wahl) => ({
        ...wahl,
        weggelassen: false,
        herkunft: 'hand',
        sammelWeggelassen: false,
      }))

    case 'einheitSetzen':
      return aendereZeile(zustand, aktion.nr, (wahl) => ({ ...mitEinheit(wahl, aktion.einheit), einheitVonHand: true }))

    case 'anzahlText':
      return aendereZeile(zustand, aktion.nr, (wahl) => ({ ...wahl, anzahlText: aktion.text }))

    case 'preisText':
      return aendereZeile(zustand, aktion.nr, (wahl) => ({ ...wahl, preisText: aktion.text }))

    case 'packungText':
      // Das Feld steht nur bei einer Packung da. Wer dort eine Groesse tippt,
      // hat die Einheit von Hand bestimmt: Ein spaeterer Getraenkewechsel
      // ueberschreibt sie dann nicht. Ohne Packung bleibt nur der Text stehen
      // (wie Zeilentext.packung in „Einkauf erfassen“).
      return aendereZeile(zustand, aktion.nr, (wahl) =>
        wahl.einheit.art === 'packung'
          ? {
              ...wahl,
              packungText: aktion.text,
              einheit: { art: 'packung', groesse: leseGanzzahl(aktion.text.trim()) },
              einheitVonHand: true,
            }
          : { ...wahl, packungText: aktion.text })

    case 'preisFehler':
      return aendereZeile(zustand, aktion.nr, (wahl) => ({ ...wahl, preisFehler: aktion.satz }))

    case 'merkenUmschalten':
      // Das Haekchen an einer Sammel-Zeile ist eine Entscheidung zu ihr: Sie
      // wird damit eine Wahl von Hand (Spez 3.39). Sonst oeffnete der
      // Rueckweg des Sammelknopfs sie wieder, offen() setzte das Haekchen
      // still zurueck, und ein zweites „Offene weglassen“ lernte „immer
      // weglassen“, obwohl genau das abgewaehlt war (Ruling 11).
      return aendereZeile(zustand, aktion.nr, (wahl) =>
        wahl.sammelWeggelassen
          ? { ...wahl, merken: !wahl.merken, herkunft: 'hand', sammelWeggelassen: false }
          : { ...wahl, merken: !wahl.merken })

    case 'korrekturAnnehmen':
      return aendereZeile(zustand, aktion.nr, (wahl) => {
        // Der Knopf steht nur an einer Zeile mit Korrektur.
        if (wahl.korrektur === null) throw new Error(`korrektur fehlt: ${String(wahl.nr)}`)
        return {
          ...wahl,
          anzahlText: String(wahl.korrektur.anzahl),
          preisText: centAlsDezimal(wahl.korrektur.einzelCent),
          preisFehler: null,
          korrekturAngenommen: true,
        }
      })
  }
}

/**
 * Was der Sammelknopf gerade anbietet (Spez 3.39, 3.48), sonst null: Gibt es
 * mindestens zwei offene Zeilen, das Weglassen; sonst, solange eine Zeile vom
 * Sammelknopf weggelassen ist, deren Rueckweg; sonst steht kein Knopf da.
 * Offene Zeilen gehen vor, weil sie „Übernehmen“ sperren.
 */
export function sammelAngebot(zustand: PruefZustand): 'weglassen' | 'aufnehmen' | null {
  // Erst ab zwei offenen Zeilen (Spez 3.48): Eine einzelne hat ihr eigenes
  // „Weglassen“, und ein Sammelknopf fuer eine Zeile verwirrt nur.
  if (zustand.zeilen.filter((wahl) => zeilenStatus(wahl) === 'offen').length >= 2) return 'weglassen'
  return zustand.zeilen.some((wahl) => wahl.sammelWeggelassen) ? 'aufnehmen' : null
}

/** Zuerst weggelassen, dann ein Getraenk, sonst offen (Ruling 2). */
export function zeilenStatus(wahl: ZeilenWahl): 'offen' | 'erkannt' | 'weggelassen' {
  if (wahl.weggelassen) return 'weggelassen'
  return wahl.artikelId !== null ? 'erkannt' : 'offen'
}

/**
 * Die Antwort mit den gemerkten Zuordnungen. Nur die des aktuellen
 * Lieferanten gilt; eine verspaetete Antwort fuer einen frueheren gibt
 * denselben Zustand zurueck (Review Focus 5).
 *
 * Jede Wahl, die nicht von Hand stammt, wird aus der Antwort NEU berechnet:
 * zuerst zurueck auf Offen, dann der exakte Treffer. So aendert eine zweite
 * Antwort desselben Lieferanten nichts, und was die erste gemerkt hatte, die
 * zweite aber nicht mehr kennt, wird wieder offen. `vonHandGeaendert` bleibt.
 *
 * Eine Sammel-Zeile („Offene weglassen“ vor der Antwort) faellt nicht auf
 * Offen zurueck, sondern bleibt ohne anwendbaren Treffer weggelassen; mit
 * Treffer wird sie wie jede andere gesetzt (Task-16-Ruling 11).
 */
function wendeZuordnungenAn(
  zustand: PruefZustand,
  aktion: Extract<PruefAktion, { art: 'zuordnungenAnwenden' }>,
): PruefZustand {
  if (aktion.lieferantId !== zustand.lieferantId) return zustand
  const { antwort, getraenke } = aktion
  const zeilen = zustand.zeilen.map((wahl, platz): ZeilenWahl => {
    // Die Schluessel kommen in der Reihenfolge der Warenposten, also nach
    // dem Platz in `zeilen` und nicht nach nr.
    const schluessel = antwort.schluessel[platz] ?? null
    if (wahl.herkunft === 'hand') return { ...wahl, schluessel }
    const frei: ZeilenWahl = wahl.sammelWeggelassen ? { ...wahl, schluessel } : { ...offen(wahl), schluessel }
    const treffer = schluessel === null ? undefined : antwort.zuordnungen.find((z) => z.schluessel === schluessel)
    if (treffer === undefined) return frei
    if (treffer.artikelId === null) {
      return { ...frei, weggelassen: true, herkunft: 'gemerkt', sammelWeggelassen: false }
    }
    const getraenk = getraenke.find((g) => g.id === treffer.artikelId)
    // Inaktiv oder unbekannt: Die Zeile bleibt offen (eine Sammel-Zeile weggelassen).
    if (getraenk === undefined || !getraenk.aktiv) return frei
    const gesetzt: ZeilenWahl = {
      ...frei,
      artikelId: getraenk.id,
      weggelassen: false,
      herkunft: 'gemerkt',
      sammelWeggelassen: false,
    }
    return gesetzt.einheitVonHand
      ? gesetzt
      : mitEinheit(gesetzt, gemerkteEinheit(treffer.gebindeGroesse, getraenk, wahl.packungsvorschlag))
  })
  return { ...zustand, zeilen, zuordnungen: { lieferantId: aktion.lieferantId, antwort } }
}

/**
 * Zurueck auf Offen. „Merken“ steht danach wieder vorgewaehlt (Endabnahme
 * F5): Ein bei Lieferant A abgewaehltes Haekchen galt der Zuordnung von A.
 * Sonst setzte die Antwort von B die Zeile auf „Gemerkt von …“, und das
 * Haekchen bliebe still aus, sodass das Uebernehmen sie bei B vergaesse.
 */
function offen(wahl: ZeilenWahl): ZeilenWahl {
  return { ...wahl, artikelId: null, weggelassen: false, herkunft: null, sammelWeggelassen: false, merken: true }
}

/** Die Einheit; eine Packung mit Groesse traegt sie auch in den Packungstext (Ruling 3). */
function mitEinheit(wahl: ZeilenWahl, einheit: Einheit): ZeilenWahl {
  const packungText = einheit.art === 'packung' && einheit.groesse !== null ? String(einheit.groesse) : wahl.packungText
  return { ...wahl, einheit, packungText }
}

function aendereZeile(zustand: PruefZustand, nr: number, aendere: (wahl: ZeilenWahl) => ZeilenWahl): PruefZustand {
  // Eine unbekannte nr ist ein Programmierfehler: Die Knoepfe stehen nur an
  // Zeilen, die es gibt.
  if (!zustand.zeilen.some((wahl) => wahl.nr === nr)) throw new Error(`zeile unbekannt: ${String(nr)}`)
  return aendereZeilen(zustand, (wahl) => (wahl.nr === nr ? aendere(wahl) : wahl))
}

/** Wendet `aendere` auf jede Wahl an; ohne Wirkung bleibt der Zustand derselbe. */
function aendereZeilen(zustand: PruefZustand, aendere: (wahl: ZeilenWahl) => ZeilenWahl): PruefZustand {
  let geaendert = false
  const zeilen = zustand.zeilen.map((wahl) => {
    const neu = aendere(wahl)
    if (gleicheWahl(wahl, neu)) return wahl
    geaendert = true
    return neu
  })
  return geaendert ? { ...zustand, zeilen, vonHandGeaendert: true } : zustand
}

function gleicheWahl(a: ZeilenWahl, b: ZeilenWahl): boolean {
  return (Object.keys(a) as (keyof ZeilenWahl)[]).every((feld) =>
    feld === 'einheit' ? gleicheEinheit(a.einheit, b.einheit) : Object.is(a[feld], b[feld]))
}

function gleicheEinheit(a: Einheit, b: Einheit): boolean {
  if (a.art === 'packung' || b.art === 'packung') {
    return a.art === 'packung' && b.art === 'packung' && a.groesse === b.groesse
  }
  return a.art === b.art
}

// Die Untergrenzen von wareneingang_buchen, wie in uebernahme.ts (Ruling 13):
// uebernimm wirft bei einer Zeile darunter, also kommt keine dort an.
const KLEINSTE_ANZAHL = 1
const KLEINSTE_PACKUNG = 1
const KLEINSTER_PREIS_CENT = 0

type Luecke = 'packung' | 'anzahl' | 'preis'

/** Die Reihenfolge der Luecken, wie die Felder und wie in „Einkauf erfassen“. */
const LUECKEN: readonly Luecke[] = ['packung', 'anzahl', 'preis']

type Erfasst = { art: 'luecke'; luecke: Luecke } | { art: 'fertig'; anzahl: number; preisCent: number }

/**
 * Die EINE Pruefung einer erkannten Zeile, fuer uebernahmeZeilen und
 * sperrgruende zugleich, damit beide nicht auseinanderlaufen. Sie nennt die
 * ERSTE Luecke in Leserichtung (wie `luecke` in zeilentext.ts), sonst die
 * gelesenen Werte. Anzahl und Preis unter der Untergrenze zaehlen wie
 * unlesbar: leseGanzzahl und leseGeldfeld lassen ein Minus durch.
 */
function erfasse(wahl: ZeilenWahl): Erfasst {
  if (wahl.einheit.art === 'packung' && (wahl.einheit.groesse === null || wahl.einheit.groesse < KLEINSTE_PACKUNG)) {
    return { art: 'luecke', luecke: 'packung' }
  }
  const anzahl = leseGanzzahl(wahl.anzahlText.trim())
  if (anzahl === null || anzahl < KLEINSTE_ANZAHL) return { art: 'luecke', luecke: 'anzahl' }
  const preis = leseGeldfeld(wahl.preisText)
  if (!preis.ok || preis.cent === null || preis.cent < KLEINSTER_PREIS_CENT) return { art: 'luecke', luecke: 'preis' }
  // "-0,00" ergibt bei parseEuroZuCent eine negative Null; sie geht nicht hinaus.
  return { art: 'fertig', anzahl, preisCent: preis.cent === 0 ? 0 : preis.cent }
}

/**
 * Was „Übernehmen“ sperrt, jeder Satz hoechstens einmal: Lieferant, offene
 * Zeilen, Packung, Anzahl, Preis (Ruling 7), dann der Satz je Sperre der
 * Uebernahme. Je Zeile zaehlt nur ihre erste Luecke.
 */
export function sperrgruende(zustand: PruefZustand, uebernahme: Uebernahme): string[] {
  const gruende: string[] = []
  if (zustand.lieferantId === '') gruende.push(PRUEF_SATZ.lieferant)
  if (zustand.zeilen.some((wahl) => zeilenStatus(wahl) === 'offen')) gruende.push(PRUEF_SATZ.offen)
  const luecken = new Set<Luecke>()
  for (const wahl of zustand.zeilen) {
    if (zeilenStatus(wahl) !== 'erkannt') continue
    const erfasst = erfasse(wahl)
    if (erfasst.art === 'luecke') luecken.add(erfasst.luecke)
  }
  for (const luecke of LUECKEN) if (luecken.has(luecke)) gruende.push(PRUEF_SATZ[luecke])
  for (const sperre of new Set(uebernahme.sperren)) gruende.push(SPERRSATZ[sperre])
  return gruende
}

/**
 * Die erkannten, vollstaendigen Zeilen fuer uebernimm, in Zettelreihenfolge.
 * Weggelassene, offene und unvollstaendige fehlen; die unvollstaendigen
 * nennt sperrgruende (Ruling 5, 13). `rabattCent` ist der Zeilenrabatt als
 * Betrag ohne Vorzeichen.
 *
 * Spez 3.31: `pfandCent` ist das Pfand, das der Leser dieser Zeile
 * zugeordnet hat (zeilenpfandCent), 0 ohne Pfandzeile: Der Zettel nennt das
 * Pfand vollstaendig, eine fehlende Zeile heisst „kein Pfand“ und nicht
 * „nicht eingetragen“. `artikelnummer` ist die Nummer des Geschaefts.
 */
export function uebernahmeZeilen(zustand: PruefZustand, zettel: GelesenerZettel): UebernahmeZeile[] {
  return zustand.zeilen.flatMap((wahl) => {
    // Genau „Erkannt“ (zeilenStatus), ausgeschrieben fuer den Typpruefer.
    if (wahl.weggelassen || wahl.artikelId === null) return []
    const erfasst = erfasse(wahl)
    if (erfasst.art === 'luecke') return []
    return [{
      artikelId: wahl.artikelId,
      einheit: wahl.einheit,
      anzahl: erfasst.anzahl,
      preisCent: erfasst.preisCent,
      rabattCent: zeilenrabattCent(zettel, wahl.nr),
      pfandCent: zeilenpfandCent(zettel, wahl.nr),
      artikelnummer: zettel.posten.find((posten) => posten.nr === wahl.nr)?.artikelnummer ?? null,
    }]
  })
}

/**
 * Das Leergut des Zettels (Spez 3.31): die Pfandzeilen mit negativem Betrag,
 * als Betrag ohne Vorzeichen. Der Leser haengt sie an keine Ware
 * (lesen.ts, Regel 8); sie gehoeren zum ganzen Einkauf.
 */
export function leergutCent(zettel: GelesenerZettel): number {
  return zettel.posten
    .filter((posten) => posten.art === 'pfand' && posten.betragCent < 0)
    .reduce((summe, posten) => summe + Math.abs(posten.betragCent), 0)
}

/**
 * Gibt es Pfand, das mit keiner uebernommenen Zeile hineingeht (Spez 3.31)?
 * Positives Pfand ohne Warenzeile darueber, oder an einer Zeile, die
 * weggelassen, offen oder unvollstaendig ist. Es bleibt im „ohne {Liste}“.
 */
export function pfandOhneZeile(zustand: PruefZustand, zettel: GelesenerZettel): boolean {
  const uebernommen = new Set(uebernahmeZeilenNr(zustand))
  return zettel.posten.some(
    (posten) =>
      posten.art === 'pfand' &&
      posten.betragCent > 0 &&
      (posten.gehoertZu === null || !uebernommen.has(posten.gehoertZu)),
  )
}

/** Die nr der Zeilen, die uebernahmeZeilen liefert, mit derselben Bedingung. */
function uebernahmeZeilenNr(zustand: PruefZustand): number[] {
  return zustand.zeilen.flatMap((wahl) => {
    if (wahl.weggelassen || wahl.artikelId === null) return []
    return erfasse(wahl).art === 'luecke' ? [] : [wahl.nr]
  })
}

/**
 * Die Ware, die noch nicht uebernommen wird (Spezifikation 3.26): jede Zeile,
 * die nicht weggelassen ist und nicht in uebernahmeZeilen steht, also offen
 * oder erkannt, aber unvollstaendig. Ihr Betrag ist der, den die Zeile zeigt
 * (Anzahl mal Preis, sonst der gelesene), nach ihrem Zeilenrabatt. `offen`
 * zaehlt davon nur die offenen Zeilen. Pfand und Zettelrabatt gehoeren nie
 * dazu; sie bleiben im „ohne {Liste}“.
 */
export interface Restware {
  cent: number
  zeilen: number
  offen: number
}

export function restware(zustand: PruefZustand, zettel: GelesenerZettel): Restware {
  let cent = 0
  let zeilen = 0
  let offen = 0
  for (const wahl of zustand.zeilen) {
    if (wahl.weggelassen) continue
    const erfasst = erfasse(wahl)
    if (wahl.artikelId !== null && erfasst.art === 'fertig') continue
    const betrag = erfasst.art === 'fertig' ? erfasst.anzahl * erfasst.preisCent : postenBetragVon(zettel, wahl.nr)
    cent += betrag - zeilenrabattCent(zettel, wahl.nr)
    zeilen += 1
    if (wahl.artikelId === null) offen += 1
  }
  return { cent, zeilen, offen }
}

/**
 * „1 Zeile ist noch keinem Getränk zugeordnet.“ / „{n} Zeilen sind noch
 * keinem Getränk zugeordnet.“; '' ohne offene Zeile. Ohne das Wort „offen“
 * (Spez 3.47: ein Wort der App) und ohne „hat kein Getränk“ (Spez 3.48: die
 * Zeile ist ja eines, ihr fehlt die Zuordnung).
 */
export function offenSatz(offen: number): string {
  if (offen === 0) return ''
  return offen === 1
    ? '1 Zeile ist noch keinem Getränk zugeordnet.'
    : `${String(offen)} Zeilen sind noch keinem Getränk zugeordnet.`
}

/**
 * Der Name des Sammelknopfs (Spez 3.47, 3.48): mit der Anzahl der Zeilen, die
 * er weglaesst, und dem, was sie gemeinsam haben. Weggelassen wird erst ab
 * zwei Zeilen angeboten (sammelAngebot); die Einzahl bleibt nur, damit der
 * Name nie falsch dekliniert. Beim Rueckweg „Weggelassene zurückholen“.
 */
export function sammelName(angebot: 'weglassen' | 'aufnehmen', offen: number): string {
  if (angebot === 'aufnehmen') return 'Weggelassene zurückholen'
  return offen === 1 ? '1 nicht zugeordnete Zeile weglassen' : `${String(offen)} nicht zugeordnete Zeilen weglassen`
}

/** Der Satz neben dem Sammelknopf, solange er weglaesst (Spez 3.47). */
export const SAMMEL_SATZ = 'Weggelassene Zeilen kommen nicht in den Einkauf, etwa Lebensmittel oder Tüten.'

function postenBetragVon(zettel: GelesenerZettel, nr: number): number {
  const posten = zettel.posten.find((p) => p.nr === nr)
  // Zustand und Zettel gehoeren zusammen (startZustand); sonst Programmierfehler.
  if (posten === undefined) throw new Error(`posten fehlt: ${String(nr)}`)
  return posten.betragCent
}

/**
 * Das Pfand einer Warenzeile: ihre positiven Pfandzeilen (Spez 3.31). Der
 * Betrag ist `betragCent`; eine Pfandzeile traegt nie eine Korrektur
 * (lesen.ts und vorlagenleser.ts setzen sie auf null), die Probe „davon
 * Pfand“ in proben.ts rechnet also mit demselben Betrag.
 */
function zeilenpfandCent(zettel: GelesenerZettel, nr: number): number {
  return zettel.posten
    .filter((posten) => posten.art === 'pfand' && posten.betragCent > 0 && posten.gehoertZu === nr)
    .reduce((summe, posten) => summe + posten.betragCent, 0)
}

function zeilenrabattCent(zettel: GelesenerZettel, nr: number): number {
  // Math.abs je Posten statt einer negierten Summe: aus 0 wird nie -0.
  return zettel.posten
    .filter((posten) => posten.art === 'rabatt' && posten.gehoertZu === nr)
    .reduce((summe, posten) => summe + Math.abs(posten.betragCent), 0)
}

/** Was eine Zeile beim Speichern will: merken (mit Getraenk oder weggelassen) oder vergessen. */
type Wunsch = { art: 'merken'; artikelId: string | null; gebindeGroesse: number | null } | { art: 'vergessen' }

/**
 * Was beim Uebernehmen gemerkt und vergessen wird, samt Hinweisen.
 *
 * - Bei einem Ladefehler wird nichts gemerkt, mit Hinweis (Ruling 1). Ohne
 *   geladene Zuordnungen des aktuellen Lieferanten, aber ohne Fehler: nichts,
 *   ohne Hinweis.
 * - Je Zeile mit Schluessel, die nicht offen ist, ein Wunsch: ohne Haekchen
 *   „vergessen“, weggelassen `{ null, null }` (Ruling 2), sonst Getraenk und
 *   gebindeGroesseFuer(einheit, kastengroesse). Eine Packung ohne brauchbare
 *   Groesse wuenscht nichts: Ihr null hiesse „Kasten“, und sie sperrt ohnehin.
 * - Je Schluessel ZUERST der Abgleich der Wuensche, DANN der Vergleich mit der
 *   gespeicherten Zuordnung. Wuenschen zwei Zeilen Verschiedenes, steht der
 *   Schluessel in keiner Liste (sonst SK129-D oder SK129-E), und der
 *   Konflikt-Hinweis kommt einmal (Ruling 6).
 * - Gemerkt wird nur, was von der gespeicherten Zuordnung abweicht; vergessen
 *   nur, was gespeichert ist. Sind beide Listen leer, gibt es keinen Auftrag.
 */
export function merkAuftrag(
  zustand: PruefZustand,
  zettel: GelesenerZettel,
  getraenke: readonly ZettelGetraenk[],
  ladeFehler: boolean,
): { auftrag: MerkAuftrag | null; hinweise: string[] } {
  if (ladeFehler) return { auftrag: null, hinweise: [MERK_HINWEIS.nichtGeladen] }
  const geladen = zustand.zuordnungen
  if (geladen === null || geladen.lieferantId !== zustand.lieferantId) return { auftrag: null, hinweise: [] }

  // Je Schluessel der Zetteltext seiner ersten Zeile und alle Wuensche, in
  // Zettelreihenfolge (die Map behaelt die Reihenfolge des ersten Auftretens).
  const jeSchluessel = new Map<string, { zetteltext: string; wuensche: Wunsch[] }>()
  for (const wahl of zustand.zeilen) {
    if (wahl.schluessel === null) continue
    const wunsch = wunschVon(wahl, getraenke)
    if (wunsch === null) continue
    const eintrag = jeSchluessel.get(wahl.schluessel)
    if (eintrag === undefined) {
      jeSchluessel.set(wahl.schluessel, { zetteltext: zetteltextVon(zettel, wahl.nr), wuensche: [wunsch] })
    } else {
      eintrag.wuensche.push(wunsch)
    }
  }

  const merken: MerkEintrag[] = []
  const vergessen: string[] = []
  let konflikt = false
  for (const [schluessel, { zetteltext, wuensche }] of jeSchluessel) {
    const [erster, ...uebrige] = wuensche
    if (erster === undefined) continue
    if (uebrige.some((wunsch) => !gleicherWunsch(wunsch, erster))) {
      konflikt = true
      continue
    }
    const gespeichert = geladen.antwort.zuordnungen.find((z) => z.schluessel === schluessel)
    if (erster.art === 'vergessen') {
      if (gespeichert !== undefined) vergessen.push(zetteltext)
      continue
    }
    if (gespeichert !== undefined && gleichGespeichert(gespeichert, erster, getraenke)) continue
    merken.push({ zetteltext, artikelId: erster.artikelId, gebindeGroesse: erster.gebindeGroesse })
  }

  return {
    auftrag: merken.length === 0 && vergessen.length === 0 ? null : { merken, vergessen },
    hinweise: konflikt ? [MERK_HINWEIS.konflikt] : [],
  }
}

function wunschVon(wahl: ZeilenWahl, getraenke: readonly ZettelGetraenk[]): Wunsch | null {
  // Eine offene Zeile hat nichts gewaehlt; ihr Haekchen ist nicht zu sehen.
  if (zeilenStatus(wahl) === 'offen') return null
  if (!wahl.merken) return { art: 'vergessen' }
  if (wahl.weggelassen || wahl.artikelId === null) return { art: 'merken', artikelId: null, gebindeGroesse: null }
  const { einheit } = wahl
  if (einheit.art === 'packung' && (einheit.groesse === null || einheit.groesse < KLEINSTE_PACKUNG)) return null
  return {
    art: 'merken',
    artikelId: wahl.artikelId,
    gebindeGroesse: gebindeGroesseFuer(einheit, kastengroesseVon(getraenke, wahl.artikelId)),
  }
}

function gleicherWunsch(a: Wunsch, b: Wunsch): boolean {
  if (a.art === 'vergessen' || b.art === 'vergessen') return a.art === b.art
  return a.artikelId === b.artikelId && a.gebindeGroesse === b.gebindeGroesse
}

/**
 * Gleich wie gespeichert? Die gespeicherte Seite geht durch dieselbe Regel
 * wie die Wahl: Ein gemerkter Kasten (null) auf einem Getraenk mit
 * Kastengroesse 1 wird als Kasten angewendet, gebindeGroesseFuer macht daraus
 * aber 1 (sichtbar „Flaschen“). Ohne den Umweg saehe die unveraenderte Zeile
 * geaendert aus.
 */
function gleichGespeichert(
  gespeichert: GemerkteZuordnung,
  wunsch: Extract<Wunsch, { art: 'merken' }>,
  getraenke: readonly ZettelGetraenk[],
): boolean {
  if (gespeichert.artikelId !== wunsch.artikelId) return false
  if (wunsch.artikelId === null) return true
  const kastengroesse = kastengroesseVon(getraenke, wunsch.artikelId)
  return gebindeGroesseFuer(einheitAusGroesse(gespeichert.gebindeGroesse), kastengroesse) === wunsch.gebindeGroesse
}

/** Ohne bekanntes Getraenk gibt es keine Kastengroesse; gebindeGroesseFuer nimmt dann die Einheit, wie sie ist. */
function kastengroesseVon(getraenke: readonly ZettelGetraenk[], artikelId: string): number | null {
  return getraenke.find((g) => g.id === artikelId)?.gebindeGroesse ?? null
}

function zetteltextVon(zettel: GelesenerZettel, nr: number): string {
  const posten = zettel.posten.find((p) => p.nr === nr)
  // Zustand und Zettel gehoeren zusammen (startZustand); sonst Programmierfehler.
  if (posten === undefined) throw new Error(`posten fehlt: ${String(nr)}`)
  return posten.text
}

/**
 * Was der Satz „Übernommen werden …, ohne {Liste}.“ auslaesst: „nicht
 * zugeordnetes Pfand“, „Rabatt auf den ganzen Kassenzettel“ und
 * „weggelassene Zeilen“, mit Komma, das letzte mit „und“. Ohne eines davon
 * ''. Ein Zeilenrabatt zaehlt nicht: Er geht mit seiner Zeile hinein. Pfand
 * und Leergut gehen seit Spez 3.31 mit hinein; ausgelassen wird nur Pfand,
 * das keine uebernommene Zeile findet (pfandOhneZeile).
 */
export function ohneListe(zettel: GelesenerZettel, zustand: PruefZustand): string {
  const teile: string[] = []
  if (pfandOhneZeile(zustand, zettel)) teile.push('nicht zugeordnetes Pfand')
  if (zettel.posten.some((posten) => posten.art === 'rabatt' && posten.gehoertZu === null)) {
    teile.push('Rabatt auf den ganzen Kassenzettel')
  }
  if (zustand.zeilen.some((wahl) => wahl.weggelassen)) teile.push('weggelassene Zeilen')
  return aufzaehlung(teile)
}

/** „a“, „a und b“, „a, b und c“ (wie in uebernahme.ts). */
function aufzaehlung(teile: readonly string[]): string {
  if (teile.length <= 1) return teile.join('')
  return `${teile.slice(0, -1).join(', ')} und ${teile[teile.length - 1] ?? ''}`
}
