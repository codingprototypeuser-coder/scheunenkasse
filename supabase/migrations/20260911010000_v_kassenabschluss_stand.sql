-- ---------------------------------------------------------------------------
-- v_kassenabschluss_stand (F-53, Etappe 8) — der korrigierte Stand eines
-- Kassenabschlusses.
--
-- WARUM EINE SICHT UND KEINE RECHNUNG IM BROWSER. Der Tabellenkommentar von
-- kassenabschluss_korrektur verspricht sie seit Etappe 3 woertlich. Die Regel
-- "die juengste Korrektur je Feld gilt" ist eine Regel und keine Anzeige; im
-- Client umgesetzt gaebe es sie ein zweites Mal, sobald der Monatsabschluss
-- (F-64) sie braucht.
--
-- security_invoker: ohne das Attribut liefe sie mit den Rechten ihres
-- Eigentuemers und umginge RLS still — jeder Benutzer saehe jeden Abschluss.
--
-- SIE BRAUCHT KEINEN ROLLEN-GUARD IM WHERE, anders als v_bestand_kontrolle.
-- Dort war er noetig, weil ein Left Join ueber eine unsichtbare Tabelle eine
-- FALSCHE Zahl ergeben haette. Hier kann das nicht passieren:
-- kassenabschluss_korrektur_lesen folgt der Sichtbarkeit ihres Abschlusses
-- WOERTLICH (Unterausdruck auf public.kassenabschluss). Wer einen Abschluss
-- ueberhaupt sieht, sieht damit ALLE seine Korrekturzeilen — ein halb
-- gefilterter Korrekturbestand, auf dem die Aufloesung falsch rechnete, ist
-- ausgeschlossen.
--
-- KEINE NAMEN. Ein Join auf nutzer_profil verloere unter security_invoker
-- still jede Zeile, deren Person nicht der Aufrufer ist — die einzige Policy
-- dort ist nutzer_profil_eigenes_lesen. Wer Namen braucht, ruft
-- public.abschluss_beteiligte.
--
-- DIE SPALTEN …_korrigiert_cent TRAGEN OHNE KORREKTUR DEN URSPRUNGSWERT. Ein
-- null dort waere ein zweiter Fall, den jede Anzeige einzeln behandeln muesste.
-- ---------------------------------------------------------------------------

create view public.v_kassenabschluss_stand
with (security_invoker = true) as
with juengste as (
  -- distinct on plus die zweistufige Ordnung: erstellt_am desc entscheidet,
  -- id desc ist die Zusicherung, dass es auch bei gleichem Stempel EINE
  -- Antwort gibt und nicht zwei.
  select distinct on (k.kassenabschluss_id, k.feld)
         k.kassenabschluss_id,
         k.feld,
         k.wert_cent
    from public.kassenabschluss_korrektur k
   order by k.kassenabschluss_id, k.feld, k.erstellt_am desc, k.id desc
)
select a.id,
       a.nutzer_id,
       a.gegenzeichner_id,
       a.gegengezeichnet_am,
       a.zeitraum_von,
       a.zeitraum_bis,
       a.abgeschlossen_am,
       a.wechselgeld_start_cent,
       a.wechselgeld_rest_cent,
       a.soll_cent,
       a.ist_cent,
       a.uebergabe_cent,
       a.ist_cent - a.soll_cent                    as differenz_cent,
       coalesce(js.wert_cent, a.soll_cent)         as soll_korrigiert_cent,
       coalesce(ji.wert_cent, a.ist_cent)          as ist_korrigiert_cent,
       coalesce(ju.wert_cent, a.uebergabe_cent)    as uebergabe_korrigiert_cent,
       coalesce(ji.wert_cent, a.ist_cent)
         - coalesce(js.wert_cent, a.soll_cent)     as differenz_korrigiert_cent,
       (js.wert_cent is not null
        or ji.wert_cent is not null
        or ju.wert_cent is not null)               as korrigiert
  from public.kassenabschluss a
  left join juengste js
    on js.kassenabschluss_id = a.id and js.feld = 'soll_cent'
  left join juengste ji
    on ji.kassenabschluss_id = a.id and ji.feld = 'ist_cent'
  left join juengste ju
    on ju.kassenabschluss_id = a.id and ju.feld = 'uebergabe_cent';

comment on view public.v_kassenabschluss_stand is
  'Der korrigierte Stand eines Kassenabschlusses (F-53): je Feld die juengste '
  'Korrektur, sonst der Ursprungswert. Traegt keine Namen — dafuer gibt es '
  'public.abschluss_beteiligte.';

-- Eine Sicht erbt keine Rechte. Die Tabellenrechte auf kassenabschluss sind
-- spaltenweise vergeben; hier genuegt select, weil die Sicht nur liest.
grant select on public.v_kassenabschluss_stand to authenticated;
