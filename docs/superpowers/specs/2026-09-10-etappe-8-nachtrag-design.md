# Etappe 8 — Die nachträgliche Gegenzeichnung und die Admin-Korrektur

Stand: 10.09.2026. Besprochen und freigegeben am 10.09.2026.

## Zweck

Etappe 7 hat den Kassenabschluss gebaut und dabei zwei Dinge bewusst offen
gelassen. Beide betreffen denselben Gegenstand — einen Abschluss, der schon
geschrieben ist:

- **Die nachträgliche Gegenzeichnung** (F-52, zweite Hälfte). Sie ist der
  einzige erlaubte Eingriff an einem abgeschlossenen Abschluss. Ohne sie
  verfällt das Vier-Augen-Prinzip immer dann, wenn im Augenblick des Zählens
  niemand danebenstand — also genau dann, wenn es am wenigsten geübt wird.
- **Die Admin-Korrektur** (F-53). Bis heute ist ein Abschluss mit einem
  Zahlendreher endgültig falsch. Die Tabelle dafür steht seit Etappe 3 leer im
  Schema.

Diese Etappe schliesst beides ab und gibt ihnen zusammen eine Fläche, die es
bisher nicht gab: eine **Detailansicht je Abschluss**. Sie ist nicht Zierat.
Sie folgt aus zwei Sätzen der Spezifikation, die ohne sie unerfüllbar sind —
F-53 verlangt, dass der ursprüngliche Abschluss neben dem korrigierten Stand
lesbar bleibt, und F-52 meint mit Gegenzeichnung eine Unterschrift unter
Zahlen, die der Unterzeichnende gesehen hat.

## Umfang

**Drin:** F-52 zweite Hälfte, F-53 vollständig, die Detailansicht, das Merkmal
„korrigiert" in der Verlaufszeile.

**Dazu T2**, im selben Zweig als eigener letzter Commit: Im Querformat unter
dem `md`-Haltepunkt überlappen Artikelbereich und Bon, vermessen und mit
belegter Ursache (240 px Mindestmasse auf 179 px Platz). Es gehört fachlich
nicht zu dieser Etappe und bekommt deshalb eine eigene kurze
Entwurfsentscheidung, wenn es soweit ist — die Ursache steht fest, die Lösung
nicht.

**Nicht drin, mit Begründung:**

- **F-64 (Monatsabschluss) und mit ihm F-60 bis F-69**, einschliesslich F-68.
  F-53 sagt „die Auswertung zeigt den korrigierten Stand" und meint damit den
  Monatsabschluss: `korrektur_feld` nennt genau die drei Felder, die F-54 und
  F-64 aufzählen, und keine andere Auswertung berührt einen Abschluss. Diese
  Etappe baut **das Stück, auf dem F-64 später aufsetzt** — die Sicht, die den
  korrigierten Stand auflöst —, aber keinen Bericht über mehrere Abschlüsse.
- **F-56.** Weiterhin wirkungslos ohne Offlinepuffer.

## Die Entscheidung, die am Anfang stand

Die naheliegende Umsetzung der nachträglichen Gegenzeichnung — ein Knopf an
jeder Verlaufszeile, für jeden — ist **beweisbar tot**. Die Lesepolicy
`kassenabschluss_lesen` hat genau drei Zweige, und jeder einzelne schliesst
sie aus:

| Zweig | Warum er nicht trägt |
| --- | --- |
| `rolle >= 'verwalter'` | trifft auf einen Benutzer nicht zu |
| `nutzer_id = eigenes Profil` | das ist der eigene Abschluss, und den verbietet SK084 |
| `gegenzeichner_id = eigenes Profil` | die Zeile ist bereits gezeichnet, es gibt nichts zu tun |

Anders gesagt: **Jede Verlaufszeile, die ein Benutzer sieht, ist genau eine,
die er nicht zeichnen darf.** Der Verlauf ist zugleich die einzige Fläche, auf
der ein abgeschlossener Abschluss überhaupt vorkommt.

Es gab damit zwei ehrliche Wege. Der eine wäre eine zweite
`security definer`-Lesefunktion gewesen, die jedem Aktiven die offenen fremden
Abschlüsse zeigt — sie hätte aber eine Entscheidung aus Etappe 3 zurückgenommen,
die im Kopfkommentar der Lesepolicies wörtlich steht: „Der VERLAUF aller
Abschluesse ist eine Auswertung; der eigene Abschluss ist es nicht."

**Gewählt ist der andere: Nachträglich zeichnen dürfen Verwalter und Admin.**
Er erfindet keine neue Sichtbarkeit. Er passt auch zu dem, was am Tresen
geschieht — die Gegenzeichnung im Regelfall passiert sofort beim Buchen, und
das darf unverändert jedes aktive Konto; nachträglich ist der Ausnahmefall,
den jemand mit Überblick aufräumt.

Die Spezifikation wird dafür nachgezogen (siehe „Nachträge"). F-52 sagt heute
nur „durch einen zweiten Nutzer", ohne Rollenbindung; ab 1.3 gelten **zwei
Regeln für ein Feld**.

## Was Etappe 3 schon gebaut hat

Diese Etappe legt **keine Tabelle** an und ändert **keine Bedingung**. Das
Schema trägt bereits alles:

| Vorhanden | Was es leistet |
| --- | --- |
| `kassenabschluss.gegenzeichner_id` / `.gegengezeichnet_am` | die einzigen nullbaren Spalten der Tabelle, beide ohne Vorgabe — ein späteres `update` muss beide Werte selbst mitbringen |
| `kassenabschluss_gegenzeichnung_vollstaendig` | beide gemeinsam gesetzt oder gemeinsam leer |
| `kassenabschluss_gegenzeichner_ist_zweiter` | niemand zeichnet den eigenen Abschluss — als Bedingung, nicht als ausgegraute Auswahl |
| Ausnahme im Unveränderlichkeitstrigger | lässt genau ein `update` durch: von `NULL` aus, beide Spalten zusammen, und als **jsonb-Differenzvergleich** statt als Spaltenliste — eine später hinzugefügte Spalte ist damit automatisch mitgeschützt |
| `public.korrektur_feld` | Enum über `soll_cent`, `ist_cent`, `uebergabe_cent`. Kein Freitext: `'ist'` statt `'ist_cent'` wäre sonst eine gültige Korrektur, die keine Auswertung je findet |
| `kassenabschluss_korrektur` | `feld`, `wert_cent`, `begruendung`, `erstellt_am`; die Begründung mit mindestens zehn Zeichen als Tabellenbedingung |
| `kassenabschluss_korrektur_lesen` | „wer den Abschluss sieht, sieht seine Korrekturen" — als Unterausdruck auf `public.kassenabschluss`, nicht als abgeschriebene Kopie |
| `kassenabschluss_zaehlung_lesen` | dasselbe für das Zählprotokoll |
| Spaltenrechte | `select` für `authenticated` steht auf allen Spalten, die die Detailansicht braucht — auch auf `gegengezeichnet_am`, das der Verlauf bisher nicht liest |

Zwei Folgen davon sind für den Entwurf tragend. Erstens: Weil die beiden
Policies der Sichtbarkeit ihres Abschlusses **wörtlich** folgen, sieht jeder,
der einen Abschluss überhaupt sieht, auch **alle** seine Korrekturzeilen. Eine
Aggregation kann also nicht auf einem halb gefilterten Bestand rechnen und
einen falschen korrigierten Stand zeigen — der Fehler, den man bei RLS und
Aggregaten sonst zuerst sucht, ist hier ausgeschlossen.

Zweitens folgt daraus eine Entscheidung, die ausgesprochen gehört: **Die
zählende Person sieht die Admin-Korrektur an ihrem eigenen Abend samt
Begründung.** Das ist gewollt — es ist ihre Rechenschaft —, und es heisst, dass
die Begründung von jemandem gelesen wird, über den sie geschrieben wurde.

## Datenbankvertrag

### Der Guard — die erste Frage, nicht die letzte

Alle drei Funktionen sind `security definer` mit `set search_path = ''`,
vollqualifizierten Objektnamen, `revoke all ... from public, anon` und
gezieltem `grant execute to authenticated`. Der Guard steht jeweils **vor**
jeder Datenprüfung:

| Funktion | Rolle mindestens | Warum |
| --- | --- | --- |
| `kassenabschluss_gegenzeichnen` | `verwalter` | die Entscheidung oben |
| `kassenabschluss_korrigieren` | `admin` | F-53 wörtlich: „Nur der Admin" |
| `abschluss_beteiligte` | `verwalter` | siehe unten — der Guard erspart eine abgeschriebene Bedingung |

`private.aktuelle_rolle()` liefert bei fehlendem oder gesperrtem Profil `NULL`;
beide Fälle fallen zu **einem** Satz zusammen (SK001), damit die Funktion nicht
verrät, welcher von beiden zutrifft.

### `kassenabschluss_gegenzeichnen(p_abschluss_id uuid) returns jsonb`

**Kein `p_gegenzeichner_id`.** Wer zeichnet, ist wer ruft; im Rumpf steht
`gegenzeichner_id := private.aktuelles_profil_id()`. Ein Parameter hiesse, dass
jeder Berechtigte einem anderen eine Unterschrift zuschreiben kann, die dieser
nie geleistet hat — in einem Feld, das die Datenbank ausdrücklich für
unveränderlich erklärt. Beim Buchen ist der Parameter richtig, weil beide
Menschen im selben Augenblick am Tresen stehen; nachträglich handelt der
Zeichner allein und an einem anderen Tag.

Damit entfällt **SK085** („Die gegenzeichnende Person ist unbekannt oder
gesperrt") für diesen Weg ersatzlos — sie war die Prüfung eines fremden
Parameters, und für den Aufrufer selbst leistet SK001 dasselbe. **SK084**
bleibt und wird zur einzigen fachlichen Wache, mit demselben Satz wie beim
Buchen, damit der Tresen nicht zwei Formulierungen für dieselbe Regel lernt.

Der Kern ist **eine** Anweisung, und es darf keine Vorprüfung davor stehen:

```sql
update public.kassenabschluss
   set gegenzeichner_id   = v_profil,
       gegengezeichnet_am = pg_catalog.clock_timestamp()
 where id = p_abschluss_id
   and gegenzeichner_id is null
   and nutzer_id is distinct from v_profil;

get diagnostics v_zeilen = row_count;
```

**Die dritte `where`-Zeile ist nicht überflüssig, sie rettet SK084.** Ohne sie
trifft das `where` auch beim eigenen Abschluss zu, die Zeile wird angefasst,
der Unveränderlichkeitstrigger lässt sie durch — seine Weisse Liste ist ja
erfüllt —, und erst die Tabellenbedingung
`kassenabschluss_gegenzeichner_ist_zweiter` wirft ein englisches `23514`
mitten aus der Anweisung heraus. Die Transaktion wäre abgebrochen, der
Rückfallweg liefe nie, und SK084 — laut diesem Entwurf die einzige fachliche
Wache — wäre unerreichbar. Am Tresen stünde „Der Vorgang wurde vom Server
abgelehnt.", also genau die nichtssagende Ersatzmeldung, die derselbe Entwurf
zwei Absätze weiter für die Begründungslänge ausdrücklich vermeidet.

Die Bedingung darf im `where` stehen und braucht kein Zeitfenster zu
fürchten: `nutzer_id` ist unveränderlich. Die Warnung vor der Vorprüfung gilt
allein `gegenzeichner_id`.

Unter `read committed` — der Vorgabe — wartet ein zweiter Schreiber auf die
Sperre der ersten Transaktion und wertet sein `where` danach an der frisch
festgeschriebenen Zeilenfassung **erneut** aus. `gegenzeichner_id` ist dann
nicht mehr null, die Zeile fällt heraus, `row_count` ist 0. Ein vorgeschaltetes
`if gegenzeichner_id is null` wäre genau das Zeitfenster, das diese Anweisung
nicht hat — und der zweite Zeichner überschriebe die Unterschrift des ersten.

Dass der Unveränderlichkeitstrigger das auffinge, hilft nicht: Er wirft SK090
mit dem Satz „Korrekturen entstehen als neuer Eintrag daneben.", der an dieser
Stelle am Tresen in die Irre führt.

Bei `v_zeilen = 0` wird zurückgelesen und **unterschieden**, drei Fälle statt
einem, und in dieser Reihenfolge:

- `nutzer_id` ist der Aufrufer selbst → **SK084**, mit dem Satz aus
  `kassenabschluss_buchen`. Zuerst geprüft, weil ein eigener Abschluss eine
  eigene Auskunft verdient und nicht die Sammelantwort.
- `gegenzeichner_id` ist der Aufrufer selbst → derselbe Mensch, zweiter Tipp.
  Idempotente Antwort mit `bereits_gezeichnet = true` und dem vorhandenen
  Zeitpunkt, **kein Fehler** (N-04, Hausform aus `bargeld_buchen`).
- alles andere, einschliesslich „Zeile nicht vorhanden" → **SK052**.

Dass SK084 hier steht und nicht vor dem `update`, hält die Regel „eine
Anweisung, keine Vorprüfung" wörtlich ein: Es ist keine Prüfung **vor** dem
Schreibversuch, sondern die Erklärung eines Schreibversuchs, der nichts
getroffen hat.

Der Ablehnungssatz nennt **keine Person** und unterscheidet „unbekannt" nicht
von „nicht sichtbar". Eine `security definer`-Funktion sieht alle Zeilen;
antwortete sie mit „bereits von Anna gegengezeichnet" oder auch nur mit
„diesen Abschluss gibt es nicht", verriete sie Existenz und Personen fremder
Abschlüsse, die die Zeilenpolicy verbirgt. Dieselbe Figur wendet
`private.aktuelle_rolle()` schon einmal an.

**Der Zeitstempel muss von der Funktion kommen.** `gegengezeichnet_am` hat
keine Vorgabe und keinen Trigger, und die Bedingung
`kassenabschluss_gegenzeichnung_vollstaendig` verlangt beide Spalten gemeinsam;
ein `set gegenzeichner_id = ...` allein scheitert zweimal — an der Bedingung
und an der Trigger-Ausnahme. `clock_timestamp()` und nicht `now()`, weil der
Augenblick der Unterschrift gemeint ist und nicht der Transaktionsstart.

**Ausdrücklich KEINE Periodensperre.** Alle drei schreibenden Funktionen aus
Etappe 7 nehmen `pg_advisory_xact_lock(hashtext('kassenabschluss'))`. Diese
hier nicht: Sie berührt weder Zeitraum noch Bargeld noch Wechselgeld. Sie
mitzunehmen hiesse, dass ein Abschluss am Tresen wartet, während jemand eine
Unterschrift von vorgestern nachträgt. Das steht als eigener Absatz im
Migrationskopf — nach dem Vorbild des „KEINE ROLLENSCHRANKE:"-Absatzes in
`rpc_bargeld` —, sonst zieht die nächste Hand sie wieder ein.

Es ist eine **neue** Funktion und keine geänderte Signatur; die Migration
braucht also kein `drop function if exists`.

### `kassenabschluss_korrigieren(p_id, p_abschluss_id, p_feld, p_wert_cent, p_begruendung) returns jsonb`

`p_id` kommt vom Client (N-04: „Das gilt sinngemäß für jede schreibende
Operation"). Existiert die Kennung schon, antwortet die Funktion mit
`bereits_gebucht = true` statt einen zweiten Eintrag zu schreiben — sonst
könnte der Client „Verbindung starb nach dem Commit" nicht von „tatsächlich
gescheitert" unterscheiden und müsste raten. Fehlt sie, ist das **SK086**.

`p_feld` ist **`text`** und wird gegen den Enum geprüft, nicht als
`public.korrektur_feld` deklariert. Ein untypisierter Wert liefe sonst als
englisches `22P02` an PostgREST vorbei, bevor der Rumpf überhaupt läuft — und
N-13 sagt, dass es keinen vertrauenswürdigen Client gibt. Dieselbe Haltung wie
bei `bargeld_buchen`, das die Art des Vorgangs mit SK089 selbst prüft.

Die Prüfungen, jede mit deutschem Satz:

| Fall | Code |
| --- | --- |
| Kennung fehlt | SK086 |
| Feld nicht im Enum, oder Betrag ausserhalb der Grenzen | SK054 |
| Begründung kürzer als zehn Zeichen oder länger als 1000 | SK053 |
| Abschluss unbekannt | SK052, aber mit **eigenem Satz** |

SK052 trägt zwei Sätze, einen je Weg, und das ist kein Versehen. „Dieser
Kassenabschluss lässt sich nicht gegenzeichnen." fasst für den
Gegenzeichnungsweg die drei Fälle unbekannt, unsichtbar und bereits
gezeichnet zusammen, weil ein Verwalter sonst durch Ausprobieren von
Kennungen die Existenz fremder Abschlüsse abtasten könnte. Beim Korrigieren
ruft ein **Admin**, der ohnehin jeden Abschluss sieht; dort gibt es nichts zu
verbergen, und „Diesen Kassenabschluss gibt es nicht." ist die ehrlichere
Auskunft. Ein Code, zwei Sätze — die Bedeutung ist dieselbe: **dieser
Abschluss steht für diesen Vorgang nicht zur Verfügung.**

Zwischen der Zehn-Zeichen-Prüfung und der Tabellenbedingung darf keine Lücke
klaffen — sonst scheitert ein Auftrag, den die Funktion durchgelassen hat,
danach mit einem englischen `23514`. Die Bedingung misst die Untergrenze nach
`btrim`, die Obergrenze ohne. **Die Funktion schliesst die Lücke, indem sie den
getrimmten Text speichert** und beide Grenzen an ihm misst, statt die
Asymmetrie nachzubilden: Was geprüft wurde, ist dann wörtlich das, was
gespeichert wird, und die beiden können gar nicht auseinanderlaufen.

Der Betrag darf **negativ** sein: Die Übergabe darf es (dann sagt die Zahl, wie
viel am Wechselgeld fehlt), und ein Sollbestand ebenfalls. Die Schranke ist
deshalb der Betrag, nicht das Vorzeichen — geprüft als

```sql
private.betrag_unplausibel(abs(p_wert_cent::bigint))
```

**Der Cast steht vor dem `abs` und nicht danach.** `abs(integer)` liefert
wieder `integer`, und für `-2147483648` gibt es in `int4` kein positives
Gegenstück: Postgres wirft `22003 integer out of range`, englisch, aus dem
Ausdruck heraus — bevor SK054 überhaupt formuliert werden kann. Genau diese
Klasse Fehler ist der Grund, aus dem `private.betrag_unplausibel()` seit der
Nachlese zu Etappe 7 `bigint` nimmt und nicht `integer`; ein `abs` davor holte
den Fallstrick zurück. Der Grenzwert gehört als eigener pgTAP-Fall in die neue
Datei und muss SK054 sehen.

**Vor dem Stempeln wird die Abschlusszeile gesperrt:**

```sql
perform 1 from public.kassenabschluss where id = p_abschluss_id for update;
```

Das serialisiert alle Korrekturen an **einem** Abschluss, ohne die
Periodensperre zu nehmen und ohne andere Abschlüsse aufzuhalten. Ein
`select ... for update` ist kein `update` und feuert den
Unveränderlichkeitstrigger nicht — er steht auf `before update or delete`.
Angenehmer Nebeneffekt: Dieselbe Zeilensperre ordnet auch eine Korrektur gegen
eine gleichzeitige Gegenzeichnung derselben Zeile.

Erst **unter** der Sperre entsteht `erstellt_am` als
`pg_catalog.clock_timestamp()` — ausdrücklich gesetzt, nicht der Vorgabe
`now()` überlassen. `now()` ist die Transaktionsstartzeit und steht fest, bevor
die Sperre versucht wird; ein früher begonnener, später geschriebener Eintrag
trüge sonst den früheren Stempel und verlöre gegen eine Korrektur, die vor ihm
entstanden ist. Diese Falle hat Etappe 7 zwei Anläufe gekostet.

**Kein eindeutiger Index über `(kassenabschluss_id, feld)`.** Er wäre die
naheliegende Lösung und ist eine Falle: `kassenabschluss_korrektur` trägt den
Unveränderlichkeitstrigger, eine falsch getippte Zahl liesse sich danach nie
mehr richtigstellen. Der Korrektureintrag braucht selbst die Möglichkeit,
korrigiert zu werden — dieselbe Haltung wie beim Gegenbon: nichts verschwindet,
es kommt etwas daneben. **Mehrere je Feld sind erlaubt, die jüngste gilt.**

### `v_kassenabschluss_stand`

Der Tabellenkommentar aus Etappe 3 verspricht sie wörtlich: „die Auswertung
zeigt den korrigierten Stand ueber eine Sicht."

```sql
create view public.v_kassenabschluss_stand
with (security_invoker = true) as ...
```

Ohne das Attribut liefe sie mit den Rechten ihres Eigentümers und umginge RLS
still — jeder Benutzer sähe jeden Abschluss. Die Auflösung je Feld:

```sql
distinct on (kassenabschluss_id, feld)
  ... order by kassenabschluss_id, feld, erstellt_am desc, id desc
```

Der zweite Sortierschlüssel ist kein Zierat, sondern die Zusicherung, dass die
Sicht auch bei gleichem Stempel **eine** Antwort hat und nicht zwei.

Sie liefert je Abschluss: die Kennung, alle Ursprungswerte, den korrigierten
Stand je Feld (`soll_korrigiert_cent`, `ist_korrigiert_cent`,
`uebergabe_korrigiert_cent`), **beide** Differenzen und `korrigiert boolean`.

Sie trägt **keine Namen.** Ein Join auf `nutzer_profil` verlöre unter
`security_invoker` still jede Zeile, deren Person nicht der Aufrufer ist — die
einzige Policy dort ist `nutzer_profil_eigenes_lesen`. Ein Inner Join liesse
Zeilen verschwinden, ein Left Join lieferte `null` im Namen, beides ohne
Meldung. Das ist die schon einmal bezahlte Lehre aus dem Verlauf.

Eine Sicht erbt keine Rechte; sie braucht ein eigenes
`grant select ... to authenticated`.

### `abschluss_beteiligte(p_abschluss_id uuid)`

Liefert Kennung und Anzeigename der zählenden Person, des Gegenzeichners und
jedes korrigierenden Admins — **und sonst nichts**, weder Rolle noch
Anmeldekonto. Vorbild und Begründung sind dieselben wie bei
`gegenzeichner_auswahl`.

**Aber sie filtert nicht auf `aktiv`, und das ist der Unterschied zum
Vorbild.** `gegenzeichner_auswahl` fragt, wer jetzt unterschreiben *kann*, und
schliesst deaktivierte Konten deshalb zu Recht aus. Diese Funktion fragt, wer
etwas *getan hat* — das ändert sich nicht mehr. Ein Filter auf `aktiv` liesse
den Namen einer Person verschwinden, deren Konto inzwischen gesperrt wurde,
und N-09 sagt ausdrücklich, dass das Profil als historischer Namensträger
erhalten bleibt und die Buchungen zurechenbar. Wer das Vorbild gedankenlos
abschreibt, baut genau diesen Verlust ein.

**Der Guard steht auf Verwalter+, und das ist kein Geiz.** Er ist der Ausweg
aus einer Doppelung: Verwalter und Admin sehen ohnehin jeden Abschluss, die
Funktion muss die Sichtbarkeitsbedingung der Lesepolicy also nicht abschreiben.
Eine abgeschriebene Bedingung ist die, die auseinanderläuft — genau davor warnt
der Kommentar über den beiden Folgepolicies, die deshalb einen Unterausdruck
benutzen statt einer Kopie.

Ein Benutzer bekommt in seiner eigenen Detailansicht damit dieselbe Auskunft
wie heute im Verlauf: **„ob", nicht „von wem".** Das ist eine bewusste Grenze
dieser Etappe und keine Auslassung.

### Fehlercodes

Der Block **08x ist mit 080 bis 089 voll**; die drei neuen Codes stehen im
Kassenblock **05x** neben SK050 und SK051.

| Code | Bedeutung |
| --- | --- |
| SK052 | Dieser Kassenabschluss steht für diesen Vorgang nicht zur Verfügung — unbekannt, nicht sichtbar oder bereits gezeichnet. Ohne Person |
| SK053 | Die Begründung der Korrektur ist zu kurz oder zu lang (F-53) |
| SK054 | Der Auftrag ist unbrauchbar: unbekanntes Feld oder ein Wert ausserhalb der Grenzen |

Wiederverwendet und nicht neu erfunden: SK001, SK002, SK084, SK086.

## Was eine Korrektur nicht kann — und warum das gut ist

`korrektur_feld` enthält **`wechselgeld_rest_cent` nicht**. Genau dieses eine
Feld speist die nächste Periode: `kassenabschluss_periode` nimmt den
Anfangsbestand als `wechselgeld_rest_cent` des Vorgängers. **Eine Korrektur
kann die laufende Kasse also unter keinen Umständen stören** — sie bleibt
garantiert in der geschlossenen Periode. Das ist Absicht aus Etappe 3 und steht
als Satz im Kopf der neuen Migration, damit niemand später den Enum
„vervollständigt".

Zwei Widersprüche entstehen trotzdem, und beide werden **gezeigt statt
verhindert**:

1. **Ein korrigiertes `ist_cent` widerspricht dem Zählprotokoll.**
   `private.pruefe_kassenabschluss_ist()` bindet `ist_cent` an die Summe der
   Stückelungen, steht aber auf `after insert` und feuert bei einer Korrektur
   nicht — richtig so, denn die Korrektur ändert die Abschlusszeile nicht. Ab
   da ist der Satz „Ist ist die Summe der Stückelung" für den korrigierten
   Stand nicht mehr wahr. Das ist kein Fehler, den man verhindern kann: Der
   Admin korrigiert ja gerade, **weil** das Protokoll nicht stimmte. Die
   Detailansicht zeigt beides nebeneinander und benennt den Unterschied.
2. **Die Übergabe-Arithmetik gilt nur für die Tabellenzeile.**
   `uebergabe_cent = ist_cent − wechselgeld_rest_cent` ist eine Bedingung auf
   `kassenabschluss` und sieht keine Korrekturzeile. Eine Korrektur an
   `ist_cent` ohne die passende an `uebergabe_cent` lässt beide Zahlen im
   korrigierten Stand auseinanderlaufen, ohne dass die Datenbank widerspricht.

   **Erzwungen wird das nicht.** Erzwingen hiesse, dass eine Korrektur zwei
   Zeilen in einer Transaktion schreiben muss, mit zwei Begründungen oder einer
   geteilten — und dass ihre Rücknahme wieder zwei bräuchte. Ehrlicher ist,
   dass die Sicht beide Werte getrennt korrigiert führt und die Detailansicht
   eine verletzte Formel als das benennt, was sie ist.

## Oberfläche

### Die Detailansicht

Ein Dialog, keine Route. `Abschluss.tsx` trägt schon drei Dialoge, und ein
Detail, das man aus einer Liste öffnet und wieder schliesst, ist kein Ort, an
den man verlinkt.

Er lebt als eigene Komponente in `src/abschluss/Abschlussdetail.tsx`.
`Abschluss.tsx` hat 962 Zeilen und ist an der Grenze, an der ein weiterer Weg
in eine eigene Datei gehört; `src/abschluss/` ist die Schicht, die dafür
vorgesehen ist, und sie importiert nur `components/` und `lib/`.

Inhalt, von oben nach unten:

1. **Zeitraum** und der Zeitpunkt des Abschlusses.
2. **Die gezählten Zahlen**: Soll, Ist, Differenz, Wechselgeldrest, Übergabe.
3. **Das Zählprotokoll** nach Stückelung.
4. **Die Gegenzeichnung** — Name und Zeitpunkt, oder der Satz, dass sie fehlt.
   Für Verwalter und Admin darunter der Knopf **„Gegenzeichnen"**, mit
   Rückfrage nach dem Vorbild von „Kasse wirklich abschliessen?".
5. **Die Korrekturen**, falls es welche gibt: je Zeile Feld, Wert, Begründung,
   Zeitpunkt und Person; darunter der **korrigierte Stand** und, wo die
   Übergabeformel dadurch verletzt ist, der Satz, der das benennt.
6. Für den Admin das Formular **„Korrektur eintragen"**: Feldauswahl,
   Betragsfeld, Begründung mit Kennzeichnung „(Pflicht)" und `aria-required`
   — dieselbe Form, die die Handabnahme von Etappe 7 für die Entnahme verlangt
   hat.

**Das Betragsfeld braucht einen Vorzeichenschalter.** `parseEuroZuCent` liest
ein führendes Minus längst und begrenzt über `Math.abs`; `Geldfeld` setzt aber
`inputMode="decimal"`, und diese Tastatur hat auf iOS **kein Minuszeichen**.
Ein negativer Sollbestand wäre am Tresengerät schlicht nicht eintippbar, und
es fiele niemandem beim Bauen auf, weil er am Rechner tippt.

`Geldfeld` wird dafür **nicht** angefasst — es hat zwei andere Aufrufer, und
`inputMode="text"` gäbe der Kasse eine Volltastatur, wo eine Zifferntastatur
gewollt ist. Stattdessen steht neben dem Feld ein Umschalter **„Minusbetrag"**
mit `aria-pressed`; der Dialog setzt das Vorzeichen daraus, nicht aus dem Text.
Nach der Hausregel für Umschalter trägt er `aria-pressed` **oder** einen
wechselnden Namen, nie beides. Die Handabnahme bekommt dafür einen eigenen
Punkt: eine negative Korrektur am Telefon.

**Die Reihenfolge ist der Punkt.** Man sieht die Zahlen, bevor man
unterschreibt. Eine Unterschrift unter Zahlen, die man nicht gesehen hat, wäre
das Gegenteil dessen, was F-52 mit dem Vier-Augen-Prinzip meint.

### Die Verlaufszeile

Sie behält ihre sechs Felder und bekommt zwei Dinge: einen Knopf **„Ansehen"**
und, wo eine Korrektur liegt, das Merkmal **„korrigiert"**.

**Die Zahlen bleiben die gezählten.** Der Verlauf ist F-54 — die Rechenschaft
über je einen Zählvorgang —, nicht die Auswertung aus F-53. Er zeigt weiter,
was tatsächlich gezählt wurde, und markiert nur, dass daneben etwas liegt. Der
korrigierte Stand steht in der Detailansicht, und der Satz „die Auswertung
zeigt den korrigierten Stand" bleibt vollständig dem Monatsabschluss F-64
überlassen. Die Grenze zwischen den Etappen bleibt damit scharf.

### Schichtung

`src/data/kassenabschluss.ts` bekommt vier Funktionen: `ladeAbschlussdetail`
(Zählprotokoll, Korrekturen und Stand), `ladeBeteiligte`,
`gegenzeichneNachtraeglich` und `bucheKorrektur`. Die Typen wachsen in
`src/abschluss/typen.ts` und wandern per `import type` in die Datenschicht.

`ladeBeteiligte` ruft die Seite nur, wenn die Rolle mindestens `verwalter` ist
— das ist eine **Anzeige**entscheidung, keine Rechteentscheidung; der Guard in
der Datenbank bleibt die einzige Durchsetzung (N-13). Die Seite hat mit
`siehtAlle` schon eine Variable dafür.

## Was am Bestand angefasst wird

Drei Stellen, alle klein und alle begründet:

1. **`differenzCent` wandert nach Postgres.** Heute steht in
   `src/data/kassenabschluss.ts` „HIER WIRD NICHT GERECHNET", und die Ausnahme
   davon ist mit dem Satz begründet, `soll_cent` und `ist_cent` lägen
   unveränderlich fest, ihre Differenz könne also nicht driften. **Genau diese
   Prämisse hebt F-53 auf.** Bliebe die Subtraktion im Browser, gäbe es sie
   zweimal — einmal dort auf den Rohwerten, einmal in der Sicht auf den
   korrigierten. Der Verlauf liest künftig die Sicht statt der Tabelle; der
   Kommentar in `typen.ts` wird nachgezogen.
2. **`Abschlusszeile` bekommt `nutzerId`, `gegengezeichnetAm` und
   `korrigiert`.** Der Knopf braucht `nutzerId`, um den eigenen Abschluss zu
   erkennen; der Dialog braucht das Datum. Die Spaltenrechte lassen beides
   längst zu — der Verlauf hat `gegengezeichnet_am` nur nie gelesen.
3. **Die Verlaufszeile** bekommt Knopf und Merkmal.

## Nachweis

**pgTAP**, drei neue Dateien neben dem Abschlussblock 190–193 — `194` für die
Sicht, `195` für die beiden schreibenden Funktionen, `196` für
`abschluss_beteiligte`. Je Gegenstand eine Datei, jede mit ihren eigenen
Form- und Rechtezusicherungen; das ist die Bauform von `193` und hält die
Bauschritte voneinander unabhängig. Zusammen decken sie ab:

- Für **jede** neue Funktion: Sie existiert, sie ist `security definer`, sie
  setzt `search_path = ''`, `anon` darf sie nicht aufrufen, `authenticated`
  schon, und sie hat einen Guard.
- Für die Sicht: `security_invoker` ist gesetzt, `authenticated` hat `select`.
- Der direkte Schreibversuch als `authenticated` auf `kassenabschluss` und
  `kassenabschluss_korrektur` scheitert an **42501**, nicht an einer
  Pflichtspalte (N-13).
- Je einzeln: SK001, SK002, SK052, SK053, SK054, SK084, SK086. **SK084 auch
  auf dem Weg der nachträglichen Gegenzeichnung** — der eigene Abschluss darf
  nicht in einem englischen 23514 enden.
- **`p_wert_cent = -2147483648` sieht SK054 und nicht 22003.**
- **Idempotenz beider Wege**: zweimal gegenzeichnen meldet
  `bereits_gezeichnet`, zweimal dieselbe Korrekturkennung meldet
  `bereits_gebucht`.
- **Zwei Korrekturen am selben Feld** — die jüngste gilt, und die Sicht liefert
  genau eine Zeile je Abschluss.
- Eine Korrektur an `ist_cent` lässt Zählprotokoll und korrigierten Stand
  auseinanderlaufen, ohne dass etwas scheitert.

Rollen werden **in** der Testtransaktion gesetzt und fallen mit dem `rollback`
zurück; zusätzliche Profile tragen das Präfix `zzz-test-`. dev bleibt
unberührt — Annas Rolle dauerhaft anzuheben ist der Griff, der die Suite rot
macht.

**Vitest**: Datenschicht (jede der vier Funktionen, Erfolg und Fehlerweg),
`Abschlussdetail` als DOM-Test (Rollenunterschiede, Leerzustände, der Satz zur
verletzten Übergabeformel), `Abschluss.tsx` um Knopf und Merkmal erweitert.

**Handabnahme** gegen `npx vite preview` auf dem gebauten Bündel, vor Push und
Merge.

## Nachträge an der Spezifikation (Version 1.3)

Die Hausregel verlangt, dass die Spezifikation nachgezogen wird, statt
stillschweigend anders gebaut zu werden. Sechs Stellen:

1. **F-52 bekommt zwei Regeln für ein Feld.** Sofort beim Buchen darf jedes
   aktive Konto gegenzeichnen; **nachträglich nur Verwalter und Admin**. Mit
   der Begründung aus der Lesepolicy, damit die Regel nicht wie eine Laune
   dasteht.
2. **F-53 bekommt die Auflösungsregel.** Mehrere Korrekturen je Feld sind
   erlaubt, die jüngste gilt — weil auch eine Korrektur korrigierbar bleiben
   muss und die Tabelle unveränderlich ist.
3. **F-53 bekommt den Satz zu `wechselgeld_rest_cent`**: nicht korrigierbar,
   damit eine Korrektur die laufende Kasse nie stört.
4. **F-53 bekommt die beiden Widersprüche**, die gezeigt und nicht verhindert
   werden.
5. **F-54 bekommt den Satz**, dass der Verlauf die gezählten Zahlen zeigt und
   eine Korrektur nur markiert; der korrigierte Stand steht in der
   Detailansicht.
6. **Abschnitt 6** nimmt die drei Funktionen und die Sicht auf, **7.2** die
   Codes SK052, SK053 und SK054.

## Abweichungen im Bau

Zwei Stellen weiter oben in diesem — am 10.09.2026 besprochenen und
freigegebenen — Dokument sind durch den Bau überholt. Sie werden hier
nachgetragen statt umgeschrieben, damit sichtbar bleibt, was freigegeben wurde
und was der Bau daraus gemacht hat.

**Die Fehlercodetabelle im Abschnitt „Fehlercodes" nennt drei neue Codes. Es
sind vier:** Aufgabe 3 hat `SK055` dazugebracht. `kassenabschluss_korrigieren`
wirft ihn, wenn der Nachschlag nach `insert ... on conflict (id) do nothing`
die eben geschriebene Zeile nicht wiederfindet — „Die Korrektur konnte nicht
eindeutig zugeordnet werden. Bitte den Vorgang wiederholen." Ohne diesen Code
stünde eine vierte Ausnahme in der Datenbank, die kein Verzeichnis kennt.

**Der Rumpf von `kassenabschluss_korrigieren` weiter oben kennt nur den
schnellen Idempotenzweg** — ein `select` am Anfang, das eine bekannte Kennung
mit `bereits_gebucht = true` beantwortet. Der Bau hat den sicheren Weg ergänzt,
den `public.kassieren` seit Etappe 3 vormacht
(`20260903100000_rpc_kassieren.sql:25-33`: „Zwei Wege dafuer, und beide sind
noetig"): `insert ... on conflict (id) do nothing` plus `row_count` plus der
Wächter, der `SK055` wirft, wenn der Nachschlag danach leer bleibt. Ohne ihn
endete der zweite von zwei gleichzeitigen Erstversuchen mit derselben Kennung
in einem englischen `23505` — genau das Raten zwischen „schon gebucht" und
„tatsächlich gescheitert", das der Idempotenz-Anker aus N-04 ausschliessen
soll.

## Betriebliche Folge

Die Handabnahme braucht **ein drittes dev-Konto mit Rolle `admin`**; es ist am
10.09.2026 angelegt worden (Adresse in `ae_localdocs/testnutzer-dev.md`, nicht
im Repository — sie gehört einer echten Person, N-08). Es deckt beide
Wege ab: Ein Admin sieht dank `>= 'verwalter'` jeden Abschluss und darf den
vorhandenen Handabnahme-Abschluss gegenzeichnen, ohne dass an Anna oder Bernd
etwas verändert wird.

**Ein drittes und keines der beiden vorhandenen**, weil beide Abkürzungen die
pgTAP-Suite rot färben: Anna dauerhaft anzuheben ist mit 778 statt 818
Zusicherungen gemessen, und Bernd zu aktivieren bräche vier ältere Testdateien,
die am gespeicherten `aktiv = false` hängen. Dazu kommt SK084 — die
Gegenzeichnung braucht zwingend zwei verschiedene Anmeldungen. Mit dem neuen
Konto gemessen: 976, alle grün.

Vor jeder Schlussmessung ist zu prüfen, dass an Anna (`benutzer`) und Bernd
(`benutzer`, `aktiv = false`) nichts hängengeblieben ist.

## Ausdrücklich nicht in dieser Etappe

- Auswertungen jeder Art (F-60 bis F-69), einschliesslich F-68. Der Rohstoff
  für die Quote liegt danach vor; eine Quote über die willkürliche Grenze des
  geladenen Verlaufsausschnitts wäre aber eine Falschaussage.
- Der CSV-Export (F-63). Das Werkzeug in `src/lib/csv.ts` ist vollständig und
  getestet, aber ein Export der Verlaufsliste ist nicht der in F-63 gemeinte.
- Eine Rücknahme der Gegenzeichnung. Der Trigger lässt sie nur von `NULL` aus
  zu, und das ist richtig: Ein Zurücknehmen wäre eine Umschreibung der
  Geschichte.
- Namen fremder Personen für einen Benutzer.
