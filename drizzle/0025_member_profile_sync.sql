ALTER TABLE members ADD COLUMN discord_profile_sync_after timestamptz;
--> statement-breakpoint
CREATE INDEX members_discord_profile_due ON members (discord_profile_sync_after ASC NULLS FIRST, id) WHERE status='active';
