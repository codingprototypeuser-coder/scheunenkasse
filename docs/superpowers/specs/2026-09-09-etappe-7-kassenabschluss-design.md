# Etappe 7 — Der Kassenabschluss

Stand: 09.09.2026. Besprochen und freigegeben am 09.09.2026.

## Zweck

Mit dieser Etappe lässt sich ein Abend **zu Ende bringen**: das Geld zählen,
den Sollbestand dagegenhalten, die Differenz benennen und den Übergabebetrag
an den Tresor festschreiben. Bis heute kann die Kasse verkaufen und stornieren,
aber nicht schliessen — und die Berichtseinheit für einen Abend ist laut
Abschnitt 4.7 der Spezifikation gerade nicht der Kalendertag, sondern genau
dieser Abschluss.

Dazu gehören untrennbar die **Kasseröffnung** (F-55), ohne die der erste
Sollbestand erfunden wäre, und die **Bargeldvorgänge** (F-17), ohne die jedes
Trinkgeld und jede Wechselgeldholung am Ende des Abends wie eine unerklärte
Differenz aussähe.

## Umfang

**Drin:** F-17 (Bargeldvorgänge), F-50 (Sollbestand), F-51 (Zählprotokoll,
Ist, Differenz, Übergabe), F-52 **im selben Zug** (optionale Gegenzeichnung
beim Abschliessen), F-54 (Verlauf), F-55 (Kasseröffnung).

**Nicht drin, mit Begründung:**

- **Die nachträgliche Gegenzeichnung** (zweite Hälfte von F-52). Sie ist der
  einzige erlaubte Eingriff an einem abgeschlossenen Abschluss und braucht
  einen eigenen Vertrag mit eigenem Guard. Der Unveränderlichkeitstrigger lässt
  sie schon durch (siehe unten) — gebaut wird sie später.
- **Die Admin-Korrektur** (F-53, Tabelle `kassenabschluss_korrektur`). Eigener
  Datenbankvertrag, eigene Ansicht, eigene Rollenschranke.
- **F-56** (ein nicht übertragener Bon blockiert den Abschluss). Wirkungslos,
  solange es keinen Offlinepuffer gibt, der etwas zurückhalten könnte. Kommt
  mit dem Puffer als **eine Wache** dazu, nicht als Umbau.
- **F-68** (Anteil gegengezeichneter Abschlüsse) gehört zu den Auswertungen.

## Was Etappe 3 schon gebaut hat

Diese Etappe legt **keine Tabelle** an. Das Schema steht seit dem 03.09.2026
und trägt bereits mehr Zusicherungen, als der Entwurf gebraucht hätte:

| Vorhanden | Was es leistet |
| --- | --- |
| `kassenabschluss_zeitraeume_ueberlappen_nicht` | `exclude using gist` über `tstzrange(zeitraum_von, zeitraum_bis, '[)')`. **Kein Bon zählt in zwei Abschlüsse.** Halboffen, damit zwei aufeinanderfolgende Abende an ihrer gemeinsamen Grenze nicht kollidieren |
| `kassenabschluss_uebergabe_arithmetik` | `uebergabe_cent = ist_cent - wechselgeld_rest_cent`. Die Übergabe darf negativ sein — dann sagt die Zahl, wie viel am Wechselgeld fehlt |
| `kassenabschluss_gegenzeichnung_vollstaendig` | Gegenzeichner und Zeitpunkt gemeinsam gesetzt oder gemeinsam leer |
| `kassenabschluss_gegenzeichner_ist_zweiter` | Vier-Augen-Prinzip als Bedingung, nicht als ausgegraute Auswahl |
| `kassenabschluss_ist_stimmt` und `kassenabschluss_zaehlung_ist_stimmt` | Zwei **aufgeschobene** Constraint-Trigger halten `ist_cent` und die Summe des Zählprotokolls von beiden Seiten zusammen |
| `kassenabschluss_zaehlung_stueckelung_gibt_es` | Die fünfzehn Euro-Stückelungen ausgeschrieben. Eine blosse Bedingung `> 0` liesse 250 durch — jemand hätte „2,50" als Stückelung verstanden |
| `kassenabschluss_zaehlung_eindeutig` | Jede Stückelung höchstens einmal je Abschluss |
| `bargeld_bewegung_entnahme_begruendet` | Eine Entnahme wird erklärt (mindestens drei Zeichen). Sie ist der einzige Vorgang, bei dem Geld den Kasten verlässt, ohne dass Ware dagegensteht |
| Unveränderlichkeitstrigger (SK090) | Weist `update`, `delete`, `truncate` ab — **auch gegenüber dem Eigentümer**. Die Gegenzeichnung ist als benannte Ausnahme ausgenommen und vergleicht den ganzen Rest der Zeile per `to_jsonb`-Differenz |

**Dass die beiden Trigger aufgeschoben sind, ist der Angelpunkt der Umsetzung:**
Kopfsatz und Zählzeilen müssen sich am Transaktionsende decken, dürfen aber
währenddessen auseinanderstehen. Ohne diese Aufschiebung müsste die Funktion
den Kopf mit einem geratenen `ist_cent` schreiben und ihn danach ändern — was
SK090 zu Recht abwiese.

`kasseneroeffnung` lässt **mehrere Zeilen** zu und trägt im Tabellenkommentar
den ausdrücklichen Hinweis, dass offener Punkt 5 damit nicht entschieden ist.
Diese Etappe entscheidet ihn (siehe unten).

## Die Periode

`zeitraum_von` ist **der spätere von zwei Zeitpunkten**: dem `zeitraum_bis` des
letzten Abschlusses und dem `eroeffnet_am` der letzten Kasseröffnung. Aus
derselben Quelle stammt `wechselgeld_start_cent` — vom Abschluss sein
`wechselgeld_rest_cent`, von der Eröffnung ihr `wechselgeld_cent`.

Diese Formel ist mit **beiden** Antworten auf offenen Punkt 5 richtig. Das ist
kein Zufall, sondern stand schon in der Spezifikation.

`zeitraum_bis` ist die **Serverzeit des Abschlusses** und nicht wählbar. Ein
wählbares Ende wäre ein Werkzeug, um Umsatz aus einem Abend herauszuhalten.

**Zugehörig ist ein Bon über `kassiert_am`, nicht über `empfangen_am`.** Das
ist die Verkaufszeit am Gerät. F-19 hängt daran: Ein Bon, der später eintrifft
und dessen Verkaufszeit in einen abgeschlossenen Zeitraum fällt, wird
angenommen, als `nachtraeglich` gekennzeichnet und lässt den Abschluss
unberührt. Über `empfangen_am` gäbe es diesen Fall gar nicht, und F-19 wäre
unbaubar.

Gibt es weder Abschluss noch Eröffnung, lehnt die Funktion mit **SK080** ab.

## Der Sollbestand

```
soll = wechselgeld_start
     + Σ bon.summe_cent          über alle Bons der Periode (Gegenbons negativ)
     − Σ gegenbon.summe_cent     für Gegenbons, die einen Bon AUSSERHALB der
                                  Periode stornieren und bargeld_zurueck = false
     + Σ einlage + Σ trinkgeld
     − Σ entnahme
```

Die zweite Zeile ist die einzige, die `bargeld_zurueck` überhaupt braucht.
Vier Fälle, jeweils Originalbon 10 €, Wechselgeld W:

| Fall | Geld bewegt sich heute | Σ Bons | Korrektur | Soll | Ist | Differenz |
| --- | --- | --- | --- | --- | --- | --- |
| Rückgabe, Original **in** der Periode | +10, dann −10 | 0 | — | W | W | **0** |
| Fehlbuchung, Original **in** der Periode | nichts | 0 | — | W | W | **0** |
| Rückgabe, Original in **früherer** Periode | −10 | −10 | — | W−10 | W−10 | **0** |
| Fehlbuchung, Original in **früherer** Periode | nichts | −10 | **+10** | W | W | **0** |

**Nur die letzte Zeile braucht die Korrektur.** Ohne sie zeigte der Abend einen
Überschuss von 10 €, den niemand erklären kann — genau der Scheinüberschuss,
vor dem F-14 warnt. In den ersten drei Fällen trägt die Bonsumme die Aussage
bereits; eine zusätzliche Subtraktion wäre eine Doppelzählung.

**Der Fehlbetrag aus der früheren Periode bleibt dort stehen.** Ein Abschluss
ist die Aufzeichnung dessen, was beim Zählen bekannt war, und wird nicht
rückwirkend geglättet — dieselbe Haltung wie F-19 und F-53.

### Warum der Soll erst beim Buchen entsteht

Der Zählende sieht den Sollbestand **vor dem Zählen nicht**. Wer ihn kennt,
zählt auf ihn hin, und die ganze Differenzrechnung wäre wertlos. Deshalb
liefert die lesende Funktion Zeitraum und Anzahlen, aber keine Summe; gerechnet
wird beim Schreiben, angezeigt danach.

Der Client rechnet den Soll nie selbst. Das folgt aus N-13 (kein
vertrauenswürdiger Code ausserhalb der Datenbank) und aus N-07
(Zeiträume rechnet Postgres).

## Datenbankvertrag

**Nachtrag vom 09.09.2026, beim Bauen entstanden.** Aus vier Funktionen sind
**sechs** geworden, und beide Zusaetze haben dieselbe Ursache: Die Zeilenpolicy
`nutzer_profil_eigenes_lesen` zeigt jedem Angemeldeten ausschliesslich das
eigene Profil.

- `gegenzeichner_auswahl()` — ohne sie hat die im Abschnitt „Oberflaeche"
  vorgesehene „Auswahl aktiver Nutzer ausser einem selbst" gar keine
  Datenquelle. F-52 „im selben Zug" waere sonst nicht baubar gewesen.
- `bargeld_periode()` — die Bargeldliste sollte `nutzer_profil(anzeigename)`
  einbetten. Das ergaebe fuer jede fremde Zeile **still `null`**: Eine fehlende
  Einbettung ist in PostgREST kein Fehler, sondern eine Leerstelle. Am Tresen
  staende bei jeder Einlage einer Kollegin kein Name.

Die Policy weiter zu fassen waere der falsche Ausweg — das Spaltenrecht auf
`nutzer_profil` umfasst auch `rolle` und `auth_user_id`. Die Verwaltersicht auf
fremde Profile ist fuer E13 vorgemerkt und gehoert dorthin.

Dazu ein dritter Nachtrag ohne diese Ursache: **SK089** fuer die zwei
Formfehler, die der Entwurf nicht bedacht hatte (fehlende Art des
Bargeldvorgangs, zu langer Kommentar). Ohne eigenen Code kaemen beide als
englischer Postgres-Text am Tresen an.

Und ein vierter an der Umsetzung statt am Vertrag: Die Sollformel bekommt mit
`private.abschluss_soll(von, bis, wechselgeld_start)` eine eigene Funktion. Im
Rumpf von `kassenabschluss_buchen` waere sie nur ueber einen echten Abschluss
pruefbar — und ein Abschluss setzt den Periodenbeginn auf `now()`, sodass in
derselben Transaktion kein zweiter mehr moeglich ist. Die vier Faelle der
Fallabelle waeren so nur in vier getrennten Transaktionen messbar gewesen.

**Nachtrag der Durchsicht vom 09.09.2026, der schwerste Befund.** Der Entwurf
begruendete die Sperre in `kassenabschluss_buchen` damit, der
Ausschluss-Constraint finge zwei gleichzeitige Abschluesse „zwar ab, aber mit
einem englischen Postgres-Text". Das war falsch herum: `zeitraum_bis` steht auf
der Transaktionsstartzeit und damit fest, BEVOR die Sperre genommen wird. Wer
die Sperre verliert, liest die Periode neu, bekommt das Ende des fremden
Abschlusses als Beginn und schreibt einen Zeitraum, der an den ersten
**anstoesst** — und anstossende halboffene Zeitraeume ueberlappen sich nicht.
Die Sperre verwandelte einen gefangenen Fehler in einen ungefangenen.

Der Alltagsfall braucht nicht einmal einen Wettlauf: Ein Geraet mit offener
Maske schliesst drei Minuten nach einem fremden Abschluss ab und bucht die volle
gezaehlte Summe auf einen leeren Zeitraum — dieselbe Tresoruebergabe ein zweites
Mal.

Behoben mit der Hausform aus F-45: `kassenabschluss_buchen` nimmt den Zeitraum,
den der Zaehlende gesehen hat, als **Behauptung** entgegen und lehnt im Zweifel
ab (SK051). Die Pruefung steht nach der Sperre, sonst waere sie selbst ein
Wettlauf. Dazu: `bargeld_buchen` und `kasseneroeffnung_buchen` nehmen dieselbe
Sperre, alle Betraege bekommen eine Obergrenze in der Datenbank, und das
Zaehlprotokoll eine Laengengrenze.

**Fuenfter Nachtrag vom 09.09.2026 — der Satz eine Zeile hoeher war zur Haelfte
falsch.** „`bargeld_buchen` und `kasseneroeffnung_buchen` nehmen dieselbe
Sperre" behob den Befund nicht. Eine Sperre ordnet die SCHREIBER, aber nicht
ihre ZEITSTEMPEL: `now()` ist die Transaktionsstartzeit und steht fest, bevor
die Funktion ihre erste Zeile ausfuehrt — also lange bevor sie die Sperre
ueberhaupt versucht. Wer wartet, stempelt danach mit einer Zeit von vorher.

Der Verlustfall bleibt damit offen: Eine Entnahme, die 40 Millisekunden vor
einem Abschluss beginnt und die Sperre nach ihm bekommt, traegt einen Zeitpunkt
INNERHALB des soeben abgeschlossenen Zeitraums, war beim Rechnen des Solls aber
noch unsichtbar. Im naechsten Abschluss kommt sie ebenfalls nicht vor, denn
dessen Periode beginnt spaeter. Geld in keiner Periode — und beide Abschluesse
sind einzeln plausibel.

Behoben in `20260910080000_abschluss_sperrzeit.sql`: Alle drei Funktionen
nehmen ihren Zeitpunkt mit `clock_timestamp()` ERST HINTER DER SPERRE, der
Abschluss auch sein `zeitraum_bis`. Damit gilt eine Zusicherung, die sich
aussprechen laesst: Jeder Zeitpunkt entsteht unter der Sperre, also liegt er
entweder vor `zeitraum_bis` — dann ist die Zeile committet und fuer den Soll
sichtbar — oder danach, dann faellt sie in die naechste Periode. Einen dritten
Fall gibt es nicht.

Nachgemessen: ueber ein `pg_sleep(0.25)` bleibt `now()` stehen, waehrend
`clock_timestamp()` um die Viertelsekunde weiterlaeuft. Der **Bon** ist die
benannte Ausnahme und braucht keine: Sein `kassiert_am` ist Geraetezeit, und
`kassieren` kennzeichnet ihn als `nachtraeglich`, statt ihn zu verlieren (F-19).

Sechs Funktionen. Alle `security definer` mit `set search_path = ''` und
vollqualifizierten Objektnamen, alle einzeln
`revoke all ... from public, anon` und dann gezielt
`grant execute ... to authenticated`.

### Der Guard — die erste Frage, nicht die letzte

Alle vier lesen das Profil über `auth.uid()` aus `public.nutzer_profil` und
verlangen `aktiv = true`. Die Rolle kommt **aus dem Profil, nicht aus dem
Token**: Eine Deaktivierung wirkt sonst erst nach Ablauf des Tokens, bei einer
Bargeldkasse bis zu eine Stunde später.

**Eine Rollenschranke gibt es bei keiner der vier.** Die Rollentabelle in
Abschnitt 3 der Spezifikation sagt für Bargeldvorgänge und Kassenabschluss
ausdrücklich „Benutzer: ja" — wer den Abend über kassiert hat, zählt am Ende
auch das Geld. Alles andere liesse den Abschluss regelmässig an der
Verfügbarkeit einer Person scheitern.

### `kasseneroeffnung_buchen(p_id, p_wechselgeld_cent)`

`p_id` kommt vom Client und trägt die Idempotenz (N-04); ein zweiter Aufruf
schreibt keine zweite Zeile, sondern meldet `bereits_gebucht = true`.

`eroeffnet_am` setzt der **Server**. Ein Client-Zeitstempel wäre ein Hebel auf
den Periodenbeginn.

**Mehrfache Eröffnungen sind zugelassen** (Entscheidung zu offenem Punkt 5).
Die Funktion warnt aber: Existiert bereits eine Eröffnung, auf die kein
Abschluss folgte, trägt die Antwort `warnung = 'zweite_eroeffnung'`, und die
Maske fragt einmal nach. Sperren wäre falsch, weil der Betrieb beide Formen
kennt; stillschweigend durchlassen auch, weil ein Versehen sonst unbemerkt den
Periodenbeginn verschiebt.

### `bargeld_buchen(p_id, p_typ, p_betrag_cent, p_kommentar)`

Dünn, weil die Tabelle die Arbeit macht: Betrag positiv, Richtung im Typ
(`einlage`, `entnahme`, `trinkgeld`), Entnahme mit Pflichtbegründung. Guard,
eine Zeile, idempotent über `p_id`.

### `kassenabschluss_periode()`

Nur lesend. Liefert `zeitraum_von`, `wechselgeld_start_cent`, die **Anzahl**
Bons und Bargeldvorgänge der Periode und ob eine Eröffnung ohne folgenden
Abschluss existiert. **Ausdrücklich nicht den Soll.**

Die Anzahlen sind ein schwacher Hinweis auf die Grössenordnung und bewusst
zugelassen: Ohne sie wüsste der Zählende nicht, ob er überhaupt etwas zu
zählen hat, und die Maske hätte keinen Kopf.

### `kassenabschluss_buchen(p_id, p_zaehlung, p_wechselgeld_rest_cent, p_gegenzeichner_id)`

`p_zaehlung` ist ein `jsonb`-Feld von Paaren `{stueckelung_cent, anzahl}`.

Ablauf: Guard, Periode bestimmen, Sperre setzen, Soll nach der Formel oben
rechnen, `ist_cent` aus dem Protokoll bilden, Kopf und Zählzeilen in **einer**
Transaktion schreiben, Soll, Ist, Differenz und Übergabebetrag zurückgeben.
Idempotent über `p_id`.

Die Sperre ist nötig, weil zwei Geräte gleichzeitig abschliessen könnten. Der
Ausschluss-Constraint finge das zwar ab, aber mit einem englischen
Postgres-Text; die Sperre lässt daraus einen deutschen Satz werden.

## Fehlercodes

Ein freies Jahrzehnt: **SK080 bis SK088**. SK086 bis SK088 tragen die drei
Formfehler, die alle vier Funktionen gemeinsam haben — fehlende Kennung,
unzulässiger Betrag, unbegründete Entnahme. Jeder Code trägt einen deutschen,
am Tresen verständlichen Satz, den der Client unverändert anzeigt; verzweigt
wird über den Code, nie über den Text.

| Code | Satz |
| --- | --- |
| SK080 | „Die Kasse wurde nie eröffnet. Bitte zuerst das gezählte Wechselgeld buchen." |
| SK081 | „Das Zählprotokoll ist leer. Bitte mindestens eine Stückelung eintragen." |
| SK082 | „2,50 € ist keine Euro-Stückelung." — der abgelehnte Wert steht im Satz |
| SK083 | „Dieselbe Stückelung steht zweimal im Protokoll." |
| SK084 | „Die gegenzeichnende Person muss eine andere sein als die zählende." |
| SK085 | „Die gegenzeichnende Person gibt es nicht oder sie ist gesperrt." |
| SK086 | „Der Vorgang hat keine Kennung. Bitte den Vorgang wiederholen." |
| SK087 | „Der Betrag muss grösser als null sein." bzw. „Das Wechselgeld kann nicht negativ sein." |
| SK088 | „Eine Entnahme wird erklärt. Bitte mindestens drei Zeichen angeben." |

SK082 und SK083 doppeln absichtlich Tabellenbedingungen. Ein Constraint-Verstoss
käme als englischer Postgres-Text an; die Funktion prüft vorher und formuliert.

**Ausdrücklich kein Fehler:** eine Periode ohne einen einzigen Bon. Ein Abend,
an dem nichts verkauft wurde, wird trotzdem gezählt und übergeben — eine Sperre
dort hiesse, das Wechselgeld nie wieder herausrechnen zu können.

## Oberfläche

### Eine Route, ein Navigationspunkt

**`/abschluss`** auf oberster Ebene, sichtbar für alle Rollen. **Nicht** unter
`/verwaltung` — dieser Zweig hängt an `RequireRolle mindestens="verwalter"`,
und Benutzer sollen abschliessen dürfen.

Die Bargeldvorgänge bekommen **keine eigene Route**, sondern einen Abschnitt
auf derselben Seite. Drei Gründe: Es ist alles Geld, das nicht aus Verkäufen
kommt, also fachlich eine Seite. Die Navigation trägt schon sieben Punkte und
läuft am Telefon seitlich aus dem Bild (Befund T2 der Nachlese zu Etappe 6) —
zwei weitere machten es schlimmer. Und wer mittags ein Trinkgeld bucht, sieht
dabei den Zeitraum, in den es fällt.

**Die Gefahr daran, benannt statt übersehen:** Wer die Seite für ein Trinkgeld
öffnet, darf nicht versehentlich den Abend beenden. Das Zählformular ist
deshalb eingeklappt und erscheint erst nach „Kasse abschliessen"; das Buchen
selbst ist ein Dialog mit den Zahlen im Klartext. Zwei bewusste Schritte, bevor
etwas Unveränderliches entsteht.

### Aufbau

**Kopf:** Zeitraum seit …, Wechselgeld zu Beginn, Anzahl Bons und
Bargeldvorgänge. Kein Soll.

**Bargeld in dieser Periode:** Liste mit Typ, Betrag, Uhrzeit, Person,
Kommentar; Leerzustand mit Satz. Knopf „Bargeldvorgang buchen" öffnet einen
Dialog mit Typ, Betrag und Kommentar; bei Entnahme ist der Kommentar Pflicht,
wie die Tabelle es ohnehin erzwingt.

**Zählen:** Fünfzehn Zeilen, eine je Stückelung, absteigend von 500 € bis
1 Cent. Zahlenfelder mit `inputMode="numeric"`, Zielgrösse 52 px wie überall am
Tresen. Rechts läuft die Zwischensumme je Zeile mit, unten die **Ist-Summe** —
die darf sichtbar sein, sie ist das Gezählte und nicht das Erwartete. Dazu ein
Feld „Wechselgeld, das im Kasten bleibt".

**Nach dem Buchen:** Soll, Ist, Differenz und Übergabebetrag nebeneinander,
die Differenz farblich abgesetzt. Optionale Gegenzeichnung im selben Zug über
eine Auswahl aktiver Nutzer ausser einem selbst.

**Verlauf (F-54):** Die letzten Abschlüsse mit Zeitraum, Soll, Ist, Differenz,
Übergabe und ob gegengezeichnet.

### Schichtung

`pages/` → `abschluss/` + `components/` + `data/` → `lib/`, nie nach oben.

- `src/abschluss/` — die reine Rechnung ohne React und ohne Datenbank:
  Zählprotokoll zu Ist, die Stückelungsliste, die Typen. Dieselbe Bauform wie
  `src/kasse/bonReducer.ts`.
- `src/data/kassenabschluss.ts` und `src/data/bargeld.ts` — die einzigen
  Stellen mit `supabase.`; sie beziehen ihre Typen aus
  `src/abschluss/typen.ts` **per `import type`**, wie die Hausregel es für
  `kasse/` und `bons/` bereits vorschreibt.
- `src/pages/Abschluss.tsx`.

Alle Beträge Cent als Ganzzahl, Anzeige ausschliesslich über
`<Betrag cent={} />`. Kein `toFixed`, kein `/ 100`, kein `€` ausserhalb von
`src/lib/money.ts`.

## Fehler und Leerzustände

Nie stilles Scheitern. Jede Liste hat einen Leerzustand mit Satz: „In dieser
Periode wurde noch kein Bargeldvorgang gebucht." und „Es gibt noch keinen
abgeschlossenen Kassenabschluss."

Der Fall **SK080** ist kein Fehlerkasten, sondern ein eigener Zustand der
Seite: Statt des Zählformulars steht die Kasseröffnung mit einem Satz, der
erklärt, warum sie zuerst kommt.

## Nachweis

**pgTAP trägt die Wahrheit:**

- die Sollformel mit **allen vier** Fällen der Tabelle oben,
- der Periodenbeginn als „der spätere von beiden", je einmal mit Eröffnung nach
  Abschluss und Abschluss nach Eröffnung,
- SK080 bis SK085, jeder einzeln,
- Idempotenz aller vier Funktionen (zweiter Aufruf, keine zweite Zeile),
- der Ausschluss-Constraint gegen überlappende Perioden,
- die aufgeschobenen Trigger: Kopf und Zählzeilen dürfen währenddessen
  auseinanderstehen, am Transaktionsende nicht,
- **N-13:** ein direkter `insert` als `authenticated` auf `kassenabschluss`,
  `kassenabschluss_zaehlung`, `kasseneroeffnung` und `bargeld_bewegung` wird
  abgewiesen. Ohne diese Gruppe gilt keine Anforderung als erfüllt.

**Vitest:** die reine Rechnung in `src/abschluss/`, die Datenschicht gegen
einen Doppelgänger, die Masken.

**Ehrlich benannte Grenze:** jsdom rechnet kein Layout. Die 52-px-Ziele sind
dort nur als Klasse prüfbar; der Wert dahinter wird im gebauten Stylesheet
nachgesehen, wie in der Nachlese zu Etappe 6 eingeführt.

## Nachträge an der Spezifikation

Die Hausregel verlangt, dass die Spezifikation nachgezogen wird, statt
stillschweigend anders gebaut zu werden. Zwei Stellen:

1. **Offener Punkt 5 wird entschieden.** Die Kasseröffnung ist **jederzeit
   möglich, nie nötig**. Der Periodenbeginn ist der spätere von letztem
   Abschluss und letzter Eröffnung; die Funktion warnt bei einer zweiten
   Eröffnung ohne Abschluss dazwischen. Die bisherige Annahme „einmalig" fällt.
2. **F-50 wird präzisiert.** „abzüglich zurückgegebenen Geldes aus Stornos" ist
   in der heutigen Fassung doppeldeutig: Ein Gegenbon trägt seine Summe bereits
   negativ, ein zusätzlicher Abzug wäre eine Doppelzählung. Ersetzt durch die
   Fallabelle oben.

## Ausdrücklich nicht in dieser Etappe

- Die nachträgliche Gegenzeichnung und die Admin-Korrektur (F-52 zweite Hälfte,
  F-53).
- F-56 — wirkungslos ohne Offlinepuffer.
- Auswertungen jeder Art (F-60 bis F-69), einschliesslich F-68.
- Mehrere Geldkassetten. Abschnitt 8 der Spezifikation schliesst sie aus, und
  der Ausschluss-Constraint setzt genau eine voraus: Eine zweite Kassette
  bräuchte `btree_gist` und eine Gleichheitsspalte daneben.
