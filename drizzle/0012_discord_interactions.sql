CREATE TABLE "discord_interaction_action_bindings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "member_id" uuid NOT NULL,
  "action_key" text NOT NULL,
  "normalized_payload" text NOT NULL,
  "message_id" text,
  "expires_at" timestamp with time zone NOT NULL,
  "consumed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discord_interaction_inbox" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "application_id" text NOT NULL,
  "interaction_id" text NOT NULL,
  "actor_member_id" uuid NOT NULL,
  "actor_subject" text NOT NULL,
  "source_kind" text NOT NULL,
  "guild_id" text,
  "channel_id" text,
  "action_binding_id" uuid,
  "command_name" text NOT NULL,
  "normalized_payload" text NOT NULL,
  "payload_digest" text NOT NULL,
  "encrypted_webhook_token" text,
  "token_expires_at" timestamp with time zone NOT NULL,
  "state" text DEFAULT 'pending' NOT NULL,
  "lease_token" uuid,
  "lease_expires_at" timestamp with time zone,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
  "receipt" text,
  "delivery_state" text DEFAULT 'pending' NOT NULL,
  "delivery_failure_code" text,
  "delivered_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "discord_interaction_inbox_source_kind_check" CHECK ("source_kind" IN ('guild_command', 'dm_component')),
  CONSTRAINT "discord_interaction_inbox_state_check" CHECK ("state" IN ('pending', 'leased', 'retry', 'completed', 'expired', 'failed')),
  CONSTRAINT "discord_interaction_inbox_delivery_state_check" CHECK ("delivery_state" IN ('pending', 'delivered', 'retry', 'failed', 'expired'))
);
--> statement-breakpoint
ALTER TABLE "discord_interaction_action_bindings" ADD CONSTRAINT "discord_interaction_action_bindings_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE "discord_interaction_inbox" ADD CONSTRAINT "discord_interaction_inbox_actor_member_id_members_id_fk" FOREIGN KEY ("actor_member_id") REFERENCES "public"."members"("id");
--> statement-breakpoint
ALTER TABLE "discord_interaction_inbox" ADD CONSTRAINT "discord_interaction_inbox_action_binding_id_discord_interaction_action_bindings_id_fk" FOREIGN KEY ("action_binding_id") REFERENCES "public"."discord_interaction_action_bindings"("id");
--> statement-breakpoint
CREATE UNIQUE INDEX "discord_interaction_action_bindings_action_key_unique" ON "discord_interaction_action_bindings" USING btree ("action_key");
--> statement-breakpoint
CREATE INDEX "discord_interaction_action_bindings_member_expiry_index" ON "discord_interaction_action_bindings" USING btree ("member_id","expires_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "discord_interaction_inbox_application_interaction_unique" ON "discord_interaction_inbox" USING btree ("application_id","interaction_id");
--> statement-breakpoint
CREATE INDEX "discord_interaction_inbox_due_index" ON "discord_interaction_inbox" USING btree ("state","next_attempt_at");
