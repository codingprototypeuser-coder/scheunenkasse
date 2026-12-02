import { useEffect, useRef } from 'react'
import { naechstesBedienbares } from '../lib/fokus'
import { installieren, useInstallation } from '../lib/installation'
import { installationsweg } from '../lib/installationsweg'
import { Knopf } from './Knopf'

/**
 * Bietet an, die Kasse als App zu installieren (Spezifikation 3.61, N-17).
 * Steht auf der Anmeldeseite und in der Hilfe unter „Erste Schritte“, nie
 * in der Kasse selbst.
 *
 * Reihenfolge, der erste passende Fall gewinnt:
 * 1. laeuft schon als App: nichts;
 * 2. Ergebnis eines Versuchs: Erfolgs- oder Fehlersatz (abgelehnt: nichts);
 * 3. Samsung Internet: der Satz nach Chrome, auch mit Angebot, ausser
 *    nach einer gelungenen Installation (Spezifikation 3.68). Beobachtet
 *    am Galaxy eines Testers, 02.12.2026: Play Protect warnt mit „App-Scan
 *    empfohlen“, danach meldet Samsung „Web-App konnte nicht installiert
 *    werden“. Vermutete Ursache: Samsung verpackt die App selbst, Google
 *    kennt sie nicht; Chromes Verpackung signiert Google;
 * 4. der Browser bietet an oder sein Dialog ist offen: Knopf (waehrend des
 *    Dialogs gesperrt, damit der Fokus auf ihm bleibt);
 * 5. iPhone/iPad: Satz zum richtigen Weg;
 * 6. sonst nichts. Der Absatz „Als App auf dem Handy“ in der Hilfe ist der
 *    Rueckfall nach N-02.
 *
 * DAUERHAFTE STATUSREGION (Muster Verbindungshinweis.tsx): Sie steht schon
 * neben dem Knopf, leer. Entstuende sie erst mit dem Erfolgssatz, verschluckte
 * der Screenreader die Ansage. role="status", nicht "alert": kein Laerm.
 *
 * Kennung und Beruehrungspunkte kommen als Prop herein, damit Tests echte
 * Kennungen geben koennen; im Betrieb gelten die Werte des Browsers.
 */
export function Installationshinweis({
  kennung = navigator.userAgent,
  beruehrungspunkte = navigator.maxTouchPoints,
}: {
  kennung?: string
  beruehrungspunkte?: number
}) {
  const { angebot, ergebnis, alsApp, dialogOffen } = useInstallation()

  // Nach dem Dialog verschwindet der Knopf mit dem Fokus, bei jedem Ausgang:
  // angenommen und Fehler zeigen nur noch den Satz, abgelehnt zeigt nichts.
  // Das Ziel wird beim Tipp bestimmt, solange der Knopf noch steht, und erst
  // fokussiert, wenn er weg ist (src/lib/fokus.ts, wie „Gelesen“ in
  // src/hilfe/Neuigkeitenhinweis.tsx). Nur wenn der Fokus wirklich auf <body>
  // gefallen ist: Wer inzwischen woanders steht, bleibt dort.
  const rahmen = useRef<HTMLDivElement>(null)
  const fokusZiel = useRef<HTMLElement | null>(null)
  const weg = installationsweg(kennung, beruehrungspunkte)
  const knopfDa = !alsApp && weg !== 'samsung' && ergebnis !== 'abgelehnt' && (angebot || dialogOffen)
  useEffect(() => {
    const ziel = fokusZiel.current
    if (ziel === null || knopfDa) return
    fokusZiel.current = null
    if (document.activeElement === null || document.activeElement === document.body) ziel.focus()
  }, [knopfDa])

  function tippe() {
    fokusZiel.current = rahmen.current === null ? null : naechstesBedienbares(rahmen.current)
    void installieren()
  }

  if (alsApp) return null
  // `angenommen` kommt hier nur aus `appinstalled`: Wer es ueber Samsungs
  // eigenes Symbol doch geschafft hat, liest den Erfolg, nicht die Warnung.
  if (weg === 'samsung' && ergebnis !== 'angenommen') return <p className="text-sm text-text-schwach">Zum Installieren die Kasse in Chrome öffnen. Im Samsung-Browser kommt dabei eine Warnung von Google.</p>
  if (ergebnis === 'abgelehnt') return null

  const statussatz =
    ergebnis === 'angenommen'
      ? 'Installiert. Die Kasse ist jetzt als App auf diesem Gerät.'
      : ergebnis === 'fehler'
        ? 'Installieren hat nicht geklappt. Im Menü des Browsers geht es auch.'
        : null

  if (statussatz !== null || angebot || dialogOffen) {
    return (
      <div ref={rahmen} className="flex flex-col items-start gap-2">
        {(angebot || dialogOffen) && (
          <>
            <Knopf type="button" aria-disabled={dialogOffen} onClick={tippe}>
              Als App installieren
            </Knopf>
            <p className="text-sm text-text-schwach">Dann öffnet sich die Kasse ohne Adresszeile.</p>
          </>
        )}
        <p role="status" aria-label="Installieren" className="text-sm text-text-schwach">
          {statussatz}
        </p>
      </div>
    )
  }

  const anleitung =
    weg === 'ios-safari'
      ? 'Auf dem iPhone: „Teilen“ tippen, dann „Zum Home-Bildschirm“, und „Als Web-App öffnen“ eingeschaltet lassen.'
      : weg === 'ios-anderer'
        ? 'Zum Installieren die Kasse auf dem iPhone in Safari öffnen.'
        : null

  if (anleitung === null) return null
  return <p className="text-sm text-text-schwach">{anleitung}</p>
}
