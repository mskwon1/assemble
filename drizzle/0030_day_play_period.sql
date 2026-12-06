ALTER TABLE "events" DROP CONSTRAINT "events_period_bounds_check";
--> statement-breakpoint
ALTER TABLE "events" DROP CONSTRAINT "events_period_kind_check";
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_period_kind_check" CHECK ("period_kind" IN ('day', 'week', 'month', 'undecided'));
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_period_bounds_check" CHECK (("period_kind" = 'undecided' AND "period_starts_at" IS NULL AND "period_ends_at" IS NULL AND "phase" IN ('uncoordinated', 'cancelled') AND "current_round_id" IS NULL AND "current_proposal_id" IS NULL) OR ("period_kind" IN ('day', 'week', 'month') AND "period_starts_at" IS NOT NULL AND "period_ends_at" IS NOT NULL AND "period_starts_at" < "period_ends_at"));
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_day_bounds_check" CHECK (period_kind <> 'day' OR ((period_starts_at AT TIME ZONE 'Asia/Seoul')::time = time '00:00' AND period_ends_at = period_starts_at + interval '24 hours'));
