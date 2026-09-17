-- ---------------------------------------------------------------------------
-- Der Anlass eines Kassenabschlusses
--
-- Bis heute trug ein Probelauf KEIN gespeichertes Merkmal; er war nur an
-- seinem eigenen Abschluss sieben Tage vor einer Veranstaltung und an der
-- Bondichte erkennbar. Die Verfahrensdokumentation hat die Frage selbst
-- gestellt (Kapitel 2.2); diese Migration beantwortet sie.
--
-- DER VORGABEWERT BLEIBT DAUERHAFT 'unbekannt' und wird NICHT nach der
-- Migration auf 'betrieb' umgestellt. Ein Vorgabewert ist eine Aussage
-- darueber, was gilt, wenn niemand etwas sagt — und bei einem
-- unveraenderlichen Beleg ist die einzig zulaessige solche Aussage, dass
-- niemand etwas gesagt hat. Die eine Bestandszeile in prod (gemessen am
-- 17.09.2026: ein Abschluss, neun Bons, also die Abnahme und kein Probelauf)
-- traegt danach 'unbekannt' — was wahr ist.
--
-- KEINE AENDERUNG AM UNVERAENDERLICHKEITSTRIGGER. Die Weisse Liste fuer die
-- nachtraegliche Gegenzeichnung ist ein jsonb-Differenzvergleich und keine
-- Spaltenliste; beide neuen Spalten sind damit automatisch mitgeschuetzt.
-- 080_unveraenderlichkeit.sql haelt das fest und misst es nach.
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss
  add column anlass_art text not null default 'unbekannt'
    constraint kassenabschluss_anlass_art_bekannt
      check (anlass_art in ('betrieb', 'probelauf', 'schulung', 'unbekannt')),
  add column anlass_notiz text
    constraint kassenabschluss_anlass_notiz_brauchbar
      check (anlass_notiz is null
             or (btrim(anlass_notiz) <> '' and pg_catalog.length(anlass_notiz) <= 120));

comment on column public.kassenabschluss.anlass_art is
  'Wozu dieser Abschluss gehoert: betrieb, probelauf, schulung — oder '
  'unbekannt fuer Zeilen aus der Zeit vor dieser Spalte. Wird beim Buchen '
  'gesetzt und ist danach unveraenderlich.';

comment on column public.kassenabschluss.anlass_notiz is
  'Freie Bezeichnung der Veranstaltung, etwa "Sommerfest 2026". Optional.';

-- DIE RECHTE SIND SPALTENWEISE VERGEBEN (20260903050000_kasse.sql). Ohne diese
-- Zeile ist die Spalte fuer authenticated nicht lesbar, und
-- v_kassenabschluss_stand faellt unter security_invoker in 42501 — zur
-- Laufzeit in prod und nicht beim Anlegen.
grant select (anlass_art, anlass_notiz)
  on table public.kassenabschluss to authenticated;

-- Die Sicht wird neu gebaut, weil ein create or replace view keine Spalte in
-- der Mitte einfuegen kann. Der Rumpf ist unveraendert aus
-- 20260911010000_v_kassenabschluss_stand.sql uebernommen, ergaenzt um die
-- beiden Spalten.
drop view public.v_kassenabschluss_stand;

create view public.v_kassenabschluss_stand
with (security_invoker = true) as
with juengste as (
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
       a.anlass_art,
       a.anlass_notiz,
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

-- Eine Sicht erbt keine Rechte, auch nicht die der abgeloesten gleichen
-- Namens. Das drop oben hat sie mitgenommen.
grant select on public.v_kassenabschluss_stand to authenticated;
