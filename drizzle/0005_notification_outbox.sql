CREATE TABLE "notification_provider_controls" (
	"provider" text PRIMARY KEY NOT NULL,
	"global_rate_limited_until" timestamp with time zone,
	"credential_blocked_at" timestamp with time zone,
	"block_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "notification_provider_controls" ("provider") VALUES ('discord');
--> statement-breakpoint
CREATE TABLE "notification_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"payload_version" integer NOT NULL,
	"payload" text NOT NULL,
	"semantic_key" text NOT NULL,
	"recipient_key" text NOT NULL,
	"resolved_recipient_member_id" uuid,
	"resolved_delivery_generation" integer,
	"scheduled_at" timestamp with time zone NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"state" text DEFAULT 'scheduled' NOT NULL,
	"lease_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"delivery_cycle_count" integer DEFAULT 0 NOT NULL,
	"first_attempted_at" timestamp with time zone,
	"last_attempted_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"failure_code" text,
	"final_message_id" text,
	"final_channel_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_resolved_recipient_member_id_members_id_fk" FOREIGN KEY ("resolved_recipient_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "notification_outbox_semantic_recipient_unique" ON "notification_outbox" USING btree ("kind","semantic_key","recipient_key");
--> statement-breakpoint
CREATE INDEX "notification_outbox_due_index" ON "notification_outbox" USING btree ("state","next_attempt_at");
