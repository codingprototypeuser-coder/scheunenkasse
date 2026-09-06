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
 * Felder der drei Masken TEXTFELDER und liefern den Rohtext samt Leerzeichen.
 * Alle drei trimmen deshalb selbst, VOR dem Aufruf, und sehen dabei selbst,
 * dass sie es tun (leseZahlenfeld in Artikel.tsx, leseSortierung in
 * Kategorien.tsx, gelesen in Zaehlung.tsx).
 *
 * WAS DIE LEERE DANN BEDEUTET, entscheidet jede Maske fuer sich, und die drei
 * Masken geben ZWEI SORTEN von Antwort: RUECKLAGE bei Artikel und Kategorien
 * (Ruling R31 — Gebindegroesse 1, Bestaende 0, Sortierung 0; das sind drei
 * Zahlen, aber eine Sorte Antwort), SPERRE bei der Zaehlmaske (Ruling R88) —
 * dort geht ein Feld mit lauter Leerzeichen als '' in diesen Leser, kommt als
 * null zurueck und wird zum Sperrgrund samt aria-invalid. Eine Ruecklage
 * kennt sie nicht.
 *
 * null heisst "keine ganze Zahl", nicht "leer": Dieser Leser sagt nur, OB ein
 * Text eine ganze Zahl ist. Was daraus folgt — Ruecklage oder Sperre —, steht
 * beim Aufrufer; siehe den Absatz darueber.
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
 * Geldsatzes ("Bitte einen Betrag wie 3,50 eingeben.",
 * src/components/geldwert.ts). Ein Beispiel statt einer Regel: "12" sagt in
 * drei Zeichen, was gemeint ist, waehrend "ganzzahlig ohne
 * Exponentialschreibweise" am Tresen niemandem hilft.
 *
 * Er steht HIER und nicht in einer der beiden Masken, damit es ihn nur einmal
 * gibt; dass eine Datei in src/lib einen Bildschirmsatz traegt, ist im Haus
 * kein Sonderfall (src/lib/errors.ts tut dasselbe). Die Zaehlmaske behaelt
 * ihren eigenen Satz (Ruling R39a: "... ganzen Zahl ab 0 fuellen."), weil er die
 * untere Grenze mitnennt, die dort gilt.
 */
export const GANZZAHL_SATZ = 'Bitte eine ganze Zahl wie 12 eingeben.'

/**
 * Der Satz zu einer LESBAREN Zahl unter der Grenze eines Feldes (Ruling R122).
 *
 * WARUM EIN ZWEITER SATZ und nicht GANZZAHL_SATZ: "Bitte eine ganze Zahl wie
 * 12 eingeben." beanstandet eine SCHREIBWEISE. Wer 0 in die Gebindegroesse
 * tippt, hat aber richtig geschrieben — nur die falsche Zahl. Ihm ein
 * Beispiel vorzuhalten ("wie 12") liesse ihn suchen, was an seiner 0
 * schiefgeschrieben ist. Der Satz nennt deshalb die GRENZE, nach dem Muster
 * des Zaehlmaskensatzes aus Ruling R39a ("... ganzen Zahl ab 0 fuellen."),
 * der seine untere Grenze ebenfalls mitnennt.
 *
 * UND WARUM UEBERHAUPT AM FELD: Ohne ihn ginge die 0 an die RPC und kaeme als
 * 23514 zurueck — "Die Eingabe ist unzulaessig. Bitte Bezeichnung und Werte
 * pruefen." (hier umlautfrei zitiert), im Kasten OBEN, ohne aria-invalid und
 * ohne das Feld zu nennen. Die Bedingung der Datenbank ist das Netz dahinter
 * und nicht die erste Antwort.
 *
 * Die Grenze steht am AUFRUFER und nicht hier: leseGanzzahl ist
 * vorzeichenneutral (Ruling R62), weil die Sortierung negativ sein darf.
 */
export function ganzzahlAbSatz(untergrenze: number): string {
  return `Bitte eine ganze Zahl ab ${String(untergrenze)} eingeben.`
}

/**
 * Der Satz zu einer lesbaren Zahl AUSSERHALB eines Bereichs — die Menge im
 * Bon (1 bis 999, Buchungsvertrag 7.3). Wie ganzzahlAbSatz nennt er die Grenze
 * statt eines Beispiels; beide Grenzen, weil hier beide gelten.
 */
export function ganzzahlBereichSatz(von: number, bis: number): string {
  return `Bitte eine ganze Zahl von ${String(von)} bis ${String(bis)} eingeben.`
}
