-- ---------------------------------------------------------------------------
-- Konten in der Anwendung anlegen (Etappe 15, F-02): public.nutzer_anlegen.
--
-- TEIL 1 IST EIN WAECHTER UEBER FREMDES GEBIET. auth.users und
-- auth.identities gehoeren GoTrue und werden von Supabase migriert. Diese
-- Etappe schreibt hinein — das ist das eine benannte Restrisiko des Entwurfs
-- (R1/R6). Aendert ein Upgrade die Zeilenform, soll test:db rot werden und
-- nicht der Tresen: Ein fehlendes '' in einer Token-Spalte faellt sonst erst
-- auf, wenn sich jemand anmelden will, und dann als 500 ohne Satz.
--
-- DIE GRENZE, EHRLICH BENANNT: npm run test:db laeuft von Hand (db-tests.yml,
-- workflow_dispatch — kein Cron, weil das Dev-Projekt pausieren darf, N-12).
-- Ein Upgrade zwischen zwei Laeufen faellt erst beim naechsten Lauf auf.
--
-- collate "C" ist Absicht: Ohne Angabe haengt die Reihenfolge an der
-- Datenbankkollation, und die Zusicherung waere in einem anderen Projekt rot,
-- ohne dass sich etwas geaendert haette.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- ---------------------------------------------------------------------------
-- (1) Die Zeilenform von auth.* — der Waechter gegen das GoTrue-Upgrade (R6)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select string_agg(a.attname, ',' order by a.attname collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'users'
      and a.attnum > 0 and not a.attisdropped),
  'aud,banned_until,confirmation_sent_at,confirmation_token,confirmed_at,'
  || 'created_at,deleted_at,email,email_change,email_change_confirm_status,'
  || 'email_change_sent_at,email_change_token_current,email_change_token_new,'
  || 'email_confirmed_at,encrypted_password,id,instance_id,invited_at,'
  || 'is_anonymous,is_sso_user,is_super_admin,last_sign_in_at,phone,'
  || 'phone_change,phone_change_sent_at,phone_change_token,phone_confirmed_at,'
  || 'raw_app_meta_data,raw_user_meta_data,reauthentication_sent_at,'
  || 'reauthentication_token,recovery_sent_at,recovery_token,role,updated_at',
  'auth.users traegt genau die 35 Spalten, nach denen nutzer_anlegen schreibt');

insert into tap (zeile) select is(
  (select string_agg(a.attname, ',' order by a.attname collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'identities'
      and a.attnum > 0 and not a.attisdropped),
  'created_at,email,id,identity_data,last_sign_in_at,provider,provider_id,'
  || 'updated_at,user_id',
  'auth.identities traegt genau die neun Spalten der Vorlage');

-- Erzeugte Spalten: wer sie ins insert aufnimmt, bekommt 428C9. Dass es genau
-- DIESE zwei sind, ist die Aussage — eine dritte waere eine neue Falle.
insert into tap (zeile) select is(
  (select string_agg(c.relname || '.' || a.attname, ',' order by (c.relname || '.' || a.attname) collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname in ('users', 'identities')
      and a.attgenerated <> ''),
  'identities.email,users.confirmed_at',
  'genau zwei erzeugte Spalten — sie duerfen nicht geschrieben werden');

-- VIER, NICHT ACHT. Am 17.09.2026 gemessen: confirmation_token, recovery_token,
-- email_change und email_change_token_new haben GAR KEINE Vorgabe; dort steht
-- '' nur, weil das Dashboard es hineinschreibt. Wer sich auf die Vorgabe
-- verlaesst, schreibt vier NULL — und GoTrue liest sie in Go als string.
-- Dass die angelegte Zeile in ALLEN ACHT '' traegt, sichert Teil 3 zu.
insert into tap (zeile) select is(
  (select string_agg(a.attname, ',' order by a.attname collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
     join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where n.nspname = 'auth' and c.relname = 'users'
      and pg_get_expr(d.adbin, d.adrelid) = '''''::character varying'),
  'email_change_token_current,phone_change,phone_change_token,reauthentication_token',
  'genau vier Spalten tragen die Vorgabe '''' — die anderen vier schreibt die Funktion selbst');

-- Der Index, der die Dublette NICHT faengt (R5). Steht er eines Tages auf
-- lower(email), darf die eigene Pruefung in nutzer_anlegen verschwinden — und
-- dann soll jemand daran erinnert werden.
insert into tap (zeile) select is(
  (select indexdef from pg_indexes
    where schemaname = 'auth' and tablename = 'users' and indexname = 'users_email_partial_key'),
  'CREATE UNIQUE INDEX users_email_partial_key ON auth.users USING btree (email) WHERE (is_sso_user = false)',
  'users_email_partial_key steht auf email, nicht auf lower(email) — daher die eigene Dublettenpruefung');

-- Der Trigger, der das Profil anlegt (F-02). Ohne ihn haette ein frisch
-- angelegtes Konto keine Rolle, und nutzer_anlegen liefe ins Leere.
insert into tap (zeile) select has_trigger('auth', 'users', 'nutzer_profil_anlegen',
  'der F-02-Trigger auf auth.users steht — nutzer_anlegen baut darauf');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
