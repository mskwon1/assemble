CREATE TABLE account_workspace_preferences (
  auth_user_id text PRIMARY KEY,
  workspace_id integer NOT NULL,
  CONSTRAINT account_workspace_preferences_membership_fk
    FOREIGN KEY (workspace_id, auth_user_id) REFERENCES members (workspace_id, auth_user_id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE account_workspace_preferences ENABLE ROW LEVEL SECURITY;
