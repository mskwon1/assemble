DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM members LIMIT 1) THEN
    RAISE EXCEPTION 'Discord identity cutover requires an explicit owner-approved member mapping.';
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "members" RENAME COLUMN "kakao_subject" TO "discord_subject";
--> statement-breakpoint
ALTER INDEX "members_kakao_subject_unique" RENAME TO "members_discord_subject_unique";
