import type { Zaehlzeile } from './typen'

/**
 * Die fuenfzehn Euro-Stueckelungen, absteigend — dieselbe Menge, die
 * kassenabschluss_zaehlung_stueckelung_gibt_es in der Datenbank fuehrt und die
 * public.kassenabschluss_buchen vor dem Schreiben noch einmal prueft (SK082).
 *
 * Absteigend, weil so gezaehlt wird: erst die Scheine, dann das Kleingeld.
 * Der Fuenfhunderter ist dabei, obwohl er nicht mehr ausgegeben wird — er ist
 * gesetzliches Zahlungsmittel und koennte im Kasten liegen.
 *
 * Ausgeschrieben und nicht gerechnet: Eine erzeugte Reihe (etwa alle
 * Zehnerpotenzen) enthielte 25000 und 250 und liesse "2,50" als Stueckelung
 * durchgehen. Genau davor schuetzt die ausgeschriebene Liste.
 */
export const STUECKELUNGEN = [
  50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1,
] as const

/**
 * Das Gezaehlte in Cent. Das ist der Ist-Bestand (F-51).
 *
 * Er DARF am Bildschirm mitlaufen: Er ist das Gezaehlte und nicht das
 * Erwartete. Nur der Sollbestand bleibt bis zum Buchen verborgen.
 */
export function istSumme(zeilen: Zaehlzeile[]): number {
  return zeilen.reduce((summe, zeile) => summe + zeile.stueckelungCent * zeile.anzahl, 0)
}

/**
 * Nur die Zeilen, von denen etwas da ist.
 *
 * Die Maske fuehrt alle fuenfzehn — "von den Zwanzigern keiner" ist am
 * Bildschirm eine Aussage. Im Protokoll waere es Rauschen, und die Datenbank
 * laesst Anzahl 0 zwar zu, braucht sie aber nicht.
 *
 * Das ist Bequemlichkeit und KEINE Wache: Ein leeres Protokoll weist
 * public.kassenabschluss_buchen mit SK081 ab, und dort gehoert die Wache auch
 * hin (N-13).
 */
export function nurGezaehlte(zeilen: Zaehlzeile[]): Zaehlzeile[] {
  return zeilen.filter((zeile) => zeile.anzahl > 0)
}
