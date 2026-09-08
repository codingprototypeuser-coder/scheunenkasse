# Etappe 6 — Der Storno

Stand: 08.09.2026 · Grundlage: `spezifikation_scheunenkasse.md` v1.0 (wird mit dieser Etappe
v1.1), F-14 als Hauptforderung, dazu F-31, F-50, F-54, Abschnitt 7 und 7.2 · Voraussetzung:
Etappe 5 ist auf `main` und in prod (Merge `407f5fe`, prod 25 Migrationen, 758 Fälle in 43
Dateien, pgTAP 778) · Zweig: `etappe-6-storno`, Basis `407f5fe`.

## Zweck

Ein Fehlgriff am Tresen muss sich zurücknehmen lassen. Heute kann er das nicht: In der
Datenbank gibt es keine Storno-Funktion, in der Oberfläche keine Bonliste, und damit bleibt
jeder Bon dauerhaft im Kassenbuch — auch der, der versehentlich entstand. Das ist der Grund,
warum diese Etappe vor der ersten echten Veranstaltung steht und nicht danach.

F-14 verlangt drei Dinge zusammen: einen **Gegenbon**, den **Bestand zurück**, und das
Kennzeichen, **ob Bargeld zurückgeflossen ist**. Das dritte ist das, was am Abend über eine
erklärbare und eine unerklärliche Kassendifferenz entscheidet. Bei einer Rückgabe verlässt
das Geld den Kasten, Soll und Ist sinken gemeinsam, die Differenz bleibt null. Bei einer
Fehlbuchung lag nie Geld dafür im Kasten, es sinkt nur der Soll. Wer beides verwechselt,
erzeugt einen Schein-Überschuss oder einen Schein-Fehlbetrag, den niemand mehr zuordnen
kann, sobald der Abend vorbei ist.

**Der Umfang dieser Etappe ist damit zweigeteilt**, und beide Hälften fehlen vollständig:
die Datenbankfunktion `public.bon_stornieren` samt Migration und pgTAP, und die Seite
„Bons" — eine Liste, ohne die sich gar kein Bon zum Stornieren auswählen lässt.
`grep -rn "from('bon" src/` liefert heute null Treffer; `kassiereBon` ist der einzige
Berührungspunkt der Anwendung mit `public.bon`, und er schreibt nur.

**Abnahmekriterium A (Rückgabe).** An der Kasse wird ein Bon über 3 × Pils 0,33 und
1 × Apfelschorle gebucht, Summe 6,50 €. In der Bonliste steht er oben. Der Verwalter
storniert ihn mit „Ja, 6,50 € zurückgegeben". Danach gilt alles Folgende gleichzeitig: Es
gibt einen Gegenbon mit der **nächsten** Nummer desselben Jahres und der Summe −6,50 €, sein
`bargeld_zurueck` ist `true`, sein `storniert_bon_id` zeigt auf das Original; die Bestände
von Pils und Apfelschorle stehen wieder auf ihrem Wert von vor dem Verkauf; die Zeile des
Originals trägt „Storniert mit Bon 48 · Geld zurückgegeben" und hat keinen Storno-Knopf
mehr; der Gegenbon steht als eigene Zeile mit dem Merkmal „Gegenbon" in der Liste.

**Abnahmekriterium B (Fehlbuchung).** Derselbe Weg mit „Nein, es lag nie Geld dafür im
Kasten". Alles wie in A, nur `bargeld_zurueck = false`, und die Zeile des Originals trägt
„Storniert mit Bon 49 · Fehlbuchung".

**Abnahmekriterium C (Doppelstorno).** Zwei angemeldete Verwalter, zwei Geräte, derselbe
Bon, beide bestätigen. Genau einer bekommt einen Gegenbon; der andere bekommt SK018 und den
Satz „Dieser Bon wurde bereits storniert. Bitte die Liste neu laden." — nicht einen
englischen Datenbankfehler. Der Bestand hat sich **einmal** bewegt, nicht zweimal.

## Entscheidungen dieser Sitzung

Alle folgenden Entscheidungen kommen vom Nutzer; wer von einer abweichen will, fragt ihn.

| Frage | Entscheidung |
| --- | --- |
| Teilstorno | Nein. Nur der ganze Bon. Ausdrücklich abgegrenzt, nicht als Kandidat vorgemerkt |
| Bargeld-Kennzeichen | Zwei gleichwertige Knöpfe im Dialog, **keine Vorauswahl**; der Tipp auf einen der beiden ist zugleich die Bestätigung |
| Umfang der Bonliste | Neueste zuerst, je 50 nachladen, dazu Suche über die Bonnummer. Kein Datumsfilter, keine Artikelsuche |
| Kassierername | Nicht in der Liste |
| Wer sieht die Liste | Nur Verwalter und Admin. Eine Benutzersicht ist ausdrücklich nicht Teil dieser Etappe |
| Sperre statt Ausnahmeblock | `select … for update` auf das Original, kein `exception when unique_violation` |
| Fehlercodes | SK018 „bereits storniert", SK019 „Ziel unbrauchbar" (unbekannt **oder** selbst ein Gegenbon) |
| Ablage der Bausteine | Neuer Ordner `src/bons/`, analog zu `src/kasse/`; CLAUDE.md wird um eine Zeile ergänzt |

**Warum die Benutzersicht herausfällt, obwohl die Policy sie hergäbe.** Die Zwischenfassung
dieser Sitzung hatte die Liste für alle Rollen geöffnet — die Policy `bon_lesen` zeigt einem
Benutzer seine eigenen Bons. Beim Durchrechnen fiel auf, dass sie ihm dann eine Unwahrheit
zeigte: Der Gegenbon trägt als `nutzer_id` den **Verwalter**, der storniert hat, und ist für
den Benutzer deshalb unsichtbar. Sein zurückgenommener Bon stünde in der Liste wie ein
gültiger, mit seiner Summe. Die Reparatur wäre eine erweiterte Policy — und sie geht nicht
geradeaus: Eine Policy auf `bon`, die in einem Unterausdruck wieder `bon` liest, ruft sich
selbst auf und endet in 42P17, genau der Falle, vor der CLAUDE.md bei `nutzer_profil` warnt.
Es bräuchte einen zweiten `security definer`-Helfer. Der Nutzer hat entschieden, diesen
Preis in dieser Etappe nicht zu zahlen; die Frage „was habe ich heute gebucht" entscheidet
Etappe 8 zusammen mit dem Kassenabschluss.

## Was Etappe 6 aus Etappe 5 übernimmt

- **R25 (AppError-Durchlass):** Der Serversatz wird unverändert angezeigt. Verzweigt wird
  über `.code`, **nie** über den Anzeigesatz — `src/lib/errors.ts:13-15` verbietet es
  wörtlich (R164). Gilt für alle acht Wege in „Fehlercodes, die die Bonliste erreichen".
- **R148 (c) statt R37:** Die beiden Live-Regionen stehen **dauerhaft und benannt** im Baum,
  meist leer. Eine Region, die zusammen mit ihrem Text entsteht, verschluckt ihre Ansage
  (R37) — deshalb entsteht sie eben nicht mit ihm. Vorbild: `src/pages/Kasse.tsx:899-912`.
  Der Abstand hängt an den Regionen selbst, nicht an einem `gap` darüber (`407f5fe`).
- **R46 / R84 / R87 (aria-busy statt disabled):** Knöpfe werden nie `disabled`, sondern
  tragen `aria-busy` und werden im Handler abgefangen. Der Fokus muss bleiben, wo er ist.
  Felder dürfen `disabled` sein, Knöpfe nicht (R72).
- **R61 / R85 (Nachladen behält die Liste):** Ein Nachladen tauscht die Liste erst, wenn die
  neuen Daten da sind. Die alte Liste bleibt sichtbar und trägt `aria-busy`.
- **R127 / R130 (useAsync):** Ein Nachladen, das während eines laufenden Ladevorgangs
  angestossen wird, läuft genau einmal nach dessen Ankunft nach — nie doppelt, nie verloren.
  `laedtNach` fällt synchron. Tests an `useAsync` müssen den Mikrotask spülen.
- **R142 (der Status trägt den Abbruch):** Der Abbruch durch `AbortSignal.timeout` kommt von
  postgrest-js als reguläre Antwort mit `status 0` an. Der Status ist der Träger, der
  Wortlaut in `errors.ts` nur der Gurt.
- **R14 (Fokusrückgabe):** Macht `Dialog` selbst.
- **R30 (Veto am Dialog):** `schliessbar={!laeuft}` — Escape wird abgelehnt, solange der
  Storno läuft, damit sein Ergebnis in demselben Dialog ankommt.
- **R36 (Leerzustand mit Handlung):** Jede leere Liste bekommt einen Satz; eine leere Fläche
  ist ein Fehler.
- **R139 (Sätze an einer Stelle):** `src/bons/saetze.ts`. Jeder Bildschirmsatz steht als
  Literal in genau einem Test.
- **Die Zeitgrenze und ihre Bauform:** 15 s, **je Versuch ein frisches Signal**, gezogen in
  der Seite und nicht in der Datenschicht (`src/pages/Kasse.tsx:64-70`). `storniereBon` nimmt
  das Signal als Pflichtparameter entgegen.
- **Geld und Zeit:** Beträge nur als `<Betrag cent={…} />`, `geraetezeitJetzt()` als einzige
  Stelle mit `toISOString()`.

**Ein Punkt aus Etappe 5 wird ausdrücklich nicht übernommen, und ein zweiter wird
umgedreht.**

Nicht übernommen wird **„Kennung je Versuch" (R38/R43)** — aus demselben Grund, aus dem die
Kasse sie nicht übernommen hat: `bon_stornieren` bucht **absolut**. Eine neue Kennung je
Versuch ergäbe nach einer verlorenen Antwort einen zweiten Gegenbon-Versuch, der dann an
SK018 scheiterte, statt mit `bereits_gebucht` durchzukommen. Die Gegenbon-Kennung entsteht
**einmal beim Öffnen des Dialogs** und überlebt jede Wiederholung.

Umgedreht wird die **Navigationssperre**. Die Kasse sperrt die Navigation während einer
laufenden Buchung, weil ein Weggehen dort einen Verkauf kosten kann: Geld im Kasten, kein
Bon. Beim Storno kann derselbe Fehler nichts anrichten, weil `bon_hoechstens_ein_storno`
einen zweiten Gegenbon **unmöglich** macht. Wer weggeht und wiederkommt, öffnet den Dialog
mit einer neuen Kennung und bekommt SK018 mit einem deutschen Satz. Die Bons-Seite benutzt
die Sperre deshalb nicht. Die Alternative wäre, `KASSE_VERLASSEN_TITEL`
(`src/components/Shell.tsx:67`) aus der Shell in den Kontext zu heben — eine Änderung an
einem Baustein, den Etappe 5 gerade fertiggestellt hat, für einen Schaden, den die Datenbank
schon abwehrt.

## Was Etappe 3 bereits entschieden hat

Dieser Abschnitt steht hier, weil er den Umfang der Etappe halbiert hat und weil jede
Abweichung davon eine Migration an einer Buchungstabelle wäre. Alle Zitate aus
`supabase/migrations/20260903030000_bon.sql` und `…070000_bestand.sql`, gelesen am
08.09.2026.

**Das Vorzeichen ist eine Tabellenbedingung, keine Wahl.**

```
constraint bon_storno_richtung
  check (case when storniert_bon_id is null
              then summe_cent >= 0
              else summe_cent <= 0 end)
```

Der Gegenbon trägt also eine **negative Summe**. Dazu `bon_position_menge_nicht_null`
(`check (menge <> 0)`) und `bon_position_preis_nicht_negativ`
(`check (einzelpreis_cent >= 0)`): Die **Menge** kehrt das Vorzeichen um, der **Preis**
bleibt positiv. Auf der Gegenseite verlangt `bestand_bewegung_richtung` für
`typ = 'storno'` eine **positive** Menge, und `bestand_bewegung_beleg` verlangt dazu einen
Bon. Welchen, entscheidet ein Index: `bestand_bewegung_je_bon_und_artikel` ist eindeutig
über `(bon_id, artikel_id)`, und am Original hängt schon die Verkaufsbewegung — die
Storno-Bewegung trägt deshalb zwingend den **Gegenbon** als Beleg.

Daraus folgt eine Formel, die in beiden Buchungsfunktionen dieselbe ist und die der
Umsetzer kennen muss:

```
bestand_bewegung.menge = − bon_position.menge
```

Beim Verkauf: Position +2, Bewegung −2. Beim Storno: Position −2, Bewegung +2. Eine Stelle,
ein Vorzeichenwechsel, in beiden Richtungen dieselbe Zeile.

**Das Doppelstorno ist verhindert.**

```
create unique index bon_hoechstens_ein_storno
  on public.bon (storniert_bon_id) where storniert_bon_id is not null;
```

Der Kommentar daneben sagt ausdrücklich, was der Index **nicht** leistet: nichts über
gespiegelte Positionen, nichts über aufhebende Summen, und nichts darüber, ob das Original
selbst schon ein Gegenbon war. Das ist Sache der Storno-Funktion, und es steht unten als
Schritt 6.

**Das Bargeld-Kennzeichen ist am Gegenbon Pflicht und sonst verboten:**
`check ((storniert_bon_id is null) = (bargeld_zurueck is null))`. Die Entscheidung „keine
Vorauswahl" hat damit eine Entsprechung in der Datenbank — es gibt dort kein NULL, in das
ein Zögern fallen könnte.

**Die Leserechte stehen.** `bon_lesen` gibt Verwaltern und Admins alle Bons, dem Benutzer die
eigenen; `artikel_lesen` gibt jedem mit aktivem Profil die Artikel, **auch deaktivierte** —
„ein Bericht ohne Artikelnamen wäre unbrauchbar". Die Bonliste braucht deshalb keine neue
Policy und keine Lesefunktion. `bon_position.einstandspreis_cent` ist für `authenticated`
ausdrücklich **nicht** vergeben, damit eine Tresenkraft nicht über den Bon die Marge jedes
Artikels liest.

**Was daraus folgt:** Etappe 6 bringt **genau eine** Migration, und die enthält **genau eine**
neue Datenbankfunktion.

## Datenbankvertrag: `public.bon_stornieren(...)`

Eine Migration, eine neue Funktion. Anders als in Etappe 5, die einen bestehenden Vertrag
nachgelesen hat, ist alles Folgende **Vorgabe** und nicht Befund.

### Sicherheitsrahmen

`security definer`, `set search_path = ''`, jeder Objektname vollqualifiziert — auch
`pg_catalog.now()`. Der Guard steht als **erste Anweisung** des Rumpfes und ist
**zweistufig**, anders als bei `kassieren`, wo jede Rolle kassieren darf:

```sql
v_rolle := private.aktuelle_rolle();

if v_rolle is null then
  raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
    using errcode = 'SK001';
end if;

if v_rolle < 'verwalter' then
  raise exception 'Für das Stornieren von Bons fehlt Ihnen die Berechtigung.'
    using errcode = 'SK002';
end if;

v_profil_id := private.aktuelles_profil_id();
```

Beide Werte werden gehalten: `aktuelle_rolle()` für den Guard, `aktuelles_profil_id()` für
die `nutzer_id` des Gegenbons. Das ist das Muster aus
`20260904040000_rpc_stammdaten.sql:55-69`, nicht das aus `kassieren`.

Dazu, jede Zeile einzeln und mit Begründung:

```sql
revoke all on function public.bon_stornieren(uuid, uuid, boolean, timestamptz)
  from public, anon;
grant execute on function public.bon_stornieren(uuid, uuid, boolean, timestamptz)
  to authenticated;
```

Postgres vergibt `execute` per Vorgabe an `PUBLIC`, und die Vorgabenänderung in
`20260902150300_grundrechte.sql` kommt daran nicht vorbei. Ohne das `revoke` könnte auch
`anon` die Funktion aufrufen — sie scheiterte am Guard, aber sie wäre erreichbar.

### Signatur

```
bon_stornieren(
  p_gegenbon_id     uuid,        -- vom Geraet; traegt die Idempotenz (N-04). Kein Vorgabewert.
  p_bon_id          uuid,        -- der Bon, der zurueckgenommen wird
  p_bargeld_zurueck boolean,     -- true = Rueckgabe, false = Fehlbuchung (F-14)
  p_storniert_am    timestamptz  -- Geraetezeit; hoechstens 5 min voraus, 7 Tage zurueck (SK030)
) returns jsonb
```

Vier Pflichtangaben, kein Vorgabewert, **keine Behauptung mit Vetorecht**. Das ist der
sichtbarste Unterschied zu `kassieren` und er hat einen Grund: SK012 und SK013 existieren
dort, weil der Gegenstand der Buchung — der Preis — sich zwischen Anzeige und Buchung ändern
kann. Der Gegenstand des Stornos ist ein gebuchter Bon, und der ist unveränderlich
(Abschnitt 7, die fünfzehn Tabellen; der Trigger weist `update` mit SK090 ab, auch gegenüber
dem Eigentümer). Was sich ändern kann, ist einzig, dass ihn jemand anders inzwischen
storniert hat — und das ist SK018, kein Veto.

### Rückgabe

Auf **allen drei** Rückgabewegen dieselben neun Schlüssel:

```
gegenbon_id, nummer, jahr, summe_cent, preisliste_id,
nachtraeglich, storniert_bon_id, bargeld_zurueck, bereits_gebucht
```

`nummer` ist `bigint`, `jahr` `integer`, `summe_cent` `integer`; alle drei kommen über
`jsonb` als JSON-Zahlen an. Der erzeugte Typ sagt zur Antwort nur `Json`; die Form wird in
`src/data/bon.ts` von Hand geführt, wie bei `kassieren` und `bestand_korrigieren`.

`bereits_gebucht: true` heisst **genau eines**: dieser Gegenbon war schon da. Dass das
Original von einem **anderen** Vorgang storniert wurde, ist SK018 und nicht dieser Schalter.
Die beiden Fälle sehen am Tresen gleich aus und verlangen entgegengesetzte Handlungen —
einmal „fertig", einmal „Liste neu laden".

### Was der Gegenbon erbt und was er neu bekommt

| Feld | Woher | Warum |
| --- | --- | --- |
| `id` | `p_gegenbon_id` | vom Gerät, trägt die Idempotenz (N-04) |
| `nummer`, `jahr` | `private.naechste_bonnummer(private.bon_jahr(p_storniert_am))` | **derselbe** Jahreszähler. Eine eigene Nummernfolge wäre eine Spezifikationsänderung, für die es keinen Anlass gibt |
| `nutzer_id` | der Aufrufer | der Gegenbon hält fest, **wer zurückgenommen hat**, nicht wer verkauft hat |
| `preisliste_id` | vom Original | der Gegenbon nimmt *diese* Buchung zurück; sonst ginge der Umsatz je Preisliste (F-60) nicht auf |
| `zahlart` | vom Original | dieselbe Überlegung; F-16 lässt später mehr zu |
| `summe_cent` | `− original.summe_cent` | `bon_storno_richtung` |
| `storniert_bon_id` | `p_bon_id` | der Verweis steht auf dem Gegenbon (Abschnitt 7) |
| `bargeld_zurueck` | `p_bargeld_zurueck` | F-14 |
| `kassiert_am` | `p_storniert_am` | der Gegenbon ist eine **neue** Buchung in der laufenden Periode |
| `nachtraeglich` | wie bei `kassieren`, aus `p_storniert_am` berechnet | dieselbe Regel, dieselbe Abfrage gegen `kassenabschluss` |

Die Positionen sind gespiegelt: `menge` kehrt das Vorzeichen um, `einzelpreis_cent` und
`einstandspreis_cent` bleiben unverändert (F-62 — der eingefrorene Einstandspreis ist der
Rohstoff des Rohertrags und muss sich in der Gegenbuchung genauso aufheben wie der Umsatz).

**Ein Storno wirkt nicht auf einen abgeschlossenen Kassenabschluss.** Fällt `kassiert_am` des
Originals in einen bereits abgeschlossenen Zeitraum, bleibt dieser Abschluss unberührt
(F-53) — der Gegenbon bucht in die **laufende** Periode. Das ist dieselbe Haltung wie bei
F-19 für den nachträglich eintreffenden Bon: Der Abschluss ist die Aufzeichnung dessen, was
beim Zählen bekannt war. Etappe 8 stellt den Gegenbon neben den Abschluss, sie ändert ihn
nicht.

### Prüfreihenfolge, weil die Reihenfolge den Client etwas angeht

1. **SK001 / SK002** — Profil, dann Rolle
2. **SK014** — eine der drei Pflichtkennungen fehlt (`p_gegenbon_id`, `p_bon_id`,
   `p_bargeld_zurueck`). Ohne diese Prüfung erreicht ein NULL den Insert und kommt als 23502
   bzw. 23514 mit englischem Text am Tresen an; `on conflict do nothing` fängt es nicht,
   weil Postgres die NOT-NULL-Bedingung vor dem Konfliktpfad prüft
3. **Schneller Idempotenzweg** — existiert ein Bon mit `id = p_gegenbon_id`, Antwort mit
   `bereits_gebucht: true`, **ohne** weitere Prüfung und **ohne** eine Bonnummer zu ziehen
4. **SK030** — Gerätezeit
5. **Sperre auf das Original**: `select … from public.bon where id = p_bon_id for update`.
   Nicht gefunden → **SK019**
6. **SK019** — das Original trägt selbst ein `storniert_bon_id`, ist also ein Gegenbon
7. Existiert bereits ein Gegenbon zu diesem Original: ist es **unserer**, Antwort mit
   `bereits_gebucht: true`; sonst **SK018**
8. Bonnummer ziehen (`private.naechste_bonnummer`)
9. **Sicherer Idempotenzweg**: `insert … on conflict (id) do nothing`, `row_count` prüfen;
   bei 0 den Bon nachschlagen, gefunden → `bereits_gebucht: true`, nicht gefunden →
   **SK017**
10. Positionen und Bestandsbewegungen in einer Schleife über die Positionen des Originals,
    `order by artikel_id`

### Warum eine Sperre und kein Ausnahmeblock

Zwei Verwalter an zwei Geräten stornieren denselben Bon gleichzeitig, jeder mit eigener
Gegenbon-Kennung. Ohne Sperre sehen beide in Schritt 7 „noch kein Gegenbon", beide schreiben,
und der Verlierer scheitert am Index `bon_hoechstens_ein_storno` mit einem **englischen
23505**. Abschnitt 7.2 sagt zu, dass jede Ausnahme dieser Datenbank einen deutschen,
am Tresen verständlichen Satz trägt.

**`on conflict (id) do nothing` hilft dagegen nicht.** Es unterdrückt ausschliesslich
Konflikte an seinem abgeleiteten Ziel-Index; ein Verstoss gegen einen **anderen** eindeutigen
Index wirft weiterhin. Ein Insert kann nur **ein** Konfliktziel nennen.

Die Alternative wäre ein `exception when unique_violation`-Block, der über
`GET STACKED DIAGNOSTICS … CONSTRAINT_NAME` unterscheiden müsste, ob der Jahreszähler oder das
Doppelstorno zugeschlagen hat. Er wäre eine Untertransaktion und bände einen deutschen
Bildschirmsatz an einen Indexnamen.

Die Sperre in Schritt 5 macht daraus einen Wartevorgang: Unter READ COMMITTED nimmt jede
Anweisung einen frischen Schnappschuss, der Zweite kommt erst dran, wenn der Erste
festgeschrieben hat, und liest in Schritt 7 die Wahrheit. Dieselbe Bauform benutzt
`artikel_loeschen`, das die Artikelzeile mit `for update` **vor** der Prüfung sperrt.

**Die Sperrenreihenfolge bleibt unverletzt.** `bon_stornieren` nimmt: Original-Bon →
Artikel → Bestandszeile. `kassieren` nimmt: (neuer Bon, kein Wettbewerb) → Artikel →
Bestandszeile. Es gibt keine Überkreuzung, weil `kassieren` nie einen bestehenden Bon
anfasst. Die Artikelreihenfolge sichert dieselbe Schleife über `order by artikel_id`, aus
demselben Grund wie dort: Bei einem Mehrzeilen-Insert mit `order by` ist die Reihenfolge, in
der die Zeilentrigger feuern, Konvention und keine Zusage.

### Was die Funktion nicht kennt

- **Keinen Teilstorno.** Der Auftrag nennt keine Positionen; er nimmt den ganzen Bon zurück.
- **Keinen Storno eines Gegenbons** (SK019). Die Spiegelung eines negativen Bons ergäbe eine
  positive Summe an einer Zeile mit `storniert_bon_id`, und das verbietet
  `bon_storno_richtung` ohnehin — die Funktion lehnt vorher ab, mit einem deutschen Satz
  statt mit 23514.
- **Keine Begründung als Freitext.** F-14 verlangt keine; ein Pflichtfeld, das niemand liest,
  wird ausgefüllt und nicht gelesen.
- **Keine Bargeldbewegung.** `bargeld_zurueck` ist ein Kennzeichen am Bon, kein Eintrag in
  `bargeld_bewegung`. F-50 rechnet es beim Abschluss aus; das ist Etappe 8.
- **Keine Wirkung auf einen abgeschlossenen Kassenabschluss** (F-53).

### Bekannte Grenze

`p_storniert_am` unterliegt SK030 wie jede Buchung. Eine Kasse mit falsch gestellter Uhr kann
damit an einer **Korrektur** scheitern — an genau der Handlung, mit der man einen Fehler
gutmachen will. Das wird hingenommen. Die Alternative wäre eine Serverzeit in einer Spalte,
die laut Abschnitt 7 die Gerätezeit führt (`kassiert_am` ist die Gerätezeit, `empfangen_am`
die Serverzeit, und ihre Differenz trägt F-19 und F-69), und der Offlinepuffer der Etappe 7
bräuchte die Gerätezeit ohnehin zurück. Es bleibt benannt und in Etappe 6 hingenommen.

**Zweite benannte Grenze:** Ein Artikel, der seit dem Verkauf gelöscht wurde, kann in einem
zu stornierenden Bon nicht vorkommen — F-34 und `artikel_loeschbar` verbieten das Löschen,
solange eine Zeile in `bon_position` hängt. Die Funktion prüft es deshalb **nicht**, und
dieser Satz steht hier, damit niemand die fehlende Prüfung für ein Versehen hält.

## Zusicherungen, die pgTAP trägt

Neue Datei `supabase/tests/110_rpc_bon_stornieren.sql`. Grundlinie vor der Etappe: **778**
Zusicherungen. Was die neue Datei zusichern muss:

- **Der Guard**, beide Stufen: kein Profil → SK001; Rolle `benutzer` → SK002; Rolle
  `verwalter` und `admin` kommen durch.
- **Die Rechte**: `anon` hat kein `execute`; `authenticated` hat es.
- **Der Gegenbon** entsteht mit negativer Summe, gespiegelten Mengen, unveränderten Preisen,
  demselben `preisliste_id` und `zahlart` wie das Original, `nutzer_id` des Aufrufers, und
  einer Nummer aus demselben Jahreszähler.
- **Der Bestand** steht danach wieder auf seinem Wert von vor dem Verkauf, und die
  Bestandsbewegung trägt `typ = 'storno'`, positive Menge und den **Gegenbon** als Beleg.
- **Die Idempotenz**: derselbe Aufruf zweimal ergibt einen Gegenbon und
  `bereits_gebucht: true`, nie einen Fehler; die Bestände bewegen sich einmal.
- **Der Wiederholungsfall wird nicht erneut geprüft**: derselbe `p_gegenbon_id` mit einem
  anderen `p_bargeld_zurueck` liefert den bestehenden Gegenbon, unverändert.
- **SK018** bei einer zweiten Kennung gegen dasselbe Original.
- **SK019** bei unbekanntem Bon und bei einem Gegenbon als Ziel.
- **SK030** an beiden Enden des Fensters, **SK014** für jede der drei fehlenden Kennungen.
- **Die Unveränderlichkeit hält**: kein `update` auf den Gegenbon, auch nicht als Eigentümer
  (SK090).

**Was pgTAP nicht belegen kann.** Der Wettlauf aus Abnahmekriterium C braucht **zwei
Sitzungen**; ein pgTAP-Lauf hat eine. Die Sperre in Schritt 5 ist damit in der Testbahn
nicht beweisbar — beweisbar ist nur ihr Ergebnis in der sequentiellen Wiederholung (SK018).
Der Wettlauf selbst gehört in die Handabnahme, mit zwei Browsern gegen dev, und dort steht
er als eigener Punkt.

## Fehlercodes, die die Bonliste erreichen

| Code | Herkunft | Was die Liste tut |
| --- | --- | --- |
| SK001 | Guard | Satz zeigen, nichts nachladen — die Sitzung ist das Problem |
| SK002 | Guard | Satz zeigen. Sollte nie erscheinen, weil die Route bewacht ist — aber eine ausgeblendete Schaltfläche belegt keine Berechtigung |
| SK014 | Form | Satz zeigen. Programmfehler, kein Bedienfehler |
| SK017 | Schnappschuss-Anomalie | wie „keine Antwort": erneut senden, **dieselbe** Kennung |
| SK018 | fremder Gegenbon | Satz zeigen **und** die Liste nachladen |
| SK019 | Ziel unbrauchbar | Satz zeigen **und** die Liste nachladen |
| SK030 | Gerätezeit | Satz zeigen, nicht nachladen |
| `status 0` | Zeitgrenze, Netz | „keine Antwort": erneut senden, dieselbe Kennung |

**Die Klasse entscheidet vor dem Code.** Ein Netzfehler ist kein SK-Fehler und wird über den
Status erkannt, nicht über einen Wortlaut. Zwei neue Codes kommen in Abschnitt 7.2 der
Spezifikation dazu; die Zehnergruppe SK01x hat genau noch diese zwei freien Nummern:

| Code | Bedeutung |
| --- | --- |
| SK018 | Zu diesem Bon gibt es bereits einen Gegenbon |
| SK019 | Der Bon lässt sich nicht stornieren: unbekannt oder selbst ein Gegenbon |

Zwei Anlässe unter einem Code sind kein Versehen: Die Oberfläche reagiert auf beide gleich
(Satz zeigen, Liste neu laden), und die Verzweigung läuft über den Code, während der Satz
den Unterschied trägt. SK014 und SK070/SK071 sind dafür der Präzedenzfall.

## Was der Client liest

Neue Datei `src/data/bon.ts`. Die Spaltenliste — was die Policy hergibt und nichts darüber
hinaus:

```ts
const BONZEILE_SPALTEN =
  'id,nummer,jahr,summe_cent,kassiert_am,storniert_bon_id,bargeld_zurueck,nachtraeglich,' +
  'bon_position(artikel_id,menge,einzelpreis_cent,artikel(bezeichnung,groesse))'
```

`einstandspreis_cent` fehlt und **muss** fehlen. Der erzeugte Typ kennt die Spalte trotzdem —
„Der Typ sagt, was es **gibt**, nicht, was man **darf**" (`src/lib/supabase.ts:31-36`). Wer
sie in die Liste schreibt, bekommt keinen Übersetzungsfehler, sondern eine Antwort mit 403.

**Zwei Abfragen je Seite, nicht eine.** Die Liste muss zu jedem Bon wissen, ob ein Gegenbon
auf ihn zeigt — sonst kann sie „schon storniert" weder anzeigen noch den Knopf zurückhalten.
Der Verweis steht aber auf dem Gegenbon, also ist es die **Rückrichtung** eines
selbstbezüglichen Fremdschlüssels (`bon_storniert_bon_id_fkey`,
`src/lib/database.types.ts:340-346`). PostgREST braucht dafür einen Hinweis, und bei einer
Selbstbeziehung ist derselbe Hinweis für beide Richtungen gültig. Welche Richtung er wählt,
ist nicht nachgelesen, und Raten wäre hier genau der Fehler, den dieses Projekt sonst misst.
Deshalb:

1. die Seite selbst, `order by kassiert_am desc, id desc`, `.range(n, n + 49)`;
2. dazu `select id,nummer,jahr,bargeld_zurueck,storniert_bon_id from bon
   where storniert_bon_id in (<die höchstens 50 Kennungen der Seite>)`.

Die zweite Abfrage ist klein, deterministisch und über jede PostgREST-Fassung stabil. **Der
Plan misst die einzelne Einbettung gegen dev, bevor er sie einbaut** — geht sie, spart sie
einen Umlauf; geht sie nicht, kostet der Zweischritt nichts. Die Sortierung nutzt
`bon_kassiert_am_idx`; `id` ist der Zweitschlüssel, damit die Ordnung total ist.

**Bekannte Grenze:** `.range()` ist Versatz-Blättern. Während der Verwalter blättert, buchen
andere Geräte weiter, der Kopf der Liste rutscht, und die zweite Seite kann eine Zeile
wiederholen. Bei einigen hundert Bons je Abend ist das harmlos und beim Neuladen weg; die
Alternative wäre Schlüssel-Blättern mit einem zusammengesetzten Vergleich, den PostgREST nur
umständlich ausdrückt. Es bleibt benannt und in Etappe 6 hingenommen.

**Die Nummernsuche** filtert `.eq('nummer', n)` **ohne** Jahresangabe. Die Nummer läuft je
Jahr; ein Treffer je Jahr ist möglich, und die Liste zeigt dann beide mit ihrem Jahr, statt
den Verwalter vorher nach einem Jahr zu fragen, das er nicht im Kopf hat.

## Datenschicht

```ts
ladeBonseite(client: Kassenclient, seite: number): Promise<Bonseite>
sucheBonNachNummer(client: Kassenclient, nummer: number): Promise<Bonseite>
storniereBon(client: Kassenclient, auftrag: Stornoauftrag, signal: AbortSignal): Promise<Stornoantwort>
```

Der Client wird **übergeben, nie importiert**. `Kassenclient` aus `src/lib/supabase.ts:42`
wird wiederverwendet; ein zweiter Aliastyp für denselben Typ wäre eine Unterscheidung ohne
Unterschied. Die Domänentypen kommen per `import type` aus `src/bons/typen.ts` — der einzige
erlaubte Import von `data/` nach `bons/`, analog zur bestehenden Regel für `kasse/`.

Die Leser bekommen **keine** Zeitgrenze, genau wie `ladeKasse` und `ladeBestand`.
`storniereBon` bekommt sie als Pflichtparameter und hängt `.abortSignal(signal)` an; gezogen
wird sie in der Seite, je Versuch frisch. Ein abgelaufenes Signal wiederzuverwenden hiesse,
jede Wiederholung sofort abzubrechen.

## Neue Bausteine

| Datei | Zweck |
| --- | --- |
| `src/bons/typen.ts` | `Bonzeile`, `Bonposition`, `Bonseite`, `Stornoauftrag`, `Stornoantwort`, `Stornoversuch` |
| `src/bons/saetze.ts` | jeder Bildschirmsatz dieser Etappe an einer Stelle (R139) |
| `src/bons/Bonliste.tsx` | die Tabelle mit `kartenliste`, Leerzustände, `aria-busy` |
| `src/bons/Stornodialog.tsx` | der Dialog mit den zwei gleichwertigen Knöpfen |
| `src/data/bon.ts` | die drei Funktionen oben |
| `src/pages/verwaltung/Bons.tsx` | die Seite: Laden, Suche, Nachladen, Versuchszustand, Fehlerwege |
| `supabase/migrations/20260908010000_rpc_bon_stornieren.sql` | die Funktion |
| `supabase/tests/110_rpc_bon_stornieren.sql` | die Zusicherungen |

Geändert werden: `src/App.tsx` (eine Route), `src/components/Shell.tsx` (ein
Navigationspunkt und die Zahl im Kommentar bei `:153`),
`src/components/Shell.dom.test.tsx` (die `VERWALTUNGSPUNKTE`-Liste),
`spezifikation_scheunenkasse.md` (v1.1) und `CLAUDE.md` (die Schichtungszeile).

### Schnittstellen der beiden Bausteine

Damit niemand rät, was hinein- und was zurückgeht:

```ts
function Bonliste({
  zeilen,
  gegenbons,
  laedtNach,
  darfStornieren,
  beiStorno,
}: {
  zeilen: Bonzeile[]
  /** Kennung des Originals -> sein Gegenbon. Aus der zweiten Abfrage. */
  gegenbons: Map<string, Gegenbonhinweis>
  laedtNach: boolean
  darfStornieren: boolean
  beiStorno: (zeile: Bonzeile) => void
}): ReactElement

function Stornodialog({
  bon,
  versuch,
  beiBestaetigen,
  beiErneutSenden,
  beiSchliessen,
}: {
  /** null heisst: der Dialog ist zu. */
  bon: Bonzeile | null
  versuch: Stornoversuch
  beiBestaetigen: (bargeldZurueck: boolean) => void
  beiErneutSenden: () => void
  beiSchliessen: () => void
}): ReactElement | null
```

`Stornoversuch` ist der Zustandstyp der Seite:

```ts
type Stornoversuch =
  | { status: 'ruht' }
  | { status: 'laeuft'; gegenbonId: string; bargeldZurueck: boolean }
  | { status: 'ohneAntwort'; gegenbonId: string; bargeldZurueck: boolean; satz: string }
  | { status: 'abgelehnt'; satz: string }
```

Die Kennung steht **im Zustand**, nicht im Aufruf: Sie entsteht beim Öffnen des Dialogs und
überlebt jede Wiederholung. Genau daran hängt, dass eine verlorene Antwort keinen zweiten
Gegenbon-Versuch erzeugt.

## Oberfläche

| Route | Rolle | Inhalt |
| --- | --- | --- |
| `/verwaltung/bons` | Verwalter, Admin | Bonliste mit Suche, Nachladen und Storno |

Die Route steht im bestehenden Block unter `RequireRolle mindestens="verwalter"`
(`src/App.tsx:76-82`). Die Wache ist Bequemlichkeit; die Grenze zieht der Guard der
Datenbank, und der zieht sie auch dann, wenn jemand die Adresse von Hand eintippt.

**Navigation.** Ein fünftes Objekt in `VERWALTUNGSPUNKTE` (`src/components/Shell.tsx:60-65`):
`{ zu: '/verwaltung/bons', text: 'Bons' }`. Die Einzeile ist seitlich schiebbar und trägt
einen siebten Punkt ohne Umbruch — aber `Shell.tsx:153` rechnet im Kommentar mit sechs
Punkten („Sechs Punkte brechen am Handy auf zwei Zeilen und kosten damit 101 statt 53 px").
Die Zahl wird nachgezogen; ein Kommentar darf nicht das Gegenteil dessen behaupten, was sein
Code tut.

### Aufbau der Seite

Dasselbe Gerüst wie `src/pages/verwaltung/Kategorien.tsx:356-509`, in dieser Reihenfolge:

1. Überschrift „Bons", rechts daneben das Suchfeld für die Bonnummer mit dem Knopf „Suchen";
   bei aktiver Suche zusätzlich „Alle zeigen"
2. die beiden **dauerhaften, benannten** Live-Regionen: `role="status"` mit
   `aria-label="Bonmeldung"` und `role="alert"` mit `aria-label="Bonfehler"`, beide
   `aria-atomic`, beide mit `empty:` im Klassennamen, damit sie leer keinen Platz kosten
3. der Fehlerkasten für einen gescheiterten Lade- oder Stornoversuch, mit dem Knopf
   „Liste neu laden"
4. die Liste
5. der Knopf „Weitere laden", solange die letzte Seite voll war
6. der Storno-Dialog

Das Suchfeld ist ein Ganzzahlfeld mit Haussatz (Textfeld, `inputMode="numeric"`), wie in
Etappe 4 entschieden — kein `type="number"`.

### Die Listenzeile

Eine `<table class="kartenliste">` wie in `src/pages/verwaltung/Artikel.tsx:956-971`.
Unterhalb von 48 rem wird jede Zeile ein Kasten und jede Zelle eine Zeile mit ihrer
Beschriftung aus `data-label` (`src/index.css:136-218`). Sechs Spalten:

**Nummer · Zeit · Summe · Artikel · Zustand · Aktion**

Die Aktionszelle trägt `data-label="Aktion"` — **die Bedeutung, nicht die Position**.
`:last-child` wäre hier der falsche Selektor; das ist eine Lehre vom 08.09. und keine
Vermutung. Die Summe steht ausschliesslich als `<Betrag cent={…} />`; ein Gegenbon zeigt
damit von selbst einen negativen Betrag.

Drei Zustände, drei Zeilenbilder:

| Zustand | Merkmal | Aktion |
| --- | --- | --- |
| gewöhnlicher Bon, offen | — | Knopf „Stornieren" |
| gewöhnlicher Bon, storniert | „Storniert mit Bon 48 · Geld zurückgegeben" bzw. „· Fehlbuchung" | keine |
| Gegenbon | „Gegenbon" | keine |

### Der Dialog

Er benutzt die bestehende Schnittstelle (`src/components/Dialog.tsx:53-71`) mit
`schliessbar={!laeuft}` — Escape wird abgelehnt, solange der Storno läuft (R30), damit sein
Ergebnis in demselben Dialog ankommt. Er zeigt Nummer, Positionen und Summe des Bons,
darunter die Frage und die beiden gleichwertigen Knöpfe **ohne Vorauswahl**.

**Ein Tipp auf einen der beiden ist die Bestätigung.** Es gibt keinen dritten
„Stornieren"-Knopf, an dem eine Vorgabe hängen könnte, und keinen vorausgewählten Schalter,
den ein Schnellklick übergehen könnte. Beide Vorgabewerte wären gefährlich: „Rückgabe" auf
eine Fehlbuchung erzeugt einen Schein-Fehlbetrag, „Fehlbuchung" auf eine Rückgabe einen
Schein-Überschuss — und beides fällt erst beim Zählen auf, wenn niemand mehr weiss, welcher
Bon es war.

### Die fünf Wege, wie ein Storno endet

1. **Erfolg.** Dialog zu, `role="status"`: „Bon 47 storniert. Der Gegenbon hat die Nummer
   48." Die Liste lädt nach; die Zeile trägt danach ihr Merkmal und keinen Knopf mehr.
2. **Keine Antwort** (Zeitgrenze, Netz, SK017). Der Dialog **bleibt offen**, der Fehlerkasten
   steht darin, der Knopf heisst „Storno erneut senden" und schickt **dieselbe**
   Gegenbon-Kennung. Der Satz sagt es ausdrücklich: „Der Storno wurde vielleicht schon
   gebucht. Ein zweiter Versuch erzeugt keinen zweiten Gegenbon."
3. **Überholt** (SK018, SK019). Dialog zu, Fehlerkasten mit dem Serversatz **unverändert**
   (R25) und dem Knopf „Liste neu laden".
4. **Geprüfte Ablehnung** (SK001, SK002, SK014, SK030). Satz im Dialog, kein Nachladen —
   hier ist die Liste nicht das Problem.
5. **Der Gegenbon war schon meiner** (`bereits_gebucht: true`). Derselbe Ausgang wie 1, ohne
   zweite Buchung. Für den Verwalter ist das kein eigener Fall, und genau das ist der Zweck
   der Idempotenz.

### Bedienung und Barrierefreiheit

- Knöpfe werden **nie** `disabled`, sondern tragen `aria-busy` und werden im Handler
  abgefangen (R46/R84/R87). Felder dürfen `disabled` sein, Knöpfe nicht (R72).
- Die Live-Regionen stehen **dauerhaft und benannt** im Baum (R148 c). Eine Region, die
  zusammen mit ihrem Text entsteht, verschluckt ihre Ansage (R37).
- Fokusrückgabe nach dem Schliessen des Dialogs macht `Dialog` selbst (R14).
- Berührungsziele: `min-h-touch` (2,75 rem = 44 px, `src/index.css:83-86`). Das grössere
  Kassen-Token `--spacing-touch-kasse` gilt hier **nicht**; es ist ausdrücklich für den
  Tresen und nicht für die Verwalterseiten.
- Die Liste behält beim Nachladen ihre Zeilen und trägt `aria-busy` (R61/R85).

### Nachladen

Der Knopf „Weitere laden" hängt die nächste Seite an, er ersetzt sie nicht. Ein Nachladen
nach einem Storno lädt die **erste** Seite neu und verwirft angehängte Seiten — der Zustand
eines Bons kann sich auf jeder Seite geändert haben, und eine halb aktuelle Liste wäre
schlimmer als eine kurze. Ein Nachladen, das während eines laufenden Ladevorgangs angestossen
wird, läuft genau einmal nach dessen Ankunft nach (R127/R130).

## Fehler und Leerzustände

Jeder Bildschirmsatz dieser Etappe, an einer Stelle — `src/bons/saetze.ts`:

| Anlass | Wortlaut |
| --- | --- |
| Warten | „Bons werden geladen …" |
| Leer, ohne Suche | Titel „Noch keine Bons", Satz „Sobald an der Kasse gebucht wird, erscheinen die Bons hier." |
| Leer, nach Suche | Titel „Kein Treffer", Satz „Zu dieser Bonnummer gibt es keinen Bon. Bitte die Nummer prüfen." |
| Ladefehler | Titel „Die Bons konnten nicht geladen werden", Knopf „Liste neu laden" |
| Dialogtitel | „Bon stornieren?" |
| Frage im Dialog | „Ist das Geld zurückgegeben worden?" |
| Knopf „ja" | „Ja, ⟨Betrag⟩ zurückgegeben" |
| Knopf „nein" | „Nein, es lag nie Geld dafür im Kasten" |
| Abbrechen | „Zurück" |
| Keine Antwort | Titel „Keine Antwort vom Server", Satz „Der Storno wurde vielleicht schon gebucht. Ein zweiter Versuch erzeugt keinen zweiten Gegenbon.", Knopf „Storno erneut senden" |
| Erfolg | „Bon ⟨n⟩ storniert. Der Gegenbon hat die Nummer ⟨m⟩." |
| Merkmal, storniert | „Storniert mit Bon ⟨m⟩ · Geld zurückgegeben" bzw. „ · Fehlbuchung" |
| Merkmal, Gegenbon | „Gegenbon" |
| Listenknöpfe | „Stornieren", „Weitere laden", „Suchen", „Alle zeigen" |

Die Sätze der Datenbank stehen im Vertrag oben und werden **nicht** in `saetze.ts`
wiederholt: Sie kommen vom Server und werden unverändert angezeigt (R25). Ein zweites
Exemplar im Client wäre die Behauptung, man kenne den Wortlaut — und die erste
Umformulierung in einer Migration machte sie zur Lüge.

## Spezifikation v1.1

| Stelle | Änderung | Grund |
| --- | --- | --- |
| Abschnitt 7.2 | SK018 und SK019 aufnehmen | Die Storno-Funktion braucht zwei eigene Codes; die Zehnergruppe SK01x hat genau zwei freie Nummern |
| Abschnitt 7.2, SK014 | Wortlaut um die fehlenden Storno-Kennungen erweitern | Derselbe Code trägt jetzt einen weiteren Anlass |
| Neuer Abschnitt 7.4 | Der Buchungsvertrag `bon_stornieren` — nach dem Muster von 7.3 | Was in 7.3 für `kassieren` steht, muss für die zweite schreibende Schnittstelle genauso stehen, sonst ist die Spezifikation nach dieser Etappe unvollständig |
| F-14 | Ergänzen: kein Teilstorno; der Gegenbon zieht aus demselben Jahreszähler; der Gegenbon bucht in die laufende Periode und lässt einen abgeschlossenen Kassenabschluss unberührt | Drei Entscheidungen dieser Sitzung, die F-14 offen gelassen hatte |
| Abschnitt 8 | Kein Eintrag | Der Teilstorno wird **nicht** als Kandidat vorgemerkt — Entscheidung des Nutzers |

Der Ersatzwortlaut steht im Umsetzungsplan, nicht hier.

**Mitreisende Reparatur:** Der SK021-Satz in
`supabase/migrations/20260903090000_preisaufloesung.sql` schliesst mit einem geraden
Anführungszeichen und wird am Tresen gezeigt. Die Migration dieser Etappe ist die nächste;
die Reparatur reist mit (Runbook Abschnitt 7).

## Nachweis

Fünf Bahnen, wie in Etappe 5.

**1. pgTAP.** `supabase/tests/110_rpc_bon_stornieren.sql`, Grundlinie 778. Der Umfang steht
oben unter „Zusicherungen, die pgTAP trägt". Nach jeder Migration `db:push` und `test:db`,
beide grün vor dem Commit — nur gegen dev. Nie zwei pgTAP-Läufe gleichzeitig.

**2. Vitest, reine Logik.** `src/bons/typen.ts` und `src/data/bon.ts` mit Attrappen nach dem
Muster aus `src/data/kasse.test.ts`: die Spaltenliste wörtlich, die Fehlerübersetzung je
Code, die Form der Antwort.

**3. DOM-Tests je Baustein.** `Bonliste.dom.test.tsx` (drei Zeilenbilder, beide
Leerzustände, `aria-busy` beim Nachladen, `data-label` an der Aktionszelle),
`Stornodialog.dom.test.tsx` (keine Vorauswahl, beide Knöpfe, `schliessbar` während des
Laufs, Fokusrückgabe), `Bons.dom.test.tsx` (die fünf Wege, Suche, Nachladen, die stabile
Kennung über eine Wiederholung hinweg).

**Mutationen werden je Aufgabe gemessen und mit roter Zahl berichtet.** Erst einchecken,
dann mutieren (R163); eine Mutation, die aus dem falschen Grund rot wird, belegt nichts
(R160). Je `it`-Block genauso viele Mutationen wie Zusicherungen (R166).

**Eine Zusicherung, die ein Detail herausrechnet, braucht für dieses Detail eine eigene.**
Das gilt hier an zwei Stellen ausdrücklich: beim Vorzeichen der Summe (ein Vergleich über
den Betrag verlöre es) und bei der Gegenbon-Kennung über eine Wiederholung hinweg (ein
Vergleich, der nur „ein Aufruf ging hinaus" prüft, sähe eine neue Kennung nicht).

**4. Nur im Browser belegbar.** Die Handy-Darstellung der sechs Spalten unter 48 rem, der
fünfte Navigationspunkt in der schiebbaren Einzeile, und die Berührungsziele. Gemessen wird
im Prüfstand aus dem **gebauten** CSS (`dist/assets/index-*.css`) mit nachgebautem Markup,
Media-Queries in einem `<iframe width="…">`, und immer **mit den Nachbarn** — ein Baustein
allein bestätigt sich selbst. Die 358 px in `src/index.css:137` und die 326 px aus der
Handy-Runde vom 08.09. sind **zwei verschiedene Messungen** und keine Regel; keine von beiden
wird abgeschrieben.

**5. Handabnahme gegen dev**, mit den Abnahmekriterien A, B und C. C braucht **zwei
Browser** und ist der einzige Beleg für die Sperre in Schritt 5 — pgTAP hat eine Sitzung und
kann den Wettlauf nicht führen.

Playwright bleibt ausgeschlossen, aus demselben Grund wie in Etappe 5. Keine verändernden
End-to-End-Tests gegen Produktion.

## Ausdrücklich nicht in dieser Etappe

- **Teilstorno** — kein Kandidat, keine Vormerkung. Entscheidung des Nutzers.
- **Storno eines Gegenbons** — SK019. Eine Rücknahme der Rücknahme ist in F-14 nicht
  vorgesehen und hätte kein erkennbares Gegenstück am Tresen.
- **Bonliste für die Rolle `benutzer`** (F-54-Umfeld) — Etappe 8, zusammen mit dem
  Kassenabschluss. Der Grund steht oben unter „Entscheidungen dieser Sitzung".
- **Der Kassierername in der Liste** — bräuchte eine Policy oder eine Lesefunktion für
  `nutzer_profil`, und diese Entscheidung gehört zur Nutzerverwaltung.
- **Bargeldvorgänge** (F-17) — eigene Tabelle, eigene Funktion, eigene Etappe.
- **Die Wirkung des Kennzeichens auf den Sollbestand** (F-50) — Etappe 8. Diese Etappe
  **erfasst** das Kennzeichen, sie rechnet noch nicht damit.
- **Datumsfilter und Artikelsuche in der Bonliste** — Entscheidung des Nutzers.
- **Der Offlinepuffer für Stornos** (N-05) — Etappe 7. Der Vertrag ist darauf vorbereitet,
  weil `p_storniert_am` die Gerätezeit trägt.

## Nachtrag aus der Umsetzung

Dieser Abschnitt bleibt bis zum Ende der Etappe leer. Er hält danach fest, wo die Umsetzung
über Plan **und** Entwurf hinausging — je Punkt mit Ruling-Nummer und Grund, und mit der
Unterscheidung zwischen einer Abweichung von einer hier genannten Form und einer Stelle, die
dieser Entwurf gar nicht geregelt hat.
