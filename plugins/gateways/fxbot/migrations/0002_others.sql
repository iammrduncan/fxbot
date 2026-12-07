-- Others: whether each app answers people other than its owner in its shared places, such as a Discord server's
-- channels (others), each conversation there, one for each place and bot, apart from the bot's own chat (rooms), and
-- the places where a bot answers every message, not only those that call on it (listening).
alter table owners add column others boolean not null default false;

create table rooms (
  id serial primary key,
  gateway text not null,
  place text not null,
  bot text not null,
  session text not null,
  "where" text not null,
  cursor integer not null default 0,
  at timestamptz not null default now(),
  unique (gateway, place, bot)
);

create table listening (
  gateway text not null,
  place text not null,
  primary key (gateway, place)
);
