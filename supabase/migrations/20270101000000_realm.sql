-- Accounts, progress and meeting places of Eternal Realms.
-- The tables live in a schema the API does not expose. The game reaches them only through the realm_* functions below,
-- which check who is asking. To give a player gold, points, a title or equipment, edit realm.players in the dashboard.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists realm;
revoke all on schema realm from public, anon, authenticated;

create table realm.players (
  id uuid primary key default gen_random_uuid(),
  uname text not null check (uname ~ '^[A-Za-z][A-Za-z0-9_]{2,15}$'),
  -- bcrypt of a key the device derives from the password; the password itself never leaves the device
  pass text not null,
  email text, birthday date,
  created_at timestamptz not null default now(), last_login timestamptz, saved_at timestamptz not null default now(),
  hero text check (hero ~ '^[a-z]{2,20}$'),
  x double precision, y double precision, z double precision, yaw double precision,
  maps text[] not null default '{}',
  -- what the owner of the game grants; the progress of the player is added on top
  title text not null default 'Mortal', point int not null default 0, lv int not null default 1, exp bigint not null default 0, gold bigint not null default 0,
  equipment text[] not null default '{}', pay_equip text[] not null default '{}',
  -- progress sent by the game and checked by realm_save
  items jsonb, journey jsonb, discovery jsonb,
  /* seconds of play seen by the server, gold spent on other heroes */ played numeric not null default 0, paid bigint not null default 0
);
create unique index players_uname on realm.players (lower(uname));
create table realm.sessions (token bytea primary key, player uuid not null references realm.players on delete cascade, expires timestamptz not null);
create index sessions_player on realm.sessions (player);
create table realm.attempts (what text not null, at timestamptz not null default now());
create index attempts_what on realm.attempts (what, at);
create table realm.seats (world text not null, tab text not null, player uuid not null references realm.players on delete cascade, name text not null, came bigint generated always as identity, seen timestamptz not null default now(), primary key (world, tab));
create index seats_player on realm.seats (player);
create table realm.mail (reader text not null, sender text not null, data text not null, at timestamptz not null default now(), primary key (reader, sender));
-- what the server accepts as a reward or a price; the same numbers as src/game/journey.ts, compared by tests/realm.test.ts
create table realm.quests (id text primary key, exp int not null, gold int not null, point int not null default 0, again boolean not null default false);
insert into realm.quests (id, exp, gold, point, again) values
  ('bloom', 40, 60, 1, false), ('drill', 40, 40, 1, false), ('ride', 60, 80, 1, false), ('harvest', 50, 60, 1, false), ('craft', 80, 80, 1, false), ('pavilion', 80, 100, 1, false), ('art', 80, 60, 1, false),
  ('village', 100, 120, 1, false), ('harbor', 100, 120, 1, false), ('sky', 60, 80, 1, false), ('guild', 120, 160, 1, false), ('peak', 200, 300, 3, false), ('herbs', 50, 90, 0, true);
create table realm.prices (id text primary key, gold int not null);
insert into realm.prices (id, gold) values ('stag', 500), ('wolf', 1200), ('roc', 800), ('lion', 1500), ('lizard', 300), ('crane', 600), ('hero', 100000);
alter table realm.players enable row level security; alter table realm.sessions enable row level security; alter table realm.attempts enable row level security; alter table realm.seats enable row level security; alter table realm.mail enable row level security; alter table realm.quests enable row level security; alter table realm.prices enable row level security;

create function realm.often(what text, span interval) returns int language plpgsql volatile set search_path = '' as $$
declare n int; begin
  delete from realm.attempts a where a.at < now() - interval '1 hour';
  insert into realm.attempts (what) values (often.what);
  select count(*) into n from realm.attempts a where a.what = often.what and a.at > now() - span; return n;
end $$;

create function realm.issue(p uuid) returns text language plpgsql volatile set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex'); begin
  delete from realm.sessions s where s.expires < now();
  insert into realm.sessions values (extensions.digest(t, 'sha256'), p, now() + interval '90 days'); return t;
end $$;

create function realm.who(token text) returns uuid language sql stable set search_path = '' as $$
  select s.player from realm.sessions s where s.token = extensions.digest(coalesce(who.token, ''), 'sha256') and s.expires > now() $$;

create function realm.enter(p uuid) returns jsonb language plpgsql volatile set search_path = '' as $$
declare r realm.players; begin
  update realm.players q set last_login = now() where q.id = p returning * into r;
  return jsonb_build_object('name', r.uname, 'hero', coalesce(r.hero, ''), 'at', case when r.x is null then null else jsonb_build_object('x', r.x, 'y', r.y, 'z', r.z, 'yaw', r.yaw) end,
    'unlocked', to_jsonb(r.maps), 'equip', to_jsonb(r.equipment || r.pay_equip), 'stats', jsonb_build_object('title', r.title, 'lv', r.lv, 'exp', r.exp, 'gold', r.gold, 'point', r.point),
    'items', r.items, 'journey', r.journey, 'discovery', r.discovery);
end $$;

create function realm.num(v jsonb, lo numeric, hi numeric) returns numeric language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number' then greatest(lo, least(hi, (v #>> '{}')::numeric)) end $$;
create function realm.words(v jsonb) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct w), '{}') from (select w from jsonb_array_elements_text(case when jsonb_typeof(v) = 'array' then v else '[]'::jsonb end) w where w ~ '^[A-Za-z][A-Za-z0-9 ''_-]{0,39}$' limit 200) q $$;

-- Takes over a saved journey as far as it is possible. Totals are limited, not steps, so saving often gains nothing:
-- gold is what the finished quests pay minus what was bought; quests that repeat and experience are limited by the time played.
-- `paid`: gold already spent on heroes, including the one asked for now. Returns null when the player cannot pay for that.
create function realm.check_journey(was jsonb, want jsonb, granted bigint, played numeric, paid bigint, asks boolean) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  w jsonb := coalesce(was, '{}'); d text[]; o0 text[] := realm.words(w -> 'owned'); o1 text[]; rounds bigint := 10 + floor(played / 120); g bigint; e bigint; pt bigint; more_g bigint; more_e bigint; spent bigint; top bigint;
begin
  select coalesce(array_agg(q.id), '{}'), coalesce(sum(q.gold), 0), coalesce(sum(q.exp), 0), coalesce(sum(q.point), 0) into d, g, e, pt from realm.quests q where not q.again and (q.id = any (realm.words(want -> 'done')) or q.id = any (realm.words(w -> 'done')));
  select coalesce(sum(q.gold), 0), coalesce(sum(q.exp), 0) into more_g, more_e from realm.quests q where q.again;
  top := g + more_g * rounds - paid;
  select coalesce(array_agg(p.id), '{}'), coalesce(sum(p.gold), 0) into o1, spent from realm.prices p where p.id <> 'hero' and (p.id = any (realm.words(want -> 'owned')) or p.id = any (o0));
  if granted + top < spent then -- more than there is gold for: only what was owned before stays
    select coalesce(array_agg(p.id), '{}'), coalesce(sum(p.gold), 0) into o1, spent from realm.prices p where p.id <> 'hero' and p.id = any (o0);
    if asks and granted + top < spent then return null; end if;
  end if;
  return jsonb_build_object(
    'exp', floor(least(coalesce(realm.num(want -> 'exp', 0, 1e12), 0), e + more_e * rounds + 2000 + played * 4)),
    'gold', floor(least(coalesce(realm.num(want -> 'gold', -1e12, 1e12), 0), top - spent)), 'point', floor(least(coalesce(realm.num(want -> 'point', 0, 1e9), 0), pt)),
    'title', left(coalesce(want ->> 'title', ''), 30), 'done', to_jsonb(d), 'owned', to_jsonb(o1), 'made', to_jsonb(realm.words(coalesce(want -> 'made', w -> 'made'))),
    'count', (select coalesce(jsonb_object_agg(q.id, coalesce(realm.num(want -> 'count' -> q.id, 0, 1e6), 0)), '{}') from realm.quests q),
    'land', left(coalesce(want ->> 'land', 'horse'), 20), 'water', left(coalesce(want ->> 'water', 'monitor'), 20), 'air', left(coalesce(want ->> 'air', 'sword'), 20), 'pet', left(coalesce(want ->> 'pet', 'pup'), 20));
end $$;

create function public.realm_register(uname text, key text, email text default '', birthday text default '') returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid; begin
  if coalesce(uname, '') !~ '^[A-Za-z][A-Za-z0-9_]{2,15}$' or coalesce(key, '') !~ '^[A-Za-z0-9_-]{43}$' or coalesce(email, '') !~ '^(|[^[:space:]@]{1,64}@[^[:space:]@]{1,60}\.[^[:space:]@.]{2,20})$' or coalesce(birthday, '') !~ '^(|(19|20)\d\d-[01]\d-[0-3]\d)$' then return '{"error":"bad_request"}'; end if;
  if exists (select 1 from realm.players p where lower(p.uname) = lower(realm_register.uname)) then return '{"error":"taken"}'; end if;
  if realm.often('register', interval '1 hour') > 100 then return '{"error":"wait"}'; end if;
  insert into realm.players (uname, pass, email, birthday) values (realm_register.uname, extensions.crypt(key, extensions.gen_salt('bf', 8)), nullif(realm_register.email, ''), nullif(realm_register.birthday, '')::date) returning players.id into me;
  return jsonb_build_object('token', realm.issue(me), 'player', realm.enter(me));
exception when unique_violation then return '{"error":"taken"}'; when datetime_field_overflow or invalid_datetime_format then return '{"error":"bad_request"}';
end $$;

create function public.realm_login(uname text, key text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare p realm.players; tries text := 'login ' || lower(left(coalesce(uname, ''), 16)); begin
  if coalesce(uname, '') !~ '^[A-Za-z][A-Za-z0-9_]{2,15}$' or coalesce(key, '') !~ '^[A-Za-z0-9_-]{43}$' then return '{"error":"wrong"}'; end if;
  if realm.often(tries, interval '10 minutes') > 10 then return '{"error":"wait"}'; end if;
  select * into p from realm.players q where lower(q.uname) = lower(realm_login.uname);
  if p.id is null or p.pass <> extensions.crypt(key, p.pass) then return '{"error":"wrong"}'; end if;
  delete from realm.attempts a where a.what = tries;
  return jsonb_build_object('token', realm.issue(p.id), 'player', realm.enter(p.id));
end $$;

create function public.realm_logout(token text) returns jsonb language sql volatile security definer set search_path = '' as $$
  delete from realm.sessions s where s.token = extensions.digest(coalesce(realm_logout.token, ''), 'sha256'); select '{"ok":true}'::jsonb $$;

create function public.realm_save(token text, state jsonb) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := realm.who(token); p realm.players; j jsonb; h text := state ->> 'hero'; cost bigint := 0; secs numeric; total numeric; begin
  if me is null then return '{"error":"signed_out"}'; end if;
  if state is null or jsonb_typeof(state) <> 'object' or length(state::text) > 300000 then return '{"error":"bad_request"}'; end if;
  select * into p from realm.players q where q.id = me for update;
  secs := least(300, extract(epoch from now() - p.saved_at)); total := p.played + secs;
  if h !~ '^[a-z]{2,20}$' or h = '' then h := null; end if;
  if h is not null and p.hero is not null and h <> p.hero then select q.gold into cost from realm.prices q where q.id = 'hero'; end if;
  j := realm.check_journey(p.journey, coalesce(state -> 'journey', p.journey, '{}'), p.gold, total, p.paid + cost, cost > 0);
  if j is null then h := p.hero; cost := 0; j := realm.check_journey(p.journey, coalesce(state -> 'journey', p.journey, '{}'), p.gold, total, p.paid, false); end if; -- not enough gold: the hero stays
  update realm.players q set
    hero = coalesce(h, p.hero), journey = j, saved_at = now(), played = total, paid = p.paid + cost,
    x = coalesce(realm.num(state -> 'x', -8000, 8000), p.x), y = coalesce(realm.num(state -> 'y', -500, 4000), p.y), z = coalesce(realm.num(state -> 'z', -8000, 8000), p.z), yaw = coalesce(realm.num(state -> 'yaw', -1000, 1000), p.yaw),
    maps = (select coalesce(array_agg(distinct m), '{}') from unnest(p.maps || realm.words(state -> 'maps')) m), -- a place once found stays found
    items = case when jsonb_typeof(state -> 'items') = 'object' then (select coalesce(jsonb_object_agg(i.key, floor(realm.num(i.value, 0, 999))), '{}') from (select * from jsonb_each(state -> 'items') limit 60) i where i.key ~ '^[a-z]{2,20}$' and jsonb_typeof(i.value) = 'number') else p.items end,
    discovery = coalesce(nullif(state -> 'discovery', 'null'), p.discovery)
  where q.id = me;
  return jsonb_build_object('ok', true, 'hero', coalesce(h, p.hero, ''), 'gold', j -> 'gold', 'exp', j -> 'exp');
end $$;

-- `state`: progress made without a connection, stored before the account is read
create function public.realm_load(token text, state jsonb default null) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := realm.who(token); begin
  if me is null then return '{"error":"signed_out"}'; end if;
  if state is not null and jsonb_typeof(state) = 'object' then perform public.realm_save(token, state); end if;
  return jsonb_build_object('player', realm.enter(me));
end $$;

-- Introduces players in the same world to each other, nothing more: positions and voices never come here.
-- `tab`: one visit of a player; `mail`: connection details for other members, by their tab.
create function public.realm_party(token text, tab text, code text, again boolean default false, leave boolean default false, mail jsonb default '{}') returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := realm.who(token); members jsonb; got jsonb; begin
  if me is null then return '{"error":"signed_out"}'; end if;
  mail := coalesce(mail, '{}');
  if coalesce(tab, '') !~ '^[0-9a-f]{16}$' or coalesce(code, '') !~ '^WORLD[A-HJ-M]$' or jsonb_typeof(mail) <> 'object' or length(mail::text) > 90000 then return '{"error":"bad_request"}'; end if;
  perform pg_advisory_xact_lock(hashtext('world ' || code));
  delete from realm.seats s where s.world = code and s.seen < now() - interval '45 seconds' and s.tab <> realm_party.tab;
  delete from realm.mail m where m.at < now() - interval '2 minutes';
  if leave then delete from realm.seats s where s.world = code and s.tab = realm_party.tab and s.player = me; return '{"ok":true}'; end if;
  if again and exists (select 1 from realm.seats s where s.player = me and s.tab <> realm_party.tab and s.seen > now() - interval '45 seconds') then return '{"error":"moved"}'; end if;
  delete from realm.seats s where s.player = me and (s.tab <> realm_party.tab or s.world <> code); -- the same player on another device gives up the seat
  if exists (select 1 from realm.seats s where s.world = code and s.tab = realm_party.tab and s.player <> me) then return '{"error":"bad_request"}'; end if;
  update realm.seats s set seen = now() where s.world = code and s.tab = realm_party.tab;
  if not found then
    if (select count(*) from realm.seats s where s.world = code) >= 12 then return '{"error":"full"}'; end if;
    insert into realm.seats (world, tab, player, name) select code, realm_party.tab, p.id, p.uname from realm.players p where p.id = me;
  end if;
  insert into realm.mail (reader, sender, data) select s.tab, realm_party.tab, l.value from jsonb_each_text(mail) l join realm.seats s on s.world = code and s.tab = l.key and s.tab <> realm_party.tab where length(l.value) <= 7000
    on conflict (reader, sender) do update set data = excluded.data, at = now();
  with taken as (delete from realm.mail m where m.reader = realm_party.tab and exists (select 1 from realm.seats s where s.world = code and s.tab = m.sender) returning m.sender, m.data)
    select coalesce(jsonb_agg(jsonb_build_object('from', t.sender, 'data', t.data)), '[]') into got from taken t;
  select jsonb_agg(jsonb_build_object('tab', s.tab, 'name', s.name) order by s.came) into members from realm.seats s where s.world = code;
  return jsonb_build_object('code', code, 'members', members, 'mail', got);
end $$;

revoke all on all functions in schema realm from public, anon, authenticated;
revoke all on function public.realm_register, public.realm_login, public.realm_logout, public.realm_save, public.realm_load, public.realm_party from public;
grant execute on function public.realm_register, public.realm_login, public.realm_logout, public.realm_save, public.realm_load, public.realm_party to anon, authenticated;
