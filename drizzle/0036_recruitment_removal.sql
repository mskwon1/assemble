ALTER TABLE events
  ADD COLUMN removed_at timestamptz,
  ADD COLUMN removed_by_member_id uuid REFERENCES members(id),
  ADD CONSTRAINT events_removal_check CHECK (
    (removed_at IS NULL AND removed_by_member_id IS NULL)
    OR (removed_at IS NOT NULL AND removed_by_member_id IS NOT NULL AND phase = 'cancelled')
  );
