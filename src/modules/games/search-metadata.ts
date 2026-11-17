import type { PoolClient } from 'pg'

export type SearchMetadataSeed = { readonly appId: number; readonly koreanName: string; readonly aliases: readonly string[] }

const seedRows: readonly (readonly [number, string, readonly string[]])[] = [
  [730, '카운터 스트라이크 2', ['카스', '카스2', 'cs2']],
  [440, '팀 포트리스 2', ['팀포2', 'tf2']],
  [570, '도타 2', ['도타', 'dota']],
  [550, '레프트 4 데드 2', ['레포데', 'l4d2']],
  [620, '포탈 2', ['포탈']],
  [105600, '테라리아', []],
  [108600, '프로젝트 좀보이드', ['좀보이드', 'pz']],
  [221100, '데이즈', ['dayz']],
  [230410, '워프레임', []],
  [238960, '패스 오브 엑자일', ['poe', '패오엑']],
  [239140, '다잉 라이트', []],
  [250900, '바인딩 오브 아이작', ['아이작']],
  [251570, '세븐 데이즈 투 다이', ['7d2d']],
  [252490, '러스트', []],
  [275850, '노 맨즈 스카이', ['노맨즈']],
  [304930, '언턴드', []],
  [322330, '돈 스타브 투게더', ['돈스타브', 'dst']],
  [346110, '아크 서바이벌 이볼브드', ['아크']],
  [359550, '레인보우 식스 시즈', ['레식', 'r6']],
  [381210, '데드 바이 데이라이트', ['데바데', 'dbd']],
  [394360, '하츠 오브 아이언 4', ['호이4', 'hoi4']],
  [413150, '스타듀 밸리', ['스타듀']],
  [427520, '팩토리오', []],
  [435150, '디비니티 오리지널 신 2', ['디비니티']],
  [489830, '엘더스크롤 5 스카이림 스페셜 에디션', ['스카이림']],
  [548430, '딥 락 갤럭틱', ['딥락']],
  [578080, '배틀그라운드', ['배그', 'pubg']],
  [582010, '몬스터 헌터 월드', ['몬헌 월드', '몬헌']],
  [594650, '헌트 쇼다운', []],
  [632360, '리스크 오브 레인 2', ['ror2']],
  [646570, '슬레이 더 스파이어', ['슬더스']],
  [648800, '래프트', []],
  [728880, '오버쿡드 2', ['오버쿡드']],
  [739630, '파스모포비아', ['파스모']],
  [814380, '세키로', []],
  [892970, '발헤임', []],
  [945360, '어몽 어스', ['어몽어스']],
  [960090, '풍선 타워 디펜스 6', ['btd6']],
  [1085660, '데스티니 가디언즈 2', ['데스티니']],
  [1086940, '발더스 게이트 3', ['발더게3', 'bg3']],
  [1091500, '사이버펑크 2077', ['사펑']],
  [1144200, '레디 오어 낫', ['레오낫']],
  [1172470, '에이펙스 레전드', ['에펙']],
  [1174180, '레드 데드 리뎀션 2', ['레데리2']],
  [1222670, '심즈 4', ['심즈']],
  [1245620, '엘든 링', ['엘든링']],
  [1284210, '길드워 2', ['길드워']],
  [1364780, '스트리트 파이터 6', ['스파6']],
  [1426210, '잇 테이크스 투', ['잇테이크투']],
  [1446780, '몬스터 헌터 라이즈', ['몬헌 라이즈']],
  [1517290, '배틀필드 2042', ['배필2042']],
  [1599340, '로스트아크', ['로아']],
  [1621690, '코어 키퍼', ['코어키퍼']],
  [1623730, '팰월드', ['팰월드']],
  [1677740, '스텀블 가이즈', []],
  [1817070, '마블 스파이더맨 리마스터', ['스파이더맨']],
  [1903340, '클레르 옵스큐르 33 원정대', ['클레르 옵스큐르']],
  [1966720, '리썰 컴퍼니', ['리썰']],
  [2073850, '더 파이널스', ['파이널스']],
  [2139460, '원스 휴먼', []],
  [2246340, '몬스터 헌터 와일즈', ['몬헌 와일즈']],
  [2357570, '오버워치 2', ['옵치', '오버워치']],
  [2767030, '마블 라이벌즈', ['마블라이벌즈']],
  [3241660, '레포', ['repo']],
]

export const searchMetadataSeeds: readonly SearchMetadataSeed[] = seedRows.map((row) => ({ appId: row[0], koreanName: row[1], aliases: row[2] }))

type QueryClient = Pick<PoolClient, 'query'>

export async function seedGameSearchMetadata(client: QueryClient): Promise<number> {
  const payload = searchMetadataSeeds.map((seed) => ({
    app_id: seed.appId,
    korean_name: seed.koreanName,
    aliases: seed.aliases,
  }))
  const result = await client.query(
    `INSERT INTO steam_game_search_metadata (app_id, korean_name, aliases, next_check_at)
     SELECT seed.app_id, seed.korean_name, seed.aliases, 'epoch'::timestamptz
     FROM jsonb_to_recordset($1::jsonb) AS seed(app_id integer, korean_name text, aliases text[])
     JOIN steam_games game ON game.app_id = seed.app_id
     ON CONFLICT (app_id) DO UPDATE SET korean_name = EXCLUDED.korean_name, aliases = EXCLUDED.aliases
     WHERE steam_game_search_metadata.korean_name IS DISTINCT FROM EXCLUDED.korean_name
        OR steam_game_search_metadata.aliases IS DISTINCT FROM EXCLUDED.aliases`,
    [JSON.stringify(payload)],
  )
  return result.rowCount ?? 0
}
