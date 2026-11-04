CREATE TABLE "availability_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"deadline_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_cancellation_recipients" (
	"cancellation_id" uuid NOT NULL,
	"participation_id" uuid NOT NULL,
	"member_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_cancellations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"cancelled_by_member_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_commands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"command_id" text NOT NULL,
	"kind" text NOT NULL,
	"normalized_payload" text NOT NULL,
	"result" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_participations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_app_id" integer NOT NULL,
	"host_member_id" uuid NOT NULL,
	"recruitment_status" text DEFAULT 'open' NOT NULL,
	"phase" text DEFAULT 'uncoordinated' NOT NULL,
	"period_kind" text NOT NULL,
	"period_starts_at" timestamp with time zone NOT NULL,
	"period_ends_at" timestamp with time zone NOT NULL,
	"minimum" integer NOT NULL,
	"capacity" integer NOT NULL,
	"duration_minutes" integer NOT NULL,
	"current_round_id" uuid,
	"participant_version" integer DEFAULT 1 NOT NULL,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_period_kind_check" CHECK ("events"."period_kind" IN ('week', 'month')),
	CONSTRAINT "events_recruitment_status_check" CHECK ("events"."recruitment_status" IN ('open', 'closed')),
	CONSTRAINT "events_phase_check" CHECK ("events"."phase" IN ('uncoordinated', 'availability', 'proposed', 'final', 'cancelled')),
	CONSTRAINT "events_capacity_check" CHECK ("events"."minimum" > 0 AND "events"."capacity" >= "events"."minimum"),
	CONSTRAINT "events_duration_check" CHECK ("events"."duration_minutes" > 0 AND mod("events"."duration_minutes", 30) = 0)
);
--> statement-breakpoint
ALTER TABLE "availability_rounds" ADD CONSTRAINT "availability_rounds_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_cancellation_recipients" ADD CONSTRAINT "event_cancellation_recipients_cancellation_id_event_cancellations_id_fk" FOREIGN KEY ("cancellation_id") REFERENCES "public"."event_cancellations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_cancellation_recipients" ADD CONSTRAINT "event_cancellation_recipients_participation_id_event_participations_id_fk" FOREIGN KEY ("participation_id") REFERENCES "public"."event_participations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_cancellation_recipients" ADD CONSTRAINT "event_cancellation_recipients_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_cancellations" ADD CONSTRAINT "event_cancellations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_cancellations" ADD CONSTRAINT "event_cancellations_cancelled_by_member_id_members_id_fk" FOREIGN KEY ("cancelled_by_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_commands" ADD CONSTRAINT "event_commands_actor_member_id_members_id_fk" FOREIGN KEY ("actor_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_participations" ADD CONSTRAINT "event_participations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_participations" ADD CONSTRAINT "event_participations_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_game_app_id_steam_games_app_id_fk" FOREIGN KEY ("game_app_id") REFERENCES "public"."steam_games"("app_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_host_member_id_members_id_fk" FOREIGN KEY ("host_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "availability_rounds_event_index" ON "availability_rounds" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "event_cancellation_recipients_unique" ON "event_cancellation_recipients" USING btree ("cancellation_id","participation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_commands_actor_command_unique" ON "event_commands" USING btree ("actor_member_id","command_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_participations_current_member_unique" ON "event_participations" USING btree ("event_id","member_id") WHERE "event_participations"."left_at" IS NULL;--> statement-breakpoint
CREATE INDEX "event_participations_current_event_index" ON "event_participations" USING btree ("event_id","joined_at");--> statement-breakpoint
CREATE INDEX "events_current_index" ON "events" USING btree ("recruitment_status","phase","created_at");