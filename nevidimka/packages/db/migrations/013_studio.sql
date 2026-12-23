create table studio_uploads (
  user_id uuid not null references users(id) on delete cascade,
  id uuid not null,
  mime text not null check (mime in ('image/jpeg','image/png','video/mp4')),
  bytes bytea not null check (octet_length(bytes) between 1 and 20971520),
  caption text not null,
  channel_id text,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table studio_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  upload_id uuid not null,
  platform text not null check (platform in ('telegram','instagram','threads')),
  status text not null default 'queued'
    check (status in ('queued','sending','published','failed','uncertain')),
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, upload_id) references studio_uploads(user_id, id) on delete cascade,
  unique (user_id, upload_id, platform),
  check ((status = 'published') = (external_id is not null))
);

create index idx_studio_queue on studio_deliveries(created_at, id) where status = 'queued';

alter table studio_uploads enable row level security;
alter table studio_deliveries enable row level security;
create policy studio_uploads_owner on studio_uploads
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);
create policy studio_deliveries_owner on studio_deliveries
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);
