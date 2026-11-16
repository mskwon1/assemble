CREATE TABLE "discord_channel_status_settings" (
  "id" integer PRIMARY KEY NOT NULL,
  "enabled" boolean DEFAULT false NOT NULL,
  "revision" integer DEFAULT 0 NOT NULL,
  "guild_id" text,
  "channel_id" text,
  "public_origin" text,
  "enabled_at" timestamp with time zone,
  "disabled_at" timestamp with time zone,
  "rate_limited_until" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "discord_channel_status_settings_id_one" CHECK ("discord_channel_status_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "discord_channel_status_bindings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
  "guild_id" text NOT NULL,
  "channel_id" text NOT NULL,
  "public_origin" text NOT NULL,
  "settings_revision" integer NOT NULL,
  "message_id" text,
  "applied_fingerprint" text,
  "sync_state" text DEFAULT 'pending' NOT NULL,
  "error_code" text,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
  "lease_token" uuid,
  "lease_expires_at" timestamp with time zone,
  "create_nonce" text,
  "create_started_at" timestamp with time zone,
  "create_unknown_at" timestamp with time zone,
  "recreated_at" timestamp with time zone,
  "recreated_by_member_id" uuid REFERENCES "members"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "discord_channel_status_bindings_sync_state_check" CHECK ("discord_channel_status_bindings"."sync_state" IN ('pending', 'syncing', 'succeeded', 'retry', 'needs_attention', 'disabled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "discord_channel_status_bindings_event_unique" ON "discord_channel_status_bindings" USING btree ("event_id");
--> statement-breakpoint
CREATE INDEX "discord_channel_status_bindings_due_index" ON "discord_channel_status_bindings" USING btree ("sync_state","next_attempt_at");
