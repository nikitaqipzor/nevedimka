-- Opt-in daily posts. No backfill: earlier steps have no trustworthy dates.
create table circle_reports (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  member_id uuid not null,
  day date not null,
  result text not null check (length(btrim(result)) between 1 and 1000),
  note text not null check (length(note) <= 500),
  mime text check (mime in ('image/jpeg','video/mp4','video/webm')),
  media bytea check (octet_length(media) between 1 and 20971520),
  audience uuid[] not null,
  created_at timestamptz not null default clock_timestamp(),
  check ((mime is null) = (media is null)),
  unique (room_id,id),
  unique (room_id,day,member_id),
  foreign key (room_id,member_id) references circle_members(room_id,id) on delete cascade
);

create table circle_comments (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  report_id uuid not null,
  member_id uuid not null,
  message text not null check (length(btrim(message)) between 1 and 500),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (room_id,member_id) references circle_members(room_id,id) on delete cascade,
  foreign key (room_id,report_id) references circle_reports(room_id,id) on delete cascade
);
create index circle_comments_thread on circle_comments(room_id,report_id,created_at);

create table circle_reactions (
  room_id uuid not null,
  report_id uuid not null,
  member_id uuid not null,
  kind text not null check (kind in ('support','fire','clap')),
  primary key (room_id,report_id,member_id),
  foreign key (room_id,member_id) references circle_members(room_id,id) on delete cascade,
  foreign key (room_id,report_id) references circle_reports(room_id,id) on delete cascade
);

-- Daily counters survive task removal but never membership removal.
create table circle_daily_steps (
  room_id uuid not null,
  day date not null,
  member_id uuid not null,
  activity_id uuid not null,
  steps int not null check (steps > 0),
  primary key (room_id,day,member_id,activity_id),
  foreign key (room_id,member_id) references circle_members(room_id,id) on delete cascade
);

alter table circle_reports enable row level security;
alter table circle_comments enable row level security;
alter table circle_reactions enable row level security;
alter table circle_daily_steps enable row level security;

create policy circle_report_read on circle_reports for select using (
  exists (select from circle_members m where m.room_id = circle_reports.room_id and m.id = any(circle_reports.audience))
);
create policy circle_comment_read on circle_comments for select using (
  exists (select from circle_reports r where r.room_id = circle_comments.room_id and r.id = circle_comments.report_id)
);
create policy circle_reaction_read on circle_reactions for select using (
  exists (select from circle_reports r where r.room_id = circle_reactions.room_id and r.id = circle_reactions.report_id)
);
create policy circle_daily_read on circle_daily_steps for select using (
  room_id in (select room_id from circle_members)
);

create function circle_record_steps() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  delta int := new.steps;
begin
  if tg_op = 'UPDATE' then delta := new.steps - old.steps; end if;
  if delta > 0 then
    insert into public.circle_daily_steps(room_id,day,member_id,activity_id,steps)
      values(new.room_id,(clock_timestamp() at time zone 'UTC')::date,new.member_id,new.activity_id,delta)
      on conflict (room_id,day,member_id,activity_id)
      do update set steps = circle_daily_steps.steps + excluded.steps;
  end if;
  return new;
end
$$;
revoke execute on function circle_record_steps() from public;
create trigger circle_daily_step_log after insert or update of steps on circle_progress
  for each row execute function circle_record_steps();

-- The same room lock as circle_act serializes writes against kicks and closure.
create function circle_report_act(
  rid uuid, op text, post_id uuid, comment_id uuid, for_day date,
  body text, extra text, media_type text, attachment bytea, consent boolean, expected_members uuid[]
) returns uuid language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actor uuid := public.circle_actor('UPDATE');
  me uuid;
  owns boolean;
  since date;
  today date := (clock_timestamp() at time zone 'UTC')::date;
  author uuid;
  result_id uuid;
  recipients uuid[];
begin
  select r.owner_id = actor into owns from public.circle_rooms r
    where r.id = rid and exists (select from public.circle_members m where m.room_id = r.id and m.user_id = actor)
    for update;
  select id,(joined_at at time zone 'UTC')::date into me,since
    from public.circle_members where room_id = rid and user_id = actor;
  if me is null or owns is null then raise exception 'circle_denied'; end if;
  if op = 'publish' then
    if consent is not true or for_day is null or for_day < since or for_day > today then
      raise exception 'circle_report_day';
    end if;
    recipients := array(select id from public.circle_members where room_id = rid order by id);
    if expected_members is distinct from recipients then raise exception 'circle_audience_changed'; end if;
    if attachment is not null and (select coalesce(sum(octet_length(media)),0)
       from public.circle_reports where room_id = rid and member_id = me) + octet_length(attachment) > 209715200
      then raise exception 'circle_report_quota'; end if;
    insert into public.circle_reports(room_id,member_id,day,result,note,mime,media,audience)
    values(rid,me,for_day,btrim(body),btrim(extra),media_type,attachment,recipients)
    on conflict (room_id,day,member_id) do nothing returning id into result_id;
    if not found then raise exception 'circle_report_duplicate'; end if;
    return result_id;
  end if;
  select member_id into author from public.circle_reports
    where room_id = rid and id = post_id and me = any(audience);
  if not found then raise exception 'circle_denied'; end if;
  if op = 'withdraw' and consent is true and (owns or me = author) then
    delete from public.circle_reports where room_id = rid and id = post_id;
  elsif op = 'comment' then
    if (select count(*) from public.circle_comments where room_id = rid and report_id = post_id) >= 50
      then raise exception 'circle_thread_full'; end if;
    insert into public.circle_comments(room_id,report_id,member_id,message)
      values(rid,post_id,me,btrim(body)) returning id into result_id;
    return result_id;
  elsif op = 'removeComment' and consent is true then
    delete from public.circle_comments where room_id = rid and report_id = post_id
      and id = comment_id and (member_id = me or owns or author = me);
    if not found then raise exception 'circle_denied'; end if;
  elsif op = 'react' and me <> author then
    if body is null then
      delete from public.circle_reactions where room_id = rid and report_id = post_id and member_id = me;
    else
      insert into public.circle_reactions(room_id,report_id,member_id,kind) values(rid,post_id,me,body)
        on conflict (room_id,report_id,member_id) do update set kind = excluded.kind;
    end if;
  else
    raise exception 'circle_denied';
  end if;
  return post_id;
end
$$;
