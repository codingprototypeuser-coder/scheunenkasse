# Etappe 6 — Der Storno

Stand: 08.09.2026, adversarisch gegengeprüft in sechs Brillen am 08.09.2026 · Grundlage:
`spezifikation_scheunenkasse.md` v1.0 (wird mit dieser Etappe
v1.1), F-14 als Hauptforderung, dazu F-31, F-50, F-53, Abschnitt 7 und 7.2 · Voraussetzung:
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
  wörtlich (R164). Gilt für jede Zeile in „Fehlercodes, die die Bonliste erreichen", die Auffangzeile
  eingeschlossen.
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
`supabase/migrations/20260903030000_bon.sql`, `…070000_bestand.sql` und
`20260904020000_bestandskorrektur.sql`, gelesen am 08.09.2026. Die dritte Datei gehört
dazu, weil Etappe 4 die Belegbedingung fallen gelassen und mit einer **vierten** Belegspalte
neu gesetzt hat; wer nur die beiden ersten liest, kennt drei Belegspalten und die Tabelle
hat vier.

**Das Vorzeichen ist eine Tabellenbedingung, keine Wahl.**

```
constraint bon_storno_richtung
  check (case when storniert_bon_id is null
              then summe_cent >= 0
              else summe_cent <= 0 end)
```

Der Gegenbon trägt also eine **negative Summe**. Dazu `bon_position_menge_nicht_null`
(`check (menge <> 0)`) und `bon_position_einzelpreis_nicht_negativ`
(`check (einzelpreis_cent >= 0)`): Die **Menge** kehrt das Vorzeichen um, der **Preis**
bleibt positiv. Auf der Gegenseite verlangt `bestand_bewegung_richtung` für
`typ = 'storno'` eine **positive** Menge, und `bestand_bewegung_beleg_passt_zum_typ` — in
der seit `20260904020000_bestandskorrektur.sql:73` geltenden Fassung — verlangt dazu einen
Bon **und** dass die drei übrigen Belegspalten NULL sind, `bestandskorrektur_id`
eingeschlossen. Welchen Bon, entscheidet ein Index:
`bestand_bewegung_je_bon_und_artikel` ist eindeutig über `(bon_id, artikel_id)`, und am
Original hängt schon die Verkaufsbewegung — die Storno-Bewegung trägt deshalb zwingend den
**Gegenbon** als Beleg.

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

Auf **allen vier** Rückgabewegen dieselben neun Schlüssel:

```
gegenbon_id, nummer, jahr, summe_cent, preisliste_id,
nachtraeglich, storniert_bon_id, bargeld_zurueck, bereits_gebucht
```

`nummer` ist `bigint`, `jahr` `integer`, `summe_cent` `integer`; alle drei kommen über
`jsonb` als JSON-Zahlen an. Der erzeugte Typ sagt zur Antwort nur `Json`; die Form wird in
`src/data/bon.ts` von Hand geführt, wie bei `kassieren` und `bestand_korrigieren`.

**Vier und nicht drei**, anders als bei `kassieren`: Schritt 3 (schneller Idempotenzweg),
Schritt 7 (der Zwilling hat während unserer Wartezeit an der Sperre festgeschrieben),
Schritt 9 (`on conflict do nothing` hat nicht getragen) und der Erfolgsausgang nach
Schritt 10. Der vierte Weg ist der, den `kassieren` nicht hat, und er ist nicht
theoretisch: Weg 2 der Oberfläche schickt nach ausbleibender Antwort **dieselbe** Kennung
erneut. Läuft der erste Aufruf da noch — 15 Sekunden Zeitgrenze gegen einen langsamen
Commit —, dann sah der zweite in Schritt 3 nichts, wartet in Schritt 5 an der Sperre, und
findet nach dem Commit des ersten in Schritt 7 einen Gegenbon, dessen Kennung die unsere
ist.

**In den Schritten 3, 7 und 9 stammen die neun Schlüssel aus der gefundenen Zeile**, nicht
aus lokalen Variablen. In Schritt 7 ist das keine Feinheit, sondern die einzige Möglichkeit:
Dort ist noch keine Bonnummer gezogen, und wer die Antwort wie im Erfolgsfall zusammensetzt,
liefert `nummer` und `jahr` als `null` in einen Satz, der genau die Gegenbonnummer nennt. In
diesem Zweig wird **keine** Nummer gezogen. `kassieren` baut seine
`bereits_gebucht`-Antwort aus demselben Grund aus der nachgeschlagenen Zeile
(`20260903100000_rpc_kassieren.sql:371-378`).

`bereits_gebucht: true` heisst **genau eines**: dieser Gegenbon war schon da, **und er
gehört zu diesem Original**. Der Nachsatz ist kein Beiwerk — er ist eine Prüfung, und ohne
sie ist die Zusage falsch. Dazu unten Schritt 3. Dass das Original von einem **anderen**
Vorgang storniert wurde, ist SK018 und nicht dieser Schalter. Die beiden Fälle sehen am
Tresen gleich aus und verlangen entgegengesetzte Handlungen — einmal „fertig", einmal
„Liste neu laden".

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

**Die Bestandsbewegung trägt `nutzer_id = v_profil_id`**, also den Stornierenden, aus
demselben Grund wie der Gegenbon: F-31 macht diese Spalte zu der Angabe, über die sich
später zuordnen lässt, wer eine Bestandsänderung veranlasst hat. Die Alternative — die
`nutzer_id` des Originals — steht nach Schritt 5 zur Hand und wäre still falsch: Der Insert
scheiterte nicht, der falsche Name stünde im Bestandsprotokoll. `kassieren` schreibt an
derselben Stelle `v_profil_id` (`rpc_kassieren.sql:409-410`).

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
3. **Schneller Idempotenzweg, gegen den Gegenstand geprüft.** Existiert ein Bon mit
   `id = p_gegenbon_id`? Wenn ja, **und** trägt er `storniert_bon_id = p_bon_id`: Antwort
   aus dieser Zeile mit `bereits_gebucht: true`, ohne weitere Prüfung und ohne eine
   Bonnummer zu ziehen. Wenn ja, aber er trägt es nicht — **SK014** mit einem eigenen Satz
4. **SK030** — der Stornozeitpunkt, dreiteilig: fehlt, zu weit voraus, zu weit zurück
5. **Sperre auf das Original**: `select … from public.bon where id = p_bon_id for update`.
   Nicht gefunden → **SK019**
6. **SK019** — das Original trägt selbst ein `storniert_bon_id`, ist also ein Gegenbon
7. Existiert bereits ein Gegenbon zu diesem Original: trägt er `id = p_gegenbon_id`, Antwort
   **aus dieser Zeile** mit `bereits_gebucht: true`; sonst **SK018**
8. Bonnummer ziehen (`private.naechste_bonnummer(private.bon_jahr(p_storniert_am))`)
9. **Sicherer Idempotenzweg**: `insert … on conflict (id) do nothing`, `row_count` prüfen;
   bei 0 den Bon nachschlagen. Gefunden **und** mit `storniert_bon_id = p_bon_id` → Antwort
   aus dieser Zeile mit `bereits_gebucht: true`; gefunden, aber ohne diesen Verweis →
   **SK014**, derselbe Ast wie in Schritt 3; nicht gefunden → **SK017**
10. Positionen und Bestandsbewegungen in einer Schleife über die Positionen des Originals,
    `order by artikel_id`

### Warum die Kennung allein nicht reicht

`kassieren` prüft in seinem schnellen Weg ausdrücklich nichts weiter, und der Kopfkommentar
begründet das: Die Kennung benennt denselben Gegenstand, über den entschieden wird. **Hier
ist das nicht so.** `bon_stornieren` bekommt **zwei** Kennungen, und `p_bon_id` ist eine aus
der Liste **gelesene**, also mit Sicherheit vorhandene Zeile. Ein `p_gegenbon_id`, das
versehentlich `p_bon_id` trägt — ein vertauschtes Argument, ein `useRef`, das beim Öffnen
für den nächsten Bon nicht neu gezogen wurde —, findet damit **garantiert** einen Treffer.

Ohne die Zusatzprüfung antwortete die Funktion darauf mit `bereits_gebucht: true` und den
Werten des Originals: `summe_cent` positiv, `storniert_bon_id: null`, `bargeld_zurueck:
null` — drei Werte, die dem Rückgabevertrag widersprechen. Am Tresen erschiene Weg 5 der
Oberfläche mit dem Satz „Bon 47 storniert. Der Gegenbon hat die Nummer …" über einem Bon,
der nicht storniert wurde und dessen Bestand sich nicht bewegt hat. Die Bedingung
`bon_kein_selbststorno`, die genau diese Verwechslung vorhergesehen hat, wird nie erreicht,
weil auf diesem Weg gar kein Insert stattfindet.

Der Code ist **SK014 und nicht SK019**: Eine Kennung, die nicht zu ihrem Ziel gehört, ist
ein Programmfehler und kein überholter Zustand. SK019 wiese den Client an, die Liste neu zu
laden, und das behöbe nichts — die falsche Kennung läge danach unverändert im Zustand der
Seite. Der Satz lautet deshalb: „Die Kennung dieses Stornos gehört zu einem anderen Vorgang.
Bitte die Seite neu laden."

**Die Prüfung steht an beiden Stellen**, in Schritt 3 und im Nachschlag von Schritt 9. Ein
Umsetzer, der sie nur an einer baut, lässt genau den nebenläufigen Fall offen.

### Der Stornozeitpunkt, dreiteilig

`p_storniert_am` ist die vierte Pflichtangabe, und SK014 deckt sie **nicht** ab. Der NULL-Ast
braucht eine eigene Anweisung, weil er sonst durch jede Prüfung fällt: Beide Fenstervergleiche
ergeben mit NULL selbst NULL und lösen nicht aus, `private.bon_jahr(NULL)` ist nicht `strict`
und liefert NULL, und der erste harte Halt ist erst
`private.naechste_bonnummer(NULL)` — ein `insert` in `private.bon_nummer_zaehler`, dessen
Spalte `jahr` Primärschlüssel und damit `not null` ist. Heraus käme ein englisches 23502,
entgegen der Zusage aus Abschnitt 7.2. `kassieren` hat den Ast wörtlich, und 7.3 macht daraus
eine Regel („Ein fehlender Zeitpunkt ist SK030") — geerbt wird sie nicht, weil dieser Entwurf
einen **neuen** Abschnitt 7.4 anlegt. Also:

```sql
if p_storniert_am is null then
  raise exception 'Der Stornozeitpunkt fehlt. Bitte die Uhrzeit des Geräts prüfen.'
    using errcode = 'SK030';
end if;
```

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

**Die Sperrenreihenfolge bleibt unverletzt** — und die Bilanz muss vollständig sein, sonst
ist sie kein Beweis, sondern eine Behauptung. Vier Glieder, nicht drei:

| Funktion | Sperren, in dieser Folge |
| --- | --- |
| `kassieren` | **Bonnummernzähler** → Artikel → Bestandszeile |
| `bon_stornieren` | **Original-Bon** → **Bonnummernzähler** → Artikel → Bestandszeile |

Das erste Glied bei `kassieren` fehlte in der ersten Fassung dieses Entwurfs, und es ist
ausgerechnet das, um das herum die Verklemmungsvorbeugung dieses Projekts gebaut ist:
`20260903030000_bon.sql:152-154` schreibt in Grossbuchstaben „WICHTIG fuer die
Sperrreihenfolge in kassieren: Diese Zeile wird als ERSTES gesperrt, vor allen Artikeln",
und `rpc_kassieren.sql:322-331` überschreibt seinen Schritt 9 mit „Die Bonnummer ziehen —
die ERSTE Sperre, vor allen Artikeln".

Es gibt trotzdem keine Überkreuzung: `kassieren` sperrt **nie** eine bestehende Bonzeile,
und der Zähler liegt in beiden Funktionen vor den Artikeln. Ein Zyklus mit
`artikel_loeschen` oder `bestand_korrigieren` entsteht ebenso wenig, weil beide bei der
Artikelzeile beginnen.

**Schritt 8 steht zwingend nach Schritt 5, und das ist keine Geschmacksfrage.** Zöge man die
Nummer vorher, hielte die Funktion die **global** serialisierende Zählerzeile über die ganze
Wartezeit an einer umkämpften Bonzeile — jede laufende Buchung an jedem Gerät stünde hinter
einem Storno an, der auf einen anderen Storno wartet. Verklemmen würde nichts; stehen bliebe
der Tresen.

Die Artikelreihenfolge sichert dieselbe Schleife über `order by artikel_id`, aus demselben
Grund wie in `kassieren`: Bei einem Mehrzeilen-Insert mit `order by` ist die Reihenfolge, in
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

Neue Datei `supabase/tests/160_rpc_bon_stornieren.sql`. Grundlinie vor der Etappe: **778**
Zusicherungen. Was die neue Datei zusichern muss:

- **Der Guard**, beide Stufen: kein Profil → SK001; Rolle `benutzer` → SK002; Rolle
  `verwalter` und `admin` kommen durch.
- **Die Rechte**: `anon` hat kein `execute`; `authenticated` hat es.
- **Der Gegenbon** entsteht mit negativer Summe, gespiegelten Mengen, unveränderten Preisen,
  demselben `preisliste_id` und `zahlart` wie das Original, `nutzer_id` des Aufrufers, und
  einer Nummer aus demselben Jahreszähler.
- **Der Bestand** steht danach wieder auf seinem Wert von vor dem Verkauf, und die
  Bestandsbewegung trägt `typ = 'storno'`, positive Menge, den **Gegenbon** als Beleg und
  die `nutzer_id` des **Stornierenden**.
- **Die Idempotenz**: derselbe Aufruf zweimal ergibt einen Gegenbon und
  `bereits_gebucht: true`, nie einen Fehler; die Bestände bewegen sich einmal.
- **Der Wiederholungsfall wird nicht erneut geprüft**: derselbe `p_gegenbon_id` mit einem
  anderen `p_bargeld_zurueck` liefert den bestehenden Gegenbon, unverändert.
- **Die Kennung wird gegen ihr Ziel geprüft**: ein `p_gegenbon_id`, das einen bestehenden
  Bon benennt, der nicht der Gegenbon zu `p_bon_id` ist, ergibt **SK014** — und zwar in
  Schritt 3. Der Sonderfall `p_gegenbon_id = p_bon_id` bekommt eine eigene Zusicherung,
  weil er der wahrscheinlichste ist und ohne die Prüfung als Erfolg durchginge. Der
  **zweite** Ast, im Nachschlag von Schritt 9, ist einsitzig nicht erreichbar — siehe unten.
- **SK018** bei einer zweiten Kennung gegen dasselbe Original.
- **SK019** bei unbekanntem Bon und bei einem Gegenbon als Ziel.
- **SK030** an beiden Enden des Fensters **und bei fehlendem Zeitpunkt**, **SK014** für jede
  der drei fehlenden Kennungen.
- **Die Unveränderlichkeit hält**: kein `update` auf den Gegenbon, auch nicht als Eigentümer
  (SK090).

**Was pgTAP nicht belegen kann.** Ein pgTAP-Lauf hat **eine** Sitzung, und daran scheitern
drei Dinge — dieselbe Grenze, mit der `kassieren` seinen SK017-Zweig begründet
(`rpc_kassieren.sql:354-361`):

1. Der Wettlauf aus Abnahmekriterium C. Die Sperre in Schritt 5 ist in der Testbahn nicht
   beweisbar; beweisbar ist nur ihr Ergebnis in der sequentiellen Wiederholung (SK018).
2. Der **zweite** SK014-Ast, im Nachschlag von Schritt 9. Wer in Schritt 3 nichts findet,
   bekommt in Schritt 9 `row_count = 1` — es sei denn, eine **fremde** Transaktion hat die
   Kennung dazwischen festgeschrieben. Einsitzig fallen die beiden Anweisungen nie
   auseinander.
3. Der vierte Rückgabeweg (Schritt 7) aus demselben Grund.
4. SK017 selbst. Er setzt voraus, dass ein Zwilling festschreibt, nachdem der Schnappschuss
   dieser Transaktion genommen wurde — `kassieren` nennt dieselbe Grenze an seinem eigenen
   SK017-Zweig.

Alle drei gehören in die Handabnahme, mit zwei Browsern gegen dev. Dass die Prüfung
trotzdem an **beiden** Stellen im Rumpf steht, bleibt richtig: Die Erreichbarkeit einer
Zeile im Test ist kein Massstab dafür, ob sie dort hingehört.

## Fehlercodes, die die Bonliste erreichen

| Code | Herkunft | Was die Liste tut |
| --- | --- | --- |
| SK001 | Guard | Satz zeigen, nichts nachladen — die Sitzung ist das Problem |
| SK002 | Guard | Satz zeigen. Sollte nie erscheinen, weil die Route bewacht ist — aber eine ausgeblendete Schaltfläche belegt keine Berechtigung |
| SK014 | Form, oder Kennung passt nicht zum Ziel | Satz zeigen. Programmfehler, kein Bedienfehler |
| SK017 | Schnappschuss-Anomalie | wie „keine Antwort": erneut senden, **dieselbe** Kennung |
| SK018 | fremder Gegenbon | Satz zeigen **und** die Liste nachladen |
| SK019 | Ziel unbrauchbar | Satz zeigen **und** die Liste nachladen |
| SK030 | Stornozeitpunkt | Satz zeigen, nicht nachladen |
| `status 0` | Zeitgrenze, Netz | „keine Antwort": erneut senden, dieselbe Kennung |
| **alles andere** | SK010, SK011, ein rohes 23505, 23514 oder 42501 | Ersatzsatz aus `errors.ts`, Zustand `abgelehnt`, **nie Schweigen** |

Die letzte Zeile ist keine Vorsichtsformel. SK010 und SK011 kommen aus den **aufgeschobenen**
Vollständigkeitstriggern und feuern beim Commit auch am Gegenbon; erreichbar sind sie nur
durch einen Programmfehler in der Funktion selbst, aber erreichbar sind sie. Ohne diese Zeile
bliebe der Versuch in `laeuft` stehen — genau das stille Scheitern, das CLAUDE.md verbietet.
SK090 steht ausdrücklich **nicht** dabei: `bon_stornieren` schreibt nur `insert`, und der
Unveränderlichkeitstrigger feuert auf `update`, `delete` und `truncate`.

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

> **Nachgemessen am 09.09.2026 (Ruling R225 im Ledger, Abschnitt D des Nachtrags).** Die
> Rückrichtung **löst auf**: `gegenbon:bon!storniert_bon_id(id,nummer)` kommt als **Array**
> und trägt den Gegenbon, für den Gegenbon selbst ist es leer. **Etappe 7 kann den
> Zweischritt zu einer Abfrage zusammenziehen.** Der Hinweis muss der **Spaltenname**
> sein — mit dem Bedingungsnamen antwortet PostgREST PGRST200. Gemessen gegen PostgREST
> v14.5; die Fassung gehört zur Aussage, weil der Absatz unten den Zweischritt gerade damit
> begründet, er sei über jede Fassung stabil. Für Etappe 6 bleibt der Zweischritt gebaut und
> richtig; die Zusammenziehung ist eine Entscheidung für Etappe 7.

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

Die Typen `Bonseite` und `Gegenbonhinweis` leben in `src/bons/typen.ts` und kommen hier per
`import type` herein; die Konstante `BONS_JE_SEITE` dagegen lebt **in dieser Datei**. Der
Unterschied ist keine Willkür: CLAUDE.md erlaubt den seitlichen Import von `data/` nach
`bons/` ausdrücklich deshalb, weil `import type` „ein seitlicher Import [ist], den der
Übersetzer restlos entfernt" — ein `const` entfernt er nicht. `src/kasse/typen.ts` führt aus
demselben Grund kein einziges `export const`.

```ts
// in src/data/bon.ts
export const BONS_JE_SEITE = 50

// in src/bons/typen.ts, hier per import type
/** Beide Abfragen zusammen. Die Karte entsteht in der Datenschicht, nicht in der Seite. */
type Bonseite = {
  zeilen: Bonzeile[]
  /** Kennung des Originals -> sein Gegenbon. Aus der zweiten Abfrage. */
  gegenbons: Map<string, Gegenbonhinweis>
  /** Die Seite war voll — es kann eine weitere geben. */
  weitereMoeglich: boolean
}

type Gegenbonhinweis = {
  id: string
  nummer: number
  jahr: number
  bargeldZurueck: boolean
}

ladeBonseite(client: Kassenclient, seite: number): Promise<Bonseite>
sucheBonNachNummer(client: Kassenclient, nummer: number): Promise<Bonseite>
storniereBon(client: Kassenclient, auftrag: Stornoauftrag, signal: AbortSignal): Promise<Stornoantwort>
```

`seite` ist **nullbasiert**; der Versatz ist `seite * BONS_JE_SEITE`. Dass **die
Datenschicht** die Karte baut und nicht die Seite, ist die tragende Entscheidung dieses
Blocks: Beide Abfragen gehören zusammen, und wer sie trennt, muss das Zusammenführen beim
Anhängen einer weiteren Seite zweimal schreiben.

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
| `src/bons/typen.ts` | `Bonzeile`, `Bonposition`, `Bonseite`, `Gegenbonhinweis`, `Stornoauftrag`, `Stornoantwort`, `Stornovorgang`, `Stornoversuch`, `Seitenmeldung` — **nur Typen, kein Laufzeitwert** |
| `src/bons/saetze.ts` | jeder Bildschirmsatz dieser Etappe an einer Stelle (R139) |
| `src/bons/Bonliste.tsx` | die Tabelle mit `kartenliste`, Leerzustände, `aria-busy` |
| `src/bons/Stornodialog.tsx` | der Dialog mit den zwei gleichwertigen Knöpfen |
| `src/data/bon.ts` | die drei Funktionen oben |
| `src/pages/verwaltung/Bons.tsx` | die Seite: Laden, Suche, Nachladen, Versuchszustand, Fehlerwege |
| `supabase/migrations/20260908010000_rpc_bon_stornieren.sql` | die Funktion |
| `supabase/tests/160_rpc_bon_stornieren.sql` | die Zusicherungen |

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
  suche,
  laedtNach,
  gesperrt,
  darfStornieren,
  beiStorno,
}: {
  zeilen: Bonzeile[]
  gegenbons: Map<string, Gegenbonhinweis>
  /** Die Nummer, nach der gesucht wurde, oder null. Entscheidet den Leerzustand. */
  suche: number | null
  laedtNach: boolean
  /** Ein Storno läuft: die Zeilenknöpfe tragen aria-busy und der Handler fängt ab. */
  gesperrt: boolean
  darfStornieren: boolean
  beiStorno: (zeile: Bonzeile) => void
}): ReactElement

function Stornodialog({
  vorgang,
  versuch,
  beiBestaetigen,
  beiErneutSenden,
  beiSchliessen,
}: {
  /** null heisst: der Dialog ist zu. */
  vorgang: Stornovorgang | null
  versuch: Stornoversuch
  beiBestaetigen: (bargeldZurueck: boolean) => void
  beiErneutSenden: () => void
  beiSchliessen: () => void
}): ReactElement | null
```

**Der Dialog ist offen genau dann, wenn ein Vorgang da ist, und jedes Schliessen lässt ihn
fallen.** Diese Regel ist eine bewusste Vereinfachung, und sie hat drei
Gegenprüfungsrunden gekostet, bis sie dastand — der Weg dorthin steht unten unter „Ein
Modell, das dreimal repariert wurde".

`Dialog` meldet **zwei** Schliesswege zurück: Escape, wenn `schliessbar` gerade wahr ist, und
den erzwungenen Abschluss durch den Close-Watcher, wenn ein zweites Escape das Veto
übergeht. Beide laufen über dieselbe Rückmeldung ohne Grund im Aufruf
(`Dialog.tsx:134-160`); die Seite kann sie nicht unterscheiden. Ein drittes Aufräumen durch
die Elternkomponente meldet er ausdrücklich **nicht** zurück — die Hörer gehen ab, bevor
`close()` läuft.

Weil sie also nicht unterscheidbar sind, behandelt die Seite sie gleich: **Vorgang fällt,
Versuch geht auf `ruht`.** War dabei etwas unterwegs — `laeuft` oder `ohneAntwort` —, hält
eine `Seitenmeldung` es fest. Eine verspätete Antwort trifft danach auf `status === 'ruht'`
und wird von der Wache verworfen; das ist gefahrlos, weil ein tatsächlich gebuchter Gegenbon
sich beim nächsten Versuch als SK018 meldet und in der nachgeladenen Liste ohnehin an seiner
Zeile steht.

`suche` trägt die Nummer und nicht nur ein Kennzeichen, damit der Treffersatz sie nennen
kann — dasselbe Muster wie `keineTrefferSatz(suche)` an der Kasse. `gesperrt` fehlte in der
ersten Fassung, und ohne es kann der Verwalter während eines laufenden Versuchs eine zweite
Zeile öffnen; dann trägt der Zustand eine neue Kennung, während die Antwort des ersten
Versuchs noch unterwegs ist.

### Zustand: zwei Dinge mit verschiedener Lebensdauer

```ts
/** Der Vorgang. Entsteht beim Öffnen des Dialogs, faellt mit jedem Schliessen. */
type Stornovorgang = { bon: Bonzeile; gegenbonId: string }

/** Der Versuch. Wechselt innerhalb eines Vorgangs. */
type Stornoversuch =
  | { status: 'ruht' }
  | { status: 'laeuft'; bargeldZurueck: boolean }
  | { status: 'ohneAntwort'; bargeldZurueck: boolean; satz: string }
  | { status: 'abgelehnt'; satz: string }
  | { status: 'erfolg'; originalNummer: number; gegenbonNummer: number }

/** Der Kasten in der Seite. Lebt neben Vorgang und Versuch, weil er den
 *  geschlossenen Dialog ueberdauert. Der LADEFEHLER steht NICHT hier — den
 *  fuehrt useAsync schon. */
type Seitenmeldung =
  | { art: 'ueberholt'; satz: string }
  | { art: 'abgebrochen'; satz: string }
```

**Die Kennung liegt im Vorgang, nicht im Versuch**, und das ist der Punkt: Sie entsteht mit
`crypto.randomUUID()` beim Öffnen des Dialogs und überlebt jeden Zustandswechsel des
Versuchs — auch `abgelehnt` → `laeuft` nach einem SK030. Trüge der Versuch sie, hätte sie in
`ruht` und `abgelehnt` keinen Ort, und die Zusage „sie überlebt jede Wiederholung" wäre im
Typ nicht ausdrückbar. Genau **eine** Stelle trägt die Lebensdauer.

`erfolg` trägt zwei Zahlen, weil der Erfolgssatz sie beide nennt und der Vorgang — die Quelle
der Originalnummer — mit demselben Schritt fällt, der den Satz auslöst. Die Kasse hält für
denselben Fall ein eigenes `bestaetigung`-Feld (`Kasse.tsx:730-746`).

`Seitenmeldung` ist der dritte Zustand, und er ist nötig, weil sein Kasten den Dialog
überdauert und zwei verschiedene Anlässe hat. Ohne ihn müsste die Seite an
`vorgang === null` ablesen, welchen Titel sie zeigt — eine Ableitung, die keine Absicht
ausdrückt. `Kategorien.tsx:369-376` führt aus demselben Grund ein eigenes Feld. Der
**Ladefehler** gehört ausdrücklich nicht dazu: Den führt `useAsync` schon, und ein zweites
Exemplar daneben wäre eine Quelle zu viel.

### Übergänge

| aus | Ereignis | nach |
| --- | --- | --- |
| kein Vorgang | „Stornieren" in einer Zeile | Vorgang mit frischer Kennung, Versuch `ruht`, `seitenmeldung` fällt |
| `ruht` | „Ja, …" / „Nein, …" | `laeuft` |
| `abgelehnt` | „Ja, …" / „Nein, …" | `laeuft`, **dieselbe** Kennung |
| `ohneAntwort` | „Storno erneut senden" | `laeuft`, **dieselbe** Kennung |
| `laeuft` | Antwort, `bereits_gebucht` egal | `erfolg`, Vorgang fällt, Leseweg wiederholt sich |
| `laeuft` | SK018, SK019 | Versuch `ruht`, Vorgang fällt, `seitenmeldung` = `ueberholt`, Leseweg wiederholt sich |
| `laeuft` | SK001, SK002, SK014, SK030, alles Übrige | `abgelehnt`, Vorgang **bleibt**, Dialog bleibt offen |
| `laeuft` | Zeitgrenze, Netz, SK017 | `ohneAntwort`, Vorgang bleibt, Dialog bleibt offen |
| `ruht`, `abgelehnt` | Dialog schliesst (gleich auf welchem Weg) | Vorgang fällt, Versuch `ruht` |
| `laeuft`, `ohneAntwort` | Dialog schliesst (nur erzwungen möglich) | Vorgang fällt, Versuch `ruht`, `seitenmeldung` = `abgebrochen` |
| beliebig | Antwort, während `status !== 'laeuft'` | **verworfen** |
| beliebig | Antwort, deren Kennung nicht die des Vorgangs ist | **verworfen** |
| beliebig | ein neuer Leseweg wird **angestossen** (Suchen, Alle zeigen, leeres Feld — `wechsle`) | `seitenmeldung` fällt |

**Zwei Regeln fassen die Tabelle zusammen, und beide sind ausnahmslos:**

1. **Jedes Schliessen lässt den Vorgang fallen und setzt den Versuch auf `ruht`.** Es gibt
   keinen Zustand „Vorgang da, Dialog zu" — genau diese Kombination hatte in der zweiten
   Fassung sechs unbeschriebene Folgezustände erzeugt.
2. **Die `seitenmeldung` fällt bei einer HANDLUNG des Verwalters — ein neuer Vorgang oder
   ein neuer Leseweg —, nicht bei einer Ankunft** (Ruling R216, siehe Nachtrag **B5**).
   Sonst stünde nach einem Nachladen noch „Der Storno kam zu spät" über einer Liste, die
   genau das schon eingearbeitet hat; an eine **Ankunft** gebunden nähme sie sich der Satz
   dagegen selbst weg, denn Weg 3 stösst sein Nachladen mit derselben Meldung an.

Daraus folgt die Liste der **erreichbaren** Kombinationen, und sie ist kurz genug, um sie
hinzuschreiben:

| Vorgang | Versuch | was der Verwalter sieht |
| --- | --- | --- |
| kein | `ruht` | die Liste, gegebenenfalls mit einem Kasten aus `seitenmeldung` |
| kein | `erfolg` | dazu der Erfolgskasten in der `status`-Region |
| da | `ruht` | der offene Dialog mit den beiden Knöpfen |
| da | `laeuft` | derselbe Dialog, Knöpfe mit `aria-busy`, nicht schliessbar |
| da | `ohneAntwort` | derselbe Dialog mit dem Kasten „Keine Antwort vom Server" |
| da | `abgelehnt` | derselbe Dialog mit dem Kasten „Storno abgelehnt" |

Sechs Kombinationen, jede mit einem Bild und mindestens einem Ausgang. **„Vorgang da,
Dialog zu" gibt es nicht**, und `erfolg` gibt es nur ohne Vorgang — der Erfolg lässt ihn im
selben Schritt fallen. `gesperrt` leitet sich aus `status === 'laeuft'` ab und ist damit
genau dann wahr, wenn ein modaler Dialog die Liste ohnehin verdeckt; nach einem erzwungenen
Schliessen ist die Liste wieder bedienbar, weil der Versuch auf `ruht` steht.

### Ein Modell, das dreimal repariert wurde

Dieser Abschnitt steht hier, weil die Umsetzung sonst den einfachen Weg für einen
Nachlässigkeitsfehler hält und ihn „verbessert".

Die zweite Fassung liess den Vorgang ein erzwungenes Schliessen **überleben**, damit der
Kasten in der Seite „Storno erneut senden" mit derselben Kennung anbieten konnte. Das war
gut gemeint und teuer: Es entstand die Kombination (Vorgang da, Dialog zu, Versuch in fünf
möglichen Zuständen), und die dritte Gegenprüfung fand darin sechs Löcher — darunter zwei
Zustände ganz ohne Ausgang, einen zweiten „Stornieren"-Knopf, der die überlebende Kennung
überschrieben hätte, und eine Ablehnung, die keinen Ort mehr hatte, an dem sie hätte
erscheinen können.

**Der Gewinn war ausserdem geringer als der Preis.** Nach einem erzwungenen Schliessen ist
die richtige Frage nicht „nochmal senden?", sondern „ist er angekommen?" — und die
beantwortet die Liste selbst: Steht an der Zeile „Storniert mit Bon 48", war er es. Steht
dort nichts, storniert man erneut, mit frischer Kennung, und es gelingt. Beide Ausgänge sind
richtig, und keiner braucht die alte Kennung. Der Kasten trägt deshalb nur „Liste neu laden".

Die Kennung bleibt trotzdem stabil, wo es darauf ankommt: **innerhalb** eines Vorgangs, über
jede Wiederholung im offenen Dialog hinweg. Das ist der Fall, der am Tresen vorkommt; das
zweite Escape ohne Nutzeraktivierung dazwischen ist es nicht.

Die beiden letzten Zeilen sind die Wache aus R148 (f), und sie fehlten in der ersten
Fassung. Ohne sie meldet die Seite den Erfolg am falschen Bon: Der Close-Watcher kann den
Dialog auch gegen das Veto schliessen, der Verwalter öffnet eine zweite Zeile, und die
Antwort des ersten Versuchs trifft in einen Vorgang mit anderer Kennung. **Verworfen ist
dabei gefahrlos** — ein tatsächlich gebuchter Gegenbon meldet sich beim nächsten Versuch von
selbst, als SK018 mit deutschem Satz.

Der Handler bekommt die Kennung, mit der er losgeschickt wurde, als Abschluss mit und
vergleicht sie gegen `vorgang?.gegenbonId`; ist der Vorgang inzwischen weg, ist die Antwort
verworfen.

## Oberfläche

| Route | Rolle | Inhalt |
| --- | --- | --- |
| `/verwaltung/bons` | Verwalter, Admin | Bonliste mit Suche, Nachladen und Storno |

Die Route steht im bestehenden Block unter `RequireRolle mindestens="verwalter"`
(`src/App.tsx:71-79`). Die Wache ist Bequemlichkeit; die Grenze zieht der Guard der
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
   `aria-atomic`, beide mit `empty:` im Klassennamen, damit sie leer keinen Platz kosten.
   Die `status`-Region trägt zusätzlich `tabIndex={-1}` — sie ist der Fokusanker, siehe unten
3. **innerhalb** der Regionen die Kästen: die Erfolgsmeldung in der `status`-Region, der Ladefehler aus
   `useAsync` **und** die `Seitenmeldung` in der `alert`-Region, jeder als `Hinweis` mit
   `dringend={false}`. Das
   ist keine
   Feinheit: `Hinweis` belegt `dringend` mit `art === 'fehler'` vor und setzte sonst eine
   **zweite** `role="alert"` neben die benannte. Dann sagt der Browser alles doppelt an, und
   `getByRole('alert')` wird im Test mehrdeutig — genau die Falle, wegen der die Regionen
   überhaupt Namen tragen (R148 c, Vorbild `src/pages/Kasse.tsx:749-754`)
4. die Liste
5. der Knopf „Weitere laden", solange die letzte Seite voll war
6. der Storno-Dialog

Das Suchfeld ist ein `Ganzzahlfeld` mit Haussatz (Textfeld, `inputMode="numeric"`), wie in
Etappe 4 entschieden — kein `type="number"`. Es trägt die Beschriftung „Bonnummer"
(verborgen, aber **nicht** weggelassen — sie bleibt im Baum der Barrierefreiheit und ist
damit ein Bildschirmsatz im Sinne von R139) und einen Prüfsatz für eine Eingabe, die keine
Zahl ist. **Ein leeres Feld ist erlaubt**: „Suchen" mit leerem Feld verhält sich wie „Alle
zeigen" und stellt die Vollliste her. Die Zählmaske zieht diese Grenze enger (R88), die
Artikelmaske weiter (R31); `Ganzzahlfeld.tsx:30-35` sagt ausdrücklich, dass jede Maske sie
selbst zieht.

### Die Listenzeile

Eine `<table class="kartenliste">` wie in `src/pages/verwaltung/Artikel.tsx:956-971`.
Unterhalb von 48 rem wird jede Zeile ein Kasten und jede Zelle eine Zeile mit ihrer
Beschriftung aus `data-label` (`src/index.css:136-218`). Sechs Spalten:

**Nummer · Zeit · Summe · Artikel · Zustand · Aktionen**

Die Handlungszelle trägt `data-label="Aktionen"` — **die Bedeutung, nicht die Position**.
`:last-child` wäre hier der falsche Selektor; das ist eine Lehre vom 08.09. und keine
Vermutung. Der **Plural** ist ebenfalls keine Geschmacksfrage: `src/index.css:208` und
`:215` binden die Rechtsbündigkeit und das Unterdrücken der Beschriftung an genau diesen
Wert, und die drei bestehenden Tabellen benutzen ihn. Mit dem Singular stünde am Handy das
Wort „Aktion" vor dem Knopf, und kein Vitest-Fall fienge es — jsdom rechnet kein Layout.

Die Summe steht ausschliesslich als `<Betrag cent={…} />`; ein Gegenbon zeigt damit von
selbst einen negativen Betrag.

**Die Zeitspalte** zeigt `formatiereZeitpunkt` aus `src/lib/datetime.ts` — Datum **und**
Uhrzeit, nicht nur die Uhrzeit. Die Liste ist nach `kassiert_am` absteigend sortiert, läuft
also über Mitternacht (der Tresen ist genau in diesen Stunden offen), und die Nummernsuche
liefert ausdrücklich Treffer aus mehreren Jahren; eine blosse Uhrzeit wäre dort mehrdeutig.
Für die Zeit gilt damit dieselbe Strenge wie für das Geld: **keine andere Zeitformatierung
entsteht im Client.** Ein `toLocaleString()` sähe plausibel aus und stünde auf einem Gerät
mit falscher Zeitzone still neben einer Auswertung, die Postgres in `Europe/Berlin` rechnet.

**Die Artikelzelle** trägt **einen** Text, keine Liste von Elementen: die Positionen mit
„ · " verbunden, wie das Merkmal in der Zustandsspalte. Der Grund liegt im Kartenumbruch —
`src/index.css:174-188` macht aus jeder Zelle eine Flexzeile mit `space-between` und der
Beschriftung als erstem Kind; mehrere Geschwister in dieser Zelle würden nebeneinander
verteilt und liefen über die Kartenbreite hinaus.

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
   48." Der aktuelle Leseweg wird wiederholt; steht die Zeile danach noch in der Liste,
   trägt sie ihr Merkmal und keinen Knopf mehr.

   **Der Fokus braucht einen Anker, den dieser Weg überlebt.** `Dialog` gibt ihn an das
   auslösende Element zurück — den „Stornieren"-Knopf **genau dieser Zeile** —, und den
   nimmt die eintreffende Nachladung aus dem Baum. Der Fokus fiele auf `<body>`, planmässig
   und in jedem erfolgreichen Durchlauf; wer mit der Tastatur arbeitet, stünde nach jedem
   Storno wieder am Seitenanfang. Deshalb setzt die Seite den Fokus nach dem Schliessen
   ausdrücklich auf die `status`-Region (`tabIndex={-1}`), die dauerhaft steht und gerade
   den Erfolgssatz trägt. Bahn 3 führt dafür einen eigenen Fall.
2. **Keine Antwort** (Zeitgrenze, Netz, SK017). Der Dialog **bleibt offen**, der Fehlerkasten
   steht darin, der Knopf heisst „Storno erneut senden" und schickt **dieselbe**
   Gegenbon-Kennung. Der Satz sagt es ausdrücklich: „Der Storno wurde vielleicht schon
   gebucht. Ein zweiter Versuch erzeugt keinen zweiten Gegenbon."

   In `ohneAntwort` läuft nichts, `schliessbar={!laeuft}` macht den Dialog also regulär
   schliessbar — und der Close-Watcher kann ihn ohnehin auch gegen ein Veto schliessen
   (`Dialog.tsx:28-36`: „das Veto ist keine Garantie"). Geschieht das, fällt der Vorgang wie
   bei jedem Schliessen, und der Kasten in der Seite (`abgebrochen`) sagt, was zu tun ist:
   **Liste neu laden und nachsehen.** Nicht „nochmal senden" — die Begründung steht oben
   unter „Ein Modell, das dreimal repariert wurde". `Kategorien.tsx:369-376` führt aus
   demselben Grund einen Kasten ausserhalb des Dialogs.
3. **Überholt** (SK018, SK019). Dialog zu, Fehlerkasten mit dem Serversatz **unverändert**
   (R25) — und **ohne** Knopf: Dieser Weg lädt selbst nach (Nachtrag **B6**).
4. **Geprüfte Ablehnung** (SK001, SK002, SK014, SK030 — **und alles Übrige**). Satz im
   Dialog, kein Nachladen; hier ist die Liste nicht das Problem. Ein Code, den keine der
   Zeilen oben nennt, landet ebenfalls hier, mit dem Ersatzsatz aus `errors.ts`.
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

**Wo die angehängten Seiten leben, entscheidet dieser Entwurf und nicht der Umsetzer.**
`useAsync` führt genau ein `daten` und ersetzt es bei jedem Durchlauf; ein Anhängen kennt es
nicht, und sein Kopfkommentar behält die Frage, was bei einem Wechsel der Abhängigkeiten
sichtbar bleibt, ausdrücklich der ersten Seite mit echter Abhängigkeit vor („nicht
stillschweigend von hier zu erben"). Also:

- `useAsync` lädt den **aktuellen Leseweg** — die erste Seite, oder bei aktiver Suche den
  Treffer. Seine Abhängigkeitsliste ist `[client]`; der Wechsel zwischen Vollliste und Suche
  läuft über `neuLaden()`, nicht über eine Abhängigkeit. Damit bleibt beim Umschalten die
  bisherige Liste unter `aria-busy` stehen, statt in einen Ladezustand zu fallen — dieselbe
  Zusage wie R61/R85.
- Die **angehängten** Seiten stehen in eigenem Zustand daneben und fallen bei jedem
  Durchlauf von `useAsync` weg.
- Das `aria-busy` des Knopfes „Weitere laden" hängt an diesem eigenen Zustand, **nicht** an
  `laedtNach`. `laedtNach` gehört dem ersten Leseweg.

Der Knopf „Weitere laden" hängt die nächste Seite an, er ersetzt sie nicht. **Nach einem
Storno wird der aktuelle Leseweg wiederholt** — bei aktiver Suche dieselbe Suche, sonst die
erste Seite —, und angehängte Seiten fallen weg: Der Zustand eines Bons kann sich auf jeder
Seite geändert haben, und eine halb aktuelle Liste wäre schlimmer als eine kurze.

**Benannte Grenze:** Stand das Original auf einer angehängten Seite, ist seine Zeile danach
nicht mehr sichtbar. Weg 1 verspricht sein Merkmal deshalb nur, wenn die Zeile im aktuellen
Leseweg liegt; der Erfolgssatz mit beiden Nummern steht in jedem Fall in der Statusregion,
und er ist die Auskunft, auf die es ankommt.

Ein Nachladen, das während eines laufenden Ladevorgangs angestossen wird, läuft genau einmal
nach dessen Ankunft nach (R127/R130).

## Fehler und Leerzustände

Jeder Bildschirmsatz dieser Etappe, an einer Stelle — `src/bons/saetze.ts`:

| Anlass | Wortlaut |
| --- | --- |
| Warten | „Bons werden geladen …" |
| Leer, ohne Suche | Titel „Noch keine Bons", Satz „Sobald an der Kasse gebucht wird, erscheinen die Bons hier." |
| Leer, nach Suche | Titel „Kein Treffer", Satz „Zu der Bonnummer ⟨n⟩ gibt es keinen Bon. Bitte die Nummer prüfen." |
| Ladefehler | Titel „Die Bons konnten nicht geladen werden", Knopf „Liste neu laden" |
| Suchfeld | Beschriftung „Bonnummer" (verborgen), Prüfsatz „Bitte eine Bonnummer eingeben." |
| Dialogtitel | „Bon stornieren?" |
| Frage im Dialog | „Ist das Geld zurückgegeben worden?" |
| Knopf „nein" | „Nein, es lag nie Geld dafür im Kasten" |
| Abbrechen | „Zurück" |
| Keine Antwort | Titel „Keine Antwort vom Server", Satz „Der Storno wurde vielleicht schon gebucht. Ein zweiter Versuch erzeugt keinen zweiten Gegenbon.", Knopf „Storno erneut senden" |
| **Abgebrochener Storno** (Dialog erzwungen zu) | Titel „Storno unterbrochen", Satz „Der Storno wurde vielleicht schon gebucht. Bitte die Liste neu laden — die Zeile sagt, ob er angekommen ist.", Knopf „Liste neu laden" |
| **Überholter Storno** (Weg 3) | Titel „Der Storno kam zu spät" — der Serversatz steht darunter; **kein** Knopf, dieser Weg lädt selbst nach (Nachtrag **B6**) |
| **Abgelehnter Storno** (Weg 4) | Titel „Storno abgelehnt" — der Serversatz steht darunter |
| Erfolg | Titel „Bon storniert", Satz „Bon ⟨n⟩ storniert. Der Gegenbon hat die Nummer ⟨m⟩." |
| Merkmal, storniert | „Storniert mit Bon ⟨m⟩ · Geld zurückgegeben" bzw. „ · Fehlbuchung" |
| Merkmal, Gegenbon | „Gegenbon" |
| Listenknöpfe | „Stornieren", „Weitere laden", „Suchen", „Alle zeigen" |

**Der Ja-Knopf steht nicht in dieser Tabelle, und das ist die Regel und nicht die Ausnahme.**
Seine Beschriftung lautet „Ja, ⟨Betrag⟩ zurückgegeben" und trägt damit einen Geldbetrag; ein
Betrag erreicht den Bildschirm ausschliesslich über `<Betrag cent={…} />`, das JSX
zurückgibt und keine Zeichenkette. Er wird deshalb aus zwei Textstücken und dem Baustein
dazwischen zusammengesetzt: `JA_VORNE = 'Ja, '`, `<Betrag>`, `JA_HINTEN = ' zurückgegeben'`.
`src/kasse/saetze.ts:1-4` schreibt diese Ausnahme im Kopf der eigenen Datei aus („Sätze mit
Geldbetrag stehen NICHT hier"); `src/bons/saetze.ts` bekommt denselben Kopf. Im DOM-Test ist
der **zusammengesetzte** Name zu erwarten.

Die Sätze der Datenbank stehen im Vertrag oben und werden **nicht** in `saetze.ts`
wiederholt: Sie kommen vom Server und werden unverändert angezeigt (R25). Ein zweites
Exemplar im Client wäre die Behauptung, man kenne den Wortlaut — und die erste
Umformulierung in einer Migration machte sie zur Lüge. Die beiden neuen **Titel** dagegen
gehören hierher: `Hinweis` verlangt `titel: string` ohne Vorgabewert, und ohne Festlegung
erfände ihn jeder Umsetzer neu.

## Spezifikation v1.1

| Stelle | Änderung | Grund |
| --- | --- | --- |
| Kopf (Zeilen 3–5) | Version auf 1.1, Stand auf das Merge-Datum, neue Zeile „Änderung 1.1: Etappe 6, der Storno …" mit allen hier beschlossenen Punkten | Ohne sie stünde über v1.1-Inhalt weiter „Version 1.0", und die nächste Etappe fände keinen Eintrag darüber, was Etappe 6 entschieden hat |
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

**1. pgTAP.** `supabase/tests/160_rpc_bon_stornieren.sql`, Grundlinie 778. Der Umfang steht
oben unter „Zusicherungen, die pgTAP trägt". Nach jeder Migration `db:push` und `test:db`,
beide grün vor dem Commit — nur gegen dev. Nie zwei pgTAP-Läufe gleichzeitig.

**2. Vitest, reine Logik.** `src/data/bon.ts` mit Attrappen nach dem
Muster aus `src/data/kasse.test.ts`: die Spaltenliste wörtlich, die Fehlerübersetzung je
Code, die Form der Antwort.

**3. DOM-Tests je Baustein.** `Bonliste.dom.test.tsx` (drei Zeilenbilder, beide
Leerzustände samt der Nummer im Treffersatz, `aria-busy` beim Nachladen und bei `gesperrt`,
`data-label="Aktionen"` an der Handlungszelle, die Artikelzelle als **ein** Text),
`Stornodialog.dom.test.tsx` (keine Vorauswahl, beide Knöpfe, der zusammengesetzte Name des
Ja-Knopfes, `schliessbar` während des Laufs, Fokusrückgabe),
`Bons.dom.test.tsx` (die fünf Wege, Suche, Nachladen, und vier Fälle, die erst die
Gegenprüfung hervorgebracht hat: die stabile Kennung über eine Wiederholung **und** über
`abgelehnt` → `laeuft` hinweg; der Fokus landet nach Weg 1 auf der `status`-Region und nicht
auf `<body>`; eine Antwort mit fremder Kennung wird verworfen; das Öffnen einer zweiten
Zeile ist während eines laufenden Versuchs abgefangen).

**Mutationen werden je Aufgabe gemessen und mit roter Zahl berichtet.** Erst einchecken,
dann mutieren (R163); eine Mutation, die aus dem falschen Grund rot wird, belegt nichts
(R160). Je `it`-Block genauso viele Mutationen wie Zusicherungen (R166).

**Eine Zusicherung, die ein Detail herausrechnet, braucht für dieses Detail eine eigene.**
Das gilt hier an zwei Stellen ausdrücklich: beim Vorzeichen der Summe (ein Vergleich über
den Betrag verlöre es) und bei der Gegenbon-Kennung über eine Wiederholung hinweg (ein
Vergleich, der nur „ein Aufruf ging hinaus" prüft, sähe eine neue Kennung nicht).

**4. Nur im Browser belegbar.** Die Handy-Darstellung der sechs Spalten unter 48 rem, der
**siebte** Punkt der Leiste in der schiebbaren Einzeile (zwei allgemeine plus fünf
Verwaltungspunkte), und die Berührungsziele. Gemessen wird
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
- **Bonliste für die Rolle `benutzer`** — eine eigene Anforderung dafür gibt es nicht; F-14
  sagt nur „Stornos sind im Verlauf sichtbar". Etappe 8 entscheidet sie zusammen mit dem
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

Geschrieben in Aufgabe 10, nachdem die neun Code-Aufgaben durch das Review waren. Er hält
fest, wo die Umsetzung über Plan **und** Entwurf hinausging — je Punkt mit Ruling-Nummer (wo
es eine gibt), was hier stand, was gebaut wurde und warum. Die Punkte sind nach der
Unterscheidung sortiert, die der Plan verlangt: **A** sind Fehler dieses Entwurfs, **B**
Abweichungen von einer hier genannten Form, **C** Stellen, die hier gar nicht geregelt sind.
Das Ledger `.superpowers/sdd/2026-09-08-etappe-6-storno/progress.md` trägt die Belege.

**Was hier nicht steht:** die rund sechzig Befunde der neun Reviews, soweit sie Tests,
Mutationstabellen und Berichte betreffen. Sie sind im Ledger als `minor (deferred)` geführt
und gehen an den Zweig-Review; hier stehen nur die Punkte, die **diesen Entwurf** angehen.

### A — Vier Befunde, die schon im Plan nachgezogen sind, hier aber noch nicht

Ohne diesen Abschnitt wandern sie beim nächsten Lesen zurück: Der Plan ist nach dem Merge
Geschichte, dieser Entwurf bleibt liegen.

**A1 — Preflight-Befund 13: die Quelle für den Aufbau der Seite (Zeile 876).**
*Hier stand:* „Der Rest der Seite folgt … `Kategorien.tsx:356-509`: Überschrift mit Suchfeld
daneben, die zwei dauerhaften Live-Regionen …" — drei Dinge unter einer Quelle.
*Richtig ist:* Überschrift, Fehlerkasten und Tabellen-Skelett bleiben bei
`src/pages/verwaltung/Kategorien.tsx:356-509`; die **zwei dauerhaften benannten
Live-Regionen** stehen in `src/pages/Kasse.tsx:899-912`; das **Suchfeld neben der
Überschrift** in `src/kasse/Kacheln.tsx:174-195`.
*Wie geprüft:* Im zitierten Bereich `:356-509` steht **kein** Suchfeld und **keine**
`role="alert"`-Region — nur ein bedingter `role="status"`-Absatz (`:408-412`). Die einzige
Fundstelle `role="alert"` der ganzen Datei steht in einem Kommentar (`:527`), die beiden
`<input>` (`:543`, `:562`) sind Formularfelder im Dialog. Dieser Entwurf zitiert an Zeile 83
und 891 selbst richtig `Kasse.tsx`; der Fehler ist eine Verkürzung, keine
Meinungsverschiedenheit.

**A2 — Preflight-Befund 19: das Vorbild für die beiden gehaltenen Werte (Zeilen 220-225).**
*Hier stand:* „Beide Werte werden gehalten … Das ist das Muster aus
`20260904040000_rpc_stammdaten.sql:55-69`".
*Richtig ist:* `supabase/migrations/20260904060000_rpc_bestand_korrigieren.sql:58-70`. Dort
stehen **beide** Aufrufe (`aktuelle_rolle` `:58`, `aktuelles_profil_id` `:70`).
*Wie geprüft:* In `rpc_stammdaten.sql` kommt `aktuelles_profil_id` kein einziges Mal vor.
`rpc_stammdaten` bleibt zu Recht das Vorbild für den **zweistufigen Guard allein** — nur
nicht für das Paar.

**A3 — Preflight-Befund 22: die Zeilenangabe zur benannten Live-Region (Zeile 891).**
*Hier stand:* „R148 c, Vorbild `src/pages/Kasse.tsx:749-754`".
*Richtig ist:* `src/pages/Kasse.tsx:899-912`.
*Wie geprüft:* Bei `:749-754` steht die Zuweisung von `alertInhalt`, nicht die benannte
Live-Region; die beiden `div` mit `aria-label` stehen bei `:907-912`, der Kommentar dazu ab
`:901`.

**A4 — Ruling R211 (Review der Aufgabe 2): eine Zusage, die zu weit ging, und ein
Zählfehler.** Betrifft „Zusicherungen, die pgTAP trägt".
*Hier stand:* „Ein pgTAP-Lauf hat **eine** Sitzung, und daran scheitern **drei** Dinge" — es
folgen vier —, und darunter „Alle drei gehören in die Handabnahme, mit zwei Browsern gegen
dev".
*Richtig ist:* **vier** Dinge. Und der Schlusssatz zerfällt: In die Handabnahme gehört
**Punkt 1**, der Wettlauf aus Abnahmekriterium C. Die Punkte 2, 3 und 4 sind mit zwei
Browsern **nicht** herstellbar.
*Wie geprüft und warum:* Alle drei verlangen dieselbe Gegenbon-Kennung ein zweites Mal,
**während der erste Aufruf noch läuft**. Zwei Verwalter an zwei Geräten erzeugen zwei
**verschiedene** Kennungen; der Verlierer bekommt SK018 und damit Weg 3, nicht Weg 5.
Herstellbar wäre der Fall nur mit einem Storno, der länger dauert als die Zeitgrenze von
15 s. Sie bleiben deshalb **benannte Grenzen** und stehen als solche im neuen Abschnitt 7.4
der Spezifikation: der vierte Rückgabeweg, der zweite SK014-Ast und SK017 — jedes benannt
statt stillschweigend, alle drei durch Konstruktion richtig.

### B — Abweichungen von einer hier genannten Form

**B1 — Ruling R189: `Seitenmeldung` hat drei Arten, nicht zwei.**
*Hier steht* (unter „Zustand: zwei Dinge mit verschiedener Lebensdauer") ein Typ mit genau
zwei Arten, `ueberholt` und `abgebrochen`, und der Kommentar „Der LADEFEHLER steht NICHT
hier — den führt `useAsync` schon".
*Gebaut wurde* eine dritte Art `nachladefehler` (`src/bons/typen.ts`).
*Grund:* Der Satz über `useAsync` stimmt für den **ersten** Leseweg. „Weitere laden" läuft
ausserhalb von `useAsync` und hat dort keinen Ort — ein gescheitertes Nachladen verschwände
spurlos, und der Verwalter stünde vor einer Liste, die kürzer ist, als sie sein müsste, ohne
einen Satz dazu. Alle drei Arten werden tatsächlich erzeugt, keine ist tot.

**B2 — Die beiden Storno-Knöpfe tragen beide `betonung="haupt"` (Ledger-R219,
Nutzerentscheidung vom 08.09.2026).** *Zur Nummer: Sie hiess im Ledger zuerst R215 und
zog auf R219 um, weil die Plankorrektur 4 zeitgleich R215 bis R218 im Plan vergab. Der Plan
behält seine vier, das Ledger nummeriert ab R219 weiter; wer nach R215 sucht, findet also im
Plan etwas anderes.*
*Hier steht* dreimal „gleichwertig" (Entscheidungstabelle, Bausteintabelle, Abschnitt „Der
Dialog"), ohne zu sagen, wie weit die Gleichwertigkeit reicht.
*Gebaut wurde:* beide Knöpfe mit derselben Betonung, und beide heben sich vom „Zurück" ab.
*Grund:* Der Plan hatte `betonung="haupt"` nur für den Ja-Knopf vorgeschrieben. Gemessen in
`Knopf.tsx:19-22` sind `haupt` (gefüllt, Primärfarbe) und `zweit` (weiss mit Rand) visuell
deutlich verschiedene Knöpfe — eine sanfte Vorauswahl fürs Auge, also genau das, was dieser
Entwurf mit seiner Buchhaltungsbegründung verhindern will. Beide schlicht wäre die andere
falsche Antwort: Dann sähen alle drei Knöpfe gleich aus und die Hierarchie zwischen
Bestätigen und Abbrechen fiele. **Dieser Entwurf braucht damit den Satz, dass
Gleichwertigkeit auch die Farbe meint** — ohne ihn zieht die nächste Person sie wieder
auseinander. UI-Fall 23a hält es fest (er vergleicht die Farbklasse beider Knöpfe
gegeneinander, nicht gegen einen festen Wert).

**B3 — `jahr` schreibt die Funktion nicht mit.** Ohne Ruling; beim Schreiben von 7.4 aus der
Migration aufgefallen.
*Hier steht* in „Was der Gegenbon erbt und was er neu bekommt" die Zeile
„`nummer`, `jahr` | `private.naechste_bonnummer(private.bon_jahr(p_storniert_am))`", was
liest, als schriebe die Funktion beide Spalten.
*Gebaut wurde:* Der Insert übergibt `jahr` **nicht**; der Trigger `bon_jahr_setzen`
(`20260903030000_bon.sql:355-375`) trägt es aus `kassiert_am` ein. Die Funktion berechnet
`v_jahr` nur, um die Nummer zu ziehen und um `jahr` in der Antwort zu nennen.
*Grund:* dieselbe Bauform wie bei `kassieren`; eine zweite Quelle für dieselbe Spalte wäre
eine Stelle, an der beide auseinanderlaufen können. 7.4 der Spezifikation sagt es
ausdrücklich.

**B4 — `tstzrange` und `interval` stehen unqualifiziert.** Ohne Ruling; im Ledger als K2/K3
zu Aufgabe 2 geführt, ausdrücklich **nicht** gefixt, sondern als Beobachtung festgehalten.
*Hier steht* unter „Sicherheitsrahmen": „`set search_path = ''`, jeder Objektname
vollqualifiziert — auch `pg_catalog.now()`".
*Gebaut wurde:* `pg_catalog.now()` ist ausgeschrieben, `tstzrange(...)` und `interval` sind
es nicht.
*Grund:* unschädlich, weil `pg_catalog` bei `search_path = ''` implizit durchsucht wird und
für Nutzer nicht beschreibbar ist. Der Satz „jeder Objektname" ist trotzdem strenger als der
Code, und wer die Abweichung nicht kennt, hält sie beim nächsten Lesen für ein Versehen und
repariert etwas, das keinen Fehler hat.

**B5 — Ruling R216: die `seitenmeldung` fällt bei einer Handlung, nicht bei einer Ankunft.**
(Endabnahme, Bahn 3, Befund W3.)
*Hier stand* in der Übergangstabelle die Zeile „beliebig | ein Leseweg kommt **erfolgreich
an** | `seitenmeldung` fällt", und Regel 2 sagte dasselbe in Prosa.
*Gebaut wurde das Gegenteil,* ausdrücklich und mit Kommentar (`Bons.tsx:180-182`): Die
Ankunft eines Lesewegs lässt die Meldung **stehen**; fallen lässt sie `wechsle`
(`Bons.tsx:194-200`), also das **Anstossen** eines neuen Lesewegs durch „Suchen", „Alle
zeigen" oder das leere Feld. `Bons.dom.test.tsx` sichert beide Hälften zu.
*Grund:* Weg 3 (SK018/SK019) setzt die Meldung **und** lädt selbst nach. An die Ankunft
gebunden löschte dieses Nachladen die Meldung nach einem Anstrich wieder — der Verwalter
sähe die Liste sich verändern und hätte den Satz verloren, der erklärt, warum. Die Meldung
gehört dem Verwalter; sie geht, wenn er weitermacht.
*Nachgezogen:* Zeile 13 der Übergangstabelle und Regel 2 stehen jetzt so da.

**B6 — Der Kasten zu Weg 3 (`ueberholt`) trägt KEINEN Knopf „Liste neu laden".**
(Endabnahme, Bahn 3, Befund W4; ohne eigene Ruling-Nummer.)
*Hier steht* zweimal, dass er einen trägt: in der Liste der fünf Wege („Dialog zu,
Fehlerkasten mit dem Serversatz unverändert (R25) und dem Knopf ‚Liste neu laden'") und in
der Satztabelle.
*Gebaut wurde:* Den Knopf tragen `abgebrochen` und `nachladefehler`, nicht `ueberholt`.
*Grund:* Diese Prosa stammt aus einer Fassung, in der Weg 3 noch nicht selbst nachlud.
`verarbeiteFehler` ruft bei SK018/SK019 `zustand.neuLaden()` (dieselbe Stelle, die B5
begründet); ein Knopf daneben wäre kein unschädliches Mehr, sondern ein zweiter Knopf für
eine Ladung, die schon läuft. Bei `abgebrochen` ist es umgekehrt: Dort ist **nichts**
nachgeladen worden, der Storno kann gebucht sein oder nicht, und ohne Knopf führte zur
einzigen Auskunft nur „Suchen" mit leerem Feld — was niemand errät — oder das Neuladen des
Browsers. `nachladefehler` (B1) steht ebenso ausserhalb von `useAsync` und bekommt ihn aus
demselben Grund. Der Knopf sitzt im Feld `aktionen` von `Hinweis`, nicht in `children`.

### C — Stellen, die dieser Entwurf gar nicht geregelt hat

**C1 — Der Fokus nach Weg 3 (`ueberholt`) fällt auf `<body>` (Ruling R223, Review der
Aufgabe 9).** **Offen; die Reparatur ist eine Entwurfsentscheidung und hat hier ihren
Eigentümer.**
*Hier steht* der Fokusanker **nur für Weg 1**, mit ausgeschriebener Begründung: `Dialog`
gibt den Fokus an den auslösenden Zeilenknopf zurück, die eintreffende Nachladung nimmt
diesen Knopf aus dem Baum, also setzt die Seite den Fokus ausdrücklich auf die
`status`-Region. Weg 3 bekommt in derselben Liste nur „Dialog zu, Fehlerkasten mit dem
Serversatz unverändert (R25)". *(Bis zur Endabnahme stand dort auch „und dem Knopf ‚Liste
neu laden'"; **B6** hat ihn gestrichen, weil dieser Weg selbst nachlädt. Für diesen Punkt
ändert das nichts — es fehlt der Fokusanker, nicht ein Knopf.)*
*Gebaut wurde* genau das — und damit hat Weg 3 dieselbe Kette ohne denselben Anker:
Er schliesst den Dialog **und** lädt nach. Gemessen, kein jsdom-Artefakt; der
R217-Kommentar in `Bons.tsx` beschreibt dieselbe Kette wörtlich für Weg 1.
*Warum nicht in Aufgabe 9 repariert:* Ein Anker an der `alert`-Region träfe `abgebrochen`
und `nachladefehler` mit, wo der Fokus heute richtig sitzt. Die Reparatur muss auf
`art === 'ueberholt'` bedingt sein und in eine **assertive** Region springen — das ist eine
Entscheidung über die Form, keine Umsetzung.
*Was es kostet, solange es offen ist:* eine Tastaturlücke auf Weg 3 bis zur nächsten Etappe.
Stilles Scheitern ist es nicht — die Meldung wird über `role="alert"` angesagt; wer mit der
Tastatur arbeitet, steht danach aber wieder am Seitenanfang.

**C2 — Die Generationswache in `haengeAn`** (Aufgabe 7, Befund W1, in Fix-Runde 1 behoben,
Commit `1898e5a`; ohne eigene Ruling-Nummer, nach Hausform R189 hierher verwiesen).
*Hier steht* die Wache gegen verspätete **Storno**-Antworten, zweifach und ausnahmslos
(Übergangstabelle: „Antwort, während `status !== 'laeuft'` → verworfen" und „Antwort, deren
Kennung nicht die des Vorgangs ist → verworfen"). Zum **Nachladen** steht hier nur, dass
angehängte Seiten bei jedem Durchlauf von `useAsync` wegfallen.
*Gebaut wurde* zusätzlich eine Wache in der Fortsetzung von `haengeAn`: `durchlaeufeRef`
(bei jedem Rendern geschrieben) gegen einen beim Start eingefrorenen Wert, in **beiden**
Zweigen, Erfolg und Fehler.
*Grund:* Dieselbe Nebenläufigkeit trifft das Nachladen, und dort ist sie am Tresen die
**wahrscheinlichere** Reihenfolge — eine Zeile nach Nummer kommt schneller an als fünfzig
Zeilen samt Gegenbon-Nachfrage. Ablauf ohne Wache: „Weitere laden" unterwegs, dann Suchen;
die Suche kommt zuerst an und räumt auf; danach kommt die alte Seite und hängt sich an den
Suchtreffer. Ergebnis: eine Seite der Vollliste unter einem Suchtreffer, „Weitere laden"
unter aktiver Suche, und ein Nachladefehler des alten Lesewegs in der gerade geleerten
Meldung — wörtlich der Zustand, den der Kommentar unter „Nachladen" verbietet („eine halb
aktuelle Liste wäre schlimmer als eine kurze"). Aufgabe 8 und 9 verbreitern das Fenster
zusätzlich, weil beide nach jedem Storno nachladen. UI-Fall 45a hält beide Symptome fest.

**C3 — R25 gilt auf dem Weg `ohneAntwort` nicht** (Review der Aufgabe 9, Befund Klein 2;
ohne eigene Ruling-Nummer, Code aus Aufgabe 6).
*Hier steht* beides nebeneinander, ohne dass der Widerspruch aufgelöst wäre: Die
Satztabelle gibt Weg 2 einen **festen** Satz („Der Storno wurde vielleicht schon gebucht. Ein
zweiter Versuch erzeugt keinen zweiten Gegenbon."), und der Absatz darunter sagt, die Sätze
der Datenbank kämen vom Server und würden unverändert angezeigt (R25).
*Gebaut wurde:* `verarbeiteFehler` füllt `satz: app.message` pflichtgemäss, `Stornodialog`
zeigt auf diesem Weg aber den festen Satz. Bei SK017 wird damit ein brauchbarer Serversatz
verdeckt.
*Grund:* Das ist eine bewusste Entscheidung und kein Feld ohne Leser — der feste Satz sagt
etwas, was der Serversatz nicht sagen kann, nämlich dass ein zweiter Versuch gefahrlos ist.
Die **richtige Formulierung** ist deshalb „R25 gilt auf diesem Weg nicht", und sie gehört in
diesen Entwurf: Wer sie nicht findet, hält das Feld für tot und entfernt es — oder hält den
festen Satz für einen Verstoss gegen R25 und ersetzt ihn.

**C4 — Der eben getippte Ja-Knopf verschwindet beim Eintritt in `ohneAntwort`** (Endabnahme,
Bahn 3, Befund W2 / F8, zweite Hälfte; ohne eigene Ruling-Nummer). **Offen; die Reparatur ist
eine Entwurfsentscheidung und hat hier ihren Eigentümer.**
*Hier steht* zum Dialog, dass er in `ohneAntwort` den Kasten „Keine Antwort vom Server" und
den Knopf „Storno erneut senden" zeigt — über den **Fokus** bei diesem Wechsel steht nichts.
*Gebaut wurde* ein Ternär, der die Bedienelemente austauscht. Die eine Richtung ist behoben:
`ohneAntwort` → `laeuft` hält den eben getippten Wiederholungsknopf montiert, nach Ruling
**R154** und in der Form von `src/kasse/Bezahlen.tsx:204-207` — die Seite sagt dem Dialog mit
`wiederholtImDialog`, dass die Wiederholung von dort kam. Die andere Richtung bleibt:
`laeuft` → `ohneAntwort` hängt den eben getippten **Ja**-Knopf aus, und der Fokus fällt.
*Warum R154 sie nicht deckt:* R154 hält ein Element durch einen **Übergang**. `ohneAntwort`
ist kein Übergang, sondern der Ruhezustand dieses Zweiges; keine Bedingung über `versuch`
kann die Ja/Nein-Reihe darüber hinaus montiert halten. `Bezahlen` hatte diese Hälfte nie,
weil sein „Buchen" **unbedingt** im Baum steht.
*Die zwei Wege, und warum keiner eine Umsetzung ist:*
1. **Ja/Nein dauerhaft montiert lassen.** Dann liesse sich aus `ohneAntwort` heraus mit einer
   **anderen** Antwort auf die Bargeldfrage senden — unter derselben Gegenbon-Kennung, denn
   `beiBestaetigen` ist nur gegen `laeuft` bewacht. Genau das verhindert der feste Wert im
   Versuch. Falsch.
2. **Ein Fokusanker beim Eintritt in `ohneAntwort`** (die Form von `buchenRef` in
   `Bezahlen.tsx:112-122` oder von R217 in `Bons.tsx`). Sachlich richtig, aber
   `Stornodialog` kehrt bei `vorgang === null` als **erster Anweisung** des Rumpfes zurück
   (`Stornodialog.tsx:58`); ein Effekt verlangt, die Komponente umzubauen.
*Was es kostet, solange es offen ist:* Der Dialog bleibt offen, die Fokusfalle greift, und
der Kasten wird seit dem F1-Fix über `role="alert"` angesagt — der Verwalter am Screenreader
erfährt also, was los ist. Sein Tastaturfokus beginnt danach wieder am Dialoganfang.
**Milder als C1** und derselben Klasse; deshalb hier und nicht in einer Fix-Runde.

### D — Funde der Handabnahme (09.09.2026)

Gemessen im echten Browser gegen dev, nachdem die Abnahmekriterien A, B und C erfüllt waren.
Die Belege stehen im Ledger als Rulings **R225 bis R229**. Anders als A, B und C betreffen
diese vier Punkte nicht den Storno selbst — sie sind bei seiner Abnahme aufgefallen.

**D1 — Die offene PostgREST-Frage ist beantwortet: die Rückrichtung löst auf (R225).**
*Hier stand* unter „Zwei Abfragen je Seite, nicht eine": „Welche Richtung er wählt, ist nicht
nachgelesen."
*Gemessen ist:* `gegenbon:bon!storniert_bon_id(id,nummer)` kommt als **Array** und trägt den
**Gegenbon**; für den Gegenbon selbst ist das Array leer. **Etappe 7 kann den Zweischritt zu
einer Abfrage zusammenziehen.**
*Die Falle, die fast zum Gegenteil geführt hätte:* Der Hinweis muss der **Spaltenname**
`storniert_bon_id` sein. Mit dem **Bedingungsnamen** `bon_storniert_bon_id_fkey` — so stand
die Abfrage bis zum 09.09.2026 im Plan — antwortet PostgREST **PGRST200**, und das ist
wortgleich mit „diese Beziehung gibt es nicht". Bei gewöhnlichen Fremdschlüsseln nimmt es
den Bedingungsnamen sehr wohl an; die Sonderbehandlung gilt dem Selbstbezug.
*Wie ohne eine einzige gelesene Zeile messbar:* `anon` hat kein `select` auf `bon`, deshalb
trennen drei Fehlercodes die Fälle — **PGRST200** (keine Beziehung), **42501** (aufgelöst,
erst die Rechte greifen), **PGRST118** bei `&order=bon(nummer)` (aufgelöst, aber to-many,
also Array). Drei Positiv- und zwei Negativkontrollen gefahren.
*Fassungsabhängig:* PostgREST **v14.5**, Postgres 17.6.1.166. Die Fassung gehört zur
Aussage, weil dieser Entwurf den Zweischritt gerade damit begründet, er sei „über jede
PostgREST-Fassung stabil". Nach einem Supabase-Upgrade neu messen.

**D2 — Der Stornodialog ist im ENTWICKLUNGSSERVER unbedienbar (R226). Kein Produktdefekt.**
*Gemessen:* Ein Klick auf „Stornieren" öffnet den Dialog, und **1 ms später** ist er wieder
zu; `vorgang` steht auf `null`, die Komponente ist aus dem Baum.
*Der Mechanismus:* React ruft in der Entwicklung `Effekt → Aufräumen → Effekt`
(StrictMode). Die Aufräumfunktion in `src/components/Dialog.tsx` meldet ihren
`close`-Hörer ab **und** ruft `element.close()`. `close()` feuert sein Ereignis aber
**asynchron** (die Spezifikation sagt „queues an element task") — bis es feuert, hat der
zweite Effektlauf den Hörer **wieder angemeldet**, und der fängt das Ereignis des ersten.
Der Kopfkommentar von `Dialog.tsx` hat den Doppellauf vorhergesehen, aber nicht diese
Asynchronität.
*Warum `Bezahlen` es nicht trifft:* Der ist **dauerhaft montiert** und schaltet nur `offen`
um; StrictMode verdoppelt Effekte nur beim **erstmaligen Montieren**. `Stornodialog`
montiert sich bei jedem Storno neu — dieselbe Bauform, die **C4** beschreibt.
*Im Produktionsbau tritt es nicht auf* (gemessen: derselbe Klick lässt den Dialog offen).
**Folge für das Verfahren:** Eine Handabnahme läuft gegen `vite preview`, nicht gegen
`npm run dev`.
*Was es kostet, solange es offen ist:* Wer den Storno in der Entwicklung anfasst, kann
seinen eigenen Dialog nicht bedienen. Die Reparatur ist eine Entscheidung an einer
**fremden Datei aus Etappe 5**, die alle vier Masken trägt — deshalb hier und nicht in einer
Fix-Runde.

**D3 — Der modale `<dialog>` steht auch bei 680 px auf `left 0, top 0`.**
Aufgabe 11 hatte das bei 390 px gemessen und als Schmalbild-Fund geführt. Jetzt gemessen:
590 × 358 bei `x=0, y=0` in einem 680 × 800 grossen Fenster, `:modal` = true. **Es ist keine
Schmalbild-Sache**, sondern gilt für `src/components/Dialog.tsx` allgemein und damit für
alle vier Masken. Derselbe Eigentümer wie D2.

**D4 — Die Anmeldemaske hat keinen Sichtbar-Schalter fürs Passwort.**
Vom Nutzer gemeldet, nachdem eine Anmeldung fehlschlug und er nicht prüfen konnte, was er
getippt hatte. `src/pages/Login.tsx` aus Etappe 2. Kein Defekt und nicht Etappe 6 — aber
die Ursache eines echten Fehlversuchs am Gerät, und am Tresen tippt jemand auf einem Tablet.
Gehört hierher, weil es sonst niemandem gehört.

**Zwei bekannte Lücken sind erstmals im echten Browser gemessen — beide wie beschrieben.**
**C1** (Weg 3, `ueberholt`): Nach SK018 schliesst der Dialog, der Fokus steht auf `<body>`.
**C4** (Eintritt in `ohneAntwort`): Nach der Zeitgrenze steht der Fokus auf `<body>`.
Keine neue Lücke, kein Defekt — beide bleiben Entscheidungen mit Eigentümer, und die Ansage
über `role="alert"` greift in beiden Fällen.

**Und eine Zahl, die WENIGER belegt, als sie aussieht (R229).** Die Zeitgrenze **wirkt** mit
gemessenen **15 005 ms**. Das belegt die **Aufrufstelle**, nicht die **Verdrahtung** an
`ZEITGRENZE_MS`: Ein hartkodiertes `AbortSignal.timeout(15_000)` neben derselben Konstante
sähe identisch aus. Der geparkte Befund aus Aufgabe 8 bleibt geparkt, die Empfehlung
(Fake-Timers) bleibt stehen.

### Was offen bleibt

1. **Der Fokus auf Weg 3** (C1) — eine Entscheidung, kein Defekt. Ohne Eigentümer verfiele
   sie in der Handabnahme, deshalb steht sie hier. **Punkt 5 ist ihre Schwester.**
2. **Drei Zweige des Datenbankvertrags bleiben unbelegt** (A4): der vierte Rückgabeweg, der
   zweite SK014-Ast und SK017. Sie stehen als benannte Grenzen in Abschnitt 7.4 der
   Spezifikation. Für die Handabnahme empfohlen und **nicht** dasselbe: die Verkettung
   Zeitgrenze → „Storno erneut senden" → SK018.
3. **Ein blindes Wertepaar in der Datenschicht** (Ledger, Aufgabe 3, `parked`):
   `bargeld_zurueck` und `bereits_gebucht` stehen in der Prüf-Fixture beide auf `true`; ein
   Vertauschen genau dieser beiden Felder in `src/data/bon.ts` bliebe unbemerkt. Mit drei
   booleschen Feldern und zwei Werten kollidiert nach dem Schubfachprinzip zwangsläufig ein
   Paar; die vollständige Abhilfe wäre ein zweiter Aufruf mit umgekehrter Belegung. Bewusst
   nicht in einer eigenen Fix-Runde behoben — der Produktivcode ist mehrfach geprüft, die
   Lücke ist strukturell denkbar und nicht eingetreten. Liegt dem Endabnahme-Review vor.
4. **Der Stand im Kopf der Spezifikation** trägt einen Platzhalter statt eines Datums: Die
   Etappe ist beim Schreiben dieser Zeilen nicht gemergt, und v1.1 gilt ab dem Merge. Wer
   `etappe-6-storno` auf `main` bringt, trägt das Datum ein.
5. **Der Fokus beim Eintritt in `ohneAntwort`** (C4) — dieselbe Klasse wie Punkt 1 und
   milder, aus demselben Grund hier: Beide Auswege sind Entscheidungen über die Form des
   Dialogs, keine Umsetzungen. *(Angehängt statt eingeschoben, damit die Nummern 2 bis 4
   stabil bleiben — die Endabnahme-Berichte zeigen auf sie.)*
6. **Der Stornodialog im Entwicklungsserver** (D2) — **erledigt am 09.09.2026** in der
   Nachlese: `beiSchliessen` in `src/components/Dialog.tsx` verwirft ein `close`, das den
   Dialog offen antrifft. Belege in
   `2026-09-09-etappe-6-nachlese-bericht.md`.
7. **Die Position des modalen Dialogs** (D3) — **erledigt am 09.09.2026** in der Nachlese:
   `m-auto` an `src/components/Dialog.tsx`. Dass es nie Chrome-eigen war, ist seither
   gemessen — ohne die Klasse steht der Dialog auch in Firefox 153 und WebKit 26.5 auf
   `0,0`. Belege in `2026-09-09-etappe-6-nachlese-bericht.md`.
8. **Der Sichtbar-Schalter in der Anmeldemaske** (D4) — **erledigt am 09.09.2026** in der
   Nachlese, `src/pages/Login.tsx`. Mit einer bewussten Abweichung vom Startprompt: Der
   Schalter trägt **kein** `aria-pressed`, weil sein zugänglicher Name wechselt und beides
   zusammen den Zustand falsch ansagt. Begründung in
   `2026-09-09-etappe-6-nachlese-bericht.md`, Abschnitt 4.

*(Die Punkte 6 bis 8 sind am 09.09.2026 angehängt, wieder ohne Einschub — die
Endabnahme-Berichte und die Rulings zeigen auf 1 bis 5. Noch am selben Tag hat die
Nachlese sie abgeräumt; sie bleiben mit ihrem Ergebnis stehen, statt gestrichen zu
werden, damit die Nummern halten.)*
