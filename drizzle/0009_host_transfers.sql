CREATE TABLE "event_host_transfers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "event_id" uuid NOT NULL,
  "from_member_id" uuid NOT NULL,
  "to_participation_id" uuid NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone,
  CONSTRAINT "event_host_transfers_status_check" CHECK ("event_host_transfers"."status" IN ('pending', 'accepted', 'rejected', 'superseded', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "event_host_transfers" ADD CONSTRAINT "event_host_transfers_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE "event_host_transfers" ADD CONSTRAINT "event_host_transfers_from_member_id_members_id_fk" FOREIGN KEY ("from_member_id") REFERENCES "public"."members"("id");
--> statement-breakpoint
ALTER TABLE "event_host_transfers" ADD CONSTRAINT "event_host_transfers_to_participation_id_event_participations_id_fk" FOREIGN KEY ("to_participation_id") REFERENCES "public"."event_participations"("id");
--> statement-breakpoint
CREATE UNIQUE INDEX "event_host_transfers_pending_event_unique" ON "event_host_transfers" USING btree ("event_id") WHERE "event_host_transfers"."status" = 'pending';
--> statement-breakpoint
CREATE INDEX "event_host_transfers_target_index" ON "event_host_transfers" USING btree ("to_participation_id","created_at");
