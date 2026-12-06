ALTER TABLE discord_recruitment_announcements
  ADD COLUMN card_version integer NOT NULL DEFAULT 1,
  ADD COLUMN share_description boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE INDEX discord_recruitment_announcements_upgrade ON discord_recruitment_announcements(event_id)
  WHERE card_version < 2 AND message_id IS NOT NULL AND error_code IS NULL;
--> statement-breakpoint
DROP TRIGGER recruitment_announcement_changed ON events;
--> statement-breakpoint
CREATE TRIGGER recruitment_announcement_changed
AFTER UPDATE OF game_app_id, recruitment_mode, minimum, capacity, recruitment_status, phase, current_proposal_id, participant_version, period_kind, period_starts_at, period_ends_at, duration_minutes, description ON events
FOR EACH ROW WHEN (
  (OLD.game_app_id, OLD.recruitment_mode, OLD.minimum, OLD.capacity, OLD.recruitment_status, OLD.phase, OLD.current_proposal_id, OLD.participant_version, OLD.period_kind, OLD.period_starts_at, OLD.period_ends_at, OLD.duration_minutes, OLD.description)
  IS DISTINCT FROM
  (NEW.game_app_id, NEW.recruitment_mode, NEW.minimum, NEW.capacity, NEW.recruitment_status, NEW.phase, NEW.current_proposal_id, NEW.participant_version, NEW.period_kind, NEW.period_starts_at, NEW.period_ends_at, NEW.duration_minutes, NEW.description)
)
EXECUTE FUNCTION refresh_recruitment_announcement();
