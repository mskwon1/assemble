ALTER TABLE "discord_interaction_action_bindings" ADD COLUMN "purpose" text;
--> statement-breakpoint
ALTER TABLE "discord_interaction_action_bindings" ADD COLUMN "source_kind" text;
--> statement-breakpoint
ALTER TABLE "discord_interaction_action_bindings" ADD COLUMN "guild_id" text;
--> statement-breakpoint
ALTER TABLE "discord_interaction_action_bindings" ADD COLUMN "channel_id" text;
--> statement-breakpoint
ALTER TABLE "discord_interaction_action_bindings" ADD COLUMN "source_inbox_id" uuid;
--> statement-breakpoint
ALTER TABLE "discord_interaction_action_bindings" ADD COLUMN "activated_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "discord_interaction_action_bindings" ADD CONSTRAINT "discord_interaction_action_bindings_source_inbox_id_discord_interaction_inbox_id_fk" FOREIGN KEY ("source_inbox_id") REFERENCES "public"."discord_interaction_inbox"("id") ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX "discord_interaction_action_bindings_source_inbox_index" ON "discord_interaction_action_bindings" USING btree ("source_inbox_id");
--> statement-breakpoint
ALTER TABLE "discord_interaction_inbox" DROP CONSTRAINT "discord_interaction_inbox_source_kind_check";
--> statement-breakpoint
ALTER TABLE "discord_interaction_inbox" ADD CONSTRAINT "discord_interaction_inbox_source_kind_check" CHECK ("source_kind" IN ('guild_command', 'guild_component', 'dm_component'));
