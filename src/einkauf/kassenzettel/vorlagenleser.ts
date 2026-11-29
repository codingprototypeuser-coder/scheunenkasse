// Einen Kassenzettel mit der Vorlage seines Geschaefts lesen (Plan Kassenzettel-
// Vorlagen, Task 3). Reine Funktion: Die Vorlage sagt als Daten, wie ein Posten
// aussieht; hier steht nur, wie ihre Zeilen zu Posten werden. Was nicht ganz
// passt, wird nie geraten: Es geht nach nichtZugeordnet (E-P3), und eine
// Abweichung im Posten traegt eine Lesemarke (E-P4).

import { istKalendertag } from '../../lib/datetime'
import { leseDatum, zeilenAus } from './lesen'
import type { GelesenerZettel, Lesemarke, Vorlage, ZettelPosten } from './typen'
import { leseBetragsfeld, ohneRand, packungAusText, zerlegeZeile } from './zeile'

type Gruppen = Record<string, string | undefined>

const BETRAGSFELDER = ['einzel', 'pfandJe', 'ware', 'pfand', 'gesamt'] as const
type Feldname = (typeof BETRAGSFELDER)[number]

/** Eine gelesene Zeile eines Postens: Rohtext und die Gruppen des Ausdrucks. */
interface LeseZeile { roh: string; gruppen: Gruppen }

interface Feld { cent: number; marken: Lesemarke[] }

/** Zeilenanfang: kleingeschrieben, vorn alles bis zum ersten Buchstaben ab. */
function anfang(zeile: string): string {
  return zeile.toLowerCase().replace(/^[^\p{L}]+/u, '')
}

function beginntMit(zeile: string, woerter: readonly string[]): boolean {
  const a = anfang(zeile)
  return woerter.some((w) => a.startsWith(w))
}

/** Passt die Zeile zur Zeilenart und sind ihre Felder lesbar? Dann die Gruppen. */
function passt(vorlage: Vorlage, index: number, zeile: string): Gruppen | null {
  const treffer = vorlage.posten[index]?.muster.exec(zeile)
  if (treffer === null || treffer === undefined) return null
  const gruppen: Gruppen = { ...treffer.groups }
  for (const f of BETRAGSFELDER) {
    const wert = gruppen[f]
    if (wert !== undefined && leseBetragsfeld(wert) === null) return null
  }
  if (gruppen.anzahl !== undefined && !(Number(gruppen.anzahl) >= 1)) return null
  if (gruppen.name !== undefined && (gruppen.name.match(/\p{L}/gu)?.length ?? 0) < 2) return null
  return gruppen
}

function feldVon(zeilen: readonly LeseZeile[], name: Feldname): Feld | null {
  let wert: string | undefined
  for (const z of zeilen) wert = z.gruppen[name] ?? wert
  return wert === undefined ? null : leseBetragsfeld(wert)
}

function mit(marken: readonly Lesemarke[], ...mehr: readonly (readonly Lesemarke[])[]): Lesemarke[] {
  return [...new Set([...marken, ...mehr.flat()])]
}

/** Aus den Zeilen eines vollstaendigen Postens den Waren- und ggf. den Pfandposten bilden. */
function baue(zeilen: readonly LeseZeile[], erstesNr: number): ZettelPosten[] {
  let anzahl = 0
  let name = ''
  // Die Nummer des Geschaefts, wenn die Vorlage sie als Gruppe `nummer` liest
  // (Spez 3.31); sonst keine.
  let nummer: string | null = null
  for (const z of zeilen) {
    name = z.gruppen.name ?? name
    anzahl = z.gruppen.anzahl === undefined ? anzahl : Number(z.gruppen.anzahl)
    nummer = z.gruppen.nummer ?? nummer
  }
  const einzel = feldVon(zeilen, 'einzel')
  const pfandJe = feldVon(zeilen, 'pfandJe')
  const ware = feldVon(zeilen, 'ware')
  const pfand = feldVon(zeilen, 'pfand')
  const gesamt = feldVon(zeilen, 'gesamt')

  const M = einzel === null ? null : anzahl * einzel.cent
  const P = anzahl * (pfandJe?.cent ?? 0)
  const W = ware?.cent ?? null
  const Pf = pfand?.cent ?? null

  const paare: [number | null, number | null][] = [
    [W ?? M, Pf ?? P],
    [M, P],
    [M, Pf ?? P],
    [W ?? M, P],
  ]
  const erstes = paare[0] ?? [null, null]
  // Ohne ware und ohne einzel gibt es keinen Warenbetrag: dann kein Posten.
  let paar = erstes
  let abweichung = false
  if (gesamt !== null) {
    const gefunden = paare.find(([w, p]) => w !== null && p !== null && w + p === gesamt.cent)
    if (gefunden === undefined) abweichung = true
    else {
      paar = gefunden
      abweichung = gefunden !== erstes
    }
  }
  const [w, p] = paar
  if (w === null || p === null) return []

  const roh = zeilen.map((z) => z.roh).join(' / ')
  const markeWare: Lesemarke[] = mit(
    ware?.marken ?? [],
    einzel?.marken ?? [],
    gesamt?.marken ?? [],
    // Ein Pfand der Mengenzeile, das auf der Betragszeile fehlt (p = 0), ist eine Abweichung im Posten.
    abweichung || (p === 0 && P > 0) ? ['posten_passt_nicht'] : [],
  )
  const markePfand: Lesemarke[] = mit(
    pfand?.marken ?? [],
    pfandJe?.marken ?? [],
    gesamt?.marken ?? [],
    abweichung ? ['posten_passt_nicht'] : [],
  )

  const text = ohneRand(name).slice(0, 200)
  const posten: ZettelPosten[] = []
  const warePasst = M !== null && w === M && einzel !== null
  posten.push({
    nr: erstesNr,
    text,
    roh,
    art: 'ware',
    betragCent: w,
    menge: warePasst ? { anzahl, einzelCent: einzel.cent, abgeleitet: false } : null,
    korrektur: !warePasst && M !== null && einzel !== null ? { betragCent: M, anzahl, einzelCent: einzel.cent } : null,
    gehoertZu: null,
    packungsvorschlag: packungAusText(text),
    marken: warePasst || M === null ? markeWare : mit(markeWare, ['menge_passt_nicht']),
    artikelnummer: nummer,
  })
  if (p > 0) {
    const pfandPasst = p === P && pfandJe !== null
    posten.push({
      nr: erstesNr + 1,
      text: 'Pfand',
      roh,
      art: 'pfand',
      betragCent: p,
      menge: pfandPasst ? { anzahl, einzelCent: pfandJe.cent, abgeleitet: false } : null,
      korrektur: null,
      gehoertZu: erstesNr,
      packungsvorschlag: null,
      marken: pfandPasst ? markePfand : mit(markePfand, ['menge_passt_nicht']),
      artikelnummer: null,
    })
  }
  return posten
}

/** Der Betrag der ersten Zeile, die mit dem ersten passenden Wort beginnt; "EUR" am Ende zaehlt nicht (E-P8). */
function betragNach(zeilen: readonly string[], woerter: readonly string[], nie: readonly string[]): number | null {
  for (const wort of woerter) {
    const zeile = zeilen.find((z) => anfang(z).startsWith(wort) && !beginntMit(z, nie))
    if (zeile === undefined) continue
    return zerlegeZeile(zeile.replace(/\s*(?:EUR|€)\s*$/iu, ''), false)?.cent ?? null
  }
  return null
}

/**
 * Das Datum steht im Datumsbereich: den Zeilen vor der ersten Summen- oder
 * Endzeile, ohne Zeilen mit "tse" oder dem verlesenen "t5e" (N2-1,
 * Spezifikation 3.26). Die TSE-Zeilen tragen UTC oder eine Uhrzeit, die wie ein
 * Datum aussieht; sie zaehlen nie, auch nicht im Rueckfall. "t5e" zaehlt mit,
 * weil ohne lesbare Summenzeile sonst nichts die Zeile aus dem Bereich hielte.
 */
const TSE = /t[s5]e/i

function datumVon(vorlage: Vorlage, zeilen: readonly string[], ende: readonly string[]): string | null {
  const grenze = zeilen.findIndex((z) => beginntMit(z, ende))
  const bereich = zeilen.slice(0, grenze < 0 ? zeilen.length : grenze).filter((z) => !TSE.test(z))
  for (const zeile of bereich) {
    const g = vorlage.datum.exec(zeile)?.groups
    if (g === undefined) continue
    const kandidat = `${g.jahr ?? ''}-${(g.monat ?? '').padStart(2, '0')}-${(g.tag ?? '').padStart(2, '0')}`
    if (istKalendertag(kandidat)) return kandidat
  }
  return leseDatum(bereich)
}

/** Liest den erkannten Text eines Kassenzettels mit der Vorlage seines Geschaefts. */
export function leseMitVorlage(text: string, vorlage: Vorlage): GelesenerZettel {
  const zeilen = zeilenAus(text)
  const ende = [...vorlage.postenEnde, ...vorlage.summe.woerter, ...vorlage.summe.nie, ...vorlage.davon.ware, ...vorlage.davon.pfand]

  // Der Block beginnt an der ersten Zeile, auf die IRGENDEINE Zeilenart passt:
  // Ist die Namenszeile des ersten Postens unlesbar, bleiben seine Mengen- und
  // Betragszeile sichtbar (nichtZugeordnet) und verschwinden nicht im Kopf.
  const start = zeilen.findIndex((z) => vorlage.posten.some((_, i) => passt(vorlage, i, z) !== null))
  const blockEnde = start < 0 ? -1 : zeilen.findIndex((z, i) => i > start && beginntMit(z, ende))
  const bis = blockEnde < 0 ? zeilen.length : blockEnde
  const kopf = start < 0 ? zeilen : zeilen.slice(0, start)

  const posten: ZettelPosten[] = []
  const nichtZugeordnet: string[] = []
  let offen: LeseZeile[] = []

  for (const zeile of start < 0 ? [] : zeilen.slice(start, bis)) {
    const erwartet = passt(vorlage, offen.length, zeile)
    if (erwartet !== null) {
      offen.push({ roh: zeile, gruppen: erwartet })
      if (offen.length === vorlage.posten.length) {
        const gebaut = baue(offen, posten.length)
        // Kein Posten baubar: die Zeilen bleiben sichtbar, nie still verworfen.
        if (gebaut.length === 0) nichtZugeordnet.push(...offen.map((z) => z.roh))
        else posten.push(...gebaut)
        offen = []
      }
      continue
    }
    // Die Zeile passt nicht zur erwarteten Art: der angefangene Posten faellt weg (E-P3).
    nichtZugeordnet.push(...offen.map((z) => z.roh))
    offen = []
    const neu = passt(vorlage, 0, zeile)
    if (neu === null) nichtZugeordnet.push(zeile)
    else offen.push({ roh: zeile, gruppen: neu })
  }
  nichtZugeordnet.push(...offen.map((z) => z.roh))

  const summeCent = betragNach(zeilen, vorlage.summe.woerter, vorlage.summe.nie)
  return {
    kopf,
    posten,
    nichtZugeordnet,
    summeCent,
    summeQuelle: summeCent === null ? null : 'summenzeile',
    davon: {
      wareCent: betragNach(zeilen, vorlage.davon.ware, []),
      pfandCent: betragNach(zeilen, vorlage.davon.pfand, []),
    },
    datum: datumVon(vorlage, zeilen, ende),
    vorlage: vorlage.kennung,
    geschaeft: vorlage.kennung,
  }
}
