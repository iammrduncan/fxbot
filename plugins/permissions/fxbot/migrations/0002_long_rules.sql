-- A rule for a long action, such as a script in a heredoc, didn't fit a btree index row, so Always allow failed. Rules
-- are unique by the action's md5 instead, which only keeps a rule from being saved twice.
alter table rules drop constraint if exists rules_bot_tool_input_key;
create unique index rules_once on rules (bot, tool, md5(input));
