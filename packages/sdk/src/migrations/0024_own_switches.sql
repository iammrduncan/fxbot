-- A bot's own switch for a plugin now counts when the plugin is for all bots too, so one bot can be left out of it. A
-- switch turned off used to count for nothing, as a plugin for chosen bots leaves out every bot not switched on: those
-- go, so every bot keeps the plugins it has.
delete from profile_plugins where not enabled;
-- Whether a bot reads and saves the team's memories. Every bot does until it's switched off in its settings.
alter table profiles add column team_memories boolean not null default true;
