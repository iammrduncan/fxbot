-- The bot that answers every message in each listening place, or null for the bot the app's main chat answers as.
alter table listening add column bot text;
