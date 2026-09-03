-- ---------------------------------------------------------------------------
-- Kasse: kasseneroeffnung, kassenabschluss, kassenabschluss_zaehlung,
--        kassenabschluss_korrektur, bargeld_bewegung (F-17, F-50 bis F-55).
--
-- Alles Buchungstabellen. Kein Schreibprivileg fuer authenticated; geschrieben
-- wird in Etappe 8 durch security-definer-RPCs mit eigenem Guard.
--
-- Drei Regeln werden hier von Vereinbarungen zu Datenbankregeln:
--
--   ZEITRAEUME UEBERLAPPEN NICHT. Eine Ausschlussbedingung ueber tstzrange
--   verhindert, dass zwei Abschluesse denselben Bon zaehlen. Das ist die
--   Datenbankfassung des Abnahmekriteriums von Etappe 8 — und der Fehler, den
--   sie verhindert, waere sonst unsichtbar: Beide Abschluesse sind einzeln
--   plausibel, nur ihre Summe stimmt nicht mit dem Kassenbuch ueberein.
--
--   Halboffen [von, bis): Ein Abend, der um 02:00 endet, und einer, der um
--   02:00 beginnt, stossen aneinander. Mit geschlossenen Intervallen laege die
--   Sekunde 02:00:00 in beiden, und zwei aufeinanderfolgende Abende waeren
--   nicht buchbar.
--
--   DIE UEBERGABE IST IST MINUS RESTWECHSELGELD (F-51). Als check-Bedingung
--   und nicht als Rechnung im Client: Zwei Umsetzungen derselben Formel
--   driften, und diese hier steht auf einem Beleg, den jemand unterschreibt.
--
--   NIEMAND GEGENZEICHNET SICH SELBST (F-52). Ohne diese Bedingung waere das
--   Vier-Augen-Prinzip eine Frage der Bedienoberflaeche, und eine
--   ausgegraute Auswahl belegt nichts.
--
-- Fehlercodes dieser Migration:
--   SK050  Ist-Bestand passt nicht zum Zaehlprotokoll
-- ---------------------------------------------------------------------------

create type public.bargeld_typ as enum ('einlage', 'entnahme', 'trinkgeld');

comment on type public.bargeld_typ is
  'Bargeldvorgang ohne Warenbezug (F-17). Die Richtung steckt im Typ, nicht '
  'im Vorzeichen des Betrags — ein negativer Betrag waere zweimal dieselbe '
  'Aussage und koennte ihr widersprechen.';

-- Ein Enum und kein Freitext: 'ist' statt 'ist_cent' waere sonst eine
-- gueltige Korrektur, die keine Auswertung je findet (F-53).
create type public.korrektur_feld as enum ('soll_cent', 'ist_cent', 'uebergabe_cent');

comment on type public.korrektur_feld is
  'Welches Feld eines Kassenabschlusses eine Admin-Korrektur betrifft (F-53).';

-- ---------------------------------------------------------------------------
-- kasseneroeffnung (F-55).
--
-- Ohne sie hat der erste Kassenabschluss keinen Vorgaenger, aus dem sich
-- Zeitraumbeginn und Anfangswechselgeld ergeben — sein Sollbestand waere
-- erfunden.
--
-- MEHRERE ZEILEN SIND ERLAUBT, und das ist Absicht. Punkt 5 der offenen Punkte
-- fragt ausdruecklich, ob die Eroeffnung einmalig ist oder sich wiederholt;
-- Fassung 0.5 nimmt einmalig an, entschieden ist es nicht. Eine
-- Einzelzeilenbedingung im Schema wuerde diese offene Frage stillschweigend
-- entscheiden und muesste bei der anderen Antwort wieder abgeraeumt werden.
-- Die Annahme "einmalig" setzt bis dahin die RPC aus Etappe 8 durch, und der
-- Beginn einer Periode ist der SPAETERE von letztem Abschluss und letzter
-- Eroeffnung — eine Formel, die mit beiden Antworten richtig bleibt.
-- ---------------------------------------------------------------------------

create table public.kasseneroeffnung (
  id               uuid        primary key,
  nutzer_id        uuid        not null references public.nutzer_profil (id) on delete restrict,
  eroeffnet_am     timestamptz not null,
  wechselgeld_cent integer     not null,
  erstellt_am      timestamptz not null default now(),

  constraint kasseneroeffnung_wechselgeld_nicht_negativ
    check (wechselgeld_cent >= 0)
);

create index kasseneroeffnung_eroeffnet_am_idx on public.kasseneroeffnung (eroeffnet_am desc);
create index kasseneroeffnung_nutzer_id_idx    on public.kasseneroeffnung (nutzer_id);

comment on table public.kasseneroeffnung is
  'Startpunkt der ersten Kassenperiode (F-55). Mehrere Zeilen sind zugelassen, '
  'weil Punkt 5 der offenen Punkte noch nicht entschieden ist; die Annahme '
  '"einmalig" setzt die RPC aus Etappe 8 durch.';

-- ---------------------------------------------------------------------------
-- kassenabschluss (F-50 bis F-54).
--
-- Kein erstellt_am: abgeschlossen_am IST der Entstehungszeitpunkt.
-- Kein geaendert_am: Der einzige erlaubte nachtraegliche Eingriff ist die
-- Gegenzeichnung (F-52), und den laesst der Unveraenderlichkeitstrigger aus
-- Migration 20260903080000 als benannte Ausnahme durch — nicht diese Spalte.
-- ---------------------------------------------------------------------------

create table public.kassenabschluss (
  id                     uuid        primary key,
  nutzer_id              uuid        not null references public.nutzer_profil (id) on delete restrict,
  -- Optional und auch nachtraeglich moeglich (F-52). Ein fehlender zweiter
  -- Mensch darf den Abschluss nicht blockieren; wie oft das Vier-Augen-Prinzip
  -- tatsaechlich gelebt wird, wertet F-68 aus.
  gegenzeichner_id       uuid        references public.nutzer_profil (id) on delete restrict,
  gegengezeichnet_am     timestamptz,
  zeitraum_von           timestamptz not null,
  zeitraum_bis           timestamptz not null,
  -- Wechselgeld zu Periodenbeginn plus Bargeldumsatz, abzueglich
  -- zurueckgegebenen Geldes, zuzueglich Einlagen und Trinkgeld, abzueglich
  -- Entnahmen (F-50). Rechnet die RPC aus Etappe 8.
  soll_cent              integer     not null,
  -- Summe des Zaehlprotokolls (F-51). Der Trigger unten haelt beides zusammen.
  ist_cent               integer     not null,
  wechselgeld_start_cent integer     not null,
  wechselgeld_rest_cent  integer     not null,
  uebergabe_cent         integer     not null,
  abgeschlossen_am       timestamptz not null default now(),

  constraint kassenabschluss_zeitraum_vorwaerts
    check (zeitraum_bis > zeitraum_von),

  constraint kassenabschluss_wechselgeld_nicht_negativ
    check (wechselgeld_start_cent >= 0 and wechselgeld_rest_cent >= 0),

  -- F-51 als Datenbankregel. Die Uebergabe darf negativ sein: Wenn weniger im
  -- Kasten liegt, als als Wechselgeld dort bleiben soll, wandert nichts in den
  -- Tresor — und die Zahl sagt, wie viel fehlt.
  constraint kassenabschluss_uebergabe_arithmetik
    check (uebergabe_cent = ist_cent - wechselgeld_rest_cent),

  -- Gegenzeichner und Zeitpunkt gehoeren zusammen. Einer ohne den anderen
  -- waere eine halbe Aussage.
  constraint kassenabschluss_gegenzeichnung_vollstaendig
    check ((gegenzeichner_id is null) = (gegengezeichnet_am is null)),

  -- Das Vier-Augen-Prinzip als Bedingung und nicht als ausgegraute Auswahl.
  constraint kassenabschluss_gegenzeichner_ist_zweiter
    check (gegenzeichner_id is distinct from nutzer_id),

  -- Kein Abschluss ueberlappt einen anderen. Halboffen, damit zwei
  -- aufeinanderfolgende Abende an ihrer gemeinsamen Grenze nicht kollidieren.
  --
  -- gist braucht hier keine Erweiterung: Bereichstypen bringen ihre
  -- Operatorklasse mit. btree_gist waere erst noetig, wenn eine
  -- Gleichheitsspalte danebenstuende — etwa bei mehreren Geldkassetten, die
  -- Abschnitt 8 der Spezifikation ausdruecklich ausschliesst.
  constraint kassenabschluss_zeitraeume_ueberlappen_nicht
    exclude using gist (tstzrange(zeitraum_von, zeitraum_bis, '[)') with &&)
);

create index kassenabschluss_nutzer_id_idx        on public.kassenabschluss (nutzer_id);
create index kassenabschluss_gegenzeichner_id_idx on public.kassenabschluss (gegenzeichner_id);
create index kassenabschluss_zeitraum_von_idx     on public.kassenabschluss (zeitraum_von desc);

comment on table public.kassenabschluss is
  'Abschluss und Tresoruebergabe (F-50 bis F-54). Unveraenderlich; die einzige '
  'Ausnahme ist die nachtraegliche Gegenzeichnung (F-52), die der '
  'Unveraenderlichkeitstrigger als benannte Ausnahme durchlaesst.';

comment on constraint kassenabschluss_zeitraeume_ueberlappen_nicht on public.kassenabschluss is
  'Kein Bon zaehlt in zwei Abschluessen. Der Fehler waere sonst unsichtbar: '
  'Beide Abschluesse sind einzeln plausibel.';

-- ---------------------------------------------------------------------------
-- kassenabschluss_zaehlung — das Zaehlprotokoll (F-51).
-- ---------------------------------------------------------------------------

create table public.kassenabschluss_zaehlung (
  id                 uuid        primary key default gen_random_uuid(),
  kassenabschluss_id uuid        not null references public.kassenabschluss (id) on delete restrict,
  stueckelung_cent   integer     not null,
  anzahl             integer     not null,
  erstellt_am        timestamptz not null default now(),

  -- Die Stueckelungen des Euro, ausgeschrieben. Eine blosse Bedingung
  -- "> 0" liesse 250 durch — jemand haette "2,50" als Stueckelung verstanden,
  -- und die Zaehlung ergaebe eine plausible, falsche Summe. Der 500er ist
  -- dabei, obwohl er nicht mehr ausgegeben wird: Er ist gesetzliches
  -- Zahlungsmittel und koennte im Kasten liegen.
  constraint kassenabschluss_zaehlung_stueckelung_gibt_es
    check (stueckelung_cent in (1, 2, 5, 10, 20, 50, 100, 200,
                                500, 1000, 2000, 5000, 10000, 20000, 50000)),

  -- 0 ist erlaubt: "von den Zwanzigern keiner" ist eine Aussage, und die
  -- Zaehlliste fuehrt alle Stueckelungen.
  constraint kassenabschluss_zaehlung_anzahl_nicht_negativ
    check (anzahl >= 0)
);

-- Jede Stueckelung hoechstens einmal je Abschluss; zwei Zeilen waeren beim
-- Nachzaehlen nicht auffindbar und summierten sich still.
create unique index kassenabschluss_zaehlung_eindeutig
  on public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent);

-- ---------------------------------------------------------------------------
-- kassenabschluss_korrektur (F-53).
--
-- Der Admin korrigiert NICHT durch Aendern, sondern durch einen zusaetzlichen
-- Eintrag mit Pflichtbegruendung. Der urspruengliche Abschluss bleibt daneben
-- lesbar; die Auswertung zeigt den korrigierten Stand ueber eine Sicht.
-- ---------------------------------------------------------------------------

create table public.kassenabschluss_korrektur (
  id                 uuid                 primary key,
  kassenabschluss_id uuid                 not null references public.kassenabschluss (id) on delete restrict,
  nutzer_id          uuid                 not null references public.nutzer_profil (id) on delete restrict,
  feld               public.korrektur_feld not null,
  wert_cent          integer              not null,
  begruendung        text                 not null,
  erstellt_am        timestamptz          not null default now(),

  -- Zehn Zeichen sind keine Huerde, sondern die Untergrenze dafuer, dass
  -- ueberhaupt ein Satz dasteht. "passt" oder "ok" erklaeren einem Pruefer
  -- nichts, und eine Korrektur ohne Erklaerung ist genau der Vorgang, den F-53
  -- dokumentieren will.
  constraint kassenabschluss_korrektur_begruendung_gefuellt
    check (length(btrim(begruendung)) >= 10 and length(begruendung) <= 1000)
);

create index kassenabschluss_korrektur_abschluss_idx
  on public.kassenabschluss_korrektur (kassenabschluss_id);
create index kassenabschluss_korrektur_nutzer_id_idx
  on public.kassenabschluss_korrektur (nutzer_id);

-- ---------------------------------------------------------------------------
-- bargeld_bewegung (F-17).
--
-- Ohne sie saehe jede Einlage, Entnahme und jedes Trinkgeld am Ende des Abends
-- wie eine unerklaerte Differenz aus.
--
-- gebucht_am ist zugleich Ereignis- und Serverzeit: Anders als beim Bon gibt
-- es hier keinen Offlinepuffer, der die beiden auseinanderzoege. Eine zweite
-- Spalte truege denselben Wert und die unbeantwortbare Frage, welche gilt.
-- ---------------------------------------------------------------------------

create table public.bargeld_bewegung (
  id          uuid              primary key,
  typ         public.bargeld_typ not null,
  betrag_cent integer           not null,
  nutzer_id   uuid              not null references public.nutzer_profil (id) on delete restrict,
  kommentar   text,
  gebucht_am  timestamptz       not null default now(),

  -- Immer positiv. Die Richtung traegt der Typ; ein Vorzeichen daneben waere
  -- dieselbe Aussage ein zweites Mal und koennte ihr widersprechen.
  constraint bargeld_bewegung_betrag_positiv
    check (betrag_cent > 0),

  constraint bargeld_bewegung_kommentar_laenge
    check (kommentar is null or length(kommentar) <= 500),

  -- Eine ENTNAHME wird erklaert. Sie ist der einzige Vorgang, bei dem Geld den
  -- Kasten verlaesst, ohne dass eine Ware dagegensteht — genau die Buchung,
  -- die ein Pruefer als erste ansieht. Einlage und Trinkgeld erklaeren sich
  -- von selbst.
  constraint bargeld_bewegung_entnahme_begruendet
    check (typ <> 'entnahme'
           or (kommentar is not null and length(btrim(kommentar)) >= 3))
);

create index bargeld_bewegung_gebucht_am_idx on public.bargeld_bewegung (gebucht_am);
create index bargeld_bewegung_nutzer_id_idx  on public.bargeld_bewegung (nutzer_id);

comment on table public.bargeld_bewegung is
  'Einlage, Entnahme und Trinkgeld (F-17). Gehen in den Sollbestand des '
  'Kassenabschlusses ein (F-50).';

-- ---------------------------------------------------------------------------
-- Das Ist passt zum Zaehlprotokoll (F-51).
--
-- Dieselbe Bauform wie bei Bon und Wareneingang: aufgeschoben, weil der
-- Abschluss vor seinen Zaehlzeilen entsteht, und security definer, damit der
-- Trigger die wahre Summe sieht.
--
-- Ein Ist von 0 ohne eine einzige Zaehlzeile besteht die Pruefung — der leere
-- Kasten ist eine gueltige Zaehlung. Was NICHT durchkommt, ist ein Ist von
-- 50 Euro ohne Beleg dafuer, und das ist der Fall, um den es geht.
-- ---------------------------------------------------------------------------

create or replace function private.pruefe_kassenabschluss_ist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ziel_id uuid;
  soll    integer;
  summe   bigint;
begin
  if tg_table_name = 'kassenabschluss' then
    ziel_id := new.id;
  else
    ziel_id := new.kassenabschluss_id;
  end if;

  select k.ist_cent into soll from public.kassenabschluss k where k.id = ziel_id;
  if not found then
    return null;
  end if;

  select coalesce(sum(z.stueckelung_cent::bigint * z.anzahl), 0)
    into summe
    from public.kassenabschluss_zaehlung z
   where z.kassenabschluss_id = ziel_id;

  if summe <> soll then
    raise exception 'Der gezählte Ist-Bestand (%) passt nicht zum Zählprotokoll (%). Bitte die Stückelung prüfen.',
                    soll, summe
      using errcode = 'SK050';
  end if;

  return null;
end;
$$;

comment on function private.pruefe_kassenabschluss_ist() is
  'Aufgeschobene Pruefung: ist_cent ist die Summe des Zaehlprotokolls (F-51).';

revoke all on function private.pruefe_kassenabschluss_ist() from public, anon, authenticated;

create constraint trigger kassenabschluss_ist_stimmt
  after insert on public.kassenabschluss
  deferrable initially deferred
  for each row execute function private.pruefe_kassenabschluss_ist();

create constraint trigger kassenabschluss_zaehlung_ist_stimmt
  after insert on public.kassenabschluss_zaehlung
  deferrable initially deferred
  for each row execute function private.pruefe_kassenabschluss_ist();

-- ---------------------------------------------------------------------------
-- Privilegien und RLS
-- ---------------------------------------------------------------------------

revoke all on table public.kasseneroeffnung          from anon, authenticated;
revoke all on table public.kassenabschluss           from anon, authenticated;
revoke all on table public.kassenabschluss_zaehlung  from anon, authenticated;
revoke all on table public.kassenabschluss_korrektur from anon, authenticated;
revoke all on table public.bargeld_bewegung          from anon, authenticated;

grant select (id, nutzer_id, eroeffnet_am, wechselgeld_cent, erstellt_am)
  on table public.kasseneroeffnung to authenticated;

grant select (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am,
              zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
              wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
              abgeschlossen_am)
  on table public.kassenabschluss to authenticated;

grant select (id, kassenabschluss_id, stueckelung_cent, anzahl, erstellt_am)
  on table public.kassenabschluss_zaehlung to authenticated;

grant select (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
  on table public.kassenabschluss_korrektur to authenticated;

grant select (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am)
  on table public.bargeld_bewegung to authenticated;

alter table public.kasseneroeffnung          enable row level security;
alter table public.kassenabschluss           enable row level security;
alter table public.kassenabschluss_zaehlung  enable row level security;
alter table public.kassenabschluss_korrektur enable row level security;
alter table public.bargeld_bewegung          enable row level security;

-- ---------------------------------------------------------------------------
-- Lesepolicies.
--
-- Kasseneroeffnung und Bargeldvorgaenge sieht JEDER mit gueltigem Profil. Es
-- ist genau EINE Geldkassette (Abschnitt 8), und wer an ihr steht, muss
-- wissen, was hineingelegt und entnommen wurde — sonst zaehlt er gegen eine
-- Zahl, deren Zustandekommen er nicht kennt. Das ist kein Auswertungsdatum,
-- sondern die Bedienung.
--
-- Den Abschluss sieht, wer ihn gemacht oder gegengezeichnet hat, und ausserdem
-- Verwalter und Admin (F-54). Der VERLAUF aller Abschluesse ist eine
-- Auswertung; der eigene Abschluss ist es nicht.
-- ---------------------------------------------------------------------------

create policy kasseneroeffnung_lesen on public.kasseneroeffnung
  for select to authenticated
  using ((select private.aktuelle_rolle()) is not null);

create policy bargeld_bewegung_lesen on public.bargeld_bewegung
  for select to authenticated
  using ((select private.aktuelle_rolle()) is not null);

create policy kassenabschluss_lesen on public.kassenabschluss
  for select to authenticated
  using (
    (select private.aktuelle_rolle()) >= 'verwalter'
    or nutzer_id        = (select private.aktuelles_profil_id())
    or gegenzeichner_id = (select private.aktuelles_profil_id())
  );

-- Zaehlprotokoll und Korrektur folgen der Sichtbarkeit ihres Abschlusses —
-- woertlich, ueber einen Unterausdruck, der public.kassenabschluss mit den
-- Rechten des Aufrufers liest. Eine abgeschriebene Kopie der Bedingung koennte
-- auseinanderlaufen, dieser Ausdruck nicht.
create policy kassenabschluss_zaehlung_lesen on public.kassenabschluss_zaehlung
  for select to authenticated
  using (exists (select 1 from public.kassenabschluss k where k.id = kassenabschluss_id));

create policy kassenabschluss_korrektur_lesen on public.kassenabschluss_korrektur
  for select to authenticated
  using (exists (select 1 from public.kassenabschluss k where k.id = kassenabschluss_id));

comment on policy kasseneroeffnung_lesen on public.kasseneroeffnung is
  'Jeder mit gueltigem Profil. Es gibt eine Geldkassette; wer an ihr zaehlt, '
  'muss ihren Anfangsbestand kennen.';
