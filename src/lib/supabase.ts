import { createClient } from '@supabase/supabase-js'
import { leseUmgebung } from './umgebung'

/**
 * Der einzige Supabase-Client der Anwendung.
 *
 * Laut CLAUDE.md darf `supabase.` ausschliesslich hier, in src/data/* und in
 * src/auth/* vorkommen. Komponenten kennen die Datenbank nicht und sind
 * dadurch ohne Netz testbar.
 *
 * Diese Datei WIRFT beim Auswerten des Moduls, wenn die Umgebung unvollstaendig
 * ist. Das ist Absicht und wird von main.tsx abgefangen, das den Import
 * deshalb dynamisch haelt und die Meldung als Fehlerseite anzeigt. Ein Client
 * mit leeren Zugangsdaten wuerde stattdessen bis zur ersten Anfrage
 * funktionieren und dann kryptisch scheitern.
 *
 * Der Schluessel ist konstruktionsbedingt oeffentlich — Vite backt ihn zur
 * Bauzeit in das ausgelieferte Bundle. Der Schutz liegt vollstaendig in Row
 * Level Security und den Datenbankfunktionen, nicht in seiner Geheimhaltung.
 */
const { url, publishableKey } = leseUmgebung(import.meta.env)

export const supabase = createClient(url, publishableKey, {
  auth: {
    // F-04: Die Sitzung ueberlebt das Schliessen des Browsers. Am Tresen soll
    // sich niemand nach jedem Bildschirmschlaf neu anmelden.
    persistSession: true,
    autoRefreshToken: true,

    // Bewusst aus: Magic Link ist laut F-01 eine OPTION und in v1 nicht
    // gebaut. Solange kein Anmeldelink existiert, gibt es auch keine Sitzung
    // in der Adresszeile — dann aber wuerde die Voreinstellung true bei jedem
    // Seitenaufruf die URL nach Tokens durchsuchen und den Verlauf
    // umschreiben. Beim Nachruesten von Magic Link wieder einschalten.
    detectSessionInUrl: false,

    // Ein eigener Schluessel statt des vom Projekt-Ref abgeleiteten
    // Vorgabewerts: dev und prod duerfen sich im selben Browser nicht die
    // Sitzung gegenseitig ueberschreiben, wenn jemand eine Deploy-Vorschau
    // und die Produktion nebeneinander offen hat.
    storageKey: 'scheunenkasse.auth',
  },
})
