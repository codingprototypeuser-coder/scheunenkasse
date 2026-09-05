/**
 * DER EINE GANZZAHL-LESER DES HAUSES (Befund N6, Ruling R62).
 *
 * Vorher gab es drei: `ganzzahl(text, ruecklage)` in der Artikelmaske, ein
 * blosses `Number.parseInt` in der Kategorienmaske und `gelesen()` in der
 * Zaehlmaske — mit drei verschiedenen Antworten auf dieselben Eingaben.
 *
 * WARUM PARSEINT ALLEIN NICHT REICHT, und warum das kein Schoenheitsfehler
 * ist: `Number.parseInt` liest so weit, wie es kann, und wirft den Rest weg.
 * "1e2" ergibt 1, "2.5" ergibt 2, " 7" ergibt 7. Die Masken nahmen beide
 * Schreibweisen an — ihre Felder waren bis Ruling R99 <input type="number">,
 * und ein Browser laesst "1e2" und "2.5" darin als gueltig durch. Die
 * Verwalterin sah also "1e2" im Feld, gespeichert wurde 1, und nichts
 * scheiterte dabei. Genau das ist stilles Scheitern. Seit R99 kommt sogar
 * jeder Text unveraendert an diesem Leser an, was die Strenge nur wichtiger
 * macht.
 *
 * Die Regex sagt deshalb zuerst, was eine ganze Zahl IST, und erst danach
 * rechnet parseInt sie aus.
 *
 * VORZEICHENNEUTRAL (Ruling R62): Ob ein Minus zulaessig ist, entscheiden die
 * Bedingungen der Datenbank und nicht dieser Leser —
 * 20260903010000_stammdaten.sql traegt `gebinde_groesse > 0` (Zeile 119-120)
 * und `mindestbestand >= 0 and zielbestand >= 0` (Zeile 126), waehrend
 * `sortierung` (Zeile 34) gar keine Bedingung hat und negativ sein darf. Ein
 * Leser, der das Minus von sich aus abwiese, naehme der Kategorienmaske eine
 * gueltige Eingabe.
 *
 * NUR IM SICHEREN BEREICH: Die Regex sagt nichts ueber die GROESSE einer
 * Zahl, und `Number.parseInt` liest willig weiter. "99999999999999999999"
 * ergibt damit 1e20 — eine gerundete Gleitkommazahl, die niemand eingegeben
 * hat, und zurueckgelesen eine ANDERE als die am Bildschirm. Das ist derselbe
 * Befund N6 am anderen Ende, und er wird hier genauso beantwortet: Was
 * `Number.isSafeInteger` nicht mehr genau traegt, ist keine ganze Zahl im
 * Sinne dieses Lesers und ergibt null. Die Verwalterin sieht dann den Haussatz
 * zum Zahlenfeld (GANZZAHL_SATZ) statt eines Ersatztextes aus der
 * Fehlerklasse, den die Datenbank spaeter zurueckwirft.
 *
 * Die SPALTENGRENZE ist damit ausdruecklich nicht gemeint (Ruling R62,
 * dieselbe Arbeitsteilung wie beim Vorzeichen): `sortierung` und die
 * Bestandsfelder sind int4 und enden bei rund 2,1 Milliarden. Diese Grenze
 * zieht die Datenbank, nicht der Leser.
 *
 * OHNE TRIM, und das ist Absicht (Ruling R114): Seit Ruling R99 sind alle
 * Felder der drei Masken TEXTFELDER und liefern den Rohtext samt Leerzeichen
 * — sie trimmen deshalb alle drei selbst, VOR dem Aufruf, und sehen dabei
 * selbst, dass sie es tun (leseZahlenfeld in Artikel.tsx, leseSortierung in
 * Kategorien.tsx, gelesen in Zaehlung.tsx). Hier zu trimmen naehme ihnen die
 * Entscheidung ab: Ein Feld, in dem NUR Leerzeichen stehen, ist fuer sie ein
 * leeres Feld mit Ruecklage, und das entscheiden sie vor dem Aufruf.
 *
 * null heisst "keine ganze Zahl", nicht "leer": Was ein leeres Feld bedeutet,
 * weiss allein der Aufrufer (Ruling R31 — Gebindegroesse 1, Bestaende 0,
 * Sortierung 0).
 */
export function leseGanzzahl(text: string): number | null {
  if (!/^-?\d+$/.test(text)) return null

  const wert = Number.parseInt(text, 10)
  // Siehe den Kopfkommentar: Jenseits von 2^53-1 liefert parseInt eine
  // gerundete Zahl, nicht die getippte. `Number.isSafeInteger(-0)` ist wahr,
  // die Zeile darunter bleibt also erreichbar.
  if (!Number.isSafeInteger(wert)) return null
  // RULING R88: "-0" ergibt bei parseInt eine NEGATIVE NULL, und die ist eine
  // Zahl, die sich je nach Frage anders verhaelt: `-0 < 0` ist false,
  // `-0 === 0` ist true, `Object.is(-0, 0)` ist false, `JSON.stringify(-0)`
  // ist "0". Ein Aufrufer, der seine untere Grenze mit `< 0` zieht, laesst sie
  // durch; ein Test mit toBe faellt ueber sie. Sie geht deshalb hier nicht
  // hinaus. `wert === 0` trifft beide Nullen — === kennt das Vorzeichen der
  // Null nicht.
  return wert === 0 ? 0 : wert
}

/**
 * Der Satz bei unlesbarer Eingabe in einem Ganzzahlfeld (Ruling R78).
 *
 * EINER fuer alle vier Felder — Gebindegroesse, Mindest- und Zielbestand in
 * der Artikelmaske, Sortierung in der Kategorienmaske —, nach dem Muster des
 * Geldsatzes ("Bitte einen Betrag wie 3,50 eingeben.", Artikel.tsx). Ein
 * Beispiel statt einer Regel: "12" sagt in drei Zeichen, was gemeint ist,
 * waehrend "ganzzahlig ohne Exponentialschreibweise" am Tresen niemandem
 * hilft.
 *
 * Er steht HIER und nicht in einer der beiden Masken, damit es ihn nur einmal
 * gibt; dass eine Datei in src/lib einen Bildschirmsatz traegt, ist im Haus
 * kein Sonderfall (src/lib/errors.ts tut dasselbe). Die Zaehlmaske behaelt
 * ihren eigenen Satz (Ruling R39a: "... ganzen Zahl ab 0 fuellen."), weil er die
 * untere Grenze mitnennt, die dort gilt.
 */
export const GANZZAHL_SATZ = 'Bitte eine ganze Zahl wie 12 eingeben.'
