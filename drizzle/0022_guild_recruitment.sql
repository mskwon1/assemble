ALTER TABLE invitations ADD COLUMN guild_recruitment_only boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE guild_recruitment_invites (
  invitation_id uuid PRIMARY KEY REFERENCES invitations(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  subject text NOT NULL,
  display_name text NOT NULL,
  UNIQUE (event_id, subject)
);
--> statement-breakpoint
ALTER TABLE notification_outbox
  ADD COLUMN recruitment_card_state text,
  ADD COLUMN recruitment_card_retry_at timestamptz;
--> statement-breakpoint
CREATE INDEX recruitment_card_sync_idx ON notification_outbox (recruitment_card_retry_at)
  WHERE kind='recruitment-invitation.v1' AND state='delivered' AND final_message_id IS NOT NULL;
