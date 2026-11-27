# Pflichtbestätigung von Abrechnungen: Entwurf

Stand: 27.11.2026. Grundlage: Nutzerwunsch „Zweite Person als Pflicht“
(WhatsApp 19.11.2026), Vorschlag des Projektinhabers vom 27.11.2026.

## Absicht

Eine Abrechnung gilt erst, wenn ein anderer Verwalter oder Admin sie mit eigenem
Konto bestätigt hat (Projektinhaber). Abrechnen bleibt sofort und allein
möglich, damit der Abend nicht hängen bleibt. „Gilt noch nicht“ heißt
(Projektinhaber, Variante B): Die Abrechnung ist überall als wartend markiert,
und die **Monatsabrechnung eines Monats lässt sich erst erstellen, wenn alle
seine Abrechnungen bestätigt sind.** Erster Baustein; Mailversand und
Benachrichtigung folgen in einem eigenen Vorhaben.

## Ziele

- Status je Abrechnung: „Wartet auf Bestätigung“ oder „Bestätigt von X am …“.
- Verwalter und Admin sehen, was wartet, und bestätigen mit „Abrechnung
  bestätigen“ (den Knopf gibt es schon).
- `monatsabschluss_buchen` lehnt einen Monat ab, in dem noch eine
  pflichtige Abrechnung unbestätigt ist, mit einem deutschen Satz, der die
  Zahl nennt. Die Seite „Monatsabrechnung“ zeigt den Grund vorher an.

## Nicht-Ziele

- Keine Mails, keine Benachrichtigung (eigenes Vorhaben).
- Unbestätigte Abrechnungen zählen weiter in allen Summen (Variante C
  verworfen: Jede Abrechnung übergibt ihr Wechselgeld an die nächste).
- Keine Änderung am Abrechnen selbst, an Soll, Tresor oder Korrektur.

## Anti-Ziele

- Der Tresen wird aufgehalten, weil eine Bestätigung fehlt.
- Eine Person bestätigt ihre eigene Abrechnung.
- Die Pflicht stützt sich auf die Oberfläche statt auf die Datenbank.

## Ansätze

1. **Eigene Felder für die Bestätigung** (gewählt, meine Entscheidung,
   Projektinhaber: „leg los“). `kassenabschluss` bekommt `bestaetigt_von`
   (uuid, Verweis auf `nutzer_profil`) und `bestaetigt_am` (timestamptz).
   „Zweite Person hat mitgezählt (freiwillig)“ schreibt weiter
   `gegenzeichner_id` und bleibt eine Information.
2. Das alte Feld `gegenzeichner_id` umdeuten und „Mitgezählt“ streichen.
   Verworfen: ginge eine freiwillige Information verloren, und heute blockiert
   ein gesetztes „Mitgezählt“ die spätere Bestätigung (Update nur bei
   `gegenzeichner_id is null`).

## Regeln (meine Entscheidungen, sofern nicht anders vermerkt)

- **Wer bestätigt:** nur `verwalter` oder `admin`, aktiv, und nicht der
  `nutzer_id` der Abrechnung (wie heute SK084). Wer „mitgezählt“ hat, darf
  bestätigen, wenn er Verwalter oder Admin ist.
- **Funktion:** `kassenabschluss_gegenzeichnen` (heutiger Knopf „Abrechnung
  bestätigen“) schreibt künftig `bestaetigt_von`/`bestaetigt_am` statt
  `gegenzeichner_id`; idempotent wie heute („war bereits bestätigt“). Signatur
  unverändert, sonst bleibt in dev eine Überladung als Waise.
- **Bestand übernehmen:** Bisherige nachträgliche Bestätigungen
  (`gegengezeichnet_am <> abgeschlossen_am`) werden in der Migration nach
  `bestaetigt_*` kopiert; sie stammen von Verwalter oder Admin mit eigenem
  Konto. Das Mitzählen beim Buchen (`gegengezeichnet_am = abgeschlossen_am`)
  bleibt nur Information.
- **Stichtag:** Pflichtig sind Abrechnungen, die nach dem Einspielen der
  Migration gebucht werden (Spalte oder Konstante mit Zeitpunkt der
  Migration). Ältere gelten als „vor der Pflicht“ und blockieren nichts.
- **Monatsabrechnung:** `monatsabschluss_buchen` prüft vor dem Buchen:
  pflichtige Abrechnungen des Monats mit `bestaetigt_von is null` → neuer
  Fehlercode mit Satz „Im Monat … warten noch N Abrechnungen auf Bestätigung.
  Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, „Frühere
  Abrechnungen“.“ (Wortlaut dem Bauenden überlassen, Regeln unten).
- **Korrektur:** Eine Admin-Korrektur ändert an der Bestätigung nichts.
- **Anzeige:**
  - Detail einer Abrechnung: „Wartet auf Bestätigung“ oder „Bestätigt von X
    am …“; „Mitgezählt von X“ bleibt daneben.
  - Liste „Frühere Abrechnungen“: Marke „Wartet auf Bestätigung“ an jeder
    wartenden Zeile; für Verwalter/Admin oben ein Hinweis „N Abrechnungen
    warten auf Bestätigung“.
  - Seite „Monatsabrechnung“: Grund neben dem Knopf (siehe unten).
  - Benutzer sehen den Status ihrer eigenen Abrechnungen (siehe unten).

## Rahmenbedingungen

- CLAUDE.md: Guard in der Datenbank, `security definer` mit
  `set search_path = ''`, `revoke … from public, anon`, gezieltes `grant`;
  `raise exception` als deutscher Satz mit SK-Code; keine Schreibrechte für
  `authenticated` auf Buchungstabellen; Views `security_invoker`.
- Die Spalten kommen per Migration; nur `kassenabschluss_gegenzeichnen` und
  `monatsabschluss_buchen` schreiben bzw. prüfen. pgTAP-Proben für: Rolle,
  eigene Abrechnung, Idempotenz, Übernahme des Bestands, Stichtag, Sperre der
  Monatsabrechnung.
- Migration nur nach dev, prod erst auf ausdrückliches Wort und vor dem Merge
  (Runbook). Spezifikation 3.22 (F-52, F-64 nachziehen), Hilfe, Glossar.
- Bildschirmtexte unpersönlich, ohne Gedankenstriche, typografische
  Anführungszeichen; Wächter `text:woerter`, `text:umlaute`.

## Nach der Bauprüfung entschieden (meine Entscheidungen)

- **„Mit zweiter Person“ in Berichten:** Wo heute `gegenzeichner_id` als
  „gegengezeichnet“ zählt (Anteil F-68 in `auswertung_gegenzeichnung`, das
  Merkmal je Abrechnung im Monatsbericht, die Marke in der Liste,
  `merkmaleText` in `src/lib/artikelname.ts`), zählt künftig
  `gegenzeichner_id is not null or bestaetigt_von is not null`. So fällt eine
  neue Bestätigung nirgends still heraus. Kein neues Feld im gespeicherten
  Bericht, `schema_version` bleibt; die Bedeutung „mit zweiter Person“ ändert
  sich nicht.
- **Erreichbarkeit wartender Abrechnungen:** Die Liste „Frühere Abrechnungen“
  lädt nur die neuesten 20. Deshalb bekommt die Seite „Abrechnung“ für
  Verwalter und Admin einen eigenen Abschnitt „Wartet auf Bestätigung“ mit
  **allen** wartenden pflichtigen Abrechnungen (eigener Lesezugriff, ohne
  Grenze 20); jede Zeile öffnet die vorhandene Detailansicht mit „Abrechnung
  bestätigen“. Fehlersatz der Monatsabrechnung und Hinweis verweisen auf
  diesen Abschnitt.
- **Vor dem Stichtag:** Unbestätigte Abrechnungen vor dem Stichtag zeigen
  keinen Status und zählen in keinem Hinweis. Es gibt nur zwei sichtbare
  Zustände für pflichtige Abrechnungen.
- **Änderungssperre:** `private.verweigere_aenderung` lässt heute nur das
  Setzen der `gegenzeichner`-Spalten durch. Sie bekommt eine dritte Ausnahme
  für `bestaetigt_von`/`bestaetigt_am` (einmalig von null auf gesetzt, beide
  zusammen); dazu Check-Constraints „beide oder keins“ und
  „`bestaetigt_von` ≠ `nutzer_id`“. Die Übernahme alter Bestätigungen in der
  Migration läuft daran vorbei wie im Haus üblich (Trigger in der Migration
  kurz aus oder Ausnahme deckt sie).
- **Wochenübersicht:** keine Marke (gestrichen, um den Umfang klein zu halten;
  die RPC liefert heute keine Bestätigungsdaten).
- **Seite „Monatsabrechnung“:** Für den gewählten Monat ein neuer
  Lesezugriff „wie viele warten“; steht eine Zahl über null, steht der Grund
  als Satz neben „Erzeugen“ bzw. „Neu erzeugen“, nach Hausregel als Wache und
  nicht als stummes `disabled`. Die Datenbank lehnt ohnehin ab.
- **Benutzer:** sehen bei ihren Abrechnungen „Wartet auf Bestätigung“ bzw.
  „Bestätigt“, ohne Namen (`abschluss_beteiligte` bleibt ab Verwalter; keine
  Rechteänderung).

## Dem Bauenden überlassen

- Genaue Wortlaute der neuen Sätze innerhalb der Regeln oben.
- Wie die Sichten (`v_kassenabschluss_stand` u. a.) den Status liefern.
- Gestaltung der Marke und des Hinweises im Rahmen der vorhandenen Bausteine
  (`Hinweis`, Status-Marken der Abrechnungsliste).
