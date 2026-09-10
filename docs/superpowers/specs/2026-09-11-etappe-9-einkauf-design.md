# Etappe 9 — Einkauf und Bestellvorschlag (F-20, F-21, F-23, F-24)

Entwurf vom 11.09.2026. Verbindliche Anforderungsquelle bleibt
`spezifikation_scheunenkasse.md` in der Fassung 1.3; wo dieser Entwurf sie
präzisiert, wird sie in derselben Etappe nachgezogen — die betroffenen Stellen
stehen am Ende unter „Was die Spezifikation nachzieht".

## Warum diese Etappe klein ist

Das Fundament steht seit Etappe 3 und ist absichtlich ohne Schreibweg gebaut
worden. `supabase/migrations/20260903040000_einkauf.sql` legt `wareneingang`
und `wareneingang_position` an, samt Gebindegrösse als Schnappschuss, den beiden
aufgeschobenen Vollständigkeitstriggern (SK040, SK041), den Leserechten für
Verwalter und dem Index auf `lieferdatum`, der genau der Zugriffspfad von F-23
ist. Der Kopfkommentar der Datei nennt Etappe 9 namentlich: geschrieben werde
„in Etappe 9 durch eine security-definer-RPC mit Verwalter-Guard".

Zwei weitere Dinge liegen bereits richtig und wurden am 11.09.2026 nachgemessen:

- `public.bestand_typ` enthält den Wert `'wareneingang'` seit
  `20260903070000_bestand.sql:38-39`. **Kein `alter type` nötig.**
- Der Doppelbuchungsschutz der Bestandsseite existiert als
  `unique index bestand_bewegung_je_wareneingang_und_artikel`
  (`20260903070000_bestand.sql:110-111`), und `bestand_bewegung_richtung`
  verlangt für diesen Typ `menge > 0` (ebd. :87).

Zu bauen sind deshalb: eine Migration, ein Datenmodul, ein Feature-Ordner, zwei
Seiten und ein zusätzlicher Filter in einer vorhandenen Seite.

## Die fünf Entscheidungen, die diesem Entwurf vorausgehen

Alle fünf am 11.09.2026 vom Nutzer entschieden.

1. **Der Preis je Einheit wird kaufmännisch gerundet.** Ein Kasten mit 24
   Flaschen zu 10,00 € ergibt 41,666… Cent je Flasche; gespeichert werden 42.
   Die Spalte heisst laut ihrem eigenen Kommentar „letzter bekannter
   Einstandspreis je Einheit" — eine Schätzgrösse für den Rohertrag (F-62), keine
   Rechnungsposition. Der Beleg behält `preis_je_gebinde_cent` unverändert, es
   geht also nichts verloren. Gerechnet wird `round(x::numeric / y)`, **mit
   `::numeric`**: Postgres rundet `double precision` zur geraden Zahl und nicht
   kaufmännisch.
2. **Es gibt keinen Storno-Weg für Wareneingänge.** `wareneingang` und
   `wareneingang_position` stehen auf der Liste der fünfzehn unveränderlichen
   Tabellen (Spezifikation Abschnitt 7); SK090 weist `update` und `delete` auch
   gegenüber der eigenen `security definer`-Funktion ab. Ein Mengenfehler ist
   über `bestand_korrigieren` (F-31) heilbar — dafür gibt es die Zählkorrektur —,
   ein Preisfehler über `artikel_speichern`. Der falsche Beleg bleibt stehen, was
   N-09 ohnehin verlangt. Der hingenommene Preis: Er steht ungekennzeichnet in
   der Lieferungsliste, und wer Belege summiert, zählt ihn mit.
3. **Der Bestellvorschlag zeigt ungepflegte Artikel mit Hinweis statt Zahl.**
   `zielbestand` ist nicht nullbar, trägt aber die Vorgabe 0, und keine
   Bedingung erzwingt `zielbestand >= mindestbestand`. Ein knapper Artikel ohne
   gepflegtes Ziel erscheint deshalb in der Liste, aber ohne Bestellmenge — er
   ist knapp, das ist die wichtige Aussage, und sie darf nicht an einer
   ungepflegten Stammdatenspalte scheitern.
4. **Ein Navigationspunkt statt drei.** `/verwaltung/einkauf` trägt die
   Lieferungsliste, `/verwaltung/einkauf/neu` die Erfassung, und der
   Bestellvorschlag wird ein vierter Filter in der vorhandenen Bestandsansicht.
   Die Hauptnavigation trägt heute acht Punkte und schiebt am Handy bereits
   seitlich.
5. **Die Rechenregel des Bestellvorschlags lebt in Postgres**, als Sicht mit
   `security_invoker = true`. Sie ist damit per pgTAP messbar, auch in den
   unbequemen Fällen, und ein späterer Monatsbericht (F-64) setzt sie nicht ein
   zweites Mal um.

## Teil 1 — Die Migration

Eine Datei, `supabase/migrations/20260911040000_rpc_wareneingang_buchen.sql`.

### `public.wareneingang_buchen`

```
public.wareneingang_buchen(
  p_wareneingang_id uuid,
  p_lieferant_id    uuid,
  p_lieferdatum     date,
  p_positionen      jsonb
) returns jsonb
```

`language plpgsql`, `volatile`, `security definer`, `set search_path = ''`, alle
Objektnamen vollqualifiziert einschliesslich `pg_catalog.now()`. Am Dateiende
`revoke all … from public, anon` und `grant execute … to authenticated`, beide
mit voller Parametertypliste.

Die Reihenfolge der Anweisungen ist nicht frei, sondern folgt der Präzedenz aus
`20260904080000_rpc_bestand_korrigieren_anker.sql`:

1. **Guard, zweistufig, NULL zuerst.** `private.aktuelle_rolle()` ist `null` →
   SK001 mit dem repo-weit wörtlich gleichen Satz; `< 'verwalter'` → SK002 mit
   „Für das Buchen von Wareneingängen fehlt Ihnen die Berechtigung."
   Anschliessend `private.aktuelles_profil_id()` — Buchungen zeigen auf das
   Profil, nie auf `auth.uid()`.
2. **Kennung, in eigener Anweisung.** `p_wareneingang_id is null` → SK042.
   `on conflict (id) do nothing` fängt diesen Fall nicht: Postgres prüft NOT NULL,
   bevor der Konfliktpfad zum Zug kommt, und heraus käme ein englisches 23502.
3. **Form der Nutzlast**, jede Bedingung als eigene Anweisung, weil SQL für
   `and`/`or` keine Auswertungsreihenfolge zusichert und
   `jsonb_array_length()` auf einem Objekt mit 22023 abbräche:
   kein Array oder `null` → SK042; leer → SK042; mehr als 100 Positionen →
   SK042. Danach **eine** `exists`-Prüfung über alle Elemente auf
   `artikel_id` (UUID-Muster, `!~*`), `anzahl_gebinde` (`^[1-9][0-9]{0,3}$`,
   also 1 bis 9999) und `preis_je_gebinde_cent` (`^[0-9]{1,7}$` — 0 ist ein
   zulässiger Preis, etwa bei einer Gutschrift). Jeder Feldvergleich steht als
   `coalesce(e ->> 'k', '')`, weil ein fehlender Schlüssel als `NULL` ankäme und
   `NULL !~ …` wieder `NULL` ergibt — die Zeile fiele aus der Auswahl und der
   Auftrag schlüpfte durch.
4. **Doppelter Artikel** wird abgewiesen (nicht zusammengefasst): 
   `count(distinct (e ->> 'artikel_id')::uuid) <> jsonb_array_length(p_positionen)`
   → SK042. Geprüft wird auf dem **gecasteten** Wert, nie auf dem Rohtext: die
   Musterprüfung ist fallunabhängig, als Text wären `…7a` und `…7A` zwei Werte,
   als `uuid` einer, und der eindeutige Index `wareneingang_position_eindeutig`
   käme sonst als rohes 23505 heraus.
5. **Summe.** `sum((e->>'anzahl_gebinde')::bigint * (e->>'preis_je_gebinde_cent')::bigint)`
   in `bigint`, dann die Schranke `> 100000000` (eine Million Euro) → SK046,
   **vor** dem Cast auf `integer`. Sonst käme der Überlauf als englisches 22003
   aus dem Insert.
6. **Der schnelle Idempotenzweg — und er steht hier, nicht später.**

   ```
   select w.id, w.summe_cent into v_bestehend from public.wareneingang w
    where w.id = p_wareneingang_id;
   if found then return <Antwort aus v_bestehend mit bereits_gebucht = true>; end if;
   ```

   Die Regel des Hauses lautet: **der Anker rückt vor jede Datenprüfung** und
   steht unmittelbar hinter den Formprüfungen, die keine Zeile lesen. Für
   `bestand_korrigieren` genügte dafür der sichere Weg allein — sein Kopfsatz
   trägt keinen Fremdschlüssel, der sich zwischen zwei Versuchen ändern könnte.
   Der Wareneingang trägt einen: `lieferant_id`. Damit ist er in der Lage von
   `kassieren`, und er bekommt dessen Lösung, den zusätzlichen schnellen Weg.

   Ohne ihn: Ein Verwalter bucht, die Verbindung stirbt nach dem Commit,
   jemand deaktiviert inzwischen den Lieferanten, der Client wiederholt — und
   bekommt SK044 statt `bereits_gebucht = true`. Er hielte das für eine
   dauerhafte Ablehnung, der Verwalter tippte den Beleg unter neuer Kennung
   erneut ein, und der Bestand stünde doppelt. Das ist wörtlich die Gefahr, die
   `20260904080000_rpc_bestand_korrigieren_anker.sql:24-35` an seinem Vorgänger
   nachgebessert hat. Wie dort wird auch hier kein Eigentum geprüft: Ein Beleg,
   dessen Kennung der Aufrufer besitzt, gehört zu seinem Vorgang.

   Der sichere Weg (Schritt 8) bleibt trotzdem — er fängt den echten Wettlauf,
   den der schnelle Weg nicht sehen kann.
7. **Lieferant und Datum.** `public.lieferant` mit der genannten Kennung und
   `aktiv` → sonst SK044. Für das Datum gilt, mit
   `v_heute := (pg_catalog.now() at time zone 'Europe/Berlin')::date`:
   `p_lieferdatum is null or p_lieferdatum > v_heute or
   p_lieferdatum < v_heute - interval '1 year'` → SK045. Ein Lieferschein nennt
   einen vergangenen Tag oder heute; ein Tippfehler im Jahr wäre sonst still.
8. **Der sichere Weg.** Er fängt, was der schnelle nicht sehen kann: den
   Zwilling, der gerade gleichzeitig läuft.

   ```
   insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
   values (p_wareneingang_id, p_lieferant_id, v_profil, p_lieferdatum, v_summe)
   on conflict (id) do nothing;
   get diagnostics v_zeilen = row_count;
   if v_zeilen = 0 then
     select … into v_bestehend from public.wareneingang where id = p_wareneingang_id;
     if not found then raise … SK047; end if;
     return <Antwort aus v_bestehend mit bereits_gebucht = true>;
   end if;
   ```

   `do nothing` wartet auf einen gleichzeitigen Zwilling und sieht ihn danach —
   anders als select-dann-insert. Der `if not found`-Ast ist kein Beiwerk: ohne
   ihn trüge die Antwort lauter `null` bei `bereits_gebucht = true`, und der
   Client löschte laut Vertrag seinen lokalen Beleg.
9. **Positionen als Schleife**, `order by (e ->> 'artikel_id')::uuid`. Ein
   Mehrzeilen-Insert scheidet aus: die Reihenfolge, in der Zeilentrigger feuern,
   ist dort Konvention und keine Zusage. Je Position, in dieser Folge:

   - **Eine Anweisung für Existenz, Aktivität, Schnappschuss und Sperre:**

     ```
     update public.artikel a
        set einkaufspreis_cent = round(v_preis_je_gebinde::numeric / a.gebinde_groesse)
      where a.id = v_artikel_id and a.aktiv
     returning a.gebinde_groesse into v_gebinde_groesse;
     if not found then raise … SK043; end if;
     ```

     Das ist die Fortschreibung aus F-21 und zugleich die Existenzprüfung. Der
     Alternativweg wäre `perform … for key share` mit anschliessendem `update`
     — zwei Anweisungen, zwei Sperrstufen auf derselben Zeile und die Ordnung
     Artikel → Bestand → Artikel. Eine Anweisung ist die klarere Fassung
     derselben Sache, und `for no key update` lässt jeden gleichzeitigen
     Verkauf durch, weil `kassieren` auf `artikel` gar keine Sperre nimmt. Die
     Sperrfolge des Hauses — Artikelzeile zuerst, Bestandszeile danach — bleibt
     damit gewahrt. `gebinde_groesse` im `set`-Ausdruck ist der **alte** Wert
     der Zeile, wie `returning` ihn zurückgibt; `artikel` steht nicht auf der
     Unveränderlichkeitsliste, und `artikel_geaendert_am` schreibt
     `geaendert_am` von selbst fort.
   - `insert into public.wareneingang_position (…, gebinde_groesse, …)` mit
     `v_gebinde_groesse` als **Schnappschuss** (F-21).
   - `insert into public.bestand_bewegung (artikel_id, menge, typ,
     wareneingang_id, nutzer_id)` mit `typ = 'wareneingang'` und
     `menge = anzahl_gebinde * v_gebinde_groesse`. Die Bestandszeile fasst die
     RPC nie an — `public.artikel_bestand` schreibt ausschliesslich der Trigger
     `private.fuehre_artikel_bestand_fort()`, und genau dieser Trigger nimmt die
     Zeilensperre.
10. **Rückgabe**, ein einziges `jsonb_build_object` mit vier Schlüsseln:
   `'wareneingang_id'` (uuid), `'bereits_gebucht'` (boolean), `'summe_cent'`
   (integer) und `'positionen'` — die **Anzahl** gebuchter Positionen als
   Ganzzahl, nicht die Positionen selbst; der Client hat sie schon und braucht
   nur die Bestätigung, wie viele angekommen sind. Genau das, was er für
   Anzeige und Aufräumen braucht, nicht mehr. Auf dem Wiederholungspfad kommen
   alle Werte aus der **gespeicherten** Zeile, nie aus lokalen Variablen —
   `'positionen'` also als `count(*)` über `wareneingang_position`.

Die beiden aufgeschobenen Trigger aus `einkauf.sql` feuern erst beim Commit und
sind aus der Funktion heraus nicht zu fangen. Praktische Folge: `summe_cent` am
Kopf **muss** die aus den Positionen gerechnete Summe sein und vor dem
Kopf-Insert feststehen. Genau deshalb steht Schritt 5 vor Schritt 7.

### Fehlercodes

Aus dem für den Einkauf reservierten Vorrat SK042–SK049
(Spezifikation Abschnitt 7.2, Reservierungsregel am Tabellenende), nach der
Sparregel des Hauses: ein Code je Sachgruppe, mehrere Sätze — SK052 trägt zwei,
SK070 kommt fünfunddreissigmal vor.

| Code | Sachgruppe |
| --- | --- |
| SK042 | Der Auftrag ist unbrauchbar: Form, Anzahl, Preis, Artikelkennung, fehlende Belegkennung, doppelter Artikel |
| SK043 | Ein genannter Artikel ist unbekannt oder deaktiviert |
| SK044 | Der Lieferant ist unbekannt oder deaktiviert |
| SK045 | Das Lieferdatum ist unplausibel |
| SK046 | Die Belegsumme ist unplausibel hoch |
| SK047 | Der Beleg ist gleichzeitig entstanden, war danach aber nicht lesbar |

SK048 und SK049 bleiben frei. SK040 und SK041 bleiben, was sie sind: die
aufgeschobenen Trigger, die keine Rolle kennen und erst beim Commit fallen.

Jede `raise exception` formuliert einen deutschen, am Tresen verständlichen
Satz mit echten Umlauten und typografischem Schlusszeichen; kein Euro-Betrag im
Text, weil die Formatierung von Geld in die Oberfläche gehört.

### `public.v_bestellvorschlag`

```sql
create view public.v_bestellvorschlag with (security_invoker = true) as
  select a.id as artikel_id, …, ab.menge as bestand,
         a.mindestbestand, a.zielbestand, a.gebinde_groesse,
         (a.zielbestand > a.mindestbestand) as stammdaten_gepflegt,
         case when a.zielbestand > a.mindestbestand
              then ceil((a.zielbestand - ab.menge)::numeric / a.gebinde_groesse)::integer
         end as bestellmenge_gebinde
    from public.artikel a
    join public.artikel_bestand ab on ab.artikel_id = a.id
   where a.aktiv and ab.menge < a.mindestbestand;
```

`security_invoker = true` ist Pflicht — ohne das liefe die Sicht mit den Rechten
ihres Eigentümers und umginge RLS still. Sie liest ausschliesslich Spalten, die
`authenticated` ohnehin lesen darf; `einkaufspreis_cent` kommt nicht vor, und
ein Bestellwert wird bewusst nicht ausgewiesen (F-24 verlangt Mengen).
`bestellmenge_gebinde` ist `null`, wenn die Stammdaten nicht taugen — die
Oberfläche zeigt dort den Hinweis statt einer Zahl.

**Eine Sicht erbt keine Rechte**, deshalb ausdrücklich
`grant select on public.v_bestellvorschlag to authenticated;` — dieselbe Zeile
mit derselben Begründung wie an `v_kassenabschluss_stand`
(`20260911010000_v_kassenabschluss_stand.sql:79-81`). `anon` bekommt nichts, und
`211` sichert beides zu, das positive wie das verneinende.

## Teil 2 — Client

### `src/einkauf/`

Ein neuer Feature-Ordner neben `src/kasse/`, `src/bons/` und `src/abschluss/`,
mit `typen.ts` (`Wareneingang`, `WareneingangPosition`, `Bestellzeile`,
`LieferungsFilter`) und `positionenReducer.ts`. Die Erfassungsmaske führt eine
wachsende Positionsliste mit Hinzufügen, Entfernen und Mengenänderung; für genau
diese Sorte Zustandslogik existiert `src/kasse/bonReducer.ts` als Präzedenz:
rein, getrennt vom JSX, einzeln testbar. `src/data/wareneingang.ts` bezieht die
Typen per `import type` — ein seitlicher Import, den der Übersetzer restlos
entfernt; ein Laufzeitwert geht diesen Weg nicht.

`CLAUDE.md` wird nachgezogen, weil die Schichtungsregel die Feature-Ordner
namentlich aufzählt.

### `src/data/wareneingang.ts`

Gebaut nach `src/data/kassenabschluss.ts` — der einzigen Datei, die alle drei
nötigen Bauteile zugleich zeigt. Der Client wird übergeben, nie importiert.

- **`bucheWareneingang(client, …)`** ruft `client.rpc('wareneingang_buchen', …)`
  mit snake_case-Parameternamen und snake_case-Schlüsseln **auch innerhalb** des
  Positions-Arrays, weil die Funktion sie per `e ->> 'artikel_id'` liest. Args
  über `satisfies Record<keyof Args, unknown>` plus `as unknown as Args`; kein
  `?? undefined`, weil PostgREST die Funktion über die Argumentnamen sucht und
  ein weggelassener Parameter gar keine träfe (42883). Der jsonb-Rückgabewert
  ist im generierten Typ nur `Json`, also ein handgeführtes Roh-Interface mit
  einem Kommentar, der die Migrationszeilen aller Rückgabezweige zitiert, und
  `data as unknown as X`. SK-Codes werden **nie** übersetzt; ihre Sätze zeigt
  der Client unverändert.
- **`ladeLieferungen(client, filter)`** mit ausgeschriebener Spaltenkonstante,
  `.order('lieferdatum', { ascending: false })` plus Zweitschlüssel für eine
  totale Ordnung, und den drei Filtern aus F-23: Zeitraum über `.gte`/`.lte` auf
  `lieferdatum`, Lieferant über `.eq`, Artikel über
  `wareneingang_position!inner(artikel_id)` nach dem Muster aus
  `artikel.ts:232-234`. **Das ist ein neues Muster**: einen Zeitraumfilter gibt
  es in `src/data` bisher nirgends. Zulässig ist er hier, weil `lieferdatum` ein
  `date` ist — die Regel aus N-07 richtet sich gegen im Browser gerechnete
  Auswertungszeiträume, und ein vom Nutzer eingegebener Kalendertag ist keiner.
- **`ladeBestellvorschlag(client)`** liest die Sicht.

Die Liste zeigt den Namen der buchenden Person **nicht**: eine Einbettung
`nutzer_profil(anzeigename)` liefert für fremde Zeilen still `null` statt eines
Fehlers, der ehrliche Weg wäre eine eigene RPC, und F-23 verlangt den Namen
nicht.

Postgres-Codes werden pro Aufrufstelle übersetzt, nie global; `zuAppError(error,
status)` bekommt den Status immer mit, weil er der Träger der Klassifikation ist.

### Seiten

**`/verwaltung/einkauf`** — die gefilterte Lieferungsliste, gebaut nach
`Bons.tsx`: Der Filterzustand steht **neben** `useAsync` und nicht in dessen
Abhängigkeitsliste; umgeschaltet wird über `neuLaden()`, sonst fällt die
stehende Liste beim Umschalten in den Ladezustand. Zwei unterschiedliche
Leerzustände — „noch nichts gebucht" mit der Handlung daneben und „der Filter
lässt nichts übrig" —, weil sie verschiedene nächste Handgriffe verlangen. Die
Tabelle schreibt ihre ARIA-Rollen aus, wie jede Liste des Hauses, und trägt
`data-label` je Zelle für die Kartenansicht unter 48rem.

**`/verwaltung/einkauf/neu`** — die Erfassung, formal nach `Zaehlung.tsx`:

- Die Vorgangskennung entsteht aus `neueKennung()` beim **Öffnen** der Maske und
  bleibt danach unverändert. Die Zählmaske erneuert sie nach einem Fehler mit
  geänderter Eingabe, weil `bestand_korrigieren` eine Differenz bucht; der
  Wareneingang bucht absolut wie die Kasse, und dort bleibt sie.
- Keine Vorprüfung der Positionen im Client. Leere Liste, unzulässige Menge,
  doppelter oder unbekannter Artikel prüft die RPC und antwortet mit deutschem
  Satz; eine zweite Prüfung wäre eine zweite Umsetzung derselben Regel.
- Der Sperrgrund steht als eigener Absatz mit `role="status"` und hängt über
  `aria-describedby` am Knopf — nicht als `disabled`, das im selben Zug den
  Fokus verlöre.
- Beträge kommen über `<Geldfeld>` herein und über `<Betrag cent={} />` heraus.
- Das Auswahlfeld für den Lieferanten zeigt **alle** Einträge, auch inaktive,
  mit Rücklage der zuletzt geladenen Auswahl — sonst hat das Feld nach einem
  Ladefehler null Optionen.

**`Bestand.tsx`** bekommt den vierten Filter „Bestellvorschlag" neben
`alle / knapp / negativ`, mit eigener Bestellmengen-Spalte, eigenem Leersatz und
`aria-pressed` wie die drei vorhandenen. Er ist der einzige Filter, der eine
zweite Quelle liest; sichtbar ist er nur für Verwalter und Admin, hergeleitet
über `hatMindestensRolle` — Bequemlichkeit, keine Sicherheitsgrenze, denn die
Mengen sind für jeden Angemeldeten ohnehin lesbar.

## Teil 3 — Tests, zuerst geschrieben

### pgTAP

`210_rpc_wareneingang_buchen.sql` und `211_v_bestellvorschlag.sql`, nach dem
Zehnerschritt je RPC mit Unternummer, wie 191 bis 196 es vormachen.

Beide brauchen die Leer-Präambel **je Triggername** für `wareneingang` und
`wareneingang_position`. `disable trigger user` scheidet aus: An `wareneingang`
hängen neben dem Unveränderlichkeitstrigger **zwei aufgeschobene
Bedingungstrigger**, und die Datei prüfte danach gegen eine schwächere Datenbank
als die echte.

Jeder RPC-Aufruf steht im `DO`-Block mit `exception`-Zweig, auch die
Erfolgsfälle. Ein nackter Aufruf risse die Transaktion der ganzen Datei mit
sich — genau das ist am 10.09.2026 in `100_rpc_kassieren.sql` passiert und hat
63 Zusicherungen auf einmal gekostet. Literale UUIDs in den `DO`-Blöcken, weil
ein Nachschlag in `pg_temp` unter `set local role authenticated` mit 42501
scheiterte, also an etwas anderem als der geprüften Sache.

Gemessen wird:

- `has_function`, `prosecdef`, `search_path = ''`, `has_function_privilege` für
  `authenticated` und **verneinend** für `anon`.
- Der Guard in zwei Stufen: `benutzer` → SK002, Verwalter mit `aktiv = false` →
  SK001. Bernd wird dafür in dieser Datei auf `verwalter` **und** inaktiv
  gesetzt; jede pgTAP-Datei ist ihre eigene Transaktion, die Beförderung aus 150
  ist mit deren `rollback` verschwunden.
- Jeder Auftragsfehler einzeln: fehlende Kennung, kein Array, leer, Obergrenze,
  unzulässige Anzahl, unzulässiger Preis, doppelter Artikel — je mit dem
  erwarteten Code.
- Idempotenz am echten zweiten Aufruf: **genau ein** Beleg, **genau eine**
  Bestandsbewegung, `bereits_gebucht = true`, und die Antwort trägt die
  gespeicherten Werte.
- Die Bestandsfortschreibung über `artikel_bestand.menge` — der Zähler ist die
  Zusicherung, nicht die Bewegung.
- Die Rundung an einem Fall **mit Rest** (24 Flaschen zu 1000 Cent → 42) und
  einem ohne.
- Der Schnappschuss: Gebindegrösse am Beleg bleibt stehen, wenn der Artikel
  später eine andere bekommt.
- Verneinend, und das ist die tragende Zusicherung: `authenticated` hat auf
  beiden Tabellen weiterhin kein `insert`. Gemessen mit
  `has_any_column_privilege`, nicht `has_table_privilege` — letzteres meldet bei
  den spaltenweisen Grants dieses Projekts `false` und bewiese nichts.

Für `211`: die Vorschlagsmenge bei aufgehendem und bei nicht aufgehendem Rest,
`gebinde_groesse = 1`, ein Artikel mit `zielbestand <= mindestbestand`
(`bestellmenge_gebinde is null`, `stammdaten_gepflegt = false`), ein
deaktivierter Artikel (fehlt), ein Artikel genau auf dem Mindestbestand (fehlt,
denn die Bedingung ist `<`), und `security_invoker` über `reloptions`.

### Vitest

- `src/data/wareneingang.test.ts` mit eigenem aufzeichnendem `fakeClient`, der
  Tabellenname, **ausgeschriebene** Spaltenliste, `order`-Aufrufe, `rpcName` und
  das vollständige `rpcArgs`-Objekt mitschreibt — und die **Abwesenheit** eines
  Filters über ein leeres `eqAufrufe` misst. Ein `select('*')` fällt so sofort
  auf, ein vertauschter Argumentname ebenso.
- `src/einkauf/positionenReducer.test.ts`.
- `src/pages/verwaltung/Einkauf.dom.test.tsx` und
  `EinkaufNeu.dom.test.tsx`. Der Rahmen (MemoryRouter, SitzungKontext) wird nur
  gebaut, wo die Seite ihn wirklich braucht; ein Rahmen zu viel ist eine
  Behauptung über Abhängigkeiten, die es nicht gibt.
- Erweiterung von `src/pages/Bestand.dom.test.tsx` um den vierten Filter.

Die Endung entscheidet über das Vitest-Projekt: eine Komponentendatei ohne
`.dom.` im Namen landet im node-Projekt, und eine Datei, die in kein
include-Muster passt, läuft ohne jede Meldung nie.

## Was die Spezifikation nachzieht

1. **F-24** bekommt zwei Sätze. Erstens zum ungepflegten Zielbestand: Ein
   Artikel unter Mindestbestand ohne brauchbares Ziel erscheint ohne
   Bestellmenge, statt aus der Liste zu fallen. Zweitens zur Auswahl selbst:
   F-24 sagt heute „alle Artikel unter Mindestbestand", die Sicht filtert auf
   `aktiv`. Das ist eine Lesart und keine Aussage der Spezifikation — ein
   deaktivierter Artikel wird nicht nachbestellt —, und sie gehört
   hingeschrieben.
2. **Abschnitt 4.3** bekommt einen Satz dazu, dass ein Wareneingang nach dem
   Buchen unveränderlich ist und eine Fehlbuchung über Bestandskorrektur und
   Artikelpflege geheilt wird, nicht über einen Gegenbeleg.
3. **Abschnitt 7.2** bekommt die sechs neuen Fehlercodes SK042 bis SK047.
4. **F-21** bekommt die Rundungsregel: kaufmännisch, auf ganze Cent je Einheit.

## Was nicht gebaut wird

- Kein Storno- oder Korrekturweg für Wareneingänge (Entscheidung 2).
- Kein Trigger, der `anzahl_gebinde * gebinde_groesse` gegen die
  Bestandsbewegung wacht. SK041 wacht über die Belegsumme; für die Bestandsseite
  gibt es den vorhandenen eindeutigen Index als Doppelbuchungsschutz.
- Kein `alter type` — `'wareneingang'` steht seit Etappe 3 im Enum.
- Kein Bestellwert in Geld im Vorschlag; F-24 verlangt Mengen, und
  `einkaufspreis_cent` trägt für niemanden ein Leserecht.
- Keine Gruppierung des Vorschlags nach Lieferant und keine Druckansicht; beides
  gehört zu den Auswertungen der späteren Etappen.
- Nichts aus Option B (Offlinepuffer, Verbindungsanzeige, Realtime) und nichts
  aus den Etappen 10 bis 13.
