CREATE TABLE "availability_ranges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"response_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	CONSTRAINT "availability_ranges_kind_check" CHECK ("availability_ranges"."kind" IN ('draft', 'submitted')),
	CONSTRAINT "availability_ranges_order_check" CHECK ("availability_ranges"."starts_at" < "availability_ranges"."ends_at")
);
--> statement-breakpoint
CREATE TABLE "availability_responses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"participation_id" uuid NOT NULL,
	"draft_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "availability_ranges" ADD CONSTRAINT "availability_ranges_response_id_availability_responses_id_fk" FOREIGN KEY ("response_id") REFERENCES "public"."availability_responses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availability_responses" ADD CONSTRAINT "availability_responses_round_id_availability_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."availability_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availability_responses" ADD CONSTRAINT "availability_responses_participation_id_event_participations_id_fk" FOREIGN KEY ("participation_id") REFERENCES "public"."event_participations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "availability_ranges_response_kind_index" ON "availability_ranges" USING btree ("response_id","kind","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "availability_responses_round_participation_unique" ON "availability_responses" USING btree ("round_id","participation_id");