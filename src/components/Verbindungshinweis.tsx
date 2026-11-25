/**
 * Der Verbindungshinweis (N-05) als DAUERHAFTE, BENANNTE Live-Region nach
 * Ruling R148 (c), dasselbe Muster wie „Kassenmeldung“ an der Kasse: Eine
 * Region, die erst mit ihrem Text entsteht, verschluckt ihre Ansage (R37).
 * Deshalb steht sie immer im Baum, auch wenn sie nichts sagt; und weil sie
 * meist leer ist, traegt sie einen Namen, sonst waere jede Abfrage nach der
 * Rolle auf der Seite mehrdeutig. Der Kasten darin hat keine eigene Rolle.
 *
 * role="status" und NICHT "alert": Kein Laerm am Tresen. Angesagt wird der
 * Satz in der naechsten Pause des Screenreaders.
 *
 * KEIN LEERER KASTEN. Ohne Satz ist die Region leer und hat keine Hoehe. Der
 * Abstand, den die Seite per `gap` trotzdem fuer sie zaehlt, nimmt
 * `leerAusgleich` zurueck (`empty:-mt-3` bei `gap-3`): Ein negativer Rand so
 * gross wie der Abstand davor, nur solange die Region leer ist. Die Region
 * bleibt dabei im Baum, genau das darf nicht wegfallen.
 *
 * Gestaltet wie die Zeile „Festpreise aktiv: …“ an der Kasse (Kasse.tsx):
 * border-warnung und text-warnung aus Hinweis.tsx, bg-flaeche-2 als neutrale
 * Flaeche. Es ist dieselbe Art Mitteilung: etwas gilt gerade anders als sonst.
 */
export function Verbindungshinweis({ satz, leerAusgleich }: { satz: string | null; leerAusgleich: string }) {
  return (
    <div role="status" aria-atomic="true" aria-label="Verbindung" className={leerAusgleich}>
      {satz !== null && (
        <p className="rounded-kachel border border-warnung bg-flaeche-2 px-3 py-1 text-sm text-warnung">{satz}</p>
      )}
    </div>
  )
}
