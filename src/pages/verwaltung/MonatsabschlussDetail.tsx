import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { anlassMerkmal } from '../../abschluss/anlass'
import { monatsabschlussCsv } from '../../auswertung/csv'
import { berichtHinweise } from '../../auswertung/hinweise'
import { monatTeiltext } from '../../auswertung/teiltext'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Handlungssymbol } from '../../components/Handlungssymbol'
import { Knopf } from '../../components/Knopf'
import { Rueckweg } from '../../components/Rueckweg'
import { Teilenknopf } from '../../components/Teilenknopf'
import { Warten } from '../../components/Warten'
import { ladeMonatsabschluss } from '../../data/auswertung'
import { merkmaleText } from '../../lib/artikelname'
import { Getraenkename } from '../../components/Getraenkename'
import { PAUSCHALEN_TITEL } from '../../lib/bargeldtext'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { formatiereDatum, formatiereTagMitWochentag, formatiereZeitpunkt, monatName } from '../../lib/datetime'
import {
  EINKAUF_TRESOR_TITEL, EINKAUF_UNBEKANNT, MONAT_KOPF_PAUSCHALEN, MONAT_LEER_PAUSCHALEN, einkaeufeAbFassung5,
  einkaufTresorLueckeSatz, einkaufTresorZeigen,
} from '../../lib/monatsbericht'
import type { MonatsberichtEinkaufSummen, MonatsberichtEinkaufZeileV5 } from '../../lib/monatsbericht'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import {
  EinkaeufeKopf, EinkaufBezahlt, EinkaufBezahltAus, EinkaufLeergut, EinkaufPfand, EinkaufSaetze,
  EinkaufSaetzeOhneEinkauf, EinkaufSummeBezahlt, EinkaufSummeLeergut, EinkaufSummePfand, EinkaufSummeWarenwert,
} from './wochenuebersichtTeile'

/**
 * Der Bericht EINES Monatsabschlusses (Etappe 11, F-64). Route
 * /verwaltung/monatsabschluss/:id (Task 8).
 *
 * RENDERT AUSSCHLIESSLICH bericht_daten (F-67-Vorgriff: die spaetere
 * Druckansicht rendert genauso aus dem gespeicherten Bericht, nie aus einer
 * Live-Berechnung) — inklusive der hinweise-Saetze, falls vorhanden. Eine
 * neu erzeugte Fassung aendert diesen eingefrorenen Stand nicht; wer den
 * aktuellen Stand sehen will, geht auf Auswertungen.tsx.
 *
 * ZEITRAUM UND KASSENABSCHLUSS-ZEITRAEUME WERDEN NIE GESCHNITTEN (Ruling
 * R51): Die timestamptz-Zeichenketten aus bericht_daten tragen den Offset der
 * Sitzung, die sie geschrieben hat — formatiereZeitpunkt parst den Zeitpunkt
 * und nicht den Text.
 *
 * `umsatzArtikel` (der Umsatz je Artikel UND Preisliste) BLEIBT BEWUSST
 * UNGEZEIGT (Ruling R57): F-64 verlangt „Umsatz gesamt und je Artikel", und
 * das leistet die Rangliste. Eine zweite Tabelle „je Preisliste" kommt mit der
 * Etappe fuer Export und Druck; gespeichert ist das Feld laengst, der Bericht
 * muss dafuer nicht neu erzeugt werden — seit Etappe 12 zeigt die Druckansicht
 * (`/druck/monatsabschluss/:id`) und die CSV-Datei das Feld; diese
 * Bildschirmseite bleibt bei der Rangliste.
 *
 * Der Client kommt als Prop und nicht als Import, aus demselben Grund wie in
 * jeder anderen Seite (Ruling R17).
 *
 * EINKAEUFE AB FASSUNG 5 (Spez 3.80) wie in der Wochenuebersicht: sieben
 * Spalten, Summenzeile und die Saetze darunter, mit den Bausteinen aus
 * wochenuebersichtTeile.tsx. Ob sie erscheinen, entscheidet die Weiche
 * einkaeufeAbFassung5 (src/lib/monatsbericht.ts), nie die Fassung: Fassung 1
 * bis 4, eine Fassung 5 mit unlesbaren Summen und eine, in der eine Zeile
 * keine Betraege traegt, zeigen die alte Tabelle mit drei Spalten, keinen
 * neuen Satz und keine Tresorzeile. Ein alter Bericht sagte sonst „nicht
 * eingetragen“ oder 0,00 zu etwas, das er nie festgehalten hat (F-64).
 */

/** Der Leerzustand der Einkaeufe, in jeder Fassung derselbe. */
function KeineEinkaeufe() {
  return (
    <Hinweis art="info" titel="Keine Einkäufe in diesem Monat">
      <p>In diesem Monat wurde kein Einkauf gespeichert.</p>
    </Hinweis>
  )
}

/**
 * Die Einkaeufe ab Fassung 5, Zeile fuer Zeile wie in Wochenuebersicht.tsx
 * (Einkaufstag zuerst, mit Wochentag; data-label und genau ein Element je
 * Zelle, sonst zieht die Kartenform unter 48rem Betrag und Text
 * auseinander). Ohne Einkauf der Leerzustand und darunter, wie in der Woche,
 * eine gebuchte Entnahme mit Zweck „Einkauf“ (N-15). `entnommenCent` null
 * (Schluessel fehlte) nennt keine Entnahme, statt 0 zu erfinden.
 */
function EinkaeufeAbFassung5({
  summen,
  zeilen,
  entnommenCent,
}: {
  summen: MonatsberichtEinkaufSummen
  zeilen: MonatsberichtEinkaufZeileV5[]
  entnommenCent: number | null
}) {
  if (zeilen.length === 0) {
    return (
      <>
        <KeineEinkaeufe />
        {entnommenCent !== null && <EinkaufSaetzeOhneEinkauf entnommenEinkaufCent={entnommenCent} />}
      </>
    )
  }
  return (
    <>
      <table role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
        <EinkaeufeKopf />
        <tbody>
          {zeilen.map((w) => (
            <tr role="row" key={w.wareneingangId} className="border-b border-rand">
              <td role="cell" data-label="Einkaufstag" className="py-2">
                {formatiereTagMitWochentag(w.lieferdatum)}
              </td>
              {/* md:hyphens-auto wie in der Woche (Wochenuebersicht.tsx).
                  Gemessen am 08.12.2026 bei 768 px (736 px Inhalt) in
                  Chromium, WebKit und Firefox: mit Trennung mindestens
                  669,5 px, mit „Getränkefachgroßhandel Hoffmann“ und einem
                  fuenfstelligen Warenwert 678,4 px; ohne Trennung 753,5 px,
                  17 px zu breit. Unter 48rem steht der Name als kleine
                  Zeile unter dem Tag. */}
              <td role="cell" data-label="Geschäft" className="unter py-2 md:hyphens-auto">
                {w.lieferantBezeichnung}
              </td>
              <td role="cell" data-label="Warenwert" className="zahl unter benannt py-2">
                <Betrag cent={w.summeCent} />
              </td>
              <td role="cell" data-label="Pfand" className="zahl unter benannt py-2">
                <EinkaufPfand einkauf={w.betraege} />
              </td>
              <td role="cell" data-label="Leergut" className="zahl unter benannt py-2">
                <EinkaufLeergut einkauf={w.betraege} />
              </td>
              <td role="cell" data-label="Bezahlt" data-kurz="Bezahlt" className="zahl wert py-2">
                <EinkaufBezahlt einkauf={w.betraege} />
              </td>
              <td role="cell" data-label="Bezahlt aus" className="unter benannt py-2">
                <EinkaufBezahltAus einkauf={w.betraege} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr role="row" className="border-t-2 border-rand font-semibold">
            {/* Wie in der Woche: der Kartentitel „Summe“ ohne data-label,
                die leere Zelle unter „Bezahlt aus“ ohne data-label und ohne
                Innenabstand (unter 48rem sonst eine Beschriftung ohne Wert). */}
            <td role="cell" colSpan={2} className="py-2">
              Summe
            </td>
            <td role="cell" data-label="Warenwert" className="zahl unter benannt py-2">
              <EinkaufSummeWarenwert summen={summen} />
            </td>
            <td role="cell" data-label="Pfand" className="zahl unter benannt py-2">
              <EinkaufSummePfand summen={summen} />
            </td>
            <td role="cell" data-label="Leergut" className="zahl unter benannt py-2">
              <EinkaufSummeLeergut summen={summen} />
            </td>
            <td role="cell" data-label="Bezahlt" data-kurz="Bezahlt" className="zahl wert py-2">
              <EinkaufSummeBezahlt summen={summen} />
            </td>
            <td role="cell" />
          </tr>
        </tfoot>
      </table>
      <EinkaufSaetze summen={summen} einkaeufe={zeilen.map((w) => w.betraege)} entnommenEinkaufCent={entnommenCent} />
    </>
  )
}

/** Was die Spalten von MONAT_KOPF_PAUSCHALEN am Telefon sind (index.css, Spez 3.100). */
const PAUSCHALEN_ZELLEN = ['', 'unter benannt', 'zahl wert', 'unter benannt', 'unter benannt text-text-schwach']

export function MonatsabschlussDetail({ client }: { client: Kassenclient }) {
  // Der Rueckweg steht ausserhalb der Lade-, Fehler- und Nicht-gefunden-
  // Weichen des Berichts, damit er in jedem Zustand da ist (Spezifikation 3.28).
  return (
    <div className="flex flex-col gap-6">
      <Rueckweg zu="/verwaltung/monatsabschluss" text="Zurück zu den Monatsabrechnungen" />
      <MonatsabschlussBericht client={client} />
    </div>
  )
}

function MonatsabschlussBericht({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeMonatsabschluss(client, id)),
    [client, id],
  )
  // Der Fehlersatz eines Downloads (F3): dateiHerunterladen wirft, und der
  // Aufruf steht in onClick, das keine React-Fehlergrenze faengt.
  const [dateiFehler, setDateiFehler] = useState<string | null>(null)

  if (zustand.phase === 'laedt') return <Warten text="Monatsabrechnung wird geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Die Monatsabrechnung konnte nicht geladen werden"
        aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const abschluss = zustand.daten
  if (abschluss === null) {
    return (
      <Hinweis art="info" titel="Diese Monatsabrechnung gibt es nicht">
        <p>Entweder wurde sie nie erzeugt, oder die Adresse ist nicht mehr gültig.</p>
      </Hinweis>
    )
  }

  const bericht = abschluss.berichtDaten

  // Name und Inhalt der CSV stehen NUR hier: Speichern und Teilen lesen
  // dieselbe Datei und koennen nicht auseinanderlaufen.
  const csvDatei = {
    name: dateiname('monatsabschluss', abschluss.monat, `fassung-${abschluss.version}`),
    inhalt: monatsabschlussCsv(abschluss, (k) => anlassMerkmal(k.anlassArt, k.anlassNotiz)),
  }
  const hinweise = berichtHinweise(bericht)
  const einkaeufe = einkaeufeAbFassung5(bericht)
  const tresorLuecke = einkaufTresorLueckeSatz(einkaeufe?.summen ?? null)

  function alsCsv() {
    try {
      dateiHerunterladen(csvDatei.name, csvDatei.inhalt)
      setDateiFehler(null)
    } catch (fehler) {
      setDateiFehler(fehler instanceof Error ? fehler.message : 'Unbekannter Fehler.')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {/* Ruling R60: „Monatsabschluss August 2026, Fassung 1“ — der
              Monatsname, nicht die Datenbankkennung. */}
          <h2 className="text-xl font-semibold tracking-tight">
            Monatsabrechnung {monatName(bericht.monat)}, Stand vom {formatiereZeitpunkt(abschluss.erstelltAm)}
          </h2>
          <p className="text-text-schwach">
            Zeitraum: {formatiereZeitpunkt(bericht.zeitraumVon)} bis {formatiereZeitpunkt(bericht.zeitraumBis)}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Knopf symbol="herunterladen" onClick={alsCsv}>Als CSV</Knopf>
          <Teilenknopf
            auftrag={{ titel: 'Monatsabrechnung', text: monatTeiltext(abschluss), dateien: [csvDatei] }}
            tabellenhinweis="Die Tabelle bitte über „Als CSV“ speichern und anhängen."
          />
          <Link
            to={`/druck/monatsabschluss/${abschluss.id}`}
            className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel border border-rand bg-flaeche px-4 font-medium"
          >
            <Handlungssymbol name="drucken" />
            Drucken
          </Link>
        </div>
      </div>

      {dateiFehler !== null && (
        <Hinweis art="fehler" titel="Die Datei konnte nicht gespeichert werden">
          <p>{dateiFehler}</p>
        </Hinweis>
      )}

      {abschluss.begruendung !== null && <p>Begründung der Neuerzeugung: {abschluss.begruendung}</p>}

      {hinweise.length > 0 && (
        <section aria-label="Hinweise" className="flex flex-col gap-2">
          <h3 className="text-lg font-medium">Hinweise</h3>
          <ul className="flex flex-col gap-1">
            {hinweise.map((satz) => (
              <li key={satz}>{satz}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Die grosse Zahl wie unter „Umsätze“ (Spez 3.96, 3.100). */}
      <section>
        <h3 className="text-text-schwach">Umsatz gesamt</h3>
        <p className="text-[min(2.5rem,11vw)] leading-tight font-bold">
          <Betrag cent={bericht.umsatzGesamtCent} />
        </p>
        <p>
          Verdienst gesamt: <Betrag cent={bericht.rohertragGesamtCent} unbekannt="unbekannt" />
          {bericht.rohertragGesamtUnvollstaendig && ' (unvollständig)'}
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">Rangliste je Getränk</h3>
        {bericht.ranglisteArtikel.length === 0 ? (
          <Hinweis art="info" titel="Keine Verkäufe in diesem Monat">
            <p>In diesem Monat wurde nichts verkauft.</p>
          </Hinweis>
        ) : (
          <>
          <p className="text-sm text-text-schwach">Nach Menge sortiert.</p>
          <table role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
            <thead>
              <tr role="row" className="border-b border-rand">
                <th scope="col" role="columnheader" className="py-2">
                  Getränk
                </th>
                <th scope="col" role="columnheader" className="zahl py-2 md:w-1/5">
                  Menge
                </th>
                <th scope="col" role="columnheader" className="zahl py-2 md:w-1/5">
                  Umsatz
                </th>
                <th scope="col" role="columnheader" className="zahl py-2 md:w-1/5">
                  Verdienst (Verkauf minus Einkauf)
                </th>
              </tr>
            </thead>
            <tbody>
              {bericht.ranglisteArtikel.map((z) => (
                <tr role="row" key={z.artikelId} className="border-b border-rand">
                  <td role="cell" data-label="Getränk" className="py-2">
                    <Getraenkename bezeichnung={z.artikelBezeichnung} groesse={z.artikelGroesse} />
                  </td>
                  <td role="cell" data-label="Menge" className="zahl unter benannt py-2">
                    {z.menge} Stück
                  </td>
                  <td role="cell" data-label="Umsatz" data-kurz="Umsatz" className="zahl wert py-2">
                    <Betrag cent={z.umsatzCent} />
                  </td>
                  {/* Kurz in der Kartenansicht, voll im Kopf: siehe VERDIENST_KARTE in
                      Auswertungen.tsx (Task 12). */}
                  <td role="cell" data-label="Verdienst" className="zahl unter benannt py-2">
                    <Betrag cent={z.rohertragCent} unbekannt="unbekannt" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">Einkäufe</h3>
        {/* Ab Fassung 5 sieben Spalten mit Summen und Saetzen, bis Fassung 4
            unveraendert drei (siehe Kopf der Datei). */}
        {einkaeufe !== null ? (
          <EinkaeufeAbFassung5
            summen={einkaeufe.summen}
            zeilen={einkaeufe.zeilen}
            entnommenCent={bericht.entnahmenEinkaufCent}
          />
        ) : bericht.wareneingaenge.length === 0 ? (
          <KeineEinkaeufe />
        ) : (
          <table role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
            <thead>
              <tr role="row" className="border-b border-rand">
                <th scope="col" role="columnheader" className="py-2">
                  Geschäft
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Einkaufsdatum
                </th>
                <th scope="col" role="columnheader" className="zahl py-2">
                  Summe
                </th>
              </tr>
            </thead>
            <tbody>
              {bericht.wareneingaenge.map((w) => (
                <tr role="row" key={w.wareneingangId} className="border-b border-rand">
                  <td role="cell" data-label="Geschäft" className="py-2">
                    {w.lieferantBezeichnung}
                  </td>
                  {/* formatiereDatum wie in Einkauf.tsx: `lieferdatum` ist ein
                      date-Text ('2026-08-15'); roh gezeigt stuende ein
                      englisch geschriebenes Datum in einem deutschen Bericht,
                      der spaeter auch gedruckt wird (F-67). */}
                  <td role="cell" data-label="Einkaufsdatum" className="unter benannt py-2">
                    {formatiereDatum(w.lieferdatum)}
                  </td>
                  <td role="cell" data-label="Summe" className="zahl wert py-2">
                    <Betrag cent={w.summeCent} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">Abrechnungen</h3>
        {bericht.kassenabschluesse.length === 0 ? (
          <Hinweis art="info" titel="Keine Abrechnungen in diesem Monat">
            <p>In diesem Monat wurde keine Abrechnung gebucht.</p>
          </Hinweis>
        ) : (
          <>
            <table role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
              <thead>
                <tr role="row" className="border-b border-rand">
                  <th scope="col" role="columnheader" className="py-2">
                    Zeitraum
                  </th>
                  <th scope="col" role="columnheader" className="zahl py-2">
                    Erwartet
                  </th>
                  <th scope="col" role="columnheader" className="zahl py-2">
                    Gezählt
                  </th>
                  <th scope="col" role="columnheader" className="zahl py-2">
                    Unterschied
                  </th>
                  <th scope="col" role="columnheader" className="zahl py-2">
                    In den Tresor
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    Merkmale
                  </th>
                </tr>
              </thead>
              <tbody>
                {bericht.kassenabschluesse.map((k) => (
                  <tr role="row" key={k.kassenabschlussId} className="border-b border-rand">
                    <td role="cell" data-label="Zeitraum" className="py-2">
                      {formatiereZeitpunkt(k.zeitraumVon)} bis {formatiereZeitpunkt(k.zeitraumBis)}
                    </td>
                    <td role="cell" data-label="Erwartet" className="zahl unter benannt py-2">
                      <Betrag cent={k.sollCent} />
                    </td>
                    <td role="cell" data-label="Gezählt" data-kurz="Gezählt" className="zahl wert py-2">
                      <Betrag cent={k.istCent} />
                    </td>
                    <td role="cell" data-label="Unterschied" className="zahl unter benannt py-2">
                      <Betrag cent={k.differenzCent} />
                    </td>
                    <td role="cell" data-label="In den Tresor" className="zahl unter benannt py-2">
                      <Betrag cent={k.uebergabeCent} />
                    </td>
                    <td role="cell" data-label="Merkmale" className="unter py-2">
                      {merkmaleText(k, anlassMerkmal(k.anlassArt, k.anlassNotiz)) || null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      {/* EIN EIGENER ABSCHNITT, und nicht mehr ein Satz unter der
          Abschlusstabelle. Die Summe hing dort im Zweig „es gibt Abschlüsse"
          und verschwand ohne sie ganz — seit es Zwischenuebergaben gibt (F-57),
          kann ein Monat Geld im Tresor haben, ohne dass ein einziger
          Kassenabschluss in ihm beginnt. */}
      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">In den Tresor</h3>
        <p>
          Bei der Abrechnung in den Tresor: <Betrag cent={bericht.uebergabeAbschlussCent} />
        </p>
        <p>
          Zwischendurch in den Tresor: <Betrag cent={bericht.uebergabeZwischenCent} />
        </p>
        <p>
          <strong>
            Insgesamt in den Tresor: <Betrag cent={bericht.uebergabeSummeCent} />
          </strong>
        </p>
        {/* Spez 3.80: Was fuer Einkaeufe aus dem Tresor bezahlt wurde, als
            eigene Zeile und nicht als „davon“: Es ging aus dem Tresor
            heraus, ist also kein Teil der Summe darueber, und es zaehlt nach
            dem Einkaufstag. Dieselbe Weiche wie die Einkaufstabelle
            (einkaeufeAbFassung5) und dieselbe Regel wie „Davon aus der
            Kasse …“ (einkaufTresorZeigen): nur, wenn ein Einkauf „Bezahlt
            aus“ traegt. Der Wortlaut ist der von einkaufTresorZeile, die Mail
            und Teiltext sagen. Fehlt es bei einem Teil, ist die Zeile eine
            Teilsumme, und der Satz darunter sagt es (einkaufTresorLueckeSatz,
            nicht fett, wortgleich mit dem unter der Tabelle). */}
        {einkaeufe !== null && einkaufTresorZeigen(einkaeufe.summen) && (
          <p>
            {EINKAUF_TRESOR_TITEL}: <Betrag cent={einkaeufe.summen.bezahltTresorCent} unbekannt={EINKAUF_UNBEKANNT} />
          </p>
        )}
        {tresorLuecke !== null && <p>{tresorLuecke}</p>}
        {bericht.zwischenuebergaben.length === 0 ? (
          <p className="text-text-schwach">
            In diesem Monat wurde zwischendurch kein Geld in den Tresor gegeben.
          </p>
        ) : (
          <table role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
            <thead>
              <tr role="row" className="border-b border-rand">
                <th scope="col" role="columnheader" className="py-2">
                  Übergeben am
                </th>
                <th scope="col" role="columnheader" className="zahl py-2">
                  Betrag
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Person
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Bemerkung
                </th>
              </tr>
            </thead>
            <tbody>
              {bericht.zwischenuebergaben.map((u) => (
                <tr role="row" key={u.bargeldBewegungId} className="border-b border-rand">
                  <td role="cell" data-label="Übergeben am" className="py-2">
                    {formatiereZeitpunkt(u.uebergebenAm)}
                    {u.nachtraeglich && <span className="text-text-schwach"> (nachgetragen)</span>}
                  </td>
                  <td role="cell" data-label="Betrag" className="zahl wert py-2">
                    <Betrag cent={u.betragCent} />
                  </td>
                  <td role="cell" data-label="Person" className="unter benannt py-2">
                    {u.person}
                  </td>
                  <td role="cell" data-label="Bemerkung" className="unter benannt py-2 text-text-schwach">
                    {u.kommentar}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Die Pauschalen fuer Feiern (Spez 3.52), erst ab Fassung 4: Bis
          Fassung 3 gab es keine, und ein Bericht zeigt nie, was er beim
          Erzeugen nicht kannte (pauschaleSummeCent ist dann null). Gezaehlt
          nach der Buchungszeit; das Datum der Feier ist nur eine Angabe. */}
      {bericht.pauschaleSummeCent !== null && (
        <section className="flex flex-col gap-2">
          <h3 className="text-lg font-medium">{PAUSCHALEN_TITEL}</h3>
          <p>
            <strong>
              Summe: <Betrag cent={bericht.pauschaleSummeCent} />
            </strong>
          </p>
          {bericht.pauschalen.length === 0 ? (
            <p className="text-text-schwach">{MONAT_LEER_PAUSCHALEN}</p>
          ) : (
            <table role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
              <thead>
                <tr role="row" className="border-b border-rand">
                  {MONAT_KOPF_PAUSCHALEN.map((k, i) => (
                    <th key={k} scope="col" role="columnheader" className={`${PAUSCHALEN_ZELLEN[i]?.includes('zahl') === true ? 'zahl ' : ''}py-2`}>
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bericht.pauschalen.map((p) => {
                  const zellen = [
                    formatiereZeitpunkt(p.gebuchtAm),
                    formatiereZeitpunkt(p.feierAm),
                    <Betrag key="betrag" cent={p.betragCent} />,
                    p.person,
                    p.kommentar,
                  ]
                  return (
                    <tr role="row" key={p.bargeldBewegungId} className="border-b border-rand">
                      {MONAT_KOPF_PAUSCHALEN.map((k, i) => (
                        <td
                          key={k}
                          role="cell"
                          data-label={k}
                          className={`${PAUSCHALEN_ZELLEN[i]} py-2`}
                        >
                          {zellen[i]}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">Bestandsveränderung</h3>
        {bericht.bestandsveraenderung.length === 0 ? (
          <Hinweis art="info" titel="Keine Bestandsveränderung in diesem Monat">
            <p>In diesem Monat hat sich der Bestand nicht verändert.</p>
          </Hinweis>
        ) : (
          <table role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
            <thead>
              <tr role="row" className="border-b border-rand">
                <th scope="col" role="columnheader" className="py-2">
                  Getränk
                </th>
                <th scope="col" role="columnheader" className="zahl py-2">
                  Veränderung
                </th>
              </tr>
            </thead>
            <tbody>
              {bericht.bestandsveraenderung.map((b) => (
                <tr role="row" key={b.artikelId} className="border-b border-rand">
                  <td role="cell" data-label="Getränk" className="py-2">
                    {b.artikelBezeichnung}
                  </td>
                  <td role="cell" data-label="Veränderung" className="zahl wert py-2">
                    {b.mengeVeraendert} Stück
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
