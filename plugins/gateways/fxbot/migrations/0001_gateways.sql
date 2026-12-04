-- Who each chat app answers: the owner's account there, once paired, and how many messages and presses from anyone
-- else it ignored since.
create table owners (
  gateway text primary key,
  account text not null,
  name text not null default '',
  ignored integer not null default 0,
  at timestamptz not null default now()
);

-- Each bot's place in each chat app: the app's id for it, "" for the main chat, the name it was given, and the look
-- whose face it was given, if any.
create table places (
  gateway text not null,
  bot text not null,
  place text not null,
  name text not null,
  look text,
  primary key (gateway, bot)
);

-- Where each message the owner sent from a chat app came from, so the turn it starts or joins answers there. Kept 30
-- days.
create table origins (
  message_id text primary key,
  gateway text not null,
  place text not null,
  at timestamptz not null default now()
);

-- How far each bot's own chat has been followed, kept after each turn's end, so a restart sends what it missed and
-- nothing twice.
create table follows (
  bot text primary key,
  session text,
  cursor integer not null
);

-- The message showing each of permissions' open cards in each app, and what it says, so it can be closed after a
-- restart.
create table cards (
  ask integer not null,
  gateway text not null,
  place text not null,
  shown text not null,
  text text not null,
  primary key (ask, gateway)
);
