import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Rueckweg } from '../../components/Rueckweg'
import { Warten } from '../../components/Warten'
import { ladeInventuren, ladeInventurVergleich } from '../../data/inventur'
import { Vergleichskasse } from '../../inventur/Vergleichskasse'
import { Vergleichstabelle } from '../../inventur/Vergleichstabelle'
import { inventurVergleichCsv } from '../../inventur/csv'
import type { InventurKopf, InventurVergleich as Vergleich, Spanne } from '../../inventur/typen'
import {
  ABSTAND_SATZ, EINORDNUNG_SATZ, KEINE_GETRAENKE_SATZ, KEINE_INVENTUR_SATZ, KEINE_VORGAENGERIN_SATZ,
  UNVOLLSTAENDIG_SATZ, formatiereDauer, nichtBewertetSaetze, vergleichsHinweise,
} from '../../inventur/vergleichstexte'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { formatiereZeitpunkt, heuteBerlin } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Zwei Inventuren vergleichen (Entwurf 2026-11-29), Route
 * /verwaltung/inventur/vergleich?bis=<id>&von=<id> oder ?bis=<id>&spanne=woche.
 *
 * DIE AUSWAHL STEHT IN DER ADRESSE, wie in der Wochenuebersicht, damit die
 * Einstiege (Inventurliste, Bericht, „Neue Inventur“) einen Vergleich
 * verlinken koennen und die Zurueck-Taste ihn wiederfindet. Geschrieben wird
 * mit replace. Ohne `bis` gilt die juengste Inventur, ohne `von` und ohne
 * `spanne` die Woche.
 *
 * NICHTS WIRD HIER GEPRUEFT ODER GERECHNET. Welche Inventur eine Spanne
 * trifft, ob „von“ vor „bis“ liegt und ob die Spanne bekannt ist, entscheidet
 * die Datenbank (SK136, SK137); eine von Hand geschriebene Adresse geht
 * unveraendert hinaus, und ihr Satz steht an der Stelle der Zahlen. Die
 * Auswahlfelder stehen ausserhalb dieser Weiche: Nach einem Fehler sind sie
 * der Weg hinaus.
 *
 * DIE SCHNELLWAHL SIND UMSCHALTER mit festem Namen und aria-pressed, nie ein
 * wechselnder Name (Hausregel, Praezedenz Bestand.tsx). Gedrueckt ist die
 * Spanne der Adresse; eine gewaehlte „Von“-Inventur loest alle drei.
 *
 * NACHLADEN (Ruling R53, wie Wochenuebersicht.tsx): `bis`, `von` und
 * `spanne` sind echte Abhaengigkeiten von useAsync, und nach dem ersten
 * Laden bleibt die Phase 'bereit'. Jedes Ergebnis traegt deshalb den
 * Schluessel seiner Auswahl; passt er nicht zur Adresse, steht der alte
 * Vergleich mit dem Satz „wird neu geladen“ da, und Leer- und
 * Nicht-gefunden-Saetze warten, bis die Antwort zur Auswahl gehoert.
 */

const SPANNEN: { wert: Spanne; name: string }[] = [
  { wert: 'woche', name: 'Woche' },
  { wert: 'monat', name: 'Monat' },
  { wert: 'jahr', name: 'Jahr' },
]

type Auswahl = Parameters<typeof ladeInventurVergleich>[1]

interface Ergebnis {
  schluessel: string
  vergleich: Vergleich | null
}

function eintragName(k: InventurKopf): string {
  return `${formatiereZeitpunkt(k.gezaehltAm)} · ${k.person}`
}

export function InventurVergleich({ client }: { client: Kassenclient }) {
  // Der Rueckweg steht ausserhalb jeder Weiche (Spezifikation 3.28).
  return (
    <div className="flex flex-col gap-6">
      <Rueckweg zu="/verwaltung/inventur" text="Zurück zu den Inventuren" />
      <VergleichSeite client={client} />
    </div>
  )
}

function Inventurfeld({
  beschriftung,
  wert,
  liste,
  aufAenderung,
}: {
  beschriftung: string
  wert: string
  liste: InventurKopf[]
  aufAenderung: (id: string) => void
}) {
  // Ein Wert, den die Liste nicht kennt (leer oder eine fremde Kennung aus der
  // Adresse), bekommt einen Platzhalter; sonst zeigte das Feld still die
  // erste Inventur, die gar nicht gewaehlt ist.
  const bekannt = liste.some((k) => k.id === wert)
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span>{beschriftung}</span>
      <select
        className="min-h-touch w-full min-w-0 rounded-kachel border border-feldrand bg-flaeche px-3"
        value={bekannt ? wert : ''}
        onChange={(ereignis) => aufAenderung(ereignis.target.value)}
      >
        {!bekannt && (
          <option value="" disabled>
            Bitte wählen
          </option>
        )}
        {liste.map((k) => (
          <option key={k.id} value={k.id}>
            {eintragName(k)}
          </option>
        ))}
      </select>
    </label>
  )
}

function VergleichSeite({ client }: { client: Kassenclient }) {
  const [suche, setSuche] = useSearchParams()
  const liste = useAsync(() => ladeInventuren(client), [client])

  const bisAdresse = suche.get('bis')
  const vonAdresse = suche.get('von')
  const spanneAdresse = suche.get('spanne')

  const bis = bisAdresse ?? liste.daten?.[0]?.id ?? null
  const spanne = spanneAdresse ?? (vonAdresse === null ? 'woche' : null)
  const schluessel = `${bis}|${vonAdresse}|${spanne}`

  // Genau die Schluessel der Adresse gehen hinaus. Stehen beide oder eine
  // unbekannte Spanne darin, antwortet die Datenbank mit ihrem Satz (SK137);
  // der Typ der Datenschicht kennt diesen Fall nicht, daher die Umwandlung.
  const auswahl: Auswahl | null =
    bis === null
      ? null
      : ({
          bis,
          ...(vonAdresse === null ? {} : { von: vonAdresse }),
          ...(spanne === null ? {} : { spanne }),
        } as Auswahl)

  const zustand = useAsync(async (): Promise<Ergebnis | null> => {
    if (auswahl === null) return null
    return { schluessel, vergleich: await ladeInventurVergleich(client, auswahl) }
  }, [client, schluessel])

  // Der Fehlersatz eines Downloads gehoert zu seiner Auswahl und geht mit ihr
  // (wie Wochenuebersicht.tsx, Abschlusspruefung M5).
  const [dateiFehler, setDateiFehler] = useState<{ schluessel: string; satz: string } | null>(null)
  if (dateiFehler !== null && dateiFehler.schluessel !== schluessel) setDateiFehler(null)

  function setze(werte: Record<string, string>) {
    setSuche(werte, { replace: true })
  }

  function waehleSpanne(wert: Spanne) {
    if (bis !== null) setze({ bis, spanne: wert })
  }

  function waehleVon(id: string) {
    if (bis !== null) setze({ bis, von: id })
  }

  function waehleBis(id: string) {
    setze({
      bis: id,
      ...(vonAdresse === null ? {} : { von: vonAdresse }),
      ...(spanne === null ? {} : { spanne }),
    })
  }

  const ergebnis = zustand.daten
  const aktuell = ergebnis !== null && ergebnis.schluessel === schluessel && !zustand.laedtNach
  const vergleich = ergebnis?.vergleich ?? null
  // Die Spanne hat die Datenbank aufgeloest; das Feld zeigt, welche sie traf.
  const vonWert = vonAdresse ?? (aktuell ? (vergleich?.von?.id ?? '') : '')

  function alsCsv(v: Vergleich) {
    if (v.von === null) return
    try {
      dateiHerunterladen(
        dateiname('inventurvergleich', heuteBerlin(new Date(v.von.gezaehltAm)), heuteBerlin(new Date(v.bis.gezaehltAm))),
        inventurVergleichCsv(v),
      )
      setDateiFehler(null)
    } catch (fehler) {
      setDateiFehler({ schluessel, satz: fehler instanceof Error ? fehler.message : 'Unbekannter Fehler.' })
    }
  }

  let inhalt: ReactNode
  if (bis === null) {
    // Ohne Kennung in der Adresse haengt alles an der Liste.
    if (liste.phase === 'laedt') inhalt = <Warten text="Inventuren werden geladen …" />
    else if (liste.phase === 'bereit') {
      inhalt = (
        <Hinweis art="info" titel="Noch nichts zu vergleichen">
          <p>{KEINE_INVENTUR_SATZ}</p>
        </Hinweis>
      )
    } else inhalt = null
  } else if (zustand.phase === 'fehler') {
    // „Erneut versuchen“ nur, wo ein zweiter Versuch etwas aendern kann.
    // SK136, SK137 und der Guard hat die Datenbank entschieden; der Weg ist
    // eine andere Auswahl darueber.
    inhalt = (
      <Hinweis
        art="fehler"
        titel="Der Vergleich konnte nicht geladen werden"
        aktionen={
          zustand.fehler.klasse === 'dauerhaft' ? undefined : <Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>
        }
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  } else if (ergebnis === null || (vergleich === null && !aktuell)) {
    inhalt = <Warten text="Der Vergleich wird geladen …" />
  } else if (vergleich === null) {
    inhalt = (
      <Hinweis art="info" titel="Diese Inventur gibt es nicht">
        <p>Entweder wurde sie nie gebucht, oder die Adresse ist nicht mehr gültig.</p>
      </Hinweis>
    )
  } else {
    inhalt = (
      <>
        {!aktuell && (
          <p role="status" className="text-text-schwach">
            Der Vergleich wird neu geladen …
          </p>
        )}
        <Vergleichsinhalt vergleich={vergleich} aktuell={aktuell} alsCsv={() => alsCsv(vergleich)} />
      </>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Inventuren vergleichen</h2>

      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Schnellwahl" className="flex flex-wrap gap-2">
          {SPANNEN.map((s) => {
            const gedrueckt = vonAdresse === null && spanne === s.wert
            return (
              <Knopf
                key={s.wert}
                betonung={gedrueckt ? 'haupt' : 'zweit'}
                aria-pressed={gedrueckt}
                disabled={bis === null}
                onClick={() => waehleSpanne(s.wert)}
              >
                {s.name}
              </Knopf>
            )
          })}
        </div>
        {liste.daten !== null && liste.daten.length > 0 && (
          <div role="group" aria-label="Inventuren" className="grid w-full min-w-0 grid-cols-1 gap-3 sm:w-auto sm:grid-cols-2">
            <Inventurfeld beschriftung="Von Inventur" wert={vonWert} liste={liste.daten} aufAenderung={waehleVon} />
            <Inventurfeld beschriftung="Bis Inventur" wert={bis ?? ''} liste={liste.daten} aufAenderung={waehleBis} />
          </div>
        )}
      </div>

      {liste.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Inventuren konnten nicht geladen werden"
          aktionen={<Knopf symbol="erneut" onClick={liste.neuLaden}>Erneut versuchen</Knopf>}
        >
          <p>{liste.fehler.message}</p>
        </Hinweis>
      )}

      {dateiFehler !== null && (
        <Hinweis art="fehler" titel="Die Datei konnte nicht gespeichert werden">
          <p>{dateiFehler.satz}</p>
        </Hinweis>
      )}

      {inhalt}
    </div>
  )
}

function Zahl({ beschriftung, children }: { beschriftung: string; children: ReactNode }) {
  return (
    // Bleiben der Beschriftung keine 6rem, rutscht der Wert unter sie: Bei
    // 200 % Schrift lief er sonst aus dem Bild (Spez 3.107).
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-0.5">
      <dt className="min-w-0 flex-1 basis-24 hyphens-auto text-text-schwach">{beschriftung}</dt>
      <dd className="ml-auto whitespace-nowrap text-right">{children}</dd>
    </div>
  )
}

function Vergleichsinhalt({ vergleich, aktuell, alsCsv }: { vergleich: Vergleich; aktuell: boolean; alsCsv: () => void }) {
  const { von, bis, summen, kasse, zeilen } = vergleich
  if (von === null) {
    return (
      <Hinweis art="info" titel="Noch nichts zu vergleichen">
        <p>{KEINE_VORGAENGERIN_SATZ}</p>
      </Hinweis>
    )
  }

  const hinweise = vergleichsHinweise(vergleich)
  // Die Dauer bricht nicht in sich um: „(7“ am Zeilenende und „Tage)“ darunter.
  const dauer = vergleich.dauerMinuten === null ? null : (
    <span className="whitespace-nowrap"> ({formatiereDauer(vergleich.dauerMinuten)})</span>
  )

  return (
    <div aria-busy={!aktuell || undefined} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">
            Vom {formatiereZeitpunkt(von.gezaehltAm)} bis {formatiereZeitpunkt(bis.gezaehltAm)}{dauer}
          </p>
          <p className="text-text-schwach">
            Gezählt von {von.person} und {bis.person}
          </p>
        </div>
        <Knopf symbol="herunterladen" onClick={alsCsv}>Als CSV</Knopf>
      </div>

      {hinweise.length > 0 && (
        <Hinweis art="warnung" titel="Beim Lesen beachten">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {hinweise.map((satz) => (
              <li key={satz}>{satz}</li>
            ))}
          </ul>
        </Hinweis>
      )}

      <section aria-labelledby="vergleich-summen" className="flex flex-col gap-3">
        <h3 id="vergleich-summen" className="text-lg font-semibold">
          Zusammenfassung
        </h3>
        <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
          <Zahl beschriftung="Verkauft in Euro"><Betrag cent={summen.verkauftCent} /></Zahl>
          <Zahl beschriftung="Verbrauch zum normalen Preis"><Betrag cent={summen.verbrauchVkCent} /></Zahl>
          <Zahl beschriftung="Abstand"><Betrag cent={summen.abstandCent} /></Zahl>
          <Zahl beschriftung="Eingekauft in Euro"><Betrag cent={summen.eingekauftCent} /></Zahl>
          <Zahl beschriftung="Ungeklärt zum Einkaufspreis"><Betrag cent={summen.ungeklaertEkCent} /></Zahl>
          <Zahl beschriftung="Ungeklärt zum normalen Preis"><Betrag cent={summen.ungeklaertVkCent} /></Zahl>
          <Zahl beschriftung="Bruch zum Einkaufspreis"><Betrag cent={summen.bruchEkCent} /></Zahl>
          <Zahl beschriftung="Bruch zum normalen Preis"><Betrag cent={summen.bruchVkCent} /></Zahl>
          {kasse !== null && (
            <Zahl beschriftung="Summe der Kassenunterschiede"><Betrag cent={kasse.summeDifferenzCent} /></Zahl>
          )}
          <Zahl beschriftung="In der Bis-Inventur nicht gezählt">
            {summen.anzahlNichtGezaehlt === 1 ? '1 Getränk' : `${summen.anzahlNichtGezaehlt} Getränke`}
          </Zahl>
        </dl>
        <p className="text-text-schwach">{ABSTAND_SATZ}</p>
        {nichtBewertetSaetze(summen).map((satz) => (
          <p key={satz} className="text-text-schwach">{satz}</p>
        ))}
        {summen.unvollstaendig && <p className="text-text-schwach">{UNVOLLSTAENDIG_SATZ}</p>}
      </section>

      <section aria-labelledby="vergleich-getraenke" className="flex flex-col gap-3">
        <h3 id="vergleich-getraenke" className="text-lg font-semibold">
          Getränke
        </h3>
        {zeilen.length === 0 ? (
          aktuell && <p>{KEINE_GETRAENKE_SATZ}</p>
        ) : (
          <>
            <p className="text-text-schwach">Ein Getränk antippen für alle Mengen und die Beträge.</p>
            <Vergleichstabelle zeilen={zeilen} />
          </>
        )}
      </section>

      {kasse !== null && <Vergleichskasse kasse={kasse} />}

      <p>{EINORDNUNG_SATZ}</p>
    </div>
  )
}
