# Etappe 5 — Die Kasse

Stand: 05.09.2026 · Grundlage: `spezifikation_scheunenkasse.md` v0.9 (wird mit dieser Etappe
v1.0), Umsetzungsplan E5 (F-10 bis F-12, F-15 Basis, F-16, N-01) · Voraussetzung: Etappe 4 mit
beiden Nachlesen ist auf `main` und in prod (Merge a946d9e, prod 25 Migrationen).

## Zweck

Etappe 5 macht die Anwendung zum ersten Mal nützlich: Eine Tresenkraft tippt Getränke an,
sieht die Summe, kassiert und bekommt eine Bonnummer. Alles, was dafür in der Datenbank
nötig ist, steht seit Etappe 3 — `kassieren` als idempotente `security definer`-Funktion,
die Preisauflösung, die Buchungstabellen ohne Schreibrecht. Diese Etappe baut deshalb
**ausschließlich Oberfläche und Datenschicht**; sie bringt keine Migration und keine neue
Datenbankfunktion. Jede Stelle, an der sie eine gebraucht hätte, steht unten mit dem
Grund, warum nicht.

Das Abnahmekriterium, das etwas beweist, ist das aus dem Gesamtplan für E3 — jetzt vom
Client aus:

> Derselbe Bon zweimal abgeschickt (Netz weg, „Erneut versuchen") ergibt **genau einen**
> Bon mit **einer** Bonnummer, und der Bestand fällt **einmal**. Die Kasse zeigt danach
> die Nummer des ersten Versuchs.

Und das aus dem Abnahmedrehbuch: 3 × Pils + 1 × Cola = 8,50 €, gegeben 10,00 € →
Rückgeld 1,50 €, Bestand fällt exakt.

## Entscheidungen dieser Sitzung

| Frage | Entscheidung |
| --- | --- |
| Reihenfolge | **Erst Etappe 5 entwerfen.** Der erste prod-Admin (Runbook 1.4) bleibt ein Dashboard-Handgriff, der unabhängig davon jederzeit geht. |
| Umfang der Sitzung | **Nur Entwurf und Plan**, gebaut wird in der nächsten Sitzung. |
| Visuelle Richtung | **Layout aus dem Canvas, Stil offen.** Alle drei Richtungen (A Werkbank, B Scheune, C Signal) zeigen denselben Aufbau; der wird zum Layout. Farben, Schriften und Kanten bleiben Platzhalter-Tokens in `src/index.css`, der Tausch ist eine Änderung an einer Datei. |
| Preisliste | **Nur Anzeige der Standardliste** (F-15 Basis). Sonderlisten, Zeitfenster und der manuelle Wechsel sind Etappe 10, ebenso die RPC, die die aufgelöste Liste liefert. |
| iOS-Tastatur (R121) | **Bleibt so**, vom Nutzer bei der Freigabe der Nachlese 2 bestätigt. |
| Buchungsablauf | **Bestätigungsschritt mit Gegeben und Rückgeld.** „Kassieren" öffnet den Dialog „Bezahlen", erst „Buchen" schickt den Bon. Ein Tipp mehr je Bon, dafür ein Moment zum Prüfen — in dieser Etappe gibt es noch keinen Storno, ein Fehlgriff stünde bis Etappe 6 unkorrigierbar im Kassenbuch. |
| Kachel ohne Verkaufspreis | **Zeigen, gesperrt, mit Satz.** Ein aktiver Artikel ohne Preis (R54) steht gedämpft in seiner Kategorie mit „Kein Preis hinterlegt" und ist nicht antippbar. Niemand rätselt, wo das Getränk geblieben ist. |
| Preise im offenen Bon | **Der Server entscheidet beim Buchen, die Kasse bestätigt neu.** Der Bon zeigt die Preise vom Antippen und rechnet nie still um; beim Buchen gehen Preisliste und Summe als Behauptung mit; weicht der Server ab (SK012/SK013), zeigt die Kasse die neuen Preise und verlangt eine erneute Bestätigung. F-11/F-15 werden dafür präzisiert (siehe „Spezifikation v1.0"). |
| Architektur | **Reiner Bon-Kern plus `useAsync`.** Kein Store, kein Context: Die Seite lädt alles in einem `useAsync`, hält den Bon per `useReducer` über reine Funktionen und reicht den Bestand als Prop an die Kacheln. Etappe 7 tauscht die Quelle (Realtime) und hängt den Puffer vor die Datenfunktion. |
| Verkaufszeitpunkt | **Helfer `geraetezeitJetzt()` in `src/lib/datetime.ts`**, die einzige erlaubte Stelle für `new Date().toISOString()` — ein voller Zeitstempel der Gerätezeit, kein Datumsschnitt. |

**Warum kein Store und kein Context, obwohl der Gesamtplan sie vorsieht:** Der Gesamtplan
begründet die drei Zustandsebenen mit Realtime — „jedes Realtime-Ereignis würde das ganze
Raster neu rendern". Realtime ist Etappe 7. Heute lädt die Kasse beim Öffnen und nach
jeder Buchung, und dafür ist `useAsync` mit `laedtNach` die Hausform, die drei Nachlesen
lang geschärft wurde (R61, R85, R127, R130). Ein Store ohne Verbraucher wäre Gerüst; die
Kacheln lesen den Bestand aus einer Karte, die heute aus `useAsync` kommt und morgen aus
einem Kanal. Die Grenze, die Etappe 7 braucht, ist damit gezogen: Kacheln kennen keine
Datenquelle.

## Was die Kasse aus den Nachlesen übernimmt

Die Punkte, die der Startprompt ausdrücklich verlangt, mit der Stelle im Entwurf:

- **Artikel ohne Verkaufspreis** (N3/R54, `kassieren` wirft SK021): die gesperrte Kachel
  (Abschnitt „Kacheln und Suche") und der Fehlerweg 4, falls ein Preis zwischen Antippen
  und Buchen verschwindet.
- **„Artikel verschwunden"** (R60, rohes `23503`): Fehlerweg 3 — eigener Satz in
  `data/kasse.ts`, Nachladen der Kacheln, Positionen des fehlenden Artikels fallen mit
  Satz heraus.
- **Mengenfelder als `<Ganzzahlfeld>`** (R99/R122): das Mengenfeld im Bon-Bereich, Leser
  `leseGanzzahl` mit Trim auf der Seite, Grenze 1 bis 999 im Leser der Seite, Satz aus
  `ganzzahlAbSatz` nach oben ergänzt; das Formular des Bezahlen-Dialogs mit `noValidate`.
- **Nachladen ohne Abbau** (R61/R85/R127/R130): Abschnitt „Nachladen". Die Seitenwachen
  lesen `laedtNach` (R100) und sind Gurt, keine Sperre.
- **Knöpfe, die den Fokus tragen, nie `disabled`** (R46/R84/R87): „Kassieren" und
  „Verwerfen" bleiben bei leerem Bon im Baum mit `aria-disabled`; während des Buchens
  `aria-busy`. **Späte Ergebnisse** (R79): siehe „Buchen — die Antwort ist eine
  Tatsache". **Kein stiller Rückweg** (R101): jeder Zweig setzt Zustand oder ruft
  `console.warn` mit Satz und Fehlerobjekt.

Ein Punkt aus den Nachlesen wird ausdrücklich **nicht** übernommen, und das ist die
wichtigste Zeile dieses Entwurfs: **„Kennung je Versuch" (R38/R43) gilt für die Kasse
nicht.** Die Zählmaske darf nach einer Änderung eine neue Kennung ziehen, weil
`bestand_korrigieren` die Differenz zum laufenden Bestand bucht — eine Wiederholung
derselben Zahlen unter neuer Kennung ergibt Differenz 0. `kassieren` bucht **absolut**
(`bestand_bewegung.menge = - v_pos.menge`, `20260903100000_rpc_kassieren.sql:409-410`).
Eine neue Kennung nach einer verlorenen Antwort ergäbe einen zweiten Bon und einen
doppelten Bestandsabgang. Die Kasse hält die Kennung deshalb stabil und sperrt den Bon,
solange ein Versuch ohne Antwort ist (Abschnitt „Der Bon-Kern").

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
`bigint`, `jahr` `integer`, `summe_cent` `integer`. Beim Wiederholungsfall kommen die Werte
des gespeicherten Bons mit `bereits_gebucht: true`.

**Was die Funktion prüft, in ihrer Reihenfolge**, weil die Reihenfolge den Client etwas
angeht: SK001 (Profil) → SK014 (Kennung fehlt) → **schneller Idempotenzweg** (Bon
existiert → Antwort, keine weitere Prüfung) → SK030 (Zeit) → SK014 (Form, leer, mehr als
100 Artikel, Menge nicht `1..999`) → SK016 (unbekannter Artikel, **ohne Sperre**) → SK020
(keine Standardliste) → SK013 (Listenbehauptung) → Bepreisung je Artikel mit SK021 (kein
Preis) → SK015 (über 100.000.000 Cent) → SK012 (Summenbehauptung) → Bonnummer →
**sicherer Idempotenzweg** (`insert … on conflict do nothing`, SK017 nur bei einer
Schnappschuss-Anomalie) → Positionen und Bewegungen. Beim Commit können SK010/SK011 aus
den aufgeschobenen Vollständigkeitstriggern kommen.

Zwei Eigenschaften, die der Entwurf trägt:

- **Der Wiederholungsfall wird nicht erneut geprüft.** Wer dieselbe Kennung mit anderen
  Positionen schickt, bekommt den alten Bon zurück. Deshalb darf eine geänderte Fassung
  nie unter einer Kennung hinausgehen, unter der ein Versuch ohne Antwort blieb.
- **Ein deaktivierter Artikel wird angenommen** (7.3): Die Kasse bietet ihn zwar nicht an,
  aber ein Bon, der ihn schon enthält, bucht durch.

**Die Behauptungen gehen immer mit.** `p_preisliste_id` (Kennung der Standardliste aus der
Datenlast) und `p_erwartete_summe_cent` (die angezeigte Summe) sind das Vetorecht des
Clients gegen die eigene Buchung (F-45). Sie schließen außerdem eine Lücke, die das Lesen
des Rumpfs aufgedeckt hat: Die Existenzprüfung (SK016, `:227-235`) nimmt keine Sperre,
und die Bepreisung ist eine eigene Anweisung mit `join public.artikel` (`:272-281`).
Committet eine Löschung dazwischen, fällt der Artikel still aus dem Auftrag — **ohne**
Summenbehauptung wäre der Bon ohne diese Position gebucht, **mit** ihr ist es ein SK012
und nichts ist gebucht. Das Fenster ist Millisekunden breit; die Behauptung kostet nichts.

**Was die Funktion nicht kennt:** keinen Bestand (Nullbestand verkauft, F-18), keine
Kasseneröffnung, keine Zahlart (`bargeld` als Vorgabe der Spalte, F-16), keinen Storno.

### Was der Client liest

Alles über PostgREST mit spaltenweisen Leserechten und Policies, die jede Rolle mit
aktivem Profil durchlassen:

- `artikel` (ohne `einkaufspreis_cent`, die Spalte hat kein Leserecht) mit Einbettung
  `kategorie(id,bezeichnung,sortierung,aktiv)` und `artikel_bestand(menge)`. Die Policy
  liefert auch deaktivierte Artikel; der Filter auf `aktiv` ist Sache des Clients.
- `kategorie` — für die Reihenfolge der Reiter.
- `preisliste_position` der Standardliste — `ladeVerkaufspreise` aus Etappe 4 (R22), die
  Übergangslösung bis Etappe 10. Ihre beiden Grenzen (keine vordatierten Stände, höchstens
  1000 Zeilen) gelten weiter und stehen in ihrem Kopfkommentar.
- `preisliste` — `id` und `bezeichnung` der Zeile mit `ist_standard`. Der Client nimmt
  die Zeile, nicht die feste Kennung `44444444-…-0001`: Die Kennung ist eine Aussaat der
  Migration, der Name ist die Anzeige, und beide kommen aus derselben Zeile.

`private.aktive_preisliste` und `private.preis_fuer` sind für `authenticated` gesperrt.
Es gibt weder View noch RPC für „welche Liste gilt gerade" — und in dieser Etappe auch
keinen Bedarf, weil die Auflösung bis Etappe 10 die Standardliste ist. Die RPC dafür
(`preise_jetzt()` im Gesamtplan) kommt mit den Sonderlisten, nicht vorher.

### Zwei Zusicherungen, die in pgTAP nachgetragen werden

Beide Eigenschaften oben trägt der Code, aber kein Test — und der Client verlässt sich
auf sie. `supabase/tests/100_rpc_kassieren.sql` bekommt zwei Fälle: die Wiederholung mit
**anderen** Positionen liefert den ersten Bon mit `bereits_gebucht`, und ein Bon mit einem
inzwischen **deaktivierten** Artikel bucht. Nur Tests, kein `db:push`.

### Fehlercodes, die die Kasse erreichen

| Code | Herkunft | Was die Kasse tut |
| --- | --- | --- |
| `SK001` | Profil fehlt oder gesperrt | Satz anzeigen; das Konto ist gesperrt, wie überall |
| `SK012`, `SK013` | Summe oder Liste weicht ab | Preise nachladen, Bon neu bepreisen, erneut bestätigen |
| `SK014`, `SK015`, `SK030`, `SK020` | Auftrag, Betrag, Zeit, Standardliste | Satz im Bezahlen-Dialog, Bon bleibt bearbeitbar |
| `SK016` | Artikel unbekannt | wie „Artikel verschwunden": Satz, Nachladen, Position fällt heraus |
| `SK017` | Zwilling nach dem Schnappschuss | wie keine Antwort: Sperre, „Erneut versuchen" mit derselben Kennung |
| `SK021` | kein Preis zum Zeitpunkt | Satz des Servers, Preise nachladen, Position fällt heraus |
| `SK010`, `SK011` | Vollständigkeit beim Commit | Satz im Dialog; erreichbar nur durch einen Programmfehler in der Funktion |
| `23503`, `23502` | Artikel während der Buchung gelöscht (R60) | eigener Satz aus `data/kasse.ts`, dann wie SK016 |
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
| `artikel.ts`, `kategorie.ts` | unverändert: `ladeVerkaufspreise`, `ladeKategorien` |

**`ladeKassenartikel`** liest `artikel` in **einer** Anfrage mit beiden Einbettungen und
liefert je aktivem Artikel einer aktiven Kategorie einen `Kassenartikel` mit `id`,
`bezeichnung`, `groesse`, `kategorieId`, `menge`, `unterMindestbestand`, `negativ`. Die
Markierungen werden hier gerechnet, wie in `bestand.ts` (F-32/F-35 sind Aussagen über den
Artikel, keine Darstellung). Der Filter auf `artikel.aktiv` **und** `kategorie.aktiv` sitzt
hier, nicht in der Seite — ein Artikel einer deaktivierten Kategorie ist an der Kasse
nicht im Angebot, und das ist eine Aussage der Datenschicht.

**`ladeKasse`** bündelt die vier Leseaufrufe per `Promise.all` zu `Kassendaten { artikel,
kategorien, preise, preisliste }`. Ein Fehler in einem der vier ist ein Fehler der Kasse;
eine Kasse ohne Preise ist keine.

**`ladeStandardpreisliste`** liest genau eine Zeile (`ist_standard`). Fehlt sie, wirft die
Funktion einen `AppError` der Klasse `dauerhaft` mit dem Satz „Es ist keine
Standardpreisliste hinterlegt. Bitte an die Kassenleitung wenden." — die Datenbank
garantiert die Zeile per Aussaat und Bedingung, aber eine leere Antwort darf nicht zu einer
leeren Kasse ohne Satz führen.

**`kassiereBon(client, auftrag)`** ruft `kassieren` mit benannten Argumenten und `satisfies`
gegen den erzeugten Args-Typ (Muster `speichereArtikel`): `p_bon_id`, `p_positionen` als
`[{ artikel_id, menge }]` mit `menge` als **JSON-Zahl**, `p_kassiert_am` aus
`geraetezeitJetzt()`, `p_preisliste_id`, `p_erwartete_summe_cent`. Die Antwort wird in
`Kassenantwort { bonId, nummer, jahr, summeCent, preislisteId, nachtraeglich,
bereitsGebucht }` übersetzt; `nummer` kommt als Zahl an (PostgREST liefert `bigint` in
`jsonb` als JSON-Zahl). Übersetzt werden **zwei** Postgres-Codes, beide aus R60: `23503`
und `23502` bekommen den Satz „Ein Artikel des Bons wurde inzwischen gelöscht. Die Kasse
lädt neu." bei erhaltener Klasse und erhaltenem Code. Alles andere geht unverändert durch.

**`geraetezeitJetzt()`** in `src/lib/datetime.ts`: `new Date().toISOString()`, mit
Kommentar, warum das kein Datumsschnitt ist (das Verbot in CLAUDE.md gilt `.slice(0, 10)`)
und warum die Gerätezeit hier gewollt ist: `bon.kassiert_am` ist laut Schema die Gerätezeit,
`empfangen_am` die Serverzeit, und aus der Differenz leben F-19 und F-69. Jahr und
Abschlusszeitraum rechnet Postgres daraus. Außerhalb dieser Funktion bleibt `toISOString`
verboten.

## Der Bon-Kern: `src/kasse/bonReducer.ts`

Reine Funktionen ohne React und DOM, über `useReducer` an die Seite gebunden. Der Name
steht seit Etappe 1 in `vitest.config.ts` (Abdeckungsliste und Kopfkommentar); die Datei
bekommt dort dieselben Schwellen wie `money.ts`.

```
Bon      { id: string; positionen: Position[] }
Position { artikelId: string; bezeichnung: string; groesse: string | null;
           einzelpreisCent: number; menge: number }
```

- **Der Preis wird beim Antippen eingefroren** — aus der Preiskarte, die die Kacheln
  zeigen — und ändert sich im offenen Bon nie still (F-11), auch nicht durch ein Nachladen
  der Kacheln. Positionen stehen in der Reihenfolge des ersten Antippens.
- **Aktionen:** `neuerBon()`, `hinzufuegen` (vorhanden → Menge +1, sonst neue Position),
  `erhoehen`, `verringern` (bei Menge 1 wird die Position entfernt), `mengeSetzen`,
  `entfernen`, `verwerfen` (→ neuer leerer Bon), `neubepreisen(bon, preise)` (liefert den
  umgepreisten Bon **und** die Positionen, die keinen Preis mehr haben und deshalb
  herausfallen), `abgleichen(bon, artikel)` (entfernt Positionen, deren Artikel nicht mehr
  in der Liste ist, liefert sie zurück), `summeCent`.
- **Kennung:** `crypto.randomUUID()` beim Erzeugen des Bons, stabil für sein ganzes Leben.
  Einen neuen Bon mit neuer Kennung gibt es nach einer Buchung (Erfolg oder
  `bereits_gebucht`) und nach „Verwerfen". Wiederholungen tragen dieselbe Kennung (N-04).
  Nach einem Versuch **ohne Antwort** ist der Bon gesperrt: keine Änderung, bis eine
  Antwort da ist. So geht nie eine geänderte Fassung unter einer Kennung hinaus, unter der
  vielleicht schon gebucht ist — das Gegenstück zu R38/R43, siehe oben.
- **Grenzen** aus dem Vertrag: Menge 1 bis 999 je Position. `erhoehen` bleibt sichtbar bei
  999 stehen (die Zahl steht im Feld, nichts scheitert still); `mengeSetzen` nimmt nur 1 bis
  999 an, den Rest weist der Leser der Seite mit Satz ab. Mehr als 100 verschiedene Artikel
  prüft der Client **nicht** vor — der Server antwortet mit seinem SK014-Satz, und am
  Tresen ist der Fall nicht erreichbar.
- Die Zeilensumme `menge × einzelpreisCent` und die Bonsumme sind Ganzzahlarithmetik in
  Cent; auf den Bildschirm kommen sie nur über `<Betrag>`.

## Neue Bausteine

| Datei | Zweck |
| --- | --- |
| `src/kasse/bonReducer.ts` | Der Bon-Kern (oben). |
| `src/kasse/Kacheln.tsx` | Suche, Kategorie-Reiter, Kachelraster und die Trefferliste. Kennt keine Datenquelle: bekommt Artikel, Preise und Kategorien als Props und meldet „antippen". |
| `src/kasse/Bonbereich.tsx` | Positionen mit Mengenknöpfen und Ganzzahlfeld, Summe, „Verwerfen", „Kassieren", die Bestätigung und der Sperrhinweis. |
| `src/kasse/Bezahlen.tsx` | Der Dialog mit Summe, Gegeben-Vorschlägen, Geldfeld, Rückgeld und „Buchen". |
| `src/pages/Kasse.tsx` | Die Seite: `useAsync` über `ladeKasse`, `useReducer` über den Bon, der Buchungsvorgang mit seinen Fehlerwegen. |
| `src/components/Geldfeld.tsx` | Das Geldfeld aus `Artikel.tsx`, herausgezogen, weil es jetzt zwei Aufrufer hat (Muster R33: `role="alert"`, `aria-invalid`, `aria-describedby`; Leser `parseEuroZuCent`, Haussatz „Bitte einen Betrag wie 3,50 eingeben."). |
| `src/lib/datetime.ts` | bekommt `geraetezeitJetzt()`. |

Entfernt wird `src/pages/Start.tsx` — die Kasse ist die Startseite. `App.tsx` hängt sie
an `/`, `Shell.tsx` bekommt „Kasse" als ersten Punkt für alle Rollen.

## Oberfläche

| Route | Rolle | Inhalt |
| --- | --- | --- |
| `/` | alle | Die Kasse. Löst die Platzhalter-Startseite ab. |
| `/bestand` | alle | unverändert |
| `/verwaltung/…` | Verwalter | unverändert; `Artikel.tsx` nutzt jetzt `Geldfeld` |

### Aufbau und Layout

Das Layout ist das der drei Canvas-Richtungen. Mobil, von oben nach unten: die `Shell`
(Name, Abmelden, Navigation), das Banner der Preisliste, das Suchfeld, die Kategorie-Reiter,
das Kachelraster in zwei Spalten mit eigener Scrollfläche, und am unteren Rand feststehend
der Bon-Bereich mit eigener Scrollfläche. Ab Tablet-Breite (`md`) zwei Spalten: Kacheln
links, Bon rechts (etwa ein Drittel), beide volle Höhe.

Das Banner zeigt den Namen der Standardliste aus der Datenbank („Standardpreise"). Einen
Sonderlisten-Hinweis gibt es in dieser Etappe nicht; das Token `--color-sonderliste` bleibt
unbenutzt, bis Etappe 10 eine Sonderliste aktiv werden lassen kann.

Alle Farben kommen aus den Tokens in `src/index.css`; diese Etappe fügt **keinen** Farbwert
hinzu. „Unter Mindestbestand" nutzt das Mindestbestand-Token, „negativ" das Gefahr-Token.

### Kacheln und Suche

Eine Kachel ist ein `<button>` von mindestens 96 px Höhe (der Canvas nennt 96, N-01
verlangt 44) mit `touch-action: manipulation` (der Kopfkommentar von `index.html`
verspricht das seit Etappe 1): Bezeichnung, Größe, Preis über `<Betrag>`. Die Bestandsmarke
trägt **Fläche, Symbol und Zahl, nie Farbe allein**: unter Mindestbestand die Bestandszahl in
der Mindestbestand-Farbe, negativ die Zahl („−2") stärker in der Gefahr-Farbe. `aria-label`
„Pils 0,33 l, 2,50 €, in den Bon", mit Zusatz „Bestand 3, unter Mindestbestand" bzw.
„Bestand −2, negativ".

Die **Kachel ohne Preis** steht gedämpft in ihrer Kategorie, trägt `aria-disabled` und den
Text „Kein Preis hinterlegt"; ein Tippen ist per Wache wirkungslos. Sie ist die einzige
Kachel, die nicht in den Bon führt — und sie sagt, warum.

**Was erscheint:** nur aktive Artikel aktiver Kategorien. Ein aktiver Artikel einer
deaktivierten Kategorie wird nicht angeboten — Deaktivieren einer Kategorie nimmt ihr
Regal vom Tresen. Reiter gibt es nur für Kategorien mit mindestens einer Kachel, nach
`sortierung`, dann Bezeichnung; der erste ist beim Öffnen gewählt. Kein Reiter „Alle" — das
übernimmt die Suche.

**Suche** (F-10, „durchsuchbare Liste"): ein `<input type="search">` mit Label „Artikel
suchen" und `autoComplete="off"` über den Reitern. Solange es Text trägt, ersetzt eine flache
Liste aller Treffer über alle Kategorien das Raster: Bezeichnung oder Größe enthält den Text,
Groß- und Kleinschreibung egal. Eine Listenzeile ist ebenfalls ein `<button>` mit denselben
Angaben wie die Kachel und fügt beim Antippen hinzu. Leerzustand „Keine Artikel zu „xyz"."
Leeren des Feldes bringt Reiter und Raster zurück.

### Der Bon-Bereich

`<section aria-label="Offener Bon">`. Je Zeile: Bezeichnung mit Größe, „Menge ×
Einzelpreis", die Zeilensumme über `<Betrag>`, dazu „−", das `<Ganzzahlfeld>` für die Menge,
„+" und „Entfernen" — alle mindestens 44 px, `touch-action: manipulation`, mit `aria-label`
samt Artikelname („Pils 0,33 l eine Flasche weniger"). Das Mengenfeld liest die Seite mit
`leseGanzzahl` nach Trim; unter 1 und über 999 steht der Satz „Bitte eine ganze Zahl von 1
bis 999 eingeben." unter dem Feld, und die Menge bleibt, wie sie war. Kein Formular um die
Zeilen — Enter im Feld sendet nichts ab.

Darunter die Summe in `text-bon`, dann „Verwerfen" (zweit) und „Kassieren" (haupt). Leerer
Bon: „Noch keine Position. Artikel antippen." Beide Knöpfe **bleiben bei leerem Bon im
Baum** mit `aria-disabled` und Wache, damit der Fokus nach dem Buchen auf „Kassieren"
zurückkehren kann (R14, R84). „Verwerfen" bei gefülltem Bon fragt im `Dialog` zurück („Bon
mit 3 Positionen verwerfen?", Knöpfe „Verwerfen" und „Zurück").

Über dem Bon-Bereich, als `role="status"`: die Bestätigung der letzten Buchung, der
Hinweis nach einer Neubepreisung oder der Sperrhinweis — nie zwei Sätze für dasselbe
Ereignis.

**Der offene Bon wird in dieser Etappe nicht festgeschrieben.** Seite neu laden oder zu
„Bestand" wechseln verwirft ihn; nichts ist gebucht, kein Geld ist verloren. Ob der offene
Bon lokal mitgeschrieben wird, entscheidet Etappe 7 mit dem Puffer.

### Bezahlen

„Kassieren" öffnet den `Dialog` „Bezahlen": die Summe groß, bis zu fünf Vorschlagsknöpfe für
„Gegeben" aus `gegebenVorschlaege` (der erste ist der passende Betrag), das `Geldfeld`
„Gegeben", darunter „Rückgeld" über `<Betrag>` aus `rueckgeldCent`. Ein leeres Feld heißt
passend. Reicht der Betrag nicht, steht „Es fehlen 1,50 €" als Sperrgrund am Knopf
„Buchen" (`aria-disabled`, `aria-describedby`, R40). Knöpfe „Zurück" (`type="button"`) und
„Buchen" als Absendeknopf eines `<form noValidate>`, damit Enter im Geldfeld bucht.

Gegeben und Rückgeld werden **nicht gespeichert** — sie sind die Hilfe aus F-12 und stehen
nur in der Bestätigung.

### Buchen — die Antwort ist eine Tatsache

Der Buchungsvorgang lebt in der Seite, nicht im Dialog. Der Dialog zeigt ihn nur an. Das
ist der Unterschied zur Öffnungskennung der Verwaltermasken (R79): Dort wird ein spätes
Ergebnis verworfen, weil es zu einem Formular gehört, das es nicht mehr gibt. Eine
Buchung dagegen ist eine Tatsache in der Datenbank — ein Erfolg, der eintrifft, nachdem
der Browser den Dialog wider das Veto geschlossen hat (Close-Watcher, R30), muss
**trotzdem** verarbeitet werden, sonst bleibt ein gebuchter Bon offen und wird ein
zweites Mal erfasst. Verglichen wird deshalb die **Bonkennung** der Antwort mit der des
offenen Bons; passt sie nicht, protokolliert `console.warn` Satz und Antwort (R101) und
nichts wird angefasst. Konstruktiv kann das nicht eintreten, weil der Bon während eines
Versuchs gesperrt ist; das Netz bleibt, wie in R89.

Ablauf beim Klick auf „Buchen":

1. Zustand `versuch = { status: 'laeuft' }`; „Buchen" `aria-busy` mit Wache, „Zurück"
   gesperrt, Dialog `schliessbar={false}` (R30); Status „Der Bon wird gebucht …" (R92);
   Kacheln und Bon-Bereich ignorieren Eingaben.
2. `kassiereBon` mit Kennung, Positionen, `geraetezeitJetzt()`, Kennung der Standardliste
   und der angezeigten Summe.
3. **Antwort** (Erfolg oder `bereits_gebucht`): Dialog zu, Fokus zurück auf „Kassieren"
   (Dialog-Baustein, R14), neuer leerer Bon, Bestätigung als Status: „Bon 17/2026 gebucht:
   9,50 €. Gegeben 10,00 €, Rückgeld 0,50 €." — ohne Gegeben nur der erste Satz; bei
   `nachtraeglich` zusätzlich „Der Verkaufszeitpunkt liegt in einem abgeschlossenen
   Zeitraum; der Bon ist als nachträglich gekennzeichnet." Die Bestätigung bleibt bis zum
   nächsten Antippen. Danach `neuLaden()`, die Kacheln bleiben stehen (R85). Bei
   `bereits_gebucht` gelten Nummer und Summe des Servers — der erste Versuch war
   durchgegangen.
4. **Fehler**, verzweigt über Klasse und Code, nie über den Text — die fünf Wege unten.

### Die fünf Fehlerwege

1. **Keine Antwort** (Klasse `netz` oder `auth`; dazu SK017). Der Bon bleibt offen und
   wird **gesperrt** (`versuch = { status: 'ohneAntwort', fehler }`). Im Dialog der
   Fehlersatz als Fehlerkasten mit „Erneut versuchen" (gleiche Kennung, gleicher Inhalt)
   neben „Zurück". „Zurück" schließt den Dialog, die Sperre bleibt: Über dem Bon steht als
   Warnung „Der Bon wurde abgeschickt, es kam aber keine Antwort. Bitte erneut versuchen —
   es wird nichts doppelt gebucht." mit den Knöpfen „Erneut versuchen" und „Bon verwerfen".
   Kacheln, Zeilenknöpfe und Mengenfelder tragen `aria-disabled`. Entsperrt wird nur durch
   eine Antwort. „Bon verwerfen" verlangt in diesem Zustand eine zweite Rückfrage: „Der Bon
   ist möglicherweise schon gebucht. Verwerfen heißt: nicht noch einmal erfassen."
2. **Preise geändert** (SK012, SK013). Dialog zu. Die Seite lädt die Preise (bei SK013
   auch die Standardliste) direkt über die Datenfunktionen nach, `neubepreisen` setzt die
   Einzelpreise neu, Positionen ohne Preis fallen heraus; dann `neuLaden()`, damit die
   Kacheln dasselbe zeigen. Warnung über dem Bon: „Die Preise haben sich geändert, während
   der Bon offen war. Bitte den Bon prüfen und erneut kassieren.", dazu je entfernter
   Position „„Pils 0,33 l" hat keinen Preis mehr und wurde entfernt." Kennung bleibt, nichts
   war gebucht, „Kassieren" ist frei. Scheitert das Nachladen der Preise, steht der
   Ladefehler-Kasten mit „Erneut versuchen"; der Bon bleibt, wie er ist.
3. **Artikel verschwunden** (SK016, `23503`, `23502` — R60). Dialog zu, Satz als Warnung,
   `neuLaden()`; nach der Ankunft `abgleichen` gegen die frische Liste, die entfernten
   Positionen mit Satz. Kennung bleibt.
4. **Kein Preis** (SK021). Wie 2, mit dem Satz des Servers.
5. **Geprüfte Ablehnung mit Satz** (SK014, SK015, SK030, SK020, SK001, SK010, SK011 und
   alles Übrige). Der Satz im Dialog als Fehlerkasten, Bon bleibt offen und bearbeitbar,
   „Buchen" wieder frei. Unbekannte Codes bekommen den Ersatzsatz aus `errors.ts`.

### Bedienung und Barrierefreiheit

- Kacheln und Listenzeilen sind Knöpfe; Antippen lässt den Fokus auf der Kachel, damit
  schnelles Weitertippen geht. Reiter als `role="tablist"` mit Pfeiltasten, das Raster als
  `role="tabpanel"`.
- Kein `disabled` an Elementen, die den Fokus tragen (R46/R84/R87): gesperrt wird über
  `aria-disabled` oder `aria-busy` plus Wache; `Knopf` dimmt alle drei gleich. `disabled`
  bleibt dem „Zurück"-Knopf im Dialog während des Buchens vorbehalten, wie „Abbrechen" in
  den Verwaltermasken.
- Live-Regionen: Bestätigung, Nachladen, Neubepreisung und Sperre als `role="status"`
  (höflich, R37/R85); Fehler im Dialog und Ladefehler als `role="alert"`.
- Fokus: Der Bezahlen-Dialog gibt ihn an „Kassieren" zurück, der Verwerfen-Dialog an
  „Verwerfen" (Dialog-Baustein, R14). Nach dem Buchen ist „Kassieren" noch im Baum, der
  Fokus landet also nicht auf `body`.
- Alle Berührungsziele mindestens `--spacing-touch`; Kacheln, Mengenknöpfe und
  Vorschlagsknöpfe tragen `touch-action: manipulation` gegen die Doppeltipp-Verzögerung.

### Nachladen

Ein Knopf „Kasse neu laden" im Kopf der Seite (mit `aria-busy` und Wache wie „Neu laden"
in der Bestandsansicht) und automatisch nach jeder Buchung. Während `laedtNach` bleibt
alles bedienbar; das Raster trägt `aria-busy`, darüber steht „Die Kasse wird neu geladen
…". Der offene Bon wird von einem Nachladen **nie** angefasst, außer im ausdrücklichen
Fall „Artikel verschwunden". Ein gescheitertes Nachladen zeigt den Fehlerkasten mit
„Erneut versuchen"; der Bon bleibt daneben stehen und bleibt kassierbar — buchen braucht
die Liste nicht.

Der Bestand auf den Kacheln kommt aus der Datenlast beim Öffnen und nach jedem Nachladen,
als Absolutwert (N-03). Kein lokales Herunterzählen, keine Live-Aktualisierung: Realtime
ist Etappe 7 und tauscht nur die Quelle.

## Fehler und Leerzustände

Der Satz wird an der Aufrufstelle gewählt (Etappe 4, „Fehler und Leerzustände"). Die
Sätze dieser Etappe:

- Laden: „Erneut versuchen" am Fehlerkasten; Nachladen: „Die Kasse wird neu geladen …".
- Keine Artikel: „Es gibt noch keine Artikel. Ein Verwalter legt sie unter Artikel an." —
  für Verwalter mit dem Verweis, für Benutzer ohne.
- Keine Treffer: „Keine Artikel zu „xyz"."
- Kachel ohne Preis: „Kein Preis hinterlegt".
- Leerer Bon: „Noch keine Position. Artikel antippen."
- Mengenfeld: „Bitte eine ganze Zahl von 1 bis 999 eingeben."
- Geldfeld: „Bitte einen Betrag wie 3,50 eingeben."; nicht reichend: „Es fehlen 1,50 €".
- Buchen: „Der Bon wird gebucht …"; Bestätigung „Bon 17/2026 gebucht: 9,50 €. Gegeben
  10,00 €, Rückgeld 0,50 €."; nachträglich: „Der Verkaufszeitpunkt liegt in einem
  abgeschlossenen Zeitraum; der Bon ist als nachträglich gekennzeichnet."
- Keine Antwort: „Der Bon wurde abgeschickt, es kam aber keine Antwort. Bitte erneut
  versuchen — es wird nichts doppelt gebucht."; Verwerfen dann: „Der Bon ist
  möglicherweise schon gebucht. Verwerfen heißt: nicht noch einmal erfassen."
- Preise: „Die Preise haben sich geändert, während der Bon offen war. Bitte den Bon prüfen
  und erneut kassieren."; „„Pils 0,33 l" hat keinen Preis mehr und wurde entfernt."
- Artikel verschwunden: „Ein Artikel des Bons wurde inzwischen gelöscht. Die Kasse lädt
  neu."; „„Pils 0,33 l" gibt es nicht mehr und wurde aus dem Bon entfernt."
- Verwerfen: „Bon mit 3 Positionen verwerfen?"
- Standardliste fehlt: „Es ist keine Standardpreisliste hinterlegt. Bitte an die
  Kassenleitung wenden."

Die Sätze des Servers (SK-Codes) werden unverändert angezeigt; das sind Vertragstexte aus
den Migrationen, keine Texte dieser Etappe.

## Spezifikation v1.0

Nach CLAUDE.md wird die Spezifikation nachgezogen, nicht stillschweigend anders gebaut.
Die Änderungen dieser Etappe, je mit dem Grund; der Plan trägt den Ersatzwortlaut:

- **F-10:** Artikel ohne Verkaufspreis sind an der Kasse sichtbar, aber nicht verkaufbar
  (Entscheidung oben, Folge von R54). Artikel deaktivierter Kategorien werden nicht
  angeboten; `kategorie` trägt `aktiv` (fehlt heute in §7).
- **F-11 und F-15:** Der Satz „der offene Bon behält seine Preise" fällt. Neu: Der offene
  Bon zeigt die Preise vom Antippen und rechnet nicht still um; gebucht wird zum Preis
  des Buchungszeitpunkts (F-45); weicht er ab, lehnt der Server ab (SK012/SK013) und die
  Kasse verlangt eine Bestätigung zu den neuen Preisen. Das ist der Widerspruch, den der
  Abgleich der Spezifikation gegen die Datenbank aufgedeckt hat — F-45 und 7.3 hatten
  ihn längst zugunsten des Servers entschieden.
- **F-12:** Präzisierung: „Kassieren" führt über einen Bestätigungsschritt mit gegebenem
  Betrag und Rückgeld.
- **F-13:** „dem zum Zeitpunkt gültigen Einstandspreis" wird „dem am Artikel geführten
  Einstandspreis zum Buchungszeitpunkt" — das ist, was `kassieren` einfriert
  (`max(a.einkaufspreis_cent)` zur Serverzeit); `einkaufspreis_cent` ist nicht zeitlich
  geführt.
- **7.3:** Präzisierungen aus dem Rumpf: höchstens 100 verschiedene Artikel je Bon
  (SK014); ein fehlender Zeitpunkt ist SK030; die Schwelle von SK015 sind 100.000.000
  Cent; **der Client schickt beide Behauptungen immer mit**, und warum (die Lücke oben).
- **Änderungsnotiz 1.0** mit diesen Punkten, Stand der Etappe.

## Nachweis

**pgTAP** — nur die zwei Zusicherungen in `100_rpc_kassieren.sql`, die der Client
voraussetzt (oben). Kein Push, `test:db` grün.

**Vitest** trägt Kern und Datenschicht, ohne DOM:

- `bonReducer.ts`: Zusammenfassen beim zweiten Antippen; Reihenfolge des ersten
  Antippens; `verringern` bei 1 entfernt; `erhoehen` bleibt bei 999; `mengeSetzen` nimmt
  0 und 1000 nicht an; Preis bleibt beim Antippen eingefroren; Kennung bleibt über alle
  Aktionen gleich und wechselt nur mit `neuerBon`/`verwerfen`; `neubepreisen` setzt neu
  und meldet die Herausgefallenen; `abgleichen` entfernt fehlende Artikel; `summeCent`
  über mehrere Positionen. Abdeckung wie `money.ts`.
- `data/kasse.ts`: Argumentabbildung (Schlüssel `snake_case`, `menge` als Zahl, beide
  Behauptungen gesetzt, Zeitstempel aus dem Helfer); Antwortabbildung inklusive
  `bereits_gebucht`; `23503` und `23502` bekommen den Satz bei erhaltener Klasse und
  erhaltenem Code; SK-Codes gehen unverändert durch; Netzfehler (Status 0) bleibt Klasse
  `netz`; `ladeKassenartikel` filtert deaktivierte Artikel und Kategorien, rechnet die
  Markierungen an der Grenze (`menge = mindestbestand` ist nicht darunter).
- `data/preisliste.ts`: eine Zeile → Domänenform; keine Zeile → `AppError` mit Satz.
- `datetime.ts`: `geraetezeitJetzt` liefert einen vollen ISO-Zeitstempel.
- `Geldfeld`: die Fälle, die heute in `Artikel.dom.test.tsx` am Geldfeld hängen, ziehen
  in `Geldfeld.dom.test.tsx`; die Artikelmaske behält ihre Speicherfälle.

**DOM-Tests der Seite** (`Kasse.dom.test.tsx`, Datenmodule per `vi.mock`, Client `{}` als
Prop, Mikrotask gespült, `aria-busy` erst „an" dann „aus"): Laden, Ladefehler mit
„Erneut versuchen", Leerzustand je Rolle; Reiter nur für Kategorien mit Kachel, Suche
über alle Kategorien und Leerzustand; Antippen fügt hinzu, zweimal erhöht; „−" bei 1
entfernt; Mengenfeld mit Haussatz bei „0", „1000", „2."; Kachel ohne Preis `aria-disabled`
ohne Wirkung; „Kassieren" und „Verwerfen" bei leerem Bon `aria-disabled`, nie `disabled`;
Verwerfen-Rückfrage; Bezahlen mit Vorschlägen, Gegeben, Rückgeld und Sperrgrund „Es
fehlen …"; Buchung: Spion erhält Kennung, Positionen und beide Behauptungen; Erfolg →
Bestätigung, neuer Bon, genau ein Nachladen, Fokus auf „Kassieren"; `bereits_gebucht`
wie Erfolg mit den Zahlen des Servers; `nachtraeglich`-Satz; keine Antwort → Sperre,
Kacheln `aria-disabled`, „Erneut versuchen" ruft mit **derselben** Kennung, Verwerfen mit
zweiter Rückfrage; SK017 wie keine Antwort; SK012 → Preise nachgeladen, Bon neu
bepreist, Warnung, Kennung gleich; SK016 und `23503` → Nachladen, Position entfernt mit
Satz; SK021 → Position entfernt; SK014 → Satz im Dialog, Bon bearbeitbar; „Kasse neu
laden" mit Wache, Doppelklick löst keinen dritten Aufruf; Nachladen fasst den Bon nicht an;
Ladefehler beim Nachladen lässt den Bon kassierbar; Antwort mit fremder Kennung →
`console.warn` und nichts angefasst.

**Mutationen** werden je Aufgabe gemessen und mit roter Zahl berichtet (Plan).

**Kein Playwright.** Die Kasse liegt hinter der Anmeldung; der Rauchtest bleibt lesend.
**Handabnahme** auf der Vorschau (deploy-preview, baut gegen dev) in Chrome und einmal
mobil (Safari oder Firefox): Antippen und Mengen mit dem Finger, Bezahlen mit Vorschlag
und Freifeld, Tastaturweg (Tab zur Kachel, Enter, Tab in den Bon, Enter auf „Kassieren",
Enter im Geldfeld), Nachladen ohne Sprung, und der Kern des Abnahmekriteriums: Netz aus
→ Buchen → Sperre → Netz an → „Erneut versuchen" → Bestätigung mit der Nummer des ersten
Versuchs, in der Datenbank genau ein Bon. Das Testdatum liegt in dev: „zzz
Handabnahme-Artikel (Nachlese 2c) 0,5 l" mit 2,70 € und Bestand 13.

## Ausdrücklich nicht in dieser Etappe

- **Storno und Bargeldvorgänge** (F-14, F-17) — Etappe 6. Das Schema steht, eine RPC
  gibt es nicht; die Kasse zeigt keinen Storno-Zugang und keinen Bonverlauf.
- **Offlinepuffer, Verbindungsanzeige, Realtime** (N-03, N-05) — Etappe 7. Bis dahin
  bleibt ein Bon ohne Antwort gesperrt im Bildschirm, nicht im Speicher; die Sperre ist
  der Vorläufer des Puffers, nicht sein Ersatz.
- **Kasseneröffnung und Abschluss** (F-50 bis F-56) — Etappe 8. Die Kasse prüft keine
  Eröffnung; `kassieren` tut es auch nicht.
- **Sonderlisten und Preislistenwechsel** (F-41, F-43, F-15 vollständig) — Etappe 10, mit
  der RPC für die aufgelöste Liste.
- **Bondruck, Bonverlauf, „letzter Bon"** — kein Ziel; die Bestätigung mit Bonnummer
  genügt am Tresen.
- **Stilrichtung** — die Tokens bleiben Platzhalter, bis der Nutzer die Richtung wählt.
- **Festschreiben des offenen Bons** — Etappe 7 entscheidet.
