-- No backfill. An analysis is only created on an explicit request.
create table idea_incubator (
  user_id uuid not null references users(id) on delete cascade,
  idea_id uuid not null references ideas(id) on delete cascade,
  review_id uuid not null default gen_random_uuid(),
  lease_until timestamptz,
  analysis jsonb,
  planned jsonb not null default '{}'::jsonb,
  primary key (user_id, idea_id),
  check (jsonb_typeof(planned) = 'object'),
  check (analysis is null or (
    lease_until is null and jsonb_typeof(analysis) = 'object'
    and analysis ? 'tasks' and jsonb_typeof(analysis->'tasks') = 'array'
    and jsonb_array_length(analysis->'tasks') between 2 and 3
  ))
);

alter table idea_incubator enable row level security;
create policy idea_incubator_owner on idea_incubator
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid)
  with check (
    user_id = nullif(current_setting('app.current_user_id', true), '')::uuid
    and exists (
      select 1 from ideas i where i.id = idea_incubator.idea_id and i.user_id = idea_incubator.user_id
    )
  );
