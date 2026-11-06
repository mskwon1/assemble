CREATE TABLE "discord_event_publication_settings" (
  "id" integer PRIMARY KEY NOT NULL,
  "enabled" boolean DEFAULT false NOT NULL,
  "revision" integer DEFAULT 0 NOT NULL,
  "guild_id" text,
  "public_origin" text,
  "verified_bot_user_id" text,
  "exposure_acknowledged_by_member_id" uuid,
  "exposure_acknowledged_at" timestamp with time zone,
  "enabled_at" timestamp with time zone,
  "disabled_at" timestamp with time zone,
  "rate_limited_until" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "discord_event_publication_settings_id_one" CHECK ("discord_event_publication_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "discord_event_bindings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "event_id" uuid NOT NULL,
  "proposal_id" uuid NOT NULL,
  "guild_id" text NOT NULL,
  "settings_revision" integer NOT NULL,
  "bot_user_id" text,
  "marker" text NOT NULL,
  "provider_event_id" text,
  "desired_state" text DEFAULT 'scheduled' NOT NULL,
  "observed_state" text DEFAULT 'unknown' NOT NULL,
  "sync_state" text DEFAULT 'pending' NOT NULL,
  "desired_revision" integer DEFAULT 1 NOT NULL,
  "error_code" text,
  "desired_payload" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "discord_event_bindings_desired_state_check" CHECK ("discord_event_bindings"."desired_state" IN ('scheduled', 'absent')),
  CONSTRAINT "discord_event_bindings_observed_state_check" CHECK ("discord_event_bindings"."observed_state" IN ('unknown', 'scheduled', 'active', 'completed', 'cancelled', 'deleted', 'mismatch')),
  CONSTRAINT "discord_event_bindings_sync_state_check" CHECK ("discord_event_bindings"."sync_state" IN ('pending', 'syncing', 'succeeded', 'failed', 'needs_attention'))
);
--> statement-breakpoint
CREATE TABLE "discord_event_sync_jobs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "binding_id" uuid NOT NULL,
  "revision" integer NOT NULL,
  "operation" text NOT NULL,
  "operation_key" text NOT NULL,
  "state" text DEFAULT 'pending' NOT NULL,
  "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "lease_token" uuid,
  "lease_expires_at" timestamp with time zone,
  "remote_target_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "discord_event_sync_jobs_operation_check" CHECK ("discord_event_sync_jobs"."operation" IN ('create', 'reconcile', 'inspect', 'restore', 'cleanup', 'adopt')),
  CONSTRAINT "discord_event_sync_jobs_state_check" CHECK ("discord_event_sync_jobs"."state" IN ('pending', 'leased', 'retry', 'blocked', 'succeeded', 'obsolete'))
);
--> statement-breakpoint
CREATE TABLE "discord_event_sync_attempts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "job_id" uuid NOT NULL,
  "binding_id" uuid NOT NULL,
  "revision" integer NOT NULL,
  "operation" text NOT NULL,
  "attempt_id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "request_started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "request_target_id" text,
  "request_marker" text,
  "outcome" text,
  "observed_at" timestamp with time zone,
  "candidate_provider_event_id" text,
  "operator_released_at" timestamp with time zone,
  "operator_released_by_member_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discord_event_publication_settings" ADD CONSTRAINT "discord_event_publication_settings_exposure_acknowledged_by_member_id_members_id_fk" FOREIGN KEY ("exposure_acknowledged_by_member_id") REFERENCES "public"."members"("id");
--> statement-breakpoint
ALTER TABLE "discord_event_bindings" ADD CONSTRAINT "discord_event_bindings_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE "discord_event_bindings" ADD CONSTRAINT "discord_event_bindings_proposal_id_event_schedule_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."event_schedule_proposals"("id") ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE "discord_event_sync_jobs" ADD CONSTRAINT "discord_event_sync_jobs_binding_id_discord_event_bindings_id_fk" FOREIGN KEY ("binding_id") REFERENCES "public"."discord_event_bindings"("id") ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE "discord_event_sync_attempts" ADD CONSTRAINT "discord_event_sync_attempts_job_id_discord_event_sync_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."discord_event_sync_jobs"("id") ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE "discord_event_sync_attempts" ADD CONSTRAINT "discord_event_sync_attempts_binding_id_discord_event_bindings_id_fk" FOREIGN KEY ("binding_id") REFERENCES "public"."discord_event_bindings"("id") ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE "discord_event_sync_attempts" ADD CONSTRAINT "discord_event_sync_attempts_operator_released_by_member_id_members_id_fk" FOREIGN KEY ("operator_released_by_member_id") REFERENCES "public"."members"("id");
--> statement-breakpoint
CREATE UNIQUE INDEX "discord_event_bindings_event_proposal_guild_unique" ON "discord_event_bindings" USING btree ("event_id","proposal_id","guild_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "discord_event_bindings_provider_event_unique" ON "discord_event_bindings" USING btree ("provider_event_id") WHERE "discord_event_bindings"."provider_event_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "discord_event_bindings_event_index" ON "discord_event_bindings" USING btree ("event_id","created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "discord_event_sync_jobs_binding_revision_operation_key_unique" ON "discord_event_sync_jobs" USING btree ("binding_id","revision","operation_key");
--> statement-breakpoint
CREATE INDEX "discord_event_sync_jobs_due_index" ON "discord_event_sync_jobs" USING btree ("state","next_attempt_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "discord_event_sync_attempts_attempt_id_unique" ON "discord_event_sync_attempts" USING btree ("attempt_id");
--> statement-breakpoint
CREATE INDEX "discord_event_sync_attempts_job_index" ON "discord_event_sync_attempts" USING btree ("job_id","created_at");
