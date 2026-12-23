-- No backfill. The account mapping is private even from other room members.
create table circle_rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 48)
);
create index circle_rooms_owner on circle_rooms(owner_id);

create table circle_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references circle_rooms on delete cascade,
  user_id uuid not null references users on delete cascade,
  nickname text not null check (length(btrim(nickname)) between 1 and 24),
  avatar text check (avatar in ('owl','fox','cat')),
  joined_at timestamptz not null default now(),
  unique (user_id,room_id),
  unique (room_id,id)
);
create unique index circle_unique_name on circle_members(room_id,lower(btrim(nickname)));

create table circle_invites (
  room_id uuid primary key references circle_rooms on delete cascade,
  code_hash bytea not null unique check (octet_length(code_hash) = 32),
  expires_at timestamptz not null
);

create table circle_activities (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  author_id uuid not null,
  kind text not null check (kind in ('goal','pair','lesson')),
  title text not null check (length(btrim(title)) between 1 and 80),
  target int not null check (target between 1 and 100),
  partner_id uuid,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  unique (room_id,id),
  foreign key (room_id,author_id) references circle_members(room_id,id) on delete cascade,
  foreign key (room_id,partner_id) references circle_members(room_id,id) on delete cascade,
  check ((kind = 'pair') = (partner_id is not null)),
  check (partner_id <> author_id),
  check (not accepted or kind = 'pair'),
  check (kind <> 'lesson' or target = 1)
);
create table circle_progress (
  room_id uuid not null,
  activity_id uuid not null,
  member_id uuid not null,
  steps int not null check (steps between 1 and 100),
  primary key (room_id,activity_id,member_id),
  foreign key (room_id,activity_id) references circle_activities(room_id,id) on delete cascade,
  foreign key (room_id,member_id) references circle_members(room_id,id) on delete cascade
);
create table circle_gifts (
  room_id uuid not null,
  activity_id uuid not null,
  sender_id uuid not null,
  recipient_id uuid not null,
  gift text not null check (gift in ('star','leaf','cup')),
  primary key (room_id,activity_id,sender_id,recipient_id),
  check (sender_id <> recipient_id),
  foreign key (room_id,sender_id) references circle_members(room_id,id) on delete cascade,
  foreign key (room_id,activity_id,recipient_id)
    references circle_progress(room_id,activity_id,member_id) on delete cascade
);
create table circle_visits (
  room_id uuid not null,
  visitor_id uuid not null,
  host_id uuid not null,
  visited_at timestamptz not null default now(),
  primary key (room_id,visitor_id,host_id),
  check (visitor_id <> host_id),
  foreign key (room_id,visitor_id) references circle_members(room_id,id) on delete cascade,
  foreign key (room_id,host_id) references circle_members(room_id,id) on delete cascade
);

-- Only SELECT policies. All writes pass through the narrowly scoped functions
-- below. No policy exposes code hashes. No recursive membership policies.
alter table circle_rooms enable row level security;
alter table circle_members enable row level security;
alter table circle_invites enable row level security;
alter table circle_activities enable row level security;
alter table circle_progress enable row level security;
alter table circle_gifts enable row level security;
alter table circle_visits enable row level security;

create policy circle_owned on circle_rooms for select using (
  owner_id = nullif(current_setting('app.current_user_id',true),'')::uuid
);
create policy circle_self on circle_members for select using (
  user_id = nullif(current_setting('app.current_user_id',true),'')::uuid
);
create policy circle_activity_read on circle_activities for select using (
  room_id in (select room_id from circle_members)
);
create policy circle_step_read on circle_progress for select using (
  room_id in (select room_id from circle_members)
);
create policy circle_gift_read on circle_gifts for select using (
  room_id in (select room_id from circle_members)
);
create policy circle_visit_read on circle_visits for select using (
  host_id in (select id from circle_members) or visitor_id in (select id from circle_members)
);

-- Check the caller's table grants, not the definer's. The application may
-- connect as its restricted role directly or activate it via SET ROLE.
create function circle_actor(required_grant text) returns uuid
language sql stable set search_path = pg_catalog, pg_temp as $$
  select case when has_table_privilege(
    coalesce(nullif(current_setting('role',true),'none'),session_user::text)::name,
    'public.circle_members',required_grant
  ) then nullif(current_setting('app.current_user_id',true),'')::uuid end
$$;

-- Functions run as migration owner. Never accept an actor ID or caller SQL.
-- pg_temp must not shadow any relations or types in the search path.
create function circle_roster() returns table (
  room_id uuid, title text, member_id uuid, nickname text, avatar text,
  is_owner boolean, is_me boolean, expires_at timestamptz, joined_at timestamptz
) language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select r.id, r.title, m.id, m.nickname, m.avatar,
         m.user_id = r.owner_id, m.id = me.id, i.expires_at, m.joined_at
  from public.circle_members me
  join public.circle_rooms r on r.id = me.room_id
  join public.circle_members m on m.room_id = r.id
  left join public.circle_invites i on i.room_id = r.id
       and r.owner_id = me.user_id and i.expires_at > now()
  where me.user_id = public.circle_actor('SELECT')
$$;

create function circle_enter(
  op text, room_title text, alias_name text, invite_digest bytea, consent boolean
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actor uuid := public.circle_actor('INSERT');
  rid uuid;
  label text;
begin
  if actor is null then raise exception 'circle_denied'; end if;
  if op = 'preview' then
    select r.title into label from public.circle_invites i join public.circle_rooms r on r.id = i.room_id
      where i.code_hash = sha256(invite_digest) and i.expires_at > clock_timestamp();
    if not found then raise exception 'circle_invalid'; end if;
    return jsonb_build_object('title',label);
  end if;
  if consent is not true or op is null or op not in ('join','create') then
    raise exception 'circle_denied';
  end if;
  -- Serialize the per-account cap independently of the per-room lock.
  perform pg_advisory_xact_lock(hashtextextended('circle:' || actor::text, 0));
  if (select count(*) from public.circle_members where user_id = actor) >= 8 then
    raise exception 'circle_limit';
  end if;
  if op = 'create' then
    insert into public.circle_rooms(owner_id,title) values(actor,btrim(room_title)) returning id into rid;
  else
    select room_id into rid from public.circle_invites where code_hash = sha256(invite_digest);
    perform 1 from public.circle_rooms where id = rid for update;
    -- Lock room first, then atomically redeem. Failed joins roll back redemption.
    delete from public.circle_invites where room_id = rid and code_hash = sha256(invite_digest)
      and expires_at > clock_timestamp();
    if not found then raise exception 'circle_invalid'; end if;
    if exists (select from public.circle_members where room_id = rid and user_id = actor) then
      raise exception 'circle_member';
    end if;
    if (select count(*) from public.circle_members where room_id = rid) >= 8 then
      raise exception 'circle_full';
    end if;
  end if;
  insert into public.circle_members(room_id,user_id,nickname) values(rid,actor,btrim(alias_name));
  return jsonb_build_object('roomId',rid);
exception when unique_violation then
  raise exception 'circle_name';
end
$$;

-- All room mutations share the same lock order, including invite rotation,
-- closing, removing a member, accepting a challenge and contributing a step.
create function circle_act(
  rid uuid, op text, person uuid, aid uuid, choice text, label text,
  amount int, invite_digest bytea, confirmed boolean
) returns void language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actor uuid := public.circle_actor('UPDATE');
  me uuid;
  owns boolean;
  item public.circle_activities%rowtype;
  total int;
  mine int;
begin
  select owner_id = actor into owns from public.circle_rooms r
    where r.id = rid and exists (select from public.circle_members m where m.room_id = r.id and m.user_id = actor)
    for update;
  select id into me from public.circle_members where user_id = actor and room_id = rid;
  if me is null or owns is null then raise exception 'circle_denied'; end if;
  if op in ('invite','revoke','remove','close') then
    if not owns then raise exception 'circle_denied'; end if;
    if op = 'invite' then
      if (select count(*) from public.circle_members where room_id = rid) >= 8 then
        raise exception 'circle_full';
      end if;
      insert into public.circle_invites(room_id,code_hash,expires_at)
      values(rid,sha256(invite_digest),clock_timestamp() + interval '24 hours')
      on conflict (room_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
    elsif op = 'close' then
      if confirmed is not true then raise exception 'circle_denied'; end if;
      delete from public.circle_rooms where id = rid;
    else
      if op = 'remove' then
        if confirmed is not true then raise exception 'circle_denied'; end if;
        delete from public.circle_members where room_id = rid and id = person and id <> me;
        if not found then raise exception 'circle_denied'; end if;
      end if;
      delete from public.circle_invites where room_id = rid;
    end if;
  elsif op = 'leave' then
    if owns or confirmed is not true then raise exception 'circle_denied'; end if;
    delete from public.circle_members where room_id = rid and id = me;
  elsif op = 'avatar' then
    update public.circle_members set avatar = choice where id = me and room_id = rid;
    if choice is null then
      delete from public.circle_visits where room_id = rid and host_id = me;
    end if;
  elsif op = 'visit' then
    if not exists (select from public.circle_members where room_id = rid and id = person
                   and id <> me and avatar is not null) then raise exception 'circle_denied'; end if;
    insert into public.circle_visits(room_id,visitor_id,host_id) values(rid,me,person)
      on conflict (room_id,visitor_id,host_id) do update set visited_at = clock_timestamp();
  elsif op = 'start' then
    if (select count(*) from public.circle_activities where room_id = rid) >= 24 then
      raise exception 'circle_tasks';
    end if;
    if choice = 'pair' and not exists (
      select from public.circle_members where room_id = rid and id = person and id <> me
    ) then raise exception 'circle_denied'; end if;
    if choice = 'lesson' and label not in ('prepare','retry','check') then
      raise exception 'circle_denied';
    end if;
    insert into public.circle_activities(room_id,author_id,kind,title,target,partner_id)
      values(rid,me,choice,btrim(label),amount,person);
  else
    select * into item from public.circle_activities where room_id = rid and id = aid;
    if not found then raise exception 'circle_denied'; end if;
    if op = 'accept' then
      if item.partner_id is distinct from me or item.accepted then raise exception 'circle_denied'; end if;
      update public.circle_activities set accepted = true where room_id = rid and id = aid;
    elsif op = 'discard' then
      if confirmed is not true or not (owns or item.author_id = me or item.partner_id is not distinct from me)
        then raise exception 'circle_denied'; end if;
      delete from public.circle_activities where room_id = rid and id = aid;
    elsif op in ('step','gift') then
      if item.kind = 'pair' and not item.accepted then raise exception 'circle_wait'; end if;
      select coalesce(sum(steps),0), coalesce(max(steps) filter (where member_id = me),0)
        into total, mine from public.circle_progress where room_id = rid and activity_id = aid;
      if op = 'step' then
        if item.kind = 'pair' and me not in (item.author_id,item.partner_id) then
          raise exception 'circle_denied';
        end if;
        if mine >= item.target or (item.kind = 'goal' and total >= item.target) then
          raise exception 'circle_done';
        end if;
        insert into public.circle_progress(room_id,activity_id,member_id,steps)
          values(rid,aid,me,1) on conflict (room_id,activity_id,member_id)
          do update set steps = excluded.steps + mine;
      else
        if (item.kind = 'pair' and total < item.target * 2) or (item.kind = 'goal' and total < item.target)
          or not exists (select from public.circle_progress where room_id = rid and activity_id = aid
                         and member_id = person and member_id <> me)
          then raise exception 'circle_reward'; end if;
        insert into public.circle_gifts(room_id,activity_id,sender_id,recipient_id,gift)
          values(rid,aid,me,person,choice) on conflict do nothing;
        if not found then raise exception 'circle_duplicate'; end if;
      end if;
    else
      raise exception 'circle_denied';
    end if;
  end if;
end
$$;
