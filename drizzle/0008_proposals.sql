ALTER TABLE "events" ADD COLUMN "current_proposal_id" uuid;
--> statement-breakpoint
CREATE TABLE "event_schedule_proposals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "event_id" uuid NOT NULL,
  "source_round_id" uuid NOT NULL,
  "proposer_participation_id" uuid NOT NULL,
  "starts_at" timestamp with time zone NOT NULL,
  "ends_at" timestamp with time zone NOT NULL,
  "deadline_at" timestamp with time zone NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone,
  CONSTRAINT "event_schedule_proposals_status_check" CHECK ("event_schedule_proposals"."status" IN ('pending', 'final', 'rejected', 'cancelled')),
  CONSTRAINT "event_schedule_proposals_order_check" CHECK ("event_schedule_proposals"."starts_at" < "event_schedule_proposals"."ends_at")
);
--> statement-breakpoint
CREATE TABLE "proposal_responses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "proposal_id" uuid NOT NULL,
  "participation_id" uuid NOT NULL,
  "answer" text NOT NULL,
  "responded_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "proposal_responses_answer_check" CHECK ("proposal_responses"."answer" IN ('agree', 'reject'))
);
--> statement-breakpoint
ALTER TABLE "event_schedule_proposals" ADD CONSTRAINT "event_schedule_proposals_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE "event_schedule_proposals" ADD CONSTRAINT "event_schedule_proposals_source_round_id_availability_rounds_id_fk" FOREIGN KEY ("source_round_id") REFERENCES "public"."availability_rounds"("id");
--> statement-breakpoint
ALTER TABLE "event_schedule_proposals" ADD CONSTRAINT "event_schedule_proposals_proposer_participation_id_event_participations_id_fk" FOREIGN KEY ("proposer_participation_id") REFERENCES "public"."event_participations"("id");
--> statement-breakpoint
ALTER TABLE "proposal_responses" ADD CONSTRAINT "proposal_responses_proposal_id_event_schedule_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."event_schedule_proposals"("id") ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE "proposal_responses" ADD CONSTRAINT "proposal_responses_participation_id_event_participations_id_fk" FOREIGN KEY ("participation_id") REFERENCES "public"."event_participations"("id");
--> statement-breakpoint
CREATE INDEX "event_schedule_proposals_event_index" ON "event_schedule_proposals" USING btree ("event_id","created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "proposal_responses_proposal_participation_unique" ON "proposal_responses" USING btree ("proposal_id","participation_id");
