export const editPurpose = 'recruitment.edit.v1'
export const retryPurpose = 'recruitment.retry.v1'
export type CreateDraft = {
  game: string; minimum: string; capacity: string; duration: string; period: string; description: string
  recruitmentMode: 'open' | 'invite'
  durationUnit?: 'hours'
  legacyPeriodError?: 'week' | 'month'
}

const fields = {
  counts: { label: '인원 수정', keys: ['minimum', 'capacity'] },
  duration: { label: '플레이 시간 수정', keys: ['duration'] },
  period: { label: '모집 기간 수정', keys: ['period'] },
  description: { label: '설명 수정', keys: ['description'] },
  game: { label: '게임 수정', keys: ['game'] },
} as const
const labels = {
  minimum: '최소 인원', capacity: '최대 인원', duration: '플레이 시간 (분, 30분 단위)',
  period: '모집 기간 (예: 내일, 12/9 하루, 다음 주)', description: '모집 설명 (지정 채널에 공개)', game: '게임 ID (검색 결과의 괄호 안 숫자)',
}
export type Correction = keyof typeof fields
export type DraftBinding = { v: 1; draft: CreateDraft; correction: Correction | 'retry' }
export function correctionLabel(kind: DraftBinding['correction']) {
  return kind === 'retry' ? '준비 후 다시 시도' : fields[kind].label
}

export function correctionModal(binding: DraftBinding, key: string, messageId: string) {
  if (binding.correction === 'retry') throw new Error('Retry does not open a modal.')
  const field = fields[binding.correction]
  return {
    type: 9 as const, data: {
      custom_id: 'fix:' + key + ':' + messageId, title: field.label,
      components: field.keys.map(name => ({
        type: 18, label: name === 'duration' && binding.draft.durationUnit === 'hours' ? '플레이 시간 (시간 단위)' : labels[name],
        component: { type: 4, custom_id: name, style: name === 'description' ? 2 : 1,
          required: name !== 'description' && name !== 'period',
          max_length: name === 'description' ? 1000 : 100,
          value: (name === 'period' && binding.draft.period === 'undecided' ? '일정 미정' : name === 'period' && binding.draft.period.startsWith('day:') ? binding.draft.period.slice(4) + ' 하루' : binding.draft[name]).replaceAll('\0', '').slice(0, name === 'description' ? 1000 : 100) },
      })),
    },
  }
}

export function modalSource(customId: unknown) {
  const match = typeof customId === 'string' && /^fix:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}):(\d{1,20})$/.exec(customId)
  return match ? { key: match[1]!, messageId: match[2]! } : undefined
}

export function applyCorrection(binding: DraftBinding, components: unknown): CreateDraft | undefined {
  if (binding.correction === 'retry' || !Array.isArray(components)) return undefined
  const expected = new Set<string>(fields[binding.correction].keys)
  const draft = { ...binding.draft }
  for (const row of components) {
    const input = row?.type === 18 ? row.component : undefined
    if (input?.type !== 4 || typeof input.value !== 'string' || !expected.delete(input.custom_id)) return undefined
    const name = input.custom_id as keyof typeof labels
    if (input.value.length > (name === 'description' ? 1000 : 100)) return undefined
    draft[name] = input.value
    if (name === 'period') delete draft.legacyPeriodError
  }
  return expected.size === 0 ? draft : undefined
}
