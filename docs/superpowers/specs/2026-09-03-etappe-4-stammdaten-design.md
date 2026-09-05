# Etappe 4 — Stammdatenpflege, Bestandsansicht, Startbestand

Stand: 03.09.2026 · Grundlage: `spezifikation_scheunenkasse.md` v0.6, Umsetzungsplan E4
(F-30, F-32, F-34, F-40, F-42) · Voraussetzung: Etappe 3 ist auf `main` und in prod.

## Zweck

Etappe 4 macht den Tresen einrichtbar. Am Ende muss ein Verwalter Kategorien, Artikel
mit Verkaufs- und Einstandspreis und einen Anfangsbestand anlegen können, und jeder
Angemeldete muss den Bestand sehen. Erst damit ist Etappe 5 — die Kasse — überhaupt
möglich.

Die Etappe ist zugleich die **erste Oberfläche, die die Datenbank wirklich beschreibt**.
Ihr Abnahmekriterium steht deshalb im Plan schärfer als bei anderen Etappen:

> Ein Benutzer sieht die Pflegemaske nicht **und** der direkte Schreibversuch gegen die
> REST-API wird von RLS abgelehnt. Nur der zweite Teil belegt Abschnitt 3 — eine
> ausgeblendete Schaltfläche belegt nichts.

## Entscheidungen dieser Sitzung

| Frage | Entscheidung |
| --- | --- |
| Erstbefüllung (offener Punkt 1 der Spezifikation) | **Von Hand über die Pflegemaske.** Kein CSV-Import in v1 — bei zwanzig bis dreißig Getränken ist ein Import mehr Arbeit als das Eintippen, und die Maske braucht es für die laufende Pflege ohnehin. |
| Preisänderung | **Feld im Formular, Historie darunter.** Beim Speichern wird ein neuer Preisstand angehängt, wenn er sich geändert hat; die bisherigen Stände stehen mit Datum darunter. |
| Startbestand und Korrektur | **Eine Zählmaske für beides**, mit dem laufenden Bestand vorbefüllt, gebucht über eine idempotente RPC. |
| Artikel löschen | **Möglich, solange keine Buchungen existieren** (F-34) — über eine RPC mit verständlicher Ablehnung, nicht über ein rohes `23503`. |
| Schreibweg | **Gemischt nach einer Regel:** RLS-Policy, solange ein Speichern genau eine Zeile in genau einer Tabelle ist; `security definer`-RPC, sobald es mehr ist. |

**Warum der Schreibweg gemischt ist und nicht durchgehend RLS:** `artikel.einkaufspreis_cent`
trägt heute **kein einziges Privileg**, für niemanden. RLS filtert Zeilen, keine Spalten,
und Privilegien hängen an der Postgres-Rolle `authenticated` — das sind alle drei
App-Rollen zugleich. Jedes `grant update (einkaufspreis_cent)`, das dem Verwalter das
Pflegen erlaubte, gäbe es der Tresenkraft mit und bräche Abschnitt 3. Die Migration
`20260903010000_stammdaten.sql` hat genau diesen Weg vorgezeichnet: „Verwalter bekommen
ihn später über eine security-definer-Funktion mit eigenem Rollen-Guard, nie über ein
nachträgliches grant auf diese Spalte."

## Datenbankschicht

### Schreibpolicies für Stammdaten

`kategorie` und `lieferant` bekommen `insert`, `update` und `delete` für
`>= 'verwalter'`, dazu die bislang fehlenden Spaltenprivilegien. Das ist die Ausnahme,
die Etappe 3 ausdrücklich benannt hat: Stammdaten tragen keine Beträge, die sich
summieren, und ein Fehler ist korrigierbar.

`artikel` bekommt **keine** Schreibpolicy: Anlegen und Ändern berühren zwei Tabellen,
Löschen muss vorher Buchungen prüfen und eine verständliche Ablehnung formulieren — beides
geht über eine RPC. `preisliste_position` bekommt ebenfalls keine; sie wird angehängt und
fällt beim Löschen per Kaskade mit.

### `public.artikel_speichern(...)`

`security definer`, `set search_path = ''`, **zweistufiger Guard** (siehe unten),
`revoke all … from public, anon` und `grant execute` an `authenticated`.

```
artikel_speichern(
  p_artikel_id          uuid,                       -- vom Client; trägt die Idempotenz
  p_bezeichnung         text,
  p_kategorie_id        uuid,
  p_bearbeitung         boolean,                    -- ohne Vorgabe: true verlangt die Zeile, sonst SK071; NULL ist SK070
  p_groesse             text    default null,
  p_gebinde_groesse     integer default 1,
  p_einkaufspreis_cent  integer default null,       -- nullbar: unbekannt
  p_mindestbestand      integer default 0,
  p_zielbestand         integer default 0,
  p_aktiv               boolean default true,
  p_preis_cent          integer default null        -- nullbar: kein Verkaufspreis gesetzt
) returns jsonb
```

Die vier Pflichtparameter stehen vorn, weil Postgres Parameter mit Vorgabewert
hinten verlangt — deshalb `p_kategorie_id` vor `p_groesse` und nicht umgekehrt, und
deshalb rückte `p_bearbeitung` an die vierte Stelle, als es seine Vorgabe verlor
(Nachlese 2, Ruling R98, Migration `20260905010000`). Für den Client ist die
Reihenfolge folgenlos: `src/data/artikel.ts` ruft mit **benannten** Argumenten auf. Ein ausdrückliches `null` für `p_bezeichnung`, `p_kategorie_id` oder
`p_gebinde_groesse` läuft in die `not null`-Bedingung der Tabelle und ergibt ein rohes
`23502`; die Vorgaben greifen nur, wenn der Parameter **weggelassen** wird.

Sie schreibt in **einer** Transaktion:

1. den Artikel per `insert … on conflict (id) do update`,
2. einen Preisstand an die Standardliste, **nur wenn** `p_preis_cent` vom letzten Stand
   dieser Liste abweicht.

Damit ist der Wiederholungsversuch von selbst idempotent: Beim zweiten Aufruf ist der
Preis derselbe, es entsteht kein zweiter Stand. Rückgabe nennt die Artikelkennung und
ob ein Preisstand angehängt wurde.

**`p_preis_cent = null` heißt „Preis nicht anfassen", nicht „Preis entfernen".** Ein
Entfernen gibt es nicht: Preise werden angehängt, und ein Artikel ohne Preis ist an der
Kasse `SK021`. Wer einen Artikel aus dem Verkauf nehmen will, deaktiviert ihn.

**Zwei Modi, weil `on conflict` sie nicht unterscheiden kann.** Für das Anlegen ist der
`insert … on conflict (id) do update` genau richtig — dieselbe Client-Kennung zweimal
ergibt eine Zeile, und daran hängt die Idempotenz des Wiederholungsversuchs. Beim
**Bearbeiten** eines Artikels, den ein zweites Gerät inzwischen gelöscht hat, nimmt
derselbe Aufruf jedoch den Einfügepfad: Der gelöschte Artikel entsteht still neu, mit
frischer Bestandszeile 0 und neuem Preisstand. Der Unterschied liegt nicht in den Daten,
sondern in der Absicht des Aufrufers, also trägt ihn ein Parameter und keine Heuristik
(Nachlese zu Etappe 4, Migration `20260904090000`). `false` ist das Anlegen, `true` das
Bearbeiten, eine Vorgabe gibt es nicht (Nachlese 2, Ruling R98); `true` verlangt die
Zeile — gesperrt mit `perform … for no key update`, damit eine gleichzeitige Löschung
entweder vor uns fertig ist oder auf uns wartet — und antwortet sonst mit `SK071` und
demselben Satz, den
`artikel_loeschen` für einen verschwundenen Artikel wirft. Ein NULL als Modus ist
`SK070`: Ohne den ausdrücklichen Guard nähme `if p_bearbeitung then` es still als `false`
und wählte den Anlegepfad — genau den, den der Parameter schließt (Ruling R81). Ein
**weggelassener** Modus ist seit `20260905010000` gar kein Aufruf mehr: Postgres
antwortet mit `42883`, PostgREST mit `PGRST202`. Eine Vorgabe wäre an der einzigen
vertrauenswürdigen Schicht der Fail-Open-Pfad gewesen. Die Sperre ist zugleich die
erste, die der Rumpf nimmt: Artikel vor Bestandszeile, dieselbe Reihenfolge wie
überall sonst.

**`for no key update` und nicht `for update`** (Ruling R82): Für den Zweck dieser Sperre
sind beide gleichwertig, denn `artikel_loeschen` hält `for update`, und damit konfligiert
auch der schwächere Modus. Sie unterscheiden sich gegenüber einem Dritten: Ein offener
Verkauf hält über seinen Fremdschlüssel-Insert `for key share`, und damit konfligiert nur
`for update` — das Speichern eines Artikels soll auf keinen laufenden Verkauf warten, und
tat es vorher auch nicht. `artikel_loeschen` braucht `for update`, weil es einen Verkauf
**sehen** muss; `artikel_speichern` muss die Zeile nur **behalten**.

Die Signaturänderung kam als `drop function` plus `create function` und nicht als
`create or replace`: Postgres unterscheidet Funktionen an ihrer Parameterliste, ein
`create or replace` mit einem zusätzlichen Parameter legt eine **zweite** Funktion an.
PostgREST löst RPC-Aufrufe über die benannten Parameter auf, und weil jeder
Zusatzparameter einen Vorgabewert trägt, passten dann beide Überladungen auf denselben
Aufruf — die Antwort wäre `300 Multiple Choices` und die Pflegemaske spräche mit gar
keiner Funktion mehr. `comment`, `revoke` und `grant` hängen an der Funktion und nicht am
Namen und werden deshalb erneut gesetzt.

Der Client sagt den Modus ausdrücklich: `speichereArtikel` führt `bearbeitung` als
Pflichtfeld ohne Vorgabe, und `src/pages/verwaltung/Artikel.tsx` leitet ihn aus dem
Entwurf ab (`entwurf.original !== null`) — derselbe Ausdruck, der auch entscheidet, ob
der Löschknopf dasteht.

### `public.einkaufspreise()`

`security definer`, `stable`, zweistufiger Guard wie unten. Liefert
`table(artikel_id uuid, einkaufspreis_cent integer)` — bewusst schmal. Die Artikelliste
selbst kommt weiter über PostgREST, damit Filtern und Sortieren nicht zu Handarbeit
werden; nur die gesperrte Spalte nimmt den privilegierten Weg.

### `public.bestand_korrigieren(...)`

`security definer`, zweistufiger Guard wie unten.

```
bestand_korrigieren(
  p_vorgang_id  uuid,    -- vom Client; trägt die Idempotenz
  p_zaehlungen  jsonb,   -- [{"artikel_id": uuid, "menge": integer}]
  p_kommentar   text     -- Pflicht, mindestens drei Zeichen
) returns jsonb
```

Je Artikel wird die Differenz zwischen gezählter Menge und laufendem Bestand als
`bestand_bewegung` vom Typ `korrektur` gebucht. Ein Artikel **zweimal** in derselben
Zählung wird mit `SK070` abgewiesen und nicht zusammengefasst — anders als beim Bon, wo
zweimal Antippen ausdrücklich die Menge erhöht (F-11). Eine Zählliste, die einen Artikel
doppelt führt, ist kein Bedienvorgang, sondern ein kaputter Client. Eine Differenz von 0 erzeugt **keine**
Buchung. Positionen werden nach `artikel_id` sortiert eingefügt — dieselbe
Sperrreihenfolge wie in `kassieren`, sonst verklemmen sich zwei gleichzeitige Vorgänge
am Bestandszähler. Innerhalb einer Position gilt dieselbe Regel noch einmal: erst
`for key share` auf der Artikelzeile, dann `for update` auf `artikel_bestand` — die
Reihenfolge, die auch `kassieren` und `artikel_loeschen` nehmen (Nachlese zu Etappe 4,
Migration `20260904080000`). Die Prüfung, ob es den Artikel überhaupt gibt, ist genau
diese Sperre; findet sie nichts, ist das `SK071`.

### Schemaerweiterung: ein Kopfsatz `bestandskorrektur`

**Erster Entwurf war hier falsch, und der Fehler ist lehrreich genug, um ihn
stehenzulassen.** Er sah nur eine nullbare `vorgang_id` auf `bestand_bewegung` plus
partiellen eindeutigen Index vor — die *Rückfallebene* aus `kassieren`, ohne deren
*Anker*. Das trägt nicht:

`bestand_bewegung_richtung` verlangt für `korrektur` ein `menge <> 0`, und eine Differenz
von 0 erzeugt darum keine Buchung. Ein Artikel, dessen Zählung beim ersten Lauf stimmte,
hinterlässt also **keine Indexzeile**. Verkauft jemand danach eine Flasche und wird der
Vorgang wiederholt, errechnet der zweite Lauf eine Differenz von +1, findet keinen
Konflikt und bucht — **der Verkauf ist stillschweigend weggerechnet.** Der Zähler steht
auf 40, die Wirklichkeit auf 39. Genau der Fall, den die Spalte verhindern sollte, ist
der, den sie nicht sieht.

Richtig ist das vollständige Muster aus `kassieren`: **Der Kopfsatz trägt die
Idempotenz, der Index ist nur die Rückfallebene.**

```
public.bestandskorrektur (
  id           uuid  primary key,   -- vom Client, KEIN Vorgabewert
  nutzer_id    uuid  not null references public.nutzer_profil (id),
  kommentar    text  not null,
  erstellt_am  timestamptz not null default now()
)
```

`bestand_korrigieren` legt als **Erstes** diesen Kopfsatz an, mit
`on conflict (id) do nothing` und `get diagnostics … = row_count`. Sind null Zeilen
entstanden, war der Vorgang schon da: Rückgabe `bereits_gebucht: true`, **ohne eine
einzige Bewegung zu buchen** — unabhängig davon, ob der erste Lauf für diesen Artikel
oder überhaupt etwas gebucht hat. Wortgleich zum Weg in `kassieren`.

`bestand_bewegung` bekommt dazu `bestandskorrektur_id uuid references
public.bestandskorrektur (id) on delete restrict` und den partiellen eindeutigen Index
`(bestandskorrektur_id, artikel_id) where bestandskorrektur_id is not null` —
ausdrücklich als Rückfallebene, nicht als Idempotenzmechanismus.

**Zwei Folgen, die dieser Entwurf mittragen muss:**

`bestand_bewegung_beleg_passt_zum_typ` erlaubt heute für `korrektur` **keinen** Beleg.
Die Bedingung wird erweitert: Eine Zählkorrektur trägt künftig ihren Zählvorgang als
Beleg, `schwund` weiterhin keinen. Der Kommentar wandert damit an den Kopfsatz; die
Pflicht aus `bestand_bewegung_handbuchung_begruendet` bleibt für `schwund` bestehen.

Und die Spezifikation wird nachgezogen — §7 sagt heute „Korrektur und Schwund tragen
keinen [Beleg]". Das gilt ab Etappe 4 nur noch für `schwund`. Nach CLAUDE.md wird die
Spezifikation nachgeführt und nicht stillschweigend anders gebaut.

### Der Rollen-Guard hat zwei Stufen, und das ist keine Kosmetik

Etappe 4 schreibt die **erste rollengebundene RPC** des Projekts. Bisher steht jeder
`>= 'verwalter'`-Vergleich in einem Policy-`using` oder einem View-`where`. Dort ist NULL
fail-closed: keine Rolle, keine Zeile. **Im plpgsql-Rumpf dreht sich das um.**

`private.aktuelle_rolle()` liefert NULL sowohl für „kein Profil" als auch für
„deaktiviert" (F-03). Und `NULL >= 'verwalter'` ergibt NULL, was ein `if` als falsch
behandelt — geschrieben als `if not (v_rolle >= 'verwalter') then raise …` bliebe die
Ausnahme also **aus**, und ein gesperrter Nutzer käme durch. Fail-open an der einzigen
Stelle, an der F-03 in diesem Fenster überhaupt durchgesetzt wird: Der `SessionProvider`
lädt das Profil nur bei einem Token-Ereignis, wer mitten in der Sitzung gesperrt wird,
bleibt bis zu eine Stunde in der Phase „bereit".

Jeder Guard dieser Etappe liest die Rolle deshalb **einmal in eine Variable** und prüft
in zwei ausdrücklichen Schritten:

1. Rolle ist **NULL** → `SK001` „Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die
   Kassenleitung wenden."
2. Rolle ist **`< 'verwalter'`** → `SK002` „Für diesen Vorgang fehlt Ihnen die
   Berechtigung."

Tragend sind diese **zwei ausdrücklichen Schritte** und insbesondere der eigene
NULL-Zweig. Ihre Reihenfolge ist gleichgültig — `NULL < 'verwalter'` ergibt wie
`NULL >= 'verwalter'` wieder NULL, sodass beide Anordnungen den gesperrten Nutzer im
NULL-Zweig fangen. Fällt der NULL-Zweig dagegen weg und bleibt nur
`if v_rolle < 'verwalter' then raise SK002`, feuert diese Bedingung für NULL gar nicht
und der gesperrte Nutzer kommt **durch**: fail-open an genau der Stelle, die dieser
Abschnitt absichern soll.

Der NULL-Zweig trägt zusätzlich die richtige Meldung: §7.2 der Spezifikation weist
`SK001` ausdrücklich dem gesperrten Konto zu und `SK002` nur der unzureichenden Rolle.
Ohne ihn bekäme ein gesperrter Verwalter überhaupt keine Ausnahme — und die Oberfläche
keinen Code, mit dem sie ihn auf den bereits vorhandenen Bildschirm „Dieses Konto ist
gesperrt" führen könnte.

### Fehlercodes

| Code | Bedeutung |
| --- | --- |
| `SK001` | Kein Profil, oder das Konto ist gesperrt (F-03) — bereits in der Spezifikation |
| `SK002` | Rolle reicht nicht — bereits in der Spezifikation |
| `SK070` | Der Auftrag ist unbrauchbar: Form, Menge, Artikelkennung oder fehlende Kennung — die Zählung ohne Vorgangskennung ebenso wie `artikel_speichern` ohne Artikelkennung (Ruling R44) oder mit Modus NULL (Ruling R81); ohne den Parameter gibt es die Funktion seit Ruling R98 gar nicht — das ist 42883/PGRST202 und kein SK070 |
| `SK071` | Ein genannter Artikel ist unbekannt — auch der, den `artikel_loeschen` nicht findet, und der bearbeitete, den ein anderes Gerät inzwischen gelöscht hat |
| `SK072` | Der Artikel hat Buchungen und kann nicht gelöscht werden |

Die Spezifikation wird um `SK070` bis `SK072` ergänzt, sobald sie stehen.

## Datenschicht im Client

Vier Module in `src/data/`, nach dem Muster von `nutzerProfil.ts`: der Client wird
übergeben, nicht importiert; DB-Form wird in Domänenform übersetzt; PostgREST-Fehler
werden zu `AppError` mit deutschem Satz.

| Modul | Inhalt |
| --- | --- |
| `kategorie.ts` | laden, speichern, löschen |
| `artikel.ts` | laden (mit Einbettung), speichern (RPC), löschen (RPC), `ladeEinkaufspreise`, `ladeVerkaufspreise` |
| `lieferant.ts` | laden, speichern, löschen |
| `bestand.ts` | laden, `korrigiere` (RPC) |

`ladeVerkaufspreise` (Ruling R22) holt den geltenden Verkaufspreis je Artikel in **einer**
Anfrage auf `preisliste_position` — der erste Stand je Artikel in der Standardliste, nach
`gueltig_ab` absteigend. Die Autorität für „welcher Preis gilt" bleibt `private.preis_fuer`;
dies ist eine **zweite, kleinere Fassung derselben Regel**, richtig nur unter der Annahme,
dass es keine vordatierten Stände gibt. Die Annahme steht ausgeschrieben im Kommentar der
Funktion, und Etappe 10 ersetzt beides durch eine RPC, sobald Sonderpreislisten dazukommen.

**Gelesen wird mit Einbettung, nicht mit zwei Anfragen:**
`artikel?select=…,kategorie(bezeichnung),artikel_bestand(menge)`. Die Fremdschlüssel sind
vorhanden, beide Tabellen tragen ihre Policy — die Einbettung umgeht nichts.

**Die Markierungen aus F-32 und F-35 gehören in `data/`**, nicht in die Komponente.
„Unter Mindestbestand" und „negativ" sind Aussagen über den Artikel und keine
Darstellungsentscheidung; als Feld der Domänenform sind sie mit Vitest prüfbar, ohne
eine Komponente zu rendern.

## Neue Bausteine

| Datei | Zweck |
| --- | --- |
| `src/components/Betrag.tsx` | Die einzige Stelle, an der ein Geldbetrag auf den Bildschirm kommt. CLAUDE.md lässt `/ 100` und `€` nur in `src/lib/money.ts` zu. |
| `src/lib/useAsync.ts` | Laden, Fehler und Leerzustand an einer Stelle statt in jeder Seite. |
| `src/auth/RequireRolle.tsx` | Rollen-Guard vor der Pflegemaske. |
| `src/components/Dialog.tsx` | Artikelformular und Rückfrage vor dem Löschen. |

Zu `RequireRolle` gehört ein Satz im Code: **Er ist Bequemlichkeit und belegt nichts.**
Die Berechtigung liegt in Policy und Guard; er verhindert nur, dass jemand auf eine
Maske stößt, die ihm ohnehin nichts erlaubt.

## Oberfläche

| Route | Rolle | Inhalt |
| --- | --- | --- |
| `/bestand` | alle | Bestandsansicht mit Markierungen, filterbar |
| `/verwaltung/artikel` | Verwalter | Liste und Formular |
| `/verwaltung/kategorien` | Verwalter | Liste und Formular |
| `/verwaltung/lieferanten` | Verwalter | Liste und Formular |
| `/verwaltung/zaehlung` | Verwalter | Zählmaske |

`/bestand` ist für alle erreichbar — Abschnitt 3 stellt „Bestand einsehen" für jede Rolle
auf ja, und bis Etappe 5 ist es das Einzige, was eine Tresenkraft tun kann. Die
Navigation zeigt nur, was die Rolle erreichen kann. `/` bleibt die Startseite und wird
erst in Etappe 5 von der Kasse abgelöst.

### Artikel lassen sich löschen — und der Unveränderlichkeitstrigger entscheidet mit

F-34 lautet „Artikel können deaktiviert, aber nicht gelöscht werden, **solange Bewegungen
existieren**". Der Nebensatz ist die eigentliche Regel: Was nie gebucht wurde, darf
verschwinden. Ein vertippter Artikel, den noch niemand verkauft hat, soll nicht als
deaktivierte Leiche in der Liste stehen bleiben.

Der Weg dorthin ist nicht offensichtlich, weil `preisliste_position` seit Etappe 3 den
Unveränderlichkeitstrigger trägt und mit `on delete restrict` am Artikel hängt. Ein
Artikel, für den je ein Preis gesetzt wurde — und das Formular setzt ihn gemeinsam mit
der Bezeichnung —, wäre damit gesperrt.

**Die Lösung ist keine Hintertür, sondern eine Bedingung, die der Trigger selbst prüfen
kann.** Er bekommt für `preisliste_position` eine eng gefasste Ausnahme beim `delete`:

```
Ein Preisstand darf gelöscht werden, wenn es zu seinem Artikel
keine Zeile in bon_position, bestand_bewegung, wareneingang_position
oder inventur_position gibt.
```

Alle vier, nicht nur die naheliegenden zwei: `inventur_position` hält einen Artikel auch
dann fest, wenn die Zählung stimmte und deshalb **keine** Bewegung entstand — genau der
Fall, für den es diese Tabelle gibt (F-65). `artikel_loeschen` prüft dieselben vier, sonst
sagte sie „löschbar" und der Fremdschlüssel widerspräche danach mit einem rohen `23503`.

Das ist entscheidbar, es hängt an den Daten und nicht daran, wer ruft, und es hält damit
auch gegenüber dem SQL-Editor des Dashboards. Die Zusage des Triggers bleibt genau so
stark, wie sie gemeint war: **Was Teil einer Buchung ist, verschwindet nicht.** Ein Preis
für einen Artikel, aus dem nie verkauft wurde, ist kein Teil einer Buchung — kein Bon
verweist auf ihn, und die Bons frieren ihren Einzelpreis ohnehin selbst ein.

`update` und `truncate` auf `preisliste_position` bleiben unverändert gesperrt. F-44
verlangt, dass ein Preis nie **überschrieben** wird; das ist eine andere Aussage als „nie
gelöscht".

Damit wird `preisliste_position.artikel_id` auf `on delete cascade` umgestellt. Der
Fremdschlüssel löst dann den Trigger aus, und der entscheidet — die Kaskade kommt also
nicht an ihm vorbei, sondern durch ihn hindurch.

**`public.artikel_loeschen(p_artikel_id uuid)`** — `security definer`, zweistufiger
Guard. Sie **sperrt zuerst die Artikelzeile** mit `select … for update` (`SK071`, wenn
es sie nicht gibt) und prüft erst danach dieselben vier Tabellen. Die Sperre ist keine
Vorsicht, sondern die Bedingung dafür, dass die Prüfung überhaupt trägt: Ein Insert mit
Fremdschlüssel nimmt `for key share` auf der Artikelzeile, und `for update` ist der
einzige Modus, der damit in Konflikt steht — ein gleichzeitiger Verkauf ist danach
entweder schon sichtbar oder er wartet (Nachlese zu Etappe 4, Migration
`20260904070000`). Der umgekehrte Wettlauf, „Artikel während des Verkaufs gelöscht",
bleibt offen und kommt in `kassieren` als rohes `23503` an; ihn behandelt der
Kassenclient in Etappe 5. Abgelehnt wird mit `SK072` und dem Satz, der weiterhilft: „Aus diesem Artikel wurde bereits verkauft oder gebucht. Er kann nicht
gelöscht, aber deaktiviert werden." Erst danach löscht sie den Artikel; Preisstände und
Bestandszeile fallen per Kaskade mit.

Dass die Fremdschlüssel von `bon_position` und `bestand_bewegung` dasselbe ohnehin
erzwingen, macht diese Prüfung nicht überflüssig — sie ersetzt ein rohes `23503` durch
einen deutschen Satz und ist damit die einzige Stelle, an der die Ablehnung erklärt wird.
Die Datenbank bleibt die Autorität; die RPC übersetzt ihr Urteil.

Deaktivieren steht daneben und bleibt der Normalfall für alles, was schon einmal über den
Tresen ging.

### Kategorien und Lieferanten lassen sich löschen — versucht, nicht vorhergesagt

Dort ist es sinnvoll: eine versehentlich angelegte Kategorie ohne Artikel, ein Lieferant
ohne Lieferung. Der Fremdschlüssel entscheidet, nicht die Maske. Sie könnte vorher
nachsehen und den Knopf ausgrauen — sie tut es nicht: Die Abfrage wäre eine zweite
Wahrheit neben der Datenbank und im Mehrgerätebetrieb veraltet, bevor jemand klickt.
Stattdessen fragt sie zurück, versucht es, und übersetzt eine Ablehnung in den Satz, der
weiterhilft: „Zu dieser Kategorie gehören noch Artikel. Ordnen Sie sie zuerst um."

Daraus folgt für die Policies: `kategorie` und `lieferant` bekommen `delete`, `artikel`
bekommt es **nicht** — was die Oberfläche nicht anbietet, braucht auch kein Privileg.

### Die Zählmaske ist mit dem laufenden Bestand vorbefüllt

Jede Zeile trägt beim Öffnen den Wert, den das System führt. Wer zählt, ändert nur, was
nicht stimmt, und speichert — bei dreißig Artikeln und zwei Abweichungen sind das zwei
Eingaben statt dreißig. Zeilen, die unverändert bleiben, ergeben eine Differenz von 0 und
erzeugen keine Buchung; gebucht wird ausschließlich, was jemand angefasst hat.

**Die Kehrseite steht hier, damit sie nicht vergessen wird:** Eine vorgegebene Zahl
verleitet zum Bestätigen statt zum Zählen. Man sieht 40 und hakt ab. Für eine
Bestandskorrektur ist das vertretbar — sie behauptet nur, was der Verwalter geändert hat.

**Für die Inventur aus Etappe 12 ist es das nicht.** F-65 lebt vom Unterschied zwischen
„gezählt, stimmt" und „nicht gezählt", und der ist mit Vorbefüllung nicht mehr
herstellbar: Jede Zeile sieht aus wie gezählt. Die Inventurmaske darf diese Maske deshalb
**nicht** einfach erben — sie startet leer, oder sie führt je Zeile ein ausdrückliches
Kennzeichen „gezählt". Das ist an dieser Stelle festgehalten, weil die Ähnlichkeit der
beiden Masken sonst genau zu diesem Fehler einlädt.

### Artikelformular

Bezeichnung, Größe, Kategorie, Gebindegröße, Mindest- und Zielbestand, aktiv,
Verkaufspreis mit den bisherigen Ständen darunter, Einstandspreis. Beträge ausschließlich
über `<Betrag>`; Geldfelder geben **Cent** an die Datenschicht weiter, nie
Fließkommazahlen.

## Fehler und Leerzustände

`errors.ts` reicht `SK`-Meldungen bereits unverändert durch — die Datenbank formuliert
dort selbst am Tresen verständlich. `data/` übersetzt zusätzlich die
PostgREST-Fehler, die ein Verwalter tatsächlich auslösen kann: `23505` beim doppelten
Artikelnamen, `23514` bei einer verletzten Bedingung und `23503` in seinen **drei**
tatsächlichen Fällen — beim Löschen einer Kategorie, an der noch Artikel hängen, beim
Löschen eines Lieferanten mit Wareneingang, und bei `artikel_speichern` mit einer
Kategorie, die ein zweites Gerät inzwischen gelöscht hat.

**Der Satz wird an der Aufrufstelle gewählt, nicht aus einer Zuordnung Code → Text.**
Dieselbe `23503` bedeutet an drei Stellen drei Verschiedenes; eine globale Abbildung
lieferte zwangsläufig an zwei davon einen falschen deutschen Satz. Beim **Artikel** entsteht kein `23503`: Dort
prüft `artikel_loeschen` selbst und wirft `SK072` mit einem Satz, den die Oberfläche
unverändert anzeigt. Alles Übrige fällt auf einen allgemeinen Satz zurück — nie auf Schweigen und
nie auf englischen Rohtext.

Jede Liste bekommt einen Leerzustand mit einem Satz, der weiterhilft, und dem Knopf
daneben.

## Nachweis

**pgTAP** trägt das Abnahmekriterium:

- Ein Benutzer schreibt direkt gegen die REST-Schnittstelle in `kategorie` → abgewiesen.
- Ein Benutzer ruft `artikel_speichern` → `SK002`; danach existiert kein Artikel.
- `artikel_speichern` zweimal mit unverändertem Preis → **ein** Preisstand.
- `artikel_speichern` mit geändertem Preis → zwei Stände, der alte unverändert.
- `bestand_korrigieren` zweimal mit derselben Vorgangskennung → **eine** Korrektur, und
  zwar in den beiden Fällen, die ein blosser Index nicht fängt: (a) zwischen den Aufrufen
  wird ein Artikel verkauft, dessen erste Differenz **0** war; (b) die **ganze** erste
  Zählung stimmte, der erste Aufruf hat also überhaupt nichts gebucht. Ein Test, der nur
  einen korrigierten Artikel wiederholt, wird auch mit einer kaputten Umsetzung grün.
- Ein **gesperrter** Verwalter ruft `artikel_speichern` und `bestand_korrigieren` →
  `SK001`, nicht `SK002`; danach existiert weder Artikel noch Korrektur.
- `einkaufspreise()` liefert dem Benutzer nichts und dem Verwalter Zeilen.
- Ein Artikel **ohne** Buchungen lässt sich löschen; seine Preisstände und seine
  Bestandszeile verschwinden mit ihm.
- Ein Artikel **mit** einer Bonposition lässt sich nicht löschen → `SK072`, und danach
  existieren Artikel, Preisstände und Bestandszeile unverändert.
- Ein `delete` auf `preisliste_position` eines **gebuchten** Artikels wird weiterhin mit
  `SK090` abgewiesen — auch als Eigentümer. Die Ausnahme im Trigger ist eng, nicht offen.
- `update` auf `preisliste_position` bleibt in **jedem** Fall `SK090`.

**Vitest** trägt die Datenschicht: Übersetzung DB→Domäne, Fehlerabbildung, die
Markierungen aus F-32 und F-35, und die Umrechnung im Geldfeld — Eingabe „3,50" ergibt
350, nicht 3.5.

**Kein Playwright.** Der Rauchtest läuft unangemeldet und schreibt nicht; die ganze
Etappe liegt hinter der Anmeldung. Das steht hier ausdrücklich, damit später niemand die
grüne Rauchtest-Zeile für eine Abnahme dieser Masken hält.

## Ausdrücklich nicht in dieser Etappe

- **Sonderpreislisten, Wiederholungsregeln, manuelle Übersteuerung** (F-41, F-43) — das
  ist Etappe 10. Etappe 4 pflegt ausschließlich Preise der Standardliste.
- **CSV-Import** — siehe Entscheidung oben.
- **Realtime** — die Bestandsansicht lädt beim Öffnen. Der Live-Kanal ist Etappe 7.
- **Bestellvorschlag** (F-24) — Etappe 9, er braucht Wareneingänge.
- **Inventur** (F-33, F-65) — Etappe 12. Die Zählmaske ist ihre Vorlage, aber sie bucht
  Korrekturen und keine Inventur.
