-- CrankHog community, part two: fixes from review (December 2026). Runs after
-- *_community_profiles.sql, which is already on the hosted project and never
-- changes. Every function the app calls keeps its signature, so the app works
-- the same before and after this runs.
--
-- - The crew board only adds up the windows it shows (this week, this month,
--   the crew's journey), and crew-mates who aren't friends are counted over
--   the whole UTC week or month, so nobody can narrow a window down to one of
--   their rides. A crew's journey starts by the database's clock.
-- - A rider kept apart from either duellist no longer sees their duel through
--   a friend they share.
-- - A report holds back a custom coach's name on a profile card (and the
--   year in review, which has ride titles in it) along with the race, the
--   moderator sees the coach's name, and taking a rider down strips both.
-- - A crew name the moderator took down stays down: the owner can't rename
--   it (its report now stays "removed", a challenge's too, and both show
--   again under the plain name). A rider can report something again once
--   the moderator has decided, if it has changed since.
-- - A gifted workout's report shows the moderator the workout file itself
--   (its description and cues are what the friend's ride shows).
-- - Limits: a duel is for this week or next and runs a whole week, one at
--   a time between two riders, ten a day; ten challenges and ten crews a day,
--   however many are deleted; sixty invitations a day to each; a custom
--   challenge ends in the future. A refused duel, cheer or sent workout says
--   why, rather than failing row-level security (which the app reads as
--   being signed out), and cheers and workouts are counted by the database's
--   clock, not the sender's.
-- - Riders read only their own profiles row. Friends come through the
--   functions (my_friends, rider_profile, friends_now), which hide what a
--   report holds back; reading the table straight got round that.
--
-- Once, as it runs: a crew journey starting in the future starts now, and a
-- duel waiting for an answer outside this week or next is dropped.

-- The crew board ------------------------------------------------------------------------

/**
 * As before, but only over the windows the board shows: this week or this
 * month (from local midnight in any time zone, and going on now), or since
 * the crew set off on its journey. The rider asking and their friends are
 * counted over that exact window: friends see those rides in the feed anyway.
 * Crew-mates who aren't friends are counted over the whole UTC week or month
 * the window stands for, or from the journey's start to now, so asking in
 * another time zone, or for a narrower window, can't single out one of their
 * rides afterwards. Anything else is refused. Riders asked in and not joined
 * count nothing.
 */
create or replace function public.crew_board(p_crew uuid, p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, display_name text, photo text, status text, rides integer, distance_m double precision, moving_s double precision, kj double precision, tss double precision, climb_m double precision)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  journey_at timestamptz;
  span interval := p_to - p_from;
  anchor timestamp;
  even_from timestamptz;
  even_to timestamptz;
begin
  if me is null or not public.in_crew(p_crew, me) then
    return;
  end if;
  select c.journey_started_at into journey_at from public.crews c where c.id = p_crew;
  if journey_at is not null and abs(extract(epoch from p_from - journey_at)) < 1 and p_to >= now() - interval '1 hour' then
    -- since the crew set off (always the database's clock: crews_before_update), to now
    even_from := journey_at;
    even_to := 'infinity';
  elsif span between interval '7 days' - interval '2 hours' and interval '7 days' + interval '2 hours' then
    -- a week from Monday 00:00 somewhere between UTC-12 and UTC+14
    anchor := date_trunc('week', (p_from + interval '14 hours') at time zone 'UTC');
    if (anchor at time zone 'UTC') < p_from - interval '12 hours' then
      raise exception 'The crew board adds up this week, this month or the crew''s journey.' using errcode = '22023';
    end if;
    even_from := anchor at time zone 'UTC';
    even_to := (anchor + interval '7 days') at time zone 'UTC';
  elsif span between interval '28 days' - interval '2 hours' and interval '31 days' + interval '2 hours' then
    -- a month from the 1st, 00:00, the same way
    anchor := date_trunc('month', (p_from + interval '14 hours') at time zone 'UTC');
    if (anchor at time zone 'UTC') < p_from - interval '12 hours' then
      raise exception 'The crew board adds up this week, this month or the crew''s journey.' using errcode = '22023';
    end if;
    even_from := anchor at time zone 'UTC';
    even_to := (anchor + interval '1 month') at time zone 'UTC';
  else
    raise exception 'The crew board adds up this week, this month or the crew''s journey.' using errcode = '22023';
  end if;
  -- the week or month going on now (a day either way, for a clock that's out)
  if p_from > now() + interval '1 day' or p_to < now() - interval '1 day' then
    raise exception 'The crew board adds up this week, this month or the crew''s journey.' using errcode = '22023';
  end if;

  -- a rider asked in and not joined yet counts nothing, as on a challenge's board
  return query
    select m.user_id,
           case when m.user_id <> me and public.held_back('rider', m.user_id) then 'Rider' else p.display_name end,
           case when m.user_id <> me and public.held_back('rider', m.user_id) then null else p.photo end,
           m.status,
           case when m.status = 'member' then public.ride_total(m.user_id, 'rides', w.f, w.t)::int else 0 end,
           case when m.status = 'member' then public.ride_total(m.user_id, 'distance', w.f, w.t) else 0 end,
           case when m.status = 'member' then public.ride_total(m.user_id, 'time', w.f, w.t) else 0 end,
           case when m.status = 'member' then public.ride_total(m.user_id, 'kj', w.f, w.t) else 0 end,
           case when m.status = 'member' then public.ride_total(m.user_id, 'tss', w.f, w.t) else 0 end,
           case when m.status = 'member' then public.ride_total(m.user_id, 'climb', w.f, w.t) else 0 end
    from public.crew_members m
    join public.profiles p on p.user_id = m.user_id
    cross join lateral (
      select case when m.user_id = me or public.are_friends(me, m.user_id) then p_from else even_from end as f,
             case when m.user_id = me or public.are_friends(me, m.user_id) then p_to else even_to end as t
    ) w
    where m.crew_id = p_crew
      and not public.is_banned(m.user_id)
      and (m.user_id = me or not public.kept_apart(me, m.user_id))
    order by m.status desc, p.display_name;
end $$;

-- Crews: the journey's start, and a name that was taken down ------------------------------

/**
 * A crew's journey starts when it's set, by the database's clock: a start in
 * the past would let the board count any window. A name the moderator took
 * down can't be changed (dismissing the report allows it again).
 */
create function public.crews_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.journey_started_at is distinct from old.journey_started_at then
    new.journey_started_at := case when new.journey_started_at is null then null else now() end;
  end if;
  if new.name is distinct from old.name
     and exists (select 1 from public.reports r where r.kind = 'crew' and r.target_id = old.id and r.status = 'removed') then
    -- not 42501, which the app reads as being signed out
    raise exception 'This crew''s name was taken down for breaking the Community terms, so it stays Crew.';
  end if;
  return new;
end $$;

create trigger crankhog_crew_update
  before update on public.crews
  for each row execute function public.crews_before_update();

-- once: a journey set off in the future (before the trigger) starts now
update public.crews set journey_started_at = now() where journey_started_at > now();

-- a crew or challenge whose name was taken down shows again, as "Crew" or "Challenge" (my_crews and
-- my_challenges name it so while any report holds it back), now that its report stays "removed"
drop policy crews_read on public.crews;
create policy crews_read on public.crews for select to authenticated
  using (
    owner = (select auth.uid())
    or (public.in_crew(id, (select auth.uid()), true) and not public.under_review('crew', id))
  );
drop policy custom_challenges_read on public.custom_challenges;
create policy custom_challenges_read on public.custom_challenges for select to authenticated
  using (
    owner = (select auth.uid())
    or (public.in_challenge(id, (select auth.uid()), true) and not public.under_review('challenge', id))
  );

-- the owner renames a crew or sets its journey; nothing else about it changes from the app
revoke all on public.crews from authenticated;
grant select, delete on public.crews to authenticated;
grant update (name, journey_course, journey_started_at) on public.crews to authenticated;

-- Duels ---------------------------------------------------------------------------------

-- the two riders, and a friend of either who isn't kept apart from either of them
drop policy duels_read on public.duels;
create policy duels_read on public.duels for select to authenticated
  using (
    (select auth.uid()) in (challenger, opponent) and not public.kept_apart(challenger, opponent)
    or (
      status = 'accepted'
      and (public.are_friends((select auth.uid()), challenger) or public.are_friends((select auth.uid()), opponent))
      and not public.kept_apart((select auth.uid()), challenger)
      and not public.kept_apart((select auth.uid()), opponent)
    )
  );

/** As before, and never to a rider kept apart from either duellist. */
create or replace function public.duel_scores(p_ids uuid[])
returns table (id uuid, challenger_total double precision, opponent_total double precision)
language sql stable security definer set search_path = '' as $$
  select d.id,
         public.ride_total(d.challenger, d.metric, d.starts_at, d.ends_at),
         public.ride_total(d.opponent, d.metric, d.starts_at, d.ends_at)
  from public.duels d
  where d.id = any (p_ids) and d.status = 'accepted'
    and (
      (select auth.uid()) in (d.challenger, d.opponent) and not public.kept_apart(d.challenger, d.opponent)
      or (
        (public.are_friends((select auth.uid()), d.challenger) or public.are_friends((select auth.uid()), d.opponent))
        and not public.kept_apart((select auth.uid()), d.challenger)
        and not public.kept_apart((select auth.uid()), d.opponent)
      )
    )
$$;

/**
 * True while a duel between two riders waits for an answer and its week isn't
 * over. Like kept_apart, it answers only about pairs that include the rider asking.
 */
create function public.duel_waiting(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) in (a, b) and exists (
    select 1 from public.duels d
    where d.status = 'pending' and d.ends_at > now()
      and least(d.challenger, d.opponent) = least(a, b) and greatest(d.challenger, d.opponent) = greatest(a, b)
  )
$$;

-- this week's duel or next week's, never one months away, and one waiting for an answer at a time
drop policy duels_start on public.duels;
create policy duels_start on public.duels for insert to authenticated
  with check (
    challenger = (select auth.uid())
    and status = 'pending'
    and answered_at is null
    and not public.is_banned((select auth.uid()))
    and public.are_friends(challenger, opponent)
    and challenger <> opponent
    and starts_at between now() - interval '8 days' and now() + interval '8 days'
    and not public.duel_waiting(challenger, opponent)
  );

-- once: a duel waiting for an answer outside this week or next (before the rule) goes
delete from public.duels
  where status = 'pending' and starts_at not between now() - interval '8 days' and now() + interval '8 days';

-- Daily limits ------------------------------------------------------------------------------

-- What each rider started or sent, kept two days: the daily limits count it, so deleting
-- a crew or challenge doesn't hand the allowance back. Only the functions below use it.
create table public.community_limits (
  user_id uuid        not null references auth.users (id) on delete cascade,
  what    text        not null check (what in ('crew', 'crew_invite', 'challenge', 'challenge_invite', 'duel')),
  n       integer     not null default 1 check (n > 0),
  at      timestamptz not null default now()
);

create index community_limits_recent on public.community_limits (user_id, what, at);

alter table public.community_limits enable row level security;
revoke all on public.community_limits from public, anon, authenticated;

/**
 * Counts `p_n` more of something a rider did, or refuses (with what to do)
 * when that would make more than `p_cap` in a day.
 */
create function public.count_towards_limit(p_user uuid, p_what text, p_cap integer, p_n integer default 1)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_n <= 0 then
    return;
  end if;
  -- one at a time per rider, so two at once can't both squeeze under the cap
  perform pg_advisory_xact_lock(hashtext('crankhog.limits'), hashtext(p_user::text));
  delete from public.community_limits where user_id = p_user and at < now() - interval '2 days';
  if coalesce((select sum(l.n) from public.community_limits l where l.user_id = p_user and l.what = p_what and l.at > now() - interval '1 day'), 0) + p_n > p_cap then
    raise exception '%', case p_what
      when 'crew' then 'You''ve started ten crews today. Try again tomorrow.'
      when 'challenge' then 'You''ve set ten challenges today. Try again tomorrow.'
      when 'duel' then 'You''ve started ten duels today. Try again tomorrow.'
      else 'That''s a lot of invitations for one day. Try again tomorrow.' end
      using errcode = '54000';
  end if;
  insert into public.community_limits (user_id, what, n) values (p_user, p_what, p_n);
end $$;

/**
 * A duel as it's asked: the database's clock for when, and the rules said
 * plainly (this week or next, a whole week, one at a time between two
 * riders, ten a day) rather than as a row-level security failure, which the
 * app would read as being signed out. Anything the policy turns down anyway
 * (not this rider's, not friends, out of Community) is left to it.
 */
create function public.duels_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  new.created_at := now();
  if me is null or new.challenger is distinct from me or new.opponent = me or not public.are_friends(me, new.opponent) or public.is_banned(me) then
    return new;
  end if;
  -- one duel asked at a time per pair of riders
  perform pg_advisory_xact_lock(hashtext('crankhog.duel'), hashtext(least(me, new.opponent)::text || greatest(me, new.opponent)::text));
  if new.starts_at not between now() - interval '8 days' and now() + interval '8 days' then
    raise exception 'A duel is for this week or next.';
  end if;
  if new.ends_at < new.starts_at + interval '7 days' - interval '2 hours' then
    raise exception 'A duel runs a whole week, Monday to Monday.';
  end if;
  if exists (select 1 from public.duels d
               where d.status = 'pending' and d.ends_at > now()
                 and least(d.challenger, d.opponent) = least(me, new.opponent) and greatest(d.challenger, d.opponent) = greatest(me, new.opponent)) then
    raise exception 'There''s a duel between you waiting for an answer already.';
  end if;
  -- the same week, that is: two riders' Mondays can be up to 26 hours apart (UTC-12 to UTC+14), so a week that
  -- follows on from the other rider's can overlap it by that much
  if exists (select 1 from public.duels d
               where d.status <> 'declined'
                 and d.starts_at < new.ends_at - interval '26 hours' and d.ends_at > new.starts_at + interval '26 hours'
                 and least(d.challenger, d.opponent) = least(me, new.opponent) and greatest(d.challenger, d.opponent) = greatest(me, new.opponent)) then
    raise exception 'You have a duel on with them that week already.';
  end if;
  perform public.count_towards_limit(me, 'duel', 10);
  return new;
end $$;

create trigger crankhog_duel_insert
  before insert on public.duels
  for each row execute function public.duels_before_insert();

/**
 * A cheer or a sent workout as it's sent: dated by the database's clock (the
 * daily limits count by it, so a sender can't date one into the past), one at
 * a time per sender, and over the limit said plainly. Anything the policy
 * turns down anyway is left to it.
 */
create function public.sends_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  new.created_at := now();
  if me is null or new.from_user is distinct from me then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('crankhog.' || tg_table_name), hashtext(me::text));
  if tg_table_name = 'cheers' and public.sent_today('cheers', me) >= 30 then
    raise exception 'That''s a lot of cheers for one day. Try again tomorrow.';
  elsif tg_table_name = 'gifts' and public.sent_today('gifts', me) >= 20 then
    raise exception 'That''s a lot of workouts sent for one day. Try again tomorrow.';
  end if;
  return new;
end $$;

create trigger crankhog_cheer_insert
  before insert on public.cheers
  for each row execute function public.sends_before_insert();
create trigger crankhog_gift_insert
  before insert on public.gifts
  for each row execute function public.sends_before_insert();

/** As before, and ten new crews a day at most. */
create or replace function public.create_crew(p_name text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  crew uuid;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if public.is_banned(me) then
    raise exception 'Your Community account was closed for breaking the Community terms.';
  end if;
  if (select count(*) from public.crews where owner = me) >= 10 then
    raise exception 'You run ten crews already. Leave or delete one first.';
  end if;
  perform public.count_towards_limit(me, 'crew', 10);
  insert into public.crews (owner, name) values (me, left(trim(p_name), 40)) returning id into crew;
  insert into public.crew_members (crew_id, user_id, invited_by, status, joined_at) values (crew, me, me, 'member', now());
  return crew;
end $$;

/** As before, and sixty invitations a day at most. */
create or replace function public.invite_to_crew(p_crew uuid, p_user uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not public.in_crew(p_crew, me) or public.is_banned(me) then
    raise exception 'You''re not in that crew.';
  end if;
  if not public.are_friends(me, p_user) or me = p_user then
    return 'not_friends';
  end if;
  if exists (select 1 from public.crew_members where crew_id = p_crew and user_id = p_user) then
    return 'already';
  end if;
  if (select count(*) from public.crew_members where crew_id = p_crew) >= 20 then
    return 'full';
  end if;
  perform public.count_towards_limit(me, 'crew_invite', 60);
  insert into public.crew_members (crew_id, user_id, invited_by) values (p_crew, p_user, me);
  return 'invited';
end $$;

/**
 * As before, but ten challenges a day at most, counting every one set (not
 * just those still running, nor only those not deleted), sixty friends asked
 * a day, and only a challenge that ends in the future.
 */
create or replace function public.create_challenge(p_title text, p_metric text, p_goal real, p_starts timestamptz, p_ends timestamptz, p_invite uuid[])
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ch uuid;
  who uuid;
  asked uuid[];
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if public.is_banned(me) then
    raise exception 'Your Community account was closed for breaking the Community terms.';
  end if;
  if p_ends <= now() then
    raise exception 'A challenge has to end today or later.';
  end if;
  if (select count(*) from public.custom_challenges where owner = me and ends_at > now()) >= 10 then
    raise exception 'You have ten challenges running already.';
  end if;
  select coalesce(array_agg(distinct w), '{}') into asked
    from unnest(coalesce(p_invite[1:30], '{}')) w
    where w <> me and public.are_friends(me, w);
  perform public.count_towards_limit(me, 'challenge', 10);
  perform public.count_towards_limit(me, 'challenge_invite', 60, cardinality(asked));
  insert into public.custom_challenges (owner, title, metric, goal, starts_at, ends_at)
    values (me, left(trim(p_title), 60), p_metric, p_goal, p_starts, p_ends) returning id into ch;
  insert into public.custom_challenge_members (challenge_id, user_id, status, joined_at) values (ch, me, 'joined', now());
  foreach who in array asked loop
    insert into public.custom_challenge_members (challenge_id, user_id) values (ch, who) on conflict do nothing;
  end loop;
  return ch;
end $$;

-- Profiles ------------------------------------------------------------------------------

/**
 * As before, and a report holds back the coach (a custom coach's name is the
 * rider's own words) and the year in review (it has ride titles in it) with
 * the race.
 */
create or replace function public.rider_profile(p_user uuid)
returns table (user_id uuid, display_name text, photo text, ftp_w integer, weight_kg real, status text, card jsonb, riding_at timestamptz, share_rides boolean, friends_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.user_id,
         case when hb then 'Rider' else p.display_name end,
         case when hb then null else p.photo end,
         p.ftp_w, p.weight_kg,
         case when hb then null else p.status end,
         case when hb then p.card - 'race' - 'coach' - 'wrapped' else p.card end,
         p.riding_at,
         p.share_rides,
         (select coalesce(f.accepted_at, f.created_at) from public.friendships f
            where f.status = 'accepted'
              and ((f.requester = (select auth.uid()) and f.addressee = p.user_id) or (f.requester = p.user_id and f.addressee = (select auth.uid()))))
  from public.profiles p
  cross join lateral (select p.user_id <> (select auth.uid()) and public.held_back('rider', p.user_id) as hb) h
  where p.user_id = p_user and public.are_friends((select auth.uid()), p.user_id)
$$;

/**
 * Whether a rider shares their rides with friends: for the activities policy, now that riders read only their own
 * profiles row. It answers only for the rider asking and their friends.
 */
create function public.shares_rides(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.are_friends((select auth.uid()), u)
     and coalesce((select p.share_rides from public.profiles p where p.user_id = u), false)
$$;

-- as before, with the profiles row read through shares_rides
drop policy activities_read on public.activities;
create policy activities_read on public.activities for select to authenticated
  using (
    user_id = (select auth.uid())
    or (public.are_friends((select auth.uid()), user_id)
        and public.shares_rides(user_id)
        and not public.held_back('ride', id))
  );

-- a rider reads their own row; friends' names, photos, status lines and cards come through the functions above,
-- which hide what a report holds back (the app has only ever read its own row; 1.7.3 too)
drop policy profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));

-- Reports ---------------------------------------------------------------------------------

-- one open report per rider per thing; once the moderator has decided, it can be reported again
drop index public.reports_once;
create unique index reports_once_open on public.reports (reporter, kind, target_id) where status = 'open';

/**
 * As before, and:
 * - a rider's own report waiting for the moderator is the only thing that
 *   makes a new one do nothing more; once it's decided, they can report it
 *   again, unless it's the same as what the moderator already found fine;
 * - something already taken down for good needs no new report (checked
 *   only once it's something the reporter can see, so ids can't be probed);
 * - a rider's report has a fingerprint of their photo, so a new photo can be
 *   reported after an old one was found fine;
 * - a gifted workout's report has the workout file in it, and a rider's has
 *   their coach's name.
 */
create or replace function public.reports_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  owner uuid;
  body text;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  new.reporter := me;
  new.status := 'open';
  new.created_at := now();
  new.resolved_at := null;
  -- one at a time per reporter, so the daily limit holds
  perform pg_advisory_xact_lock(hashtext('crankhog.reports'), hashtext(me::text));
  if exists (select 1 from public.reports where reporter = me and kind = new.kind and target_id = new.target_id and status = 'open') then
    return null;
  end if;
  if (select count(*) from public.reports where reporter = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'That''s a lot of reports for one day. Email crankhogapp@gmail.com instead.';
  end if;

  if new.kind = 'ride' then
    select a.user_id, 'Ride: ' || a.name || coalesce(E'\nNotes: ' || (a.detail ->> 'notes'), '')
        || coalesce(E'\nCoach shout-out: ' || (a.extras #>> '{shoutout,text}'), '')
      into owner, body
      from public.activities a
      where a.id = new.target_id and public.are_friends(me, a.user_id);
  elsif new.kind = 'comment' then
    select c.user_id, c.body
      into owner, body
      from public.comments c
      join public.activities a on a.id = c.activity_id
      where c.id = new.target_id and public.are_friends(me, a.user_id);
  elsif new.kind = 'cheer' then
    select c.from_user, 'Cheer: ' || c.body
      into owner, body
      from public.cheers c
      where c.id = new.target_id and c.to_user = me;
  elsif new.kind = 'gift' then
    -- the description, step names and cues are in the file, and the ride shows and speaks them
    select g.from_user, 'Gifted workout: ' || g.name || coalesce(E'\nNote: ' || g.note, '')
        || coalesce(E'\nThe workout file (its first 1,500 characters):\n' || left(g.workout ->> 'zwo', 1500), '')
      into owner, body
      from public.gifts g
      where g.id = new.target_id and g.to_user = me;
  elsif new.kind = 'crew' then
    select c.owner, 'Crew name: ' || c.name
      into owner, body
      from public.crews c
      where c.id = new.target_id and public.in_crew(c.id, me, true);
  elsif new.kind = 'challenge' then
    select c.owner, 'Challenge name: ' || c.title
      into owner, body
      from public.custom_challenges c
      where c.id = new.target_id and public.in_challenge(c.id, me, true);
  else
    -- a friend, a request either way, someone you blocked, someone whose comment you can see, or a crew-mate
    -- the photo's fingerprint, so a new photo isn't taken for the one the moderator already found fine
    select p.user_id, 'Name: ' || p.display_name || case when p.photo is not null then E'\nPhoto: yes (' || left(md5(p.photo), 8) || ')' else E'\nPhoto: none' end
        || coalesce(E'\nStatus: ' || p.status, '') || coalesce(E'\nRace: ' || (p.card #>> '{race,name}'), '')
        || coalesce(E'\nCoach: ' || (p.card #>> '{coach,name}'), '')
      into owner, body
      from public.profiles p
      where p.user_id = new.target_id
        and (
          exists (select 1 from public.friendships f where (f.requester = me and f.addressee = p.user_id) or (f.requester = p.user_id and f.addressee = me))
          or exists (select 1 from public.blocks b where b.blocker = me and b.blocked = p.user_id)
          or exists (select 1 from public.comments c join public.activities a on a.id = c.activity_id
                     where c.user_id = p.user_id and public.are_friends(me, a.user_id))
          or exists (select 1 from public.crew_members x join public.crew_members y on y.crew_id = x.crew_id
                     where x.user_id = me and y.user_id = p.user_id)
          or exists (select 1 from public.custom_challenge_members x join public.custom_challenge_members y on y.challenge_id = x.challenge_id
                     where x.user_id = me and y.user_id = p.user_id)
        );
  end if;
  if owner is null or owner = me then
    raise exception 'That isn''t there to report any more.';
  end if;
  -- only now, once it's something this rider can see: already taken down for good needs no new report
  if exists (select 1 from public.reports where kind = new.kind and target_id = new.target_id and status = 'removed') then
    return null;
  end if;
  -- the moderator already found this, as it is now, fine
  if exists (select 1 from public.reports where reporter = me and kind = new.kind and target_id = new.target_id
               and status = 'dismissed' and content = left(body, 2000)) then
    return null;
  end if;
  new.rider := owner;
  new.content := left(body, 2000);
  return new;
end $$;

/**
 * As before, and: every report acted on is marked removed, a crew's and a
 * challenge's too, so a crew's name taken down stays "Crew" (the owner can't
 * rename it, crews_before_update) and nobody needs to report it again; a
 * rider taken down loses their coach and year in review from the card too.
 */
create or replace function public.moderate(p_report uuid, p_action text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
begin
  select * into r from public.reports where id = p_report;
  if not found then
    return 'No report with that id.';
  end if;
  if p_action not in ('remove', 'dismiss', 'ban') then
    raise exception 'The action is remove, dismiss or ban.';
  end if;
  if p_action = 'dismiss' then
    update public.reports set status = 'dismissed', resolved_at = now()
      where kind = r.kind and target_id = r.target_id and status <> 'dismissed';
    return 'Dismissed: it shows again.';
  end if;
  if r.kind = 'comment' then
    delete from public.comments where id = r.target_id;
  elsif r.kind = 'cheer' then
    delete from public.cheers where id = r.target_id;
  elsif r.kind = 'gift' then
    delete from public.gifts where id = r.target_id;
  elsif r.kind = 'crew' then
    update public.crews set name = 'Crew' where id = r.target_id;
  elsif r.kind = 'challenge' then
    update public.custom_challenges set title = 'Challenge' where id = r.target_id;
  elsif r.kind = 'rider' then
    update public.profiles set display_name = 'Rider', photo = null, status = null, card = card - 'race' - 'coach' - 'wrapped' where user_id = r.rider;
  end if;
  -- it stays down, even if an earlier report of it was dismissed; a crew or challenge shows again under its plain name
  update public.reports
    set status = 'removed', resolved_at = now()
    where kind = r.kind and target_id = r.target_id and status <> 'removed';
  if p_action = 'ban' and r.rider is not null then
    perform public.ban_rider(r.rider, 'report ' || r.id);
    return 'Taken down, and the rider is out of Community.';
  end if;
  return 'Taken down.';
end $$;

-- Who may call what -------------------------------------------------------------------------

revoke execute on function public.crews_before_update() from public, anon, authenticated;
revoke execute on function public.duels_before_insert() from public, anon, authenticated;
revoke execute on function public.sends_before_insert() from public, anon, authenticated;
revoke execute on function public.shares_rides(uuid) from public, anon;
-- the activities policy calls it as the rider
grant execute on function public.shares_rides(uuid) to authenticated;
revoke execute on function public.count_towards_limit(uuid, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.duel_waiting(uuid, uuid) from public, anon;
-- the duels policy calls it as the rider
grant execute on function public.duel_waiting(uuid, uuid) to authenticated;
