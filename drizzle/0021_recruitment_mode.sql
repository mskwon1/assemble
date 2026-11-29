ALTER TABLE events ADD COLUMN recruitment_mode text NOT NULL DEFAULT 'open'
  CONSTRAINT events_recruitment_mode_check CHECK (recruitment_mode IN ('open', 'invite'));
--> statement-breakpoint
CREATE TABLE event_recruitment_invitations (
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, member_id)
);
