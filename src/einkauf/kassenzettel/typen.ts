// Domaenentypen des Kassenzettels (F-74, Etappe 2 "Kassenzettel fotografieren").
//
// Eigener Unterordner von src/einkauf/: Die reinen Funktionen hier lesen den
// erkannten Text, pruefen ihn gegen die Summe und wenden gemerkte Zuordnungen
// an. Sie importieren components/, lib/ und die Geschwister in src/einkauf/,
// nie pages/, data/ oder auth/; Datenbankzugriffe kommen als Rueckruf der
// Seite herein. Alle Typen stehen in dieser Datei, damit spaetere Teile nur
// lesen. src/data/kassenzettel.ts bezieht sie per `import type` — ein
// seitlicher Import, den der Uebersetzer restlos entfernt.

/**
 * Warum eine Zeile als unsicher gelesen gilt. `ki_unsicher`: Das Sprachmodell
 * hat den Posten selbst als nicht sicher lesbar gemeldet (Spez 3.41,
 * kiergebnis.ts); keine der anderen Marken sagt das, sie beschreiben alle
 * eine Reparatur der Texterkennung auf dem Geraet.
 */
export type Lesemarke = 'ziffer_repariert' | 'steuerzeichen_als_ziffer' | 'komma_eingefuegt'
  | 'rest_ignoriert' | 'name_aus_vorzeile' | 'menge_abgeleitet' | 'menge_passt_nicht' | 'menge_mehrdeutig'
  | 'betrag_im_namen' | 'posten_passt_nicht' | 'ki_unsicher'

/** Eine Zeile, zerlegt in Name und Betrag (zerlegeZeile). */
// `artikelnummer` sagt, OB vorn eine Nummer stand (sie entscheidet, ob die
// Zeile den wartenden Namen nimmt); `nummer` ist sie selbst, ohne das "#"
// (Spez 3.31: sie wird am Einkauf gespeichert).
export interface Zeilenteil { name: string; cent: number; marken: Lesemarke[]; artikelnummer: boolean; nummer: string | null }

/** Eine Mengenzeile wie "2 x 0,19" (leseMengenzeile). */
export interface Mengenzeile { anzahl: number | null; einzelCent: number; packung: number | null }

export interface ZettelPosten {
  nr: number                      // 0, 1, 2 … in Lesereihenfolge
  text: string                    // Name ohne Rand und Artikelnummer, hoechstens 200 Zeichen
  roh: string                     // die Rohzeilen des Postens, mit ' / ' verbunden
  art: 'ware' | 'pfand' | 'rabatt'
  betragCent: number              // negativ bei Rabatt
  menge: { anzahl: number; einzelCent: number; abgeleitet: boolean } | null
  korrektur: { betragCent: number; anzahl: number; einzelCent: number } | null
  gehoertZu: number | null        // Pfand und Zeilenrabatt: nr des Warenpostens; null = ohne Posten bzw. Zettelrabatt
  packungsvorschlag: number | null
  marken: Lesemarke[]
  artikelnummer: string | null    // die Nummer des Geschaefts vor dem Namen, ohne "#"; null = keine gelesen (Spez 3.31)
}

export interface GelesenerZettel {
  kopf: string[]
  posten: ZettelPosten[]
  nichtZugeordnet: string[]
  summeCent: number | null
  summeQuelle: 'summenzeile' | 'gegeben_minus_rueckgeld' | 'kartenbetrag' | null
  davon: { wareCent: number | null; pfandCent: number | null }
  datum: string | null            // 'JJJJ-MM-TT'
  vorlage: string | null          // kennung der Vorlage, mit der DIESES Ergebnis gelesen wurde, sonst null (allgemeine Lesefunktion)
  geschaeft: string | null        // kennung der erkannten Vorlage, auch wenn das allgemeine Ergebnis gewann (Lieferantenvorschlag, E-P5)
}

// Artikel, Lieferant und Kategorie aus src/data/ passen strukturell auf die
// drei folgenden Typen. Die Seite reicht sie ohne Umbau herein; src/einkauf/
// importiert data/ nicht.
// glaeserJeFlasche (Spez 3.78): 1 = ganze Flasche, groesser 1 = eingeschenkt;
// ein eingeschenktes Getraenk hat keinen Kasten (gebindeGroesse ist 1) und
// kommt in Flaschen oder in einer Packung mit N Flaschen.
export interface ZettelGetraenk { id: string; bezeichnung: string; groesse: string | null; gebindeGroesse: number; aktiv: boolean; glaeserJeFlasche: number }
export interface ZettelLieferant { id: string; name: string; aktiv: boolean }
// Ein schon gebuchter Einkauf des Lieferanten an einem Tag; Lieferung aus
// src/data/wareneingang.ts passt strukturell (Warnung vor doppelter Erfassung).
export interface ZettelEinkauf { id: string; summeCent: number }
export interface ZettelKategorie { id: string; bezeichnung: string; aktiv: boolean }

export interface GemerkteZuordnung { schluessel: string; zetteltext: string; artikelId: string | null; gebindeGroesse: number | null; geaendertAm: string; geaendertVon: string }
export interface ZuordnungenAntwort { schluessel: (string | null)[]; zuordnungen: GemerkteZuordnung[] }
export interface MerkEintrag { zetteltext: string; artikelId: string | null; gebindeGroesse: number | null }
export interface MerkAuftrag { merken: MerkEintrag[]; vergessen: string[] }

/** Was der Dialog "Getraenk neu anlegen" der Seite zum Speichern uebergibt. */
export interface GetraenkNeuEingabe { id: string; bezeichnung: string; groesse: string | null; kategorieId: string; gebindeGroesse: number; preisCent: number | null }

/** Eine Zeilenart eines Vorlagenpostens: ein Ausdruck mit benannten Gruppen, ohne Flag g oder y. */
export interface Zeilenart { art: 'name' | 'menge' | 'betrag'; muster: RegExp }

/** Ein Geschaeft als Daten: woran man es erkennt und wie seine Postenzeilen aussehen. Keine Funktionen. */
export interface Vorlage {
  kennung: string                                   // ASCII, [a-z0-9-]
  name: string
  erkennung: { nummern: readonly string[]; woerter: readonly (readonly string[])[] }  // woerter[0] = Geschaeftsname
  summe: { woerter: readonly string[]; nie: readonly string[] }                       // Kleinschrift, Vorrangfolge
  davon: { ware: readonly string[]; pfand: readonly string[] }
  posten: readonly Zeilenart[]                       // erste Zeilenart beginnt den Posten
  postenEnde: readonly string[]
  datum: RegExp                                      // Gruppen tag, monat, jahr
}

/**
 * Der Stand des Tages beim Lesen per KI (Spez 3.46), wie
 * kassenzettel_ki_stand ihn liefert: `tag` als 'JJJJ-MM-TT' in Berlin,
 * `gelesen` heute von dieser Person, `verbleibend` das kleinere von Tages- und
 * Monatsrest. Alle drei rechnet die Datenbank, der Browser zeigt sie nur.
 */
export interface KiStand { tag: string; gelesen: number; verbleibend: number }
