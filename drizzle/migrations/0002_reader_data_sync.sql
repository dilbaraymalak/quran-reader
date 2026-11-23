ALTER TABLE "user_preferences" ADD COLUMN "reader_data" jsonb DEFAULT '{"bookmarks":[],"lastBookmark":null,"favorites":[],"daily":{"days":{}},"notes":{},"highlights":{}}'::jsonb NOT NULL;
