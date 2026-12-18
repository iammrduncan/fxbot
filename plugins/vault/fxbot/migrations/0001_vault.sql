-- The vault's items. `plain` holds the fields bots may read; `sealed` the secret ones, sealed with the vault's own key,
-- with the item's id bound in. `sites` are a login's origins, or the hosts a key is for. `bots` may use it.
create table items (
  id text primary key,
  kind text not null check (kind in ('login', 'card', 'contact', 'key')),
  name text not null,
  hint text not null default '',
  sites text[] not null default '{}',
  plain jsonb not null default '{}',
  sealed text not null default '',
  bots text[] not null default '{}',
  made_at timestamptz not null default now(),
  used_at timestamptz
);
create unique index items_name on items (lower(name));

-- The forms bots asked for, kept 30 days. `fields` and `submit` are where on the page to type it when it's filled, as
-- the bot gave them, and `label` its session's, for its browser tab.
create table asks (
  id text primary key,
  bot text not null,
  session text not null,
  label text,
  kind text not null check (kind in ('login', 'card', 'contact', 'key', 'code')),
  name text not null,
  why text not null default '',
  site text not null default '',
  variable text not null default '',
  fields jsonb,
  submit text not null default '',
  state text not null default 'open' check (state in ('open', 'filled', 'declined', 'expired')),
  at timestamptz not null default now(),
  done_at timestamptz
);
create index asks_open on asks (bot) where state = 'open';
