# Etappe 5 — Die Kasse

Stand: 05.09.2026, adversarisch gegengeprüft 06.09.2026 · Grundlage:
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
| Preise im offenen Bon | **Der Server entscheidet beim Buchen, die Kasse bestätigt neu.** Der Bon zeigt die Preise vom Antippen und rechnet nie still um; beim Buchen gehen Preisliste und Summe als Behauptung mit; weicht der Server ab (SK012/SK013), zeigt die Kasse die neuen Preise und verlangt eine erneute Bestätigung. F-11/F-15 werden dafür präzisiert (siehe „Spezifikation v1.0"). |
| Architektur | **Reiner Bon-Kern plus `useAsync`.** Kein Store, kein Context: Die Seite lädt alles in einem `useAsync`, hält den Bon per `useReducer` über reine Funktionen und reicht Artikel und Preise als Props an die Kacheln. Etappe 7 tauscht die Quelle (Realtime) und hängt den Puffer vor die Datenfunktion. |
| Verkaufszeitpunkt | **Helfer `geraetezeitJetzt()` in `src/lib/datetime.ts`**, die einzige erlaubte Stelle für `new Date().toISOString()` — ein voller Zeitstempel der Gerätezeit, kein Datumsschnitt. Der Startprompt sagt „kein toISOString()"; gemeint ist die Regel aus CLAUDE.md (Datumsschnitt, Zeiträume im Browser), und dieser Helfer ist die eine, vom Nutzer entschiedene Ausnahme. |

**Warum kein Store und kein Context, obwohl der Gesamtplan sie vorsieht:** Der Gesamtplan
begründet die drei Zustandsebenen mit Realtime — „jedes Realtime-Ereignis würde das ganze
Raster neu rendern". Realtime ist Etappe 7. Heute lädt die Kasse beim Öffnen und nach
jeder Buchung, und dafür ist `useAsync` mit `laedtNach` die Hausform, die drei Nachlesen
lang geschärft wurde (R61, R85, R127, R130). Ein Store ohne Verbraucher wäre Gerüst; die
Kacheln lesen den Bestand aus einer Liste, die heute aus `useAsync` kommt und morgen aus
einem Kanal. Die Grenze, die Etappe 7 braucht, ist damit gezogen: Kacheln kennen keine
Datenquelle.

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
  `leseGanzzahl` mit Trim auf der Seite, Grenze 1 bis 999 im Leser der Seite mit einem
  neuen Satz `ganzzahlBereichSatz(von, bis)` in `src/lib/ganzzahl.ts` neben
  `ganzzahlAbSatz`; das Formular des Bezahlen-Dialogs mit `noValidate`.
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
Auftrag beim ersten „Buchen" ein und sperrt den Bon, solange ein Versuch ohne Antwort ist
(Abschnitt „Der Bon-Kern" und „Buchen").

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
  1000 Zeilen) gelten weiter und stehen in ihrem Kopfkommentar.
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
| `SK021` | kein Preis zum Zeitpunkt | Satz des Servers, Nachladen, Position fällt heraus |
| `SK010`, `SK011` | Vollständigkeit beim Commit | Satz als Ablehnung; erreichbar nur durch einen Programmfehler in der Funktion |
| `23503`, `23502` | Artikel während der Buchung gelöscht (R60 bzw. Totalverlust, oben) | eigener Satz aus `data/kasse.ts`, dann wie SK016 |
| Abbruch durch die Zeitgrenze | kein Antwort binnen 15 s | Klasse `netz`, also keine Antwort |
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
`pages/` oder `data/`.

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
Wiederholung unverändert wieder gibt. Sie ruft `kassieren` mit benannten Argumenten als
Objektliteral mit `satisfies Database['public']['Functions']['kassieren']['Args']`
(kein Cast nötig, beide Behauptungen sind optional und immer gesetzt): `p_bon_id`,
`p_positionen` als `[{ artikel_id, menge }]` mit `menge` als **JSON-Zahl**,
`p_kassiert_am`, `p_preisliste_id`, `p_erwartete_summe_cent`, und `.abortSignal(signal)`.
Ein Abbruch kommt als Klasse `netz` an (Muster `nutzerProfil.test.ts`). Die Antwort wird
über eine von Hand geführte `interface KassierenAntwort` in `Kassenantwort { bonId,
nummer, jahr, summeCent, preislisteId, nachtraeglich, bereitsGebucht }` übersetzt.
Übersetzt werden **zwei** Postgres-Codes: `23503` (R60) und `23502` (Totalverlust, oben)
bekommen den Satz „Ein Artikel des Bons wurde inzwischen gelöscht. Die Kasse lädt neu."
bei erhaltener Klasse und erhaltenem Code. Alles andere geht unverändert durch.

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
- **Aktionen:** `neuerBon(preislisteId)`, `hinzufuegen` (vorhanden → Menge +1, sonst neue
  Position), `erhoehen`, `verringern` (bei Menge 1 wird die Position entfernt),
  `mengeSetzen`, `entfernen`, `verwerfen` (→ neuer leerer Bon mit derselben Listenkennung),
  `neubepreisen(bon, preise, preislisteId)` (liefert den umgepreisten Bon **und** die
  Positionen, die keinen Preis mehr haben und deshalb herausfallen; setzt die
  Listenkennung neu — das ist der SK013-Fall), `abgleichen(bon, vorhandeneArtikelIds)`
  (entfernt Positionen, deren Artikel in der **ungefilterten** Menge fehlt, liefert sie
  zurück), `summeCent`.
- **Kennung:** `crypto.randomUUID()` beim Erzeugen des Bons, stabil für sein ganzes Leben.
  Einen neuen Bon mit neuer Kennung gibt es nach einer Buchung (Erfolg oder
  `bereits_gebucht`) und nach „Verwerfen". Wiederholungen tragen dieselbe Kennung (N-04).
  Nach einem Versuch **ohne Antwort** ist der Bon gesperrt: keine Änderung, bis eine
  Antwort da ist. So geht nie eine geänderte Fassung unter einer Kennung hinaus, unter der
  vielleicht schon gebucht ist — das Gegenstück zu R38/R43, siehe oben.
- **Grenzen** aus dem Vertrag: Menge 1 bis 999 je Position. `erhoehen` bleibt sichtbar bei
  999 stehen (die Zahl steht im Feld, nichts scheitert still); `mengeSetzen` nimmt nur 1 bis
  999 an, den Rest weist der Leser der Seite mit Satz ab. Mehr als 100 Einträge prüft der
  Client **nicht** vor — er schickt je Artikel genau einen, und am Tresen ist der Fall nicht
  erreichbar; der Server antwortet mit seinem SK014-Satz.
- Die Zeilensumme `menge × einzelpreisCent` und die Bonsumme sind Ganzzahlarithmetik in
  Cent; auf den Bildschirm kommen sie nur über `<Betrag>`.

Der Reducer kennt **keine Sperre und keinen Versuch** — beides ist Zustand der Seite (siehe
„Buchen"); die Seite ruft den Reducer nur, wenn der Versuch ruht.

## Neue Bausteine

| Datei | Zweck |
| --- | --- |
| `src/kasse/typen.ts` | Die Domänentypen der Kasse (oben). |
| `src/kasse/bonReducer.ts` | Der Bon-Kern (oben). |
| `src/kasse/Kacheln.tsx` | Suche, Kategorie-Reiter, Kachelraster und die Trefferliste. Kennt keine Datenquelle: bekommt Artikel und Preise als Props und meldet „antippen". |
| `src/kasse/Bonbereich.tsx` | Positionen mit Mengenknöpfen und Ganzzahlfeld, Summe, „Verwerfen", „Kassieren", darüber Bestätigung, Warnung oder Sperrhinweis. Hält den Rohtext der Mengenfelder. |
| `src/kasse/Bezahlen.tsx` | Der Dialog mit Summe, Gegeben-Vorschlägen, Geldfeld, Rückgeld und „Buchen". |
| `src/pages/Kasse.tsx` | Die Seite: `useAsync` über `ladeKasse`, `useReducer` über den Bon, der Versuch mit seinen Übergängen und Fehlerwegen, die Marke für den Abgleich nach der Ankunft. |
| `src/components/Geldfeld.tsx` | Das Geldfeld aus `Artikel.tsx`, herausgezogen, weil es zwei Aufrufer hat: exportiert `Geldfeld` (Props genau wie heute, samt `children`), `leseGeldfeld`, `Geldwert` und `GELD_SATZ`; `Artikel.tsx` importiert alle vier und verliert die lokalen Fassungen. |
| `src/lib/ganzzahl.ts` | bekommt `ganzzahlBereichSatz(von, bis)` → „Bitte eine ganze Zahl von 1 bis 999 eingeben." |
| `src/lib/datetime.ts` | bekommt `geraetezeitJetzt()`, Kopfkommentar nachgezogen. |
| `src/components/Shell.tsx` | „Kasse" als erster Punkt für alle Rollen, mit `end` am Link auf `/`; ein Prop `breit`, das `<main>` ohne Breitenbegrenzung und Innenabstand und mit `min-h-0`-Kette rendert, damit die Kasse eigene Scrollflächen haben kann. Die Kasse hängt als eigene Layout-Route `<Shell breit />` in `App.tsx`, die übrigen Seiten bleiben unter `<Shell />`. |
| `src/index.css` | ein Token `--spacing-touch-kasse: 3.25rem` (52 px, Canvas) neben `--spacing-touch` (44 px, N-01 als Untergrenze). |
| `vitest.config.ts` | Schwelle für `bonReducer.ts`, Kommentar am toten Eintrag. |
| `CLAUDE.md` | der Satz zu `import type` aus `src/kasse/typen.ts` in `src/data/`. |

Entfernt wird `src/pages/Start.tsx` — die Kasse ist die Startseite.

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
übernimmt die Suche.

**Suche** (F-10, „durchsuchbare Liste"): ein `<input type="search">` mit Label „Artikel
suchen" und `autoComplete="off"` über den Reitern. Solange es Text trägt, ersetzt eine flache
Liste aller angebotenen Treffer über alle Kategorien das Raster. Gesucht wird im
zusammengesetzten Anzeigenamen (Bezeichnung und Größe, „Pils 0,5 l"), verglichen nach
`toLocaleLowerCase('de-DE')`, jedes Wort des Suchtexts einzeln enthalten. Eine Listenzeile
ist ebenfalls ein `<button>` mit denselben Angaben wie die Kachel und fügt beim Antippen
hinzu. Leerzustand „Keine Artikel zu „xyz"." Leeren des Feldes bringt Reiter und Raster
zurück.

### Der Bon-Bereich

`<section aria-label="Offener Bon">`. Je Zeile: Bezeichnung mit Größe, „Menge ×
Einzelpreis", die Zeilensumme über `<Betrag>`, dazu „−", das `<Ganzzahlfeld>` für die Menge,
„+" und „Entfernen", alle `touch-manipulation`, mit `aria-label` samt Artikelname („Pils 0,33
l, eine weniger").

**Das Mengenfeld** braucht je Zeile einen Rohtext und einen Satz, weil `Ganzzahlfeld` so
gebaut ist: `Bonbereich` hält `mengenText` und `mengenFehler` je `artikelId` als lokalen
Zustand (Muster der Zählmaske). Ein nicht angefasstes Feld zeigt `String(position.menge)`.
Beim Tippen wird der Text übernommen und, sobald er nach Trim mit `leseGanzzahl` lesbar und
zwischen 1 und 999 ist, sofort `mengeSetzen` gerufen. Beim Verlassen prüft `pruefe`:
unlesbar → `GANZZAHL_SATZ`, lesbar außerhalb 1 bis 999 oder leer → der Bereichssatz; der
Rohtext bleibt stehen, die Menge im Bon bleibt, wie sie war. „−", „+" und „Entfernen"
löschen den Eintrag der Zeile. Kein Formular um die Zeilen — Enter im Feld sendet nichts ab.

Darunter die Summe in `text-bon`, dann „Verwerfen" (zweit) und „Kassieren" (haupt). Leerer
Bon: „Noch keine Position. Artikel antippen." Beide Knöpfe **bleiben bei leerem Bon im
Baum** mit `aria-disabled` und Wache, damit der Fokus nach dem Buchen auf „Kassieren"
zurückkehren kann (R14, R84). „Verwerfen" bei gefülltem Bon fragt im `Dialog` zurück („Bon
mit 3 Positionen verwerfen?", Knöpfe „Verwerfen" und „Zurück").

Über dem Bon-Bereich, in **einer** Statusregion (`role="status"`): die Bestätigung der
letzten Buchung, oder die Warnung nach einer Neubepreisung, oder der Sperrhinweis — nie zwei
Regionen für dasselbe Ereignis; ein Kasten darf mehrere Sätze tragen (etwa die Liste der
entfernten Positionen). Die Ablehnung eines Versuchs (Fehlerweg 5) steht als `role="alert"`
in demselben Bereich, wenn der Dialog zu ist.

Der Bon-Bereich wird in **jeder** Phase außer dem allerersten `laedt` gerendert — auch in
`fehler` nach einem gescheiterten Nachladen, denn buchen braucht die Liste nicht.

**Der offene Bon lebt im Speicher der Seite.** Solange kein Versuch läuft und keiner ohne
Antwort ist, verwirft ein Neuladen der Seite oder ein Wechsel zu „Bestand" den Bon
folgenlos: nichts ist gebucht, kein Geld ist verloren. **Läuft ein Versuch oder ist einer
ohne Antwort, kann der Bon serverseitig gebucht sein.** Für genau diese Zustände hält die
Seite einen `beforeunload`-Hörer (der Browser fragt nach) und einen Router-Blocker
(`useBlocker` aus `react-router`) mit dem Sperrsatz; wer trotzdem geht, bekommt beim
nächsten Öffnen der Kasse **nichts** zurück — das ist die benannte Restlücke (Absturz des
Tabs, Schließen wider die Rückfrage), die erst der Puffer aus Etappe 7 schließt, indem er
den Auftrag vor dem Senden festschreibt. Der Entwurf verspricht hier nicht mehr, als er
hält.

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
Absenden per Enter.

Gegeben und Rückgeld werden **nicht gespeichert** — sie sind die Hilfe aus F-12 und stehen
nur in der Bestätigung.

### Buchen — die Antwort ist eine Tatsache

Der Buchungsvorgang lebt in der Seite als **Versuch**, nicht im Dialog; der Dialog zeigt
ihn nur an:

```
versuch =
  | { status: 'ruhe' }
  | { status: 'laeuft';      auftrag: Auftrag }
  | { status: 'ohneAntwort'; auftrag: Auftrag; fehler: AppError }
  | { status: 'abgelehnt';   fehler: AppError }
```

Übergänge: „Buchen" → `laeuft` mit dem **eingefrorenen Auftrag** (Kennung, Positionen,
`geraetezeitJetzt()` **einmal** gezogen, Listenkennung aus dem Bon, angezeigte Summe);
Antwort (Erfolg, `bereits_gebucht`) → `ruhe` und `neuerBon`; Fehlerwege 2, 3, 4 → `ruhe`;
Fehlerweg 5 → `abgelehnt`; Klasse `netz`/`auth` oder SK017 → `ohneAntwort`; „Bon erneut
senden" → `laeuft` mit **demselben** Auftrag; „Bon verwerfen" nach der zweiten Rückfrage →
`ruhe` und `neuerBon`. Alle Handler von Kacheln, Bon-Bereich und Reducer prüfen
`versuch.status === 'ruhe'`; in `laeuft` und `ohneAntwort` ist der Bon gesperrt.

Das ist der Unterschied zur Öffnungskennung der Verwaltermasken (R79): Dort wird ein spätes
Ergebnis verworfen, weil es zu einem Formular gehört, das es nicht mehr gibt. Eine Buchung
dagegen ist eine Tatsache in der Datenbank — ein Erfolg, der eintrifft, nachdem der Browser
den Dialog wider das Veto geschlossen hat (Close-Watcher, R30), muss **trotzdem**
verarbeitet werden, sonst bleibt ein gebuchter Bon offen und wird ein zweites Mal erfasst.
Verglichen wird deshalb die **Bonkennung** der Antwort mit der des Auftrags; passt sie
nicht, protokolliert `console.warn` Satz und Antwort (R101) und der Versuch geht auf
`ohneAntwort` — unklar, ob gebucht wurde, also Sperre statt Stillstand. Konstruktiv kann das
nicht eintreten, weil der Bon während eines Versuchs gesperrt ist; das Netz bleibt, wie in
R89.

Ablauf beim Klick auf „Buchen":

1. `versuch = laeuft`; „Buchen" `aria-busy` mit Wache, „Zurück" `disabled`, Dialog
   `schliessbar={false}` (R30); Status „Der Bon wird gebucht …" (R92); Kacheln und
   Zeilenknöpfe `aria-disabled`, Mengenfelder `disabled` (R48/R86).
2. `kassiereBon(client, auftrag, AbortSignal.timeout(15_000))`. **Die Zeitgrenze ist
   Pflicht:** Ein Browser bricht einen hängenden fetch nicht von selbst ab (der Kopf von
   `nutzerProfil.ts` sagt es), und ohne sie stünde die Kasse für immer in `laeuft` — ohne
   „Bon erneut senden", ohne „Bon verwerfen", mit Neuladen als einzigem Ausweg und damit
   auf dem Weg in die Doppelbuchung. Der Abbruch kommt als Klasse `netz` an.
3. **Antwort** (Erfolg oder `bereits_gebucht`): `ruhe`, Dialog zu, neuer leerer Bon, und
   die Seite setzt den Fokus **selbst** über eine `kassierenRef` auf „Kassieren" — die
   Rückgabe des Dialog-Bausteins (R14) bleibt als Netz, trägt aber nicht auf dem
   Wiederholungsweg aus dem Sperrhinweis, dessen Knopf mit der Antwort verschwindet.
   Bestätigung als Status: „Bon 17/2026 gebucht: 9,50 €. Gegeben 10,00 €, Rückgeld 0,50
   €." (JSX mit `<Betrag>`; ohne Gegeben nur der erste Satz); bei `nachtraeglich`
   zusätzlich „Der Verkaufszeitpunkt liegt in einem abgeschlossenen Zeitraum; der Bon ist
   als nachträglich gekennzeichnet." Die Bestätigung bleibt bis zum nächsten Antippen.
   Danach `neuLaden()`, die Kacheln bleiben stehen (R85). Bei `bereits_gebucht` gelten
   Nummer und Summe des Servers — der erste Versuch war durchgegangen.
4. **Fehler**, verzweigt über Klasse und Code, nie über den Text — die fünf Wege unten.

### Die fünf Fehlerwege

1. **Keine Antwort** (Klasse `netz` oder `auth`, auch der Abbruch durch die Zeitgrenze;
   dazu SK017). `versuch = ohneAntwort`. Ist der Dialog offen, zeigt er den Fehlersatz als
   Fehlerkasten mit „Bon erneut senden" (derselbe Auftrag) neben „Zurück"; „Zurück"
   schließt ihn. Über dem Bon steht in jedem Fall der Sperrhinweis, Titel „Keine Antwort
   vom Server", Satz „Der Bon wurde abgeschickt, es kam aber keine Antwort. Bitte erneut
   senden — es wird nichts doppelt gebucht." mit den Knöpfen „Bon erneut senden" und „Bon
   verwerfen". „Bon erneut senden" bucht **direkt** ohne Dialog (Gegeben bleibt aus dem
   ersten Versuch in der Seite) und trägt währenddessen `aria-busy`; Kacheln und
   Zeilenknöpfe `aria-disabled`, Mengenfelder `disabled`. Es gibt höchstens einen Knopf
   „Bon erneut senden" im Baum — das „Erneut versuchen" des Ladefehlers heißt anders.
   Entsperrt wird nur durch eine Antwort. „Bon verwerfen" verlangt eine zweite Rückfrage:
   „Der Bon ist möglicherweise schon gebucht. Verwerfen heißt: nicht noch einmal
   erfassen." Danach `ruhe`, neuer Bon, Fokus auf „Kassieren".
2. **Preise geändert** (SK012, SK013). `ruhe`, Dialog zu, Marke `nachAnkunft =
   'neubepreisen'`, `neuLaden()`. Ein Effekt auf die Identität von `zustand.daten` wendet
   bei gesetzter Marke `neubepreisen(bon, daten.preise, daten.preisliste.id)` an und
   löscht sie; Positionen ohne Preis fallen heraus. Warnung über dem Bon, Titel „Preise
   haben sich geändert", Satz „Die Preise haben sich geändert, während der Bon offen war.
   Bitte den Bon prüfen und erneut kassieren.", dazu je entfernter Position „„Pils 0,33 l"
   hat keinen Preis mehr und wurde entfernt." Kennung bleibt, nichts war gebucht,
   „Kassieren" ist frei. Scheitert das Nachladen, steht der Ladefehler-Kasten von
   `useAsync` mit seinem „Erneut versuchen"; die Marke bleibt, bis Daten ankommen.
   **Bekannte Grenze:** Geht die Geräteuhr nach und hat sich ein Preis im Rückstand
   geändert, bepreist der Server zu einem älteren Zeitpunkt als die Preiskarte — die Kasse
   liefe in eine Schleife aus SK012. Sie zählt deshalb aufeinanderfolgende SK012 desselben
   Bons; ab dem zweiten ergänzt die Warnung „Bleibt die Meldung, bitte die Uhrzeit des
   Geräts prüfen."
3. **Artikel verschwunden** (SK016, `23503`, `23502` — R60). `ruhe`, Dialog zu, Marke
   `nachAnkunft = 'abgleichen'`, `neuLaden()`; nach der Ankunft `abgleichen(bon, alle
   Kennungen aus daten.artikel)`, die entfernten Positionen als Warnung, Titel „Artikel
   nicht mehr vorhanden", je Position „„Pils 0,33 l" gibt es nicht mehr und wurde aus dem
   Bon entfernt." Ein nur deaktivierter Artikel bleibt im Bon. Kennung bleibt. Der gleiche
   Mechanismus wie Weg 2, nur mit anderer Marke.
4. **Kein Preis** (SK021). Wie 2, mit dem Satz des Servers.
5. **Geprüfte Ablehnung mit Satz** (SK014, SK015, SK030, SK020, SK001, SK010, SK011 und
   alles Übrige). `versuch = abgelehnt` mit dem Satz: Ist der Dialog offen, steht er dort
   als Fehlerkasten; ist er zu (Close-Watcher), steht derselbe Satz als `role="alert"`
   über dem Bon, Titel „Buchung abgelehnt" — das Muster aus R30 (3). Bon bleibt offen und
   bearbeitbar, „Buchen" wieder frei; jede Änderung am Bon und jedes Öffnen des Dialogs
   setzt `ruhe`. Unbekannte Codes bekommen den Ersatzsatz aus `errors.ts`.

### Bedienung und Barrierefreiheit

- Kacheln und Listenzeilen sind Knöpfe; Antippen lässt den Fokus auf der Kachel, damit
  schnelles Weitertippen geht. Reiter als `role="tablist"` mit Pfeiltasten (`fireEvent.keyDown`
  in jsdom messbar), das Raster als `role="tabpanel"`.
- Kein `disabled` an Knöpfen, die den Fokus tragen (R46/R84/R87): gesperrt wird über
  `aria-disabled` oder `aria-busy` plus Wache; `Knopf` dimmt alle drei gleich. `disabled`
  gilt für Eingabefelder während einer Sperre (R48/R86) und für „Zurück" im Dialog
  während des Buchens, wie „Abbrechen" in den Verwaltermasken.
- Live-Regionen: Bestätigung, Nachladen, Neubepreisung und Sperre als `role="status"`
  (höflich, R37/R85); der Sperrgrund am „Buchen"-Knopf als `role="status"` per
  `aria-describedby` (R40); Ablehnung im Dialog und Ladefehler als `role="alert"`.
- Fokus: Der Bezahlen-Dialog gibt ihn an „Kassieren" zurück, der Verwerfen-Dialog an
  „Verwerfen" (Dialog-Baustein, R14); nach Erfolg und nach Verwerfen aus der Sperre setzt
  die Seite ihn ausdrücklich auf „Kassieren", das im Baum bleibt — der Fokus landet nie
  auf `body`.
- Alle Berührungsziele mindestens `--spacing-touch-kasse`; Kacheln, Mengenknöpfe und
  Vorschlagsknöpfe tragen `touch-manipulation` gegen die Doppeltipp-Verzögerung.

### Nachladen

Ein Knopf „Kasse neu laden" im Kopf der Seite (mit `aria-busy` und Wache wie „Neu laden"
in der Bestandsansicht, und wie dort in der Phase `fehler` nicht gerendert — dort steht das
„Erneut versuchen" des Ladefehlers) und automatisch nach jeder Buchung. Während `laedtNach`
bleibt alles bedienbar; das Raster trägt `aria-busy`, darüber steht „Die Kasse wird neu
geladen …". Der offene Bon wird von einem Nachladen **nie** angefasst, außer wenn die
Marke `nachAnkunft` gesetzt ist (Fehlerwege 2 bis 4). Ein gescheitertes Nachladen zeigt den
Fehlerkasten mit „Erneut versuchen"; der Bon bleibt daneben stehen und bleibt kassierbar,
weil Listenkennung und Preise im Bon eingefroren sind.

Der Bestand auf den Kacheln kommt aus der Datenlast beim Öffnen und nach jedem Nachladen,
als Absolutwert (N-03). Kein lokales Herunterzählen, keine Live-Aktualisierung: Realtime
ist Etappe 7 und tauscht nur die Quelle.

## Fehler und Leerzustände

Der Satz wird an der Aufrufstelle gewählt (Etappe 4, „Fehler und Leerzustände"). Kästen
tragen einen Titel ohne Punkt (Baustein `Hinweis`). Die Sätze dieser Etappe:

- Laden: „Erneut versuchen" am Fehlerkasten; Nachladen: „Die Kasse wird neu geladen …".
- Keine Kachel: „Es gibt keine aktiven Artikel in einer aktiven Kategorie." — ab
  Verwalter mit dem Verweis auf die Artikelmaske, für Benutzer ohne.
- Keine Treffer: „Keine Artikel zu „xyz"."
- Kachel ohne Preis: „Kein Preis hinterlegt".
- Leerer Bon: „Noch keine Position. Artikel antippen."
- Mengenfeld: `GANZZAHL_SATZ` bei Unlesbarem, „Bitte eine ganze Zahl von 1 bis 999
  eingeben." bei Leerem und außerhalb des Bereichs.
- Geldfeld: „Bitte einen Betrag wie 3,50 eingeben."; nicht reichend: „Es fehlen 1,50 €".
- Buchen: „Der Bon wird gebucht …"; Bestätigung „Bon 17/2026 gebucht: 9,50 €. Gegeben
  10,00 €, Rückgeld 0,50 €."; nachträglich: „Der Verkaufszeitpunkt liegt in einem
  abgeschlossenen Zeitraum; der Bon ist als nachträglich gekennzeichnet."
- Keine Antwort (Titel „Keine Antwort vom Server"): „Der Bon wurde abgeschickt, es kam
  aber keine Antwort. Bitte erneut senden — es wird nichts doppelt gebucht."; Verwerfen
  dann: „Der Bon ist möglicherweise schon gebucht. Verwerfen heißt: nicht noch einmal
  erfassen."
- Preise (Titel „Preise haben sich geändert"): „Die Preise haben sich geändert, während
  der Bon offen war. Bitte den Bon prüfen und erneut kassieren."; „„Pils 0,33 l" hat
  keinen Preis mehr und wurde entfernt."; ab dem zweiten SK012 „Bleibt die Meldung, bitte
  die Uhrzeit des Geräts prüfen."
- Artikel verschwunden (Titel „Artikel nicht mehr vorhanden"): „Ein Artikel des Bons
  wurde inzwischen gelöscht. Die Kasse lädt neu."; „„Pils 0,33 l" gibt es nicht mehr und
  wurde aus dem Bon entfernt."
- Ablehnung (Titel „Buchung abgelehnt"): der Satz des Servers.
- Verwerfen: „Bon mit 3 Positionen verwerfen?"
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
  Server ab, lehnt er mit SK012/SK013 ab und die Kasse verlangt eine Bestätigung zu den
  neuen Preisen. Das ist der Widerspruch, den der Abgleich der Spezifikation gegen die
  Datenbank aufgedeckt hat — F-45 und 7.3 hatten ihn längst zugunsten des Servers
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
  `neuerBon`/`verwerfen`; `neubepreisen` setzt Preise und Listenkennung neu und meldet die
  Herausgefallenen; `abgleichen` entfernt nur fehlende Kennungen, nicht deaktivierte;
  `summeCent` über mehrere Positionen. Abdeckung wie `money.ts`, und die Datei erscheint
  in `coverage-final.json`.
- `data/kasse.ts`: Argumentabbildung (Schlüssel `snake_case`, `menge` als Zahl, beide
  Behauptungen aus dem Auftrag, `p_kassiert_am` aus dem Auftrag, `abortSignal` gesetzt);
  Abbruch durch das Signal → Klasse `netz`; Antwortabbildung inklusive `bereits_gebucht`;
  `23503` und `23502` bekommen den Satz bei erhaltener Klasse und erhaltenem Code;
  SK-Codes gehen unverändert durch; `ladeKassenartikel` liefert deaktivierte Artikel mit
  `angeboten: false` und rechnet die Markierungen an der Grenze (`menge = mindestbestand`
  ist nicht darunter); `ladeKasse` ruft genau drei Leser.
- `data/preisliste.ts`: eine Zeile → Domänenform; keine Zeile → `AppError` mit Satz.
- `datetime.ts`: `geraetezeitJetzt` liefert einen vollen ISO-Zeitstempel; `ganzzahl.ts`:
  `ganzzahlBereichSatz(1, 999)` nennt beide Grenzen.
- `Geldfeld.dom.test.tsx`: die Fälle, die heute in `Artikel.dom.test.tsx` am Geldfeld
  hängen, ziehen um; die Artikelmaske behält ihre Speicherfälle und bekommt die zwei
  R133-Fälle.

**DOM-Tests je Baustein**, damit RED vor GREEN je Aufgabe schneidbar ist (Gerüst wie
bisher: `fireEvent`, kein user-event, kein jest-dom, hängende Promises von Hand aufgelöst,
`aria-busy` erst „an" dann „aus", Mikrotask gespült):

- `Kacheln.dom.test.tsx`: Reiter nur für Kategorien mit Kachel, in Sortierreihenfolge;
  Pfeiltasten; Suche über den Anzeigenamen („pils 0,5") mit Leerzustand; Kachel ohne
  Preis `aria-disabled` ohne Wirkung; nicht angebotene Artikel fehlen; Bestandsmarke mit
  Text und Screenreader-Zusatz; Antippen meldet den Artikel.
- `Bonbereich.dom.test.tsx`: Mengenfeld mit `GANZZAHL_SATZ` bei „2.", Bereichssatz bei
  „0", „1000" und leer, sofortige Übernahme bei „5"; „−" bei 1 entfernt; „Kassieren" und
  „Verwerfen" bei leerem Bon `aria-disabled`, nie `disabled`; Verwerfen-Rückfrage; Felder
  `disabled` und Knöpfe `aria-disabled` bei Sperre; Sperrhinweis mit „Bon erneut senden".
- `Bezahlen.dom.test.tsx`: Vorschläge, leeres Feld heißt passend, Sperrgrund „Es fehlen …"
  als `role="status"`, Enter im Feld sendet nicht wider die Wache, unlesbar → `GELD_SATZ`.
- `Kasse.dom.test.tsx` (Datenmodule per `vi.mock`, Client `{}` als Prop,
  `SitzungKontext.Provider` je Rolle und `MemoryRouter`): Laden, Ladefehler mit „Erneut
  versuchen", Leerzustand je Rolle; Buchung: Spion erhält Kennung, Positionen, beide
  Behauptungen, `p_kassiert_am` und ein Signal; Erfolg → Bestätigung, neuer Bon, genau ein
  Nachladen, `document.activeElement` ist „Kassieren"; `bereits_gebucht` wie Erfolg mit den
  Zahlen des Servers; `nachtraeglich`-Satz; keine Antwort → Sperre, „Bon erneut senden"
  ruft mit **derselben** Kennung und **demselben** `p_kassiert_am`, Verwerfen mit zweiter
  Rückfrage und Fokus auf „Kassieren"; SK017 wie keine Antwort; Abbruch durch das Signal
  wie keine Antwort; SK012 → Marke, Nachladen, Bon neu bepreist, Warnung, Kennung gleich,
  zweites SK012 mit Uhrzeit-Satz; SK016 und `23503` → Nachladen, nur der fehlende Artikel
  entfernt, der deaktivierte bleibt; SK021 → Position entfernt; SK014 → Satz, Bon
  bearbeitbar; Ablehnung nach programmatischem `close` → Satz über dem Bon; „Kasse neu
  laden" mit Wache, in `fehler` nicht im Baum; Nachladen fasst den Bon ohne Marke nicht an;
  Ladefehler beim Nachladen lässt den Bon kassierbar mit der eingefrorenen Listenkennung;
  Antwort mit fremder Kennung → `console.warn` und Sperre; Reiterwahl nach Nachladen ohne
  die Kategorie fällt auf die erste zurück.
- `Shell.dom.test.tsx`: der Benutzer sieht „Kasse" und „Bestand", in dieser Reihenfolge;
  „Kasse" verweist auf `/`.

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
Sperre → Netz an → „Bon erneut senden" → Bestätigung, in der Datenbank genau ein Bon (belegt
Sperre und einmalige Buchung); **B** ein fetch-Wrapper, der die **Antwort** der
kassieren-Anfrage verwirft (wie die Handabnahme der Nachlese 2 die Listen-GETs gehalten
hat) → Sperre → „Bon erneut senden" → `bereits_gebucht` mit der Nummer des ersten
Versuchs (belegt die Idempotenz vom Client aus). Das Testdatum liegt in dev: „zzz
Handabnahme-Artikel (Nachlese 2c) 0,5 l" mit 2,70 € und Bestand 13.

## Ausdrücklich nicht in dieser Etappe

- **Storno und Bargeldvorgänge** (F-14, F-17) — Etappe 6. Das Schema steht, eine RPC
  gibt es nicht; die Kasse zeigt keinen Storno-Zugang und keinen Bonverlauf.
- **Offlinepuffer, Verbindungsanzeige, Realtime** (N-03, N-05) — Etappe 7. Bis dahin
  bleibt ein Bon ohne Antwort gesperrt im Bildschirm, nicht im Speicher; die Sperre mit
  `beforeunload` und Router-Blocker ist der Vorläufer des Puffers, nicht sein Ersatz, und
  die Restlücke (Absturz, Schließen wider die Rückfrage) ist oben benannt.
- **Kasseneröffnung und Abschluss** (F-50 bis F-56) — Etappe 8. Die Kasse prüft keine
  Eröffnung; `kassieren` tut es auch nicht.
- **Sonderlisten und Preislistenwechsel** (F-41, F-43, F-15 vollständig) — Etappe 10, mit
  der RPC für die aufgelöste Liste.
- **Bondruck, Bonverlauf, „letzter Bon"** — kein Ziel; die Bestätigung mit Bonnummer
  genügt am Tresen.
- **Stilrichtung** — die Tokens bleiben Platzhalter, bis der Nutzer die Richtung wählt.
- **Festschreiben des offenen Bons** — Etappe 7 entscheidet, zusammen mit dem Puffer.
