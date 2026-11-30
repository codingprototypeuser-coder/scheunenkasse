// Vom Zettel des Sprachmodells (KiZettel, Spez 3.41) zum gelesenen Zettel der
// Pruefung (GelesenerZettel). Reine Funktion.
//
// Danach laeuft alles wie nach dem Lesen auf dem Geraet: dieselben Proben
// (Summe, davon Ware, davon Pfand), dieselbe Pruefansicht, dieselben Wege zum
// Uebernehmen. Deshalb haelt sich diese Datei an die Bedeutung, die lesen.ts
// und vorlagenleser.ts den Feldern geben, und nicht an die des Modells:
//
// - `nr` laeuft 0, 1, 2 … in Zettelreihenfolge; die Nummern des Modells
//   zaehlen nur fuer `gehoertZuNr`.
// - Pfand und Zeilenrabatt haengen nur an einem Warenposten (zeilenpfandCent,
//   zeilenrabattCent in pruefen.ts suchen dort); Leergut haengt an keinem.
//   Nennt das Modell fuer positives Pfand keine Ware (oder keine, die Ware
//   ist), gilt Regel 8 aus lesen.ts: die naechste Ware darueber. Sonst ginge
//   die Ware ohne ihr Pfand hinein, und 0 heisst dort „kein Pfand“ (Spez
//   3.31). Ein Rabatt ohne Ware bleibt einer auf den ganzen Zettel.
// - `menge` steht nur, wenn Anzahl mal Einzelpreis genau den Zeilenbetrag
//   ergibt, ohne Spielraum (lesen.ts, Endabnahme F1). Sonst steht an einer Ware
//   der Vorschlag `korrektur` mit der Marke menge_passt_nicht, an Pfand und
//   Rabatt nur die Marke (vorlagenleser.ts: Pfand traegt nie eine Korrektur).
// - Eine Menge braucht eine ganze Anzahl: anzahlText geht durch leseGanzzahl.
//   Gewichtsware (kg) bekommt deshalb weder Menge noch Korrektur.
// - Der Betrag bleibt der gedruckte. Nur das Vorzeichen von Leergut und
//   Rabatt folgt dem Vertrag (negativ); widerspricht das Modell ihm, steht die
//   Marke posten_passt_nicht daran, damit die Zeile „unsicher gelesen“ zeigt.
//
// Die `hinweise` des Modells werden nicht angezeigt: Sie sind freier Text
// eines nicht vertrauenswuerdigen Dienstes, und der Abschnitt der Pruefung
// fuer nicht zugeordnete Zeilen zeigt Zeilen des Zettels, keine Kommentare.

import { istKalendertag } from '../../lib/datetime'
import type { KiPosten, KiZettel } from '../../lib/kassenzettelki'
import { erkenneVorlage } from './erkennung'
import type { GelesenerZettel, Lesemarke, ZettelPosten } from './typen'
import { packungAusText } from './zeile'

type Art = ZettelPosten['art']

/** Der Betrag als negative Zahl; aus 0 wird 0, nie -0. */
function negativ(cent: number): number {
  return cent === 0 ? 0 : -Math.abs(cent)
}

/** Art und Betrag nach dem Vertrag, dazu die Marke, wenn das Modell ihm widersprach. */
function artUndBetrag(p: KiPosten): { art: Art; betragCent: number; widerspruch: boolean } {
  const b = p.betragCent
  switch (p.art) {
    case 'ware':
      // Wie lesen.ts: ein negativer Betrag ist ein Rabatt.
      return b < 0 ? { art: 'rabatt', betragCent: b, widerspruch: true } : { art: 'ware', betragCent: b, widerspruch: false }
    case 'pfand':
      return { art: 'pfand', betragCent: b, widerspruch: false }
    case 'leergut':
      return { art: 'pfand', betragCent: negativ(b), widerspruch: b > 0 }
    case 'rabatt':
      return { art: 'rabatt', betragCent: negativ(b), widerspruch: b > 0 }
  }
}

/** Darf der Posten an einer Ware haengen? Positives Pfand und Rabatt; Leergut nie (Regel 8 in lesen.ts). */
function kannAnhaengen(art: Art, betragCent: number): boolean {
  return (art === 'pfand' && betragCent > 0) || art === 'rabatt'
}

interface Mengenteil {
  menge: ZettelPosten['menge']
  korrektur: ZettelPosten['korrektur']
  marke: Lesemarke | null
}

const OHNE_MENGE: Mengenteil = { menge: null, korrektur: null, marke: null }

/** Menge, Korrektur und Marke eines Postens nach den Regeln im Kopf dieser Datei. */
function mengeVon(p: KiPosten, art: Art, betragCent: number): Mengenteil {
  if (!p.mengeGedruckt || p.einheit === 'kg') return OHNE_MENGE
  const { anzahl } = p
  if (!Number.isInteger(anzahl) || anzahl < 1) return { ...OHNE_MENGE, marke: 'menge_passt_nicht' }

  if (art === 'ware') {
    if (anzahl * p.einzelCent === betragCent) {
      return { menge: { anzahl, einzelCent: p.einzelCent, abgeleitet: false }, korrektur: null, marke: null }
    }
    const korrektur = p.einzelCent > 0 ? { betragCent: anzahl * p.einzelCent, anzahl, einzelCent: p.einzelCent } : null
    return { menge: null, korrektur, marke: 'menge_passt_nicht' }
  }

  // Pfand, Leergut und Rabatt: Das Vorzeichen des Einzelpreises folgt dem
  // Betrag ("100x0.08" unter einem Leergut von -8,00 geht auf).
  const einzelCent = Math.sign(betragCent) * Math.abs(p.einzelCent)
  if (betragCent !== 0 && anzahl * einzelCent === betragCent) {
    return { menge: { anzahl, einzelCent, abgeleitet: false }, korrektur: null, marke: null }
  }
  return { ...OHNE_MENGE, marke: 'menge_passt_nicht' }
}

/** Summe und Quelle: gedruckt, sonst gegeben minus Rueckgeld (beide noetig), sonst der Kartenbetrag (lesen.ts, Regel 11). */
function summeVon(ki: KiZettel): Pick<GelesenerZettel, 'summeCent' | 'summeQuelle'> {
  if (ki.summeCent !== null) return { summeCent: ki.summeCent, summeQuelle: 'summenzeile' }
  const { gegebenCent, rueckgeldCent, kartenCent } = ki.zahlung
  if (gegebenCent !== null && rueckgeldCent !== null) {
    return { summeCent: gegebenCent - Math.abs(rueckgeldCent), summeQuelle: 'gegeben_minus_rueckgeld' }
  }
  if (kartenCent !== null) return { summeCent: kartenCent, summeQuelle: 'kartenbetrag' }
  return { summeCent: null, summeQuelle: null }
}

/**
 * Der gelesene Zettel aus der Antwort des Modells. Erwartet einen mit
 * pruefeKiAntwort geprueften Zettel (eindeutige Nummern, gehoertZuNr zeigt
 * auf einen vorhandenen Posten). `bonsImBild` entscheidet die Erfassung vorher.
 */
export function kiZettelAlsGelesen(ki: KiZettel): GelesenerZettel {
  const vorab = ki.posten.map((p) => ({ p, ...artUndBetrag(p) }))
  const platzVon = new Map(ki.posten.map((p, platz) => [p.nr, platz]))

  /** Die naechste Ware vor dem Platz, sonst null (Regel 8 in lesen.ts). */
  const wareDarueber = (platz: number): number | null => {
    for (let k = platz - 1; k >= 0; k--) if (vorab[k]?.art === 'ware') return k
    return null
  }

  const posten = vorab.map(({ p, art, betragCent, widerspruch }, nr): ZettelPosten => {
    const ziel = p.gehoertZuNr === null ? undefined : platzVon.get(p.gehoertZuNr)
    const genannt = ziel !== undefined && ziel !== nr && vorab[ziel]?.art === 'ware' ? ziel : null
    const gehoertZu = !kannAnhaengen(art, betragCent)
      ? null
      : (genannt ?? (art === 'pfand' ? wareDarueber(nr) : null))
    const teil = mengeVon(p, art, betragCent)
    const marken: Lesemarke[] = []
    if (!p.sicher) marken.push('ki_unsicher')
    if (widerspruch) marken.push('posten_passt_nicht')
    if (teil.marke !== null) marken.push(teil.marke)
    return {
      nr,
      text: p.text.slice(0, 200),
      roh: p.text,
      art,
      betragCent,
      menge: teil.menge,
      korrektur: teil.korrektur,
      gehoertZu,
      packungsvorschlag: art === 'ware' ? (p.packung ?? packungAusText(p.text)) : null,
      marken,
      // Die Nummer des Geschaefts (Spez 3.31); der Vertrag laesst nur Ziffern durch.
      artikelnummer: p.artikelnummer,
    }
  })

  // Der Name des Geschaefts steht als einzige Kopfzeile: lieferantVorschlag
  // und namensvorschlag lesen den Kopf. Die Vorlage braucht ihren Namen und
  // ein weiteres Wort (erkenneVorlage); das Modell liefert den Namen oft ohne
  // Ort ("Getraenkeland"), deshalb liest die Erkennung Name und Anschrift
  // zusammen, wie beim Lesen auf dem Geraet den ganzen Kopf.
  const name = ki.geschaeft === null ? '' : ki.geschaeft.trim()
  const anschrift = ki.anschrift === null ? '' : ki.anschrift.trim()
  const fuerErkennung = [name, anschrift].filter((z) => z !== '').join('\n')
  const vorlage = name === '' ? null : erkenneVorlage(fuerErkennung)

  return {
    kopf: name === '' ? [] : [name],
    posten,
    nichtZugeordnet: [],
    ...summeVon(ki),
    davon: { wareCent: ki.davon.wareCent, pfandCent: ki.davon.pfandCent },
    datum: ki.datum !== null && istKalendertag(ki.datum) ? ki.datum : null,
    // Gelesen hat keine Vorlage; das erkannte Geschaeft zaehlt fuer den Vorschlag (E-P5).
    vorlage: null,
    geschaeft: vorlage?.kennung ?? null,
  }
}
