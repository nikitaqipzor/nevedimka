-- The queue and the sealed contents have different read permissions.
create table capsule_envelopes (
  user_id uuid not null references users(id) on delete cascade,
  id uuid not null,
  term text not null check (term in ('week','month','halfYear','year')),
  timezone text not null,
  created_at timestamptz not null default now(),
  deliver_at timestamptz not null check (deliver_at > created_at),
  opened_at timestamptz check (opened_at >= deliver_at),
  notice text not null default 'pending'
    check (notice in ('pending','sending','sent','failed','uncertain')),
  attempts int not null default 0 check (attempts between 0 and 5),
  next_attempt timestamptz not null check (next_attempt >= deliver_at),
  primary key (user_id, id),
  unique (user_id, id, deliver_at)
);

create index capsule_queue on capsule_envelopes(next_attempt)
  where notice in ('pending','sending') and opened_at is null;

create table capsule_contents (
  user_id uuid not null,
  id uuid not null,
  deliver_at timestamptz not null,
  letter text not null check (length(letter) <= 4000),
  mime text check (mime in ('image/jpeg','video/mp4')),
  media bytea check (octet_length(media) between 1 and 20971520),
  goals jsonb not null check (jsonb_typeof(goals) = 'array'),
  primary key (user_id, id),
  foreign key (user_id, id, deliver_at)
    references capsule_envelopes(user_id, id, deliver_at) on delete cascade,
  check ((mime is null) = (media is null)),
  check (length(trim(letter)) > 0 or media is not null)
);

alter table capsule_envelopes enable row level security;
alter table capsule_contents enable row level security;
create policy capsule_envelopes_owner on capsule_envelopes
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid);
-- No UPDATE or DELETE policy on the payload, even for its owner.
create policy capsule_seal on capsule_contents for insert
  with check (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid
              and deliver_at > now());
create policy capsule_unseal on capsule_contents for select
  using (user_id = nullif(current_setting('app.current_user_id', true), '')::uuid
         and deliver_at <= now());
