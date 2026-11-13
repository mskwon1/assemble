ALTER TABLE "discord_interaction_action_bindings" ADD COLUMN "source_outbox_id" uuid;
--> statement-breakpoint
ALTER TABLE "discord_interaction_action_bindings" ADD CONSTRAINT "discord_interaction_action_bindings_source_outbox_id_notification_outbox_id_fk" FOREIGN KEY ("source_outbox_id") REFERENCES "public"."notification_outbox"("id") ON DELETE CASCADE;
--> statement-breakpoint
CREATE UNIQUE INDEX "discord_interaction_action_bindings_outbox_purpose_unique" ON "discord_interaction_action_bindings" USING btree ("source_outbox_id","purpose") WHERE "source_outbox_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "discord_interaction_action_bindings" ADD CONSTRAINT "discord_interaction_action_bindings_one_source_owner_check" CHECK (num_nonnulls("source_inbox_id", "source_outbox_id") <= 1);
--> statement-breakpoint
ALTER TABLE "discord_interaction_inbox" ADD COLUMN "component_mode" text DEFAULT 'action' NOT NULL;
--> statement-breakpoint
ALTER TABLE "discord_interaction_inbox" ADD CONSTRAINT "discord_interaction_inbox_component_mode_check" CHECK ("component_mode" IN ('action', 'status'));
