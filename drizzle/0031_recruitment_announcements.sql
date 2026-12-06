ALTER TABLE guild_workspaces ADD COLUMN recruitment_rate_limited_until timestamptz;
--> statement-breakpoint
CREATE TABLE discord_recruitment_announcements (
  event_id uuid PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  message_id text,
  next_attempt_at timestamptz DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  first_post_at timestamptz,
  error_code text
);
--> statement-breakpoint
CREATE INDEX discord_recruitment_announcements_due ON discord_recruitment_announcements(next_attempt_at)
  WHERE next_attempt_at IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION refresh_recruitment_announcement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE discord_recruitment_announcements SET next_attempt_at=now()
    WHERE event_id=NEW.id AND message_id IS NOT NULL AND error_code IS NULL;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER recruitment_announcement_changed
AFTER UPDATE OF game_app_id,recruitment_mode,minimum,capacity,recruitment_status,phase,current_proposal_id ON events
FOR EACH ROW WHEN ((OLD.game_app_id,OLD.recruitment_mode,OLD.minimum,OLD.capacity,OLD.recruitment_status,OLD.phase,OLD.current_proposal_id)
  IS DISTINCT FROM (NEW.game_app_id,NEW.recruitment_mode,NEW.minimum,NEW.capacity,NEW.recruitment_status,NEW.phase,NEW.current_proposal_id))
EXECUTE FUNCTION refresh_recruitment_announcement();
