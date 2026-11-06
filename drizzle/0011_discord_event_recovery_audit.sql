ALTER TABLE "discord_event_sync_jobs" ADD COLUMN "requested_by_member_id" uuid;
--> statement-breakpoint
ALTER TABLE "discord_event_sync_jobs" ADD COLUMN "remote_ownership_acknowledged_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "discord_event_sync_jobs" ADD COLUMN "duplicate_risk_acknowledged_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "discord_event_sync_jobs" ADD CONSTRAINT "discord_event_sync_jobs_requested_by_member_id_members_id_fk" FOREIGN KEY ("requested_by_member_id") REFERENCES "public"."members"("id");
--> statement-breakpoint
ALTER TABLE "discord_event_sync_attempts" ADD COLUMN "operator_action" text;
--> statement-breakpoint
ALTER TABLE "discord_event_sync_attempts" ADD COLUMN "operator_acknowledgement" text;
