-- The summary a room's compacted conversation goes on from, by the owner's /compact or while idle, which the bot gets
-- ahead of its next message there, and then is cleared.
alter table rooms add column handoff text;
