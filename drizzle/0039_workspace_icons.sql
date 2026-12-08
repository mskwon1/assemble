ALTER TABLE guild_workspaces ADD COLUMN icon_hash text;
--> statement-breakpoint
UPDATE guild_workspaces SET name_checked_at=NULL WHERE guild_id IS NOT NULL;
