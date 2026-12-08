-- Moving a bot to another fxbot (docs/_completed/phases/move-a-bot.md). `moved_at` is when a bot left: it runs nothing here, until
-- it's deleted or brought back. `library_ids` gives an item a bot brought another id, the one its chats, pages, and
-- routines name, when this fxbot held the same bytes already under an id of its own.
alter table profiles add column moved_at timestamptz;
create table library_ids (id text primary key, item_id text not null references library on delete cascade);
