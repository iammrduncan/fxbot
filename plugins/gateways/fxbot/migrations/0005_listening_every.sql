-- Whether the bot picked for a place answers every message there, or, in a private bot's place, only those that call on
-- it (docs/_completed/phases/private-channels.md). A place a private bot was picked for stays its own either way.
alter table listening add column every boolean not null default true;
