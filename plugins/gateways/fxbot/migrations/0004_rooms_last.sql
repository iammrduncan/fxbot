-- The app's id for the newest message each room got from its place, so the next one comes with what was said there
-- since, read from the app.
alter table rooms add column last text;
