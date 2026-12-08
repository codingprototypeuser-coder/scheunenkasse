/**
 * Die Bildschirmnamen von „Bezahlt aus“ (Spezifikation 3.79), an einer Stelle
 * fuer „Einkauf erfassen“, die Einkaufsseite, die Wochenuebersicht, ihren Druck
 * und ihre CSV-Datei. Der Schluessel ist der Wert von wareneingang.bezahlt_aus.
 *
 * In lib/ und nicht in einkauf/, weil auch src/auswertung/csv.ts die Namen
 * braucht und auswertung/ einkauf/ zur Laufzeit nicht importieren darf. Diese
 * Datei gehoert NICHT zu den Modulen, die die Edge Function mail-versand
 * buendelt (scripts/funktion-importe.mjs); wer sie dort importiert, loest die
 * Redeploy-Pflicht aus.
 */
export const BEZAHLQUELLE_NAME = { kasse: 'Kasse', tresor: 'Tresor' } as const
