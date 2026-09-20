# Die Übergabe an den Tresor, jederzeit

## Context

Heute entsteht eine Tresorübergabe **ausschliesslich beim Kassenabschluss**, und zwar
nicht als Vorgang, sondern als abgeleitete Zahl: `uebergabe_cent = ist_cent −
wechselgeld_rest_cent`, festgehalten von der Tabellenbedingung
`kassenabschluss_uebergabe_arithmetik` auf `public.kassenabschluss`
(`supabase/migrations/20260903050000_kasse.sql:122-123`, Begründung im Kommentar
darüber). Wer im laufenden Betrieb Geld in den Tresor bringt, weil die Kassette zu
voll wird, bucht heute eine **Entnahme** mit Freitext. Das senkt den Sollbestand
richtig, hat aber zwei Folgen:

1. **Der Monatsbericht zählt dieses Geld nicht.** F-64 „Summe der Tresorübergaben"
   summiert allein `uebergabe_korrigiert_cent` aus `v_kassenabschluss_stand`
   (`20260913001200_rpc_monatsabschluss_buchen_hinweise.sql:220-223`). Wandern abends
   600 € zwischendurch in den Tresor und 200 € über den Abschluss, meldet der Monat
   200 € statt 800 €.
2. **Eine Tresorübergabe ist nicht von einer beliebigen Entnahme unterscheidbar.**
   Ob Geld in den Tresor ging oder woandershin, steht nur im Kommentartext.

Zwei Dinge aus dem ursprünglichen Wunsch sind bereits erfüllt und kosten nichts:
Der **Abschluss ist jederzeit und mehrfach möglich** (die Periode ist „seit dem
späteren von letztem Abschluss und letzter Eröffnung", F-50; keine Tageszeitschranke),
und die **Eröffnung ist laut F-55 ausdrücklich „jederzeit möglich und nie nötig"**.

Ziel dieser Etappe: Geld kann jederzeit in den Tresor gebracht werden, ohne die
Periode zu schliessen; eine vergessene Übergabe ist nachtragbar, **ohne** einen bereits
gebuchten Abschluss zu glätten; und der Monatsbericht weist alles aus, was im Tresor
gelandet ist.

## Die Leitentscheidung

**Eine Tresorübergabe *ist* eine Entnahme.** Sie bekommt keinen vierten Wert im
Aufzählungstyp `bargeld_typ`, sondern eine Spalte, die sagt, **wann** das Geld in den
Tresor ging.

Der vierte Enum-Wert wurde erwogen und ist gefährlich: `private.abschluss_soll`
(`20260910040000_rpc_kassenabschluss_buchen.sql:76-77`) rechnet

```sql
case when w.typ = 'entnahme' then -w.betrag_cent else w.betrag_cent end
```

Ein neuer Wert landete **stillschweigend auf der Plus-Seite** — Geld, das den Kasten
verlässt, erhöhte den Sollbestand, ohne dass irgendwo ein Fehler erschiene. Zudem wäre
ein Enum-Wert nicht zurücknehmbar, und die Zusicherung in 7.1 („Eine Entnahme ist der
einzige Vorgang, bei dem Geld den Kasten verlässt") würde unwahr. Das Haus hat dieselbe
Frage am 17.09.2026 schon einmal so entschieden: `kassenabschluss.anlass_art` ist
`text` mit `check`, kein Enum.

## Entschiedene Randbedingungen

| Frage | Entscheidung |
| --- | --- |
| Zählung bei Zwischenübergabe | Nur der Betrag, keine Stückelung |
| Empfänger | Wird nicht erfasst. Der Tresor ist ein Ort, keine Person |
| Bemerkung | **Freiwillig** (anders als bei der gewöhnlichen Entnahme) |
| Wer darf buchen | Jedes aktive Konto, wie alle Bargeldvorgänge |
| Wer darf nachtragen | Ebenfalls jedes aktive Konto |
| Nachtragsfrist | **Kein Limit**, aber Warnung bei betroffenem Monatsbericht |
| Vergessene Übergabe nach einem Abschluss | **Erklären, nicht verrechnen**: Der alte Fehlbetrag bleibt stehen |
| Nachschau nach dem Abschluss | Ja, in der Abschluss-Detailansicht |
| Guard der Nachschau | SK001, jedes aktive Konto (entschieden am 20.09.2026, Begründung in Abschnitt 4) |
| Umfang der Nachschau | **Alle** Bargeldvorgänge des Zeitraums, Tresorzeilen markiert (entschieden am 20.09.2026) |

## 1. Datenmodell

Neue Migration `supabase/migrations/20260921090000_tresoruebergabe.sql`.

```sql
alter table public.bargeld_bewegung
  add column uebergeben_am timestamptz
    constraint bargeld_bewegung_tresor_ist_entnahme
      check (uebergeben_am is null or typ = 'entnahme'),
  add column nachtraeglich boolean not null default false
    constraint bargeld_bewegung_nachtraeglich_nur_tresor
      check (not nachtraeglich or uebergeben_am is not null);

alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_uebergabe_vor_buchung
    check (uebergeben_am is null or uebergeben_am <= gebucht_am);
```

`uebergeben_am is not null` **ist** das Kennzeichen „ging in den Tresor"; eine zweite
Spalte `an_tresor boolean` wäre dieselbe Aussage doppelt. Form bewusst wie
`20260917120000_kassenabschluss_anlass.sql:23-30`, damit `scripts/db-abgleich.mjs` die
Bedingungen ihrem `alter table` zuordnet (die dritte Form in `bedingungErzeugtIn()`,
`scripts/db-abgleich.mjs:242-244`).

**Die Kommentarpflicht bekommt eine Ausnahme.** `bargeld_bewegung_entnahme_begruendet`
(`20260903050000_kasse.sql:250-252`) verlangt heute für jede Entnahme mindestens drei
Zeichen. Neu — und ausdrücklich in **zwei getrennten Anweisungen**:

```sql
alter table public.bargeld_bewegung
  drop constraint bargeld_bewegung_entnahme_begruendet;

alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_entnahme_begruendet
    check (typ <> 'entnahme'
           or uebergeben_am is not null
           or (kommentar is not null and length(btrim(kommentar)) >= 3));
```

**Warum zwei Anweisungen und nicht eine.** Der Vorausblick in
`scripts/db-abgleich.mjs` bricht bei `drop\s+constraint` ab. Stünden `drop` und `add`
unter demselben Namen in einem einzigen `alter table`, sähe der Abgleich nur den
`drop`, hielte die Bedingung für zuletzt entfernt und meldete eine Waise, die keine
ist. Getrennt geschrieben entscheidet die Reihenfolge der Treffer richtig.

Begründung für den Kommentar in der Migration: Eine gewöhnliche Entnahme sagt nicht,
wohin das Geld ging, deshalb muss sie es erklären. Eine Tresorübergabe sagt es selbst.
Das weicht eine bestehende Zusicherung auf und wird in 7.1 nachgezogen.

**Spaltenrechte nicht vergessen** — die Rechte auf `bargeld_bewegung` sind spaltenweise
vergeben (`20260903050000_kasse.sql:351-352`); ohne diese Zeile ist die Spalte für
`authenticated` unlesbar:

```sql
grant select (uebergeben_am, nachtraeglich) on table public.bargeld_bewegung to authenticated;
```

Kein neuer Index, keine Policy-Änderung, `bargeld_typ` unberührt.

**Der Unveränderlichkeitstrigger bleibt unangetastet, aber aus einem anderen Grund,
als man zuerst denkt.** Der jsonb-Differenzvergleich in
`20260903080000_unveraenderlichkeit.sql:84-89` gilt **allein** dem
`kassenabschluss`-Zweig, der die nachträgliche Gegenzeichnung durchlässt. Auf
`bargeld_bewegung` findet überhaupt kein Vergleich statt: Jedes `update` und jedes
`delete` fällt auf SK090 (`:95-101`), jedes `truncate` auf `:61-63`. Neue Spalten sind
damit nicht „mitgeschützt", sondern von vornherein unerreichbar.

## 2. Der Sollbestand: genau eine Zeile

`private.abschluss_soll` (`20260910040000_rpc_kassenabschluss_buchen.sql:48-81`, nie
ersetzt). Das `case` bleibt unangetastet — eine Tresorübergabe ist `typ = 'entnahme'`
und senkt den Soll damit schon heute richtig. Geändert wird genau **Zeile 80**:

```sql
           where coalesce(w.uebergeben_am, w.gebucht_am) >= p_von
             and coalesce(w.uebergeben_am, w.gebucht_am) <  p_bis);
```

Das ist die ganze Rechnung, und sie trägt vier Fälle:

| Fall | Wirkung auf den Soll | richtig, weil |
| --- | --- | --- |
| Übergabe sofort gebucht | senkt | Geld ist weg, Ist ist niedriger, Differenz 0 |
| Übergabe 20:00, gebucht 21:00, Periode läuft | senkt | dasselbe |
| Übergabe vor Periodenbeginn, heute nachgetragen | **senkt nicht** | Das Geld fehlte schon beim letzten Zählen; zweimal abziehen wäre Doppelzählung |
| Übergabe im Zeitraum, gebucht nach dem Abschluss | in keiner lebenden Periode | Der Fehlbetrag der früheren Periode bleibt dort stehen (F-19, F-53) |

Fensterte man weiter auf `gebucht_am`, senkte ein Nachtrag den **laufenden** Soll,
obwohl das Geld längst fort ist: Der Abend zeigte einen Überschuss, den niemand
erklären kann.

**Listen folgen weiter `gebucht_am`.** `bargeld_periode` fenstert einseitig auf
`g.gebucht_am >= v_von` (`20260910060000_rpc_bargeld_periode.sql:61`), und
`anzahl_bargeld` — kein eigener Vorgang, sondern ein jsonb-Schlüssel in
`kassenabschluss_periode()` (`20260910030000_rpc_kassenabschluss.sql:112-121`) —
zählt genauso. Sie beantworten „was wurde seit dem letzten Abschluss gebucht", und
eine nachgetragene Übergabe **soll** dort erscheinen, damit der Nachtrag sichtbar ist.
Nur der Soll fenstert auf `coalesce`.

## 3. `bargeld_buchen`: neue Signatur

Signaturänderung, also **`drop` mit vollständiger alter Signatur vor dem `create`**
(Hausregel ausgeschrieben in `20260917120100_rpc_kassenabschluss_buchen_anlass.sql:4-14`;
`create or replace` legte sonst eine zweite Funktion an, und PostgREST bekäme zwei
Kandidaten, 42725).

```sql
drop function if exists public.bargeld_buchen(uuid, public.bargeld_typ, integer, text);

create function public.bargeld_buchen(
  p_bewegung_id   uuid,
  p_typ           public.bargeld_typ,
  p_betrag_cent   integer,
  p_kommentar     text,
  p_an_tresor     boolean,      -- Pflicht ohne Vorgabe, wie p_modus bei artikel_speichern
  p_uebergeben_am timestamptz   -- null = jetzt; gesetzt = nachgetragene Uebergabe
) returns jsonb
```

Rumpf übernimmt `20260910080000_abschluss_sperrzeit.sql:157-238` und ergänzt:

**Vor der Sperre** (Formfehler, alle auf SK089, dessen Text in 7.2 erweitert wird):
`p_an_tresor is null`; Tresor bei `typ <> 'entnahme'`; `p_uebergeben_am` gesetzt ohne
`p_an_tresor`.

**Die SK088-Prüfung wird bedingt.** `20260910080000:213-217` wirft heute für jede
Entnahme ohne drei Zeichen; neu nur, wenn **nicht** `p_an_tresor`. Funktion und
Tabellenbedingung tragen damit dieselbe Ausnahme.

**Hinter der Sperre** — und hier liegt eine Falle, die der Entwurf noch nicht kannte:

Die heutige Fassung zieht die Zeit **inline** im `insert`
(`20260910080000:222-224`: `pg_catalog.clock_timestamp()`); eine Variable `v_jetzt`
gibt es nicht. Die neue Fassung muss sie einführen und **denselben Wert** für
`gebucht_am` und als Vorgabe von `uebergeben_am` benutzen. `clock_timestamp()` ist die
einzige Zeitfunktion, die innerhalb einer Transaktion voranschreitet — genau deshalb
steht sie hinter der Sperre —, und zwei Aufrufe lieferten zwei Werte. In der falschen
Reihenfolge bräche die neue Bedingung `uebergeben_am <= gebucht_am` bei einer ganz
gewöhnlichen Sofortübergabe.

```sql
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kassenabschluss'));

  -- clock_timestamp() UND NICHT now(): siehe den Kopf von 20260910080000. EINMAL
  -- gezogen, weil gebucht_am und uebergeben_am verglichen werden: zwei Aufrufe
  -- lieferten zwei Werte, und die Bedingung uebergeben_am <= gebucht_am bräche.
  v_jetzt := pg_catalog.clock_timestamp();

  if p_an_tresor then
    -- KEIN Zeitstempel vom Geraet fuer den Normalfall. "Jetzt" ist Serverzeit unter
    -- der Sperre; nur eine ausdruecklich nachgetragene Uebergabe nennt ihren eigenen.
    v_uebergeben := coalesce(p_uebergeben_am, v_jetzt);

    if v_uebergeben > v_jetzt then
      raise exception 'Der Zeitpunkt der Übergabe liegt in der Zukunft. Bitte ein Datum von heute oder früher wählen.'
        using errcode = 'SK057';
    end if;

    select p.von into v_periode_von from private.abschluss_periode() p;
    v_nachtraeglich := v_periode_von is not null and v_uebergeben < v_periode_von;
  end if;
```

`private.abschluss_periode()` liefert `(von timestamptz, wechselgeld_start_cent
integer)` — **kein `bis`** (`20260910030000_rpc_kassenabschluss.sql:26-54`). Bei leerer
Datenlage gibt sie eine **leere Menge** zurück; `select … into` lässt `v_periode_von`
dann null, und die Null-Prüfung oben ist deshalb Pflicht und keine Höflichkeit.

**Keine Frist nach hinten** (so entschieden). Stattdessen eine **Warnung** in der
Antwort, in der Bauform von `kasseneroeffnung_buchen`s `warnung = 'zweite_eroeffnung'`
(`20260910080000_abschluss_sperrzeit.sql:117-125`): Fällt `v_uebergeben` in einen Monat,
für den bereits ein `monatsabschluss` existiert, trägt die Antwort
`warnung = 'monat_bereits_abgeschlossen'`. Sperren wäre falsch, stillschweigend
durchlassen auch — der Monatsbericht ist unveränderlich und enthält diese Übergabe
dann dauerhaft nicht.

`gebucht_am` bleibt `v_jetzt`. Rückgabe erweitert um `uebergeben_am`, `nachtraeglich`
und `warnung`.

**Der `drop` nimmt den Funktionskommentar mit.** Die Fassung in `20260910080000` trägt
kein `comment on function`; der Kommentar hängt noch von
`20260910020000_rpc_bargeld.sql:102` am Objekt und verschwindet mit dem `drop`. Die
neue Migration setzt ihn neu, dazu `revoke all … from public, anon` und
`grant execute … to authenticated` auf die **neue** Signatur.

**Die Zusicherung von `20260910080000` wird eingeschränkt, nicht ersetzt.** Sie lautete
„Geld, das in keiner Periode vorkommt, kann es nicht mehr geben" und gilt weiterhin für
jede Bewegung **ohne** erklärten Übergabezeitpunkt. Der Kommentarkopf jener Datei ist
in der neuen Migration ausdrücklich fortzuschreiben, sonst widersprechen sich zwei
Migrationen im Repository.

**Vor dem Schreiben die Aufrufer zählen.** Der `drop` bricht jeden Vier-Parameter-Ruf.
`grep -n "bargeld_buchen(" supabase/tests/*.sql scripts/fixtures/*` und
`grep -rn "bucheBargeld(" src` nennen sie; jede Fundstelle muss mitwandern, sonst
stirbt sie nach dem Push mit 42883 oder bricht den Übersetzer.

## 4. Neuer Leseweg für die Nachschau

`public.abschluss_bargeld(p_abschluss_id uuid) returns jsonb`, Bauform von
**`bargeld_periode`** (`20260910060000`), nicht von `abschluss_beteiligte`:
`security definer`, `set search_path = ''`, Guard **SK001** als Erstes, Anzeigenamen
per Join auf `nutzer_profil` statt als Einbettung (die Policy
`nutzer_profil_eigenes_lesen` macht fremde Namen still zu `null`),
`revoke all … from public, anon` plus `grant execute … to authenticated`,
`coalesce(…, '[]'::jsonb)` für die leere Auswahl.

**Warum SK001 und nicht SK002 wie nebenan.** `abschluss_beteiligte`
(`20260911030000:12-18`) steht auf verwalter+, weil es um die Namen an einem Abschluss
geht — wer gezählt, gegengezeichnet und korrigiert hat. Das ist die Auskunft, die das
Vier-Augen-Prinzip betrifft, und der Guard erspart es, die Sichtbarkeitsbedingung von
`kassenabschluss_lesen` abzuschreiben. Hier liegt es anders: `bargeld_periode` liefert
**dieselben Zeilen samt fremder Anzeigenamen** bereits jedem aktiven Konto für die
laufende Periode, und die Policy `bargeld_bewegung_lesen`
(`20260903050000_kasse.sql:378-380`) gibt jeder Rolle alle Zeilen frei. Die Nachschau
legt also nichts offen, was nicht schon offen ist — und die Kassenkraft, die das Geld
in den Tresor gebracht hat, findet es danach wieder. Diese Begründung gehört in den
Kopf der Funktion.

**Das Fenster ist halboffen `[zeitraum_von, zeitraum_bis)` auf
`coalesce(uebergeben_am, gebucht_am)`** — dieselbe Rechnung wie der Soll. Fensterte
die Nachschau auf `gebucht_am`, zeigte sie genau dort nichts, wo sie etwas erklären
soll: bei einer nachgetragenen Übergabe. Die beiden bestehenden Leser kommen mit
`>= v_von` aus, weil sie die *laufende* Periode beschreiben; über einen
abgeschlossenen Abschluss zöge das spätere Perioden mit herein.

Geliefert werden **alle** Bargeldvorgänge des Fensters (entschieden), je Zeile `id`,
`typ`, `betrag_cent`, `gebucht_am`, `uebergeben_am`, `nachtraeglich`, `person`,
`kommentar`.

## 5. F-64 und der Monatsbericht

`supabase/migrations/20260921090100_rpc_monatsabschluss_tresoruebergabe.sql`,
`create or replace` (Signatur bleibt `(uuid, text, text)`; die geltende Fassung ist
`20260913001200:56`, nie ersetzt).

- `uebergabe_abschluss_cent` — die bestehende Summe aus `v_kassenabschluss_stand`
- `uebergabe_zwischen_cent` — `sum(betrag_cent)` über `bargeld_bewegung` mit
  `uebergeben_am` im Monat, **kalendarisch** (eine Übergabe ist ein Zeitpunkt, kein
  Zeitraum; dieselbe Haltung wie beim bonbasierten Umsatz)
- `uebergabe_summe_cent` — Summe der beiden
- `zwischenuebergaben` — Liste mit Zeitpunkten, Betrag, Person, Bemerkung, Marke

**Keine Doppelzählung, und das ist beweisbar:** Der Abschlussanteil ist
`ist_cent − wechselgeld_rest_cent`; eine Zwischenübergabe hat den Kasten **vor** dem
Zählen verlassen, steckt also nicht in `ist_cent`. Die Summanden sind disjunkt. Dieser
Satz gehört in den Kopf der Migration.

Zwei neue Hinweissätze in der Bauform der bestehenden drei
(`20260913001200:236-263`: ein `select '<Text>' where exists (…)`, verbunden mit
`union all`, nur der erste mit `as satz`):
- „Mindestens eine Zwischenübergabe wurde in einem anderen Kalendermonat gebucht, als sie geschah."
- „Mindestens eine Zwischenübergabe wurde nachgetragen; sie zählt in keinen Kassenabschluss dieses Monats."

`bericht_daten` geht auf **`schema_version` 2** (heute hart `1`,
`20260913001200:179`). Der Monatsbericht ist unveränderlich, alte Fassungen bleiben
bitgleich v1 und müssen weiter rendern.

**Die Versionsweiche im Client ist neu zu bauen, nicht zu erweitern.** In
`src/data/auswertung.ts` wird `schema_version` heute nur durchgereicht (`:221`), und
die Umwandlung `z.bericht_daten as BerichtDatenRoh` (`:273`) ist ein **ungeprüfter
Cast** auf `unknown` — eine Fassung 2 liefe dort still durch. Bei `schema_version < 2`
werden die neuen Felder auf `[]` bzw. `0` gesetzt und
`uebergabeAbschlussCent = uebergabeSummeCent`.

## 6. Oberfläche

Alle Bildschirmsätze: richtige Umlaute, typografische Anführungszeichen,
**keine Gedankenstriche**.

**Eigener Knopf, eigener Dialog** — der bestehende Bargeld-Dialog bleibt Zeichen für
Zeichen, wie er ist. In der Kopfzeile von „Bargeld in diesem Zeitraum"
(`src/pages/Abschluss.tsx:708-715`) neben „Bargeldvorgang buchen":

> **Geld in den Tresor geben**

Dialog: Betrag (`<Geldfeld>`), Bemerkung (freiwillig), Umschalter „Jetzt" / „Früher
übergeben" (`aria-pressed`, Hausform aus `src/pages/Abschluss.tsx:1244-1261` — die
Regel dort lautet: wechselnder Name **oder** `aria-pressed`, nie beides). Bei „Früher
übergeben" erscheint ein `datetime-local`-Feld nach dem Muster von
`src/pages/verwaltung/Auswertungen.tsx:231-245` (rohes `<input>` mit
`appearance-none` und eigenem `<Kalendersymbol />`, weil iOS Safari sonst das
eingebaute mitnimmt).

**Der Wert braucht die Leerwert-Wache.** Ein geleertes `datetime-local`-Feld liefert
`''`, und `alsBerlinerZeitpunkt('')` (`src/lib/datetime.ts:143`) ergäbe
`' Europe/Berlin'`. PostgREST castet das Argument gegen `timestamptz`, **bevor** der
Funktionsrumpf läuft — heraus käme ein englisches 22007 statt des deutschen
SK057-Satzes. Hausform ist `zeitpunktOderNull` in `src/data/auswertung.ts:25-34`.
Bei „Jetzt" schickt der Client `uebergebenAm: null` — der Server nimmt seinen eigenen
Zeitpunkt unter der Sperre.

Warnkasten (`<Hinweis art="warnung">`), sobald der gewählte Zeitpunkt vor
`periode.daten.zeitraumVon` liegt:

> **Diese Übergabe liegt vor dem laufenden Zeitraum**
>
> Sie wird nachgetragen. Der bereits gebuchte Abschluss bleibt unverändert, und der Sollbestand dieses Zeitraums ändert sich nicht.

Bei `warnung === 'monat_bereits_abgeschlossen'` eine Rückfrage vor dem Buchen:

> **Für diesen Monat liegt schon ein Monatsabschluss vor**
>
> Der Bericht ist unveränderlich und enthält diese Übergabe nicht. Trotzdem buchen?

Liste (`src/pages/Abschluss.tsx:735-752`): Zeilen mit `uebergebenAm !== null` heissen
**„An den Tresor"** statt „Entnahme", dazu „übergeben am …" und gegebenenfalls die
Marke **„nachgetragen"**. `TYPTEXT` (`:91-95`) bleibt; die Auswahl wird eine Funktion
`beschriftung(zeile)`.

**Abschluss-Detailansicht** (`src/abschluss/Abschlussdetail.tsx`): ein neuer Abschnitt
„Bargeld in diesem Zeitraum" aus `abschluss_bargeld`, zwischen „3. Das Zählprotokoll"
(`:554-581`) und „4. Die Gegenzeichnung" (`:583-628`), in derselben
`<section aria-labelledby={…}>`-Bauform. Er zeigt **alle** Bargeldvorgänge des
Zeitraums, Tresorzeilen als „An den Tresor" markiert; so erklärt er den Sollbestand,
den die Ansicht gleich darüber nennt. Sein Leerzustandssatz folgt der Bauform von
`ZAEHLUNG_LEER` (`src/abschluss/saetze.ts:22`) und gehört in dieselbe Datei.

Weiter: `src/data/bargeld.ts` (Auftrag als Objekt statt fünf Stellungsparameter; die
RPC bekommt weiterhin ein **benanntes Objekt** mit
`satisfies Record<keyof BargeldBuchenArgsGeneriert, unknown>` als Wächter, kein
`?? undefined` — PostgREST sucht die Funktion über die Argumentnamen; Fehlercodes
werden dort **nicht** übersetzt, der Serversatz geht über `zuAppError` unverändert
durch, Ruling R25), `src/abschluss/typen.ts`, `src/abschluss/saetze.ts`,
`src/auswertung/typen.ts`, `src/pages/verwaltung/MonatsabschlussDetail.tsx`,
`src/pages/druck/DruckMonatsabschluss.tsx` (ohne `kartenliste`, Begründung im
Kommentar `:22`), `src/auswertung/csv.ts`, `src/hilfe/inhalt.tsx` (Schritt in der
Karte „Abschluss", `:372-434`, und der Begriff „Zwischenübergabe" hinter
„Übergabebetrag", `:131`).

## 7. Fehlercodes

**Genau ein neuer Code:** `SK057` — der Zeitpunkt der Übergabe liegt in der Zukunft.
Die Gruppenregel in 7.2 (`spezifikation_scheunenkasse.md:371`) weist SK05x dem
Kassenabschluss zu; SK057, SK058 und SK059 sind frei.

Formfehler laufen auf **SK089** (Text erweitert, dieselbe Figur, mit der Änderung 1.1
SK014 erweitert hat). Betrag SK087, Kennung SK086. Die Kommentarpflicht SK088 bleibt
für gewöhnliche Entnahmen bestehen.

## 8. Spezifikation und Verfahrensdokumentation

`spezifikation_scheunenkasse.md` von **2.7 auf 2.8** mit einer Änderungszeile, die
nennt: die Zwischenübergabe als Entnahme mit Übergabezeitpunkt, den verworfenen
Enum-Wert samt Grund, die eine geänderte Zeile im Sollbestand, den Nachtrag ohne Frist
mit Warnung, die gelockerte Kommentarpflicht, F-64 mit zwei Teilsummen und
`schema_version` 2.

Im Einzelnen: **F-57 neu** (die Zwischenübergabe vollständig; die Nummer ist frei —
belegt sind F-56, dann F-60), F-17 (Tresorkennzeichnung), F-50 (Fensterung auf
`coalesce`), F-52 (Übergabe beim Abschluss **oder** als Zwischenübergabe), F-64 (beide
Teile), Begriffe (`Bargeldvorgang`, neu `Zwischenübergabe`), Abschnitt 6 (neue
Signatur, `abschluss_bargeld`), Abschnitt 7 (`bargeld_bewegung` um zwei Spalten), 7.1
(drei Bedingungen; der Satz in **Zeile 289** „Eine **Entnahme** aus der Kasse verlangt
einen Kommentar (F-17)" bekommt die Ausnahme), 7.2 (SK057, SK089 erweitert), §9
(neuer Punkt: Quittung durch den Empfänger, falls je gewünscht).

`docs/verfahrensdokumentation.md`: Kapitel zur Kassensturzfähigkeit (die Sollformel
fenstert auf den Übergabezeitpunkt — das ist der GoBD-relevante Kern), zu den
Handgriffen am Tresen und zu den Zeitstempeln. `npm run vd:abgleich` bleibt grün, weil
sich die Tabellenmenge nicht ändert.

`docs/runbook.md` §7 „Mitzunehmen bei der naechsten Migration" steht heute auf
`_(Derzeit nichts offen.)_` (`:1291-1293`) — dorthin der scharfe Deploy-Schnitt aus
Abschnitt 10.

## 9. Tests

Die Suite kennt zwei Hausregeln, die hier zählen: **`no_plan()` statt `plan(n)`**
(`supabase/tests/README.md`, alle 41 Dateien halten es; `scripts/db-test.mjs` zählt per
Regex über die TAP-Zeilen und liest keine Planzahl), und **kein `throws_ok` für
rollengebundene Aufrufe** (`180_rpc_bargeld.sql:16-18`): Jeder solche Aufruf steht in
einem `do`-Block mit `exception`-Zweig, der `sqlstate` landet in der Temp-Tabelle
`befund`, und erst danach vergleicht `is()` als Login-Rolle.

**Zuerst zu schreiben:** `supabase/tests/191_kassenabschluss_soll.sql`. Die Datei führt
im Kopf bereits eine Mutantentabelle (`:38-49`) und hat heute **sieben** Fälle
(`:27-33`); sie bekommt zwei Fälle und zwei Mutanten:

- **Fall 8** `uebergeben_am` im Fenster, `gebucht_am` danach → zählt
- **Fall 9** `uebergeben_am` vor dem Fenster, `gebucht_am` im Fenster → zählt **nicht**
- Mutant „Fenster weiter auf `gebucht_am`" stirbt an Fall 9
- Mutant „Fenster nur auf `uebergeben_am`" stirbt an allen Fällen mit Einlagen

**Die neuen Fälle bleiben im Stil der Datei.** `191` schaltet **keine** Trigger ab und
leert nichts: Sie ist über **Zukunftsfenster** immun, weil `private.abschluss_soll` ihr
Fenster als Parameter bekommt (`:20-25`). Die neuen Fenster liegen disjunkt jenseits
von `+9h`, und beide Zeitspalten werden im `insert` **ausdrücklich** gesetzt — nie über
die Spaltenvorgabe `default now()`, die sonst `gebucht_am` auf die
Transaktionsstartzeit legte.

Weiter:

- `050_kasse.sql` — die zwei Spalten, die drei neuen Bedingungen, die gelockerte
  Kommentarpflicht. Dazu **neu** `enum_has_labels('public', 'bargeld_typ',
  array['einlage', 'entnahme', 'trinkgeld'])`: Das heutige `has_type` (`:58-59`) prüft
  nur die Existenz und bewiese gar nichts darüber, ob das Modell angefasst wurde.
- `180_rpc_bargeld.sql` — neue Signatur per `has_function` mit sechselementiger
  Typliste plus `hasnt_function` auf die alte, Tresor sofort, Tresor nachgetragen,
  Zukunft → SK057, Tresor bei `einlage` → SK089, Tresorübergabe **ohne** Bemerkung
  geht durch.
- `193_rpc_bargeld_periode.sql` — die zwei neuen Schlüssel in der Zeilenform.
- `192_rpc_kassenabschluss_buchen.sql` — Ende zu Ende: Zwischenübergabe vor dem
  Abschluss, Differenz bleibt 0.
- `232_rpc_monatsabschluss_buchen.sql` — `schema_version` 2, beide Teilsummen, beide
  Hinweissätze ausgelöst und im sauberen Monat nicht.
- **neu `197_rpc_abschluss_bargeld.sql`** — Form, Rechte, Guard, Fenster. Die Nummer
  ist frei und schliesst an die Kassenabschluss-Familie an (190 Tabellen, 191 Soll,
  192 Buchen, 193 Bargeld-Periode, 194 Sicht, 195 Nachtrag, 196 Beteiligte).

Vitest: `src/data/bargeld.test.ts` (handgeschriebener `fakeClient`, kein `vi.mock` —
so hält es die Datei heute), `src/pages/Abschluss.dom.test.tsx` (`vi.mock` auf die
Datenmodule; beide Zeitwege, Warnkasten nur unterhalb von `zeitraumVon`,
Listenbeschriftung, Monatswarnung), `src/abschluss/Abschlussdetail.dom.test.tsx`,
`src/data/auswertung.test.ts` (**beide** Schemafassungen), `src/auswertung/csv.test.ts`,
`src/pages/druck/Druckseiten.dom.test.tsx`, `src/hilfe/inhalt.test.tsx`.

## 10. Reihenfolge

1. Feature-Branch `feat/tresoruebergabe`, Conventional Commits
2. Diesen Plan committen, bevor Code entsteht
3. **`191` zuerst**, Fall 8 und Fall 9, rot laufen lassen
4. `20260921090000_tresoruebergabe.sql` — **Reihenfolge in der Datei:**
   `alter table` (Spalten, Bedingungen) → `drop`/`add` der Kommentarpflicht in zwei
   Anweisungen → `grant select` → `create or replace private.abschluss_soll` → `drop` +
   `create` `bargeld_buchen` samt `comment on function` und Rechten →
   `create or replace public.bargeld_periode` → `create public.abschluss_bargeld`.
   Das `alter table` steht **vor** `abschluss_soll`: Die Funktion ist `language sql`
   und wird beim Anlegen geparst, sie braucht die Spalte schon
5. `20260921090100_rpc_monatsabschluss_tresoruebergabe.sql`
6. `npx supabase db push --linked --dry-run`, dann gegen dev
7. Die übrigen Testdateien, `npm run test:db` grün
8. `npm run db:abbild`, `npm run db:abgleich`
9. **`npm run types`** und mitcommitten; erst danach übersetzt `src/data/bargeld.ts`
10. Oberfläche und Vitest
11. `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:tools`,
    `npm run ts:veraltet`, `npm run text:umlaute`, `npm run vd:abgleich`
12. Dokumentation: Spezifikation 2.8, Verfahrensdokumentation, Runbook §7
13. Migration gegen prod **vor** dem Merge
14. Fast-Forward-Merge auf `main` ist das Deployment

**Die Lücke zwischen 13 und 14 ist scharf und gehört ins Runbook:** Der `drop` der
alten Signatur macht **jeden** Bargeldvorgang des alten Bündels unmöglich
(42883/PGRST202), nicht nur die Tresorübergabe. Ein Wrapper schiede aus (zwei
PostgREST-Kandidaten, 42725). Also Migration und Merge unmittelbar hintereinander und
**niemals während einer Veranstaltung**.

**Und der Schnitt endet nicht mit dem Merge.** Ein Tab, der das alte Bündel geladen
hat, ruft die Vier-Parameter-Fassung weiter, bis er neu lädt. Nach dem Merge am
App-Chunk der Live-Site messen, dass die neue Fassung ausgeliefert wird (nie am
Index-Chunk), und danach **jedes Gerät einmal neu laden**, bevor die nächste
Veranstaltung beginnt.

## 11. Verifikation

- `npm run test:db` — der Rundlauf in `191`: Eröffnung, Verkäufe, Zwischenübergabe,
  Zählung mit dem verbliebenen Geld, **Differenz null**. Das ist der Prüfstein
- `npm test`, `npm run typecheck`, `npm run lint`, `npm run text:umlaute`,
  `npm run ts:veraltet`, `npm run test:tools`, `npm run db:abgleich`,
  `npm run vd:abgleich`
- **Am Gerät gegen die Deploy-Vorschau** (baut gegen dev, dort darf verändernd getestet
  werden): Übergabe sofort buchen und sehen, dass der Abschluss danach eine Differenz
  von 0 zeigt; eine Übergabe mit Zeitpunkt vor dem Periodenbeginn nachtragen und sehen,
  dass der Warnkasten erscheint und der Soll sich **nicht** ändert; Monatsbericht
  erzeugen und beide Teilsummen prüfen
- Einen **alten** Monatsbericht (v1) öffnen und drucken — er muss unverändert rendern.
  Das ist die Gegenprobe zur neuen Versionsweiche

## 12. Bewusste Grenzen

- **Kein Empfänger, keine Quittung.** Ein vom Gebenden eingetragener Name belegt nichts
  (7.1, Vier-Augen-Prinzip). Als offener Punkt in §9 vermerkt
- **Keine Korrigierbarkeit** einer Zwischenübergabe; `korrektur_feld` bleibt dreiwertig.
  Eine falsche Übergabe wird über eine Einlage geheilt
- **Keine Rückholung aus dem Tresor** als eigener Vorgang
- **Alte Monatsberichte werden nicht rückwirkend richtig.** War eine frühere Entnahme in
  Wahrheit eine Übergabe, bleibt sie es nur im Kommentartext. Nicht heilbar und nicht
  erkennbar; das gehört dem Nutzer gesagt, bevor er Zahlen vergleicht
- **`coalesce(uebergeben_am, gebucht_am)` ist eine implizite Regel an zwei Stellen** —
  `private.abschluss_soll` und `public.abschluss_bargeld`. Wer später eine dritte
  Auswertung über `bargeld_bewegung` schreibt, fenstert naheliegend auf `gebucht_am`.
  Gegengewicht ist Fall 9 in `191` — deshalb wird dieser Test **zuerst** geschrieben

## 13. Nachtrag: wo die Umsetzung vom Plan abweicht

Drei Stellen, alle beim Bauen aufgefallen und hier festgehalten, damit Plan und
Wirklichkeit nicht auseinanderlaufen.

**Die Monatswarnung kommt nach dem Buchen, nicht als Rückfrage davor.** Abschnitt 6
sah vor: „Bei `warnung === 'monat_bereits_abgeschlossen'` eine Rückfrage vor dem
Buchen … Trotzdem buchen?" Das lässt sich nicht bauen, ohne zu raten. Ob für den
gewählten Monat ein Bericht vorliegt, weiss nur die Datenbank — die Policy
`monatsabschluss_lesen` (`20260903060000_inventur_monat.sql:224-226`) zeigt
`monatsabschluss` erst ab **Verwalter**, und buchen darf laut Entscheidung **jedes
aktive Konto**. Eine Rückfrage vorher müsste also entweder eine Leseberechtigung
verlangen, die der buchenden Person fehlt, oder auf Verdacht fragen. Umgesetzt ist
deshalb: Die Buchung geht durch (sperren wäre ohnehin falsch — das Geld ist wirklich
gegangen), und die Antwort trägt die Warnung, die die Seite als Hinweiskasten zeigt.
Der Warnkasten **vor** dem Buchen bleibt wie geplant, denn der hängt an
`periode.daten.zeitraumVon` und braucht keine fremde Leseberechtigung. F-57 und
Kapitel 3.5 der Verfahrensdokumentation sind entsprechend formuliert.

**Der Monatsbericht bekommt einen eigenen Abschnitt statt einer Zeile unter der
Abschlusstabelle.** Dort hing die Summe bisher im Zweig „es gibt Kassenabschlüsse"
(`MonatsabschlussDetail.tsx`, `DruckMonatsabschluss.tsx`) und verschwand ohne sie
ganz. Seit es Zwischenübergaben gibt, kann ein Monat Geld im Tresor haben, ohne dass
ein einziger Abschluss in ihm beginnt — die Zahl wäre dann unsichtbar gewesen.

**`180_rpc_bargeld.sql` setzt seither seine eigene Periode.** Die Marke
`nachtraeglich` entsteht aus dem Vergleich mit `private.abschluss_periode()`; ohne
eine gesetzte Eröffnung hinge der Fall daran, was eine Handabnahme in dev zuletzt
hinterlassen hat. Dieselbe Bauform wie in `193`, dazu ein geleerter und neu
gesetzter `monatsabschluss`, damit der Auslöser der Warnung ein **fester** Monat
(2020-01) ist und kein gleitendes Fenster, das in der ersten Nachtstunde eines
Monatsersten anders ausfiele.

## 14. Handabnahme

Stand 20.09.2026, 23:17: **Teil A ist durch, Teil B steht aus.**

### Der Zustand von prod, an dem die Erwartungen hängen

Rein lesend gemessen am 20.09.2026, 22:54:

| | |
| --- | --- |
| Laufender Zeitraum | seit **10.09.2026 22:53**, Anfangswechselgeld **13,00 €** |
| Bargeldvorgänge | **0** |
| Kassenabschlüsse | 1 — 10.09. 22:50–22:53, Soll 25,20 €, Ist 12,00 € |
| Monatsberichte | 1 — **2026-08, Fassung 1**, Summe der Tresorübergaben 0,00 €, **kein** Kassenabschluss darin |

Der Bericht 2026-08 ist der reale Prüffall für die Versionsweiche: Fassung 1,
und ohne Kassenabschluss im Monat — also genau der Zweig, in dem die alte
Fassung die Übergabesumme **gar nicht** zeigte.

### Teil A — nur lesen (erledigt, am iPhone gegen live)

In den Edge-Logs von prod zwischen 22:54 und 23:07 nachvollziehbar: fünf
erfolgreiche `rpc/abschluss_bargeld` und neun `rpc/bargeld_periode`, alle 200.

1. Hart neu laden.
2. Hilfe → Begriffe: „Zwischenübergabe" hinter „Übergabebetrag".
3. Hilfe → Karte „Abschluss": neuer Schritt, zwei neue Punkte unter „Worauf achten".
4. Abschluss-Seite: Knopf „Geld in den Tresor geben" neben „Bargeldvorgang buchen".
5. Dialog öffnen, **nicht buchen**: „Jetzt" vorgewählt; „Früher übergeben" zeigt das
   Feld „Übergeben am"; ein Zeitpunkt **vor** dem 10.09. 22:53 löst den Warnkasten
   aus, einer danach nicht (er hängt am Zeitpunkt, nicht am Umschalter). Abbrechen.
6. Verlauf → Abschluss vom 10.09. „Ansehen": neuer Abschnitt „Bargeld in diesem
   Zeitraum" mit Leersatz (prod hat null Vorgänge).
7. Monatsabschluss 2026-08 öffnen: Abschnitt „Tresorübergaben" mit 0,00 € / 0,00 €
   / 0,00 € und Leersatz; „Drucken" rendert; „Als CSV" enthält die zwei neuen
   `Gesamt`-Zeilen.

### Teil B — schreibend, und das bleibt stehen

**Gehört auf dev, nicht nach prod.** `bargeld_bewegung` ist eine der fünfzehn
unveränderlichen Tabellen (SK090): Ein Testvorgang lässt sich nicht löschen, auch
nicht als Admin. Und anders als der Kassenabschluss kennt ein Bargeldvorgang **kein
Anlassfeld** — das einzige dauerhafte Etikett wäre die Bemerkung.

1. Betrag eintragen, **Bemerkung leer lassen**, „Jetzt", buchen → geht durch (die
   gelockerte Kommentarpflicht). Liste: „An den Tresor", **keine** zweite Uhrzeit.
2. Abschliessen, das verbliebene Geld zählen → **Differenz 0,00 €**. Der Prüfstein.
3. Nachtrag mit Zeitpunkt vor dem Periodenbeginn → Warnkasten → buchen. Liste zeigt
   „übergeben am …" und die Marke „nachgetragen". Danach erneut abschliessen: Der
   Soll darf sich durch den Nachtrag **nicht** verändert haben.
4. Nachtrag in einen Monat mit Bericht → Hinweiskasten **nach** dem Buchen.
   **Nie in prod:** Er legte dort dauerhaft eine Übergabe an, die der unveränderliche
   Bericht jenes Monats nie enthält — genau der Zustand, vor dem die Warnung warnt.
