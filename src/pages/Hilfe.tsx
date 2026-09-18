import { Fragment, useEffect, useState } from 'react'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Hilfeabschnitt } from '../hilfe/Hilfeabschnitt'
import type { Kartenzustand } from '../hilfe/Hilfeabschnitt'
import { Hilfekarte } from '../hilfe/Hilfekarte'
import { EINSTIEG, GLOSSAR, HILFE } from '../hilfe/inhalt'
import type { Hilfekennung, Kartenkennung } from '../hilfe/inhalt'
import { sichtbareNavigation } from '../lib/navigation'

/**
 * Die Kennungen, die eine Karte sein koennen — fuer den Sprunganker aus der
 * Adresszeile, der jede Zeichenkette tragen kann. Aus HILFE abgeleitet, nicht
 * abgeschrieben: Faellt ein Punkt weg, faellt er hier mit.
 */
const KARTEN: ReadonlySet<string> = new Set(['einstieg', 'begriffe', ...Object.keys(HILFE)])

function istKartenkennung(kennung: string): kennung is Kartenkennung {
  return KARTEN.has(kennung)
}

/**
 * Die Hilfe (F-71, Etappe 16; Karten seit Spezifikation 2.4).
 *
 * SIE FILTERT SELBST und haengt deshalb ausserhalb von RequireRolle: Jede
 * angemeldete Rolle darf sie oeffnen und sieht genau die Karten zu den
 * Punkten, die ihr die Navigation zeigt. Beides kommt aus derselben Liste
 * (src/lib/navigation.ts) — ein zweiter Rollenfilter waere eine zweite
 * Fassung derselben Ordnung, die wegdriften kann.
 *
 * DIE KARTEN SIND DIE INHALTSLISTE: in Navigationsreihenfolge, die
 * Gruppennamen als Zwischenzeile (<p>, KEIN Heading — die Proben zaehlen
 * jedes h2 als Karte). Eine gesonderte Liste gibt es seit 2.4 nicht mehr.
 *
 * EIN ZUSTAND, KEIN SCHNAPPSCHUSS: `hand` ist, was die Person von Hand
 * geoeffnet hat (Start: der Einstieg). Ob eine Karte offen ist, wird daraus
 * je Render ABGELEITET; die Suche (naechste Aufgabe) legt sich darueber und
 * stellt beim Leeren den Handzustand von selbst wieder her.
 *
 * DER SPRUNG. main.tsx laedt App dynamisch; versucht der Browser seinen
 * eigenen Sprung auf #artikel, gibt es das Element noch nicht. Also hier:
 * beim Mount und bei jedem hashchange nimmt die Seite das Ziel in `hand` und
 * scrollt nach dem Commit hin. scrollIntoView?.() mit Fragezeichen: jsdom
 * kennt die Methode nicht, und ein Komponententest soll nicht an einer
 * Luecke der Testumgebung scheitern. Ein Hash, der keine Karte ist oder
 * eine, die die Rolle nicht sieht, tut nichts — Eingabe aus der Adresszeile,
 * keine Warnung noetig.
 *
 * Ohne Props wie NichtGefunden.tsx: Die Seite liest keine Daten, sie liest
 * Text aus dem Bundle.
 */
export function Hilfe() {
  const { profil } = useSession()
  const eintraege = sichtbareNavigation((ab) => hatMindestensRolle(profil?.rolle, ab)).filter(
    // Die Hilfe selbst faellt heraus: Eine Karte „Hilfe" auf der Hilfeseite
    // erklaerte das, was die Leserin gerade offen hat.
    (eintrag) => !(eintrag.art === 'punkt' && eintrag.kennung === 'hilfe'),
  )
  const [hand, setHand] = useState<ReadonlySet<Kartenkennung>>(() => new Set(['einstieg']))
  const [sprung, setSprung] = useState<Kartenkennung | null>(null)

  function wechsle(kennung: Kartenkennung, offen: boolean) {
    setHand((vorher) => {
      // Dasselbe Set zurueck, wenn sich nichts aendert: kein Render umsonst.
      if (vorher.has(kennung) === offen) return vorher
      const nachher = new Set(vorher)
      if (offen) nachher.add(kennung)
      else nachher.delete(kennung)
      return nachher
    })
  }

  function karte(kennung: Kartenkennung): Kartenzustand {
    return {
      offen: hand.has(kennung),
      verborgen: false,
      onWechsel: (offen) => wechsle(kennung, offen),
    }
  }

  useEffect(() => {
    // Idempotent, weil StrictMode den Effekt zweimal laufen laesst: Ein Set
    // nimmt dieselbe Kennung nur einmal.
    function folgeAnker() {
      const kennung = window.location.hash.replace('#', '')
      if (!istKartenkennung(kennung)) return
      setHand((vorher) => (vorher.has(kennung) ? vorher : new Set(vorher).add(kennung)))
      setSprung(kennung)
    }
    folgeAnker()
    window.addEventListener('hashchange', folgeAnker)
    return () => window.removeEventListener('hashchange', folgeAnker)
  }, [])

  // Getrennt vom Effekt darueber: Erst nach dem Commit ist die Karte offen,
  // und erst dann lohnt das Scrollen.
  useEffect(() => {
    if (sprung === null) return
    document.getElementById(sprung)?.scrollIntoView?.()
  }, [sprung])

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Hilfe</h1>

      <div className="flex flex-col gap-2">
        <Hilfekarte kennung="einstieg" titel="Erste Schritte" {...karte('einstieg')}>
          {EINSTIEG}
        </Hilfekarte>

        {eintraege.map((eintrag) =>
          eintrag.art === 'punkt' ? (
            <Hilfeabschnitt
              key={eintrag.kennung}
              punkt={eintrag}
              // Die Kennung ist der Schluessel in HILFE; „hilfe" ist oben
              // herausgefiltert, und satisfies stellt sicher, dass es zu jeder
              // uebrigen Kennung einen Abschnitt gibt.
              inhalt={HILFE[eintrag.kennung as Hilfekennung]}
              darf={hatMindestensRolle}
              {...karte(eintrag.kennung as Hilfekennung)}
            />
          ) : (
            <Fragment key={eintrag.kennung}>
              <p className="mt-2 text-text-schwach">{eintrag.text}</p>
              {eintrag.punkte.map((punkt) => (
                <Hilfeabschnitt
                  key={punkt.kennung}
                  punkt={punkt}
                  inhalt={HILFE[punkt.kennung as Hilfekennung]}
                  darf={hatMindestensRolle}
                  {...karte(punkt.kennung as Hilfekennung)}
                />
              ))}
            </Fragment>
          ),
        )}

        {/* Rollenneutral: Die Begriffe erklaeren, was die Spezifikation in
            Abschnitt 2 nicht definiert, und gelten fuer jede Rolle. */}
        <Hilfekarte kennung="begriffe" titel="Begriffe" {...karte('begriffe')}>
          <dl className="flex flex-col gap-2">
            {GLOSSAR.map((eintrag) => (
              <div key={eintrag.begriff}>
                <dt className="font-medium">{eintrag.begriff}</dt>
                <dd>{eintrag.erklaerung}</dd>
              </div>
            ))}
          </dl>
        </Hilfekarte>
      </div>
    </div>
  )
}
