ALTER TABLE "events" DROP CONSTRAINT "events_period_kind_check";
--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "period_starts_at" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "period_ends_at" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "description" text;
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_period_kind_check" CHECK ("period_kind" IN ('week', 'month', 'undecided'));
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_period_bounds_check" CHECK (("period_kind" = 'undecided' AND "period_starts_at" IS NULL AND "period_ends_at" IS NULL AND "phase" IN ('uncoordinated', 'cancelled') AND "current_round_id" IS NULL AND "current_proposal_id" IS NULL) OR ("period_kind" IN ('week', 'month') AND "period_starts_at" IS NOT NULL AND "period_ends_at" IS NOT NULL AND "period_starts_at" < "period_ends_at"));
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_description_check" CHECK ("description" IS NULL OR char_length("description") BETWEEN 1 AND 500);
