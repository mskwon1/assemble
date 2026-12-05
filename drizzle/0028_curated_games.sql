CREATE TABLE curated_games (
  app_id integer PRIMARY KEY CHECK (app_id BETWEEN -2147483647 AND -1),
  name text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}',
  official_url text NOT NULL CHECK (official_url ~ '^https://'),
  image_url text CHECK (image_url ~ '^https://'),
  featured boolean NOT NULL DEFAULT false
);
--> statement-breakpoint
INSERT INTO curated_games (app_id, name, aliases, official_url, image_url, featured) VALUES
  (-1, '마인크래프트 자바 에디션', ARRAY['Minecraft', '마인크래프트', '마크', 'Minecraft Java Edition', 'Minecraft Java', 'Java', '자바', '마크 자바', '마인크래프트 Java Edition', 'JE'],
    'https://www.minecraft.net/ko-kr/store/minecraft-java-bedrock-edition-pc', 'https://store-images.s-microsoft.com/image/apps.12171.14492077886571533.da32bb0b-aeec-4028-a235-8a96c1292b6b.7c93ce73-8b7b-47f0-bfda-c7616b9f204f?w=480', true),
  (-2, '마인크래프트 베드락 에디션', ARRAY['Minecraft', '마인크래프트', '마크', 'Minecraft Bedrock Edition', 'Minecraft Bedrock', 'Bedrock', '베드락', '마크 베드락', 'BE', '마인크래프트 BE'],
    'https://www.minecraft.net/ko-kr/store/minecraft-java-bedrock-edition-pc', 'https://store-images.s-microsoft.com/image/apps.12171.14492077886571533.da32bb0b-aeec-4028-a235-8a96c1292b6b.7c93ce73-8b7b-47f0-bfda-c7616b9f204f?w=480', false),
  (-3, '리그 오브 레전드', ARRAY['롤', 'LoL', 'League of Legends'],
    'https://www.leagueoflegends.com/ko-kr/', 'https://cmsassets.rgpub.io/sanity/images/dsfx7636/content_organization_live/bdc123b2cae1ff76fea465b287240cab8f3208a7-1200x630.jpg', true),
  (-4, '발로란트', ARRAY['VALORANT', '발로'],
    'https://playvalorant.com/ko-kr/', 'https://cmsassets.rgpub.io/sanity/images/dsfx7636/news/cbf4460132cdfeb2a97fad5f9dd25ba0bc058f76-128x128.png', false),
  (-5, '전략적 팀 전투', ARRAY['TFT', 'Teamfight Tactics', '롤토체스', '롤체'],
    'https://teamfighttactics.leagueoflegends.com/ko-kr/', 'https://cmsassets.rgpub.io/sanity/images/dsfx7636/news_live/d63adacd93e313c1e61bbeb2eb37d8c4ca85848d-1920x1080.jpg', false),
  (-6, '서든어택', ARRAY['Sudden Attack', '서든'],
    'https://sa.nexon.com/', NULL, false),
  (-7, 'FC 온라인', ARRAY['FC Online', 'EA SPORTS FC Online', '피파온라인', '피온', '피파 온라인 4', 'FC온'],
    'https://fconline.nexon.com/', 'https://ssl.nexon.com/s2/game/fc/online/common/pc_app_icon.png', false);
--> statement-breakpoint
CREATE VIEW game_catalog WITH (security_invoker = true) AS
  SELECT app_id, name, image_url, NULL::text AS official_url, NULL::text[] AS aliases,
    false AS featured, community_tags, kr_price, kr_price_checked_at
  FROM steam_games WHERE app_id > 0
  UNION ALL
  SELECT app_id, name, image_url, official_url, aliases, featured,
    '[]'::jsonb, NULL::jsonb, NULL::timestamptz FROM curated_games;
--> statement-breakpoint
ALTER TABLE events
  DROP CONSTRAINT events_game_app_id_steam_games_app_id_fk,
  ADD CONSTRAINT events_catalog_id_nonzero CHECK (game_app_id <> 0),
  ADD COLUMN steam_game_id integer GENERATED ALWAYS AS (CASE WHEN game_app_id > 0 THEN game_app_id END) STORED REFERENCES steam_games(app_id),
  ADD COLUMN curated_game_id integer GENERATED ALWAYS AS (CASE WHEN game_app_id < 0 THEN game_app_id END) STORED REFERENCES curated_games(app_id);
--> statement-breakpoint
ALTER TABLE game_interests
  DROP CONSTRAINT game_interests_app_id_fkey,
  ADD CONSTRAINT game_interests_catalog_id_nonzero CHECK (app_id <> 0),
  ADD COLUMN steam_game_id integer GENERATED ALWAYS AS (CASE WHEN app_id > 0 THEN app_id END) STORED REFERENCES steam_games(app_id) ON DELETE CASCADE,
  ADD COLUMN curated_game_id integer GENERATED ALWAYS AS (CASE WHEN app_id < 0 THEN app_id END) STORED REFERENCES curated_games(app_id) ON DELETE CASCADE;
