-- No backfill. Only explicit opt-in creates a schedule.
create table story_schedules (
  user_id uuid primary key references users(id) on delete cascade,
  enabled boolean not null,
  month_end date not null,
  film_end date not null,
  check_at timestamptz not null default now()
);
create index story_schedule_due on story_schedules(check_at) where enabled;
alter table story_schedules enable row level security;
create policy story_schedule_owner on story_schedules
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
  with check (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);
