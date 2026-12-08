-- Discord stopped here when a bot moved to another fxbot with this app (fxbot 0.15.0): the bot's name, and when. One
-- app connects to one fxbot at a time. Connect again, in Settings › Gateways, clears it.
create table stopped (only_one boolean primary key default true check (only_one), name text not null, at timestamptz not null default now());
