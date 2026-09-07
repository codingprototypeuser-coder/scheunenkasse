# Etappe 5 — Die Kasse

Stand: 05.09.2026, adversarisch gegengeprüft in zwei Runden am 06.09.2026 · Grundlage:
`spezifikation_scheunenkasse.md` v0.9 (wird mit dieser Etappe v1.0), Umsetzungsplan E5
(F-10 bis F-12, F-15 Basis, F-16, N-01) · Voraussetzung: Etappe 4 mit beiden Nachlesen ist
auf `main` und in prod (Merge a946d9e, prod 25 Migrationen).

## Zweck

Etappe 5 macht die Anwendung zum ersten Mal nützlich: Eine Tresenkraft tippt Getränke an,
sieht die Summe, kassiert und bekommt eine Bonnummer. Alles, was dafür in der Datenbank
nötig ist, steht seit Etappe 3 — `kassieren` als idempotente `security definer`-Funktion,
die Preisauflösung, die Buchungstabellen ohne Schreibrecht. Diese Etappe baut deshalb
**ausschließlich Oberfläche und Datenschicht**; sie bringt keine Migration und keine neue
Datenbankfunktion. Jede Stelle, an der sie eine gebraucht hätte, steht unten mit dem
Grund, warum nicht.

Das Abnahmekriterium dieser Etappe, abgeleitet aus dem E3-Kriterium des Gesamtplans
(„derselbe Aufruf mit derselben UUID zweimal erzeugt genau einen Bon") und diesmal vom
Client aus geprüft: Derselbe Bon zweimal abgeschickt — die Antwort des ersten Versuchs
geht verloren, „Bon erneut senden" — ergibt **genau einen** Bon mit **einer** Bonnummer,
der Bestand fällt **einmal**, und die Kasse zeigt die Nummer des ersten Versuchs.

Dazu der Kern des Abnahmedrehbuchs: 3 × Pils + 1 × Cola = 8,50 €, gegeben 10,00 € →
Rückgeld 1,50 €, Bestand fällt exakt.

## Entscheidungen dieser Sitzung

| Frage | Entscheidung |
| --- | --- |
| Reihenfolge | **Erst Etappe 5 entwerfen.** Der erste prod-Admin (Runbook 1.4) bleibt ein Dashboard-Handgriff, der unabhängig davon jederzeit geht. |
| Umfang der Sitzung | **Nur Entwurf und Plan**, gebaut wird in der nächsten Sitzung. |
| Visuelle Richtung | **Layout aus dem Canvas, Stil offen.** Alle drei Richtungen (A Werkbank, B Scheune, C Signal) zeigen denselben Aufbau; der wird zum Layout, samt der Maße aus der Canvas-Anmerkung (Kachel mindestens 96 px, Schaltfläche mindestens 52 px). Farben, Schriften und Kanten bleiben Platzhalter-Tokens in `src/index.css`. |
| Preisliste | **Nur Anzeige der Standardliste** (F-15 Basis). Sonderlisten, Zeitfenster und der manuelle Wechsel sind Etappe 10, ebenso die RPC, die die aufgelöste Liste liefert. |
| iOS-Tastatur (R121) | **Bleibt so**, vom Nutzer bei der Freigabe der Nachlese 2 bestätigt. |
| Buchungsablauf | **Bestätigungsschritt mit Gegeben und Rückgeld.** „Kassieren" öffnet den Dialog „Bezahlen", erst „Buchen" schickt den Bon. Ein Tipp mehr je Bon, dafür ein Moment zum Prüfen — in dieser Etappe gibt es noch keinen Storno, ein Fehlgriff stünde bis Etappe 6 unkorrigierbar im Kassenbuch. |
| Kachel ohne Verkaufspreis | **Zeigen, gesperrt, mit Satz.** Ein aktiver Artikel ohne Preis (R54) steht gedämpft in seiner Kategorie mit „Kein Preis hinterlegt" und ist nicht antippbar. Niemand rätselt, wo das Getränk geblieben ist. |
| Preise im offenen Bon | **Der Server entscheidet beim Buchen, die Kasse bestätigt neu.** Der Bon zeigt die Preise vom Antippen und rechnet nie still um; beim Buchen gehen Preisliste und Summe als Behauptung mit; weicht der Server ab (SK013, wenn die Preisliste nicht mehr gilt, SK012, wenn die Summe abweicht), zeigt die Kasse die neuen Preise und verlangt eine erneute Bestätigung. F-11/F-15 werden dafür präzisiert (siehe „Spezifikation v1.0"). |
| Architektur | **Reiner Bon-Kern plus `useAsync`.** Kein Store, kein Context für Daten: Die Seite lädt alles in einem `useAsync`, hält den Bon per `useReducer` über reine Funktionen und reicht Artikel und Preise als Props an die Kacheln. Etappe 7 tauscht die Quelle (Realtime) und hängt den Puffer vor die Datenfunktion. |
| Verkaufszeitpunkt | **Helfer `geraetezeitJetzt()` in `src/lib/datetime.ts`**, die einzige erlaubte Stelle für `new Date().toISOString()` — ein voller Zeitstempel der Gerätezeit, kein Datumsschnitt. Der Startprompt sagt „kein toISOString()"; gemeint ist die Regel aus CLAUDE.md (Datumsschnitt, Zeiträume im Browser), und dieser Helfer ist die eine, vom Nutzer entschiedene Ausnahme. |

**Warum kein Store und kein Context für Daten, obwohl der Gesamtplan sie vorsieht:** Der
Gesamtplan begründet die drei Zustandsebenen mit Realtime — „jedes Realtime-Ereignis würde
das ganze Raster neu rendern". Realtime ist Etappe 7. Heute lädt die Kasse beim Öffnen und
nach jeder Buchung, und dafür ist `useAsync` mit `laedtNach` die Hausform, die drei
Nachlesen lang geschärft wurde (R61, R85, R127, R130). Ein Store ohne Verbraucher wäre
Gerüst; die Kacheln lesen den Bestand aus einer Liste, die heute aus `useAsync` kommt und
morgen aus einem Kanal. Die Grenze, die Etappe 7 braucht, ist damit gezogen: Kacheln
kennen keine Datenquelle. (Den einen Kontext, den die Etappe doch braucht — die
Navigationssperre — trägt kein Datum, sondern einen Satz; siehe „Buchen".)

**Der Gesamtplan ist an einer Stelle überholt**, wie a946d9e es für den Nachlese-Plan
festhält: Sein Absatz zur Kasse („Wechselt zwischenzeitlich die Liste, behält der Bon
seine Preise") ist durch F-45, den Buchungsvertrag 7.3 und die Entscheidung oben
überstimmt. Etappe 10 baut auf v1.0, nicht auf dem Gesamtplan.

## Was die Kasse aus den Nachlesen übernimmt

Die Punkte, die der Startprompt ausdrücklich verlangt, mit der Stelle im Entwurf:

- **Artikel ohne Verkaufspreis** (N3/R54, `kassieren` wirft SK021): die gesperrte Kachel
  (Abschnitt „Kacheln und Suche") und der Fehlerweg 4, falls ein Preis zwischen Antippen
  und Buchen verschwindet.
- **„Artikel verschwunden"** (R60, rohes `23503`): Fehlerweg 3 — eigener Satz in
  `data/kasse.ts`, Nachladen, Positionen des fehlenden Artikels fallen mit Satz heraus.
- **Mengenfelder als `<Ganzzahlfeld>`** (R99/R122): das Mengenfeld im Bon-Bereich, Leser
  `leseMenge` in `src/kasse/menge.ts` (Trim, `leseGanzzahl`, Grenze 1 bis 999) mit einem neuen
  Satz `ganzzahlBereichSatz(von, bis)` in `src/lib/ganzzahl.ts` neben `ganzzahlAbSatz`; das
  Formular des Bezahlen-Dialogs mit `noValidate`.
- **Nachladen ohne Abbau** (R61/R85/R127/R130): Abschnitt „Nachladen". **R100 hat an der
  Kasse keinen Gegenstand** — es gibt kein Formular, das aus einer alten Zeile öffnet;
  Antippen während `laedtNach` ist unschädlich, weil der Server beim Buchen entscheidet.
  Nur „Kasse neu laden" liest `laedtNach` (R85, Muster `Bestand.tsx`).
- **Knöpfe, die den Fokus tragen, nie `disabled`** (R46/R84/R87): „Kassieren" und
  „Verwerfen" bleiben bei leerem Bon im Baum mit `aria-disabled`; während des Buchens
  `aria-busy`. Eingabefelder dagegen werden mit `disabled` gesperrt (R48/R86), sie
  bekommen keinen Fokus zurück. **Späte Ergebnisse** (R79): siehe „Buchen — die Antwort
  ist eine Tatsache". **Kein stiller Rückweg** (R101): jeder Zweig setzt Zustand oder
  ruft `console.warn` mit Satz und Fehlerobjekt.
- **Geparkt aus der Nachlese 2, hier fällig:** R133 (die zweite Grenzprüfung in
  `speichern()` der Artikelmaske für Gebindegröße und Mindestbestand ist ungemessen)
  gehört zur Aufgabe, die das Geldfeld aus `Artikel.tsx` herauszieht — sie fasst die
  Datei und ihren Test ohnehin an; je fünf Zeilen nach dem Muster des Zielbestand-Falls.

Ein Punkt aus den Nachlesen wird ausdrücklich **nicht** übernommen, und das ist die
wichtigste Zeile dieses Entwurfs: **„Kennung je Versuch" (R38/R43) gilt für die Kasse
nicht.** Die Zählmaske darf nach einer Änderung eine neue Kennung ziehen, weil
`bestand_korrigieren` die Differenz zum laufenden Bestand bucht — eine Wiederholung
derselben Zahlen unter neuer Kennung ergibt Differenz 0. `kassieren` bucht **absolut**
(`bestand_bewegung.menge = - v_pos.menge`, `20260903100000_rpc_kassieren.sql:409-410`).
Eine neue Kennung nach einer verlorenen Antwort ergäbe einen zweiten Bon und einen
doppelten Bestandsabgang. Die Kasse hält die Kennung deshalb stabil, friert den ganzen
Auftrag beim ersten „Buchen" ein und sperrt den Bon, solange ein Versuch läuft oder ohne
Antwort ist (Abschnitt „Der Bon-Kern" und „Buchen").

## Datenbankvertrag, den die Kasse nutzt

Keine Migration. Was hier steht, ist der Vertrag aus Etappe 3, so wie ihn die Kasse
tatsächlich anspricht — nachgelesen, nicht aus 7.3 abgeschrieben.

### `public.kassieren(...)`

`security definer`, `set search_path = ''`, Guard als erste Anweisung (nur „aktives
Profil", jede Rolle darf kassieren), `revoke all … from public, anon`, `grant execute` an
`authenticated`. Die Signatur in `20260903100000_rpc_kassieren.sql:63-69`:

```
kassieren(
  p_bon_id               uuid,                    -- vom Client; trägt die Idempotenz
  p_positionen           jsonb,                   -- [{"artikel_id": uuid, "menge": 1..999}], höchstens 100 Einträge
  p_kassiert_am          timestamptz,             -- Gerätezeit; höchstens 5 min voraus, 7 Tage zurück (SK030)
  p_preisliste_id        uuid    default null,    -- Behauptung: SK013, wenn sie nicht gilt
  p_erwartete_summe_cent integer default null     -- Behauptung: SK012, wenn die Summe abweicht
) returns jsonb  -- bon_id, nummer, jahr, summe_cent, preisliste_id, nachtraeglich, bereits_gebucht
```

Die Antwort hat auf allen drei Rückgabepfaden dieselben sieben Schlüssel; `nummer` ist
`bigint`, `jahr` `integer`, `summe_cent` `integer`, alle drei kommen über `jsonb` als
JSON-Zahlen an. Beim Wiederholungsfall kommen die Werte des gespeicherten Bons mit
`bereits_gebucht: true`. Der erzeugte Typ sagt zur Antwort nur `Json`; die Form wird in
`data/kasse.ts` von Hand geführt, wie bei `bestand_korrigieren`.

**Der Preis gilt zum Verkaufszeitpunkt.** `kassieren` bepreist mit `private.preis_fuer(…,
p_kassiert_am)` — zum Zeitpunkt, den der Client als Gerätezeit nennt, nicht zur Serverzeit
(F-44). Für die Kasse dieser Etappe ist das der Augenblick des Buchens; für den Puffer aus
Etappe 7 wird es der Augenblick des Verkaufs sein, und beides ist derselbe Vertrag.

**Was die Funktion prüft, in ihrer Reihenfolge**, weil die Reihenfolge den Client etwas
angeht: SK001 (Profil) → SK014 (Kennung fehlt) → **schneller Idempotenzweg** (Bon
existiert → Antwort, keine weitere Prüfung) → SK030 (Zeit) → SK014 (Form, leer, mehr als
100 Einträge, Menge nicht `1..999`) → SK016 (unbekannter Artikel, **ohne Sperre**) → SK020
(keine Standardliste) → SK013 (Listenbehauptung) → Bepreisung je Artikel mit SK021 (kein
Preis) → SK015 (über 100.000.000 Cent) → SK012 (Summenbehauptung) → Bonnummer →
**sicherer Idempotenzweg** (`insert … on conflict do nothing`, SK017 nur bei einer
Schnappschuss-Anomalie) → Positionen und Bewegungen. Beim Commit können SK010/SK011 aus
den aufgeschobenen Vollständigkeitstriggern kommen.

Zwei Eigenschaften, die der Entwurf trägt:

- **Der Wiederholungsfall wird nicht erneut geprüft.** Wer dieselbe Kennung mit anderen
  Positionen schickt, bekommt den alten Bon zurück. Deshalb darf eine geänderte Fassung
  nie unter einer Kennung hinausgehen, unter der ein Versuch ohne Antwort blieb.
- **Ein deaktivierter Artikel wird angenommen** (7.3): Die Kasse bietet ihn nicht an, aber
  ein Bon, der ihn schon enthält, bucht durch. Deshalb darf ein Abgleich des Bons nur
  entfernen, was **nicht mehr existiert**, nicht, was nur nicht mehr angeboten wird.

**Die Behauptungen gehen immer mit.** `p_preisliste_id` (Kennung der Standardliste, im
Bon eingefroren) und `p_erwartete_summe_cent` (die angezeigte Summe) sind das Vetorecht
des Clients gegen die eigene Buchung (F-45). Sie schließen außerdem eine Lücke zum großen
Teil, die das Lesen des Rumpfs aufgedeckt hat: Die Existenzprüfung (SK016, `:227-235`)
nimmt keine Sperre, und die Bepreisung ist eine eigene Anweisung mit `join public.artikel`
(`:272-281`). Committet eine Löschung dazwischen, fällt der Artikel still aus dem
Auftrag. Der Ausgang hängt davon ab, was übrig bleibt:

- Bleiben andere Positionen und war die Zeilensumme der verschwundenen nicht 0, ist es
  durch die Summenbehauptung ein **SK012** und nichts ist gebucht; ohne Behauptung wäre
  der Bon ohne diese Position gebucht.
- Bleibt keine Position (der Ein-Positionen-Bon, am Tresen der Regelfall), ist der
  Auftrag leer, die Summe NULL, kein Vergleich greift, und der Insert scheitert roh mit
  **23502** an `bon.summe_cent not null` — auch nichts gebucht.
- Wird die Löschung erst am Positions-Insert sichtbar, ist es ein rohes **23503** (R60).
- **Bekannte Grenze:** Verschwindet eine Position mit Zeilensumme 0 (ein Preis von 0 ist
  ein Preis, das Freigetränk), bleibt die Summe gleich und der Bon wird ohne sie gebucht.
  Das ist ein Fenster von Millisekunden, das einen Verwalter voraussetzt, der genau dann
  einen Artikel ohne Buchungen löscht; es bleibt benannt und in Etappe 5 hingenommen.

Der Client behandelt SK016, 23502 und 23503 über denselben Fehlerweg 3 — das ist die
Begründung für die Behauptungen, nicht „mit ihr ist es immer SK012".

**Was die Funktion nicht kennt:** keinen Bestand (Nullbestand verkauft, F-18), keine
Kasseneröffnung, keine Zahlart (`bargeld` als Vorgabe der Spalte, F-16), keinen Storno,
**keine Zeitgrenze für den Aufruf** — die muss der Client setzen (siehe „Buchen").

### Was der Client liest

Alles über PostgREST mit spaltenweisen Leserechten und Policies, die jede Rolle mit
aktivem Profil durchlassen:

- `artikel` (ohne `einkaufspreis_cent`, die Spalte hat kein Leserecht) mit Einbettung
  `kategorie(id,bezeichnung,sortierung,aktiv)` und `artikel_bestand(menge)`. Die Policy
  liefert auch deaktivierte Artikel und Artikel deaktivierter Kategorien — die Kasse liest
  sie **mit**, weil der Bon-Abgleich sie braucht, und zeigt sie nicht.
- `preisliste_position` der Standardliste — `ladeVerkaufspreise` aus Etappe 4 (R22), die
  Übergangslösung bis Etappe 10. Ihre beiden Grenzen (keine vordatierten Stände, höchstens
  1000 Zeilen) gelten weiter und stehen in ihrem Kopfkommentar. Sie kennt **keinen
  Zeitbezug**: Sie liefert den jüngsten Stand, der Server bepreist zum Verkaufszeitpunkt —
  daraus folgt die bekannte Grenze der nachgehenden Geräteuhr (Fehlerweg 2).
- `preisliste` — `id` und `bezeichnung` der Zeile mit `ist_standard`. Der Client nimmt
  die Zeile, nicht die feste Kennung `44444444-…-0001`: Die Kennung ist eine Aussaat der
  Migration, der Name ist die Anzeige, und beide kommen aus derselben Zeile.

Die Kategorien kommen **nicht** über einen eigenen Aufruf: Reiter gibt es nur für
Kategorien mit mindestens einer Kachel, und die Einbettung trägt Name und Sortierung. Ein
vierter Aufruf lieferte nur Kategorien, die nie erscheinen.

`private.aktive_preisliste` und `private.preis_fuer` sind für `authenticated` gesperrt.
Es gibt weder View noch RPC für „welche Liste gilt gerade" — und in dieser Etappe auch
keinen Bedarf, weil die Auflösung bis Etappe 10 die Standardliste ist. Die RPC dafür
(`preise_jetzt()` im Gesamtplan) kommt mit den Sonderlisten, nicht vorher.

### Zwei Zusicherungen, die in pgTAP nachgetragen werden

Beide Eigenschaften oben trägt der Code, aber kein Test — und der Client verlässt sich
auf sie. `supabase/tests/100_rpc_kassieren.sql` bekommt zwei Fälle: die Wiederholung mit
**anderen** Positionen liefert den ersten Bon mit `bereits_gebucht`, und ein Bon mit einem
inzwischen **deaktivierten** Artikel bucht. Nur Tests, kein `db:push`. Der Totalverlust
zwischen Existenzprüfung und Bepreisung (23502) ist in einer `db query`-Sitzung nicht
nachstellbar (Nebenläufigkeit); der Testkommentar sagt das, M4.

### Fehlercodes, die die Kasse erreichen

| Code | Herkunft | Was die Kasse tut |
| --- | --- | --- |
| `SK001` | Profil fehlt oder gesperrt | Satz anzeigen; das Konto ist gesperrt, wie überall |
| `SK012`, `SK013` | Summe oder Liste weicht ab | Nachladen, Bon neu bepreisen, erneut bestätigen |
| `SK014`, `SK015`, `SK030`, `SK020` | Auftrag, Betrag, Zeit, Standardliste | Satz als Ablehnung, Bon bleibt bearbeitbar |
| `SK016` | Artikel unbekannt | wie „Artikel verschwunden": Satz, Nachladen, Position fällt heraus |
| `SK017` | Zwilling nach dem Schnappschuss | wie keine Antwort: Sperre, „Bon erneut senden" mit demselben Auftrag |
| `SK021` | kein Preis zum Zeitpunkt | Satz des Servers, Nachladen; die Position fällt heraus, wenn die Preiskarte keinen Preis mehr kennt |
| `SK010`, `SK011` | Vollständigkeit beim Commit | Satz als Ablehnung; erreichbar nur durch einen Programmfehler in der Funktion |
| `23503`, `23502` | Artikel während der Buchung gelöscht (R60 bzw. Totalverlust, oben) | eigener Satz aus `data/kasse.ts`, dann wie SK016 |
| Abbruch durch die Zeitgrenze | keine Antwort binnen 15 s | Klasse `netz`, also keine Antwort |
| alles andere | | Ersatzsatz aus `errors.ts`, nie Schweigen |

Die Klasse entscheidet vor dem Code: `netz` und `auth` sind „keine Antwort", `dauerhaft`
ist „Antwort erhalten". SK017 ist die eine Ausnahme, die trotz Antwort wie „keine Antwort"
behandelt wird, weil sein Satz genau das sagt: Der Bon ist da, er war nur nicht lesbar.

## Datenschicht im Client

Zwei neue Module in `src/data/`, nach dem Muster der bestehenden: der Client wird
übergeben, nicht importiert; DB-Form wird in Domänenform übersetzt; PostgREST-Fehler
werden zu `AppError` mit deutschem Satz; SK-Codes gehen unverändert durch.

| Modul | Inhalt |
| --- | --- |
| `kasse.ts` | `ladeKassenartikel`, `ladeKasse`, `kassiereBon` |
| `preisliste.ts` | `ladeStandardpreisliste` |
| `artikel.ts` | unverändert: `ladeVerkaufspreise` |

**Die Domänentypen der Kasse liegen in `src/kasse/typen.ts`** — `Kassenartikel`,
`Kassendaten`, `Bon`, `Position`, `Auftrag`, `Kassenantwort` —, weil Bausteine in
`src/kasse/` und die Seite sie brauchen und `src/data/` sie erzeugt. `data/kasse.ts`
importiert sie mit `import type`: ein seitlicher Import, den der Übersetzer restlos
entfernt und der zur Laufzeit keine Abhängigkeit ist. CLAUDE.md bekommt dazu den Satz
(Muster R28), und `src/kasse/` darf `src/components/` und `src/lib/` importieren, nie
`pages/`, `data/` oder `auth/`.

**`ladeKassenartikel`** liest `artikel` in **einer** Anfrage mit beiden Einbettungen und
liefert **jeden lesbaren Artikel** als `Kassenartikel { id, bezeichnung, groesse,
kategorieId, kategorieName, kategorieSortierung, menge, unterMindestbestand, negativ,
angeboten }`. `angeboten` ist `artikel.aktiv && kategorie.aktiv` — die Aussage der
Datenschicht, was am Tresen im Angebot ist. Die Markierungen werden hier gerechnet, wie in
`bestand.ts` (F-32/F-35 sind Aussagen über den Artikel, keine Darstellung). Nicht
angebotene Artikel bleiben in der Liste, weil der Bon-Abgleich nach „Artikel verschwunden"
nur entfernen darf, was nicht mehr existiert.

**`ladeKasse`** bündelt die drei Leseaufrufe (Artikel, Verkaufspreise, Standardliste) per
`Promise.all` zu `Kassendaten { artikel, preise, preisliste }`. Ein Fehler in einem der
drei ist ein Fehler der Kasse; eine Kasse ohne Preise ist keine.

**`ladeStandardpreisliste`** liest genau eine Zeile (`ist_standard`). Fehlt sie, wirft die
Funktion einen `AppError` der Klasse `dauerhaft` mit dem Satz „Es ist keine
Standardpreisliste hinterlegt. Bitte an die Kassenleitung wenden." — die Datenbank
garantiert die Zeile per Aussaat und Bedingung, aber eine leere Antwort darf nicht zu einer
leeren Kasse ohne Satz führen.

**`kassiereBon(client, auftrag, signal)`** nimmt einen fertigen `Auftrag { bonId,
positionen: { artikelId, menge }[], kassiertAm, preislisteId, erwarteteSummeCent }` und
ein **Pflicht-`AbortSignal`** wie `ladeNutzerProfil` — sie zieht keine Zeit und keine
Kennung selbst; beides steht im Auftrag, den die Seite einmal einfriert und bei einer
Wiederholung unverändert wieder gibt. **Das Signal gehört nicht zum Auftrag:** jeder
Versuch — „Buchen" wie „Bon erneut senden" — zieht ein frisches
`AbortSignal.timeout(15_000)`; ein abgelaufenes Signal wiederverwendet hieße, jede
Wiederholung sofort abzubrechen. Sie ruft `kassieren` mit benannten Argumenten als
Objektliteral mit `satisfies Database['public']['Functions']['kassieren']['Args']`
(kein Cast nötig, beide Behauptungen sind optional und immer gesetzt): `p_bon_id`,
`p_positionen` als `[{ artikel_id, menge }]` mit `menge` als **JSON-Zahl**,
`p_kassiert_am`, `p_preisliste_id`, `p_erwartete_summe_cent`, und `.abortSignal(signal)`.
**Der Fehler geht mit Status an `zuAppError(error, status)`** — das ist die Zeile, an der
die Zeitgrenze hängt: Der Abbruch von `AbortSignal.timeout` heißt `TimeoutError`, nicht
`AbortError`, und `NETZ_WORTLAUT` in `errors.ts` kennt nur den zweiten; ohne Status würde
der Abbruch als `dauerhaft` eingestuft, der Bon bliebe bearbeitbar, und eine geänderte
Fassung ginge unter derselben Kennung hinaus. Träger ist der Status 0; als Gurt nimmt
`NETZ_WORTLAUT` zusätzlich `TimeoutError` auf. Die Antwort wird über eine von Hand geführte
`interface KassierenAntwort` in `Kassenantwort { bonId, nummer, jahr, summeCent,
preislisteId, nachtraeglich, bereitsGebucht }` übersetzt. Übersetzt werden **zwei**
Postgres-Codes: `23503` (R60) und `23502` (Totalverlust, oben) bekommen den Satz „Ein
Artikel des Bons wurde inzwischen gelöscht. Die Kasse lädt neu." bei erhaltener Klasse
und erhaltenem Code. Alles andere geht unverändert durch.

**`geraetezeitJetzt()`** in `src/lib/datetime.ts`: `new Date().toISOString()`, mit
Kommentar, warum das kein Datumsschnitt ist (das Verbot in CLAUDE.md gilt `.slice(0, 10)`)
und warum die Gerätezeit hier gewollt ist: `bon.kassiert_am` ist laut Schema die Gerätezeit,
`empfangen_am` die Serverzeit, und aus der Differenz leben F-19 und F-69. Jahr und
Abschlusszeitraum rechnet Postgres daraus. Der Kopfkommentar von `datetime.ts` („ausschließlich
für die Anzeige") wird nachgezogen: Anzeige — und genau eine Erzeugung, diese. Außerhalb
dieser Funktion bleibt `toISOString` verboten; die Abnahme grept das.

## Der Bon-Kern: `src/kasse/bonReducer.ts`

Reine Funktionen ohne React und DOM, über `useReducer` an die Seite gebunden. Der Name
steht seit Etappe 1 in `vitest.config.ts` (Abdeckungsliste und Kopfkommentar); die Datei
bekommt dort dieselben Schwellen wie `money.ts`. **Eine Schwelle auf eine Datei, die es
nicht gibt, ist still erfüllt** — der Eintrag `src/lib/offlineQueue.ts` beweist es seit
Etappe 1 in jedem CI-Lauf. Die Abnahme prüft deshalb, dass `src/kasse/bonReducer.ts` in
`coverage/coverage-final.json` erscheint; der tote Eintrag für `offlineQueue.ts` bekommt
einen Kommentar, dass er bis Etappe 7 nichts misst.

```
Bon      { id: string; preislisteId: string; positionen: Position[] }
Position { artikelId: string; bezeichnung: string; groesse: string | null;
           einzelpreisCent: number; menge: number }
```

- **Der Preis wird beim Antippen eingefroren** — aus der Preiskarte, die die Kacheln
  zeigen — und ändert sich im offenen Bon nie still (F-11), auch nicht durch ein Nachladen
  der Kacheln. Bezeichnung und Größe werden ebenso eingefroren; `neubepreisen` und
  `abgleichen` vergleichen nur über `artikelId`, ein umbenannter Artikel bleibt im Bon,
  wie er angetippt wurde. Positionen stehen in der Reihenfolge des ersten Antippens.
- **Die Kennung der Preisliste steht im Bon**, gesetzt in `neuerBon(preislisteId)` aus
  der Datenlast. Damit hängt das Buchen nicht an `useAsync.daten`: Nach einem
  gescheiterten Nachladen ist `daten` null, der Bon bleibt trotzdem kassierbar.
- **Reducer-Aktionen** (jede liefert den nächsten Bon): `neuerBon(preislisteId)`,
  `hinzufuegen(artikel, preisCent)` (vorhanden → Menge +1, sonst neue Position),
  `erhoehen(artikelId)`, `verringern(artikelId)` (bei Menge 1 wird die Position entfernt),
  `mengeSetzen(artikelId, menge)`, `entfernen(artikelId)`, `verwerfen` (→ neuer leerer Bon
  mit derselben Listenkennung), `ersetzen(bon)` (nimmt das Ergebnis eines Helfers auf).
- **Reine Helfer daneben, ohne Dispatch**, weil sie zwei Ergebnisse liefern:
  `neubepreisen(bon, preise, preislisteId): { bon, entfernt: Position[] }` (setzt die
  Einzelpreise aus der Karte neu und die Listenkennung — die neue Listenkennung beantwortet
  den SK013-Fall, die neuen Einzelpreise SK012 und SK021; Positionen ohne Preis fallen
  heraus), `abgleichen(bon, vorhandeneArtikelIds: Set<string>): { bon, entfernt:
  Position[] }` (entfernt Positionen, deren Artikel in der **ungefilterten** Menge
  fehlt), `summeCent(bon)`. Die Seite ruft den Helfer, dispatcht `ersetzen(ergebnis.bon)`
  und schreibt `ergebnis.entfernt` in die Warnung.
- **Kennung:** `crypto.randomUUID()` beim Erzeugen des Bons, stabil für sein ganzes Leben.
  Einen neuen Bon mit neuer Kennung gibt es nach einer Buchung (Erfolg oder
  `bereits_gebucht`) und nach „Verwerfen". Wiederholungen tragen dieselbe Kennung (N-04).
  Solange ein Versuch läuft oder ohne Antwort ist, ist der Bon gesperrt: keine Änderung,
  bis eine Antwort da ist. So geht nie eine geänderte Fassung unter einer Kennung hinaus,
  unter der vielleicht schon gebucht ist — das Gegenstück zu R38/R43, siehe oben.
- **Grenzen** aus dem Vertrag: Menge 1 bis 999 je Position. `erhoehen` bleibt sichtbar bei
  999 stehen (die Zahl steht im Feld, nichts scheitert still); `mengeSetzen` nimmt nur 1 bis
  999 an, den Rest weist der Leser im Bon-Bereich mit Satz ab. Mehr als 100 Einträge prüft
  der Client **nicht** vor — er schickt je Artikel genau einen, und am Tresen ist der Fall
  nicht erreichbar; der Server antwortet mit seinem SK014-Satz.
- Die Zeilensumme `menge × einzelpreisCent` und die Bonsumme sind Ganzzahlarithmetik in
  Cent; auf den Bildschirm kommen sie nur über `<Betrag>`.

Der Reducer kennt **keine Sperre und keinen Versuch** — beides ist Zustand der Seite (siehe
„Buchen"); die Handler der Seite prüfen die Sperre, bevor sie dispatchen.

## Neue Bausteine

| Datei | Zweck |
| --- | --- |
| `src/kasse/typen.ts` | Die Domänentypen der Kasse (oben). |
| `src/kasse/bonReducer.ts` | Der Bon-Kern (oben). |
| `src/kasse/Kacheln.tsx` | Suche, Kategorie-Reiter, Kachelraster und die Trefferliste. Kennt keine Datenquelle. |
| `src/kasse/Bonbereich.tsx` | Positionen mit Mengenknöpfen und Ganzzahlfeld, Summe, „Verwerfen" mit Rückfrage, „Kassieren" mit Sperrgrund. Hält Rohtext und Satz der Mengenfelder und den Mengenleser. Die Statusregion darüber gehört der Seite (siehe „Schnittstellen"). |
| `src/kasse/Bezahlen.tsx` | Der Dialog mit Summe, Gegeben-Vorschlägen, Geldfeld, Rückgeld, „Buchen" und im Fehlerfall dem Fehlerkasten mit „Bon erneut senden". |
| `src/pages/Kasse.tsx` | Die Seite: `useAsync` über `ladeKasse`, `useReducer` über den Bon, der Versuch mit seinen Übergängen und Fehlerwegen, die Marke für den Abgleich nach der Ankunft, die Bestätigung, der Leerzustand, die Navigationssperre. |
| `src/components/Navigationssperre.tsx` | Ein Kontext mit `sperrsatz: string \| null` und `setzeSperrsatz`, den `App.tsx` bereitstellt: Die Kasse setzt ihn, solange ein Versuch läuft oder ohne Antwort ist; die `Shell` liest ihn an jedem Navigationspunkt und am Knopf „Abmelden" und fragt mit dem Satz zurück, statt zu wechseln. |
| `src/components/geldwert.ts` | Der Leser des Geldfelds, herausgezogen aus `Artikel.tsx`, weil er zwei Aufrufer hat: `Geldwert`, `leseGeldfeld`, `GELD_SATZ`. Eine eigene Datei neben der Komponente, weil `react(only-export-components)` sonst warnt (R153) und weil ein Name, der sich nur in der Schreibung unterscheidet, auf macOS nicht auflösbar wäre (R155). |
| `src/components/Geldfeld.tsx` | Nur die Komponente (Props wie heute samt `children`, dazu ein optionales `disabled` wie `Ganzzahlfeld`). `Artikel.tsx` und `Bezahlen.tsx` importieren aus beiden Dateien. |
| `src/components/Knopf.tsx` | Props werden `ComponentProps<'button'>`, damit `<Knopf ref>` typt (eine Zeile). |
| `src/lib/ganzzahl.ts` | bekommt `ganzzahlBereichSatz(von, bis)` → „Bitte eine ganze Zahl von 1 bis 999 eingeben." |
| `src/lib/datetime.ts` | bekommt `geraetezeitJetzt()`, Kopfkommentar nachgezogen. |
| `src/lib/errors.ts` | `NETZ_WORTLAUT` kennt zusätzlich `TimeoutError` (Gurt, nicht Träger). |
| `src/components/Shell.tsx` | „Kasse" als erster Punkt für alle Rollen, mit `end` am Link auf `/`; ein Prop `breit`, das `<main>` ohne Breitenbegrenzung und Innenabstand und mit `min-h-0`-Kette rendert, damit die Kasse eigene Scrollflächen haben kann; liest die Navigationssperre. Die Kasse hängt als eigene Layout-Route `<Shell breit />` in `App.tsx`, die übrigen Seiten bleiben unter `<Shell />`. |
| `src/index.css` | ein Token `--spacing-touch-kasse: 3.25rem` (52 px, Canvas) neben `--spacing-touch` (44 px, N-01 als Untergrenze). |
| `vitest.config.ts` | Schwelle für `bonReducer.ts`, Kommentar am toten Eintrag. |
| `CLAUDE.md` | der Satz zu `import type` aus `src/kasse/typen.ts` in `src/data/`. |

Entfernt wird `src/pages/Start.tsx` — die Kasse ist die Startseite.

### Schnittstellen der drei Bausteine

Damit niemand rät, was hinein- und was zurückgeht:

```
Kacheln    { artikel: Kassenartikel[]; preise: Map<string, number>;
             laedtNach: boolean; gesperrt: boolean;
             onAntippen(artikel: Kassenartikel, preisCent: number): void }

Bonbereich { bon: Bon; gesperrt: boolean; kassierenSperrgrund: string | null;
             kassierenRef: Ref<HTMLButtonElement>;
             onErhoehen(artikelId): void; onVerringern(artikelId): void;
             onEntfernen(artikelId): void; onMengeSetzen(artikelId, menge): void;
             onKassieren(): void; onVerwerfen(): void }

Bezahlen   { offen: boolean; summeCent: number; versuch: Versuch;
             wiederholtImDialog: boolean;
             onBuchen(gegebenCent: number | null): void;
             onErneutSenden(): void; onZurueck(): void }
```

`Kacheln` bekommt nur angebotene Artikel und rendert keinen Leerzustand — den rendert die
Seite, die die Rolle kennt. `Bonbereich` hält die Verwerfen-Rückfrage selbst. **Die eine
Statusregion rendert die Seite**, als dauerhaftes Element unmittelbar über dem Bon-Bereich
(Bestätigung, Warnung, Sperrhinweis samt Knöpfen, oder „Der Bon wird gebucht …") — nicht
als Prop des Bausteins: Die Seite rendert `<Bonbereich key={bon.id} …>`, damit mit jedem
neuen Bon Rohtexte und Sätze der Mengenfelder leer beginnen, und ein Baustein, der mit
seinem Text neu entsteht, wäre genau die Live-Region, die ihre Ansage verschluckt (R37).
`Bezahlen` liest den Versuch nur, um Fehlerkasten, `aria-busy` und Sperre zu zeigen; `null`
bei `onBuchen` heißt „passend". Wegen des `key` setzt die Seite den Fokus in einem Effekt
auf `bon.id`, nicht synchron im Antworthandler (sonst zeigt `kassierenRef` auf den
abgehängten Knoten). `Versuch` gehört zu den Typen in `src/kasse/typen.ts`.

## Oberfläche

| Route | Rolle | Inhalt |
| --- | --- | --- |
| `/` | alle | Die Kasse. Löst die Platzhalter-Startseite ab; unter `<Shell breit />`. |
| `/bestand` | alle | unverändert |
| `/verwaltung/…` | Verwalter | unverändert; `Artikel.tsx` nutzt jetzt `Geldfeld` |

### Aufbau und Layout

Das Layout ist das der drei Canvas-Richtungen. Mobil, von oben nach unten: die `Shell`
(Name, Abmelden, Navigation), das Banner der Preisliste, das Suchfeld, die Kategorie-Reiter,
das Kachelraster mit eigener Scrollfläche, und am unteren Rand feststehend der Bon-Bereich
mit eigener Scrollfläche. Ab Tablet-Breite (`md`) zwei Spalten: Kacheln links, Bon rechts
(etwa ein Drittel), beide volle Höhe. Das Raster hat zwei Spalten, ab `md` drei, ab `lg`
vier. Das Layout selbst ist nur im Browser belegbar; jsdom misst keine Höhen.

Das Banner zeigt den Namen der Standardliste aus der Datenbank („Standardpreise"). Einen
Sonderlisten-Hinweis gibt es in dieser Etappe nicht; das Token `--color-sonderliste` bleibt
unbenutzt, bis Etappe 10 eine Sonderliste aktiv werden lassen kann.

Alle Farben kommen aus den Tokens in `src/index.css`; diese Etappe fügt **keinen** Farbwert
hinzu. „Unter Mindestbestand" nutzt das Mindestbestand-Token, „negativ" das Gefahr-Token.
Alle Schaltflächen der Kasse (Kacheln, Listenzeilen, Mengenknöpfe, „Verwerfen",
„Kassieren", Vorschläge, „Buchen") sind mindestens 52 px hoch (`--spacing-touch-kasse`);
44 px aus N-01 ist die Untergrenze, nicht das Ziel.

### Kacheln und Suche

Eine Kachel ist ein `<button>` von mindestens 96 px Höhe mit `touch-action: manipulation`
(Tailwind `touch-manipulation`; die Kacheln sind die erste Stelle, die es tatsächlich
setzt — `index.html` kündigt es seit Etappe 1 nur an): Bezeichnung, Größe, Preis über
`<Betrag>`. Die Kachel trägt **kein `aria-label`**: Ihr zugänglicher Name entsteht aus dem
Inhalt, und dort steht der Preis bereits über `<Betrag>` — kein Geldbetrag muss je als
Zeichenkette gebaut werden. Die **Bestandsmarke** ist eine Fläche in der Kachel mit
Hintergrund im Mindestbestand-Token (negativ: Gefahr-Token), einem Symbol mit
`aria-hidden` und dem Text „Bestand 3" bzw. „Bestand −2", dazu ein nur für Screenreader
sichtbarer Zusatz „unter Mindestbestand" bzw. „negativ". Fläche, Symbol und Zahl, nie Farbe
allein.

Die **Kachel ohne Preis** steht gedämpft in ihrer Kategorie, trägt `aria-disabled` und den
Text „Kein Preis hinterlegt"; ein Tippen ist per Wache wirkungslos. Sie ist die einzige
Kachel, die nicht in den Bon führt — und sie sagt, warum.

**Was erscheint:** nur Artikel mit `angeboten`. Ein aktiver Artikel einer deaktivierten
Kategorie wird nicht angeboten — Deaktivieren einer Kategorie nimmt ihr Regal vom Tresen.
Reiter gibt es nur für Kategorien mit mindestens einer Kachel, nach `sortierung`, dann
Bezeichnung, abgeleitet aus der Einbettung; der erste ist beim Öffnen gewählt. Fehlt die
gewählte Kategorie nach einem Nachladen, gilt wieder die erste. Kein Reiter „Alle" — das
übernimmt die Suche. Gibt es keine einzige Kachel, rendert die **Seite** statt `Kacheln`
den Leerzustand „Es gibt keine aktiven Artikel in einer aktiven Kategorie." — ab
Verwalter mit dem Verweis auf die Artikelmaske, für Benutzer ohne (die Seite kennt die
Rolle über `useSession`, `Kacheln` darf `src/auth/` nicht importieren).

**Suche** (F-10, „durchsuchbare Liste"): ein `<input type="search">` mit Label „Artikel
suchen" und `autoComplete="off"` über den Reitern. Solange es Text trägt, ersetzt eine flache
Liste aller angebotenen Treffer über alle Kategorien das Raster. Gesucht wird im
zusammengesetzten Anzeigenamen (Bezeichnung und Größe, „Pils 0,5 l"), verglichen nach
`toLocaleLowerCase('de-DE')`, jedes Wort des Suchtexts einzeln enthalten. Eine Listenzeile
ist ebenfalls ein `<button>` mit denselben Angaben wie die Kachel und fügt beim Antippen
hinzu. Leerzustand „Keine Artikel zu „xyz“." Leeren des Feldes bringt Reiter und Raster
zurück.

### Der Bon-Bereich

`<section aria-label="Offener Bon">`. Je Zeile: Bezeichnung mit Größe, „Menge ×
Einzelpreis", die Zeilensumme über `<Betrag>`, dazu „−", das `<Ganzzahlfeld>` für die Menge,
„+" und „Entfernen", alle `touch-manipulation`, mit `aria-label` samt Artikelname („Pils 0,33
l, eine weniger").

**Das Mengenfeld** braucht je Zeile einen Rohtext und einen Satz, weil `Ganzzahlfeld` so
gebaut ist: `Bonbereich` hält `mengenText: Record<string, string>` und `mengenFehler:
Record<string, string | null>` je `artikelId` als lokalen Zustand (den ersten kennt die
Zählmaske als `eingaben`; der zweite ist neu, weil `Ganzzahlfeld` je Feld einen Satz
braucht). Ein nicht angefasstes Feld zeigt `String(position.menge)`. Der Mengenleser
`leseMenge(text): number | null` (Trim, `leseGanzzahl`, Grenze 1 bis 999) und `pruefe` leben
in `src/kasse/menge.ts` neben dem Bon-Bereich (R153: eine Datei, die eine Komponente
exportiert, exportiert sonst nichts); die Seite kennt nur `onMengeSetzen(artikelId, menge)`.
Beim Tippen wird der Text übernommen und, sobald er lesbar und im Bereich ist, sofort
`onMengeSetzen` gerufen. Beim Verlassen prüft `pruefe`: unlesbar → `GANZZAHL_SATZ`, lesbar
außerhalb 1 bis 999 oder leer → der Bereichssatz; der Rohtext bleibt stehen, die Menge im
Bon bleibt, wie sie war. „−", „+" und „Entfernen" löschen den Eintrag der Zeile; Einträge
ohne Position im Bon werden verworfen (nach `abgleichen`/`neubepreisen`); mit jedem neuen
Bon (`key={bon.id}`) beginnen beide leer. Kein Formular um die Zeilen — Enter im Feld
sendet nichts ab.

Darunter die Summe in `text-bon`, dann „Verwerfen" (zweit) und „Kassieren" (haupt). Leerer
Bon: „Noch keine Position. Artikel antippen." Beide Knöpfe **bleiben bei leerem Bon im
Baum** mit `aria-disabled` und Wache, damit der Fokus nach dem Buchen auf „Kassieren"
zurückkehren kann (R14, R84). „Verwerfen" bei gefülltem Bon fragt im `Dialog` zurück (Titel
„Bon verwerfen?", Satz „Bon mit 3 Positionen verwerfen?", Knöpfe „Ja, verwerfen" und
„Zurück" — wie „Endgültig löschen" in der Artikelmaske, damit jeder Knopfname im Baum genau
einmal steht).

Über dem Bon-Bereich, in **einer** Statusregion (`role="status"`), genau einer von vier
Inhalten: die Bestätigung der letzten Buchung; die Warnung nach einer Neubepreisung oder
einem Abgleich; der Sperrhinweis; oder „Der Bon wird gebucht …", solange ein Versuch läuft
und der Dialog zu ist. Ein Kasten darf mehrere Sätze tragen (etwa die Liste der entfernten
Positionen). Die Ablehnung eines Versuchs (Fehlerweg 5) steht als `role="alert"` in
demselben Bereich, wenn der Dialog zu ist.

**Der Bon beginnt als `null`.** Der Bon-Zustand der Seite ist `Bon | null`; ein Effekt auf
die Ankunft von `zustand.daten` dispatcht `neuerBon(daten.preisliste.id)`, solange
`bon === null` ist. Der Bon-Bereich wird gerendert, sobald `bon !== null` — auch in
`fehler` nach einem gescheiterten Nachladen und in jedem späteren `laedt`, denn buchen
braucht die Liste nicht; scheitert das allererste Laden, gibt es keinen Bon, keinen
Bon-Bereich und keine Sperre (eine Sperre entsteht nur durch „Buchen").

**Der offene Bon lebt im Speicher der Seite.** Solange kein Versuch läuft und keiner ohne
Antwort ist, verwirft ein Neuladen der Seite oder ein Wechsel zu „Bestand" den Bon
folgenlos: nichts ist gebucht, kein Geld ist verloren. **Läuft ein Versuch oder ist einer
ohne Antwort, kann der Bon serverseitig gebucht sein.** Für genau diese Zustände setzt die
Seite die Navigationssperre (die `Shell` fragt an jedem Navigationspunkt und am Abmelden
mit dem Sperrsatz im `Dialog` zurück, statt zu wechseln — `useBlocker` aus `react-router`
scheidet aus, der Hook verlangt einen Data-Router, und `App.tsx` bleibt bewusst beim
`BrowserRouter`) und einen `beforeunload`-Hörer (`window.addEventListener` in einem Effekt
der Seite; der Browser fragt nach). Wer trotzdem geht, bekommt beim nächsten Öffnen der
Kasse **nichts** zurück — das ist die benannte Restlücke (Absturz des Tabs, Schließen wider
die Rückfrage, und der Zurück-Knopf des Browsers: ein `popstate` innerhalb der Anwendung
sieht weder die Navigationspunkte der Shell noch `beforeunload`), die erst der Puffer aus
Etappe 7 schließt, indem er den Auftrag vor dem Senden festschreibt. Der Entwurf
verspricht hier nicht mehr, als er hält.

### Bezahlen

„Kassieren" öffnet den `Dialog` „Bezahlen": die Summe groß, bis zu fünf Vorschlagsknöpfe für
„Gegeben" aus `gegebenVorschlaege` (der erste ist der passende Betrag; ein Vorschlag schreibt
seinen Betrag per `centAlsDezimal` in das Feld), das `Geldfeld` „Gegeben", darunter
„Rückgeld" über `<Betrag>` aus `rueckgeldCent`, sobald der Betrag reicht. Gelesen wird beim
Absenden mit `leseGeldfeld`, nicht erst beim Verlassen — Enter im Feld bucht vor dem
`blur`: leer heißt passend; unlesbar oder negativ → `GELD_SATZ` am Feld, kein Versand;
reicht der Betrag nicht, steht „Es fehlen 1,50 €" (JSX mit `<Betrag>`) als Sperrgrund am
Knopf „Buchen" (`aria-disabled`, `aria-describedby`, `role="status"` wie in R40, weil der
Satz im Ruhezustand stehen kann), und die Rückgeld-Zeile fehlt. Knöpfe „Zurück"
(`type="button"`) und „Buchen" als Absendeknopf eines `<form noValidate>`, dessen
`onSubmit` dieselbe Wache trägt wie der Knopf — `aria-disabled` allein verhindert kein
Absenden per Enter. Während ein Versuch läuft oder ohne Antwort ist, ist das Geldfeld
`disabled`: Der Auftrag ist eingefroren, das Feld hätte keine Wirkung mehr.

Gegeben und Rückgeld werden **nicht gespeichert** — sie sind die Hilfe aus F-12 und stehen
nur in der Bestätigung. Damit sie dort auch nach einer Wiederholung aus dem Sperrhinweis
stehen, trägt der Versuch `gegebenCent` mit (unten).

### Buchen — die Antwort ist eine Tatsache

Der Buchungsvorgang lebt in der Seite als **Versuch**, nicht im Dialog; der Dialog zeigt
ihn nur an:

```
versuch =
  | { status: 'ruhe' }
  | { status: 'laeuft';      auftrag: Auftrag; gegebenCent: number | null }
  | { status: 'ohneAntwort'; auftrag: Auftrag; gegebenCent: number | null; fehler: AppError }
  | { status: 'abgelehnt';   fehler: AppError }

bestaetigung = { antwort: Kassenantwort; gegebenCent: number | null } | null
gesperrt     = versuch.status === 'laeuft' || versuch.status === 'ohneAntwort'
```

`gegebenCent` steht **neben** dem Auftrag, nicht darin — der Auftrag geht an den Server,
der gegebene Betrag nicht. Die Bestätigung rechnet das Rückgeld mit `rueckgeldCent(gegebenCent,
antwort.summeCent)` aus der Summe des Servers (im Wiederholungsfall die des ersten
Versuchs).

**Übergänge**, jeder Zustand mit jedem Ereignis:

| aus | Ereignis | nach |
| --- | --- | --- |
| `ruhe`, `abgelehnt` | „Buchen" im Dialog | `laeuft` mit dem **eingefrorenen Auftrag** (Kennung, Positionen, `geraetezeitJetzt()` **einmal** gezogen, Listenkennung aus dem Bon, angezeigte Summe) und `gegebenCent`; frisches `AbortSignal.timeout(15_000)` |
| `laeuft` | Antwort (Erfolg, `bereits_gebucht`) | `ruhe`, `bestaetigung`, `neuerBon` |
| `laeuft` | Fehlerwege 2, 3, 4 | `ruhe`, Marke `nachAnkunft`, `neuLaden()` |
| `laeuft` | Fehlerweg 5 | `abgelehnt` mit Satz |
| `laeuft` | Klasse `netz`/`auth`, SK017, Abbruch durch die Zeitgrenze | `ohneAntwort`, Auftrag und `gegebenCent` bleiben |
| `laeuft` | Antwort mit fremder Kennung | `console.warn`, `ohneAntwort` (unklar, ob gebucht) |
| `laeuft` | Dialog schließt (Close-Watcher, „Zurück" gesperrt) | nur der Dialogzustand ändert sich, der Versuch nicht |
| `ohneAntwort` | „Bon erneut senden" (Dialog oder Sperrhinweis) | `laeuft` mit **demselben** Auftrag und `gegebenCent`, frisches Signal |
| `ohneAntwort` | „Bon verwerfen" nach der zweiten Rückfrage | `ruhe`, `neuerBon` |
| `ohneAntwort` | „Zurück" im Dialog | nur der Dialog schließt |
| `abgelehnt` | Änderung am Bon, „Verwerfen", Öffnen des Dialogs | `ruhe` |
| `abgelehnt` | „Zurück" im Dialog | nur der Dialog schließt; der Satz steht dann als Alert über dem Bon |
| jeder | Antwort, während `status !== 'laeuft'` | `console.warn`, sonst nichts (R101) |

Alle Handler der Seite, die Kacheln und Bon-Bereich aufrufen, prüfen `gesperrt`, bevor
sie dispatchen; der Reducer selbst bleibt versuchsfrei. „Bon erneut senden" und „Bon
verwerfen" sind nur in `ohneAntwort` wirksam; in `laeuft` trägt „Bon erneut senden"
`aria-busy` und „Bon verwerfen" `aria-disabled`, beide mit Wache. **Ein Antworthandler
wirkt nur, wenn `versuch.status === 'laeuft'` und `versuch.auftrag.bonId` zur Antwort
passt.**

Das ist der Unterschied zur Öffnungskennung der Verwaltermasken (R79): Dort wird ein spätes
Ergebnis verworfen, weil es zu einem Formular gehört, das es nicht mehr gibt. Eine Buchung
dagegen ist eine Tatsache in der Datenbank — ein Erfolg, der eintrifft, nachdem der Browser
den Dialog wider das Veto geschlossen hat (Close-Watcher, R30), muss **trotzdem**
verarbeitet werden, sonst bleibt ein gebuchter Bon offen und wird ein zweites Mal erfasst.
Deshalb hängt der Handler am Versuch der Seite, nicht am Dialog, und verwirft nur, was
nicht zum laufenden Versuch gehört — was konstruktiv nicht eintreten kann, weil der Bon
während eines Versuchs gesperrt ist; das Netz bleibt, wie in R89.

Ablauf beim Klick auf „Buchen":

1. `versuch = laeuft`; „Buchen" `aria-busy` mit Wache, „Zurück" `disabled`, Geldfeld
   `disabled`, Dialog `schliessbar={false}` (R30); Status „Der Bon wird gebucht …" (R92) —
   im Dialog, und in der Statusregion über dem Bon, sobald der Dialog zu ist; Kacheln und
   Zeilenknöpfe `aria-disabled`, Mengenfelder `disabled` (R48/R86).
2. `kassiereBon(client, auftrag, AbortSignal.timeout(15_000))`. **Die Zeitgrenze ist
   Pflicht:** Ein Browser bricht einen hängenden fetch nicht von selbst ab (der Kopf von
   `nutzerProfil.ts` sagt es), und ohne sie stünde die Kasse für immer in `laeuft` — ohne
   „Bon erneut senden", ohne „Bon verwerfen", mit Neuladen als einzigem Ausweg und damit
   auf dem Weg in die Doppelbuchung.
3. **Antwort** (Erfolg oder `bereits_gebucht`): `ruhe`, Dialog zu, `bestaetigung`, neuer
   leerer Bon; der Effekt auf `bon.id` setzt den Fokus über `kassierenRef` auf
   „Kassieren" — die Rückgabe des Dialog-Bausteins (R14) bleibt als Netz, trägt aber nicht
   auf dem Wiederholungsweg aus dem Sperrhinweis, dessen Knopf mit der Antwort verschwindet.
   Bestätigung als Status: „Bon 17/2026 gebucht: 9,50 €. Gegeben 10,00 €, Rückgeld 0,50
   €." (JSX mit `<Betrag>`; ohne Gegeben nur der erste Satz); bei `nachtraeglich`
   zusätzlich „Der Verkaufszeitpunkt liegt in einem abgeschlossenen Zeitraum; der Bon ist
   als nachträglich gekennzeichnet." Die Bestätigung bleibt bis zum nächsten Antippen.
   Danach `neuLaden()`, die Kacheln bleiben stehen (R85). Bei `bereits_gebucht` gelten
   Nummer und Summe des Servers — der erste Versuch war durchgegangen.
4. **Fehler**, verzweigt über Klasse und Code, nie über den Text — die fünf Wege unten.

### Die Marke `nachAnkunft`

Die Fehlerwege 2 bis 4 brauchen frische Daten, bevor sie den Bon anfassen. Dafür gibt es
**einen** Mechanismus: `nachAnkunft = { art: 'neubepreisen' | 'abgleichen'; bonId;
ueberspringen: number } | null`. Die Seite setzt die Marke mit der Kennung des offenen Bons
und `ueberspringen = laedtNach ? 1 : 0` (läuft gerade ein Nachladen, wird `neuLaden()` nur
nachgeholt, und die erste Ankunft trüge noch die alten Daten — sie wird übersprungen) und
ruft `neuLaden()`. Ein Effekt, der **allein** an `zustand.daten` hängt und Marke, Bon und
`dispatch` über Referenzen liest (Muster `useAsync`), tut bei jeder Ankunft genau eines:
kein Bon → `neuerBon`; Marke gesetzt und `ueberspringen > 0` → herunterzählen; Marke
gesetzt und `bonId === bon.id` → Helfer anwenden, `ersetzen`, Warnung schreiben, Marke
löschen; sonst nichts. Jeder Kennungswechsel (`neuerBon`, `verwerfen`) löscht die Marke —
eine Warnung zu einem Bon, der nie unterwegs war, gibt es damit nicht. Solange die Marke
steht, trägt „Kassieren" `aria-disabled` mit dem Sperrgrund „Die Preise werden neu
geladen …" (bzw. „Die Artikel werden neu geladen …"); scheitert das Nachladen, steht der
Ladefehler-Kasten von `useAsync` mit seinem „Erneut versuchen", die Marke bleibt, und
„Kassieren" bleibt gesperrt, bis Daten da sind — ein Buchen mit wissentlich veralteten
Preisen gibt es nicht.

### Die fünf Fehlerwege

1. **Keine Antwort** (Klasse `netz` oder `auth`, auch der Abbruch durch die Zeitgrenze;
   dazu SK017). `versuch = ohneAntwort`. Ist der Dialog offen, zeigt er den Fehlersatz als
   Fehlerkasten mit „Bon erneut senden" (derselbe Auftrag) neben „Zurück"; der
   Sperrhinweis über dem Bon trägt dann Titel und Satz, **aber keine Knöpfe**. Ist der
   Dialog zu, trägt der Sperrhinweis die Knöpfe „Bon erneut senden" und „Bon verwerfen" —
   so steht in jedem Zustand genau ein Knopf dieses Namens im Baum. Titel „Keine Antwort
   vom Server", Satz „Der Bon wurde abgeschickt, es kam aber keine Antwort. Bitte erneut
   senden — es wird nichts doppelt gebucht." „Bon erneut senden" bucht **direkt** ohne
   Dialog mit demselben Auftrag, demselben `gegebenCent` und einem frischen Signal und
   trägt währenddessen `aria-busy`, „Bon verwerfen" daneben `aria-disabled`; Kacheln und
   Zeilenknöpfe `aria-disabled`, Mengenfelder `disabled`. Entsperrt wird nur durch eine
   Antwort. „Bon verwerfen" öffnet die zweite Rückfrage als `Dialog` (Titel „Bon
   verwerfen?", Satz „Der Bon ist möglicherweise schon gebucht. Verwerfen heißt: nicht
   noch einmal erfassen.", Knöpfe „Ja, verwerfen" und „Zurück"); danach `ruhe`, neuer Bon,
   und der Effekt auf `bon.id` setzt den Fokus auf „Kassieren" (der auslösende Knopf ist
   mit dem Sperrhinweis verschwunden).
2. **Preise geändert** (SK012, SK013). `ruhe`, Dialog zu, Marke `neubepreisen`,
   `neuLaden()`. Nach der Ankunft `neubepreisen(bon, daten.preise, daten.preisliste.id)`,
   `ersetzen`, Positionen ohne Preis fallen heraus. Warnung über dem Bon, Titel „Preise
   haben sich geändert", Satz „Die Preise haben sich geändert, während der Bon offen war.
   Bitte den Bon prüfen und erneut kassieren.", dazu je entfernter Position „„Pils 0,33 l“
   hat keinen Preis mehr und wurde entfernt." Kennung bleibt, nichts war gebucht.
   **Bekannte Grenze der nachgehenden Geräteuhr:** Die Preiskarte kennt den jüngsten
   Stand, der Server bepreist zum Verkaufszeitpunkt; geht die Uhr nach und hat sich ein
   Preis im Rückstand geändert (oder wurde gerade erst einer angelegt), liefert die
   Neubepreisung dieselben Preise, und der nächste Versuch endet wieder mit SK012 (oder
   SK021 bei einer Position, die stehen bleibt). Die Seite zählt deshalb Ablehnungen mit
   SK012, SK013 oder SK021 **desselben Bons, die auf eine angewandte Neubepreisung folgen**;
   ab der zweiten ergänzt die Warnung „Bleibt die Meldung, bitte die Uhrzeit des Geräts
   prüfen." Der Zähler fällt auf 0 bei jedem Kennungswechsel und bei jedem anderen Ausgang.
3. **Artikel verschwunden** (SK016, `23503`, `23502` — R60). `ruhe`, Dialog zu, Marke
   `abgleichen`, `neuLaden()`; nach der Ankunft `abgleichen(bon, alle Kennungen aus
   daten.artikel)`, `ersetzen`, die entfernten Positionen als Warnung, Titel „Artikel
   nicht mehr vorhanden", je Position „„Pils 0,33 l“ gibt es nicht mehr und wurde aus dem
   Bon entfernt." Ein nur deaktivierter Artikel bleibt im Bon. Kennung bleibt.
4. **Kein Preis** (SK021). Wie 2, mit dem Satz des Servers; die Position fällt heraus,
   wenn die Preiskarte keinen Preis mehr kennt, sonst greift die Grenze aus 2.
5. **Geprüfte Ablehnung mit Satz** (SK014, SK015, SK030, SK020, SK001, SK010, SK011 und
   alles Übrige). `versuch = abgelehnt` mit dem Satz: Ist der Dialog offen, steht er dort
   als Fehlerkasten und „Buchen" ist wieder frei; „Zurück" schließt den Dialog und lässt
   den Versuch stehen — der Satz erscheint dann, wie nach dem Close-Watcher, als
   `role="alert"` über dem Bon mit Titel „Buchung abgelehnt" (das Muster aus R30 (3)). Bon
   bleibt offen und bearbeitbar; jede Änderung am Bon, „Verwerfen" und jedes Öffnen des
   Dialogs setzen `ruhe`. Unbekannte Codes bekommen den Ersatzsatz aus `errors.ts`.

### Bedienung und Barrierefreiheit

- Kacheln und Listenzeilen sind Knöpfe; Antippen lässt den Fokus auf der Kachel, damit
  schnelles Weitertippen geht. Reiter als `role="tablist"` mit Pfeiltasten (`fireEvent.keyDown`
  in jsdom messbar), das Raster als `role="tabpanel"`.
- Kein `disabled` an Knöpfen, die den Fokus tragen (R46/R84/R87): gesperrt wird über
  `aria-disabled` oder `aria-busy` plus Wache; `Knopf` dimmt alle drei gleich. `disabled`
  gilt für Eingabefelder während einer Sperre (R48/R86) und für „Zurück" im Dialog
  während des Buchens, wie „Abbrechen" in den Verwaltermasken.
- Live-Regionen: Bestätigung, Nachladen, Neubepreisung, Sperre und „Der Bon wird gebucht
  …" als `role="status"` (höflich, R37/R85); die Sperrgründe an „Buchen" und „Kassieren"
  als `role="status"` per `aria-describedby` (R40); Ablehnung und Ladefehler als
  `role="alert"`.
- Fokus: Der Bezahlen-Dialog gibt ihn an „Kassieren" zurück, der Verwerfen-Dialog an
  „Verwerfen" (Dialog-Baustein, R14); nach jedem Kennungswechsel setzt der Effekt auf
  `bon.id` ihn ausdrücklich auf „Kassieren", das im Baum bleibt — der Fokus landet nie
  auf `body`.
- Alle Berührungsziele mindestens `--spacing-touch-kasse`; Kacheln, Mengenknöpfe und
  Vorschlagsknöpfe tragen `touch-manipulation` gegen die Doppeltipp-Verzögerung.

### Nachladen

Ein Knopf „Kasse neu laden" im Kopf der Seite (mit `aria-busy` und Wache wie „Neu laden"
in der Bestandsansicht, und wie dort in der Phase `fehler` nicht gerendert — dort steht das
„Erneut versuchen" des Ladefehlers) und automatisch nach jeder Buchung. Während `laedtNach`
bleibt alles bedienbar; das Raster trägt `aria-busy`, darüber steht „Die Kasse wird neu
geladen …". Der offene Bon wird von einem Nachladen **nie** angefasst, außer wenn die
Marke `nachAnkunft` seine Kennung trägt. Ein gescheitertes Nachladen zeigt den
Fehlerkasten mit „Erneut versuchen"; der Bon bleibt daneben stehen und bleibt kassierbar,
weil Listenkennung und Preise im Bon eingefroren sind — außer die Marke steht, dann sagt
„Kassieren" seinen Sperrgrund.

Der Bestand auf den Kacheln kommt aus der Datenlast beim Öffnen und nach jedem Nachladen,
als Absolutwert (N-03). Kein lokales Herunterzählen, keine Live-Aktualisierung: Realtime
ist Etappe 7 und tauscht nur die Quelle.

## Fehler und Leerzustände

Der Satz wird an der Aufrufstelle gewählt (Etappe 4, „Fehler und Leerzustände"). Kästen
tragen einen Titel ohne Punkt (Baustein `Hinweis`). Die Sätze dieser Etappe:

- Laden: „Erneut versuchen" am Fehlerkasten; Nachladen: „Die Kasse wird neu geladen …".
- Keine Kachel: „Es gibt keine aktiven Artikel in einer aktiven Kategorie." — ab
  Verwalter mit dem Verweis auf die Artikelmaske, für Benutzer ohne.
- Keine Treffer: „Keine Artikel zu „xyz“."
- Kachel ohne Preis: „Kein Preis hinterlegt".
- Leerer Bon: „Noch keine Position. Artikel antippen."
- Mengenfeld: `GANZZAHL_SATZ` bei Unlesbarem, „Bitte eine ganze Zahl von 1 bis 999
  eingeben." bei Leerem und außerhalb des Bereichs.
- Geldfeld: „Bitte einen Betrag wie 3,50 eingeben."; nicht reichend: „Es fehlen 1,50 €".
- Buchen: „Der Bon wird gebucht …"; Bestätigung „Bon 17/2026 gebucht: 9,50 €. Gegeben
  10,00 €, Rückgeld 0,50 €."; nachträglich: „Der Verkaufszeitpunkt liegt in einem
  abgeschlossenen Zeitraum; der Bon ist als nachträglich gekennzeichnet."
- Marke gesetzt: Sperrgrund „Die Preise werden neu geladen …" bzw. „Die Artikel werden neu
  geladen …" am Knopf „Kassieren".
- Keine Antwort (Titel „Keine Antwort vom Server"): „Der Bon wurde abgeschickt, es kam
  aber keine Antwort. Bitte erneut senden — es wird nichts doppelt gebucht."; Verwerfen
  dann (Titel „Bon verwerfen?"): „Der Bon ist möglicherweise schon gebucht. Verwerfen
  heißt: nicht noch einmal erfassen."
- Navigationssperre: derselbe Satz wie „Keine Antwort", in der Rückfrage der Shell mit
  „Auf der Kasse bleiben" und „Trotzdem verlassen".
- Preise (Titel „Preise haben sich geändert"): „Die Preise haben sich geändert, während
  der Bon offen war. Bitte den Bon prüfen und erneut kassieren."; „„Pils 0,33 l“ hat
  keinen Preis mehr und wurde entfernt."; ab der zweiten Ablehnung „Bleibt die Meldung,
  bitte die Uhrzeit des Geräts prüfen."
- Artikel verschwunden (Titel „Artikel nicht mehr vorhanden"): „Ein Artikel des Bons
  wurde inzwischen gelöscht. Die Kasse lädt neu."; „„Pils 0,33 l“ gibt es nicht mehr und
  wurde aus dem Bon entfernt."
- Ablehnung (Titel „Buchung abgelehnt"): der Satz des Servers.
- Verwerfen (Titel „Bon verwerfen?"): „Bon mit 3 Positionen verwerfen?", Knöpfe „Ja,
  verwerfen" und „Zurück".
- Standardliste fehlt: „Es ist keine Standardpreisliste hinterlegt. Bitte an die
  Kassenleitung wenden."

Die Sätze des Servers (SK-Codes) werden unverändert angezeigt; das sind Vertragstexte aus
den Migrationen, keine Texte dieser Etappe. Geldbeträge in Sätzen sind JSX mit `<Betrag>`;
eine Zeichenkette mit Betrag baut diese Etappe nirgends.

## Spezifikation v1.0

Nach CLAUDE.md wird die Spezifikation nachgezogen, nicht stillschweigend anders gebaut.
Die Änderungen dieser Etappe, je mit dem Grund; der Plan trägt den Ersatzwortlaut:

- **F-10:** Artikel ohne Verkaufspreis sind an der Kasse sichtbar, aber nicht verkaufbar
  (Entscheidung oben, Folge von R54). Artikel deaktivierter Kategorien werden nicht
  angeboten; `kategorie` trägt `aktiv` (fehlt heute in §7).
- **F-11 und F-15:** Der Satz „der offene Bon behält seine Preise" fällt. Neu: Der offene
  Bon zeigt die Preise vom Antippen und rechnet nicht still um; gebucht wird zum Preis,
  der zum Verkaufszeitpunkt (`kassiert_am`) galt (F-44, F-45) — die Kasse nennt diesen
  Zeitpunkt beim Buchen und schickt Preisliste und Summe als Behauptung mit; weicht der
  Server ab, lehnt er ab — mit SK013, wenn die Preisliste nicht mehr gilt, mit SK012, wenn
  die Summe abweicht — und die Kasse verlangt eine Bestätigung zu den neuen Preisen. Das
  ist der Widerspruch, den der Abgleich der Spezifikation gegen die Datenbank aufgedeckt
  hat — F-45 und 7.3 hatten ihn längst zugunsten des Servers
  entschieden.
- **F-12:** Präzisierung: „Kassieren" führt über einen Bestätigungsschritt mit gegebenem
  Betrag und Rückgeld.
- **F-13:** „dem zum Zeitpunkt gültigen Einstandspreis" wird „dem am Artikel geführten
  Einstandspreis zum Buchungszeitpunkt" — das ist, was `kassieren` einfriert
  (`max(a.einkaufspreis_cent)` zur Serverzeit); `einkaufspreis_cent` ist nicht zeitlich
  geführt.
- **7.3:** Präzisierungen aus dem Rumpf: höchstens 100 Einträge im Auftrag (SK014; die
  Kasse schickt je Artikel genau einen); ein fehlender Zeitpunkt ist SK030; die Schwelle
  von SK015 sind 100.000.000 Cent; **der Client schickt beide Behauptungen immer mit**
  und setzt eine Zeitgrenze, und warum (die drei Ausgänge des Wettlaufs oben, mit der
  benannten Grenze).
- **Änderungsnotiz 1.0** mit diesen Punkten, Stand der Etappe.

## Nachweis

**pgTAP** — nur die zwei Zusicherungen in `100_rpc_kassieren.sql`, die der Client
voraussetzt (oben). Kein Push, `test:db` grün.

**Vitest** trägt Kern und Datenschicht, ohne DOM:

- `bonReducer.ts`: Zusammenfassen beim zweiten Antippen; Reihenfolge des ersten
  Antippens; `verringern` bei 1 entfernt; `erhoehen` bleibt bei 999; `mengeSetzen` nimmt
  0 und 1000 nicht an; Preis, Bezeichnung und Größe bleiben beim Antippen eingefroren;
  Kennung und Listenkennung bleiben über alle Aktionen gleich und wechseln nur mit
  `neuerBon`/`verwerfen`; `ersetzen` übernimmt einen Bon; `neubepreisen` setzt Preise und
  Listenkennung neu und meldet die Herausgefallenen; `abgleichen` entfernt nur fehlende
  Kennungen, nicht deaktivierte; `summeCent` über mehrere Positionen. Abdeckung wie
  `money.ts`, und die Datei erscheint in `coverage-final.json`.
- `data/kasse.ts`: Argumentabbildung (Schlüssel `snake_case`, `menge` als Zahl, beide
  Behauptungen aus dem Auftrag, `p_kassiert_am` aus dem Auftrag, `abortSignal` gesetzt);
  Abbruch durch das Signal → Klasse `netz` — der Fall fälscht die Meldung als
  `TimeoutError: …` mit Status 0, damit er nur über den durchgereichten Status grün wird;
  Antwortabbildung inklusive `bereits_gebucht`; `23503` und `23502` bekommen den Satz bei
  erhaltener Klasse und erhaltenem Code; SK-Codes gehen unverändert durch;
  `ladeKassenartikel` liefert deaktivierte Artikel mit `angeboten: false` und rechnet die
  Markierungen an der Grenze (`menge = mindestbestand` ist nicht darunter); `ladeKasse`
  ruft genau drei Leser.
- `data/preisliste.ts`: eine Zeile → Domänenform; keine Zeile → `AppError` mit Satz.
- `datetime.ts`: `geraetezeitJetzt` liefert einen vollen ISO-Zeitstempel; `ganzzahl.ts`:
  `ganzzahlBereichSatz(1, 999)` nennt beide Grenzen; `errors.ts`: `TimeoutError` ohne
  Status ist `netz`.
- `Geldfeld.dom.test.tsx`: die Fälle, die heute in `Artikel.dom.test.tsx` am Geldfeld
  hängen, ziehen um, dazu `disabled`; die Artikelmaske behält ihre Speicherfälle und
  bekommt die zwei R133-Fälle.

**DOM-Tests je Baustein**, damit RED vor GREEN je Aufgabe schneidbar ist (Gerüst wie
bisher: `fireEvent`, kein user-event, kein jest-dom, hängende Promises von Hand aufgelöst,
`aria-busy` erst „an" dann „aus", Mikrotask gespült):

- `Kacheln.dom.test.tsx`: Reiter nur für Kategorien mit Kachel, in Sortierreihenfolge;
  Pfeiltasten; Suche über den Anzeigenamen („pils 0,5") mit Leerzustand; Kachel ohne
  Preis `aria-disabled` ohne Wirkung; nicht angebotene Artikel fehlen; Bestandsmarke mit
  Text und Screenreader-Zusatz; Antippen meldet Artikel und Preis; `gesperrt` macht alle
  Kacheln `aria-disabled`.
- `Bonbereich.dom.test.tsx`: Mengenfeld mit `GANZZAHL_SATZ` bei „2.", Bereichssatz bei
  „0", „1000" und leer, sofortige Übernahme bei „5"; „−" bei 1 entfernt; „Kassieren" und
  „Verwerfen" bei leerem Bon `aria-disabled`, nie `disabled`; Verwerfen-Rückfrage mit
  „Ja, verwerfen"; Felder `disabled` und Knöpfe `aria-disabled` bei `gesperrt`; ein
  Sperrgrund steht als `role="status"` per `aria-describedby` an „Kassieren";
  `kassierenRef` zeigt auf „Kassieren".
- `Bezahlen.dom.test.tsx`: Vorschläge, leeres Feld heißt passend, Sperrgrund „Es fehlen …"
  als `role="status"`, Enter im Feld sendet nicht wider die Wache, unlesbar → `GELD_SATZ`,
  Geldfeld `disabled` in `laeuft`, Fehlerkasten mit „Bon erneut senden" in `ohneAntwort`.
- `Kasse.dom.test.tsx` (Datenmodule per `vi.mock`, Client `{}` als Prop,
  `SitzungKontext.Provider` je Rolle, `MemoryRouter`, Navigationssperre-Provider): Laden,
  Ladefehler mit „Erneut versuchen", Leerzustand je Rolle; erster Bon entsteht mit der
  Listenkennung; Buchung: Spion erhält Kennung, Positionen, beide Behauptungen,
  `p_kassiert_am` und ein Signal; Erfolg → Bestätigung mit Gegeben und Rückgeld, neuer Bon,
  genau ein Nachladen, `document.activeElement` ist „Kassieren"; `bereits_gebucht` wie
  Erfolg mit den Zahlen des Servers; `nachtraeglich`-Satz; keine Antwort → Sperre, „Bon
  erneut senden" ruft mit **derselben** Kennung, **demselben** `p_kassiert_am` und einem
  **anderen** Signal, Bestätigung trägt das Gegeben des ersten Versuchs; nur ein Knopf „Bon
  erneut senden" im Baum, bei offenem wie bei geschlossenem Dialog; „Bon verwerfen" in
  `laeuft` ohne Wirkung; Verwerfen mit zweiter Rückfrage und Fokus auf „Kassieren"; SK017
  wie keine Antwort; Abbruch durch das Signal wie keine Antwort; SK012 → Marke, „Kassieren"
  gesperrt mit Sperrgrund, Nachladen, Bon neu bepreist, Warnung, Kennung gleich; zweite
  Ablehnung nach angewandter Neubepreisung mit Uhrzeit-Satz, keine bei gescheitertem
  Nachladen; Verwerfen bei gesetzter Marke → Ankunft fasst den neuen Bon nicht an; Marke
  mit `ueberspringen` überspringt die erste Ankunft; SK016 und `23503` → Nachladen, nur der
  fehlende Artikel entfernt, der deaktivierte bleibt; SK021 → Position entfernt; SK014 →
  Satz, Bon bearbeitbar, „Zurück" lässt den Satz als Alert stehen; Ablehnung nach
  programmatischem `close` → Satz über dem Bon; „Kasse neu laden" mit Wache, in `fehler`
  nicht im Baum; Nachladen fasst den Bon ohne Marke nicht an; Ladefehler beim Nachladen
  lässt den Bon kassierbar mit der eingefrorenen Listenkennung; Antwort mit fremder Kennung
  → `console.warn` und Sperre; Antwort außerhalb `laeuft` → `console.warn`, sonst nichts;
  Reiterwahl nach Nachladen ohne die Kategorie fällt auf die erste zurück; Sperrsatz der
  Navigationssperre gesetzt in `laeuft`/`ohneAntwort`, sonst `null`.
- `Shell.dom.test.tsx`: der Benutzer sieht „Kasse" und „Bestand", in dieser Reihenfolge;
  „Kasse" verweist auf `/`; bei gesetztem Sperrsatz öffnet ein Navigationspunkt die
  Rückfrage statt zu wechseln, „Trotzdem verlassen" wechselt.

**Nur im Browser belegbar** (Handabnahme): Enter-Absenden im Geldfeld, Escape-Veto und
Close-Watcher, Fokusfalle des Dialogs, `noValidate`, das Layout mit Scrollflächen und
Spalten, `touch-action`, `beforeunload`. **In jsdom messbar:** Wachen, `aria-*` an und aus
mit hängenden Promises, `document.activeElement` nach `.focus()` von Hand, der
`console.warn`-Spion, Aufrufzähler erst nach der Ankunft.

**Mutationen** werden je Aufgabe gemessen und mit roter Zahl berichtet (Plan).

**Kein Playwright.** Die Kasse liegt hinter der Anmeldung; der Rauchtest bleibt lesend.
**Handabnahme** auf der Vorschau (deploy-preview, baut gegen dev) in Chrome und einmal
mobil (Safari oder Firefox): Antippen und Mengen mit dem Finger, Bezahlen mit Vorschlag
und Freifeld, Tastaturweg (Tab zur Kachel, Enter, Tab in den Bon, Enter auf „Kassieren",
Enter im Geldfeld), Nachladen ohne Sprung, Navigation und Neuladen mit gesperrtem Bon
werden zurückgefragt. Das Abnahmekriterium in zwei Teilen: **A** Netz aus → Buchen →
Zeitgrenze → Sperre → Netz an → „Bon erneut senden" → Bestätigung, in der Datenbank genau
ein Bon (belegt Sperre, Zeitgrenze und einmalige Buchung); **B** ein fetch-Wrapper, der die
**Antwort** der kassieren-Anfrage verwirft (wie die Handabnahme der Nachlese 2 die
Listen-GETs gehalten hat) → Sperre → „Bon erneut senden" → `bereits_gebucht` mit der Nummer
des ersten Versuchs (belegt die Idempotenz vom Client aus). Das Testdatum liegt in dev:
„zzz Handabnahme-Artikel (Nachlese 2c) 0,5 l" mit 2,70 € und Bestand 13.

## Ausdrücklich nicht in dieser Etappe

- **Storno und Bargeldvorgänge** (F-14, F-17) — Etappe 6. Das Schema steht, eine RPC
  gibt es nicht; die Kasse zeigt keinen Storno-Zugang und keinen Bonverlauf.
- **Offlinepuffer, Verbindungsanzeige, Realtime** (N-03, N-05) — Etappe 7. Bis dahin
  bleibt ein Bon ohne Antwort gesperrt im Bildschirm, nicht im Speicher; die Sperre mit
  Navigationssperre und `beforeunload` ist der Vorläufer des Puffers, nicht sein Ersatz,
  und die Restlücke (Absturz, Schließen wider die Rückfrage) ist oben benannt.
- **Kasseneröffnung und Abschluss** (F-50 bis F-56) — Etappe 8. Die Kasse prüft keine
  Eröffnung; `kassieren` tut es auch nicht.
- **Sonderlisten und Preislistenwechsel** (F-41, F-43, F-15 vollständig) — Etappe 10, mit
  der RPC für die aufgelöste Liste.
- **Bondruck, Bonverlauf, „letzter Bon"** — kein Ziel; die Bestätigung mit Bonnummer
  genügt am Tresen.
- **Stilrichtung** — die Tokens bleiben Platzhalter, bis der Nutzer die Richtung wählt.
- **Festschreiben des offenen Bons** — Etappe 7 entscheidet, zusammen mit dem Puffer.

## Nachtrag aus der Umsetzung (07.09.2026)

Die Umsetzung ist an neun Stellen über den Plan und diesen Entwurf hinausgegangen. Sie
stehen hier, weil eine Abweichung nachgezogen und nicht stillschweigend gebaut wird
(CLAUDE.md). Die ersten drei nennt Ruling R151 — Punkt 1 allerdings als Abweichung des
**Plans**, nicht des Entwurfs (siehe dort). Die Punkte 4 und 5 sind in Aufgabe 10
entschieden worden und betreffen Stellen, die der Entwurf gar nicht regelt; Punkt 6 ist in
der zweiten Fix-Runde nachgetragen worden, die Punkte 7 und 8 kommen aus den drei
beauftragten Reparaturen vom 07.09.2026, Punkt 10 aus der Entscheidung vom 08.09.2026.
Punkt 9 ist keine Abweichung, sondern ein gemessener Befund über den Client, der bisher
in keinem Dokument stand.

1. **`Bonbereich` bekommt das Prop `kassierenSperrgrund`** (R151). **Berichtigung:** Der
   **Plan** beschrieb die Sperre von „Kassieren“ ohne dieses Prop; der Entwurf trägt es
   seit `76a174d` an zwei Stellen — in der Bausteintabelle (`:360`, dort „Kassieren“ mit
   Sperrgrund) und im Schnittstellenblock (`:385`). Gegenüber dem Entwurf ist es also
   keine Abweichung. Grund: Der Bon-Bereich macht daraus `kassierenGesperrt`, zeigt den
   Satz und hängt ihn per `aria-describedby` an „Kassieren“ — der Knopf bleibt damit im
   Baum und sagt seinen Zustand an (R84/R87), statt zu verschwinden.
2. **Der Sperrhinweis bleibt während einer Wiederholung stehen** (R149). Läuft die
   Wiederholung aus dem Sperrhinweis, trägt sein Knopf `aria-busy` und hat Vorrang vor
   „Der Bon wird gebucht …“. Grund: Der geklickte Knopf muss im Baum bleiben und den
   Zustand ansagen (R84/R87); ersetzte ihn der Satz, verlöre der Fokus seinen Anker. Das
   Gegenstück im Dialog ist R154, siehe Punkt 6.
3. **Die Marke `nachAnkunft` trägt den ersten Satz der späteren Warnung** (R150). Der
   Entwurf legt ihre Form ausdrücklich auf **drei** Felder fest (`art`, `bonId`,
   `ueberspringen`; `:633`) — ein weiteres Feld weicht damit von einer **genannten** Form
   ab, nicht von Schweigen. Die Begründung steht in R150.
4. **Der Sperrhinweis steht auch, wenn der Browser den Dialog wider das Veto schließt**
   (Aufgabe 10, ohne eigene Ruling-Nummer). Die Seite prüft `wiederholtAus !== null`,
   nicht nur `'hinweis'`. Grund, gemessen: Schließt ein Close-Watcher (R30) den
   Bezahlen-Dialog, während eine **von dort** gestartete Wiederholung läuft, bliebe die
   Seite sonst ohne jeden Knopf stehen — gegen die Zusage dieses Entwurfs, dass in jedem
   Zustand genau ein „Bon erneut senden“ im Baum steht. Bei offenem Dialog erscheint der
   Kasten zusätzlich in der Statusregion, ohne Knöpfe, wie im Zustand „keine Antwort“.
5. **Bei einer Antwort mit fremder Bonkennung zeigt auch der Dialog den eigenen Satz**
   (Aufgabe 10, ohne eigene Ruling-Nummer). Der Entwurf nennt für diesen Fall nur
   `console.warn` und den Übergang; welchen Satz der Fehlerkasten **im Dialog** trägt,
   sagt er nicht. Gebaut ist: derselbe Satz wie im Sperrhinweis. Grund: „es kam keine
   Antwort“ wäre dort sachlich falsch, denn eine kam — nur zu einem anderen Bon.
6. **`Bezahlen` bekommt das Prop `wiederholtImDialog`** (R154) — das Gegenstück zu Punkt 2
   im Dialog: Wurde die Wiederholung **von hier** angestossen, bleibt der Fehlerkasten mit
   seinem Knopf auch während `laeuft` stehen, statt dem Satz „Der Bon wird gebucht …“ zu
   weichen (`src/kasse/Bezahlen.tsx:46-51` und `:166-169`). Grund: derselbe wie in Punkt 2
   — der geklickte Knopf muss im Baum bleiben und seinen Zustand ansagen (R84/R87). Der
   Schnittstellenblock oben führt das Prop **seit der zweiten Fix-Runde** mit; er hatte es
   zuvor nicht, obwohl er mit „Damit niemand rät, was hinein- und was zurückgeht“ auf
   Vollständigkeit verpflichtet ist.

7. **Die Marke `nachAnkunft` trägt `abDurchlauf` statt `ueberspringen`** (Reparatur A1 vom
   07.09.2026, Ruling R172). Der Entwurf legt die Form auf `art`, `bonId`, `ueberspringen`
   fest (`:633`) und lässt die Seite die **erste Ankunft überspringen**, wenn beim Ablehnen
   schon ein Nachladen lief. Gebaut ist jetzt: `useAsync` gibt `durchlaeufe` heraus — die
   Zahl der Durchläufe, die zu **Ende** gekommen sind —, die Marke hält mit `abDurchlauf`
   den Stand fest, den die Ablehnung vorgefunden hat (den schon laufenden Durchlauf
   eingerechnet), und angewandt wird die erste Ankunft eines **späteren** Durchlaufs.

   Grund, gemessen: Ein Abzählen von Ankünften verrechnet sich um genau einen, wenn ein
   Durchlauf **scheitert, während ohnehin nichts dasteht** — `daten` fällt dann von null
   auf null, und der Ankunftseffekt läuft gar nicht. Am Tresen zeigte sich das als Bon mit
   alten Preisen, leerer Statusregion und einem „Kassieren“, das mit „Die Preise werden neu
   geladen …“ gesperrt blieb, während nichts mehr lud (HALT-Liste 5c). Die Umstellung
   **entfernt** dabei die Sonderbehandlung, die derselbe Zustand aus einem anderen
   Startpunkt nötig gemacht hatte.

8. **Die Berührungsziele der Kasse sind vollständig auf `--spacing-touch-kasse`**
   (Reparatur A2 vom 07.09.2026). Der Entwurf verlangt das schon (`:716`); vier Stellen
   erfüllten es nicht, weil `Geldfeld` und `Ganzzahlfeld` kein `className` annahmen. Beide
   nehmen es jetzt und hängen es ans Ende ihrer eigenen Liste (Muster `Knopf`); gesetzt
   wird es **nur** von der Kasse — das Mengenfeld des Bon-Bereichs (mit
   `touch-manipulation`, wie `:478` es für diese Reihe verlangt) und das Feld „Gegeben“ des
   Bezahlen-Dialogs (ohne, denn `:716` nennt `touch-manipulation` für Kacheln, Mengen- und
   Vorschlagsknöpfe). Dazu der Verweis „Zur Artikelmaske“ im Leerzustand, der gar kein
   Berührungsziel trug, und die zwei Knöpfe der Rückfrage „Kasse verlassen?“ in der Shell.

   **Nicht** gehoben sind die Verwaltungsmasken, die Navigationspunkte und „Abmelden“:
   `index.css:48-52` führt das grössere Token ausdrücklich für den Tresen. Ein Fall sichert
   diese Abgrenzung eigens zu.

9. **Der Client wiederholt gescheiterte Leseabfragen von sich aus** (gemessen in der
   Handabnahme am 07.09.2026). Das ist keine Entscheidung dieser Etappe, sondern eine
   Eigenschaft von `@supabase/postgrest-js` — es steht aber in keinem Dokument, und es
   verlängert jeden Ladefehlerweg. Fällt das Netz aus, erzeugt **ein** Ladeversuch der
   Kasse **zwölf Anfragen in vier Runden** über rund **sieben Sekunden**, bevor der
   Fehlerkasten erscheint; solange steht „Die Kasse wird neu geladen …“. Die Zwölf sind
   kein Zufall: `ladeKasse` fährt drei Leser in einem `Promise.all`
   (`src/data/kasse.ts:76-84`), und jeder wird einmal versucht und dreimal wiederholt.
   Voreingestellt ist `retryEnabled = true`; wiederholt werden nur idempotente Anfragen
   (GET, HEAD, OPTIONS) bei Netzfehlern und bei den Status 503 und 520, höchstens dreimal,
   mit 1 s, 2 s und 4 s Wartezeit (`DEFAULT_MAX_RETRIES`, `RETRYABLE_METHODS`,
   `RETRYABLE_STATUS_CODES` in `@supabase/postgrest-js/dist/index.cjs`).

   **Zwei Dinge, gegen die deshalb niemand debuggen muss.** Das Kassieren ist ein
   `rpc`-Aufruf und damit POST — es wird **nie** von selbst wiederholt; jede Wiederholung
   eines Bons kommt vom Nutzer über „Bon erneut senden“, und die Idempotenz-Erzählung
   dieses Entwurfs bleibt vollständig. Und ein Abbruch durch `AbortSignal.timeout` ist von
   der Wiederholung ausgenommen (`AbortError` und `ABORT_ERR` werden sofort geworfen),
   der Fünfzehn-Sekunden-Deckel von `kassieren` bleibt also fünfzehn Sekunden und wächst
   nicht auf zweiundzwanzig.

   Abschaltbar wäre die Wiederholung je Abfrage mit `.retry(false)`. Sie ist bewusst
   **nicht** abgeschaltet: Am Tresen ist ein Fehler, der ein paar Sekunden später kommt,
   besser als einer, der bei jedem Funkloch sofort kommt.

10. **Rohtext und Fehlersatz einer Bonzeile überleben das Antippen der Kachel nicht mehr**
    (Entscheidung des Nutzers vom 08.09.2026, HALT-Liste 2). Dieser Entwurf regelt die
    Stelle nicht; der **Plan** schrieb ausdrücklich das Gegenteil vor. Gebaut ist jetzt:
    Der Angleich beim Rendern (`src/kasse/Bonbereich.tsx`) wirft einen Eintrag auch dann
    weg, wenn sich **seine** Menge geändert hat, ohne dass die Änderung aus diesem Feld
    kam.

    Der Vergleich mit dem eigenen Rohtext trägt die Unterscheidung: „Menge geändert“
    allein träfe auch das Tippen selbst — wer „05“ eingibt, setzt die Menge auf 5 und sähe
    sein Feld unter der Hand auf „5“ springen. Zwei Gegenproben sichern die Abgrenzung
    (eine **andere** Zeile ändert sich; die eigene Eingabe ist nur anders geschrieben).
    Der sichtbare Gewinn ist nicht nur der verschwundene Fehlersatz: Vorher zeigte das
    Feld nach einem Antippen weiter „3“, während die Zeile darüber schon 4 zählte.

Mit dieser Etappe steht `spezifikation_scheunenkasse.md` auf **v1.0**: Die oben unter
„Spezifikation v1.0“ aufgeführten Änderungen an F-10, F-11, F-12, F-13, F-15, an der
`kategorie`-Zeile des Datenmodells und an 7.3 sind dort eingetragen, samt Änderungsnotiz.
