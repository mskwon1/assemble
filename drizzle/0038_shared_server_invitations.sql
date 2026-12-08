ALTER TABLE invitations ADD COLUMN server_shared boolean NOT NULL DEFAULT false,
  ADD COLUMN joined_count integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT invitations_shared_scope CHECK (
    (NOT server_shared AND joined_count = 0) OR
    (server_shared AND joined_count >= 0 AND admin_subject IS NULL AND self_join_subject IS NULL
     AND NOT guild_recruitment_only AND consumed_at IS NULL AND consumed_by_user_id IS NULL)
  );
