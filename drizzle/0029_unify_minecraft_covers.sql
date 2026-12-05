-- The two editions share recruitment history and one interest per member.
LOCK TABLE curated_games, events, game_interests IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
UPDATE curated_games AS game SET name='마인크래프트',
  aliases=ARRAY(SELECT DISTINCT alias FROM curated_games editions, unnest(editions.aliases || ARRAY[editions.name]) alias
               WHERE editions.app_id IN (-1, -2) ORDER BY alias)
WHERE game.app_id=-1;
--> statement-breakpoint
UPDATE events SET game_app_id=-1 WHERE game_app_id=-2;
--> statement-breakpoint
INSERT INTO game_interests(member_id, app_id, created_at)
SELECT member_id, -1, created_at FROM game_interests WHERE app_id=-2
ON CONFLICT (member_id, app_id) DO UPDATE
SET created_at=LEAST(game_interests.created_at, EXCLUDED.created_at);
--> statement-breakpoint
DELETE FROM game_interests WHERE app_id=-2;
--> statement-breakpoint
DELETE FROM curated_games WHERE app_id=-2;
--> statement-breakpoint
UPDATE curated_games AS game SET image_url=cover.url
FROM (VALUES
  (-1, 'https://store-images.s-microsoft.com/image/apps.58378.14492077886571533.338a563a-86e7-47b1-b9dc-41cf411f5dcd.dc840f22-6e8f-4a59-b7bc-57958a0740fd?w=720'),
  (-3, 'https://www.riotgames.com/darkroom/800/9464c1e3b21253e8632c75e89508abd0:08255fcf53a0e05e48d0b043ef076d75/lol-sn24-1920x1080-kv-final.jpg'),
  (-4, 'https://gmedia.playstation.com/is/image/SIEPDC/valorant-hero-01-en-26july24?wid=800'),
  (-5, 'https://www.riotgames.com/darkroom/800/49687217f0d22f0fb335b92f7cc39eec:43c909e7442a26439bd363d870729b89/tft-st1525-platform-riotbar-gamecard-1920x1080-v001-summoner.png'),
  (-6, 'https://www.nexongames.co.kr/img/sub/sudden_02.jpg'),
  (-7, 'https://rs.nxfs.nexon.com/gameusr/25/10/XwtB30102118455.png')
) AS cover(id, url) WHERE game.app_id=cover.id;
