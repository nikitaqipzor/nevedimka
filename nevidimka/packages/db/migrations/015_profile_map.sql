-- No backfill: only entries explicitly added to this user's map.
create table profile_map_entries (
  user_id uuid not null references users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  origin text not null check (origin in ('manual', 'reviewed')),
  revision integer not null default 1 check (revision > 0),
  primary key (user_id, id)
);

create table profile_map_versions (
  user_id uuid not null,
  entry_id uuid not null,
  revision integer not null check (revision > 0),
  category text not null check (category in (
    'interests', 'skills', 'achievements', 'values', 'ambitions', 'learning', 'decisions', 'productivity'
  )),
  body text not null check (char_length(body) between 1 and 600 and btrim(body) <> ''),
  recorded_at timestamptz not null default now(),
  event_id bigint generated always as identity,
  primary key (user_id, entry_id, revision),
  foreign key (user_id, entry_id) references profile_map_entries(user_id, id) on delete cascade
);

create unique index profile_map_timeline on profile_map_versions(user_id, event_id desc);

alter table profile_map_entries enable row level security;
alter table profile_map_entries force row level security;
create policy profile_map_entries_owner on profile_map_entries
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
  with check (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);

alter table profile_map_versions enable row level security;
alter table profile_map_versions force row level security;
create policy profile_map_versions_owner on profile_map_versions
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
  with check (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);
