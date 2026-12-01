// Older Discord receipts retain these exact lines until their next message update.
export const undecidedPeriodText = {
  cancelled: '일정 미정',
  closed: '일정 미정 · 방장이 웹에서 기간을 정하면 시간 조율을 시작합니다.',
  open: '일정 미정 · 방장이 웹에서 기간을 정할 수 있습니다.',
} as const

export function pageNavigationHint(mode: string | null): string {
  if (mode !== 'all' && mode !== 'mine' && mode !== 'host-closeable') {
    return '목록을 처음 열 때 사용한 /약속 명령을 다시 실행하십시오.'
  }
  const command = { all: '목록', mine: '내일정', 'host-closeable': '마감' }[mode]
  return `목록 이동은 15분 동안 사용할 수 있습니다. 만료되면 /약속 ${command} 명령으로 다시 여십시오.`
}
