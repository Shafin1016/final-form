-- Final Form Versus: usernames and live 1v1 matches.
-- Same rule as every other table: row-level security ON, no policies, no grants for anon/authenticated.
-- Only the edge function (service role) reads or writes these; players reach them through /vs/* routes,
-- which check the player's Supabase Auth token first. Nothing here touches runs, stats or answers.

create table if not exists ff_profiles (
  uid        uuid primary key,                  -- auth.users id (anonymous sign-in)
  name       text not null check (name ~ '^[A-Za-z0-9_]{3,16}$'),
  name_key   text not null unique,              -- lower(name): usernames are unique ignoring case
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists ff_matches (
  id         uuid primary key,
  code       text not null check (code ~ '^[A-Z2-9]{5}$'),
  host       uuid not null,
  guest      uuid,
  status     text not null check (status in ('lobby', 'live', 'done')),
  state      jsonb not null,                    -- set, names, rounds, answers' tiers (see versus.ts)
  v          integer not null default 0,        -- optimistic lock: every write bumps it
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- an invite code is unique among open matches only; finished matches free their code
create unique index if not exists ff_matches_code_open on ff_matches (code) where status in ('lobby', 'live');
create index if not exists ff_matches_created on ff_matches (created_at);

alter table ff_profiles enable row level security;
alter table ff_matches  enable row level security;

grant usage on schema public to service_role;
grant select, insert, update, delete on table ff_profiles, ff_matches to service_role;
revoke all on table ff_profiles, ff_matches from anon, authenticated, public;
