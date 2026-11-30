// Einen ganzen Kassenzettel lesen (F-74, Etappe 2).
//
// Eine reine Funktion: Sie bekommt den erkannten Text und liefert Kopf,
// Posten (Ware, Pfand, Rabatt), die Zeilen, die nichts wurden, die Summe, die
// "davon"-Zeilen und das Datum. Was eine einzelne Zeile ist, entscheidet
// zeile.ts; hier steht nur, wie die Zeilen zusammengehoeren. Die Nummern in
// den Kommentaren sind die Regeln des Plans (Task 5), "Rulings" die
// Entscheidungen des Controllers dazu. Grundsatz wie dort: lieber eine Zeile
// nicht lesen als falsch lesen. Was nicht zuzuordnen ist, steht in
// `nichtZugeordnet`, damit die Pruefung es zeigen kann.

import { istKalendertag } from '../../lib/datetime'
import type { GelesenerZettel, Lesemarke, Mengenzeile, ZettelPosten } from './typen'
import { istKgZeile, istStueckpreisZeile, leseMengenzeile, leseMengenzeileLueckig, mengeImNamen, ohneRand, ohneWaehrung, packungAusText, RAND_VORN, zerlegeZeile } from './zeile'

/**
 * Regel 2: das erste Wort einer Summenzeile. Nach dem Wort kein Buchstabe,
 * damit "Summenkarte" keine ist; nur "gesamt" darf weitergehen
 * (Gesamtbetrag, Gesamtsumme). Das letzte Muster deckt Summe, SUME, SUHHE,
 * SUMHE, Endsumme und das gelesene "Nndsumme". Am linken Rand fehlt oder
 * verlesen sich oft der erste Buchstabe von "Endsumme" ("Sndsumme",
 * "SNndsumme", "zNndsumme"): vor "nd" stehen bis zu zwei Buchstaben, die einem
 * E aehneln. Andere ("Handsumme") sind keine Summenzeile.
 */
const SUMME = /^(?:zu\s*zahlen|gesamt\p{L}*|total|endbetrag|(?:[efsznbh]{0,2}nd)?s[uü][mhn]{1,3}e)(?!\p{L})/iu

/** Regel 2: Die Zwischensumme ist weder Summe noch Posten, auch als "Zw.-Summe". */
const ZWISCHENSUMME = /^zw(?:ischen)?[-.\s]*s[uü][mhn]{1,3}e/iu

/** Rulings 4: die Kartenwoerter (Spike parser.mjs:12), fuer Stopp und Nachlauf. */
const KARTENWOERTER = /kreditkarte|ec[- ]?karte|girocard|visa|mastercard|maestro|kartenzahlung/.source

/**
 * Regel 3 mit Rulings 4: Stoppwoerter nur als ERSTES Wort, sonst beendete
 * "bar" aus "SALATBAR" den Block vor dem ersten Posten. Die meisten stehen
 * als ganzes Wort (kein Buchstabe danach: "Barilla" und "Ustersbacher" sind
 * Ware). Die Steuerwoerter sind Wortstaemme, weil sie zusammengesetzt
 * gedruckt werden (Steuersatz, Nettobetrag, "MwSteuer" bei Hoffmann).
 * Rueckgeld auch mit 1 oder I statt l (Edeka liest "Rueckge1d").
 */
const STOPP = new RegExp(
  String.raw`^(?:(?:bar|gegeben|${KARTENWOERTER}|r[üu]ckge[l1I]d|ust|kundenbeleg)(?!\p{L})|geg\.|mwst|steuer|netto|brutto)`,
  'iu',
)

/** Regel 11: Mit der ersten Steuerzeile endet der Nachlauf. */
const STEUERZEILE = /^(?:mwst|ust(?!\p{L})|steuer|netto|brutto)/iu

/** Regel 11: gegeben und Rueckgeld im Nachlauf, wieder als erstes Wort. */
const GEGEBEN = /^(?:(?:bar|gegeben)(?!\p{L})|geg\.)/iu
const RUECKGELD = /^r[üu]ckge[l1I]d(?!\p{L})/iu

/** Regel 11: ein Kartenwort irgendwo in der Zeile ("Kartenart : girocard"). */
const KARTENWORT = new RegExp(String.raw`(?<!\p{L})(?:${KARTENWOERTER})(?!\p{L})`, 'iu')

/** Rulings 4: Zeilen, die mit "Posten:" beginnen, werden uebergangen. */
const POSTENZAHL = /^posten\s*:/iu

/** Regel 6: Pfand, Pfandflasche, Pfandkasten, Pfandwert, Leergut ... */
const PFAND = /^(?:pfand|leergut|einweg|mehrweg)/iu

/** Regel 8: ein Rabatt auf den ganzen Zettel. */
const ZETTELRABATT = /coupon|gutschein|bonus|%/iu

/**
 * Regel 12: T.M.JJ oder T.M.JJJJ, Trenner . / -, je ein Leerzeichen erlaubt.
 * Als Vorausschau, damit jede Startstelle einer Zeile geprueft wird und ein
 * ungueltiger Treffer den naechsten nicht verdeckt. Fixrunde 1: Direkt vor
 * dem Tag steht weder Ziffer noch Trenner, sonst begaenne in "8.30-12.30"
 * hinter dem Punkt ein Datum 30-12-30.
 */
const DATUM = /(?<![\d./-])(?=(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?(\d{4}|\d{2})(?!\d))/g

/** Regel 1, zweiter Teil: gepruefte Form ohne vorderen Rand und Unterstriche. */
function pruefform(zeile: string): string {
  return zeile.replace(RAND_VORN, '').replace(/_/g, '')
}

/** Ein Posten waehrend des Lesens, mit dem, was nur hier gebraucht wird. */
interface Arbeitsposten {
  posten: ZettelPosten
  zeilen: number[] // Indizes der Rohzeilen des Postens
  betragszeile: string
  packung: number | null // aus der zugeordneten Mengenzeile
  mengeVergeben: boolean // traegt schon Menge, Ableitung oder Korrektur
}

type Eintrag = { art: 'posten'; a: Arbeitsposten } | { art: 'menge'; m: Mengenzeile; i: number }

/** Eine Zeile ohne Betrag, die als Name des naechsten Postens wartet (Regel 5). */
interface Wartend {
  zeile: string
  i: number
  imBlock: boolean
}

interface Block {
  eintraege: Eintrag[]
  nichtZugeordnet: string[]
  summeCent: number | null
  nachlaufAb: number | null // erste Zeile des Nachlaufs, null ohne Blockende
}

/** Regel 6: weniger als zwei Buchstaben im Namen. */
function ohneNamen(name: string): boolean {
  return (name.match(/\p{L}/gu) ?? []).length < 2
}

/** Regel 2, dritter Punkt (Rulings 2): der Betrag einer Summenzeile, ohne Blockmodus. */
function summeAb(zeilen: readonly string[], i: number): { cent: number | null; nachlaufAb: number } {
  // "Summe: 6,90 EUR": die Waehrung hinter dem Betrag ist kein Steuerkennzeichen (E-P8)
  const eigen = zerlegeZeile(ohneWaehrung(zeilen[i] ?? ''), false)
  if (eigen !== null) return { cent: eigen.cent, nachlaufAb: i + 1 }
  // Die reine Betragszeile direkt danach: nichts ausser dem Betrag (und Rand).
  const naechste = zeilen[i + 1]
  const danach = naechste === undefined ? null : zerlegeZeile(ohneWaehrung(naechste), false)
  if (danach !== null && danach.name === '') return { cent: danach.cent, nachlaufAb: i + 2 }
  return { cent: null, nachlaufAb: i + 1 }
}

/**
 * Regel 4, zweiter Weg: Eine Mengenzeile, deren Text die Texterkennung
 * verloren hat ("5x 20 5 3 11.99"), gilt nur, wenn die Zeile davor oder
 * danach genau Anzahl mal Einzelpreis als Betrag traegt (5 x 11,99 = 59,95).
 * Ohne diese Rechnung bleibt sie, was sie war: ein Betrag ohne Namen.
 */
function bestaetigteLueckigeMenge(zeilen: readonly string[], i: number): Mengenzeile | null {
  const m = leseMengenzeileLueckig(zeilen[i] ?? '')
  if (m === null) return null
  const nachbarn = [zeilen[i - 1], zeilen[i + 1]]
  const stimmt = nachbarn.some((n) => n !== undefined && zerlegeZeile(n, true)?.cent === m.anzahl * m.einzelCent)
  return stimmt ? { anzahl: m.anzahl, einzelCent: m.einzelCent, packung: null } : null
}

/** Regeln 2 bis 7: liest Zeile fuer Zeile bis zum Ende des Warenblocks. */
function leseBlock(zeilen: readonly string[]): Block {
  const eintraege: Eintrag[] = []
  const nichtZugeordnet: string[] = []
  let imBlock = false
  let wartend: Wartend | null = null
  // Index der letzten Stueckpreiszeile ("50,000 St 1,18"); die Betragszeile
  // direkt danach kann die wiederholte Zeilensumme sein.
  let stueckpreisAn = -2

  // Regel 5: Eine im Block entstandene Namenszeile, die kein Posten nahm,
  // bleibt sichtbar; eine aus dem Kopf verfaellt still.
  const verwirf = () => {
    if (wartend?.imBlock === true) nichtZugeordnet.push(wartend.zeile)
    wartend = null
  }
  const ende = (summeCent: number | null, nachlaufAb: number | null): Block => {
    verwirf()
    return { eintraege, nichtZugeordnet, summeCent, nachlaufAb }
  }

  for (const [i, zeile] of zeilen.entries()) {
    const pruef = pruefform(zeile)

    // Regel 2
    if (ZWISCHENSUMME.test(pruef)) continue
    if (SUMME.test(pruef)) {
      const summe = summeAb(zeilen, i)
      return ende(summe.cent, summe.nachlaufAb)
    }

    // Regel 3. Rulings 3: Der Nachlauf beginnt MIT der Stoppzeile, denn
    // "Geg. BAR EUR 2,00" ist selbst der gegebene Betrag.
    if (POSTENZAHL.test(pruef)) continue
    if (STOPP.test(pruef)) {
      if (imBlock) return ende(null, i)
      continue
    }
    if (/^eur$/iu.test(ohneRand(pruef))) {
      imBlock = true
      continue
    }

    // Regel 4. Die Mengenzeile gehoert schon zu einem Posten; mit ihr
    // beginnt der Block wie mit dem ersten Betrag (Regel 7).
    const menge = leseMengenzeile(zeile) ?? bestaetigteLueckigeMenge(zeilen, i)
    if (menge !== null) {
      eintraege.push({ art: 'menge', m: menge, i })
      imBlock = true
      continue
    }
    if (istKgZeile(zeile)) {
      nichtZugeordnet.push(zeile)
      continue
    }

    // Mengen- und Einzelpreiszeile unter einem Posten: nie Posten, sichtbar.
    if (istStueckpreisZeile(zeile)) {
      nichtZugeordnet.push(zeile)
      stueckpreisAn = i
      continue
    }

    // Regel 5
    const teil = zerlegeZeile(zeile, imBlock)
    if (teil !== null && imBlock && ohneNamen(teil.name) && !teil.artikelnummer) {
      // Eine Zeile aus nur Betrag, gleich dem letzten Posten und direkt hinter
      // seiner Stueckpreiszeile, wiederholt dessen Zeilensumme: Sie gehoert
      // zu ihm. Jeder andere Betrag bleibt ein Posten, die Probe zeigt ihn.
      const letzter = eintraege.at(-1)
      if (stueckpreisAn === i - 1 && letzter?.art === 'posten' && teil.cent === letzter.a.posten.betragCent && teil.cent > 0) {
        letzter.a.zeilen.push(i)
        continue
      }
      // Ein Betrag 0,00 ohne Namen ("0,00% 0,00") aendert keine Summe.
      if (teil.cent === 0) {
        nichtZugeordnet.push(zeile)
        continue
      }
    }
    if (teil === null) {
      if (/\p{L}{3,}/u.test(zeile)) {
        verwirf()
        wartend = { zeile, i, imBlock }
      } else if (imBlock && /\d/.test(zeile)) {
        nichtZugeordnet.push(zeile)
      }
      continue
    }

    // Endabnahme F2: die Mengenform am Ende des Namensteils, NUR an einem
    // Warenposten; Pfand und Rabatt bleiben, wie sie sind. Ob der Posten Ware
    // ist, haengt am Text und damit daran, ob er den wartenden Namen nimmt
    // (Regel 6 unten, dieselbe Bedingung). Geht "N x P" genau auf (Q1), gilt
    // der Restname, und auch fuer ihn muss der Posten Ware bleiben.
    const nimmtWartenden = (name: string) =>
      wartend !== null && !PFAND.test(name) && (teil.artikelnummer || ohneNamen(name))
    const istWare = (name: string) =>
      teil.cent >= 0 && !PFAND.test(nimmtWartenden(name) && wartend !== null ? ohneRand(wartend.zeile) : name)
    const imNamen = istWare(teil.name) ? mengeImNamen(teil.name, teil.cent) : null
    const mengeInZeile = imNamen?.art === 'menge' && istWare(imNamen.rest) ? imNamen : null
    const name = mengeInZeile?.rest ?? teil.name

    // Regel 6
    let text = name
    const marken: Lesemarke[] = [...teil.marken]
    const zeilenDesPostens = [i]
    // Fixrunde 1: Eine Pfandzeile traegt ihren Namen selbst und nimmt nie den
    // wartenden, auch mit Artikelnummer. Sonst wuerde aus "#12345 Pfandflasche"
    // unter einer Hinweiszeile Ware mit dem Namen des Hinweises.
    if (nimmtWartenden(name) && wartend !== null) {
      text = ohneRand(wartend.zeile)
      marken.push('name_aus_vorzeile')
      zeilenDesPostens.unshift(wartend.i)
      wartend = null
    } else {
      // Im Kopf ist ein Betrag ohne Namen kein Posten ("16225 0,50"), im
      // Block schon: Dort steht er zwischen Waren.
      if (!imBlock && ohneNamen(name)) continue
      // Ein Posten mit eigenem Namen beendet das Warten: Der Name gehoerte
      // zu keinem Betrag.
      verwirf()
    }
    imBlock = true
    const art: ZettelPosten['art'] = PFAND.test(text) ? 'pfand' : teil.cent < 0 ? 'rabatt' : 'ware'
    // Q2: Die Mengenform steht da, ihre Rechnung geht nicht auf, und sie ist
    // keine Literangabe. Vielleicht ging eine Menge verloren.
    if (imNamen?.art === 'passtNicht') marken.push('betrag_im_namen')
    const posten: ZettelPosten = {
      nr: eintraege.filter((e) => e.art === 'posten').length,
      text: text.slice(0, 200),
      roh: '',
      art,
      betragCent: teil.cent,
      menge: mengeInZeile === null
        ? null
        : { anzahl: mengeInZeile.anzahl, einzelCent: mengeInZeile.einzelCent, abgeleitet: false },
      korrektur: null,
      gehoertZu: null,
      packungsvorschlag: null,
      marken,
      // Nur die Nummer der Betragszeile: Die Vorzeile, deren Namen der Posten
      // nimmt, ist ein Hinweis und keine Ware mit eigener Nummer.
      artikelnummer: teil.nummer,
    }
    eintraege.push({
      art: 'posten',
      a: { posten, zeilen: zeilenDesPostens, betragszeile: zeile, packung: null, mengeVergeben: mengeInZeile !== null },
    })
  }
  return ende(null, null)
}

/**
 * Regel 8: Pfand und Rabatt an den naechsten Warenposten darueber. Fixrunde 1:
 * nur positives Pfand. Negatives ist eine Leergutrueckgabe und gehoert zu
 * keiner Ware.
 */
function haengeAn(alle: readonly Arbeitsposten[]): void {
  let letzteWare: ZettelPosten | null = null
  const mitRabatt = new Set<number>()
  for (const { posten, betragszeile } of alle) {
    if (posten.art === 'ware') {
      letzteWare = posten
      continue
    }
    if (letzteWare === null) continue
    if (posten.art === 'pfand') {
      if (posten.betragCent > 0) posten.gehoertZu = letzteWare.nr
      continue
    }
    // Das "%" steht oft hinten am Namen, und ohneRand hat es dort abgeschnitten
    // ("Rabatt 10% -0,30" heisst "Rabatt 10"). Deshalb auch die Zeile selbst.
    const aufDenZettel = ZETTELRABATT.test(posten.text) || ZETTELRABATT.test(betragszeile)
    if (!mitRabatt.has(letzteWare.nr) && !aufDenZettel) {
      posten.gehoertZu = letzteWare.nr
      mitRabatt.add(letzteWare.nr)
    }
  }
}

/**
 * Regel 9. Nachbarn einer Mengenzeile sind die Posten jeder Art direkt vor
 * und direkt nach ihr in der Lesereihenfolge, ohne eine andere Mengenzeile
 * dazwischen, die noch keine Mengenzeile tragen (auch keine Ableitung oder
 * Korrektur). Erst die eindeutigen Faelle; ihre Mehrheit bestimmt den Brauch
 * des Zettels (Mengenzeile UNTER ihrem Posten wie bei Lidl oder UEBER ihm wie
 * bei Aldi und Hoffmann), und der entscheidet die uebrigen.
 */
function ordneMengenZu(eintraege: readonly Eintrag[], zeilen: readonly string[], nichtZugeordnet: string[]): void {
  const nachbarn = (k: number) => {
    const vor = eintraege[k - 1]
    const nach = eintraege[k + 1]
    return {
      oben: vor?.art === 'posten' && !vor.a.mengeVergeben ? vor.a : null,
      unten: nach?.art === 'posten' && !nach.a.mengeVergeben ? nach.a : null,
    }
  }
  // Endabnahme F1: genau, ohne Spielraum. Mit einem Cent Toleranz stimmte die
  // Probe (sie rechnet mit dem Zeilenbetrag), und uebernommen wurde Anzahl
  // mal Einzelpreis, also ein Cent daneben, ohne Satz. Eine Abweichung geht
  // jetzt ueber die Korrektur und die Marke menge_passt_nicht.
  const passt = (m: Mengenzeile, a: Arbeitsposten) =>
    m.anzahl !== null && m.anzahl * m.einzelCent === a.posten.betragCent
  const vergib = (m: Mengenzeile, i: number, a: Arbeitsposten) => {
    a.mengeVergeben = true
    a.packung = m.packung
    a.zeilen.push(i)
  }
  const setzeMenge = (m: Mengenzeile, i: number, a: Arbeitsposten, anzahl: number) => {
    a.posten.menge = { anzahl, einzelCent: m.einzelCent, abgeleitet: false }
    vergib(m, i, a)
  }

  let ueber = 0
  let unter = 0
  const offen: { m: Mengenzeile; i: number; k: number }[] = []
  for (const [k, e] of eintraege.entries()) {
    if (e.art !== 'menge') continue
    const { m, i } = e
    const { oben, unten } = nachbarn(k)
    const po = oben !== null && passt(m, oben)
    const pu = unten !== null && passt(m, unten)
    if (po && !pu && oben !== null && m.anzahl !== null) {
      setzeMenge(m, i, oben, m.anzahl)
      unter++
    } else if (pu && !po && unten !== null && m.anzahl !== null) {
      setzeMenge(m, i, unten, m.anzahl)
      ueber++
    } else {
      offen.push({ m, i, k })
    }
  }

  const brauch = ueber > unter ? 'ueber' : unter > ueber ? 'unter' : null
  for (const { m, i, k } of offen) {
    const { oben, unten } = nachbarn(k)
    const ziel = oben !== null && unten !== null ? (brauch === 'ueber' ? unten : oben) : (oben ?? unten)
    if (ziel === null) {
      nichtZugeordnet.push(zeilen[i] ?? '')
      continue
    }
    // Endabnahme F3: Geht die Rechnung bei BEIDEN Nachbarn auf, die jetzt
    // noch frei sind, ist die Wahl geraten oder nur vom Brauch entschieden.
    // Das sagt die Marke, auch wenn der Brauch richtig liegt.
    const mehrdeutig = oben !== null && unten !== null && passt(m, oben) && passt(m, unten)
    const betrag = ziel.posten.betragCent
    if (m.anzahl !== null && passt(m, ziel)) {
      setzeMenge(m, i, ziel, m.anzahl)
      if (mehrdeutig) ziel.posten.marken.push('menge_mehrdeutig')
    } else if (m.anzahl === null && m.einzelCent > 0 && betrag % m.einzelCent === 0 && betrag >= m.einzelCent) {
      // Hoffmann rechts: "20er KASTEN a 11,99" ohne Anzahl, 47,96 = 4 x 11,99
      ziel.posten.menge = { anzahl: betrag / m.einzelCent, einzelCent: m.einzelCent, abgeleitet: true }
      ziel.posten.marken.push('menge_abgeleitet')
      vergib(m, i, ziel)
    } else if (m.anzahl !== null) {
      ziel.posten.korrektur = { betragCent: m.anzahl * m.einzelCent, anzahl: m.anzahl, einzelCent: m.einzelCent }
      ziel.posten.marken.push('menge_passt_nicht')
      vergib(m, i, ziel)
    } else {
      nichtZugeordnet.push(zeilen[i] ?? '')
    }
  }
}

interface Nachlauf {
  wareCent: number | null
  pfandCent: number | null
  gegebenCent: number | null
  rueckgeldCent: number | null
  karteCent: number | null
}

/** Regel 11: hoechstens 14 Zeilen ab Blockende, bis zur ersten Steuerzeile. */
function leseNachlauf(zeilen: readonly string[], ab: number | null): Nachlauf {
  const n: Nachlauf = { wareCent: null, pfandCent: null, gegebenCent: null, rueckgeldCent: null, karteCent: null }
  if (ab === null) return n
  let kartenzeile: number | null = null
  for (const [k, zeile] of zeilen.slice(ab, ab + 14).entries()) {
    const pruef = pruefform(zeile)
    if (STEUERZEILE.test(pruef)) break
    const cent = zerlegeZeile(zeile, false)?.cent ?? null
    if (/^davon\s+ware/iu.test(pruef)) {
      n.wareCent ??= cent
    } else if (/^davon\s+pfand/iu.test(pruef)) {
      n.pfandCent ??= cent
    } else if (RUECKGELD.test(pruef)) {
      n.rueckgeldCent ??= cent === null ? null : Math.abs(cent)
    } else if (GEGEBEN.test(pruef)) {
      n.gegebenCent ??= cent
    } else if (KARTENWORT.test(pruef)) {
      kartenzeile = k
      n.karteCent ??= cent
    } else if (kartenzeile !== null && k - kartenzeile <= 4 && /^eur$/iu.test(zerlegeZeile(zeile, false)?.name ?? '')) {
      // "EUR 24,16" unter "Kartenzahlung" (Aldi)
      n.karteCent ??= cent
    }
  }
  return n
}

/** Regel 12: das erste gueltige Datum des ganzen Zettels als 'JJJJ-MM-TT'. */
export function leseDatum(zeilen: readonly string[]): string | null {
  for (const zeile of zeilen) {
    for (const treffer of zeile.matchAll(DATUM)) {
      const [, tag = '', monat = '', jahrText = ''] = treffer
      const jahr = jahrText.length === 2 ? 2000 + Number(jahrText) : Number(jahrText)
      if (jahr < 2000 || jahr > 2099) continue
      const kandidat = `${jahr}-${monat.padStart(2, '0')}-${tag.padStart(2, '0')}`
      if (istKalendertag(kandidat)) return kandidat
    }
  }
  return null
}

/** Regel 1, erster Teil: Zeilen trennen, Leerraum zusammenfassen, leere Zeilen weglassen. */
export function zeilenAus(text: string): string[] {
  return text
    .split('\n')
    .map((z) => z.replace(/\s+/g, ' ').trim())
    .filter((z) => z !== '')
}

/** Liest den erkannten Text eines Kassenzettels. */
export function leseZettel(text: string): GelesenerZettel {
  const zeilen = zeilenAus(text)

  const block = leseBlock(zeilen)
  const { eintraege, nichtZugeordnet } = block
  const alle = eintraege.flatMap((e) => (e.art === 'posten' ? [e.a] : []))
  haengeAn(alle)
  ordneMengenZu(eintraege, zeilen, nichtZugeordnet)

  for (const a of alle) {
    // Regel 10
    if (a.posten.art === 'ware') a.posten.packungsvorschlag = a.packung ?? packungAusText(a.posten.text)
    a.posten.roh = [...a.zeilen]
      .sort((x, y) => x - y)
      .map((i) => zeilen[i] ?? '')
      .join(' / ')
  }

  // Regel 7: Kopf sind die Zeilen vor der ersten, die zu einem Posten
  // gehoert (Name, Menge oder Betrag). Ohne solche Zeile ist alles Kopf.
  const ersteZeilen = eintraege.map((e) => (e.art === 'menge' ? e.i : Math.min(...e.a.zeilen)))
  const kopfEnde = ersteZeilen.length === 0 ? zeilen.length : Math.min(...ersteZeilen)

  // Regel 11: Nur ohne Summe zaehlt der Zahlungsblock, gegeben vor Karte.
  // Fixrunde 1: gegeben minus Rueckgeld nur, wenn BEIDE Betraege lesbar sind.
  // Ohne lesbares Rueckgeld waere "gegeben" die Summe, und die Probe stimmte
  // mit einem Geldschein statt mit dem Kassenzettel.
  const nachlauf = leseNachlauf(zeilen, block.nachlaufAb)
  let summeCent = block.summeCent
  let summeQuelle: GelesenerZettel['summeQuelle'] = summeCent === null ? null : 'summenzeile'
  if (summeCent === null && nachlauf.gegebenCent !== null && nachlauf.rueckgeldCent !== null) {
    summeCent = nachlauf.gegebenCent - nachlauf.rueckgeldCent
    summeQuelle = 'gegeben_minus_rueckgeld'
  } else if (summeCent === null && nachlauf.karteCent !== null) {
    summeCent = nachlauf.karteCent
    summeQuelle = 'kartenbetrag'
  }

  return {
    kopf: zeilen.slice(0, kopfEnde),
    posten: alle.map((a) => a.posten),
    nichtZugeordnet,
    summeCent,
    summeQuelle,
    davon: { wareCent: nachlauf.wareCent, pfandCent: nachlauf.pfandCent },
    datum: leseDatum(zeilen),
    vorlage: null,
    geschaeft: null,
  }
}
