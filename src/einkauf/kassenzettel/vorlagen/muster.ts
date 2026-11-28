// Bausteine der Zeilenmuster in den Vorlagen. Nur Zeichenketten; jede
// Vorlage setzt daraus ihre Ausdruecke mit benannten Gruppen zusammen.

/** Ein Betragsfeld: mit Trenner (Luecke danach erlaubt) oder 3 bis 4 Ziffern ohne; Ziffernartige wie in zeile.ts. */
export const FELD = String.raw`(?:[0-9OoDlI|!]{1,4}[,.]\s?[0-9OoDlI|!]{2}|[0-9OoDlI|!]{3,4})`
/** Hoechstens ein Stoerwort ohne Ziffer vor der Zeile. */
export const VORN = String.raw`^(?:[^\s\d]{1,3}\s+)?`
/** Hoechstens ein Stoerwort ohne Buchstaben und Ziffer vor der Zeile. */
export const VORN_OHNE_BUCHSTABEN = String.raw`^(?:[^\p{L}\d\s]{1,3}\s+)?`
/** Hoechstens ein Steuer- oder Stoerzeichen am Zeilenende. */
export const HINTEN = String.raw`(?:\s+[^\s\d]{1,2})?\s*$`
