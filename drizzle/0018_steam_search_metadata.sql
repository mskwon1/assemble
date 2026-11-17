CREATE TABLE "steam_game_search_metadata" (
  "app_id" integer PRIMARY KEY NOT NULL REFERENCES "steam_games"("app_id") ON DELETE cascade,
  "korean_name" text NOT NULL,
  "aliases" text[] DEFAULT '{}'::text[] NOT NULL,
  "current_players" integer,
  "popularity_checked_at" timestamp with time zone,
  "next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
  "lease_token" uuid,
  "lease_expires_at" timestamp with time zone,
  CONSTRAINT "steam_game_search_metadata_current_players_check" CHECK ("current_players" IS NULL OR "current_players" >= 0),
  CONSTRAINT "steam_game_search_metadata_checked_pair_check" CHECK (("current_players" IS NULL) = ("popularity_checked_at" IS NULL)),
  CONSTRAINT "steam_game_search_metadata_lease_pair_check" CHECK (("lease_token" IS NULL) = ("lease_expires_at" IS NULL))
);
--> statement-breakpoint
CREATE INDEX "steam_game_search_metadata_due_index" ON "steam_game_search_metadata" USING btree ("next_check_at");
--> statement-breakpoint
CREATE TABLE "steam_popularity_control" (
  "id" integer PRIMARY KEY NOT NULL,
  "next_request_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "steam_popularity_control_id_one" CHECK ("id" = 1)
);
--> statement-breakpoint
INSERT INTO "steam_popularity_control" ("id") VALUES (1);
