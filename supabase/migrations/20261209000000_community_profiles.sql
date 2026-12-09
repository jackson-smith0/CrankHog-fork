-- CrankHog community, part two: rider profiles with awards, things to do with a
-- friend, crews, custom challenges, and more on the feed.
--
-- Profiles. Each rider's own device works out their profile card (lifetime
-- totals, awards, a year of training, their power curve, form, the journeys
-- they've ridden, and their next race if they choose) from its whole History,
-- and puts it up here; rides themselves only go up for five weeks. Friends
-- read a profile through rider_profile(), which hides what a report holds back.
-- A rider also writes a short status line, and the app marks them riding now.
--
-- Friends. A weekly duel (one metric, Monday to Monday), cheers for a friend's
-- race, and gifted workouts. Duel scores are summed here from the riders'
-- shared rides, so a friend of either rider sees who owes whom a coffee.
--
-- Crews and custom challenges. A crew is a small group a member invites their
-- friends into; it has its own board, totals summed here (crew-mates who aren't
-- friends see each other's name, photo and totals, never their rides), and can
-- ride a journey together. A custom challenge is a goal over dates someone sets
-- and invites friends to.
--
-- The feed. Reactions beside kudos, and a ride's extras (Sir Loin's race, the
-- bridges and climbs on a journey, the coach's shout-out).
--
-- Everything riders write here (status lines, cheers, gift notes, crew and
-- challenge names) can be reported like comments and names, and blocks and
-- bans reach all of it. Riders who delete their account take all of it with
-- them, through the profiles row.

-- Profiles ---------------------------------------------------------------------------

alter table public.profiles
  -- the rider's own device works this out (src/core/community/profile-card.ts)
  add column card       jsonb       check (card is null or octet_length(card::text) <= 98304),
  add column status     text        check (status is null or char_length(status) between 1 and 80),
  -- set when a ride starts and cleared when it ends; older than six hours is stale
  add column riding_at  timestamptz,
  -- the rider whose friend code a new rider used in their first two weeks: the Recruiter award
  add column referred_by uuid       references auth.users (id) on delete set null,
  add column created_at timestamptz not null default now();

-- a rider writes their own profile, but never who brought them in or when they joined
revoke insert, update on public.profiles from authenticated;
grant insert (user_id, display_name, photo, ftp_w, weight_kg, share_rides, updated_at, card, status, riding_at) on public.profiles to authenticated;
grant update (user_id, display_name, photo, ftp_w, weight_kg, share_rides, updated_at, card, status, riding_at) on public.profiles to authenticated;

-- Reports: the new things riders write ---------------------------------------------------

alter table public.reports drop constraint reports_kind_check;
alter table public.reports add constraint reports_kind_check
  check (kind in ('ride', 'comment', 'rider', 'cheer', 'gift', 'crew', 'challenge'));

/** True while a report waits for the moderator (a crew's or challenge's name shows again once it's changed). */
create function public.under_review(p_kind text, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.reports r where r.kind = p_kind and r.target_id = p_id and r.status = 'open')
$$;

-- Ride extras and reactions ----------------------------------------------------------------

alter table public.activities
  -- Sir Loin's race, the bridges and climbs on a journey, the coach's shout-out (src/core/community/activity.ts)
  add column extras jsonb check (extras is null or octet_length(extras::text) <= 16384);

create table public.reactions (
  activity_id uuid        not null references public.activities (id) on delete cascade,
  user_id     uuid        not null default auth.uid() references public.profiles (user_id) on delete cascade,
  kind        text        not null check (kind in ('fire', 'strong', 'hog', 'chapeau')),
  created_at  timestamptz not null default now(),
  primary key (activity_id, user_id, kind)
);

alter table public.reactions enable row level security;

-- like kudos: on rides you can see, and never from someone kept apart from you
create policy reactions_read on public.reactions for select to authenticated
  using (
    exists (select 1 from public.activities a where a.id = reactions.activity_id)
    and (user_id = (select auth.uid()) or not public.kept_apart((select auth.uid()), user_id))
  );
create policy reactions_give on public.reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not public.is_banned((select auth.uid()))
    and exists (select 1 from public.activities a where a.id = reactions.activity_id)
  );
create policy reactions_take_back on public.reactions for delete to authenticated
  using (user_id = (select auth.uid()));

-- Duels ---------------------------------------------------------------------------------

create table public.duels (
  id          uuid        primary key default gen_random_uuid(),
  challenger  uuid        not null default auth.uid() references public.profiles (user_id) on delete cascade,
  opponent    uuid        not null references public.profiles (user_id) on delete cascade,
  metric      text        not null check (metric in ('distance', 'time', 'tss', 'kj', 'climb')),
  -- the challenger's Monday to Monday
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  status      text        not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  check (challenger <> opponent),
  check (ends_at > starts_at and ends_at <= starts_at + interval '8 days')
);

-- one duel a week between two riders
create unique index duels_one_a_week on public.duels (least(challenger, opponent), greatest(challenger, opponent), starts_at);
create index duels_opponent on public.duels (opponent);

alter table public.duels enable row level security;

-- the two riders, and a friend of either (who sees the score and the coffee)
create policy duels_read on public.duels for select to authenticated
  using (
    (select auth.uid()) in (challenger, opponent) and not public.kept_apart(challenger, opponent)
    or (status = 'accepted' and (public.are_friends((select auth.uid()), challenger) or public.are_friends((select auth.uid()), opponent)))
  );
create policy duels_start on public.duels for insert to authenticated
  with check (
    challenger = (select auth.uid())
    and status = 'pending'
    and answered_at is null
    and not public.is_banned((select auth.uid()))
    and public.are_friends(challenger, opponent)
    and challenger <> opponent
  );
-- either rider calls it off
create policy duels_call_off on public.duels for delete to authenticated
  using ((select auth.uid()) in (challenger, opponent));

/** The opponent takes a duel on, or turns it down (which deletes it, so either can start another that week). */
create function public.answer_duel(p_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_accept then
    update public.duels set status = 'accepted', answered_at = now()
      where id = p_id and opponent = me and status = 'pending' and not public.kept_apart(challenger, opponent);
  else
    delete from public.duels where id = p_id and opponent = me and status = 'pending';
  end if;
end $$;

/**
 * A rider's total over a window from their shared rides: what duels, crews and
 * custom challenges count. Nothing when they don't share rides; a ride the
 * moderator took down doesn't count. Only the functions below call it.
 */
create function public.ride_total(p_user uuid, p_metric text, p_from timestamptz, p_to timestamptz)
returns double precision
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case p_metric
      when 'distance' then a.distance_m
      when 'time' then a.moving_s
      when 'tss' then coalesce(a.tss, 0)
      when 'kj' then a.kj
      when 'climb' then coalesce(a.climb_m, 0)
      when 'rides' then 1
      else 0 end), 0)::double precision
  from public.activities a
  join public.profiles p on p.user_id = a.user_id
  where a.user_id = p_user and p.share_rides
    and a.started_at >= p_from and a.started_at < p_to
    and not public.held_back('ride', a.id)
$$;

/** Each duel's score so far (or final, once the week is over): the duels this rider can see. */
create function public.duel_scores(p_ids uuid[])
returns table (id uuid, challenger_total double precision, opponent_total double precision)
language sql stable security definer set search_path = '' as $$
  select d.id,
         public.ride_total(d.challenger, d.metric, d.starts_at, d.ends_at),
         public.ride_total(d.opponent, d.metric, d.starts_at, d.ends_at)
  from public.duels d
  where d.id = any (p_ids) and d.status = 'accepted'
    and (
      (select auth.uid()) in (d.challenger, d.opponent) and not public.kept_apart(d.challenger, d.opponent)
      or public.are_friends((select auth.uid()), d.challenger)
      or public.are_friends((select auth.uid()), d.opponent)
    )
$$;

-- Cheers ----------------------------------------------------------------------------------

/** How many cheers or gifts a rider sent in the last day: the rate limits below (a policy can't count its own table). */
create function public.sent_today(p_what text, p_user uuid) returns integer
language plpgsql stable security definer set search_path = '' as $$
begin
  -- plpgsql, so it can be made before the gifts table it counts
  if p_what = 'cheers' then
    return (select count(*)::int from public.cheers c where c.from_user = p_user and c.created_at > now() - interval '1 day');
  elsif p_what = 'gifts' then
    return (select count(*)::int from public.gifts g where g.from_user = p_user and g.created_at > now() - interval '1 day');
  end if;
  return 0;
end $$;

create table public.cheers (
  id         uuid        primary key default gen_random_uuid(),
  from_user  uuid        not null default auth.uid() references public.profiles (user_id) on delete cascade,
  to_user    uuid        not null references public.profiles (user_id) on delete cascade,
  -- the race it's for, as the friend's profile named it
  race_on    date        not null,
  race_name  text        check (race_name is null or char_length(race_name) <= 80),
  body       text        not null check (char_length(body) between 1 and 280),
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);

create index cheers_to on public.cheers (to_user, race_on);

alter table public.cheers enable row level security;

create policy cheers_read on public.cheers for select to authenticated
  using (
    from_user = (select auth.uid())
    or (to_user = (select auth.uid()) and not public.kept_apart(from_user, to_user) and not public.held_back('cheer', id))
  );
create policy cheers_send on public.cheers for insert to authenticated
  with check (
    from_user = (select auth.uid())
    and not public.is_banned((select auth.uid()))
    and public.are_friends(from_user, to_user)
    and from_user <> to_user
    and public.sent_today('cheers', (select auth.uid())) < 30
  );
create policy cheers_delete on public.cheers for delete to authenticated
  using ((select auth.uid()) in (from_user, to_user));

-- Gifted workouts ---------------------------------------------------------------------------

create table public.gifts (
  id          uuid        primary key default gen_random_uuid(),
  from_user   uuid        not null default auth.uid() references public.profiles (user_id) on delete cascade,
  to_user     uuid        not null references public.profiles (user_id) on delete cascade,
  -- the workout as the library keeps it (src/core/workout), checked again by the app that opens it
  workout     jsonb       not null check (octet_length(workout::text) <= 131072),
  name        text        not null check (char_length(name) between 1 and 120),
  note        text        check (note is null or char_length(note) <= 280),
  status      text        not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  check (from_user <> to_user)
);

create index gifts_to on public.gifts (to_user, created_at desc);

alter table public.gifts enable row level security;

create policy gifts_read on public.gifts for select to authenticated
  using (
    from_user = (select auth.uid())
    or (to_user = (select auth.uid()) and not public.kept_apart(from_user, to_user) and not public.held_back('gift', id))
  );
create policy gifts_send on public.gifts for insert to authenticated
  with check (
    from_user = (select auth.uid())
    and status = 'pending'
    and answered_at is null
    and not public.is_banned((select auth.uid()))
    and public.are_friends(from_user, to_user)
    and from_user <> to_user
    and public.sent_today('gifts', (select auth.uid())) < 20
  );
create policy gifts_delete on public.gifts for delete to authenticated
  using ((select auth.uid()) in (from_user, to_user));

/** The friend a workout was sent to takes it, or doesn't. */
create function public.answer_gift(p_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.gifts
    set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now()
    where id = p_id and to_user = me and status = 'pending';
end $$;

-- Crews ---------------------------------------------------------------------------------

create table public.crews (
  id                 uuid        primary key default gen_random_uuid(),
  owner              uuid        not null default auth.uid() references public.profiles (user_id) on delete cascade,
  name               text        not null check (char_length(name) between 1 and 40),
  -- a journey the crew rides together: its course id in the app, and when the crew set off
  journey_course     text        check (journey_course is null or char_length(journey_course) between 1 and 80),
  journey_started_at timestamptz,
  created_at         timestamptz not null default now()
);

create table public.crew_members (
  crew_id    uuid        not null references public.crews (id) on delete cascade,
  user_id    uuid        not null references public.profiles (user_id) on delete cascade,
  invited_by uuid        references public.profiles (user_id) on delete set null,
  status     text        not null default 'invited' check (status in ('invited', 'member')),
  created_at timestamptz not null default now(),
  joined_at  timestamptz,
  primary key (crew_id, user_id)
);

create index crew_members_user on public.crew_members (user_id);

alter table public.crews enable row level security;
alter table public.crew_members enable row level security;

/** True when a rider is in a crew (or, with p_invited, asked to join it). */
create function public.in_crew(p_crew uuid, p_user uuid, p_invited boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.crew_members m
    where m.crew_id = p_crew and m.user_id = p_user and (m.status = 'member' or p_invited)
  )
$$;

-- crews change only through the functions below, but the owner renames one or sets its journey
create policy crews_read on public.crews for select to authenticated
  using (
    owner = (select auth.uid())
    or (public.in_crew(id, (select auth.uid()), true) and not public.held_back('crew', id) and not public.under_review('crew', id))
  );
create policy crews_owner_update on public.crews for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy crews_owner_delete on public.crews for delete to authenticated
  using (owner = (select auth.uid()));

create policy crew_members_read on public.crew_members for select to authenticated
  using (user_id = (select auth.uid()) or public.in_crew(crew_id, (select auth.uid()), true));

/** Starts a crew with this rider in it. */
create function public.create_crew(p_name text)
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
  insert into public.crews (owner, name) values (me, left(trim(p_name), 40)) returning id into crew;
  insert into public.crew_members (crew_id, user_id, invited_by, status, joined_at) values (crew, me, me, 'member', now());
  return crew;
end $$;

/** A member asks one of their friends to join. Returns 'invited', 'already', 'full' or 'not_friends'. */
create function public.invite_to_crew(p_crew uuid, p_user uuid)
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
  insert into public.crew_members (crew_id, user_id, invited_by) values (p_crew, p_user, me);
  return 'invited';
end $$;

/** Joins a crew this rider was asked into, or turns it down. */
create function public.answer_crew(p_crew uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_accept and not public.is_banned(me) then
    update public.crew_members set status = 'member', joined_at = now()
      where crew_id = p_crew and user_id = me and status = 'invited';
  else
    delete from public.crew_members where crew_id = p_crew and user_id = me and status = 'invited';
  end if;
end $$;

/** Leaves a crew. The owner leaving hands it to the longest-standing member, or ends it if nobody's left. */
create function public.leave_crew(p_crew uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  heir uuid;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from public.crew_members where crew_id = p_crew and user_id = me;
  if exists (select 1 from public.crews where id = p_crew and owner = me) then
    select user_id into heir from public.crew_members
      where crew_id = p_crew and status = 'member' order by joined_at nulls last, created_at limit 1;
    if heir is null then
      delete from public.crews where id = p_crew;
    else
      update public.crews set owner = heir where id = p_crew;
    end if;
  end if;
end $$;

/** The crews this rider is in or asked into. */
create function public.my_crews()
returns table (id uuid, name text, owner uuid, journey_course text, journey_started_at timestamptz, my_status text, members integer, invited_by_name text)
language sql stable security definer set search_path = '' as $$
  select c.id,
         case when c.owner <> (select auth.uid()) and (public.held_back('crew', c.id) or public.under_review('crew', c.id)) then 'Crew' else c.name end,
         c.owner, c.journey_course, c.journey_started_at, m.status,
         (select count(*)::int from public.crew_members x where x.crew_id = c.id and x.status = 'member'),
         (select case when public.held_back('rider', p.user_id) then 'Rider' else p.display_name end
            from public.profiles p where p.user_id = m.invited_by and m.invited_by <> (select auth.uid()))
  from public.crews c
  join public.crew_members m on m.crew_id = c.id and m.user_id = (select auth.uid())
  where not public.is_banned((select auth.uid()))
    and (m.status = 'member' or m.invited_by is null or not public.kept_apart((select auth.uid()), m.invited_by))
  order by m.status desc, c.name
$$;

/**
 * A crew's members (and who's been asked), with each one's totals over a
 * window from their shared rides. Crew-mates who aren't friends see only this
 * of each other. Anyone kept apart from the asking rider is left out.
 */
create function public.crew_board(p_crew uuid, p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, display_name text, photo text, status text, rides integer, distance_m double precision, moving_s double precision, kj double precision, tss double precision, climb_m double precision)
language sql stable security definer set search_path = '' as $$
  select m.user_id,
         case when m.user_id <> (select auth.uid()) and public.held_back('rider', m.user_id) then 'Rider' else p.display_name end,
         case when m.user_id <> (select auth.uid()) and public.held_back('rider', m.user_id) then null else p.photo end,
         m.status,
         public.ride_total(m.user_id, 'rides', p_from, p_to)::int,
         public.ride_total(m.user_id, 'distance', p_from, p_to),
         public.ride_total(m.user_id, 'time', p_from, p_to),
         public.ride_total(m.user_id, 'kj', p_from, p_to),
         public.ride_total(m.user_id, 'tss', p_from, p_to),
         public.ride_total(m.user_id, 'climb', p_from, p_to)
  from public.crew_members m
  join public.profiles p on p.user_id = m.user_id
  where m.crew_id = p_crew
    and public.in_crew(p_crew, (select auth.uid()))
    and not public.is_banned(m.user_id)
    and (m.user_id = (select auth.uid()) or not public.kept_apart((select auth.uid()), m.user_id))
  order by m.status desc, p.display_name
$$;

-- Custom challenges -------------------------------------------------------------------------

create table public.custom_challenges (
  id         uuid        primary key default gen_random_uuid(),
  owner      uuid        not null default auth.uid() references public.profiles (user_id) on delete cascade,
  title      text        not null check (char_length(title) between 1 and 60),
  metric     text        not null check (metric in ('distance', 'time', 'climb', 'kj', 'tss', 'rides')),
  goal       real        not null check (goal > 0 and goal < 1e9),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '93 days')
);

create table public.custom_challenge_members (
  challenge_id uuid        not null references public.custom_challenges (id) on delete cascade,
  user_id      uuid        not null references public.profiles (user_id) on delete cascade,
  status       text        not null default 'invited' check (status in ('invited', 'joined')),
  created_at   timestamptz not null default now(),
  joined_at    timestamptz,
  primary key (challenge_id, user_id)
);

create index custom_challenge_members_user on public.custom_challenge_members (user_id);

alter table public.custom_challenges enable row level security;
alter table public.custom_challenge_members enable row level security;

create function public.in_challenge(p_challenge uuid, p_user uuid, p_invited boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.custom_challenge_members m
    where m.challenge_id = p_challenge and m.user_id = p_user and (m.status = 'joined' or p_invited)
  )
$$;

create policy custom_challenges_read on public.custom_challenges for select to authenticated
  using (
    owner = (select auth.uid())
    or (public.in_challenge(id, (select auth.uid()), true) and not public.held_back('challenge', id) and not public.under_review('challenge', id))
  );
create policy custom_challenges_owner_delete on public.custom_challenges for delete to authenticated
  using (owner = (select auth.uid()));

create policy custom_challenge_members_read on public.custom_challenge_members for select to authenticated
  using (user_id = (select auth.uid()) or public.in_challenge(challenge_id, (select auth.uid()), true));

/** Sets a challenge and asks friends to it. Only friends of the setter are asked; the rest are skipped. */
create function public.create_challenge(p_title text, p_metric text, p_goal real, p_starts timestamptz, p_ends timestamptz, p_invite uuid[])
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ch uuid;
  who uuid;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if public.is_banned(me) then
    raise exception 'Your Community account was closed for breaking the Community terms.';
  end if;
  if (select count(*) from public.custom_challenges where owner = me and ends_at > now()) >= 10 then
    raise exception 'You have ten challenges running already.';
  end if;
  insert into public.custom_challenges (owner, title, metric, goal, starts_at, ends_at)
    values (me, left(trim(p_title), 60), p_metric, p_goal, p_starts, p_ends) returning id into ch;
  insert into public.custom_challenge_members (challenge_id, user_id, status, joined_at) values (ch, me, 'joined', now());
  foreach who in array coalesce(p_invite[1:30], '{}') loop
    if who <> me and public.are_friends(me, who) then
      insert into public.custom_challenge_members (challenge_id, user_id) values (ch, who) on conflict do nothing;
    end if;
  end loop;
  return ch;
end $$;

/** Joins a challenge this rider was asked to, or turns it down; leaving works the same way. */
create function public.answer_challenge(p_challenge uuid, p_join boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_join and not public.is_banned(me) then
    update public.custom_challenge_members set status = 'joined', joined_at = now()
      where challenge_id = p_challenge and user_id = me and status = 'invited';
  else
    delete from public.custom_challenge_members where challenge_id = p_challenge and user_id = me;
  end if;
end $$;

/** The challenges this rider set, joined or was asked to, newest first. */
create function public.my_challenges()
returns table (id uuid, title text, metric text, goal real, starts_at timestamptz, ends_at timestamptz, owner uuid, owner_name text, my_status text, members integer)
language sql stable security definer set search_path = '' as $$
  select c.id,
         case when c.owner <> (select auth.uid()) and (public.held_back('challenge', c.id) or public.under_review('challenge', c.id)) then 'Challenge' else c.title end,
         c.metric, c.goal, c.starts_at, c.ends_at, c.owner,
         case when public.held_back('rider', c.owner) and c.owner <> (select auth.uid()) then 'Rider' else p.display_name end,
         m.status,
         (select count(*)::int from public.custom_challenge_members x where x.challenge_id = c.id and x.status = 'joined')
  from public.custom_challenges c
  join public.custom_challenge_members m on m.challenge_id = c.id and m.user_id = (select auth.uid())
  join public.profiles p on p.user_id = c.owner
  where not public.is_banned((select auth.uid()))
    and (c.owner = (select auth.uid()) or not public.kept_apart((select auth.uid()), c.owner))
  order by c.ends_at desc
$$;

/** Everyone who joined a challenge, with how far each got from their shared rides. */
create function public.challenge_board(p_challenge uuid)
returns table (user_id uuid, display_name text, photo text, status text, value double precision)
language sql stable security definer set search_path = '' as $$
  select m.user_id,
         case when m.user_id <> (select auth.uid()) and public.held_back('rider', m.user_id) then 'Rider' else p.display_name end,
         case when m.user_id <> (select auth.uid()) and public.held_back('rider', m.user_id) then null else p.photo end,
         m.status,
         case when m.status = 'joined' then public.ride_total(m.user_id, c.metric, c.starts_at, c.ends_at) else 0 end
  from public.custom_challenges c
  join public.custom_challenge_members m on m.challenge_id = c.id
  join public.profiles p on p.user_id = m.user_id
  where c.id = p_challenge
    and public.in_challenge(p_challenge, (select auth.uid()), true)
    and not public.is_banned(m.user_id)
    and (m.user_id = (select auth.uid()) or not public.kept_apart((select auth.uid()), m.user_id))
  order by m.status desc, 5 desc
$$;

-- Profiles, read --------------------------------------------------------------------------

/**
 * A friend's profile, as their profile page shows it: what a report holds back
 * is hidden (the name, photo, status line and race go), and nothing comes back
 * for someone who isn't a friend.
 */
create function public.rider_profile(p_user uuid)
returns table (user_id uuid, display_name text, photo text, ftp_w integer, weight_kg real, status text, card jsonb, riding_at timestamptz, share_rides boolean, friends_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.user_id,
         case when hb then 'Rider' else p.display_name end,
         case when hb then null else p.photo end,
         p.ftp_w, p.weight_kg,
         case when hb then null else p.status end,
         case when hb then p.card - 'race' else p.card end,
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
 * Friends' status lines, whether they're riding now, and their best times up
 * each journey climb (the Hog of the hill board), for the Friends list and the
 * boards.
 */
create function public.friends_now()
returns table (user_id uuid, status text, riding_at timestamptz, hills jsonb)
language sql stable security definer set search_path = '' as $$
  select p.user_id, case when public.held_back('rider', p.user_id) then null else p.status end, p.riding_at, p.card -> 'hills'
  from public.profiles p
  where p.user_id <> (select auth.uid()) and public.are_friends((select auth.uid()), p.user_id)
$$;

/**
 * Kudos between this rider and everyone (p_other null: what the Kudos Cannon
 * and Crowd Favourite awards count) or one friend (the profile's you and them),
 * and how many riders joined with this rider's friend code.
 */
create function public.kudos_counts(p_other uuid default null)
returns table (given integer, received integer, recruits integer)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*)::int from public.kudos k join public.activities a on a.id = k.activity_id
       where k.user_id = (select auth.uid()) and (p_other is null or a.user_id = p_other) and a.user_id <> (select auth.uid())),
    (select count(*)::int from public.kudos k join public.activities a on a.id = k.activity_id
       where a.user_id = (select auth.uid()) and (p_other is null or k.user_id = p_other) and k.user_id <> (select auth.uid())),
    (select count(*)::int from public.profiles r where r.referred_by = (select auth.uid()))
  where p_other is null or public.are_friends((select auth.uid()), p_other)
$$;

-- Friend functions that change -------------------------------------------------------------

/**
 * As before, and a rider in their first two weeks who adds someone by friend
 * code counts as that rider's recruit (the first time only).
 */
create or replace function public.add_friend(p_who text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  who text := trim(coalesce(p_who, ''));
  them uuid;
  by_code boolean := position('@' in who) = 0;
  existing public.friendships;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where user_id = me) then
    return 'no_profile';
  end if;
  if public.is_banned(me) then
    return 'banned';
  end if;
  if not by_code then
    select u.id into them from auth.users u
      where lower(u.email) = lower(who) and u.email_confirmed_at is not null
        and exists (select 1 from public.profiles p where p.user_id = u.id);
  else
    select p.user_id into them from public.profiles p where p.friend_code = upper(replace(who, '-', ''));
  end if;
  if them is null then
    return 'not_found';
  end if;
  if them = me then
    return 'self';
  end if;
  if exists (select 1 from public.blocks where blocker = me and blocked = them) then
    return 'blocked';
  end if;
  if public.kept_apart(me, them) then
    return 'not_found';
  end if;
  if by_code then
    update public.profiles set referred_by = them
      where user_id = me and referred_by is null
        and (select u.created_at from auth.users u where u.id = me) > now() - interval '14 days';
  end if;
  select * into existing from public.friendships f
    where (f.requester = me and f.addressee = them) or (f.requester = them and f.addressee = me);
  if found then
    if existing.status = 'accepted' then
      return 'already';
    end if;
    if existing.requester = them then
      update public.friendships set status = 'accepted', accepted_at = now()
        where requester = them and addressee = me;
      return 'accepted';
    end if;
    return 'pending';
  end if;
  insert into public.friendships (requester, addressee) values (me, them);
  return 'requested';
end $$;

/** As before, and the blocked rider's reactions, cheers and gifts go too, and any duel between them. */
create or replace function public.block_rider(p_other uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_other is null or p_other = me or not exists (select 1 from auth.users where id = p_other) then
    return;
  end if;
  insert into public.blocks (blocker, blocked) values (me, p_other) on conflict do nothing;
  delete from public.friendships
    where (requester = me and addressee = p_other) or (requester = p_other and addressee = me);
  delete from public.comments c using public.activities a
    where a.id = c.activity_id and a.user_id = me and c.user_id = p_other;
  delete from public.kudos k using public.activities a
    where a.id = k.activity_id and a.user_id = me and k.user_id = p_other;
  delete from public.reactions r using public.activities a
    where a.id = r.activity_id and a.user_id = me and r.user_id = p_other;
  delete from public.cheers where (from_user = p_other and to_user = me) or (from_user = me and to_user = p_other);
  delete from public.gifts where (from_user = p_other and to_user = me) or (from_user = me and to_user = p_other);
  delete from public.duels where (challenger = me and opponent = p_other) or (challenger = p_other and opponent = me);
  -- an invitation either of them sent the other goes; crews they're both in stay (each is hidden from the other there)
  delete from public.crew_members where user_id = me and status = 'invited' and invited_by = p_other;
  delete from public.crew_members where user_id = p_other and status = 'invited' and invited_by = me;
end $$;

/** As before, and the rider's reactions, cheers, gifts, duels, crew places and challenge places go too. */
create or replace function public.ban_rider(p_user uuid, p_reason text default null, p_on boolean default true)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  if not p_on then
    delete from public.community_bans where user_id = p_user;
    return;
  end if;
  insert into public.community_bans (user_id, reason) values (p_user, p_reason)
    on conflict (user_id) do update set reason = excluded.reason;
  delete from public.friendships where p_user in (requester, addressee);
  delete from public.comments where user_id = p_user;
  delete from public.kudos where user_id = p_user;
  delete from public.reactions where user_id = p_user;
  delete from public.cheers where p_user in (from_user, to_user);
  delete from public.gifts where p_user in (from_user, to_user);
  delete from public.duels where p_user in (challenger, opponent);
  update public.profiles set status = null where user_id = p_user;
  -- their crews pass to someone else, or end
  for c in select id from public.crews where owner = p_user loop
    delete from public.crew_members where crew_id = c.id and user_id = p_user;
    update public.crews set owner = coalesce(
      (select m.user_id from public.crew_members m where m.crew_id = c.id and m.status = 'member' order by m.joined_at nulls last limit 1),
      owner)
      where id = c.id;
    delete from public.crews where id = c.id and owner = p_user;
  end loop;
  delete from public.crew_members where user_id = p_user;
  delete from public.custom_challenges where owner = p_user;
  delete from public.custom_challenge_members where user_id = p_user;
end $$;

-- Reports that change -------------------------------------------------------------------------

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
  if exists (select 1 from public.reports where reporter = me and kind = new.kind and target_id = new.target_id) then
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
    select g.from_user, 'Gifted workout: ' || g.name || coalesce(E'\nNote: ' || g.note, '')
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
    select p.user_id, 'Name: ' || p.display_name || case when p.photo is not null then E'\nPhoto: yes' else E'\nPhoto: none' end
        || coalesce(E'\nStatus: ' || p.status, '') || coalesce(E'\nRace: ' || (p.card #>> '{race,name}'), '')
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
  new.rider := owner;
  new.content := left(body, 2000);
  return new;
end $$;

create or replace function public.notify_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  api_key text;
  to_addr text;
  from_addr text;
  api_url text;
  reporter_email text;
  rider_email text;
  rider_name text;
  what text;
  why text;
begin
  begin
    select decrypted_secret into api_key from vault.decrypted_secrets where name = 'notify.resend_key';
    if api_key is null then
      return new;
    end if;
    select coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'notify.reports_to'), 'crankhogapp@gmail.com')
      into to_addr;
    select coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'notify.from'), 'CrankHog <riders@crankhog.app>')
      into from_addr;
    select coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'notify.url'), 'https://api.resend.com/emails')
      into api_url;
    select email into reporter_email from auth.users where id = new.reporter;
    select email into rider_email from auth.users where id = new.rider;
    select regexp_replace(display_name, '[[:cntrl:]]+', ' ', 'g') into rider_name from public.profiles where user_id = new.rider;
    what := case new.kind
      when 'ride' then 'a ride'
      when 'comment' then 'a comment'
      when 'cheer' then 'a cheer'
      when 'gift' then 'a gifted workout'
      when 'crew' then 'a crew name'
      when 'challenge' then 'a challenge name'
      else 'a name, photo or status' end;
    why := case new.reason
      when 'offensive' then 'Hateful or offensive'
      when 'harassment' then 'Bullying or harassment'
      when 'sexual' then 'Sexual content'
      when 'spam' then 'Spam or a fake account'
      else 'Something else' end;
    perform net.http_post(
      url := api_url,
      body := jsonb_build_object(
        'from', from_addr,
        'to', jsonb_build_array(to_addr),
        'subject', 'CrankHog report: ' || what || ' by ' || coalesce(rider_name, 'a rider'),
        'text',
          coalesce(reporter_email, 'A rider') || ' reported ' || what || ' by ' || coalesce(rider_name, 'a rider')
          || ' (' || coalesce(rider_email, 'no email') || ').' || E'\n\n'
          || 'Reason: ' || why || E'\n'
          || coalesce('Their note: ' || new.note || E'\n', '')
          || E'\nWhat was reported:\n' || coalesce(new.content, '(gone)') || E'\n\n'
          || 'It''s hidden from everyone but its owner until you decide. The terms promise action within 24 hours.' || E'\n\n'
          || 'In the Supabase SQL editor (https://supabase.com/dashboard/project/_/sql/new):' || E'\n\n'
          || 'Take it down:' || E'\n  select public.moderate(''' || new.id || ''', ''remove'');' || E'\n'
          || 'Put it back (nothing wrong with it):' || E'\n  select public.moderate(''' || new.id || ''', ''dismiss'');' || E'\n'
          || 'Take the rider out of Community:' || E'\n  select public.moderate(''' || new.id || ''', ''ban'');' || E'\n\n'
          || 'Report ' || new.id || ', ' || to_char(new.created_at at time zone 'utc', 'YYYY-MM-DD HH24:MI') || ' UTC.'
      ),
      headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json')
    );
  exception when others then
    raise warning 'crankhog: report email not sent: %', sqlerrm;
  end;
  return new;
end $$;

/**
 * As before, and for the new kinds: a cheer or gift is deleted; a crew's or
 * challenge's name goes back to "Crew" or "Challenge" and it shows again; a
 * rider's status line and race name go with their name and photo.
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
    update public.profiles set display_name = 'Rider', photo = null, status = null, card = card - 'race' where user_id = r.rider;
  end if;
  -- a renamed crew or challenge shows again; anything else stays down
  update public.reports
    set status = case when r.kind in ('crew', 'challenge') then 'dismissed' else 'removed' end, resolved_at = now()
    where kind = r.kind and target_id = r.target_id and status = 'open';
  if p_action = 'ban' and r.rider is not null then
    perform public.ban_rider(r.rider, 'report ' || r.id);
    return 'Taken down, and the rider is out of Community.';
  end if;
  return 'Taken down.';
end $$;

-- Who may call what -------------------------------------------------------------------------

revoke all on public.reactions, public.duels, public.cheers, public.gifts, public.crews, public.crew_members,
  public.custom_challenges, public.custom_challenge_members from public, anon;
grant select, insert, delete on public.reactions to authenticated;
grant select, insert, delete on public.duels to authenticated;
grant select, insert, delete on public.cheers to authenticated;
grant select, insert, delete on public.gifts to authenticated;
grant select, delete on public.crews to authenticated;
grant update (name, journey_course, journey_started_at) on public.crews to authenticated;
grant select on public.crew_members to authenticated;
grant select, delete on public.custom_challenges to authenticated;
grant select on public.custom_challenge_members to authenticated;

-- only the functions above add up rides
revoke execute on function public.ride_total(uuid, text, timestamptz, timestamptz) from public, anon, authenticated;

revoke execute on function public.under_review(text, uuid) from public, anon;
revoke execute on function public.sent_today(text, uuid) from public, anon;
revoke execute on function public.in_crew(uuid, uuid, boolean) from public, anon;
revoke execute on function public.in_challenge(uuid, uuid, boolean) from public, anon;
revoke execute on function public.answer_duel(uuid, boolean) from public, anon;
revoke execute on function public.duel_scores(uuid[]) from public, anon;
revoke execute on function public.answer_gift(uuid, boolean) from public, anon;
revoke execute on function public.create_crew(text) from public, anon;
revoke execute on function public.invite_to_crew(uuid, uuid) from public, anon;
revoke execute on function public.answer_crew(uuid, boolean) from public, anon;
revoke execute on function public.leave_crew(uuid) from public, anon;
revoke execute on function public.my_crews() from public, anon;
revoke execute on function public.crew_board(uuid, timestamptz, timestamptz) from public, anon;
revoke execute on function public.create_challenge(text, text, real, timestamptz, timestamptz, uuid[]) from public, anon;
revoke execute on function public.answer_challenge(uuid, boolean) from public, anon;
revoke execute on function public.my_challenges() from public, anon;
revoke execute on function public.challenge_board(uuid) from public, anon;
revoke execute on function public.rider_profile(uuid) from public, anon;
revoke execute on function public.friends_now() from public, anon;
revoke execute on function public.kudos_counts(uuid) from public, anon;

grant execute on function public.under_review(text, uuid) to authenticated;
grant execute on function public.sent_today(text, uuid) to authenticated;
grant execute on function public.in_crew(uuid, uuid, boolean) to authenticated;
grant execute on function public.in_challenge(uuid, uuid, boolean) to authenticated;
grant execute on function public.answer_duel(uuid, boolean) to authenticated;
grant execute on function public.duel_scores(uuid[]) to authenticated;
grant execute on function public.answer_gift(uuid, boolean) to authenticated;
grant execute on function public.create_crew(text) to authenticated;
grant execute on function public.invite_to_crew(uuid, uuid) to authenticated;
grant execute on function public.answer_crew(uuid, boolean) to authenticated;
grant execute on function public.leave_crew(uuid) to authenticated;
grant execute on function public.my_crews() to authenticated;
grant execute on function public.crew_board(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.create_challenge(text, text, real, timestamptz, timestamptz, uuid[]) to authenticated;
grant execute on function public.answer_challenge(uuid, boolean) to authenticated;
grant execute on function public.my_challenges() to authenticated;
grant execute on function public.challenge_board(uuid) to authenticated;
grant execute on function public.rider_profile(uuid) to authenticated;
grant execute on function public.friends_now() to authenticated;
grant execute on function public.kudos_counts(uuid) to authenticated;
