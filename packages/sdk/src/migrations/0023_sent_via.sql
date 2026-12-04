-- The plugin the owner sent a message through, such as a chat app, which the chat shows as "via <label>".
alter table sent add column via text;
