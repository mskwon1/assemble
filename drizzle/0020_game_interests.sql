ALTER TABLE "steam_games"
  ADD COLUMN "community_tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "community_tags_checked_at" timestamptz,
  ADD COLUMN "community_tags_retry_at" timestamptz,
  ADD COLUMN "community_tags_lease_token" uuid;
--> statement-breakpoint
CREATE TABLE "game_interests" (
  "member_id" uuid NOT NULL REFERENCES "members"("id") ON DELETE CASCADE,
  "app_id" integer NOT NULL REFERENCES "steam_games"("app_id") ON DELETE CASCADE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("member_id", "app_id")
);
--> statement-breakpoint
CREATE INDEX "game_interests_app_id_index" ON "game_interests" ("app_id");
