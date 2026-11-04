CREATE TABLE "steam_catalog_sync" (
	"id" integer PRIMARY KEY NOT NULL,
	"last_app_id" integer,
	"last_success_at" timestamp with time zone,
	"next_sync_at" timestamp with time zone,
	CONSTRAINT "steam_catalog_sync_id_one" CHECK ("steam_catalog_sync"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "steam_games" (
	"app_id" integer PRIMARY KEY NOT NULL,
	"name" text,
	"image_url" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "steam_games_name_index" ON "steam_games" USING btree ("name");
--> statement-breakpoint
INSERT INTO "steam_catalog_sync" ("id") VALUES (1);
