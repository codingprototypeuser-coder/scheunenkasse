// Die Rohtexte einer Zeile in „Einkauf erfassen“ und die Fragen, die an
// ihnen haengen: Traegt die Zeile etwas, und welche Angabe fehlt ihr?
//
// Umgezogen aus src/pages/verwaltung/EinkaufNeu.tsx (Etappe 2, Kassenzettel
// fotografieren): Die Uebernahme eines Kassenzettels
// (kassenzettel/uebernahme.ts) erzeugt dieselben Rohtexte und fragt dieselbe
// Vollstaendigkeit wie die Seite. Eine Regel an einem Ort, keine zweite
// Fassung. Wo der Kommentar zu `Zeilentext` „hier“ sagt, meint er den Zustand
// der Seite, in dem die Rohtexte je Zeile wohnen.
import { centAlsDezimal } from '../lib/money'
import { sichtbareEinheit } from './einheit'
import type { Einheit, ErfassungsPosition } from './typen'

/**
 * Was in den Zahlenfeldern einer Zeile WIRKLICH steht (Anzahl, Preis und,
 * bei einer Packung, die Flaschen je Packung).
 *
 * Zwei Ablagen und nicht eine, und das ist Absicht: Der Reducer aus Aufgabe 3
 * haelt die GEPARSTEN Werte (`anzahlGebinde: number | null`,
 * `preisJeGebindeCent: number | null`) — das ist der Auftrag, wie er hinausgeht.
 * Ein Eingabefeld liefert aber Zeichen, und eine unlesbare Eingabe muss STEHEN
 * BLEIBEN, statt beim Tippen zu verschwinden (dieselbe Begruendung wie am
 * Entwurf der Artikelmaske, Artikel.tsx:55-60). Der Rohtext wohnt deshalb hier,
 * je Zeile unter ihrer Zeilenkennung, und wird bei jeder Aenderung durch
 * leseGanzzahl bzw. leseGeldfeld in den Reducer gespiegelt.
 *
 * `preisFehler` gehoert dazu, weil <Geldfeld> seinen Satz nicht selbst haelt
 * (Geldfeld.tsx: `fehler` und `onFehler` sind Props).
 */
export interface Zeilentext {
  anzahl: string
  preis: string
  preisFehler: string | null
  // Der Rohtext des Feldes „Flaschen je Packung“. Das Feld steht nur bei der
  // Einheit „Packung“ da, der Rohtext bleibt aber auch beim Wechsel der
  // Einheit stehen, damit er nach einem Zurueckwechseln auf „Packung“ nicht
  // neu getippt werden muss.
  packung: string
  // Je Feld die SICHTBARE Einheit, unter der die Zahl, die jetzt darin steht,
  // zuletzt getippt oder ausdruecklich eingeordnet wurde (Re-Review N-1 und
  // R16). Nur der Getraenkewechsel liest sie: Er haelt „Flaschen“ nur dann
  // fest, wenn eine stehende Zahl auch unter „Flaschen“ entstanden ist.
  //
  // ZWEI STEMPEL UND NICHT EINER (R16): Mit einem Stempel fuer die ganze Zeile
  // ordnete ein Tippen in das EINE Feld die Zahl im ANDEREN mit um, und ein
  // Loeschen zaehlte wie ein Eintragen. Wer unter „Kästen oder Kartons“ 3
  // tippt, auf einem Getraenk mit Kastengroesse 1 eine 1 in den Preis tippt und
  // wieder loescht, haette sonst 3 Flaschen gebucht statt 72.
  //
  // `null` heisst „keine Zahl, die einer Einheit gehoert“: vor dem ersten
  // Tippen und immer dann, wenn das Feld leer ist oder nur Leerzeichen traegt
  // (leseAnzahl und leseGeldfeld trimmen, das ist keine Zahl). Jeder Weg, der
  // stempelt, haelt sich daran, auch das Radio: Ein Stempel spricht nie von
  // einer Zahl, die nicht dasteht. Die Stempel leben nur hier im Client und
  // gehen mit dem Rohtext, nach dem Speichern also mit `setTexte({})`.
  anzahlUnter: Einheit['art'] | null
  preisUnter: Einheit['art'] | null
  // Spez 3.31: der Rohtext des Feldes „Pfand für diese Zeile“ samt Satz des
  // Geldfelds, wie beim Preis. Leer heisst „nicht eingetragen“.
  pfand: string
  pfandFehler: string | null
  // Spez 3.79: woher das Pfand der Zeile kommt (siehe PfandHerkunft). Gelesen
  // wird es nur ueber pfandHerkunftVon, nie direkt.
  pfandHerkunft: PfandHerkunft
  // Spez 3.31: die Nummern vom Kassenzettel, wie sie im Feld stehen, mehrere
  // mit Komma getrennt. Erst beim Speichern werden sie zerlegt
  // (nummernAusText); bis dahin bleibt ein halb getipptes Komma stehen.
  nummern: string
}

export const LEERER_TEXT: Zeilentext = {
  anzahl: '',
  preis: '',
  preisFehler: null,
  packung: '',
  anzahlUnter: null,
  preisUnter: null,
  pfand: '',
  pfandFehler: null,
  pfandHerkunft: 'getraenk',
  nummern: '',
}

/**
 * Pfand je Zeile in „Einkauf erfassen“ (Spez 3.79): Woher die Zahl im Feld
 * „Pfand für diese Zeile“ kommt.
 *
 *   'getraenk'        Kein eigener Wert. Das Feld zeigt, was sich aus dem
 *                     Pfand am Getraenk rechnen laesst (erwartetesPfandCent),
 *                     und rechnet bei jeder Aenderung von Getraenk, Einheit
 *                     und Anzahl neu. Die Vorgabe jeder Zeile.
 *   'kassenzettel'    Vom Kassenzettel uebernommen, eine Zettelzeile allein.
 *   'zusammengefasst' Vom Kassenzettel, aber aus mehreren Teilen (oder aus
 *                     einer Zeile mit Rabatt, die zur Packung wurde); dort
 *                     laesst sich das Kastenpfand nicht nachrechnen.
 *   'hand'            Im Feld getippt, auch ein geleertes Feld: dann bewusst
 *                     „nicht eingetragen“.
 *
 * DIE INVARIANTE: Bei 'getraenk' stehen KEINE Werte in den Ablagen
 * (`position.pfandCent === null`, `text.pfand === ''`). Der gerechnete Wert
 * entsteht erst beim Anzeigen und geht von dort in Auftrag und Summe. Stuende
 * er in position.pfandCent, gaelte die Zeile ueber pfandHerkunftVon als 'hand'
 * und ihr Pfand waere eingefroren, und zahlenfelderLeer zaehlte sie als
 * angefangen (Regel 3 fuellte sie nicht mehr auf). Beim Zusammenfassen mit dem
 * Kassenzettel fragt uebernimm den gerechneten Wert ueber den Rueckruf
 * gerechnetesPfand ab (uebernahme.ts). Nur der Client kennt die Herkunft; sie
 * geht mit dem Rohtext.
 */
export type PfandHerkunft = 'getraenk' | 'kassenzettel' | 'zusammengefasst' | 'hand'

/**
 * Die wirksame Herkunft des Pfands einer Zeile. Haelt eine Zeile die
 * Invariante nicht (ein Wert in einer der Ablagen bei 'getraenk', etwa eine
 * Zeile ohne Rohtext, deren Pfand vor 3.79 getippt wurde), gilt sie als
 * 'hand': Ein stehender Wert wird nie still durch einen gerechneten ersetzt.
 */
export function pfandHerkunftVon(position: ErfassungsPosition, text: Zeilentext): PfandHerkunft {
  if (text.pfandHerkunft !== 'getraenk') return text.pfandHerkunft
  return position.pfandCent !== null || text.pfand !== '' ? 'hand' : 'getraenk'
}

/**
 * Ob eine Zeile etwas traegt, das beim Entfernen verloren ginge: ein
 * gewaehltes Getraenk oder ein Zeichen in einem der Zahlenfelder.
 * Nur dann fragt die Maske vorher nach (Spezifikation 3.7); eine leere Zeile
 * geht sofort, eine Rueckfrage vor nichts waere nur ein Klick mehr.
 */
export function traegtEingaben(position: ErfassungsPosition, text: Zeilentext): boolean {
  return (
    position.artikelId !== null ||
    text.anzahl !== '' ||
    text.preis !== '' ||
    text.packung !== '' ||
    text.pfand !== '' ||
    text.nummern.trim() !== ''
  )
}

/**
 * Die Nummern vom Kassenzettel aus ihrem Feld: an Kommas getrennt, getrimmt,
 * ohne leere Stuecke und ohne Doppelte, in der Reihenfolge, in der sie
 * stehen (Spez 3.31). Die Grenzen (hoechstens 20, je 1 bis 40 Zeichen)
 * prueft die Datenbank mit Satz (SK042).
 */
export function nummernAusText(text: string): string[] {
  const stuecke = text.split(',').map((s) => s.trim()).filter((s) => s !== '')
  return [...new Set(stuecke)]
}

/** Die Gegenrichtung fuer eine uebernommene Zeile: „24224, 24225“. */
export function nummernAlsText(nummern: readonly string[]): string {
  return nummern.join(', ')
}

/**
 * Welche Angabe einer Zeile fehlt — die ERSTE in Leserichtung und nicht alle.
 *
 * Sonst stuenden beim Oeffnen drei Saetze und drei rote Raender an einer Zeile,
 * die niemand angefasst hat. Wer den Artikel waehlt, sieht danach den Satz zur
 * Anzahl; das ist die Reihenfolge, in der auch gearbeitet wird.
 */
export type Luecke = 'artikel' | 'packung' | 'anzahl' | 'preis'

/** Die erste fehlende Angabe einer Zeile, oder `null` fuer „vollstaendig“. */
export function luecke(position: ErfassungsPosition): Luecke | null {
  if (position.artikelId === null) return 'artikel'
  // Nur „kein ganzzahliger Wert lesbar“: Die Grenzen der Packungsgroesse sind
  // Fachregeln der RPC (SK042), nicht dieser Maske.
  if (position.einheit.art === 'packung' && position.einheit.groesse === null) return 'packung'
  if (position.anzahlGebinde === null) return 'anzahl'
  if (position.preisJeGebindeCent === null) return 'preis'
  return null
}

/**
 * Rohtexte einer uebernommenen Zeile: Stempel = sichtbare Einheit
 * (Etappe-1-Wache, Spez 3.16).
 *
 * Beide Stempel tragen die Einheit, die die Maske ZEIGT, also bei
 * Kastengroesse 1 'flasche' statt 'kasten'. Stuende dort die gespeicherte
 * Einheit, hielte der Getraenkewechsel eine uebernommene Zahl nicht als
 * „Flaschen“ fest, obwohl sie unter „Flaschen“ dasteht. Beide Felder tragen
 * eine Zahl, also sind beide Stempel gesetzt (siehe `Zeilentext`).
 *
 * Der Preis steht als reine Dezimalzahl („21,33“) und liest sich durch
 * leseGeldfeld auf den Cent genau zurueck; das Packungsfeld traegt nur bei
 * einer Packung die Groesse.
 */
export function zeilentextFuer(
  einheit: Einheit,
  kastengroesse: number,
  anzahl: number,
  preisCent: number,
  zusatz: { pfandCent: number | null; nummern: readonly string[]; pfandHerkunft?: PfandHerkunft } = {
    pfandCent: null,
    nummern: [],
  },
): Zeilentext {
  const sichtbar = sichtbareEinheit(einheit, kastengroesse)
  // Ohne Angabe 'getraenk', solange kein Pfand mitkommt; ein mitgegebenes
  // Pfand ohne Herkunft ist ein stehender Wert (siehe pfandHerkunftVon).
  const pfandHerkunft = zusatz.pfandHerkunft ?? (zusatz.pfandCent === null ? 'getraenk' : 'hand')
  return {
    anzahl: String(anzahl),
    preis: centAlsDezimal(preisCent),
    preisFehler: null,
    packung: einheit.art === 'packung' && einheit.groesse !== null ? String(einheit.groesse) : '',
    anzahlUnter: sichtbar,
    preisUnter: sichtbar,
    pfand: zusatz.pfandCent === null ? '' : centAlsDezimal(zusatz.pfandCent),
    pfandFehler: null,
    pfandHerkunft,
    nummern: nummernAlsText(zusatz.nummern),
  }
}
