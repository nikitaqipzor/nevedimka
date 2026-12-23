-- Additive only. Reels never create a publication or a social outbox row.
create table reel_assets (
  user_id uuid not null references users(id) on delete cascade,
  digest text not null check(length(digest)=64),
  mime text not null,
  bytes bytea not null check(octet_length(bytes) between 1 and 157286400),
  primary key(user_id,digest)
);

create table reel_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  revision int not null check(revision>0),
  fingerprint text not null,
  plan jsonb not null check(jsonb_typeof(plan)='object'),
  status text not null default 'draft' check(status in
    ('draft','queued','speech','editing','checking','ready','failed','cancelled')),
  attempts int not null default 0 check(attempts between 0 and 3),
  reason text,
  output bytea check(octet_length(output) between 1 and 20971520),
  created_at timestamptz not null default now(),
  queued_at timestamptz,
  updated_at timestamptz not null default now(),
  check ((status='ready')=(output is not null)),
  unique(user_id,revision)
);
create index reel_pending on reel_versions(queued_at,id)
  where status in ('queued','speech','editing','checking');
create index reel_lookup on reel_versions(user_id,fingerprint);
alter table reel_assets enable row level security;
alter table reel_versions enable row level security;
create policy reel_assets_owner on reel_assets
  using(user_id=nullif(current_setting('app.current_user_id',true),'')::uuid)
  with check(user_id=nullif(current_setting('app.current_user_id',true),'')::uuid);
create policy reel_versions_owner on reel_versions
  using(user_id=nullif(current_setting('app.current_user_id',true),'')::uuid)
  with check(user_id=nullif(current_setting('app.current_user_id',true),'')::uuid);
