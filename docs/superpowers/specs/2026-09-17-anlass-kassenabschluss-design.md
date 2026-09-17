# Anlassfeld am Kassenabschluss — Entwurf

Stand: 17.09.2026 · Grundlage: `docs/verfahrensdokumentation.md` Kapitel 2.2
(die offene Frage bei Zeile 163), F-51/F-53 der Spezifikation · Voraussetzung:
keine; das Feld ist additiv.

## Zweck

Ein Probelauf ist heute **nur an seinen Umständen erkennbar** — an einem
eigenen Kassenabschluss sieben Tage vor einer Veranstaltung und an der
Bondichte. Die Verfahrensdokumentation sagt das ausdrücklich und stellt die
Frage gleich mit: „Ob der Kassenabschluss ein Feld für den Anlass bekommen
sollte, damit ein Probelauf auch in den Daten benannt ist, bleibt offen — es
wäre eine Verbesserung und ist keine Voraussetzung dieser Fassung."

Diese Etappe beantwortet die Frage mit Ja. Danach steht der Anlass **im Buch**
und nicht nur im Gedächtnis dessen, der dabei war.

## Was gemessen wurde, bevor etwas behauptet wird

Vier Messungen, alle am 17.09.2026, jede mit einer Folge für den Entwurf.

**Der Trigger muss nicht angefasst werden.** `public.kassenabschluss` ist eine
der fünfzehn geschützten Tabellen. Die Weisse Liste für die nachträgliche
Gegenzeichnung ist als **jsonb-Differenzvergleich** formuliert und nicht als
Spaltenliste — `supabase/tests/080_unveraenderlichkeit.sql` hält im Kommentar
fest, dass genau deshalb eine später hinzugefügte Spalte automatisch
mitgeschützt ist. Folge: keine Änderung an `private.verweigere_aenderung`, und
der Anlass ist nach dem Buchen **für immer** festgeschrieben.

**Die Signatur zu erweitern ist kein Ersetzen.** `kassenabschluss_buchen` trägt
heute fünf Parameter. Beim letzten Wechsel wurde die alte Vierer-Signatur
ausdrücklich entfernt (`20260910070000_rpc_abschluss_nachlese.sql:263`). Ohne
diesen Schritt entstünde eine Überladung — und die findet `db:abgleich` nicht,
weil er Funktionen über Name und Parameterzahl vergleicht; nur der
Abbild-Vergleich sähe die Waise.

**Der Altbestand in prod ist eine einzige Zeile.** Gemessen lesend gegen prod:
ein Kassenabschluss, neun Bons, eine Kasseneröffnung. Neun Bons sind **kein**
Probelauf — der verlangt mindestens dreissig. Es war die Abnahme. Folge: Ein
Vorgabewert `'betrieb'` schriebe rückwirkend eine Behauptung in ein Buch, das
sich nicht mehr berichtigen lässt.

**Der Bestätigungsschritt gibt es schon.** `src/pages/Abschluss.tsx:917` führt
einen Dialog, der die Zahlen im Klartext nennt, bevor gebucht wird. Folge: Der
Anlass kann dort mitgelesen werden, ohne dass ein Handgriff hinzukommt.

## Entscheidungen dieser Sitzung

**E1 — Feste Art und optionale Notiz**, nicht Freitext und nicht ein blosser
Schalter. Freitext ist nicht auswertbar („Probelauf" und „Probe" finden
einander nie); ein Schalter beantwortet nur die heutige Frage und braucht für
jede weitere Unterscheidung eine neue Migration. Die Kombination ist auswertbar
**und** benennbar.

**E2 — Der Altbestand trägt `'unbekannt'`**, und dieser Wert bleibt dauerhaft
der Vorgabewert der Spalte. Der bequeme Weg wäre gewesen, nach der Migration
auf `'betrieb'` umzustellen, damit die Spalte ordentlich aussieht. Aber ein
Vorgabewert ist eine Aussage darüber, was gilt, wenn niemand etwas sagt — und
bei einem unveränderlichen Beleg ist die einzig zulässige solche Aussage
„niemand hat etwas gesagt". Die RPC weist `'unbekannt'` bei neuen Buchungen ab;
der Wert gehört der Vergangenheit.

**E3 — `Betrieb` ist vorausgewählt**, der Abschlussknopf bleibt offen. Der
Normalfall kostet keinen zusätzlichen Handgriff. Der Irrtumsfall — ein
Probelauf, bei dem niemand umstellt — wird nicht durch eine Sperre abgefangen,
sondern dadurch, dass der ohnehin vorhandene Bestätigungsdialog den Anlass
vorliest.

## Datenmodell

```sql
alter table public.kassenabschluss
  add column anlass_art text not null default 'unbekannt'
    constraint kassenabschluss_anlass_art_bekannt
      check (anlass_art in ('betrieb', 'probelauf', 'schulung', 'unbekannt')),
  add column anlass_notiz text
    constraint kassenabschluss_anlass_notiz_nicht_leer
      check (anlass_notiz is null or btrim(anlass_notiz) <> '');
```

Die Bestandszeile trägt danach `'unbekannt'`. Keine Änderung am
Unveränderlichkeitstrigger; beide Spalten sind über den Differenzvergleich
mitgeschützt.

## Der Vertrag

`public.kassenabschluss_buchen` bekommt `p_anlass_art text` und
`p_anlass_notiz text`, also sechs Parameter. Die Fünfer-Signatur wird in
derselben Migration entfernt:

```sql
drop function if exists
  public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid);
```

Zwei Guards, beide mit **SK056** — der nächste freie Code in der
Abschlussgruppe (SK050 bis SK055 sind vergeben):

- `p_anlass_art = 'unbekannt'` wird abgewiesen.
- `p_anlass_notiz` wird abgewiesen, wenn sie nur Leerraum enthält oder länger
  als 120 Zeichen ist.

Beide Sätze sind deutsch und am Tresen verständlich; der Client zeigt sie
unverändert an.

Die Rechte werden wie bei jeder Funktion des Hauses einzeln gesetzt:
`revoke all ... from public, anon`, dann ein gezieltes `grant execute`.
`security definer` mit `set search_path = ''` und vollqualifizierten
Objektnamen — `btrim` bleibt unqualifiziert, weil der Katalog es nicht kennt.

## Oberfläche

**Abschlussmaske.** Eine Auswahl mit drei Möglichkeiten (`Betrieb`
vorausgewählt, `Probelauf`, `Schulung`), darunter eine optionale Zeile für die
Bezeichnung.

**Bestätigungsdialog.** Der Anlass steht bei den Zahlen. Kein zusätzlicher
Handgriff, aber der Irrtum wird einmal vorgelesen.

**Verlauf.** Eine Zeile, deren Anlass nicht `Betrieb` ist, trägt ein knappes
Merkmal — dieselbe Bauform wie das vorhandene „korrigiert" aus F-54,
Ergänzung 1.3. Der volle Anlass samt Bezeichnung steht im Detail.

## Was mitgezogen wird

| Datei | Was |
| --- | --- |
| `spezifikation_scheunenkasse.md` | Der Anlass als Teil des Abschlusses; **SK056** in §7.2 |
| `docs/verfahrensdokumentation.md` | Kapitel 2.2 sagt heute „kein gespeichertes Merkmal" und „Ein solches Feld gibt es heute nicht". Beides wird unwahr und wird berichtigt; die offene Frage bei Zeile 163 ist beantwortet. |
| `docs/verfahrensdokumentation.md` §0.2 | Fassung 0.1.2 |

## Abgrenzung

- **Der Monatsabschluss rechnet weiter alles zusammen.** Ein Probelauf bleibt
  in der Monatssumme. Das Feld ist beschreibend, nicht rechnend. Es rechnen zu
  lassen wäre eine Änderung an F-64 und an dem, was ein Monatsabschluss
  aussagt — eine eigene Entscheidung, nicht diese Etappe.
- Keine Auswertung nach Anlass; F-68 bleibt, wie sie ist.
- Kein nachträgliches Setzen. Der Trigger lässt es nicht zu, und das ist
  richtig so.

## Reihenfolge

Migration vor dem Deploy, nie umgekehrt: `db push` nach dev, `test:db`, dann
prod, dann Merge. Das Feld ist additiv mit Vorgabewert, die laufende Anwendung
bricht also nicht — aber die neue Maske ruft die Sechser-Signatur, und die muss
vor ihr in prod stehen.

## Offen für den Plan

- Wie das Merkmal im Verlauf konkret aussieht (Wortlaut, Platz in der Zeile).
- Ob die Bezeichnung im Verlauf mitläuft oder nur im Detail steht.
- Der Wortlaut der beiden SK056-Sätze.
