// Die Uebernahme eines geprueften Kassenzettels in „Einkauf erfassen“
// (Spez 3.17, F-74, E7, E9, E10). Eine reine Funktion: Aus den Zettelzeilen
// und dem Formular entsteht die neue Positionsliste samt Rohtexten. Gebucht
// wird hier nichts; das bleibt bei „Einkauf speichern“.
//
// CENTGENAU (E7): Gerundet oder gemittelt wird nie. Dasselbe Getraenk mehrfach
// wird EINE Position, weil wareneingang_buchen ein Getraenk nur einmal je Beleg
// annimmt. Passen Einheit und Preis zusammen, summiert sich die Anzahl; sonst
// wird daraus eine Packung mit der Summe der Flaschen zur Summe der Cent,
// Anzahl 1 (E9). Bestand und Betrag sind danach genau die Summe der Teile.
//
// DIE GRENZEN von wareneingang_buchen (SK042) stehen hier noch einmal als
// Sperre, obwohl die Maske sonst keine Fachregel prueft: Nach dem
// Zusammenfassen nennt SK042 keine Zettelzeile mehr, an der man etwas aendern
// koennte. Die Sperre sagt es vorher, mit Satz.
//
// PFAND UND NUMMERN (Spez 3.31) reisen mit: Das Pfand einer Position ist die
// Summe des Pfands ihrer Teile, die Nummern vom Kassenzettel sind alle
// Nummern ihrer Teile ohne Doppelte, in Leserichtung. Ein Formularteil ohne
// eingetragenes oder gerechnetes Pfand (siehe unten) zaehlt dabei nicht mit;
// null ist das Pfand nur, wenn KEIN Teil eines traegt. Eine Zettelzeile
// traegt immer eines (0 ohne Pfandzeile), ein zusammengefasstes Pfand ist
// also nie „nicht eingetragen“, sobald der Zettel dabei ist.
//
// HERKUNFT (Spez 3.79): Jede Position vom Zettel traegt im Rohtext, woher ihr
// Pfand kommt: 'kassenzettel' fuer eine Zettelzeile allein, 'zusammengefasst'
// fuer mehrere Teile oder eine Zeile, die der Rabatt zur Packung gemacht hat.
// Dort laesst sich das Pfand nicht aus dem Getraenk nachrechnen (das
// Kastenpfand ging mit der Packung verloren), die Seite bietet dann keinen
// Abgleich an. Zeilen, die bleiben, behalten Rohtext und Herkunft.
//
// DAS GERECHNETE PFAND EINER FORMULARZEILE (Spez 3.79): Bei der Herkunft
// 'getraenk' steht es nie in position.pfandCent (siehe PfandHerkunft), es
// entsteht erst auf der Seite. Geht eine solche vollstaendige Zeile in eine
// Gruppe, fragt uebernimm die Seite ueber `gerechnetesPfand` und nimmt den
// Wert als Pfand dieses Teils; sonst verschwaende ein Betrag, der eben noch
// im Feld stand und in den Auftrag gegangen waere, still beim Zusammenfassen.
// Liefert die Seite null (am Getraenk kein Pfand eingetragen), zaehlt der
// Teil wie ein nicht eingetragenes Pfand. Zeilen, die bleiben, fragt
// uebernimm nicht: Sie behalten Objekt und Rohtext, und die Seite rechnet
// ihr Pfand weiter selbst. Ein gerechneter Wert in ihren Ablagen machte sie
// zur Herkunft 'hand' und froere ihn ein.
import { flaschenJeEinheit, sichtbareEinheit } from '../einheit'
import type { Einheit, ErfassungsPosition } from '../typen'
import { LEERER_TEXT, luecke, nummernAusText, pfandHerkunftVon, traegtEingaben, zeilentextFuer } from '../zeilentext'
import type { Zeilentext } from '../zeilentext'
import type { MerkAuftrag } from './typen'

/**
 * Eine gepruefte Zettelzeile mit Getraenk. `rabattCent` ist der Zeilenrabatt
 * als Betrag ohne Vorzeichen (>= 0). Der Aufrufer liefert nur brauchbare
 * Zeilen: Anzahl >= 1, Preis >= 0, und eine Packung traegt eine Groesse >= 1.
 * Zeilen, die das nicht erfuellen, laesst er weg, sie sperren dort ohnehin;
 * kommt doch eine an, wirft uebernimm (Programmierfehler, nie still).
 */
export interface UebernahmeZeile {
  artikelId: string
  einheit: Einheit
  anzahl: number
  preisCent: number
  rabattCent: number
  /** Das Pfand der Zettelzeile in Cent, 0 ohne Pfandzeile (Spez 3.31). */
  pfandCent: number
  /** Die Nummer des Geschaefts vor dem Namen; null = keine gelesen. */
  artikelnummer: string | null
}

/** Ein Teil einer Zusammenfassung oder ihr Ergebnis: Einheit, Anzahl, Preis je Einheit. */
export interface Teil {
  einheit: Einheit
  anzahl: number
  preisCent: number
}

/**
 * Was je Getraenk zusammengefasst wurde, fuer den Satz in
 * „Kassenzettel prüfen“. `teile` sind die Formularzeilen und Zettelzeilen VOR
 * dem Rabatt, in Leserichtung; `rabattCent` ist die Summe ihrer
 * Zeilenrabatte; `ergebnis` ist die Position, wie sie uebernommen wird.
 */
export interface Zusammenfassung {
  artikelId: string
  teile: Teil[]
  rabattCent: number
  ergebnis: Teil
}

export type UebernahmeSperre = 'flaschen' | 'anzahl' | 'preis' | 'hoechstpreis'

/** Der Satz je Sperre, wie ihn der Sperrgrund am „Übernehmen“ zeigt. */
export const SPERRSATZ: Readonly<Record<UebernahmeSperre, string>> = Object.freeze({
  flaschen: 'Zusammengefasst ergäbe ein Getränk mehr als 9999 Flaschen. Bitte den Einkauf aufteilen.',
  anzahl: 'Zusammengefasst ergäbe ein Getränk mehr als 9999 Stück. Bitte den Einkauf aufteilen.',
  preis: 'Ein Rabatt ist größer als der Preis seiner Zeile. Bitte Rabatt und Preis prüfen.',
  hoechstpreis: 'Ein Preis liegt über dem Höchstwert für eine Zeile des Einkaufs. Bitte den Preis prüfen.',
})

/** Die Reihenfolge, in der `sperren` die Sperren nennt; jede hoechstens einmal. */
const SPERR_REIHENFOLGE: readonly UebernahmeSperre[] = ['flaschen', 'anzahl', 'preis', 'hoechstpreis']

// Die Grenzen von wareneingang_buchen (20261125140000_lieferung_packung.sql):
// anzahl_gebinde und gebinde_groesse '^[1-9][0-9]{0,3}$', also 1 bis 9999,
// preis_je_gebinde_cent '^[0-9]{1,7}$', also 0 bis 9 999 999.
const KLEINSTE_ANZAHL = 1
const KLEINSTE_PACKUNG = 1
const KLEINSTER_PREIS_CENT = 0
const HOECHSTE_ANZAHL = 9999
const HOECHSTE_PACKUNG = 9999
const HOECHSTER_PREIS_CENT = 9_999_999

export interface Uebernahme {
  positionen: ErfassungsPosition[]
  texte: Record<string, Zeilentext>
  naechsteZeile: number
  zusammenfassungen: Zusammenfassung[]
  sperren: UebernahmeSperre[]
  /** Wie viele Zettelzeilen uebernommen wurden; Formularzeilen zaehlen nicht mit. */
  zeilenVomZettel: number
  /** Summe der Zettelzeilen nach Rabatt; Formularzeilen zaehlen nicht mit. */
  uebernommenCent: number
  /** Summe des Pfands der Zettelzeilen (Spez 3.31); Formularzeilen zaehlen nicht mit. */
  uebernommenPfandCent: number
}

/**
 * Der Formularstand, den uebernimm liest. `gerechnetesPfand` ist der Rueckruf
 * der Seite fuer das aus dem Getraenk gerechnete Pfand einer Zeile (Spez
 * 3.79, siehe Dateikopf): src/einkauf/kassenzettel/ kennt das Pfand am
 * Getraenk nicht, und die Rechnung soll an EINER Stelle stehen, an der auch
 * das Feld seinen Wert bekommt. null heisst „nichts zu rechnen“. Freiwillig:
 * Ohne den Rueckruf zaehlt ein solcher Teil wie ein nicht eingetragenes Pfand.
 */
export interface UebernahmeFormular {
  positionen: readonly ErfassungsPosition[]
  texte: Readonly<Record<string, Zeilentext>>
  naechsteZeile: number
  gerechnetesPfand?: (position: ErfassungsPosition) => number | null
}

/**
 * Was „Übernehmen“ in „Kassenzettel prüfen“ an die Seite gibt
 * (KassenzettelErfassung): die neue Positionsliste samt Rohtexten, Lieferant
 * und Lieferdatum aus der Pruefung und den Auftrag zum Merken. `merken` ist
 * null, wenn nichts zu merken oder zu vergessen ist (merkAuftrag in
 * pruefen.ts). Gebucht wird erst mit „Einkauf speichern“.
 */
export interface ZettelErgebnis {
  uebernahme: Uebernahme
  lieferantId: string
  lieferdatum: string
  merken: MerkAuftrag | null
  /** Das Leergut vom Zettel, ohne Vorzeichen; 0 ohne Leergutzeile (Spez 3.31). */
  leergutCent: number
}

/** Ein Teil samt Herkunft: vor und nach dem Zeilenrabatt. */
interface Quelle {
  vor: Teil
  nach: Teil
  rabattCent: number
  /** Regel 1 hat aus der Zeile eine Packung gemacht (Einheit oder Anzahl geaendert). */
  umgeformt: boolean
  /**
   * Pfand des Teils; null = an der Formularzeile nicht eingetragen (Spez
   * 3.31) und bei der Herkunft 'getraenk' auch nicht zu rechnen (Spez 3.79).
   */
  pfandCent: number | null
  /** Nummern vom Kassenzettel des Teils, in Leserichtung. */
  nummern: string[]
}

interface Gruppe {
  artikelId: string
  kastengroesse: number
  quellen: Quelle[]
  /** Die Zettelzeilen dieses Getraenks, in Zettelreihenfolge. */
  zettel: Quelle[]
  /**
   * Die Kennung der aufgefuellten Formularzeile, sonst null. Gesetzt heisst
   * zugleich: Der erste Zettelteil steckt schon in `quellen`. Die Kennung
   * bleibt nur, wenn die Zeile allein steht.
   */
  aufgefuellt: string | null
}

type Platz = { art: 'bleibt'; position: ErfassungsPosition } | { art: 'gruppe'; gruppe: Gruppe }

/**
 * Formular plus gepruefte Zettelzeilen ergeben die neue Positionsliste.
 *
 * Regeln (E7, E9, E10):
 * 1. Zeilenrabatt zuerst: Bei Anzahl 1 sinkt der Preis; sonst wird die Zeile
 *    eine Packung (Anzahl mal Flaschen je Einheit) zu Anzahl mal Preis minus
 *    Rabatt. Unter 0 Cent sperrt `preis`, und zwar je Zeile, bevor ein
 *    Zusammenfassen den Fehlbetrag verdecken kann.
 * 2. Formularzeilen ohne Eingaben fallen weg; alle anderen behalten Platz,
 *    Objekt und Rohtext, solange ihr Getraenk nicht auf dem Zettel steht.
 *    Ebenso eine vollstaendige Zeile mit Werten, die wareneingang_buchen
 *    abweist (Anzahl < 1, Preis < 0, Packungsgroesse < 1): Beide Parser lassen
 *    Vorzeichen und die 0 durch, und im Zusammenfassen ginge der Fehler still
 *    in einem buchbaren Ergebnis auf. So bleibt die Zeile stehen, und SK042
 *    nennt sie beim Speichern.
 * 3. Die ERSTE Formularzeile eines Getraenks vom Zettel, deren Zahlenfelder
 *    (Anzahl, Preis, Packungsgroesse) alle leer sind, nimmt dessen ersten
 *    Zettelteil auf. Jede andere unvollstaendige bleibt, wie sie ist, auch
 *    eine halb getippte mit Getraenk und einer Zahl (Endabnahme F6); die
 *    Zettelzeile kommt dann als eigene Zeile dazu.
 * 4. Je Getraenk vom Zettel eine Gruppe aus vollstaendigen Formularzeilen und
 *    Zettelteilen, am Platz ihres ersten Teils, sonst angehaengt in
 *    Zettelreihenfolge.
 * 5. Neue und zusammengefasste Zeilen bekommen `z${n}` ab naechsteZeile, von
 *    oben nach unten. Die aufgefuellte Zeile behaelt ihre Kennung nur, wenn
 *    nichts dazukommt.
 * 6. Grenzen von wareneingang_buchen als Sperre; das Ergebnis steht trotzdem da.
 * 7. `uebernommenCent` zaehlt nur die Zettelzeilen.
 *
 * Fehlt die Kastengroesse eines Getraenks vom Zettel, ist das ein
 * Programmierfehler und wirft; ebenso eine unbrauchbare Zettelzeile (siehe
 * `UebernahmeZeile`). Getraenke, die nur im Formular stehen, brauchen keine
 * Kastengroesse.
 */
export function uebernimm(
  formular: UebernahmeFormular,
  zeilen: readonly UebernahmeZeile[],
  kastengroessen: ReadonlyMap<string, number>,
): Uebernahme {
  const sperren = new Set<UebernahmeSperre>()
  let uebernommenCent = 0
  let uebernommenPfandCent = 0

  // Regel 1, je Zettelzeile. Die Gruppen entstehen in Zettelreihenfolge; die
  // Map behaelt die Reihenfolge des ersten Auftretens.
  const gruppen = new Map<string, Gruppe>()
  for (const zeile of zeilen) {
    let gruppe = gruppen.get(zeile.artikelId)
    if (gruppe === undefined) {
      gruppe = {
        artikelId: zeile.artikelId,
        kastengroesse: kastengroesseVon(kastengroessen, zeile.artikelId),
        quellen: [],
        zettel: [],
        aufgefuellt: null,
      }
      gruppen.set(zeile.artikelId, gruppe)
    }
    const quelle = nachRabatt(zeile, gruppe.kastengroesse)
    if (quelle.nach.preisCent < 0) sperren.add('preis')
    uebernommenCent += quelle.nach.anzahl * quelle.nach.preisCent
    uebernommenPfandCent += zeile.pfandCent
    gruppe.zettel.push(quelle)
  }

  // Regeln 2 bis 4: das Formular in Leserichtung.
  const plaetze: Platz[] = []
  const verankert = new Set<Gruppe>()
  const verankere = (gruppe: Gruppe) => {
    if (verankert.has(gruppe)) return
    verankert.add(gruppe)
    plaetze.push({ art: 'gruppe', gruppe })
  }

  for (const position of formular.positionen) {
    const text = formular.texte[position.zeilenId] ?? LEERER_TEXT
    if (!traegtEingaben(position, text)) continue
    const gruppe = position.artikelId === null ? undefined : gruppen.get(position.artikelId)
    if (gruppe === undefined) {
      plaetze.push({ art: 'bleibt', position })
      continue
    }
    if (luecke(position) === null) {
      const teil = teilAusFormular(position)
      if (teil === null) {
        // Vollstaendig, aber mit Werten, die die Datenbank abweist (Regel 2).
        plaetze.push({ art: 'bleibt', position })
        continue
      }
      gruppe.quellen.push({
        vor: teil,
        nach: teil,
        rabattCent: 0,
        umgeformt: false,
        // Spez 3.79: Bei 'getraenk' ist position.pfandCent immer null; der
        // Betrag, den das Feld zeigte, kommt von der Seite (siehe Dateikopf).
        // Jede andere Herkunft hat ihren Wert in der Ablage, auch ein bewusst
        // geleertes Feld ('hand', null), und wird nicht gefragt.
        pfandCent:
          pfandHerkunftVon(position, text) === 'getraenk'
            ? (formular.gerechnetesPfand?.(position) ?? null)
            : position.pfandCent,
        nummern: nummernAusText(text.nummern),
      })
      verankere(gruppe)
      continue
    }
    const erster = gruppe.zettel[0]
    if (gruppe.aufgefuellt === null && erster !== undefined && zahlenfelderLeer(position, text)) {
      gruppe.aufgefuellt = position.zeilenId
      gruppe.quellen.push(erster)
      verankere(gruppe)
      continue
    }
    plaetze.push({ art: 'bleibt', position })
  }

  // Die uebrigen Zettelteile hinter die Formularteile; Getraenke ohne Platz
  // im Formular ans Ende, in Zettelreihenfolge.
  for (const gruppe of gruppen.values()) {
    gruppe.quellen.push(...gruppe.zettel.slice(gruppe.aufgefuellt === null ? 0 : 1))
    verankere(gruppe)
  }

  // Regeln 5 und 6: Kennungen von oben nach unten, Rohtexte, Sperren.
  let naechsteZeile = formular.naechsteZeile
  const positionen: ErfassungsPosition[] = []
  const texte: Record<string, Zeilentext> = {}
  const zusammenfassungen: Zusammenfassung[] = []

  for (const platz of plaetze) {
    if (platz.art === 'bleibt') {
      positionen.push(platz.position)
      const text = formular.texte[platz.position.zeilenId]
      if (text !== undefined) texte[platz.position.zeilenId] = text
      continue
    }
    const { gruppe } = platz
    const ergebnis = fasseZusammen(gruppe.quellen.map((q) => q.nach), gruppe.kastengroesse, gruppe.artikelId)
    pruefeGrenzen(ergebnis, sperren)

    const allein = gruppe.quellen.length === 1
    // Ein bloss gesenkter Preis bei Anzahl 1 ist keine Zusammenfassung (U3).
    const zusammengefasst = !allein || gruppe.quellen.some((q) => q.umgeformt)
    const zeilenId = allein && gruppe.aufgefuellt !== null ? gruppe.aufgefuellt : `z${String(naechsteZeile++)}`
    const pfandCent = pfandDerTeile(gruppe.quellen)
    const nummern = [...new Set(gruppe.quellen.flatMap((q) => q.nummern))]
    positionen.push({
      zeilenId,
      artikelId: gruppe.artikelId,
      anzahlGebinde: ergebnis.anzahl,
      preisJeGebindeCent: ergebnis.preisCent,
      einheit: ergebnis.einheit,
      pfandCent,
    })
    texte[zeilenId] = zeilentextFuer(ergebnis.einheit, gruppe.kastengroesse, ergebnis.anzahl, ergebnis.preisCent, {
      pfandCent,
      nummern,
      pfandHerkunft: zusammengefasst ? 'zusammengefasst' : 'kassenzettel',
    })

    if (zusammengefasst) {
      zusammenfassungen.push({
        artikelId: gruppe.artikelId,
        teile: gruppe.quellen.map((q) => q.vor),
        rabattCent: gruppe.quellen.reduce((summe, q) => summe + q.rabattCent, 0),
        ergebnis,
      })
    }
  }

  return {
    positionen,
    texte,
    naechsteZeile,
    zusammenfassungen,
    sperren: SPERR_REIHENFOLGE.filter((sperre) => sperren.has(sperre)),
    zeilenVomZettel: zeilen.length,
    uebernommenCent,
    uebernommenPfandCent,
  }
}

/** Das Pfand einer Gruppe: Summe der eingetragenen Teile, null nur ohne jedes (siehe Dateikopf). */
function pfandDerTeile(quellen: readonly Quelle[]): number | null {
  const eingetragen = quellen.flatMap((q) => (q.pfandCent === null ? [] : [q.pfandCent]))
  return eingetragen.length === 0 ? null : eingetragen.reduce((summe, cent) => summe + cent, 0)
}

/**
 * Regel 3: Stehen alle Zahlenfelder der Zeile leer? Gemessen am Rohtext UND an
 * den gelesenen Werten, weil eine Zeile auch ohne Rohtext hereinkommen kann;
 * eine Zahl an einer der beiden Stellen heisst „angefangen“. Pfand und
 * Nummern zaehlen mit (Spez 3.31): Die aufgefuellte Zeile nimmt nur den
 * Zettelteil auf, ein dort getipptes Pfand ginge sonst still verloren.
 */
function zahlenfelderLeer(position: ErfassungsPosition, text: Zeilentext): boolean {
  return (
    text.anzahl === '' &&
    text.preis === '' &&
    text.packung === '' &&
    text.pfand === '' &&
    text.nummern.trim() === '' &&
    position.anzahlGebinde === null &&
    position.preisJeGebindeCent === null &&
    position.pfandCent === null &&
    !(position.einheit.art === 'packung' && position.einheit.groesse !== null)
  )
}

function kastengroesseVon(kastengroessen: ReadonlyMap<string, number>, artikelId: string): number {
  const groesse = kastengroessen.get(artikelId)
  if (groesse === undefined) throw new Error(`kastengroesse fehlt: ${artikelId}`)
  return groesse
}

/** Flaschen je Einheit; eine Packung ohne Groesse ist hier ein Programmierfehler. */
function flaschenJe(einheit: Einheit, kastengroesse: number, artikelId: string): number {
  const je = flaschenJeEinheit(einheit, kastengroesse)
  if (je === null) throw new Error(`packungsgroesse fehlt: ${artikelId}`)
  return je
}

/** Regel 1: der Zeilenrabatt, verrechnet mit seiner Zeile (E10). */
function nachRabatt(zeile: UebernahmeZeile, kastengroesse: number): Quelle {
  // Die Zusicherungen aus `UebernahmeZeile`: Eine unbrauchbare Zeile ginge
  // sonst im Zusammenfassen still in einem buchbaren Ergebnis auf.
  if (zeile.rabattCent < 0) throw new Error(`rabatt unter 0: ${zeile.artikelId}`)
  if (zeile.anzahl < KLEINSTE_ANZAHL) throw new Error(`anzahl unter 1: ${zeile.artikelId}`)
  if (zeile.preisCent < KLEINSTER_PREIS_CENT) throw new Error(`preis unter 0: ${zeile.artikelId}`)
  // Auch ohne Rabatt: Die Packungsgroesse muss feststehen, sonst laesst sich
  // die Zeile nicht zusammenfassen.
  const je = flaschenJe(zeile.einheit, kastengroesse, zeile.artikelId)
  if (je < KLEINSTE_PACKUNG) throw new Error(`packungsgroesse unter 1: ${zeile.artikelId}`)
  const vor: Teil = { einheit: zeile.einheit, anzahl: zeile.anzahl, preisCent: zeile.preisCent }
  const zusatz = { pfandCent: zeile.pfandCent, nummern: zeile.artikelnummer === null ? [] : [zeile.artikelnummer] }
  if (zeile.rabattCent === 0) return { vor, nach: vor, rabattCent: 0, umgeformt: false, ...zusatz }
  if (zeile.anzahl === 1) {
    return {
      vor,
      nach: { ...vor, preisCent: zeile.preisCent - zeile.rabattCent },
      rabattCent: zeile.rabattCent,
      umgeformt: false,
      ...zusatz,
    }
  }
  return {
    ...zusatz,
    vor,
    nach: {
      einheit: { art: 'packung', groesse: zeile.anzahl * je },
      anzahl: 1,
      preisCent: zeile.anzahl * zeile.preisCent - zeile.rabattCent,
    },
    rabattCent: zeile.rabattCent,
    umgeformt: true,
  }
}

/**
 * Der Teil einer VOLLSTAENDIGEN Formularzeile (luecke === null), oder null,
 * wenn ein Wert unter der Untergrenze von wareneingang_buchen liegt (Regel 2).
 * Die Obergrenzen prueft danach `pruefeGrenzen` am Ergebnis, mit Satz.
 */
function teilAusFormular(position: ErfassungsPosition): Teil | null {
  const { anzahlGebinde: anzahl, preisJeGebindeCent: preisCent, einheit } = position
  // luecke() === null sagt schon, dass beide Werte stehen; die Abfrage auf
  // null ist nur fuer den Typpruefer und keine zweite Fassung der Regel.
  if (anzahl === null || preisCent === null) return null
  if (anzahl < KLEINSTE_ANZAHL || preisCent < KLEINSTER_PREIS_CENT) return null
  if (einheit.art === 'packung' && (einheit.groesse === null || einheit.groesse < KLEINSTE_PACKUNG)) return null
  return { einheit, anzahl, preisCent }
}

/**
 * Regel 4 auf den Werten NACH dem Rabatt: gleiche sichtbare Einheit, gleiche
 * Flaschen je Einheit und gleicher Preis summieren die Anzahl (die Einheit des
 * ersten Teils bleibt); sonst eine Packung mit der Summe der Flaschen zur
 * Summe der Cent, Anzahl 1.
 */
function fasseZusammen(teile: readonly Teil[], kastengroesse: number, artikelId: string): Teil {
  const [erster] = teile
  if (erster === undefined) throw new Error(`gruppe ohne teil: ${artikelId}`)
  const art = sichtbareEinheit(erster.einheit, kastengroesse)
  const je = flaschenJeEinheit(erster.einheit, kastengroesse)
  const gleich = teile.every((teil) =>
    sichtbareEinheit(teil.einheit, kastengroesse) === art &&
    flaschenJeEinheit(teil.einheit, kastengroesse) === je &&
    teil.preisCent === erster.preisCent)
  if (gleich) {
    return { einheit: erster.einheit, anzahl: summe(teile, (teil) => teil.anzahl), preisCent: erster.preisCent }
  }
  return {
    einheit: {
      art: 'packung',
      groesse: summe(teile, (teil) => teil.anzahl * flaschenJe(teil.einheit, kastengroesse, artikelId)),
    },
    anzahl: 1,
    preisCent: summe(teile, (teil) => teil.anzahl * teil.preisCent),
  }
}

function summe(teile: readonly Teil[], wert: (teil: Teil) => number): number {
  return teile.reduce((bisher, teil) => bisher + wert(teil), 0)
}

/** Regel 6: die Grenzen von wareneingang_buchen am Ergebnis einer Gruppe. */
function pruefeGrenzen(ergebnis: Teil, sperren: Set<UebernahmeSperre>): void {
  if (ergebnis.einheit.art === 'packung' && ergebnis.einheit.groesse !== null && ergebnis.einheit.groesse > HOECHSTE_PACKUNG) {
    sperren.add('flaschen')
  }
  if (ergebnis.anzahl > HOECHSTE_ANZAHL) sperren.add('anzahl')
  if (ergebnis.preisCent > HOECHSTER_PREIS_CENT) sperren.add('hoechstpreis')
}

/**
 * Der Satz zu einer Zusammenfassung, wie ihn „Kassenzettel prüfen“ zeigt. Er
 * endet VOR dem Betrag: auf „für“ genau dann, wenn `ergebnis.anzahl === 1`,
 * sonst auf „zu je“.
 *
 * Der Betrag dahinter ist IMMER `<Betrag cent={z.ergebnis.preisCent} />`, der
 * Preis je Einheit, und nie Anzahl mal Preis: „… zu 1 Packung mit 30 Flaschen
 * für“ <Betrag> bzw. „… zu 3 Kästen oder Kartons zu je“ <Betrag>.
 *
 * Genannt wird die SICHTBARE Einheit (ein Kasten bei Kastengroesse 1 heisst
 * „Flasche“). Die Wortgruppen stehen nur als ganzes Literal da, nie
 * zusammengesetzt: text:woerter liest sie so, wie sie am Bildschirm stehen.
 */
export function zusammenfassungSatz(z: Zusammenfassung, kastengroesse: number): string {
  const teile = aufzaehlung(z.teile.map((teil) => teilText(teil, kastengroesse)))
  const rabatt = z.rabattCent > 0 ? ' mit Rabatt' : ''
  const schluss = z.ergebnis.anzahl === 1 ? 'für' : 'zu je'
  return `${teile}${rabatt} zusammengefasst zu ${teilText(z.ergebnis, kastengroesse)} ${schluss}`
}

function teilText(teil: Teil, kastengroesse: number): string {
  const n = teil.anzahl
  switch (sichtbareEinheit(teil.einheit, kastengroesse)) {
    case 'kasten':
      return n === 1 ? '1 Kasten oder Karton' : `${String(n)} Kästen oder Kartons`
    case 'flasche':
      return n === 1 ? '1 Flasche' : `${String(n)} Flaschen`
    case 'packung': {
      const kopf = n === 1 ? '1 Packung' : `${String(n)} Packungen`
      const groesse = teil.einheit.art === 'packung' ? teil.einheit.groesse : null
      // Ohne Groesse kommt hier nichts an (uebernimm wirft vorher); der Zweig
      // haelt nur den Typ ehrlich.
      if (groesse === null) return kopf
      return groesse === 1 ? `${kopf} mit 1 Flasche` : `${kopf} mit ${String(groesse)} Flaschen`
    }
  }
}

/** „a“, „a und b“, „a, b und c“. */
function aufzaehlung(teile: readonly string[]): string {
  if (teile.length <= 1) return teile.join('')
  return `${teile.slice(0, -1).join(', ')} und ${teile[teile.length - 1] ?? ''}`
}
