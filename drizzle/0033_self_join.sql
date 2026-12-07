ALTER TABLE invitations ADD COLUMN self_join_subject text,
  ADD CONSTRAINT invitations_self_join_scope CHECK (
    self_join_subject IS NULL OR (self_join_subject ~ '^[0-9]{1,20}$' AND admin_subject IS NULL AND NOT guild_recruitment_only)
  );
