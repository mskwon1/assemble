import { describe, expect, it } from 'vitest'
import { publicRecruitmentCard, type PublicRecruitment } from '../src/modules/discord/public-recruitment-card.js'

const party: PublicRecruitment = {
  appId: -3, name: '게임', hostName: '방장', imageUrl: null, description: null, mode: 'invite', phase: 'uncoordinated', status: 'open',
  participantCount: 1, capacity: 4, minimum: 2, periodKind: 'undecided', startsAt: null, endsAt: null, finalStart: null,
  durationMinutes: 90,
}
const link = 'https://assemble.example/parties/test'

describe('public recruitment embed', () => {
  it.each([null, 'invalid', 'http://example.org/art.jpg', 'https://name:password@example.org/art.jpg'])('keeps the card usable without valid artwork', imageUrl => {
    const card = publicRecruitmentCard({ ...party, imageUrl }, link, false)
    expect(card.embeds![0]!.image).toBeUndefined()
    expect(card.embeds![0]!.fields).toContainEqual({ name: '플레이 시간', value: '1시간 30분', inline: true })
    expect(card.components[0]!.components[0]!.url).toBe(link)
  })

  it('supports a curated cover and bounds a long Markdown-heavy title', () => {
    const imageUrl = 'https://www.riotgames.com/darkroom/art.jpg'
    const card = publicRecruitmentCard({ ...party, imageUrl, name: '*🎮'.repeat(300) }, link, false)
    expect(card.embeds![0]!.image).toEqual({ url: imageUrl })
    expect(card.embeds![0]!.title.length).toBeLessThanOrEqual(256)
  })
})
