-- fxbot sets search_path to plugin_spudguard and removes the schema on uninstall.
create table snapshots (
  demo boolean primary key,
  counts jsonb not null,
  seen_at timestamptz not null default now()
);

-- A retry reuses the batch's chat message id, even across a restart.
create table alerts (
  bot text not null,
  kind text not null check (kind in ('case', 'audit')),
  fingerprint text not null,
  batch text not null,
  seen_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (bot, kind, fingerprint)
);
create index on alerts (bot, seen_at) where sent_at is null;

create table advisory_notes (
  id bigserial primary key,
  demo boolean not null,
  bot text not null,
  kind text not null check (kind in ('advisory-note', 'propose-window')),
  sealed bytea not null,
  created_at timestamptz not null default now()
);
create index on advisory_notes (created_at);
