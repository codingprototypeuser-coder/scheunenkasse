# Mails aus der App: Entwurf

Stand: 27.11.2026. Grundlage: Nutzerwunsch „Mails direkt aus der App“
(WhatsApp 19.11.2026), Vorschlag des Projektinhabers vom 27.11.2026, Gespräch
vom 27.11.2026 abends.

## Absicht

Die App verschickt selbst Mails, über ein eigenes Postfach, das der
Projektinhaber anlegt (Projektinhaber). Anlass ist zuerst die
Pflichtbestätigung (Spezifikation 3.22): Wartet eine Abrechnung auf
Bestätigung, sollen die anderen Verwalter und Admins es erfahren, ohne in die
App zu schauen. Der passende Bericht hängt als PDF an (Projektinhaber:
„Benachrichtigungen mit Berichte als PDF-Anhang“).

## Ziele

- **Empfänger** (Projektinhaber): Admins und Verwalter, bei denen in der
  Benutzerverwaltung „E-Mails empfangen“ eingeschaltet ist. Benutzer bekommen
  nichts. Der Schalter liegt beim Admin in der Benutzerverwaltung, neben der
  Kontaktadresse (`nutzer_profil.email`).
- **Ereignisse** (Projektinhaber: „Passt so“):

  | Ereignis | Betreff (Wortlaut dem Bauenden überlassen) | Anhang |
  | --- | --- | --- |
  | Abrechnung gebucht | „Abrechnung vom 27.11., 23:10 wartet auf Bestätigung“ | Abrechnung als PDF |
  | Monatsabrechnung erzeugt | „Monatsabrechnung November 2026 liegt vor“ | Monatsabrechnung als PDF |

- Geht ein Versand schief, wird er wiederholt und bleibt sichtbar. Nichts
  geht still verloren.

## Nicht-Ziele

- Wochenübersicht per Mail (bräuchte einen festen Termin), „Abrechnung
  bestätigt“, knapper Bestand, Preisänderungen.
- Empfänger ohne Konto in der App, freie Empfängerlisten.
- Mails an Benutzer, Mails zur Anmeldung oder Passwort-Rücksetzung (der
  Send-E-Mail-Hook bleibt, wie er ist: Er verschickt nichts).
- Push-Mitteilungen aufs Handy.
- Ein pixelgleiches Abbild der Druckseiten.

## Anti-Ziele

- Jemand mit Konto kann über das Vereinspostfach Beliebiges verschicken
  (Inhalt oder Empfänger kommen aus dem Browser).
- Das Postfach-Passwort steht im Bundle, im Repository, in einer Ausgabe
  oder einer Kommandozeile.
- Eine Mail geht an jemanden, der den Schalter aus hat, deaktiviert ist oder
  die Rolle verloren hat.
- Der Tresen wartet auf den Mailversand, oder ein Mailfehler lässt eine
  Abrechnung scheitern.
- Ein gescheiterter Versand fällt niemandem auf.

## Ansätze

1. **Postausgang in der Datenbank plus Versandfunktion bei Supabase**
   (gewählt, Projektinhaber: „Weg A“). Die Datenbank legt beim Buchen in
   derselben Transaktion je Empfänger eine Zeile in einen Postausgang; sie
   entscheidet allein, wer Empfänger ist und was in der Mail steht. Eine Edge
   Function holt offene Zeilen ab, baut das PDF aus den mitgelieferten Daten
   und verschickt über das Postfach (SMTP). Ein Zeitplan wiederholt
   Gescheitertes. Kosten: eine bewusste, eng geschnittene Ausnahme von „kein
   vertrauenswürdiger Code ausserhalb der Datenbank“; das PDF bekommt ein
   eigenes Layout.
2. Das Handy baut das PDF und stößt den Versand an. Verworfen: geht verloren,
   wenn die App nach dem Buchen zugeht, und der Server müsste einem Anhang aus
   dem Browser vertrauen (Anti-Ziel 1).
3. Nur Postgres (`pg_net` an eine Mail-API). Verworfen: kein PDF in SQL, und es
   bräuchte statt des Postfachs einen fremden Mailanbieter mit eigener
   Absenderprüfung.
4. Zeitplan bei GitHub mit Playwright über die Druckseiten. Verworfen: Mails
   bis zu einer Stunde verspätet, GitHub schaltet geplante Läufe nach Ruhe ab,
   und der Lauf bräuchte ein Anmeldekonto.

## Rahmenbedingungen (gemessen bzw. nachgelesen)

- **Supabase Edge Functions sperren ausgehend die Ports 25 und 587**
  (Supabase-Doku `guides/functions/limits`, am 27.11.2026 nachgelesen). Das
  Postfach muss über **465 (SMTP mit SSL)** senden. GMX und Gmail können das,
  Gmail nur mit App-Passwort und Zwei-Faktor-Anmeldung.
- In dev und prod installiert: `supabase_vault`, `pgcrypto`. **Nicht**
  installiert: `pg_net`, `pg_cron`; beide gibt es im Free Tier.
- `nutzer_profil.email` ist die Kontaktadresse, nullbar, nur für Admins
  sichtbar (Spezifikation F-03, Abschnitt 6). Die Anmeldeadresse kann eine
  Kunstadresse `…@konto.scheunenkasse.invalid` sein und taugt nie als
  Empfänger.
- Die Monatsabrechnung liegt gespeichert in `monatsabschluss.bericht_daten`
  (jsonb, versioniert über `version`); die Abrechnung in
  `kassenabschluss` mit dem korrigierten Stand in `v_kassenabschluss_stand`.
- CLAUDE.md: Guard in der Datenbank, `security definer` mit
  `set search_path = ''`, `revoke all … from public, anon`, gezieltes
  `grant`; keine Schreibrechte für `authenticated` auf Buchungstabellen;
  `raise exception` als deutscher Satz mit SK-Code; Secrets nie in
  Kommandozeilen oder Ausgaben.
- Migration nur nach dev; prod erst auf ausdrückliches Wort und vor dem Merge.
  **Die Edge Function und ihre Secrets reisen nicht mit der Migration und
  nicht mit dem Merge**; sie brauchen einen eigenen Schritt wie
  `scripts/auth-konfig.mjs` (Runbook).
- Bildschirmtexte unpersönlich, ohne Gedankenstriche, typografische
  Anführungszeichen; Wächter `text:woerter`, `text:umlaute`. Das gilt auch
  für Betreff, Mailtext und PDF.

## Aufbau (meine Entscheidungen, Projektinhaber: „Weg A“)

### Schalter in der Benutzerverwaltung

- Neue Spalte `nutzer_profil.mails_empfangen boolean not null default false`.
  Bestand: aus. Es gehen also keine Mails raus, bis ein Admin jemanden
  einschaltet.
- Bedingung: eingeschaltet nur mit Kontaktadresse
  (`not mails_empfangen or email is not null`).
- Gesetzt über eine Admin-Funktion mit denselben Guards wie
  `nutzer_kontakt_setzen`: **nur Admins, das eigene Konto ausgenommen** (SK107
  wie dort; Projektinhaber 27.11.2026, Option 1 mit „ok“). Wer selbst Mails
  will oder keine mehr will, bittet einen anderen Admin. Eine Selbst-Abmeldung
  bleibt ein späterer Nachtrag, falls danach gefragt wird. Einschalten bei Benutzer-Rolle oder ohne Adresse: deutscher
  Satz mit neuem SK-Code. Wer die Adresse leert, schaltet die Mails im selben
  Zug ab; die Seite sagt das.
- `nutzer_liste` liefert den Schalter mit. In der Benutzerverwaltung steht er
  je Zeile; dazu der Stand der letzten Mail an diese Person
  („Zuletzt versendet am …“ oder „Letzte Mail nicht zugestellt: …“).
- Ein Knopf **„Testmail senden“** je Zeile (Admin) legt eine Testmail in den
  Postausgang. So lässt sich die Einrichtung prüfen, ohne eine Abrechnung zu
  buchen.

### Postausgang

- Tabelle im Schema `private` (kein PostgREST-Endpunkt), etwa
  `private.mail_ausgang`: Kennung, Anlass (`abrechnung_wartet`,
  `monatsabrechnung`, `test`), Bezug (Kennung der Abrechnung bzw. der
  Monatsabrechnung, bei `test` null), Empfänger-Profil, Adresse als
  Momentaufnahme, angelegt am, Versuche, letzter Versuch am, versendet am,
  letzter Fehler.
- Eindeutig je (Anlass, Bezug, Empfänger): Ein Wiederholen erzeugt keine
  zweite Mail.
- **Angelegt in derselben Transaktion wie die Buchung**, durch Trigger
  `after insert` auf `kassenabschluss` (nur `bestaetigung_pflichtig`) und auf
  `monatsabschluss` (jede Fassung). Empfänger zum Zeitpunkt der Buchung:
  aktiv, Rolle `verwalter` oder `admin`, Schalter an, Adresse gesetzt.
- **Bei der Abrechnung nicht an die Person, die abgerechnet hat**: Sie kann
  ihre eigene Abrechnung nicht bestätigen. Bei der Monatsabrechnung geht die
  Mail an alle Empfänger, auch an die erzeugende Person (als Ablage).
- Ein Fehler beim Anlegen der Postausgangszeilen darf die Buchung nicht
  verhindern, wenn er nur den Versand betrifft; Daten- und Rechtefehler der
  Buchung selbst bleiben, wie sie sind. (Wie das abgesichert wird, dem
  Bauenden überlassen; eine fehlende Postausgangszeile ist ein sichtbarer
  Mangel, keine verlorene Buchung.)

### Versand

- **Edge Function** (Name etwa `mail-versand`), aufgerufen
  1. sofort nach dem Buchen über `pg_net` aus dem Trigger (die Anfrage geht
     erst nach dem Commit raus), und
  2. alle 10 Minuten über `pg_cron` als Netz für Wiederholungen.
- Die Funktion prüft einen geteilten Schlüssel im Kopf der Anfrage. Er liegt
  in Vault (für `pg_net`/`pg_cron`) und als Secret der Funktion; sie läuft
  ohne JWT-Prüfung von Supabase, weil keine Person sie aufruft.
- Sie ruft zwei Datenbankfunktionen, die **nur `service_role`** ausführen
  darf (`revoke all … from public, anon, authenticated`):
  - **abholen**: sperrt bis zu N fällige Zeilen (`for update skip locked`),
    zählt den Versuch hoch und liefert je Zeile Adresse, Betreff, Mailtext und
    die Daten für das PDF, alles **in der Datenbank zusammengestellt**.
    Fällig: nicht versendet, weniger als 5 Versuche, letzter Versuch älter als
    ein Abstand, der mit den Versuchen wächst. Zum Zeitpunkt des Abholens wird
    noch einmal geprüft, ob die Person Empfänger ist (Schalter, aktiv, Rolle,
    Adresse); sonst wird die Zeile ohne Versand geschlossen.
  - **quittieren**: setzt „versendet am“ oder den Fehlertext.
- Die Funktion selbst entscheidet nichts: kein Empfänger, kein Text, keine
  Zahl, die nicht aus „abholen“ kommt.
- SMTP über 465 mit SSL. Secrets der Funktion: Host, Port, Benutzer,
  Passwort, Absender, geteilter Schlüssel, Adresse der App für den Link in
  der Mail. Gesetzt über ein Skript, das sie aus `ae_localdocs/` liest und
  nie ausgibt (wie `auth-konfig.mjs`).
- Ist das Postfach noch nicht eingerichtet, bleiben die Zeilen offen und
  tragen einen verständlichen Fehler; nach 5 Versuchen bleiben sie stehen.

### Inhalt

- **Mailtext**: kurz, ohne Namen erfasster Personen (wie beim Teilen, F-73):
  Datum und Uhrzeit, Unterschied als Satz („Es fehlen 1,50 €“), Anlass, der
  Hinweis, wo bestätigt wird („Abrechnung“, „Wartet auf Bestätigung“), und der
  Link zur App.
- **PDF der Abrechnung**: die Angaben der Detailansicht (Zeitraum, Anlass,
  erwartet, gezählt, Unterschied, Wechselgeld, in den Tresor, Geldeinträge
  des Zeitraums, Status „Wartet auf Bestätigung“). Mit Namen, wie die
  Detailansicht sie Verwaltern zeigt; die Empfänger sehen sie in der App
  ohnehin.
- **PDF der Monatsabrechnung**: aus `bericht_daten`, mit dem Inhalt der
  Druckseite (Kopf mit Fassung und Stand, Summen, Abrechnungen, Einkäufe,
  Hinweise). Ältere `schema_version` ohne einzelne Felder ergeben kein
  „null“ und kein „NaN“ (wie F-73).
- Beträge im Hausformat aus denselben Regeln wie `src/lib/money.ts`;
  Zeitpunkte in `Europe/Berlin`. Die Datenbank liefert, wo möglich, schon
  fertige Texte, damit die Regeln nicht ein zweites Mal in Deno stehen.

### Dokumente

- Spezifikation 3.23: neue F-Nummer für den Mailversand; Abschnitt 6
  (Spalte, Tabelle, Funktionen, Edge Function), 7.2 (neue SK-Codes), Abschnitt
  8 verliert „Kein automatischer Versand“, §9 Punkt 5 nachziehen; N-08
  (Adressen gehen an den Mailanbieter des Postfachs).
- CLAUDE.md, Abschnitt Sicherheit: die Edge Function als zweite Ausnahme neben
  dem Send-E-Mail-Hook, mit ihren Regeln (nur `service_role`-Funktionen,
  entscheidet nichts, Secrets nie ausgeben).
- Runbook 1.1: `pg_net`/`pg_cron`, Vault-Einträge, Deploy der Funktion,
  Secrets, Testmail; Reihenfolge Migration → Funktion → Secrets → Merge.
- Hilfe und Verfahrensdokumentation.

## Nach der Bauprüfung entschieden (meine Entscheidungen)

- **dev:** bekommt alles wie prod (Erweiterungen, Funktion, Secrets, dasselbe
  Postfach), verschickt aber nur an Adressen auf einer Positivliste, die als
  Secret der Funktion in dev gesetzt ist; ohne Liste geht in dev nichts raus.
  „abholen“ bleibt gleich, die Funktion schließt eine Zeile mit nicht
  gelisteter Adresse mit dem Fehler „In dev nicht freigegeben“. In prod gibt es
  keine Liste. Das Skript für die Secrets kennt beide Projekte.
- **Veraltete Zeilen:** „abholen“ schließt ohne Versand
  - eine `abrechnung_wartet`-Zeile, deren Abrechnung inzwischen bestätigt ist
    („Inzwischen bestätigt“),
  - jede Zeile, die älter als 7 Tage ist („Veraltet, nicht mehr verschickt“).
  So kommt nach einer späten Einrichtung des Postfachs keine Flut alter
  Nachrichten.
- **Nach 5 Fehlversuchen:** In der Benutzerverwaltung steht für Admins ein
  Knopf „Erneut versuchen“, der die gescheiterten, nicht veralteten Zeilen
  wieder fällig macht (Admin-Funktion mit Guard).
- **Sichtbarkeit von Fehlern:** Gibt es gescheiterte Zeilen der letzten 7
  Tage, zeigt die Seite „Abrechnung“ Admins einen Hinweis „N Mails konnten
  nicht zugestellt werden.“ mit Verweis auf die Benutzerverwaltung; dort steht
  der Stand je Person. Verwalter sehen keinen Fehlerhinweis (sie können
  nichts daran ändern).
- **Testmail:** nur, wenn die Person Empfänger ist (Schalter an, aktiv,
  Verwalter oder Admin, Adresse). Anders als der Schalter auch an die eigene
  Zeile: Der Admin prüft so seine eigene Einrichtung, am Konto ändert sich
  nichts. Je Klick eine neue Zeile mit eigenem Bezug
  (Kennung des Klicks), damit die Eindeutigkeit greift und ein doppelter Klick
  keine zweite Mail macht; höchstens eine Testmail je Person und Minute.
- **Gemeinsamer Code:** Betragsformat, Zeitformat und die Aufbereitung von
  `bericht_daten` (alle drei `schema_version`) liegen als reine
  TypeScript-Module in `src/lib/` und werden von App und Funktion gemeinsam
  benutzt, statt sie in SQL nachzubauen. Die Datenbank liefert Rohwerte; die
  Regel „kein € ausserhalb von `src/lib/money.ts`“ bleibt so erfüllt. Ob die
  Supabase-CLI Importe ausserhalb von `supabase/functions/` mitbündelt, misst
  der Plan als ersten Schritt; geht es nicht, wird ein kleiner Kopierschritt
  mit Wächter gebaut, keine zweite Umsetzung von Hand.
- **Niemand zu benachrichtigen:** Ist niemand ausser der abrechnenden Person
  Empfänger, entsteht keine Zeile und kein Hinweis. Die Abrechnung steht
  ohnehin unter „Wartet auf Bestätigung“.

## Dem Bauenden überlassen

- Genaue Namen von Tabelle, Funktionen, Edge Function und Skript.
- SMTP- und PDF-Bibliothek in Deno (etwa `npm:nodemailer`, `npm:pdf-lib`),
  Schrift mit Umlauten und €.
- Abstand der Wiederholungen, Größe N beim Abholen.
- Wortlaute innerhalb der Regeln oben; Gestaltung von Schalter, Status und
  Testknopf in der Benutzerverwaltung im Rahmen der vorhandenen Bausteine.
- Wie die Versandfunktion getestet wird (Deno-Tests mit Attrappen für SMTP),
  neben den pgTAP-Proben für Empfängerwahl, Rechte und Idempotenz.
