# Etappe 11 — Auswertungen und Berichte (F-60 bis F-62, F-64, F-68, F-69)

Entwurf vom 12.09.2026. Verbindliche Anforderungsquelle bleibt
`spezifikation_scheunenkasse.md` in der Fassung 1.5; wo dieser Entwurf sie
ergänzt, wird sie in derselben Etappe nachgezogen — die betroffenen Stellen
stehen am Ende unter „Was die Spezifikation nachzieht".

## Warum diese Etappe so geschnitten ist

Abschnitt 4.7 bündelt zehn Anforderungen (F-60 bis F-69) unter einer
gemeinsamen Überschrift, aber sie zerfallen in vier fachlich unabhängige
Gruppen: Live-Auswertungen ohne eigene Tabelle (F-60 bis F-62, dazu F-68/F-69),
den Monatsabschluss (F-64, Tabelle existiert bereits), Inventurberichte (F-65,
Tabellen existieren bereits) und Export/Druck als Querschnittsthema über die
beiden zuletzt genannten (F-63, F-66, F-67). Diese Etappe nimmt die ersten
zwei Gruppen; die übrigen kommen zusammen mit den Inventurberichten in einer
späteren Etappe — dieselbe Gruppierung, die der Code bereits nahelegt:

- `supabase/migrations/20260903060000_inventur_monat.sql` legt `inventur`,
  `inventur_position` **und** `monatsabschluss` bereits vollständig mit
  Leseprivilegien an (03.09.2026) — ohne jedes Schreibprivileg. Kopfkommentar:
  „Buchungstabellen. Kein Schreibprivileg; geschrieben wird … durch
  security-definer-RPCs mit Verwalter-Guard." `monatsabschluss_lesen` und
  `inventur_lesen` stehen bereits auf `>= 'verwalter'`, exakt die Rolle, die
  Abschnitt 3 für „Auswertungen einsehen" verlangt.
- `docs/superpowers/plans/2026-09-03-etappe-4-stammdaten.md` und die
  zugehörige Design-Datei benennen die Inventur ausdrücklich als eigene,
  spätere Etappe („Warnung für Etappe 12 … Die Zählmaske ist ihre Vorlage,
  aber sie bucht nicht") — der Monatsabschluss dagegen trägt keine solche
  Verschiebung; er gehört zur ersten Gruppe.
- `supabase/migrations/20260903030000_bon.sql:479-488` vergibt an
  `authenticated` bewusst **kein** `select` auf `bon_position.einstandspreis_cent`
  und kommentiert das wörtlich vorausschauend: „Verwalter bekommen ihn später
  über eine security-definer-Funktion mit eigenem Guard, nie über ein
  nachträgliches grant auf diese Spalte." Diese Funktion ist Teil dieser
  Etappe (F-62).
- `src/pages/` kennt bislang weder `Auswertungen` noch `Monatsabschluss` noch
  `Berichte` — der gesamte Abschnitt 4.7 ist unangetastet.

Kein Export, kein Druck, keine Inventurberichte in dieser Etappe — sie
bekommen ihre gemeinsame Druckvorlage (F-67 verlangt eine für alle drei
Berichtsarten) erst, wenn die dritte Berichtsart existiert.

## Die Entscheidungen, die diesem Entwurf vorausgehen

Alle acht am 12.09.2026 mit dem Nutzer entschieden.

1. **Umfang dieser Etappe: F-60, F-61, F-62, F-64, F-68, F-69.** F-63
   (CSV-Export), F-65 (Inventurberichte), F-66 (CSV/PDF-Export) und F-67
   (Druckfunktion) verschieben sich gemeinsam in die Etappe mit den
   Inventurberichten — F-66/F-67 behandeln ohnehin Monatsabschluss **und**
   Inventurbericht in einem Satz, eine gemeinsame Druckvorlage für beide ist
   günstiger als zwei Anläufe.
2. **F-64 bleibt in dieser Etappe auf die Bildschirmansicht beschränkt.**
   Erzeugen, Speichern, Anzeigen — kein Export, kein Druck.
3. **F-68 und F-69 sind Teil dieser Etappe.** Beide sind vom Umfang her wie
   F-60 bis F-62: reine Lesefunktionen ohne neue Tabelle.
4. **Architektur: eine geteilte Berechnung, mehrere dünne öffentliche
   Hüllen.** `private.auswertung_artikel(p_von, p_bis)` trägt die eigentliche
   Rechnung; `public.auswertung_artikel` (Live-Seite) und
   `public.monatsabschluss_buchen` (F-64) rufen sie beide auf. Eine rohe
   Sicht mit Gruppierung im Client kam nicht infrage — sie würde die
   Rohertragsrechnung ein zweites Mal im Monatsabschluss nachbauen, und sie
   könnte `einstandspreis_cent` für `authenticated` gar nicht lesen (siehe
   oben, Entscheidung folgt zwingend aus der bestehenden Spaltenrechte-Lage,
   nicht nur aus Geschmack).
5. **Zeitraum der Live-Auswertungen: ein freier Von/Bis-Zeitpunkt**
   (`datetime-local`, kein Kalendertag-Zwang). Der einleitende Absatz vor
   F-60 warnt ausdrücklich, dass ein kalendarischer Tagesbericht für einen
   Abend über Mitternacht zwei unplausible Teile ergäbe; ein frei wählbarer
   Zeitpunktbereich vermeidet das, ohne an Kassenabschluss-Grenzen gebunden zu
   sein.
6. **Monatszuordnung eines Kassenabschlusses: nach `zeitraum_von`.** Ein
   Abschluss, dessen Zeitraum über Mitternacht des Monatsletzten hinausgeht,
   zählt zu dem Monat, in dem er begann — dem Sprachgebrauch „der Abschluss
   vom 30.9." folgend. Der bonbasierte Umsatz (`kassiert_am`) bleibt dagegen
   strikt kalendarisch. **Das kann für einen mitternachtsüberschreitenden
   Abend auseinanderlaufen**: Sein Umsatz verteilt sich auf zwei
   Kalendermonate, sein Kassenabschluss-Soll zählt vollständig zum
   Anfangsmonat. Das ist eine bewusste, spezifikationskonforme
   Nicht-Versöhnung — dieselbe Haltung wie bei F-19/F-53 („der Fehlbetrag der
   früheren Periode bleibt dort stehen"), keine zu behebende Ungenauigkeit.
   Der Monatsbericht benennt sie mit einem Satz, wenn sie eintritt.
7. **Sonderlisten-Gruppierung.** Ein Bon trägt in `preisliste_id` die Liste,
   mit der tatsächlich kassiert wurde — seit Etappe 10 kann das eine
   Sonderliste sein (`aktive_preisliste_sonderlisten.sql`). Umsatz während
   eines Sonderpreisfensters erscheint deshalb als eigene Zeile, getrennt von
   der zugehörigen Standardliste. Das ist keine neue Regel, sondern die
   wörtliche Fortsetzung von „je Preisliste" (F-60), nachdem es seit Etappe
   10 mehr als eine Preisliste gleichzeitig geben kann.
8. **Unbekannter Einstandspreis im Rohertrag (F-62).**
   `bon_position.einstandspreis_cent` ist nullbar (kein Wareneingang bislang
   gebucht). Eine solche Zeile zeigt „Einstandspreis unbekannt" statt einer
   0 (die einen vollen Gewinn vortäuschen würde, siehe die zwei Sperren in
   F-21) und bleibt aus der Rohertrags-**Summe** aussen vor; die Summe trägt
   dann ein Merkmal „unvollständig" statt eine falsche Zahl zu zeigen.

## Teil 1 — Die Migration

Eine Datei (Zeitstempel beim tatsächlichen Bau vergeben), etwa
`supabase/migrations/<ts>_auswertungen.sql`.

### `private.auswertung_artikel(p_von timestamptz, p_bis timestamptz)`

`stable`, `security definer`, `set search_path = ''`, **kein Rollen-Guard** —
sie ist in `private` und damit nie über PostgREST erreichbar; das `revoke all
… from public, anon, authenticated` steht trotzdem da, aus Konsistenz mit
`private.pruefe_inventur_vollstaendig` und weil ein künftiger `grant … to
public` in `private` sofort auffiele.

Liefert eine Zeile je `(artikel_id, preisliste_id)` im Zeitraum
`[p_von, p_bis)`, aus `bon_position` über `bon` (Filter `kassiert_am`), und
`artikel`/`preisliste` für Bezeichnung und Name:

```
returns table (
  artikel_id             uuid,
  artikel_bezeichnung    text,
  artikel_groesse        text,
  preisliste_id          uuid,
  preisliste_bezeichnung text,
  menge                  bigint,   -- sum(bon_position.menge); Storno traegt
                                    -- negative Menge, netzt sich also von
                                    -- selbst heraus, kein Sonderfall noetig
  umsatz_cent            bigint,   -- sum(menge * einzelpreis_cent)
  rohertrag_cent         bigint,   -- sum(menge * (einzelpreis_cent - einstandspreis_cent))
                                    -- NUR ueber Zeilen mit einstandspreis_cent
                                    -- is not null
  rohertrag_unvollstaendig boolean -- true, wenn mind. eine Zeile der Gruppe
                                    -- einstandspreis_cent is null hatte
)
```

`p_von`/`p_bis` sind `not null`-Voraussetzung der aufrufenden Hüllen (siehe
SK100 unten), nicht dieser Funktion — sie ist reiner Rechenkern.

### `public.auswertung_artikel(p_von timestamptz, p_bis timestamptz)`

`stable`, `security definer`, `set search_path = ''`. Guard: SK001 (kein oder
gesperrtes Profil), SK002 (Rolle reicht nicht — `< 'verwalter'`), SK100
(`p_von is null or p_bis is null or p_von >= p_bis`). Ruft `private.auswertung_artikel`
und gibt die Zeilen unverändert weiter. Trägt F-60 (die Zeilen, ggf. nach
`preisliste_bezeichnung` weiter verdichtet), F-61 (dieselben Zeilen nach
`menge` sortiert) und F-62 (dieselben Zeilen nach `rohertrag_cent`, plus
`rohertrag_unvollstaendig`) — eine Abfrage, drei Ansichten im Frontend.

### `public.auswertung_gegenzeichnung(p_von timestamptz, p_bis timestamptz)`

`stable`, `security definer`, `set search_path = ''`. Guard: SK001, SK002,
SK100. Zählt `kassenabschluss`-Zeilen mit `zeitraum_von` im Bereich (dieselbe
Zuordnungsregel wie Entscheidung 6), getrennt nach `gegenzeichner_id is not
null`:

```
returns table (anzahl_gesamt bigint, anzahl_gegengezeichnet bigint)
```

Kein `division` in SQL — der Anteil entsteht im Frontend, und nur, wenn
`anzahl_gesamt > 0`; sonst zeigt die Seite „Keine Kassenabschlüsse im
gewählten Zeitraum." (F-68).

### `public.auswertung_verspaetete_bons(p_von timestamptz, p_bis timestamptz)`

`stable`, `security definer`, `set search_path = ''`. Guard: SK001, SK002,
SK100. Filter `empfangen_am - kassiert_am > interval '30 minutes'` und
`kassiert_am` im Bereich. Holt den Anzeigenamen selbst — wie
`bargeld_periode`/`abschluss_beteiligte` — weil eine eingebettete Abfrage auf
`nutzer_profil` für eine fremde Person unter RLS still `null` liefert:

```
returns table (
  bon_id       uuid,
  nummer       integer,
  jahr         integer,
  kassiert_am  timestamptz,
  empfangen_am timestamptz,
  verzug       interval,
  nutzer_id    uuid,
  anzeigename  text
)
```

### `public.monatsabschluss_buchen(p_monatsabschluss_id uuid, p_monat text, p_begruendung text default null)`

`volatile`, `security definer`, `set search_path = ''`, `returns jsonb`. Guard:
SK001, SK002. Ablauf:

1. **SK101**, wenn `p_monat` nicht auf `^[0-9]{4}-(0[1-9]|1[0-2])$` passt —
   derselbe Ausdruck wie die bestehende `monatsabschluss_monat_form`-Bedingung,
   hier vorgezogen für einen deutschen Satz statt eines rohen `23514`.
2. `v_von`/`v_bis` aus `p_monat` mit `at time zone 'Europe/Berlin'` (Monatsanfang,
   Monatsanfang + 1 Monat).
3. `pg_advisory_xact_lock(hashtext('monatsabschluss:' || p_monat))` — serialisiert
   zwei gleichzeitige Aufrufe für denselben Monat, damit nicht beide
   `max(version) + 1 = 1` errechnen und der Unique-Index (`monat`, `version`)
   die zweite mit einem rohen `23505` abweist.
4. `v_naechste_version := coalesce(max(version), 0) + 1 from public.monatsabschluss
   where monat = p_monat`.
5. **SK102**, wenn `v_naechste_version > 1` und `p_begruendung` fehlt, kürzer als
   zehn oder länger als tausend Zeichen ist (derselbe Grenzwert wie F-53/SK053) —
   vorgezogen, aus demselben Grund wie SK101.
6. Liest `private.auswertung_artikel(v_von, v_bis)` für Umsatz, Rangliste und
   Rohertrag je Artikel.
7. Liest Wareneingänge des Monats (`lieferdatum` im Bereich — `date`, keine
   Zeitzonenfrage) mit Lieferant, Positionssummen.
8. Liest **`v_kassenabschluss_stand`**, nicht die rohe `kassenabschluss`-Tabelle,
   gefiltert auf `zeitraum_von` im Bereich (Entscheidung 6) — genau das, was
   F-54 dem Monatsabschluss vorbehält und was der Sichten-Kommentar von
   `v_kassenabschluss_stand` verspricht. Jede Zeile trägt ihr `korrigiert`-Flag
   in den Bericht.
9. Summiert `uebergabe_korrigiert_cent` über dieselben Zeilen für „Summe der
   Tresorübergaben".
10. Berechnet die Bestandsveränderung des Monats je Artikel aus
    `bestand_bewegung.erstellt_am` (Buchungszeitpunkt — konsistent mit den
    übrigen Monatszahlen, nicht der fachliche Zeitpunkt jedes Belegtyps).
11. Baut `bericht_daten` **selbsttragend** — mit eingebetteten Namen (Artikel,
    Preisliste, Lieferant), nicht nur IDs, weil F-67 verlangt, dass die
    spätere Druckansicht ausschliesslich aus dem gespeicherten Bericht
    rendert und ein Artikel inzwischen umbenannt oder deaktiviert sein kann.
    Ein `schema_version`-Feld erlaubt einer späteren Etappe, das Format
    weiterzuentwickeln, ohne alte Berichte unlesbar zu machen:

    ```json
    {
      "schema_version": 1,
      "monat": "2026-09",
      "zeitraum_von": "2026-09-01T00:00:00+02:00",
      "zeitraum_bis": "2026-10-01T00:00:00+02:00",
      "umsatz_artikel": [
        {"artikel_id": "…", "artikel_bezeichnung": "…", "preisliste_id": "…",
         "preisliste_bezeichnung": "…", "menge": 0, "umsatz_cent": 0,
         "rohertrag_cent": 0, "rohertrag_unvollstaendig": false}
      ],
      "wareneingaenge": [
        {"wareneingang_id": "…", "lieferant_bezeichnung": "…",
         "lieferdatum": "2026-09-12", "summe_cent": 0}
      ],
      "kassenabschluesse": [
        {"kassenabschluss_id": "…", "zeitraum_von": "…", "zeitraum_bis": "…",
         "soll_cent": 0, "ist_cent": 0, "differenz_cent": 0,
         "uebergabe_cent": 0, "korrigiert": false, "gegengezeichnet": false}
      ],
      "uebergabe_summe_cent": 0,
      "bestandsveraenderung": [
        {"artikel_id": "…", "artikel_bezeichnung": "…", "menge_veraendert": 0}
      ]
    }
    ```
12. Fängt eine verbleibende Unique-Verletzung ab (Wettlaufrest ausserhalb der
    Transaktion, etwa ein manueller Eingriff) und meldet **SK103** statt eines
    rohen `23505` — derselbe Grundgedanke wie SK017/SK047/SK055.
13. Schreibt die Zeile (`id = p_monatsabschluss_id`, vom Client vergeben —
    die Tabelle hat kein `default` auf `id`) und gibt `bericht_daten` zurück.

### Fehlercodes dieser Migration

Neue Zehnergruppe **SK10x — Auswertungen und Berichte** (Abschnitt 7.2,
Legende ergänzt):

| Code | Bedeutung |
| --- | --- |
| SK100 | Der Zeitraum ist ungültig: `von` fehlt, `bis` fehlt, oder `von` liegt nicht vor `bis` |
| SK101 | Der Monat ist ungültig: falsches Format oder kein gültiger Kalendermonat |
| SK102 | Die Begründung der Neuerzeugung fehlt, ist zu kurz oder zu lang (F-64, analog SK053) |
| SK103 | Diese Fassung wurde inzwischen von einem anderen Vorgang angelegt — bitte wiederholen |

Guard-Fälle laufen über die vorhandenen SK001/SK002, keine neuen Codes dafür.

### Privilegien

Wie bei jeder Funktion einzeln: `revoke all … from public, anon` auf jede der
vier `public.`-Funktionen, dann `grant execute … to authenticated` gezielt.
`private.auswertung_artikel` bekommt `revoke all … from public, anon,
authenticated` und **kein** `grant` — sie wird ausschliesslich von den vier
`security definer`-Funktionen ihres eigenen Schemas aufgerufen.

## Teil 2 — Die Datenschicht

### `src/lib/datetime.ts` — kleine Bereinigung vorweg

`alsBerlinerZeitpunkt` steckt bislang privat in `src/data/preisliste.ts`,
wird aber laut Handoff für jedes künftige `datetime-local`-Feld gebraucht —
und genau das ist hier wieder der Fall (freier Von/Bis-Zeitpunkt). Die
Funktion wandert unverändert nach `src/lib/datetime.ts` (neben
`heuteBerlin`/`geraetezeitJetzt`) und wird dort exportiert;
`src/data/preisliste.ts` importiert sie von dort. Keine Verhaltensänderung.
`monatBerlin()` steht in derselben Datei bereits fertig — ihr Kommentar nennt
wörtlich „genau das Format, das die Auswertungs-RPCs erwarten".

### `src/auswertung/typen.ts`

Domäntypen: `AuswertungArtikelZeile`, `Gegenzeichnungsanteil`,
`VerspaeteterBon`, `MonatsberichtDaten` (Spiegelbild des jsonb-Schemas oben).

### `src/data/auswertung.ts`

- `ladeAuswertungArtikel(client, von, bis)` — ruft `auswertung_artikel`,
  wandelt Von/Bis mit `alsBerlinerZeitpunkt` (aus `src/lib/datetime.ts`).
- `ladeGegenzeichnungsanteil(client, von, bis)`.
- `ladeVerspaeteteBons(client, von, bis)`.
- `ladeMonatsabschluesse(client, monat?)` — Liste aus der Tabelle
  `monatsabschluss` (nur `select`, RLS regelt Sichtbarkeit bereits).
- `erzeugeMonatsabschluss(client, { monat, begruendung? })` — ruft
  `monatsabschluss_buchen`, erzeugt `p_monatsabschluss_id` client-seitig
  (`crypto.randomUUID()`/`neueKennung()`, wegen des unsicheren Kontexts am
  Telefon).

Bezieht seine Domäntypen aus `src/auswertung/typen.ts` nur per `import type` —
dieselbe Regel wie bei `src/preisliste/`.

## Teil 3 — Die Oberfläche

Eine Seite statt drei für F-60/61/62: eine sortierbare Tabelle (Artikel,
Preisliste, Menge, Umsatz, Rohertrag). Sortierung nach Menge **ist** die
Rangliste (F-61); die Rohertrag-Spalte **ist** F-62 (Zeilen mit unbekanntem
Einstandspreis zeigen „Einstandspreis unbekannt", die Summenzeile trägt einen
Hinweis bei `rohertrag_unvollstaendig`). Ein Von/Bis-Feld oben steuert die
ganze Seite; F-68 und F-69 erscheinen als zwei weitere Kacheln auf derselben
Seite, mit demselben Zeitraum.

- `src/pages/verwaltung/Auswertungen.tsx` — Route `/verwaltung/auswertungen`,
  hinter `RequireRolle mindestens="verwalter"`.
- `src/pages/verwaltung/Monatsabschluss.tsx` — Liste (`monat` + `version`),
  „Neu erzeugen"-Formular mit Monatsauswahl vorbelegt via `monatBerlin()`; das
  Begründungsfeld erscheint erst, wenn für den gewählten Monat bereits eine
  Fassung existiert.
- `src/pages/verwaltung/MonatsabschlussDetail.tsx` — Route
  `/verwaltung/monatsabschluss/:id`, rendert ausschliesslich `bericht_daten`.
- `src/components/Shell.tsx` — zwei neue Einträge in der
  Navigationsliste (Zeile 73f.): „Auswertungen", „Monatsabschluss".

**Fehler und Leerzustände.** Jede RPC-Fehlermeldung läuft durch `zuAppError`
(wie in `EinkaufNeu.tsx`) und zeigt `.message` unverändert — SK100 bis SK103
kommen als deutsche Sätze an. Leerzustände als Satz: „Keine Verkäufe im
gewählten Zeitraum.", „Keine Kassenabschlüsse im gewählten Zeitraum." (F-68
zeigt dann keinen Bruch und keine 0 %), „Keine verspäteten Bons im gewählten
Zeitraum." Ein leeres oder verkehrtes Von/Bis wird im Formular selbst
zurückgewiesen, bevor die RPC — mit SK100 als letzter Instanz — überhaupt
gerufen wird.

## Tests

- **pgTAP** `supabase/tests/230_auswertung_artikel.sql`: Netto-Menge über
  Storno hinweg (Verkauf + Storno = 0), Umsatz- und Rohertragssumme,
  Ausklammern und Kennzeichnen bei `einstandspreis_cent is null`, getrennte
  Zeilen für Sonderliste vs. zugehörige Standardliste, SK100 bei
  `von >= bis` und bei fehlendem Von/Bis, SK001/SK002 für `anon`/`benutzer`
  auf allen vier `public.`-Funktionen. Feste literale Zeitstempel, keine
  `now()`-relative Fensterberechnung — dieselbe Lehre wie bei der
  pgTAP-Determinismus-Arbeit früherer Etappen.
- **pgTAP** `supabase/tests/231_auswertung_gegenzeichnung_verspaetung.sql`:
  F-68-Zählung inklusive und exklusive Gegenzeichnung, leerer Zeitraum liefert
  `anzahl_gesamt = 0` statt eines Fehlers; F-69 filtert korrekt bei genau 30
  und bei 31 Minuten Differenz, liefert den fremden Anzeigenamen.
- **pgTAP** `supabase/tests/232_rpc_monatsabschluss_buchen.sql`: Fassung 1
  ohne Begründung, Fassung 2 verlangt sie (SK102 bei Fehlen/zu kurz/zu lang),
  SK101 bei ungültigem Monatsformat, ein Kassenabschluss mit `zeitraum_von`
  im Vormonat und `abgeschlossen_am` im Berichtsmonat zählt **nicht** mit
  (Entscheidung 6), Lesen über `v_kassenabschluss_stand` spiegelt eine
  Korrektur korrekt in den Bericht, zwei aufeinanderfolgende Aufrufe ohne
  Advisory-Lock-Umgehung erzeugen Version 1 dann 2 ohne Kollision.
- **Vitest**: `src/lib/datetime.test.ts` (verschobene `alsBerlinerZeitpunkt`),
  `src/data/preisliste.test.ts` (Import statt lokaler Funktion, unverändertes
  Verhalten), `src/data/auswertung.test.ts` neu (Mapping, Fehlerübersetzung
  durch `zuAppError`), `Auswertungen.dom.test.tsx` und
  `Monatsabschluss.dom.test.tsx` neu (Leerzustandssätze, Sortierung,
  „unbekannt"-Marker, Monatsvorbelegung, bedingtes Begründungsfeld,
  ausgeblendete Navigationspunkte für `benutzer`).

## Was die Spezifikation nachzieht

1. **Neue Änderungszeile 1.6** im Kopf, mit den Entscheidungen 6 bis 8 als
   Kurzfassung.
2. **Neuer Satz nach F-60** (oder als Randnotiz zum einleitenden Absatz vor
   F-60): Monatszuordnung eines Kassenabschlusses nach `zeitraum_von`
   (Entscheidung 6) — bisher nirgends festgehalten, keine Lesart der
   bestehenden Sätze. Ein Satz zur Sonderlisten-Gruppierung (Entscheidung 7)
   ist dagegen **keine** Ergänzung, sondern die wörtliche Fortsetzung von
   „je Preisliste" — kein Textzusatz nötig.
3. **Abschnitt 6**: die vier neuen `public.`-Funktionen (und die interne
   `private.auswertung_artikel`) in die bestehende Aufzählung der
   Datenbankfunktionen je Etappe aufnehmen.
4. **Abschnitt 7.2**: die SK10x-Tabelle und die Legende-Zeile
   („SK10x Auswertungen und Berichte").
5. **Abschnitt 8/9**: keine Änderung — F-63/F-65/F-66/F-67 waren nie ein
   offener Punkt, nur noch nicht gebaut; das bleibt nach dieser Etappe
   weiterhin so, nur um F-65 (Inventur) ergänzt als die verbliebene Gruppe.

## Was nicht gebaut wird

- F-63 (CSV-Export der Live-Auswertungen).
- F-65 (Inventurberichte — Zählliste, Inventurbericht).
- F-66/F-67 (CSV/PDF-Export, Druckansicht) — für alle drei Berichtsarten
  gemeinsam, erst mit F-65.
- Kein Realtime auf den Auswertungsseiten — sie laden beim Öffnen bzw. bei
  Änderung des Zeitraums, wie die Inventur- und Monatsabschluss-Tabellen es
  für ihre eigenen Leseansichten bereits so halten.
- Keine Änderung an bestehenden Kassenabschluss- oder Einkaufsseiten ausser
  den zwei neuen Navigationspunkten in `Shell.tsx`.
- Nichts aus der Etappe mit den Inventurberichten oder später.
