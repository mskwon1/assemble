ALTER TABLE invitations
  ADD COLUMN issued_by_member_id uuid REFERENCES members(id) ON DELETE SET NULL,
  ADD COLUMN replaced_event_id uuid REFERENCES events(id) ON DELETE SET NULL,
  ADD COLUMN replaced_target_subject text,
  ADD COLUMN replaced_target_name text;
