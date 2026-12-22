import { useId, useState } from 'react'
import { Link } from 'react-router'

import { Aufklappknopf } from '../../components/Aufklappknopf'
import { Betrag } from '../../components/Betrag'
import { Filtersymbol } from '../../components/Filtersymbol'
import { Hinweis } from '../../components/Hinweis'
import { Datumsfeld } from '../../components/Datumsfeld'
import { Handlungssymbol } from '../../components/Handlungssymbol'
import { Knopf } from '../../components/Knopf'
import { Pfeilsymbol } from '../../components/Pfeilsymbol'
import { Warten } from '../../components/Warten'
import { ladeArtikel } from '../../data/artikel'
import type { Artikel } from '../../data/artikel'
import { ladeLieferanten } from '../../data/lieferant'
import type { Lieferant } from '../../data/lieferant'
import { ladeLieferungen } from '../../data/wareneingang'
import type { Lieferung, LieferungsFilter } from '../../einkauf/typen'
import { artikelName } from '../../lib/artikelname'
import { unlesbarSatz } from '../../lib/datumswert'
import { einenMonatVorher, formatiereDatum, heuteBerlin, istKalendertag } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import { Seitenzweck } from '../../hilfe/Seitenzweck'
import { GeloeschtHinweis } from './LoeschenAktion'

/**
 * Die Lieferungsliste (Etappe 9, F-23) — gefiltert nach Zeitraum, Lieferant
 * und Artikel.
 *
 * Der Client kommt als Prop — Komponenten kennen die Datenbank nicht
 * (CLAUDE.md, Schichtung); die Abfragen stehen in src/data/wareneingang.ts.
 *
 * Diese Seite ist KEINE Sicherheitsgrenze. Wer Wareneingaenge sehen darf,
 * entscheiden RLS und die Guards der Datenbank; RequireRolle blendet die Seite
 * nur aus.
 *
 * LESEND, ohne Aktionsspalte: F-23 zeigt Lieferscheine an, es gibt nichts zu
 * bearbeiten oder zu stornieren. Geoeffnet wird ein Einkauf ueber sein Datum
 * (Spezifikation 3.31, Vorbild der Datumslink in Inventur.tsx); die Seite
 * dahinter (EinkaufDetail.tsx) zeigt alles, was gespeichert ist. Die Liste
 * ist auch am Telefon eine Tabelle mit einer Zeile je Einkauf
 * (Spezifikation 3.34), keine `kartenliste`.
 */

/** Wohin der Leerzustand fuehrt. Die Route legt Aufgabe 6 an (F-22). */
const ERFASSEN_PFAD = '/verwaltung/einkauf/neu'

/**
 * Der Stand vor dem ersten Ladevorgang und nach einem Fehler. Auf Modulebene,
 * weil er an keinem Zustand haengt — und ausgeschrieben getypt, damit die
 * Ausbreitung unten drei benannte Listen ergibt und nicht dreimal `never[]`.
 */
const NICHTS: [Lieferung[], Lieferant[], Artikel[]] = [[], [], []]

/**
 * Der Zeitraum, mit dem die Seite oeffnet (Spez 3.49): bis heute, von genau
 * einem Kalendermonat vorher. Ist der heutige Tag nicht lesbar, bleibt der
 * Filter leer wie vor 3.49, statt ein Feld mit einem unlesbaren Wert zu
 * fuellen.
 */
function vorgabeZeitraum(heute: string): LieferungsFilter {
  if (!istKalendertag(heute)) return {}
  return { vonDatum: einenMonatVorher(heute), bisDatum: heute }
}

/** Ob genau der Vorgabezeitraum angewandt ist, ohne weitere Auswahl. */
function istVorgabe(filter: LieferungsFilter, vorgabe: LieferungsFilter): boolean {
  const schluessel = new Set([...Object.keys(filter), ...Object.keys(vorgabe)]) as Set<keyof LieferungsFilter>
  return [...schluessel].every((k) => filter[k] === vorgabe[k])
}

/** Ob ueberhaupt gefiltert wird. Eine leere Angabe heisst „nicht filtern“. */
function istGesetzt(filter: LieferungsFilter): boolean {
  return Object.values(filter).some((wert) => wert !== undefined && wert !== '')
}

export function Einkauf({ client }: { client: Kassenclient }) {
  /*
   * ZWEI ZUSTAENDE UND NICHT EINER: `filter` ist, was in den Feldern steht,
   * `angewandt` ist, wonach die stehende Liste geladen wurde. Ohne die
   * Trennung liefe bei jedem Tastendruck im Datumsfeld eine Abfrage hinaus,
   * und der Spaltenkopf der Positionsspalte (unten) spraeche von einem
   * Artikelfilter, der die Zahlen darunter noch gar nicht betrifft.
   */
  /*
   * VORBELEGT UND ANGEWANDT (Spez 3.49): Die Seite oeffnet mit dem letzten
   * Monat in Von und Bis, und die erste Abfrage laedt genau ihn. Ein
   * vorbelegtes Feld, das die Liste darunter nicht betraefe, waere eine
   * Behauptung. Einmal beim Einhaengen festgehalten: Wer ueber Mitternacht
   * auf der Seite bleibt, behaelt seinen Zeitraum.
   */
  const [vorgabe] = useState<LieferungsFilter>(() => vorgabeZeitraum(heuteBerlin()))
  const [filter, setFilter] = useState<LieferungsFilter>(vorgabe)
  const [angewandt, setAngewandt] = useState<LieferungsFilter>(vorgabe)

  /*
   * ABHAENGIGKEITSLISTE [client], NICHT [client, angewandt] (Ruling R186,
   * Vorbild Bons.tsx:146-153). Der Filterzustand steht NEBEN useAsync;
   * umgeschaltet wird ueber `neuLaden()`.
   *
   * WAS useAsync WIRKLICH TUT — nachgerechnet, damit hier keine Begruendung
   * steht, die es nicht gibt: useAsync.ts:226 behaelt die stehende Liste bei
   * JEDEM Durchlauf, auch bei einem Wechsel der ABHAENGIGKEITEN. Die Phase
   * bleibt 'bereit', nur `laedtNach` wird wahr. Mit [client, angewandt] fiele
   * die Liste also NICHT in den Ladezustand; die beiden Formen sind am
   * Bildschirm nicht unterscheidbar, und kein Test dieser Seite koennte sie
   * auseinanderhalten. Wer hier „sonst faellt die Liste in den Ladezustand“
   * liest, liest eine Behauptung, die useAsync widerlegt.
   *
   * WARUM TROTZDEM [client]:
   * 1. useAsync.ts:38-48 sagt ausdruecklich, dass diese Breite NICHT
   *    stillschweigend zu erben ist — sie geht ueber Ruling R61 hinaus.
   *    src/pages/Bestand.tsx ist der erste Aufrufer mit einer ECHTEN
   *    Abhaengigkeit und schreibt seine eigene Entscheidung dort aus; diese
   *    Seite erbt sie nicht stillschweigend, sondern entscheidet fuer sich:
   *    [client] bleibt richtig, weil hier eine HANDLUNG laedt (Punkt 2).
   * 2. So haengt der Durchlauf an einer HANDLUNG („Filtern“) und nicht an
   *    einer Zustandsaenderung. Es gibt genau eine Stelle, an der geladen
   *    wird, und damit genau eine, an der die Wache gegen den zweiten Klick
   *    steht. Mit [client, angewandt] startete jede neue OBJEKTIDENTITAET
   *    einen Durchlauf — `angewandt` muesste seine Identitaet dann hueten,
   *    und wer die beiden Zustaende spaeter zu einem zusammenzoege, feuerte
   *    mit jedem Tastendruck im Datumsfeld eine Abfrage.
   *
   * DIE BEIDEN AUSWAHLFELDER LADEN IM SELBEN DURCHLAUF. Ein zweites useAsync
   * daneben haette einen eigenen Lade-, Fehler- und Nachladezustand, den die
   * Seite dann gegen diesen abwaegen muesste; so gibt es genau eine Wahrheit
   * darueber, ob die Ansicht steht. Gezeigt werden ALLE Eintraege, auch
   * stillgelegte: In einem FILTER ist eine inaktive Zeile eine gueltige Suche
   * — anders als in der Erfassungsmaske, die nur buchbare Stammdaten anbietet.
   */
  const zustand = useAsync(
    () =>
      Promise.all([
        ladeLieferungen(client, angewandt),
        ladeLieferanten(client),
        ladeArtikel(client),
      ]),
    [client],
  )

  const [lieferungen, lieferanten, artikel] = zustand.daten ?? NICHTS

  /**
   * Ein GELEERTES Feld loescht seinen Schluessel, statt '' stehen zu lassen.
   *
   * `ladeLieferungen` behandelt beides gleich (src/data/wareneingang.ts:131-146),
   * die Unterscheidung traegt trotzdem: `{}` ist die ehrliche Aussage „es wird
   * nicht gefiltert“, und `istGesetzt` weiter unten entscheidet daran, WELCHEN
   * der beiden Leerzustaende die Seite zeigt. Ein zurueckgelassenes '' liesse
   * sie „Der Filter laesst nichts uebrig“ sagen, wo gar nichts gefiltert wird.
   */
  function setzeFilter(feld: keyof LieferungsFilter, wert: string) {
    setFilter((bisher) => {
      const neu = { ...bisher }
      if (wert === '') delete neu[feld]
      else neu[feld] = wert
      return neu
    })
  }

  /**
   * Die Wache gegen den zweiten Klick (Ruling R85, Vorbild `beiNeuLaden` in
   * Bestand.tsx).
   * Sie ist der Gurt und nicht die Sperre — dass kein zweiter gleichzeitiger
   * Durchlauf hinausgeht, sichert useAsync selbst zu. Und sie steht HIER und
   * nicht als `disabled` am Knopf (Ruling R46): Sperrt der Browser den gerade
   * geklickten Knopf, nimmt er ihm im selben Zug den Fokus.
   */
  function filtern() {
    if (zustand.laedtNach) return
    // Spez 3.55: Ein halb ausgefuelltes Datum liefert '' und fiele sonst
    // still aus dem Filter. Der Satz steht schon seit dem Verlassen des
    // Feldes; gefiltert wird erst, wenn er weg ist.
    if (datumSatz !== null) return
    setAngewandt(filter)
    zustand.neuLaden()
  }

  /** Der Weg zurueck aus dem zu engen Filter — beide Zustaende auf einmal. */
  function alleZeigen() {
    if (zustand.laedtNach) return
    setFilter({})
    setAngewandt({})
    // Spez 3.58: leert auch eine halbe Eingabe in den Datumsfeldern samt Satz.
    setZuruecksetzung((n) => n + 1)
    zustand.neuLaden()
  }

  const gefiltert = istGesetzt(angewandt)
  const [filterOffen, setFilterOffen] = useState(false)
  const filterId = useId()
  const [unlesbar, setUnlesbar] = useState({ von: false, bis: false })
  const [zuruecksetzung, setZuruecksetzung] = useState(0)
  const datumSatz = unlesbar.von ? unlesbarSatz('Von', 'date') : unlesbar.bis ? unlesbarSatz('Bis', 'date') : null
  /** Ein unlesbares Datum haelt die Felder am Telefon offen. */
  const filterSichtbar = filterOffen || datumSatz !== null
  const datumSatzId = useId()

  /*
   * DER EHRLICHE SPALTENKOPF (siehe src/einkauf/typen.ts an `positionen`).
   *
   * Dieselbe Einbettung filtert und zaehlt: Ist der Artikelfilter gesetzt,
   * enthaelt `positionen` nur noch die Zeilen DIESES Artikels — ein
   * Lieferschein mit fuenf Positionen stuende dann mit „1“ neben seiner VOLLEN
   * Summe. Der Kopf sagt das hin, damit niemand Positionszahl und Belegsumme
   * gegeneinander rechnet.
   *
   * Er haengt an `angewandt` und NICHT an `filter`: Massgeblich ist, wonach
   * die Zahlen darunter geladen wurden, nicht, was gerade im Feld steht.
   */
  const positionenKopf =
    angewandt.artikelId !== undefined && angewandt.artikelId !== ''
      ? 'Positionen mit diesem Getränk'
      : 'Positionen'

  // Was die Liste gerade zeigt, fuer das Telefon mit zugeklapptem Filter.
  // Ebenfalls aus `angewandt`, aus demselben Grund.
  const { vonDatum, bisDatum } = angewandt
  const gewaehltesGetraenk = artikel.find((a) => a.id === angewandt.artikelId)
  const gezeigtSatz =
    [
      vonDatum ? `${bisDatum ? '' : 'ab '}${formatiereDatum(vonDatum)}` : null,
      bisDatum ? `bis ${formatiereDatum(bisDatum)}` : null,
      lieferanten.find((l) => l.id === angewandt.lieferantId)?.name ?? null,
      gewaehltesGetraenk ? artikelName(gewaehltesGetraenk.bezeichnung, gewaehltesGetraenk.groesse) : null,
    ]
      .filter((teil) => teil !== null)
      .join(' ') || 'Alle Einkäufe'

  return (
    <div className="flex flex-col gap-6">
      <GeloeschtHinweis />
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="text-xl font-semibold tracking-tight">Einkauf</h2>
          {/* DAUERHAFT und nicht nur im Leerzustand (Befund B24). Stuende der
              Weg zur Erfassungsmaske allein im Leerzustand, waere die
              Haupthandlung dieser Etappe ab dem ERSTEN gebuchten Wareneingang
              nur noch ueber die Adresszeile erreichbar. Form und Beschriftung
              wie src/pages/verwaltung/Lieferanten.tsx:228-236: ein „Neu“ neben
              der Ueberschrift, dazu die ausfuehrliche Handlung im Leerzustand.

              EIN <Link> UND KEIN <Knopf>: Hier wird navigiert und nicht ein
              Dialog geoeffnet — ein Knopf nimmt dem Verweis das mittlere
              Mausrad, das Kontextmenue und die Vorschau der Adresse. Die
              Knopfoptik traegt die Klasse, wie am Leerzustandsverweis in
              src/pages/Bestand.tsx.

              „Neu“ UND NICHT „Wareneingang erfassen“: Der Leerzustand traegt
              den ausfuehrlichen Wortlaut. Hiesse dieser Verweis genauso, gaebe
              es im Leerzustand zwei Verweise desselben Namens — mehrdeutig fuer
              jede Hilfstechnik und fuer jede Abfrage danach. */}
          <Link
            to={ERFASSEN_PFAD}
            className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
          >
            <Handlungssymbol name="neu" />
            Neu
          </Link>
        </div>
        <Seitenzweck kennung="einkauf" />
      </div>

      {zustand.phase === 'laedt' && <Warten text="Die Einkäufe werden geladen …" />}

      {/* RULING R85 — DIE RUECKMELDUNG BEIM NACHLADEN. Seit Ruling R61 baut
          ein Nachladevorgang die Liste nicht mehr ab; ohne diesen Satz
          quittierte „Filtern“ den Klick also mit NICHTS, und der naechste
          Griff waere der zweite Klick. role="status" und nicht "alert": Es ist
          nichts schiefgegangen (Ruling R37/R40). */}
      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Einkäufe werden neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Einkäufe konnten nicht geladen werden"
          aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          {/* Der Satz des Datenmoduls unveraendert, kein eigener Wortlaut und
              kein zweites Einwickeln (Ruling R25). Und ausdruecklich KEINE
              leere Liste daneben: Eine Stoerung darf nicht aussehen wie
              „noch nichts gebucht“. */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && (
        <>
          {/* Die Filterleiste erscheint nicht, solange ueberhaupt nichts
              gebucht ist: Ein Filter ueber einer leeren Datenbank hat nichts
              einzugrenzen. Sobald gefiltert WURDE, bleibt sie stehen — sonst
              gaebe es keinen Weg zurueck aus einem zu engen Filter. Gleiche
              Ueberlegung wie an der Knopfgruppe in src/pages/Bestand.tsx.

              ODER zustand.laedtNach (Befund B2): `alleZeigen()` setzt
              `angewandt` synchron auf `{}`, `gefiltert` wird also SOFORT
              false, waehrend `zustand.daten` noch die leere Trefferliste des
              zu engen Filters traegt. Ohne diesen dritten Zweig verschwaende
              die Leiste fuer das ganze Nachlade-Fenster. */}
          {(lieferungen.length > 0 || gefiltert || zustand.laedtNach) && (
            <div>
            {/* Am Telefon steht nur, was gezeigt wird; die vier Felder nahmen
                dort ein Drittel des Bildes ein (Spez 3.99). Ein unlesbares
                Datum bleibt sichtbar. */}
            <div className="flex items-center justify-between gap-3 md:hidden">
              <p className="min-w-0 text-sm text-text-schwach">{gezeigtSatz}</p>
              <Aufklappknopf
                offen={filterSichtbar}
                steuert={filterId}
                symbol={<Pfeilsymbol offen={filterSichtbar} />}
                className="-mr-3 inline-flex shrink-0"
                // Mit unlesbarem Datum bleibt er auf, auch wenn es danach stimmt:
                // Sonst verschwaende das Feld mitten in der Eingabe.
                onClick={() => setFilterOffen(datumSatz !== null || !filterOffen)}
              >
                Filter
              </Aufklappknopf>
            </div>
            <div
              id={filterId}
              role="group"
              aria-label="Einkauf filtern"
              className={`flex-wrap items-end gap-3 max-md:pt-2 ${filterSichtbar ? 'flex' : 'hidden md:flex'}`}
            >
              <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial">
                <span>Von</span>
                {/* Datumsfeld: `appearance-none`, weil iOS Safari sonst
                    `width: 100%` ignoriert und „Bis“ zu eng heranrueckt. */}
                <Datumsfeld
                  art="date"
                  aria-describedby={unlesbar.von ? datumSatzId : undefined}
                  aria-invalid={unlesbar.von}
                  wert={filter.vonDatum ?? ''}
                  zuruecksetzen={zuruecksetzung}
                  aufAenderung={(wert) => setzeFilter('vonDatum', wert)}
                  aufUnlesbar={(u) => setUnlesbar((bisher) => ({ ...bisher, von: u }))}
                />
              </label>

              <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial">
                <span>Bis</span>
                <Datumsfeld
                  art="date"
                  aria-describedby={unlesbar.bis ? datumSatzId : undefined}
                  aria-invalid={unlesbar.bis}
                  wert={filter.bisDatum ?? ''}
                  zuruecksetzen={zuruecksetzung}
                  aufAenderung={(wert) => setzeFilter('bisDatum', wert)}
                  aufUnlesbar={(u) => setUnlesbar((bisher) => ({ ...bisher, bis: u }))}
                />
              </label>

              <label className="flex basis-full flex-col gap-1 sm:basis-auto">
                <span>Geschäft</span>
                <div className="relative">
                  <select
                    // `appearance-none`: iOS Safari haelt sich bei select
                    // sonst an eine eigene, kleinere Hoehe und ignoriert
                    // `min-h-touch` (gemessen am Geraet: ~29px statt 44px,
                    // 19.09.2026) — dieselbe Familie von Fehlern wie beim
                    // Datumsfeld. Nimmt den nativen Pfeil mit, deshalb der
                    // eigene daneben.
                    className="min-h-touch w-full appearance-none rounded-kachel border border-feldrand bg-flaeche px-3 pr-9"
                    value={filter.lieferantId ?? ''}
                    onChange={(e) => {
                      setzeFilter('lieferantId', e.target.value)
                    }}
                  >
                    <option value="">alle</option>
                    {lieferanten.map((eintrag) => (
                      <option key={eintrag.id} value={eintrag.id}>
                        {eintrag.name}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                    <Pfeilsymbol offen={false} />
                  </span>
                </div>
              </label>

              <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial">
                <span>Getränk</span>
                <div className="relative">
                  <select
                    className="min-h-touch w-full appearance-none rounded-kachel border border-feldrand bg-flaeche px-3 pr-9"
                    value={filter.artikelId ?? ''}
                    onChange={(e) => {
                      setzeFilter('artikelId', e.target.value)
                    }}
                  >
                    <option value="">alle</option>
                    {artikel.map((eintrag) => (
                      <option key={eintrag.id} value={eintrag.id}>
                        {artikelName(eintrag.bezeichnung, eintrag.groesse)}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                    <Pfeilsymbol offen={false} />
                  </span>
                </div>
              </label>

              <Knopf
                betonung="haupt"
                aria-label="Filtern"
                // `|| undefined` statt schlicht laedtNach: Sonst stuende hier
                // dauerhaft aria-busy="false" — gueltig, aber Laerm im Baum
                // der Barrierefreiheit.
                aria-busy={zustand.laedtNach || undefined}
                onClick={filtern}
                // `ml-auto` statt sich auf das Wachstum von Artikel zu
                // verlassen: Das traegt nur, solange Artikel `flex-1`
                // hat (< sm). Ab sm waechst nichts mehr in der Zeile, der
                // Knopf sass dann direkt hinter Artikel statt am Rand —
                // `ml-auto` schiebt ihn an das Ende JEDER Zeile, in der er
                // steht, unabhaengig von der Breite.
                className="ml-auto min-w-touch shrink-0"
              >
                <Filtersymbol />
              </Knopf>
              {datumSatz !== null && (
                <p id={datumSatzId} role="alert" className="basis-full text-sm text-gefahr">
                  {datumSatz}
                </p>
              )}
            </div>
            </div>
          )}

          {/* ZWEI LEERZUSTAENDE UND NICHT EINER. Sie verlangen verschiedene
              naechste Handgriffe: Der eine schickt in die Erfassungsmaske, der
              andere weitet den Filter. Ein gemeinsamer Satz waere an einer der
              beiden Stellen falsch — und eine leere Flaeche ohne Satz ist
              laut CLAUDE.md ein Fehler.

              Die Titel tragen keinen Punkt (Ruling R26); der vollstaendige
              Satz steht darunter.

              UND NICHT zustand.laedtNach (Befund B2): Waehrend des Umlaufs
              nach „Alle zeigen“ traegt `lieferungen` noch die leere
              Trefferliste des zu engen Filters, und `gefiltert` ist schon
              false — ohne diese Bedingung behauptete der Satz „Es ist noch
              kein Wareneingang gebucht“, waehrend gerade nachgeladen wird.
              Die stehende Ansage weiter oben traegt das Fenster bereits. */}
          {lieferungen.length === 0 && !gefiltert && !zustand.laedtNach && (
            <Hinweis
              titel="Noch nichts gespeichert"
              aktionen={
                <Link
                  to={ERFASSEN_PFAD}
                  className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
                >
                  <Handlungssymbol name="neu" />
                  Einkauf erfassen
                </Link>
              }
            >
              <p>
                Es ist noch kein Einkauf gespeichert. Sobald der erste Einkauf erfasst ist, steht
                er hier.
              </p>
            </Hinweis>
          )}

          {/* Nur der Vorgabezeitraum, und er ist leer (Spez 3.49): Niemand
              hat gefiltert, also nicht „Der Filter lässt nichts übrig“. Ob
              es ueberhaupt einen Einkauf gibt, sagt erst „Alle zeigen“; dann
              steht, wenn keiner da ist, der Satz „noch kein Einkauf“. */}
          {lieferungen.length === 0 && gefiltert && istVorgabe(angewandt, vorgabe) && !zustand.laedtNach && (
            <Hinweis hoeflich titel="Im letzten Monat kein Einkauf" aktionen={<Knopf onClick={alleZeigen}>Alle zeigen</Knopf>}>
              <p>Mit „Alle zeigen“ stehen auch ältere Einkäufe da.</p>
            </Hinweis>
          )}

          {lieferungen.length === 0 && gefiltert && !istVorgabe(angewandt, vorgabe) && !zustand.laedtNach && (
            // `hoeflich` (Ruling R37): Der Leerzustand ist die Antwort auf
            // „Filtern“. Ohne die Ansage faende eine Verwalterin am
            // Screenreader nur heraus, dass die Tabelle verschwunden ist.
            // Und NICHT waehrend zustand.laedtNach (Befund B2): Klickt
            // jemand aus DIESEM Leerzustand auf „Filtern“ ein zweites Mal
            // mit einer noch immer zu engen Auswahl, soll der Satz nicht
            // schon waehrend des Nachladens den alten Treffer behaupten.
            <Hinweis
              hoeflich
              titel="Der Filter lässt nichts übrig"
              aktionen={<Knopf onClick={alleZeigen}>Alle zeigen</Knopf>}
            >
              <p>
                Kein Einkauf im gewählten Zeitraum und mit der gewählten Auswahl. Mit „Alle
                zeigen“ steht die vollständige Liste wieder da.
              </p>
            </Hinweis>
          )}

          {lieferungen.length > 0 && (
            /* EINE ZEILE JE EINKAUF, AUCH AM TELEFON (Spezifikation 3.34).
               Bis 3.33 trug die Tabelle `kartenliste` und wurde unter 48rem
               zu Karten, je Einkauf rund 150 px hoch. Mit zehn Einkaeufen war
               die Liste so mehrere Bildschirme lang. Jetzt bleibt sie Tabelle:
               Datum (zum Oeffnen) links, dann Geschaeft, Positionen und
               Warenwert, Zahlen rechtsbuendig.

               `text-sm` und `pr-2`: gemessen am 29.11.2026 bei 390 px Breite
               (358 px Inhalt) passen die vier Koepfe ausgeschrieben genau in
               eine Zeile, auch neben „1.263,96 €“; in normaler Schrift liefen
               sie 16 px ueber. Ein langer Geschaeftsname bricht um, Datum und
               Betrag nicht. Unter 22,4rem fehlt „Positionen“: Bei 320 px lief
               die Tabelle sonst 26 px ueber (Spez 3.99). */
            // Bei sehr grosser Schrift rollt die Tabelle am Telefon fuer sich
            // (Spez 3.101). Das Polster laesst dem Fokusrahmen links Platz.
            <div className="max-md:-mx-1 max-md:overflow-x-auto max-md:px-1">
            <table
              // Ruling R85: Waehrend nachgeladen wird, ist die Tabelle als
              // beschaeftigt gemeldet — sie steht ja weiter da, und ohne diese
              // Marke saehe eine Hilfstechnik nicht, dass ihr Inhalt gerade
              // ersetzt wird.
              aria-busy={zustand.laedtNach || undefined}
              className="w-full border-collapse text-left text-sm"
            >
              <thead>
                <tr className="border-b border-rand">
                  {/* „Datum“ und nicht „Einkaufsdatum“: Das lange Wort allein
                      liess die Zeile bei 390 px um 49 px ueberlaufen. Welches
                      Datum gemeint ist, sagt die Seite „Einkauf“ darueber. */}
                  <th scope="col" className="py-2 pr-2">
                    Datum
                  </th>
                  <th scope="col" className="py-2 pr-2">
                    Geschäft
                  </th>
                  <th scope="col" className="py-2 pr-2 text-right max-[22.4rem]:hidden">
                    {positionenKopf}
                  </th>
                  {/* „Warenwert“ und nicht „Summe“ (Spezifikation 3.32, 3.33):
                      Seit 3.31 steht am Einkauf auch Pfand und Leergut, und
                      „Summe“ las sich wie der bezahlte Betrag. Nicht
                      „Einkaufspreis“: So heisst der Preis je Flasche am
                      Getraenk. Die Zahl ist summe_cent, Anzahl mal Preis ohne
                      Pfand, dasselbe Wort wie auf der Detailseite. */}
                  <th scope="col" className="py-2 text-right">
                    Warenwert
                  </th>
                </tr>
              </thead>
              <tbody>
                {lieferungen.map((zeile) => (
                  <tr key={zeile.id} className="border-b border-rand">
                    {/* `max-md:py-3`: 44 px Hoehe fuer den Link (N-01). */}
                    <td className="whitespace-nowrap py-2 pr-2 max-md:py-3">
                      <Link to={`/verwaltung/einkauf/${zeile.id}`} className="-my-3 inline-block py-3 underline">
                        {formatiereDatum(zeile.lieferdatum)}
                      </Link>
                    </td>
                    <td className="py-2 pr-2">{zeile.lieferantName}</td>
                    <td className="py-2 pr-2 text-right max-[22.4rem]:hidden">{zeile.positionen}</td>
                    <td className="whitespace-nowrap py-2 text-right">
                      {/* Nur ueber <Betrag>: kein €, kein toFixed, kein / 100
                          ausserhalb von src/lib/money.ts (CLAUDE.md). */}
                      <Betrag cent={zeile.summeCent} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
