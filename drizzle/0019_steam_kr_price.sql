ALTER TABLE "steam_games" ADD COLUMN "kr_price" jsonb;
--> statement-breakpoint
ALTER TABLE "steam_games" ADD COLUMN "kr_price_checked_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "steam_games" ADD COLUMN "kr_price_retry_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "steam_games" ADD COLUMN "kr_price_lease_token" uuid;
--> statement-breakpoint
CREATE INDEX "steam_games_kr_price_checked_at_index" ON "steam_games" USING btree ("kr_price_checked_at");
--> statement-breakpoint
CREATE INDEX "steam_games_kr_price_retry_at_index" ON "steam_games" USING btree ("kr_price_retry_at");
--> statement-breakpoint
CREATE TABLE "steam_price_control" (
  "id" integer PRIMARY KEY NOT NULL,
  "next_request_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "steam_price_control_id_one" CHECK ("id" = 1)
);
--> statement-breakpoint
INSERT INTO "steam_price_control" ("id") VALUES (1);
