// Vorschlaege fuer Getraenk und Einheit je Zettelzeile (F-74, Etappe 2).
//
// Reine Funktionen, die nur VORSCHLAGEN. Gemerkt wird ausschliesslich ueber
// die Server-Schluessel (private.kassenzettel_schluessel); die Vergleiche
// hier sind Vorschlaege zur Anzeige, keine zweite Fassung davon.

import { artikelName } from '../../lib/artikelname'
import { enthaeltAlle, suchwoerter } from '../../lib/suche'
import { istEingeschenkt } from '../einheit'
import type { Einheit } from '../typen'
import { ohneRand, packungAusText } from './zeile'
import type { GemerkteZuordnung, ZettelGetraenk, ZettelPosten } from './typen'

/** Levenshtein mit Vertauschung benachbarter Zeichen (optimale Ausrichtung). */
export function abstand(a: string, b: string): number {
  // Zeilen der Tabelle: vorletzte, letzte und die laufende; so entfaellt jeder Indexzugriff ins Leere.
  let vorvor: number[] = []
  let vor: number[] = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const jetzt: number[] = [i]
    for (let j = 1; j <= b.length; j++) {
      const kosten = a[i - 1] === b[j - 1] ? 0 : 1
      let wert = Math.min((vor[j] ?? 0) + 1, (jetzt[j - 1] ?? 0) + 1, (vor[j - 1] ?? 0) + kosten)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        wert = Math.min(wert, (vorvor[j - 2] ?? 0) + 1)
      }
      jetzt.push(wert)
    }
    vorvor = vor
    vor = jetzt
  }
  return vor[b.length] ?? 0
}

const ZIFFERN = (s: string) => s.replace(/\D/g, '')
const OHNE_ZIFFERN = (s: string) => s.replace(/\d/g, '')

/**
 * Die eine gemerkte Zuordnung, deren Schluessel dem gegebenen aehnlich ist.
 * Ziffern muessen exakt gleich sein, der Buchstabenteil mindestens 6 Zeichen
 * lang, sein Abstand hoechstens 2, und der naechste Kandidat muss eindeutig
 * sein. Nur ein Vorschlag, nie angewendet.
 *
 * Das ist ein Vorschlag zur Anzeige, keine zweite Fassung von
 * private.kassenzettel_schluessel. Gemerkt wird nur ueber Server-Schluessel.
 */
export function aehnlicheZuordnung(schluessel: string, zuordnungen: readonly GemerkteZuordnung[]): GemerkteZuordnung | null {
  const buchstaben = OHNE_ZIFFERN(schluessel)
  if (buchstaben.length < 6) return null
  const ziffern = ZIFFERN(schluessel)
  const kandidaten = zuordnungen
    .filter((z) => ZIFFERN(z.schluessel) === ziffern && OHNE_ZIFFERN(z.schluessel).length >= 6)
    .map((z) => ({ z, d: abstand(buchstaben, OHNE_ZIFFERN(z.schluessel)) }))
    .filter((k) => k.d <= 2)
  if (kandidaten.length === 0) return null
  const naechster = Math.min(...kandidaten.map((k) => k.d))
  const beste = kandidaten.filter((k) => k.d === naechster)
  return beste.length === 1 ? (beste[0]?.z ?? null) : null
}

/** null = Kasten (Gebinde des Getraenks), 1 = Flasche, N = Packung mit N. */
export function einheitAusGroesse(gebindeGroesse: number | null): Einheit {
  if (gebindeGroesse === null) return { art: 'kasten' }
  if (gebindeGroesse === 1) return { art: 'flasche' }
  return { art: 'packung', groesse: gebindeGroesse }
}

/**
 * Die Einheit eines eingeschenkten Getraenks (Spez 3.78): mit Packungsvorschlag
 * N > 1 die Packung mit N Flaschen, sonst die Flasche, nie der Kasten.
 */
export function eingeschenkteEinheit(packungsvorschlag: number | null): Einheit {
  return packungsvorschlag !== null && packungsvorschlag > 1
    ? { art: 'packung', groesse: packungsvorschlag }
    : { art: 'flasche' }
}

/**
 * Die Einheit einer gemerkten Zuordnung (`gebindeGroesse` wie in
 * einheitAusGroesse), angewendet auf eine Zeile mit `packungsvorschlag`.
 *
 * Ein gemerkter Kasten (null) an einem eingeschenkten Getraenk traegt keine
 * brauchbare Groesse mehr: Gemerkt wurde er, als das Getraenk noch Flaschen
 * je Kasten hatte, und seit der Umstellung ist der Kasten 1 (Spez 3.78).
 * Angewendet machte er still eine Flasche daraus, aus „6er Karton 59,94“
 * also 16 statt 96 Glaeser zum Kartonpreis je Flasche. Dort gilt deshalb die
 * Vorgabe aus dem Zeilentext. Eine gemerkte Flasche oder Packung traegt ihre
 * Groesse selbst und bleibt, wie sie ist.
 */
export function gemerkteEinheit(
  gebindeGroesse: number | null,
  getraenk: { glaeserJeFlasche: number },
  packungsvorschlag: number | null,
): Einheit {
  if (gebindeGroesse === null && istEingeschenkt(getraenk.glaeserJeFlasche)) {
    return eingeschenkteEinheit(packungsvorschlag)
  }
  return einheitAusGroesse(gebindeGroesse)
}

/**
 * Ab diesem Einzelpreis (Cent) gilt eine Zeile ohne Packungshinweis als
 * Kasten. Exportiert, weil „Getränk neu anlegen“ (KassenzettelErfassung,
 * alsKasten) dieselbe Grenze zieht; eine zweite Fassung liefe auseinander.
 */
export const KASTEN_AB_CENT = 500

/** Der Einzelpreis einer Zeile: Betrag durch Menge, ganzzahlig abgerundet; ohne Menge zaehlt 1. */
export function einzelpreisCent(posten: ZettelPosten): number {
  return Math.floor(posten.betragCent / (posten.menge?.anzahl ?? 1))
}

/**
 * Die vorgeschlagene Einheit einer Zeile ohne gemerkte Zuordnung.
 *
 * Ein eingeschenktes Getraenk (Spez 3.78) hat keinen Kasten (Kastengroesse 1)
 * und wird in Flaschen gekauft: Mit Packungsvorschlag N > 1 gilt die Packung
 * mit N Flaschen, sonst die Flasche, nie der Kasten. Die Preisschwelle gilt
 * dort nicht, eine Flasche Schnaps kostet leicht mehr als 5 €. Die Packung
 * bleibt stehen, weil Anzahl und Preis der Zeile fuer sie gelten: Aus
 * „Goldkrone 6er Karton 59,94“ eine Flasche zu machen, braechte 16 statt 96
 * Glaeser in den Bestand und fuehrte den Kartonpreis als Einkaufspreis je
 * Flasche fort, den jeder Bon einfriert. Die Datenbank bucht eine Packung an
 * einem eingeschenkten Getraenk richtig (Anzahl mal Flaschen mal Glaeser).
 *
 * Sonst mit Packungsvorschlag: gleich der Kastengroesse ist Kasten, sonst
 * Packung. Ohne: Kastengroesse 1 ist Flasche, sonst entscheidet der
 * Einzelpreis (Betrag durch Menge, ganzzahlig) ab 500 Cent fuer Kasten,
 * darunter Flasche.
 */
export function einheitsvorgabe(
  posten: ZettelPosten,
  getraenk: { gebindeGroesse: number; glaeserJeFlasche: number },
): Einheit {
  if (istEingeschenkt(getraenk.glaeserJeFlasche)) return eingeschenkteEinheit(posten.packungsvorschlag)
  const kastengroesse = getraenk.gebindeGroesse
  if (posten.packungsvorschlag !== null) {
    return posten.packungsvorschlag === kastengroesse
      ? { art: 'kasten' }
      : { art: 'packung', groesse: posten.packungsvorschlag }
  }
  if (kastengroesse === 1) return { art: 'flasche' }
  return einzelpreisCent(posten) >= KASTEN_AB_CENT ? { art: 'kasten' } : { art: 'flasche' }
}

const GROESSE = /(\d),(\d{1,2})[lL1I|]/
const PACKUNG_MUSTER = [
  /(?<!\d)[1-9]\d{0,2}er\s*(?:kasten|kiste|karton)/i,
  /(?<![\d,.])[1-9]\d{0,2}\s*[xX×*]\s*\d[,.]\d{1,2}(?!\d)(?:[lL](?!\p{L}))?/u,
]

/**
 * Bezeichnung, Groesse und Flaschen je Kasten aus dem Text einer Zettelzeile.
 * OCR liest "0,5L" oft als "0,51"; GROESSE nimmt das mit. Ohne Treffer gilt
 * das Volumen aus "N x V".
 */
export function vorschlagAusZetteltext(text: string): { bezeichnung: string; groesse: string | null; flaschenJeKasten: number | null } {
  let groesse: string | null = null
  const treffer = GROESSE.exec(text)
  if (treffer !== null) {
    groesse = `${treffer[1]},${treffer[2]} l`
  } else {
    const mal = /(?<![\d,.])[1-9]\d{0,2}\s*[xX×*]\s*(\d[,.]\d{1,2})(?!\d)/.exec(text)
    if (mal !== null) groesse = `${(mal[1] ?? '').replace('.', ',')} l`
  }
  let rest = text
  for (const muster of PACKUNG_MUSTER) rest = rest.replace(muster, ' ')
  rest = rest.replace(GROESSE, ' ').replace(/\s+/g, ' ')
  return { bezeichnung: ohneRand(rest.trim()), groesse, flaschenJeKasten: packungAusText(text) }
}

/**
 * Bis zu `hoechstens` aktive Getraenke, deren Bezeichnungswoerter (ab drei
 * Buchstaben) im Zetteltext stehen. Punkte = Zahl der Treffer, absteigend,
 * bei Gleichstand nach Bezeichnung.
 *
 * Das ist ein Vorschlag zur Anzeige, keine zweite Fassung von
 * private.kassenzettel_schluessel. Gemerkt wird nur ueber Server-Schluessel.
 */
export function getraenkVorschlaege(text: string, getraenke: readonly ZettelGetraenk[], hoechstens = 5): ZettelGetraenk[] {
  const buchstaben = text.toLocaleLowerCase('de-DE').replace(/[^\p{L}]+/gu, '')
  return getraenke
    .filter((g) => g.aktiv)
    .map((g) => ({
      g,
      punkte: g.bezeichnung
        .toLocaleLowerCase('de-DE')
        .split(/[^\p{L}]+/u)
        .filter((wort) => wort.length >= 3 && buchstaben.includes(wort)).length,
    }))
    .filter((k) => k.punkte > 0)
    .sort((a, b) => b.punkte - a.punkte || a.g.bezeichnung.localeCompare(b.g.bezeichnung, 'de'))
    .slice(0, hoechstens)
    .map((k) => k.g)
}

/**
 * Das eine Getraenk, das der Name einer Zeile nahelegt (Spez 3.48), sonst
 * null. Nur wenn getraenkVorschlaege GENAU EINES findet: Bei zweien
 * („Carlsberg“ und „Carlsberg alkoholfrei“ zu „Carlsberg AF“) waehlt ein
 * Mensch im Dialog. Es wird nie still eingetragen (Variante A, Spez 3.42),
 * sondern nur als Knopf an der Zeile angeboten.
 */
export function einzigerNamensvorschlag(text: string, getraenke: readonly ZettelGetraenk[]): ZettelGetraenk | null {
  const vorschlaege = getraenkVorschlaege(text, getraenke, 2)
  return vorschlaege.length === 1 ? vorschlaege[0]! : null
}

/**
 * Grenzen in einem zusammengeschriebenen Wort (Spez 3.44): Das Lesen auf dem
 * Geraet schreibt Woerter oft ohne Leerraum („CarlsbergAF“, „Cola0,5l“,
 * „2xCarlsberg“). Getrennt wird zwischen Klein- und Grossbuchstabe, vor dem
 * letzten Grossbuchstaben einer Reihe, auf die ein Kleinbuchstabe folgt
 * („AFCarlsberg“), und zwischen Buchstabe und Ziffer. Das Eszett zaehlt dabei
 * nicht als Kleinbuchstabe: Es kommt auch in Grossschreibung vor (WEISSBIER
 * mit Eszett gedruckt). Ein
 * Wort ohne solche Grenze („KROMBACHERPILS“) bleibt ganz; ohne Woerterbuch
 * ist es nicht zu trennen.
 */
const WORTGRENZE = /(?<=\p{Ll})(?<!ß)(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}(?!ß)\p{Ll})|(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/u

const NUR_BUCHSTABEN = /^\p{L}{3,}$/u

/**
 * Die Kandidaten fuer das Suchwort in Zeilenfolge: je Stueck zwischen
 * Leerraum und Satzzeichen zuerst das ganze Stueck, dann seine Teile an
 * WORTGRENZE; nur reine Buchstaben, mindestens drei. Das ganze Wort geht vor:
 * „ViO“ ist eine Marke, keine zwei Bruchstuecke.
 */
function suchwortKandidaten(text: string): string[] {
  return text.split(/[^\p{L}\p{N}]+/u).flatMap((stueck) => {
    const teile = stueck.split(WORTGRENZE)
    return [stueck, ...(teile.length > 1 ? teile : [])].filter((w) => NUR_BUCHSTABEN.test(w))
  })
}

/**
 * Das Wort, mit dem „Getränk wählen“ die Suche beginnt (Spez 3.42, 3.44):
 * das erste Kandidatenwort der Zeile (suchwortKandidaten), das ALLE Getraenke
 * trifft, die getraenkVorschlaege fuer dieselbe Zeile vorschlaegt; ohne
 * Vorschlag oder ohne solches Wort ''. Die vorbelegte Suche ersetzt in
 * GetraenkWahl die Vorschlaege, sie darf also keinen verdecken: Mit „trifft
 * einen“ verdeckte „Paulaner“ den Vorschlag „Spezi“ und „BIO“ (Teilwort von
 * „Bionade“) den Vorschlag „Apfelschorle“ (Gegenpruefungen 3.42 und 3.44).
 * Weil so nichts verdeckt werden kann, darf auch ein spaeteres Wort gelten
 * („20erKasten Pils“ ergibt „Pils“).
 *
 * Nur ein Anfangswert fuer das Suchfeld, nie eine Wahl (Entscheidung A:
 * direkt eingetragen wird nur Gemerktes).
 */
export function suchwortAusZeile(text: string, getraenke: readonly ZettelGetraenk[]): string {
  const vorschlaege = getraenkVorschlaege(text, getraenke)
  if (vorschlaege.length === 0) return ''
  const namen = vorschlaege.map((g) => artikelName(g.bezeichnung, g.groesse))
  const wort = suchwortKandidaten(text).find((w) => {
    const woerter = suchwoerter(w)
    return namen.every((name) => enthaeltAlle(name, woerter))
  })
  return wort ?? ''
}
