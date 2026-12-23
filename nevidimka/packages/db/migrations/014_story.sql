-- Private diary and locally rendered films. No publication or delivery records.
create table story_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  day date not null,
  mission_id uuid references missions(id) on delete set null,
  note text not null default '' check (char_length(note) <= 3000),
  mime text check (mime in ('image/jpeg','video/mp4','video/webm','audio/mp4','audio/webm','audio/ogg','audio/mpeg','audio/wav')),
  bytes bytea check (octet_length(bytes) between 1 and 20971520),
  created_at timestamptz not null default now(),
  check ((mime is null) = (bytes is null)),
  check (btrim(note) <> '' or bytes is not null)
);
create index story_entries_days on story_entries(user_id,day,created_at);

create table story_exports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('month','documentary')),
  end_day date not null,
  fingerprint text not null,
  scenes jsonb not null check (jsonb_typeof(scenes) = 'array' and jsonb_array_length(scenes) between 3 and 20),
  status text not null default 'queued' check (status in ('queued','rendering','ready','failed')),
  attempts smallint not null default 0 check (attempts between 0 and 3),
  bytes bytea check (octet_length(bytes) between 1 and 20971520),
  skipped smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'ready') = (bytes is not null)),
  unique(user_id, fingerprint)
);
create index story_exports_queue on story_exports(created_at,id) where status in ('queued','rendering');
create unique index story_exports_one_active on story_exports(user_id) where status in ('queued','rendering');

alter table story_entries enable row level security;
alter table story_exports enable row level security;
create policy story_entries_owner on story_entries
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
  with check (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid
    and (mission_id is null or exists (
      select 1 from missions m where m.id = story_entries.mission_id and m.user_id = story_entries.user_id
    )));
create policy story_exports_owner on story_exports
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
  with check (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);
