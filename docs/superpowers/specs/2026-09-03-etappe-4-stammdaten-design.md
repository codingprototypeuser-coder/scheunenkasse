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
| Startbestand und Korrektur | **Eine Zählmaske für beides**, gebucht über eine idempotente RPC. |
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

`artikel` bekommt **keine** Schreibpolicy — weder zum Anlegen und Ändern (das macht die
RPC unten, weil es zwei Tabellen berührt) noch zum Löschen (das bietet die Oberfläche
nicht an, siehe unten). `preisliste_position` ebenfalls nicht; sie ist Teil derselben RPC
und bleibt anhängend.

### `public.artikel_speichern(...)`

`security definer`, `set search_path = ''`, **zweistufiger Guard** (siehe unten),
`revoke all … from public, anon` und `grant execute` an `authenticated`.

```
artikel_speichern(
  p_artikel_id          uuid,      -- vom Client; unterscheidet Anlegen von Ändern
  p_bezeichnung         text,
  p_groesse             text,
  p_kategorie_id        uuid,
  p_gebinde_groesse     integer,
  p_einkaufspreis_cent  integer,   -- nullbar: unbekannt
  p_mindestbestand      integer,
  p_zielbestand         integer,
  p_aktiv               boolean,
  p_preis_cent          integer    -- nullbar: kein Verkaufspreis gesetzt
) returns jsonb
```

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
am Bestandszähler.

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

Die Reihenfolge trägt die Bedeutung: §7.2 der Spezifikation weist `SK001` ausdrücklich
dem gesperrten Konto zu und `SK002` nur der unzureichenden Rolle. Ohne den ersten Schritt
läse ein gesperrter Verwalter „die Rolle reicht nicht" — ein falscher Satz am Tresen —
und die Oberfläche bekäme keinen Code, mit dem sie ihn auf den bereits vorhandenen
Bildschirm „Dieses Konto ist gesperrt" führen könnte.

### Fehlercodes

| Code | Bedeutung |
| --- | --- |
| `SK001` | Kein Profil, oder das Konto ist gesperrt (F-03) — bereits in der Spezifikation |
| `SK002` | Rolle reicht nicht — bereits in der Spezifikation |
| `SK070` | Die Zählung ist unbrauchbar: Form, Menge oder Artikelkennung |
| `SK071` | Ein gezählter Artikel ist unbekannt |

Die Spezifikation wird um `SK070` und `SK071` ergänzt, sobald sie stehen.

## Datenschicht im Client

Vier Module in `src/data/`, nach dem Muster von `nutzerProfil.ts`: der Client wird
übergeben, nicht importiert; DB-Form wird in Domänenform übersetzt; PostgREST-Fehler
werden zu `AppError` mit deutschem Satz.

| Modul | Inhalt |
| --- | --- |
| `kategorie.ts` | laden, speichern, löschen |
| `artikel.ts` | laden (mit Einbettung), speichern (RPC), `ladeEinkaufspreise` — **kein** Löschen, siehe unten |
| `lieferant.ts` | laden, speichern, löschen |
| `bestand.ts` | laden, `korrigiere` (RPC) |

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

### Artikel werden deaktiviert oder umbenannt, nicht gelöscht

F-34 lautet „Artikel können deaktiviert, aber nicht gelöscht werden, solange Bewegungen
existieren". Der Nebensatz lässt das Löschen eines unberührten Artikels zu, und die
Datenbank hält diese Tür auch offen — die Oberfläche bietet es trotzdem **nicht** an, und
der Grund ist nicht Bequemlichkeit:

`preisliste_position` verweist mit `on delete restrict` auf `artikel` und trägt zugleich
den Unveränderlichkeitstrigger aus Etappe 3. Ein `cascade` dort liefe in `SK090` und ist
darum ausgeschlossen. Also ist ein Artikel, für den je ein Preis hinterlegt wurde, nicht
mehr löschbar — und das Formular speichert Bezeichnung und Preis gemeinsam. Praktisch
wäre also **kein** über die Oberfläche angelegter Artikel je löschbar; ein Löschknopf
führte fast immer zu einer Ablehnung, die niemand versteht.

Der Fall, den ein Löschknopf lösen soll — der vertippte Artikel —, hat ohnehin die
bessere Antwort: **umbenennen.** Das Formular kann es, es verliert keine Historie, und es
ist der einzige Weg, der auch dann noch funktioniert, wenn schon jemand daraus verkauft
hat.

### Kategorien und Lieferanten lassen sich löschen — versucht, nicht vorhergesagt

Dort ist es sinnvoll: eine versehentlich angelegte Kategorie ohne Artikel, ein Lieferant
ohne Lieferung. Der Fremdschlüssel entscheidet, nicht die Maske. Sie könnte vorher
nachsehen und den Knopf ausgrauen — sie tut es nicht: Die Abfrage wäre eine zweite
Wahrheit neben der Datenbank und im Mehrgerätebetrieb veraltet, bevor jemand klickt.
Stattdessen fragt sie zurück, versucht es, und übersetzt eine Ablehnung in den Satz, der
weiterhilft: „Zu dieser Kategorie gehören noch Artikel. Ordnen Sie sie zuerst um."

Daraus folgt für die Policies: `kategorie` und `lieferant` bekommen `delete`, `artikel`
bekommt es **nicht** — was die Oberfläche nicht anbietet, braucht auch kein Privileg.

### Die Zählmaske startet leer

Kein Vorbefüllen mit dem laufenden Bestand, aus zwei Gründen. Eine vorgegebene Zahl
verleitet zum Bestätigen statt zum Zählen — man sieht 40 und hakt ab. Und ein leeres Feld
trägt eine Aussage, die eine 0 nicht hat: **nicht gezählt**, im Unterschied zu „gezählt,
nichts da". Genau diese Unterscheidung ist laut F-65 der Zweck einer Inventur, und die
Maske aus Etappe 12 erbt sie hier. Nur ausgefüllte Zeilen erzeugen eine Korrektur; ein
Kommentar für den ganzen Vorgang ist Pflicht.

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
lieferte zwangsläufig an zwei davon einen falschen deutschen Satz. Ein Artikel kann nicht
gelöscht werden — die Oberfläche bietet es nicht an und das Privileg fehlt —, ein
`23503` „beim Löschen eines Artikels" kann es also gar nicht geben. Alles Übrige fällt auf einen allgemeinen Satz zurück — nie auf Schweigen und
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
