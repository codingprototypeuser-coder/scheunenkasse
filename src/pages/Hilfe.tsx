import { useEffect } from 'react'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Hilfeabschnitt } from '../hilfe/Hilfeabschnitt'
import { EINSTIEG, GLOSSAR, HILFE } from '../hilfe/inhalt'
import type { Hilfekennung } from '../hilfe/inhalt'
import { alleMenuepunkte, sichtbareNavigation } from '../lib/navigation'

/**
 * Die Hilfe (F-71, Etappe 16).
 *
 * SIE FILTERT SELBST und haengt deshalb ausserhalb von RequireRolle: Jede
 * angemeldete Rolle darf sie oeffnen und sieht genau die Abschnitte zu den
 * Punkten, die ihr die Navigation zeigt. Beides kommt aus derselben Liste
 * (src/lib/navigation.ts) — ein zweiter Rollenfilter waere eine zweite
 * Fassung derselben Ordnung, die wegdriften kann.
 *
 * Ohne Props wie NichtGefunden.tsx: Die Seite liest keine Daten, sie liest
 * Text aus dem Bundle.
 */
export function Hilfe() {
  const { profil } = useSession()
  const eintraege = sichtbareNavigation((ab) => hatMindestensRolle(profil?.rolle, ab))
  // Die Hilfe selbst faellt heraus: Ein Abschnitt „Hilfe" auf der Hilfeseite
  // erklaerte das, was die Leserin gerade offen hat.
  const punkte = alleMenuepunkte(eintraege).filter((punkt) => punkt.kennung !== 'hilfe')

  // DER SPRUNG BEIM LADEN. main.tsx laedt App dynamisch; versucht der Browser
  // seinen eigenen Sprung auf #artikel, gibt es das Element noch nicht. Also
  // hier, nach dem ersten Malen.
  //
  // scrollIntoView?.() mit Fragezeichen: jsdom kennt die Methode nicht, und
  // ein Komponententest soll nicht an einer Luecke der Testumgebung
  // scheitern. Der Effekt laeuft genau einmal — wer im Dokument einem Anker
  // folgt, wird vom Browser gescrollt, nicht von hier.
  useEffect(() => {
    const kennung = window.location.hash.replace('#', '')
    if (kennung === '') return
    document.getElementById(kennung)?.scrollIntoView?.()
  }, [])

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold">Hilfe</h1>

      <section id="einstieg" aria-labelledby="einstieg-titel" className="flex flex-col gap-2">
        <h2 id="einstieg-titel" className="text-lg font-semibold">
          Erste Schritte
        </h2>
        {EINSTIEG}
      </section>

      {/* Die Inhaltsliste fuehrt die Gruppen mit ihrem Namen als Zeile, NICHT
          als Ueberschrift: Die Ueberschriften der Ebene 2 sind die Abschnitte,
          und eine Gruppenzeile dazwischen zaehlte in jeder Abfrage mit. */}
      <nav aria-label="Inhalt">
        <ul className="flex flex-col gap-1">
          {eintraege
            .filter((eintrag) => !(eintrag.art === 'punkt' && eintrag.kennung === 'hilfe'))
            .map((eintrag) =>
              eintrag.art === 'punkt' ? (
                <li key={eintrag.kennung}>
                  <a className="underline" href={`#${eintrag.kennung}`}>
                    {eintrag.text}
                  </a>
                </li>
              ) : (
                <li key={eintrag.kennung}>
                  <span className="text-text-schwach">{eintrag.text}</span>
                  <ul className="flex flex-col gap-1 pl-4">
                    {eintrag.punkte.map((punkt) => (
                      <li key={punkt.kennung}>
                        <a className="underline" href={`#${punkt.kennung}`}>
                          {punkt.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </li>
              ),
            )}
          <li>
            <a className="underline" href="#begriffe">
              Begriffe
            </a>
          </li>
        </ul>
      </nav>

      {punkte.map((punkt) => (
        <Hilfeabschnitt
          key={punkt.kennung}
          punkt={punkt}
          // Die Kennung ist der Schluessel in HILFE; „hilfe" ist oben
          // herausgefiltert, und satisfies stellt sicher, dass es zu jeder
          // uebrigen Kennung einen Abschnitt gibt.
          inhalt={HILFE[punkt.kennung as Hilfekennung]}
        />
      ))}

      {/* Rollenneutral: Die Begriffe erklaeren, was die Spezifikation in
          Abschnitt 2 nicht definiert, und gelten fuer jede Rolle. */}
      <section id="begriffe" aria-labelledby="begriffe-titel" className="flex flex-col gap-2">
        <h2 id="begriffe-titel" className="text-lg font-semibold">
          Begriffe
        </h2>
        <dl className="flex flex-col gap-2">
          {GLOSSAR.map((eintrag) => (
            <div key={eintrag.begriff}>
              <dt className="font-medium">{eintrag.begriff}</dt>
              <dd>{eintrag.erklaerung}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}
