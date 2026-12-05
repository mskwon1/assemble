CREATE TABLE "steam_kr_store_items" (
  "app_id" integer PRIMARY KEY REFERENCES "steam_games"("app_id") ON DELETE CASCADE,
  "store_name" text,
  "review_count" integer CHECK ("review_count" >= 0),
  "checked_at" timestamptz NOT NULL
);
