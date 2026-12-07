DROP INDEX discord_recruitment_announcements_upgrade;
--> statement-breakpoint
CREATE INDEX discord_recruitment_announcements_upgrade ON discord_recruitment_announcements(event_id)
  WHERE card_version < 3 AND message_id IS NOT NULL AND error_code IS NULL;
--> statement-breakpoint
CREATE TRIGGER recruitment_announcement_host_changed
AFTER UPDATE OF host_member_id ON events
FOR EACH ROW WHEN (OLD.host_member_id IS DISTINCT FROM NEW.host_member_id)
EXECUTE FUNCTION refresh_recruitment_announcement();
