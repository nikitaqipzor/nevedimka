-- The Telegram publication path keeps its own records. This queue tracks
-- one confirmed submission for each additional destination and source.
create table social_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  draft_id uuid references content_drafts(id) on delete cascade,
  content_version_id uuid references content_versions(id) on delete cascade,
  video_asset_id uuid references video_assets(id) on delete cascade,
  video_render_id uuid references video_renders(id) on delete cascade,
  platform text not null check (platform in ('instagram', 'x', 'threads')),
  body text not null,
  video_path text,
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'published', 'failed', 'uncertain')),
  external_id text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (draft_id is not null and content_version_id is not null
      and video_asset_id is null and video_render_id is null and video_path is null
      and platform in ('x', 'threads'))
    or
    (draft_id is null and content_version_id is null
      and video_asset_id is not null and video_render_id is not null and video_path is not null
      and platform in ('instagram', 'threads'))
  ),
  check ((status = 'published') = (external_id is not null)),
  check ((status in ('failed', 'uncertain')) = (error_message is not null))
);

create unique index uq_social_deliveries_draft_platform
  on social_deliveries(user_id, draft_id, platform) where draft_id is not null;
create unique index uq_social_deliveries_video_platform
  on social_deliveries(user_id, video_asset_id, platform) where video_asset_id is not null;
create index idx_social_deliveries_claimable
  on social_deliveries(platform, created_at, id) where status = 'queued';
create index idx_social_deliveries_sending
  on social_deliveries(updated_at) where status = 'sending';

alter table social_deliveries enable row level security;
create policy social_deliveries_owner on social_deliveries
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);
