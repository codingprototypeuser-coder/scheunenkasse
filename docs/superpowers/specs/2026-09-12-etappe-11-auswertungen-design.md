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

Die ersten acht am 12.09.2026 mit dem Nutzer entschieden, die übrigen elf in
der adversariellen Durchsicht dieses Entwurfs gefunden (vier
Reviewer-Dimensionen — Fachlogik, Sicherheit, Architektur, Vollständigkeit —,
jeder Fund einzeln gegengeprüft) und keine davon im ersten Durchgang.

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
   Rechnung; `public.auswertung_artikel_je_preisliste`,
   `public.auswertung_artikel_je_artikel` (beide Live-Seite) und
   `public.monatsabschluss_buchen` (F-64) rufen sie alle auf. Eine rohe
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
9. **`monatsabschluss_buchen` wird über die Client-Kennung idempotent**, wie
   jede andere schreibende RPC (`wareneingang_buchen`, `kassieren`). Der
   erste Entwurf fing nur den *Ausnahme*-Ast des Idempotenzmusters ab
   (SK103 bei einer verbleibenden Kollision), nicht den *Hauptzweig*: einen
   schnellen Nachschlag `where id = p_monatsabschluss_id` vor jeder
   Berechnung, der bei einer Wiederholung sofort den bereits gespeicherten
   Bericht mit `bereits_gebucht: true` zurückgibt. Ohne diesen Anker führt
   eine Wiederholung nach einem Verbindungsabbruch (N-04/N-05) über eine
   andere Version zu einer fälschlich verlangten Begründung (SK102) oder in
   eine SK103-Sackgasse, aus der nur eine neue — und damit ungewollt eine
   zweite — Kennung herausführt. Die Client-Seite (`erzeugeMonatsabschluss`)
   hält die Kennung deshalb als Zustand über Wiederholungen hinweg, genau
   wie `EinkaufNeu.tsx` es mit `vorgangId`/`neueKennung()` vormacht; eine
   neue Kennung entsteht nur bei einem bewusst neuen Erzeugungsversuch.
10. **Ein `hinweise`-Feld macht Monatsgrenzen-Nicht-Versöhnungen tatsächlich
    sichtbar, statt sie nur zu versprechen.** Drei strukturell gleiche Fälle,
    in denen zwei Sektionen desselben Monatsberichts aus gutem Grund
    unterschiedliche Zeitstempel verwenden und deshalb auseinanderlaufen
    können: (a) ein mitternachtsüberschreitender Kassenabschluss
    (Entscheidung 6), (b) ein Wareneingang, dessen `lieferdatum` in einem
    anderen Monat liegt als seine Erfassung (F-21 erlaubt das bis zu einem
    Jahr rückwirkend), und (c) ein Storno, dessen Zeitpunkt in einem anderen
    Monat liegt als das Original (SK030 erlaubt bis zu sieben Tage).
    `bericht_daten` bekommt dafür ein Feld `hinweise: text[]`;
    `monatsabschluss_buchen` erkennt alle drei Fälle serverseitig und trägt
    für jeden eingetretenen Fall einen fertigen deutschen Satz ein. Bleibt
    die Liste leer, zeigt die Detailseite nichts. Das korrigiert zugleich
    eine falsche Begründung im ersten Entwurf: Die Bestandsveränderung
    filtert nach `erstellt_am` **nicht**, weil das „konsistent mit den
    übrigen Monatszahlen" wäre (jede andere Sektion filtert nach einem
    fachlichen Zeitpunkt — `kassiert_am`, `lieferdatum`, `zeitraum_von` —,
    das ist keine Konsistenz, sondern die einzige Ausnahme), sondern weil
    `bestand_bewegung` für Korrektur und Schwund gar keinen anderen
    Zeitstempel besitzt; der `hinweise`-Mechanismus macht die dadurch
    entstehende Abweichung für Wareneingang und Storno sichtbar statt sie zu
    verschweigen.
11. **F-61 und F-62 rechnen auf Artikel-Ebene, F-60 zusätzlich auf
    Preislisten-Ebene — beide aus denselben Zeilen, ohne zweiten
    Rechenweg.** `private.auswertung_artikel` liefert weiterhin eine Zeile
    je `(artikel_id, preisliste_id)` (nötig für F-60). F-61/F-62 verlangen
    dagegen wörtlich „je Artikel", ohne Preislisten-Aufspaltung —
    `public.auswertung_artikel_je_artikel` liefert deshalb neben
    `public.auswertung_artikel_je_preisliste` eine zweite, artikelweise
    verdichtete Ergebnismenge (`menge`/`umsatz_cent`/
    `rohertrag_cent` über alle Preislisten des Artikels summiert,
    `rohertrag_unvollstaendig` als OR über seine Zeilen) — eine reine Summe
    bereits korrekter Zahlen, kein zweiter Rechenweg. Der Bericht bekommt
    ausserdem echte Gesamtsummen (`umsatz_gesamt_cent`,
    `rohertrag_gesamt_cent`, `rohertrag_gesamt_unvollstaendig`), weil F-64
    wörtlich „Umsatz gesamt und je Artikel" verlangt.
12. **`bericht_daten.kassenabschluesse[]` speichert eindeutig den
    korrigierten Stand.** Die vier Felder `soll_cent`/`ist_cent`/
    `differenz_cent`/`uebergabe_cent` je Zeile werden aus den
    `…_korrigiert_cent`-Spalten von `v_kassenabschluss_stand` befüllt, nicht
    aus den rohen Spalten — das ist es, was F-54 mit „die Auswertung über
    den korrigierten Stand bleibt dem Monatsabschluss vorbehalten" meint.
    Das `korrigiert`-Flag bleibt zusätzlich je Zeile erhalten.
13. **SK102 prüft und speichert denselben getrimmten Text**, wie
    `kassenabschluss_korrigieren` es für SK053 vormacht
    (`v_begruendung := btrim(coalesce(p_begruendung, ''))`, geprüft **und**
    gespeichert wird ausschliesslich `v_begruendung`) — die zugrundeliegende
    Tabellenbedingung prüft die Untergrenze am getrimmten, die Obergrenze am
    rohen Text; eine Vorprüfung ohne Trimmen liesse eine Begründung aus
    überwiegend Leerzeichen durch und scheiterte dann am rohen `23514` der
    Tabelle statt an SK102.
14. **Sonderlisten-Zeilen bekommen einen erklärenden Satz zum
    Standardpreis-Rückfall (F-42).** Eine Sonderliste muss nicht alle
    Artikel führen; ein nicht geführter Artikel wird zum Standardpreis
    verkauft, erscheint in der Auswertung aber unter der Sonderliste, weil
    `bon.preisliste_id` bonweit gilt. Eine Zeile „Sommerfest" kann also
    Positionen enthalten, die preislich nicht von einem gewöhnlichen
    Standardverkauf zu unterscheiden sind.
15. **Abschnitt 3 bekommt die Zeile „Monatsabschluss erzeugen"**
    (Verwalter/Einkäufer: ja, Admin: ja, Benutzer: nein) — der erste Entwurf
    leitete die Rollen-Schwelle nur aus „Auswertungen einsehen" ab, ohne
    dass die Spezifikation das Schreiben selbst benennt.
16. **`p_monat is null` fällt explizit unter SK101**, nicht nur ein falsches
    Format — `if p_monat is null or p_monat !~ '...'`, sonst wertet die
    reine Regex-Prüfung bei NULL zu NULL aus und feuert in plpgsql nicht
    (dieselbe Falle, die `wareneingang_buchen` bereits für einen anderen
    Parameter dokumentiert). Ein neuer Code **SK104** sperrt zusätzlich
    einen laufenden oder zukünftigen Monat: Ohne diese Sperre verbrauchte
    ein versehentlicher Testlauf mitten im Monat die begründungsfreie
    Fassung 1, und der echte Abschluss am Monatsende würde zur
    begründungspflichtigen Fassung 2.
17. **`uebergabe_summe_cent` ist nie `NULL`** —
    `coalesce(sum(uebergabe_korrigiert_cent), 0)`, damit ein Monat ohne
    einen einzigen zugeordneten Kassenabschluss eine 0 statt eines
    `NULL`-Werts speichert.
18. **Der Zuwachs von zehn auf zwölf Navigationspunkte in `Shell.tsx` wird
    bewusst benannt**, wie bei jeder vorigen Erweiterung — mit demselben
    Hinweis, dass die Leiste am Telefon weiter seitlich schiebt und das
    hingenommen wird.
19. **F-19 minimal aufgenommen, der Rest bewusst verschoben.** F-19
    verspricht, dass „die Auswertung" nachträglichen Umsatz neben den
    betroffenen Abschluss stellt. `public.auswertung_verspaetete_bons`
    (F-69) bekommt dafür zusätzlich die Spalte `nachtraeglich` (der
    bestehende `bon`-Wert, unverändert durchgereicht) — ein nachträglich
    gebuchter Bon ist damit in der Live-Auswertung sichtbar und von einem
    bloss verspätet übertragenen unterscheidbar. Eine echte
    Gegenüberstellung „dieser nachträgliche Umsatz gehört zu jenem bereits
    geschlossenen Abschluss" bräuchte eine eigene Funktion, die einen
    nachträglichen Bon dem *ursprünglichen* Zeitraum zuordnet statt dem
    aktuell gewählten, und wird bewusst auf die Etappe mit Export/Druck
    verschoben (siehe „Was nicht gebaut wird").

## Teil 1 — Die Migration

Eine Migrationsdatei je Aufgabe (Zeitstempel jeweils beim tatsächlichen Bau
vergeben), etwa `supabase/migrations/<ts>_auswertung_artikel.sql` für
Aufgabe 1.

`public.monatsabschluss_buchen` trägt am Ende **drei** Dateien, nicht eine: Ein
nach dev gepushter Zeitstempel ist eingefroren, jede Korrektur am Rumpf ist
deshalb eine neue Datei mit einem vollständigen `create or replace function`.
Fassung 1 (`…223005_rpc_monatsabschluss_buchen.sql`) ist der Bau, Fassung 2
(`…225521_…_wettlauf.sql`) schliesst den Fassung-1-Wettlauf und teilt die
Berechnung, Fassung 3 (`…_hinweise.sql`) zieht die Hinweissätze und die
SK102-Obergrenze nach (Schritt 8 und 14 unten). Alle drei sind hier
beschrieben, weil sie dieselbe Funktion sind.

### `private.auswertung_artikel(p_von timestamptz, p_bis timestamptz)`

`stable`, `security invoker` (kein `security definer` — wie
`private.aktive_preisliste` und `private.naechste_bonnummer` läuft sie nur im
Rumpf der beiden `security definer`-Hüllen unten und braucht dafür keine
eigenen erhöhten Rechte), `set search_path = ''`, **kein Rollen-Guard** — sie
ist in `private` und damit nie über PostgREST erreichbar; das `revoke all …
from public, anon, authenticated` steht trotzdem da, aus Konsistenz mit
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
  preisliste_ist_standard boolean, -- unveraendert aus preisliste.ist_standard;
                                    -- traegt public.auswertung_artikel_je_preisliste
                                    -- fuer die Kopfzeilen-Bildung im Client, nicht
                                    -- die artikelweise verdichtete Huelle
  menge                  bigint,   -- sum(bon_position.menge); Storno traegt
                                    -- negative Menge, netzt sich also von
                                    -- selbst heraus, kein Sonderfall noetig,
                                    -- SOLANGE Original und Gegenbon im selben
                                    -- Abfragefenster liegen. SK030 erlaubt ein
                                    -- Storno bis zu sieben Tage nach dem
                                    -- Original -- liegt eines der beiden
                                    -- ausserhalb von [p_von, p_bis), erscheint
                                    -- nur die verbleibende Haelfte. Das ist
                                    -- dieselbe Art Fensterrand-Effekt wie bei
                                    -- jedem Zeitraumbericht und wird nicht
                                    -- gesondert behandelt; siehe die
                                    -- ausdrueckliche Monatsgrenzen-Erkennung
                                    -- in monatsabschluss_buchen (Entscheidung
                                    -- 10) fuer den einzigen Berichtstyp, in
                                    -- dem er unveraenderlich waere.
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

### `public.auswertung_artikel_je_preisliste` / `_je_artikel` (p_von, p_bis)

`stable`, `security definer`, `set search_path = ''`. Guard: SK001 (kein oder
gesperrtes Profil), SK002 (Rolle reicht nicht — `< 'verwalter'`), SK100
(`p_von is null or p_bis is null or p_von >= p_bis`). Ruft
`private.auswertung_artikel` und liefert die beiden Sichten aus F-60/F-61/F-62
als **zwei getrennte Funktionen** — `auswertung_artikel_je_preisliste` und
`auswertung_artikel_je_artikel` — statt einer gemeinsamen Funktion mit zwei
benannten `setof`-Ausgaben: PostgREST/`supabase-js` liefert je `.rpc()`-Aufruf
genau ein Ergebnis, zwei fokussierte Funktionen sind also einfacher zu tippen,
zu berechtigen und zu testen. Damit trägt diese Etappe **fünf** öffentliche
Funktionen (dazu die interne `private.auswertung_artikel`) statt vier:

- **je Zeile** die unveränderten `(artikel_id, preisliste_id)`-Zeilen aus
  `private.auswertung_artikel` — trägt F-60 (dazu eine Kopfzeile je
  Preisliste als reine Summe **bereits korrekter** Zahlen — kein zweiter
  Rechenweg, nur ein Aufsummieren im Browser der schon von Postgres
  gelieferten `umsatz_cent`/`menge`).
- **je Artikel verdichtet**, über alle Preislisten summiert
  (`menge`/`umsatz_cent`/`rohertrag_cent` summiert,
  `rohertrag_unvollstaendig` als OR über die Zeilen des Artikels) — trägt
  F-61 (nach `menge` sortiert) und F-62 (nach `rohertrag_cent` sortiert,
  Entscheidung 11: „je Artikel" heisst laut Spezifikation ausdrücklich ohne
  Preislisten-Aufspaltung, anders als F-60).

Beide Sichten aus demselben Rechenkern, keine zweite Rechnung.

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
  nummer       bigint,
  jahr         integer,
  kassiert_am  timestamptz,
  empfangen_am timestamptz,
  verzug       interval,
  nachtraeglich boolean, -- bon.nachtraeglich unveraendert durchgereicht (F-19,
                          -- Entscheidung 19): unterscheidet einen nach einem
                          -- geschlossenen Abschluss gebuchten Bon von einem
                          -- bloss verspaetet uebertragenen
  nutzer_id    uuid,
  anzeigename  text
)
```

### `public.monatsabschluss_buchen(p_monatsabschluss_id uuid, p_monat text, p_begruendung text default null)`

`volatile`, `security definer`, `set search_path = ''`, `returns jsonb`. Guard:
SK001, SK002 — wie jede andere Funktion zuerst, vor jeder weiteren Prüfung
und vor jedem Nachschlag. Ablauf:

1. **SK105**, wenn `p_monatsabschluss_id is null` — „Der Vorgang hat keine
   Kennung." (derselbe Satz wie SK086 bei `bargeld_buchen`, N-04), in
   eigener Anweisung **vor** dem Nachschlag: `where id = null` liefe sonst
   sang- und klanglos ins Leere und der spätere `insert` schlüge mit einem
   rohen `23502` fehl statt eines deutschen Satzes.
2. **Schneller Idempotenzweg**, wie bei `wareneingang_buchen`/`kassieren`:
   `select bericht_daten from public.monatsabschluss where id =
   p_monatsabschluss_id`. Bei Treffer: sofort `bericht_daten` (ergänzt um
   `"bereits_gebucht": true`) zurückgeben, ohne `p_monat`/`p_begruendung` zu
   prüfen oder irgendetwas neu zu berechnen — eine Wiederholung nach einem
   Verbindungsabbruch bekommt so denselben Bericht, den der erste,
   erfolgreiche Aufruf schon geschrieben hat (Entscheidung 9).
3. **SK101**, wenn `p_monat is null` oder `p_monat` nicht auf
   `^[0-9]{4}-(0[1-9]|1[0-2])$` passt — der ausdrückliche `is null`-Zweig,
   weil eine reine Regex-Prüfung bei `NULL` selbst zu `NULL` auswertet und
   in einem plpgsql `if` nicht feuert (dieselbe Falle, die
   `wareneingang_buchen` bereits für einen anderen Parameter dokumentiert).
4. `v_von`/`v_bis` aus `p_monat` mit `at time zone 'Europe/Berlin'`
   (Monatsanfang, Monatsanfang + 1 Monat).
5. **SK104**, wenn `v_von >= date_trunc('month', now() at time zone
   'Europe/Berlin')` — der Monat ist noch nicht vollständig vergangen.
   Verhindert, dass ein Testlauf mitten im Monat die begründungsfreie
   Fassung 1 verbraucht (Entscheidung 16).
6. `pg_advisory_xact_lock(hashtext('monatsabschluss:' || p_monat))` —
   serialisiert zwei gleichzeitige Aufrufe für denselben Monat, damit nicht
   beide `max(version) + 1 = 1` errechnen.

   **6a.** **Zweiter Nachschlag** `select bericht_daten … where id =
   p_monatsabschluss_id`, unmittelbar nach dem Lock und **vor** der
   Versionszählung (Fassung 2, `…225521`). Zwei Sendungen **derselben**
   Kennung ohne Begründung können beide Schritt 2 bestehen, bevor eine von
   ihnen festgeschrieben hat; die zweite wartet dann auf diesen Lock. Gibt die
   erste frei, sieht der nächste Schnappschuss dieser Transaktion ihre bereits
   gespeicherte Zeile, und die wartende Sendung liefert sie mit
   `"bereits_gebucht": true` zurück. Ohne diesen Nachschlag errechnete sie
   `max(version) + 1 = 2` und verlangte mit **SK102** eine Begründung für eine
   „Fassung 2", die es aus Sicht des Aufrufers gar nicht gibt. Der **erste**
   Nachschlag bleibt an seinem Platz: Er muss antworten können, ohne `p_monat`
   zu prüfen, damit eine Wiederholung mit kaputtem Monat trotzdem den
   gespeicherten Bericht bekommt.

7. `v_naechste_version := coalesce(max(version), 0) + 1 from
   public.monatsabschluss where monat = p_monat`.
8. **SK102**: `v_begruendung := btrim(coalesce(p_begruendung, ''))`. Wenn
   `v_naechste_version > 1` und (`v_begruendung = ''` oder
   `length(v_begruendung) < 10` oder `length(v_begruendung) > 1000`) →
   raise. Geprüft **und** später gespeichert wird ausschliesslich
   `v_begruendung` — derselbe getrimmte Wert, wie `kassenabschluss_korrigieren`
   es für SK053 vormacht, damit Prüfung und Tabellenbedingung nie
   auseinanderlaufen (Entscheidung 13).
9. Liest `private.auswertung_artikel(v_von, v_bis)` — beide Ergebnismengen
   (je Preisliste für `umsatz_artikel`, je Artikel verdichtet für Rangliste
   und Rohertrag, dazu die Gesamtsummen, Entscheidung 11).
10. Liest Wareneingänge des Monats (`lieferdatum` im Bereich — `date`, keine
    Zeitzonenfrage) mit Lieferant, Positionssummen.
11. Liest **`v_kassenabschluss_stand`**, nicht die rohe
    `kassenabschluss`-Tabelle, gefiltert auf `zeitraum_von` im Bereich
    (Entscheidung 6). Die vier Zeilenfelder (`soll_cent`, `ist_cent`,
    `differenz_cent`, `uebergabe_cent`) kommen aus den
    `…_korrigiert_cent`-Spalten der Sicht — genau das, was F-54 mit „die
    Auswertung über den korrigierten Stand bleibt dem Monatsabschluss
    vorbehalten" verlangt (Entscheidung 12); das `korrigiert`-Flag bleibt
    zusätzlich je Zeile erhalten.
12. Summiert `coalesce(sum(uebergabe_korrigiert_cent), 0)` über dieselben
    Zeilen — **nie `NULL`**, auch wenn der Monat keinen einzigen
    zugeordneten Kassenabschluss hat (Entscheidung 17).
13. Berechnet die Bestandsveränderung des Monats je Artikel als Summe von
    `bestand_bewegung.menge` über alle Bewegungstypen hinweg (Verkauf,
    Storno, Wareneingang, Korrektur, Inventur, Schwund), gefiltert auf
    `erstellt_am` — **nicht**, weil das „konsistent" mit den übrigen
    Monatszahlen wäre (ist es nicht: jede andere Sektion filtert nach einem
    fachlichen Zeitpunkt), sondern weil `bestand_bewegung` für Korrektur und
    Schwund keinen anderen Zeitstempel besitzt. Die dadurch mögliche
    Abweichung bei Wareneingang und Storno macht Schritt 14 sichtbar.
14. Erkennt die drei in Entscheidung 10 benannten Monatsgrenzen-Fälle und
    trägt für jeden eingetretenen Fall einen fertigen deutschen Satz in
    `hinweise` ein: (a) ein Kassenabschluss, von dessen Grenzen
    `zeitraum_von` und `zeitraum_bis` mindestens eine ausserhalb
    `[v_von, v_bis)` liegt, obwohl der Abschluss das Fenster berührt —
    symmetrisch geprüft, damit ein Abschluss, der erst im Folgemonat endet,
    einer, der bereits im Vormonat begann und nur noch mit seinem Ende
    hereinragt, **und** einer, der den ganzen Berichtsmonat umschliesst,
    gleichermassen erkannt werden (Fassung 3: das frühere Entweder-oder über
    die beiden Grenzen schwieg beim umschliessenden Fall, weil dort beide
    Grenzen draussen liegen), (b) ein Wareneingang mit `erstellt_am`
    ausserhalb des Kalendermonats seines `lieferdatum`, (c) ein Gegenbon im
    Bereich, dessen Original (`storniert_bon_id`) ausserhalb
    `[v_von, v_bis)` liegt (oder umgekehrt). Bleibt keiner der drei Fälle
    zutreffend, bleibt `hinweise` ein leeres Array.

    Die drei Sätze sind **richtungsneutral** formuliert: Sie benennen die
    Abweichung, ohne zu behaupten, auf welcher Seite der Monatsgrenze der
    Abschluss begann oder der Storno gebucht wurde. Der (c)-Satz sagt deshalb
    seit Fassung 3 „Mindestens ein Storno und der Verkauf, den er zurücknimmt,
    liegen in verschiedenen Kalendermonaten …" statt „Mindestens ein Storno
    dieses Zeitraums …" — die Erkennung feuert in beiden Richtungen, und
    `bericht_daten` ist unveränderlich (SK090).
15. Baut `bericht_daten` **selbsttragend** — mit eingebetteten Namen
    (Artikel, Preisliste, Lieferant), nicht nur IDs, weil F-67 verlangt,
    dass die spätere Druckansicht ausschliesslich aus dem gespeicherten
    Bericht rendert und ein Artikel inzwischen umbenannt oder deaktiviert
    sein kann. Ein `schema_version`-Feld erlaubt einer späteren Etappe, das
    Format weiterzuentwickeln, ohne alte Berichte unlesbar zu machen:

    ```json
    {
      "schema_version": 1,
      "monat": "2026-09",
      "zeitraum_von": "2026-09-01T00:00:00+02:00",
      "zeitraum_bis": "2026-10-01T00:00:00+02:00",
      "umsatz_gesamt_cent": 0,
      "rohertrag_gesamt_cent": 0,
      "rohertrag_gesamt_unvollstaendig": false,
      "umsatz_artikel": [
        {"artikel_id": "…", "artikel_bezeichnung": "…", "artikel_groesse": "…",
         "preisliste_id": "…", "preisliste_bezeichnung": "…",
         "preisliste_ist_standard": false, "menge": 0, "umsatz_cent": 0,
         "rohertrag_cent": 0, "rohertrag_unvollstaendig": false}
      ],
      "rangliste_artikel": [
        {"artikel_id": "…", "artikel_bezeichnung": "…", "artikel_groesse": "…",
         "menge": 0, "umsatz_cent": 0, "rohertrag_cent": 0,
         "rohertrag_unvollstaendig": false}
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
      ],
      "hinweise": []
    }
    ```
16. Fängt eine verbleibende Unique-Verletzung ab (Wettlaufrest ausserhalb der
    Transaktion, etwa ein manueller Eingriff über das Dashboard — nicht der
    Regelfall einer Wiederholung, den Schritt 2 und 6a bereits abfangen) und meldet
    **SK103** statt eines rohen `23505` — derselbe Grundgedanke wie
    SK017/SK047/SK055.
17. Schreibt die Zeile (`id = p_monatsabschluss_id`, vom Client vergeben —
    die Tabelle hat kein `default` auf `id`) und gibt `bericht_daten`
    (ergänzt um `"bereits_gebucht": false`) zurück.

### Fehlercodes dieser Migration

Neue Zehnergruppe **SK10x — Auswertungen und Berichte** (Abschnitt 7.2,
Legende ergänzt):

| Code | Bedeutung |
| --- | --- |
| SK100 | Der Zeitraum ist ungültig: `von` fehlt, `bis` fehlt, oder `von` liegt nicht vor `bis` |
| SK101 | Der Monat ist ungültig: fehlt, falsches Format oder kein gültiger Kalendermonat |
| SK102 | Die Begründung der Neuerzeugung fehlt, ist zu kurz oder zu lang (F-64, analog SK053) |
| SK103 | Diese Fassung wurde inzwischen von einem anderen Vorgang angelegt — bitte wiederholen |
| SK104 | Für diesen Monat lässt sich noch kein Abschluss erzeugen — er ist noch nicht vorbei |
| SK105 | Der Vorgang hat keine Kennung (N-04, analog SK086) |

Guard-Fälle laufen über die vorhandenen SK001/SK002, keine neuen Codes dafür.

### Privilegien

Wie bei jeder Funktion einzeln: `revoke all … from public, anon` auf jede der
fünf `public.`-Funktionen, dann `grant execute … to authenticated` gezielt.
`private.auswertung_artikel` bekommt `revoke all … from public, anon,
authenticated` und **kein** `grant` — sie wird ausschliesslich von den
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

Domäntypen: `AuswertungArtikelZeile` (je Preisliste, für F-60),
`AuswertungArtikelGesamt` (je Artikel verdichtet, für F-61/F-62),
`Gegenzeichnungsanteil`, `VerspaeteterBon` (inklusive `nachtraeglich`),
`MonatsberichtDaten` (Spiegelbild des jsonb-Schemas oben, inklusive
`hinweise`, den Gesamtsummen und `rangliste_artikel`).

### `src/data/auswertung.ts`

- `ladeAuswertungArtikel(client, von, bis)` — ruft die beiden Funktionen
  `auswertung_artikel_je_preisliste` und `auswertung_artikel_je_artikel`,
  wandelt Von/Bis mit `alsBerlinerZeitpunkt` (aus `src/lib/datetime.ts`),
  gibt beide Ergebnismengen (je Preisliste, je Artikel verdichtet) zurück.
- `ladeGegenzeichnungsanteil(client, von, bis)`.
- `ladeVerspaeteteBons(client, von, bis)`.
- `ladeMonatsabschluesse(client, monat?)` — Liste aus der Tabelle
  `monatsabschluss` (nur `select`, RLS regelt Sichtbarkeit bereits).
- `erzeugeMonatsabschluss(client, { id, monat, begruendung? })` — ruft
  `monatsabschluss_buchen`. **`id` ist ein Parameter, kein
  client-interner Zufallswert**: Die aufrufende Seite erzeugt ihn einmal
  (`neueKennung()`, wegen des unsicheren Kontexts am Telefon) und hält ihn
  über Wiederholungen desselben Versuchs hinweg unverändert — genau wie
  `EinkaufNeu.tsx` es mit seinem `vorgangId`-State vormacht (Entscheidung
  9). Eine neue Kennung entsteht nur, wenn die Seite einen bewusst neuen
  Erzeugungsversuch beginnt (z. B. nach Verlassen und Wiederöffnen des
  Formulars).

Bezieht seine Domäntypen aus `src/auswertung/typen.ts` nur per `import type` —
dieselbe Regel wie bei `src/preisliste/`.

Bauentscheidung (Task 5): Die drei Zeitraum-Funktionen nehmen `von`/`bis`
gebündelt als ein `{ von, bis }`-Objekt (`AuswertungZeitraum`) statt zweier
Einzelparameter entgegen, und `ladeMonatsabschluesse(client)` bleibt ohne
Monatsfilter.

## Teil 3 — Die Oberfläche

Eine Seite statt drei für F-60/61/62: eine sortierbare Tabelle (Artikel,
Preisliste, Menge, Umsatz, Rohertrag) aus der je-Preisliste-Ergebnismenge für
F-60, dazu eine zweite Ansicht (Umschalter oder eigener Reiter) aus der
je-Artikel-verdichteten Ergebnismenge für die Rangliste (F-61, sortiert nach
`menge`) und den Rohertrag (F-62, sortiert nach `rohertrag_cent`) —
Entscheidung 11, weil die Spezifikation „je Artikel" ohne Preislisten-Zusatz
verlangt. Zeilen mit unbekanntem Einstandspreis zeigen „Einstandspreis
unbekannt", die Summenzeile trägt einen Hinweis bei `rohertrag_unvollstaendig`.
Eine Sonderlisten-Zeile in der Preislisten-Ansicht trägt eine kleine
Fussnote zum Standardpreis-Rückfall (Entscheidung 14: „Enthält auch Artikel,
die zum Standardpreis fielen"). Ein Von/Bis-Feld oben steuert die ganze
Seite; F-68 und F-69 erscheinen als zwei weitere Kacheln auf derselben Seite,
mit demselben Zeitraum — die F-69-Liste zeigt ein Merkmal für `nachtraeglich`
(F-19, Entscheidung 19).

- `src/pages/verwaltung/Auswertungen.tsx` — Route `/verwaltung/auswertungen`,
  hinter `RequireRolle mindestens="verwalter"`.
- `src/pages/verwaltung/Monatsabschluss.tsx` — Liste (`monat` + `version`),
  „Neu erzeugen"-Formular mit Monatsauswahl vorbelegt mit dem Vormonat
  (`vormonat(monatBerlin())`, `src/lib/datetime.ts`), weil SK104 den
  laufenden Monat immer ablehnt, serverseitig auf vollständig vergangene
  Monate begrenzt (SK104); das
  Begründungsfeld erscheint erst, wenn für den gewählten Monat bereits eine
  Fassung existiert. Hält die Vorgangskennung als State über die gesamte
  Dauer eines Erzeugungsversuchs (siehe `erzeugeMonatsabschluss` oben).
- `src/pages/verwaltung/MonatsabschlussDetail.tsx` — Route
  `/verwaltung/monatsabschluss/:id`, rendert ausschliesslich `bericht_daten`,
  inklusive der `hinweise`-Sätze, falls vorhanden.
- `src/components/Shell.tsx` — zwei neue Einträge in der
  Navigationsliste (Zeile 73f.): „Auswertungen", „Monatsabschluss". Der
  Kommentar am `VERWALTUNGSPUNKTE`-Block wird fortgeschrieben (Entscheidung
  18): zehn auf zwölf Punkte, die Leiste schiebt am Telefon entsprechend
  weiter seitlich — bewusst hingenommen, wie bei den beiden vorigen
  Erweiterungen.

**Fehler und Leerzustände.** Jede RPC-Fehlermeldung läuft durch `zuAppError`
(wie in `EinkaufNeu.tsx`) und zeigt `.message` unverändert — SK100 bis SK105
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
  Zeilen für Sonderliste vs. zugehörige Standardliste **und** die
  artikelweise verdichtete Ergebnismenge, die dieselben zwei Preislisten-
  Zeilen eines Artikels korrekt zu einer Summe zusammenführt (Entscheidung
  11: Menge, Umsatz, Rohertrag addiert, `rohertrag_unvollstaendig` als OR),
  ein Storno, dessen Original ausserhalb des Abfragefensters liegt, netzt
  sich **nicht** heraus (dokumentiertes, nicht verstecktes Verhalten), SK100
  bei `von >= bis` und bei fehlendem Von/Bis, SK001/SK002 für
  `anon`/`benutzer` auf beiden Hüllen (`auswertung_artikel_je_preisliste`,
  `auswertung_artikel_je_artikel`). Feste literale
  Zeitstempel, keine `now()`-relative Fensterberechnung — dieselbe Lehre wie
  bei der pgTAP-Determinismus-Arbeit früherer Etappen.
- **pgTAP** `supabase/tests/231_auswertung_gegenzeichnung_verspaetung.sql`:
  F-68-Zählung inklusive und exklusive Gegenzeichnung, leerer Zeitraum liefert
  `anzahl_gesamt = 0` statt eines Fehlers; F-69 filtert korrekt bei genau 30
  und bei 31 Minuten Differenz, liefert den fremden Anzeigenamen **und** das
  `nachtraeglich`-Flag unverändert (Entscheidung 19).
- **pgTAP** `supabase/tests/232_rpc_monatsabschluss_buchen.sql`: SK105 bei
  fehlender Kennung; **Wiederholung derselben Kennung nach erfolgreicher
  Fassung 1 liefert denselben Bericht mit `bereits_gebucht: true`, ohne eine
  Begründung zu verlangen und ohne eine zweite Fassung anzulegen**
  (Entscheidung 9 — die zentrale Regression, die die Durchsicht fand); SK101
  bei `p_monat is null` **und** bei ungültigem Format (zwei getrennte
  Fälle); SK104 bei laufendem und bei zukünftigem Monat; Fassung 1 ohne
  Begründung, Fassung 2 verlangt sie (SK102 bei fehlend/zu kurz/zu lang
  **und** bei einer Begründung aus überwiegend Leerzeichen, Entscheidung
  13); ein Kassenabschluss mit `zeitraum_von` im Vormonat und
  `abgeschlossen_am` im Berichtsmonat zählt **nicht** mit, erzeugt aber
  einen Satz in `hinweise` (Entscheidung 6/10); ein nachgetragener
  Wareneingang (`lieferdatum` im Vormonat, `erstellt_am` im Berichtsmonat)
  erzeugt ebenfalls einen `hinweise`-Satz; Lesen über
  `v_kassenabschluss_stand` speichert nachweislich die
  `…_korrigiert_cent`-Werte, nicht die rohen (Entscheidung 12, geprüft an
  einem Abschluss mit tatsächlicher Korrektur); `uebergabe_summe_cent = 0`
  für einen Monat ganz ohne zugeordneten Kassenabschluss, nie `NULL`
  (Entscheidung 17); `umsatz_gesamt_cent` stimmt mit der Summe von
  `umsatz_artikel[].umsatz_cent` überein; SK103 bei einer am RPC vorbei
  eingefügten konkurrierenden Zeile (`(monat, version)` oder `id` vorbelegt,
  bevor der reguläre Aufruf läuft); zwei aufeinanderfolgende reguläre
  Aufrufe mit **verschiedenen** Kennungen für denselben Monat erzeugen
  Version 1 dann 2 ohne Kollision.
- **Vitest**: `src/lib/datetime.test.ts` (verschobene `alsBerlinerZeitpunkt`),
  `src/data/preisliste.test.ts` (Import statt lokaler Funktion, unverändertes
  Verhalten), `src/data/auswertung.test.ts` neu (Mapping beider
  Ergebnismengen, Fehlerübersetzung durch `zuAppError`), `Auswertungen.dom.test.tsx`
  und `Monatsabschluss.dom.test.tsx` neu (Leerzustandssätze, Sortierung in
  beiden Ansichten, „unbekannt"-Marker, Sonderlisten-Fussnote,
  Monatsvorbelegung, bedingtes Begründungsfeld, **eine Wiederholung
  desselben Erzeugungsversuchs — z. B. nach einem simulierten
  Netzwerkfehler — sendet dieselbe Kennung erneut**),
  `MonatsabschlussDetail.dom.test.tsx` neu (rendert die `hinweise`-Sätze, wenn
  vorhanden, zeigt nichts, wenn die Liste leer ist), `Shell.dom.test.tsx`
  (ausgeblendete Navigationspunkte für `benutzer` — der Test liegt dort und
  nicht bei den Seiten, weil die Navigation der Shell gehört).

## Was die Spezifikation nachzieht

1. **Neue Änderungszeile 1.6** im Kopf, mit den Entscheidungen 6, 9, 10, 11,
   14 und 19 als Kurzfassung — die Entscheidungen mit Aussenwirkung auf den
   Berichtsinhalt.
2. **Neuer Satz nach F-60** (oder als Randnotiz zum einleitenden Absatz vor
   F-60): Monatszuordnung eines Kassenabschlusses nach `zeitraum_von`
   (Entscheidung 6) — bisher nirgends festgehalten, keine Lesart der
   bestehenden Sätze.
3. **Neuer Satz zu F-42 oder zu F-60** (Entscheidung 14, entgegen der
   ursprünglichen Einschätzung im ersten Entwurf): Eine Sonderlisten-Zeile
   in der Auswertung kann Positionen enthalten, die zum Standardpreis
   fielen, weil eine Sonderliste nicht alle Artikel führen muss (F-42).
4. **Abschnitt 3**: neue Zeile „Monatsabschluss erzeugen" (Verwalter/
   Einkäufer: ja, Admin: ja, Benutzer: nein — Entscheidung 15), damit die
   Rollen-Schwelle von `monatsabschluss_buchen` einen Anker in der
   verbindlichen Anforderungsquelle hat, nicht nur im Entwurf.
5. **Abschnitt 6**: die fünf neuen `public.`-Funktionen — inklusive der
   beiden getrennten Hüllen `auswertung_artikel_je_preisliste` und
   `auswertung_artikel_je_artikel` (und die interne
   `private.auswertung_artikel`) — in die bestehende Aufzählung der
   Datenbankfunktionen je Etappe aufnehmen.
6. **Abschnitt 7.2**: die SK10x-Tabelle (SK100 bis SK105) und die
   Legende-Zeile („SK10x Auswertungen und Berichte").
7. **Abschnitt 8/9**: keine Änderung — F-63/F-65/F-66/F-67 waren nie ein
   offener Punkt, nur noch nicht gebaut; das bleibt nach dieser Etappe
   weiterhin so, nur um F-65 (Inventur) ergänzt als die verbliebene Gruppe.
8. **`CLAUDE.md`, Abschnitt Schichtung**: ein Absatz für `src/auswertung/`,
   im selben Wortlaut-Muster wie der bestehende Absatz für
   `src/preisliste/` — die Aufzählung dort nennt jeden Domänenordner
   einzeln und würde `src/auswertung/` sonst nicht kennen.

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
- **Keine echte Gegenüberstellung von nachträglichem Umsatz und dem
  betroffenen, bereits geschlossenen Kassenabschluss** (der vollständige
  F-19-Anspruch) — das bräuchte eine Funktion, die einen nachträglichen Bon
  seinem *ursprünglichen* Zeitraum zuordnet statt dem aktuell gewählten
  (Entscheidung 19). Diese Etappe liefert nur die Sichtbarkeit des
  nachträglichen Bons selbst (`nachtraeglich`-Flag in F-69).
- Nichts aus der Etappe mit den Inventurberichten oder später.
