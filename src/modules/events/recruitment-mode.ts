export type RecruitmentMode = 'open' | 'invite'

export function recruitmentModeLabel(mode: RecruitmentMode): string {
  return mode === 'invite' ? '초대 모집' : '자유 모집'
}
